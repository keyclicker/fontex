<!--
@component
The character view of the stage: every character the fonts on screen
cover, as plain DOM text in the real fonts, grouped by Unicode block.

A cell holds one character, drawn once per variant on screen. They
sit as the compare mode says: side by side or stacked in a split, on
top of each other in an overlay. A character one font lacks shows a
dashed box there, never a fallback glyph.

Only the rows in view are built, so a font of tens of thousands of
characters scrolls like a small one.
-->
<script lang="ts">
  import Segmented, { type Segment } from "../ui/Segmented.svelte";
  import Select from "../ui/Select.svelte";
  import Spinner from "../ui/Spinner.svelte";
  import VirtualList from "../ui/VirtualList.svelte";
  import { count } from "./about";
  import {
    type BlockRow,
    characterRows,
    codeOf,
    describeCharacter,
    glyphText,
    type GridRow,
    hexOf,
  } from "./characters";
  import type {
    CharacterFilter,
    CompareStore,
    VariantId,
  } from "./compare.svelte";
  import { styled } from "./restyle";

  interface Props {
    store: CompareStore;
    /** The inline styles that set text in a variant's font. */
    fontStyle: (id: VariantId) => Record<string, string>;
  }

  let { store, fontStyle }: Props = $props();

  // -------------------------------------------------------------------
  // Fonts
  // -------------------------------------------------------------------

  const ids = $derived(store.visible);

  // Every character: the files for scripts no text needed come too
  const infos = $derived(ids.map((id) => store.info(id, true)));

  const coverages = $derived(
    infos.map((info) => info?.coverage ?? { count: 0, ranges: [] }),
  );

  const reading = $derived(infos.includes(undefined));

  /** Font files still on their way, over the fonts on screen. */
  const unread = $derived(
    infos.reduce((sum, info) => sum + (info?.unread ?? 0), 0),
  );

  // -------------------------------------------------------------------
  // Geometry
  // -------------------------------------------------------------------

  // The smallest box a character is drawn in, in CSS px
  const MIN_BOX = 36;

  // Space between the characters of two cells, and above their codes
  const CELL_GAP = 8;

  // Height of a cell's code point line, and of a block heading
  const CODE_HEIGHT = 16;
  const HEADING_HEIGHT = 40;

  // Room the scroller keeps: both stage gutters, and its scrollbar
  const MARGINS = 96;

  let width = $state(0);

  const size = $derived(
    Math.max(...ids.map((id) => store.state.variants[id].size)),
  );

  // A split draws the two variants apart, in the direction it is set to
  const apart = $derived(store.view === "split" ? store.state.split : null);

  const box = $derived(Math.max(MIN_BOX, Math.round(size * 1.5)));
  const line = $derived(Math.round(size * 1.4));

  const cellWidth = $derived(box * (apart === "columns" ? 2 : 1) + CELL_GAP);
  const cellHeight = $derived(
    line * (apart === "rows" ? 2 : 1) + CODE_HEIGHT + CELL_GAP,
  );

  const columns = $derived(
    Math.max(1, Math.floor((width - MARGINS) / cellWidth)),
  );

  // -------------------------------------------------------------------
  // Rows
  // -------------------------------------------------------------------

  const filter = $derived(ids.length > 1 ? store.state.characters : "all");

  const rows = $derived(characterRows(coverages, columns, filter));

  const blocks = $derived(
    rows.flatMap((row, index) =>
      row.kind === "block" ? [{ row, index }] : [],
    ),
  );

  const shown = $derived(
    rows.reduce(
      (sum, row) => sum + (row.kind === "characters" ? row.masks.length : 0),
      0,
    ),
  );

  /** Bits of a mask when every font on screen has the character. */
  const everyone = $derived((1 << ids.length) - 1);

  function heightOf(row: GridRow): number {
    return row.kind === "block" ? HEADING_HEIGHT : cellHeight;
  }

  /** `94`, or `A 94, B 256` when the fonts differ in the block. */
  function tally({ counts }: BlockRow): string {
    const alike = filter === "all" && new Set(counts).size === 1;

    if (alike) return count(counts[0]);

    return counts
      .map((value, i) => `${ids[i].toUpperCase()} ${count(value)}`)
      .join(", ");
  }

  /** The variant that alone has a character, when not all do. */
  function onlyIn(mask: number): VariantId | undefined {
    if (mask === everyone) return undefined;

    return ids.find((_, i) => mask === 1 << i);
  }

  // -------------------------------------------------------------------
  // Navigation
  // -------------------------------------------------------------------

  let list: VirtualList<GridRow> | undefined = $state();

  /** Index of the row at the top edge of the view. */
  let top = $state(0);

  /** The block the view is in: the last heading at or above its top. */
  const current = $derived(
    blocks.findLast(({ index }) => index <= top) ?? blocks[0],
  );

  const blockChoices = $derived(
    blocks.map(({ row }) => ({
      value: row.key,
      label: `${row.name} (${tally(row)})`,
    })),
  );

  function jump(key: string): void {
    const block = blocks.find(({ row }) => row.key === key);

    if (block) list?.reveal(block.index, "start");
  }

  const FILTERS: readonly Segment<CharacterFilter>[] = [
    { value: "all", label: "All", hint: "Every character of A or B" },
    {
      value: "different",
      label: "Different",
      hint: "Only the characters one of the two lacks",
    },
  ];

  // -------------------------------------------------------------------
  // One character
  // -------------------------------------------------------------------

  /** The code point under the pointer, or just copied. */
  let pointed: number | undefined = $state();
  let copied: number | undefined = $state();

  /** The code point of the cell an event happened in. */
  function cellOf(event: Event): number | undefined {
    const cell = (event.target as Element).closest<HTMLElement>("[data-cp]");

    return cell ? Number(cell.dataset.cp) : undefined;
  }

  function point(event: Event): void {
    pointed = cellOf(event);
    copied = undefined;
  }

  async function copy(event: Event): Promise<void> {
    const codePoint = cellOf(event);
    if (codePoint === undefined) return;

    try {
      await navigator.clipboard.writeText(String.fromCodePoint(codePoint));
      copied = codePoint;
    } catch {
      // No clipboard here: the status line still names the character
    }
  }

  /** Which fonts on screen lack a character, in words. */
  function missingIn(codePoint: number): string {
    const lacking = ids.filter((_, i) => {
      const { ranges } = coverages[i];

      return !ranges.some(
        ([first, last]) => first <= codePoint && codePoint <= last,
      );
    });

    return lacking
      .map((id) => `not in ${store.font(id).label} (${id.toUpperCase()})`)
      .join(", ");
  }

  const status = $derived.by(() => {
    if (copied !== undefined) return `Copied ${codeOf(copied)}`;

    if (pointed !== undefined) {
      return [describeCharacter(pointed), missingIn(pointed)]
        .filter(Boolean)
        .join(", ");
    }

    const total = `${count(shown)} characters in ${count(blocks.length)} blocks`;

    return unread
      ? `${total}, ${count(unread)} more font files to read`
      : `${total}. Click one to copy it.`;
  });

  // -------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------

  /**
   * Each variant's font as custom properties, `--a-font-family` and
   * so on, and the size of a cell. One write styles every cell.
   */
  function gridStyle(): Record<string, string> {
    const style: Record<string, string> = {
      "--box": `${box}px`,
      "--line": `${line}px`,
      "--cell-width": `${cellWidth}px`,
      "--cell-height": `${cellHeight}px`,
    };

    for (const id of ids) {
      for (const [property, value] of Object.entries(fontStyle(id))) {
        style[`--${id}-${property}`] = value;
      }
    }

    return style;
  }
</script>

<div
  class="characters"
  data-view={store.view}
  data-apart={apart}
  data-shown={store.state.shown}
  bind:clientWidth={width}
  {@attach styled(gridStyle)}
>
  <div class="bar">
    {#if blocks.length}
      <div class="jump">
        <Select
          label="Jump to a Unicode block"
          choices={blockChoices}
          value={current.row.key}
          onchange={jump}
        />
      </div>
    {/if}

    {#if ids.length > 1}
      <div class="filter">
        <Segmented
          label="Characters to show"
          segments={FILTERS}
          value={store.state.characters}
          onchange={(value) => store.setCharacters(value)}
        />
      </div>
    {/if}

    <p class="status" role="status">
      {#if reading || unread}<Spinner />{/if}
      {status}
    </p>
  </div>

  {#if rows.length}
    <VirtualList
      bind:this={list}
      bind:top
      label="Characters"
      items={rows}
      rowHeight={heightOf}
      overscan={1}
      key={(row) => row.key}
      attributes={{
        tabindex: 0,
        onclick: copy,
        onpointerover: point,
        onpointerleave: () => (pointed = undefined),
      }}
    >
      {#snippet row(item)}
        {#if item.kind === "block"}
          <h3 class="heading">
            {item.name}
            <span class="tally">{tally(item)}</span>
          </h3>
        {:else}
          <!-- No whitespace inside a glyph: it would be drawn -->
          <div class="line">
            {#each item.codePoints as codePoint, n (codePoint)}
              {@const mask = item.masks[n]}
              {@const only = onlyIn(mask)}

              <div class="cell" data-cp={codePoint} data-only={only}>
                {#each ids as id, i (id)}
                  {#if mask & (1 << i)}
                    <span class="glyph" data-variant={id}
                      >{glyphText(codePoint)}</span
                    >
                  {:else}
                    <span class="glyph" data-variant={id} data-missing></span>
                  {/if}
                {/each}

                <span class="code">{hexOf(codePoint)}</span>
              </div>
            {/each}
          </div>
        {/if}
      {/snippet}
    </VirtualList>
  {:else if !reading}
    <p class="none">
      {filter === "different"
        ? "A and B cover the same characters."
        : "This font maps no characters."}
    </p>
  {/if}
</div>

<style>
  .characters {
    display: flex;
    flex: 1;
    flex-direction: column;
    min-height: 0;

    /* Keep blend modes inside the grid, backdrop included */
    isolation: isolate;
    background: var(--stage);
  }

  /* --- Bar ---------------------------------------------------------- */

  .bar {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-lg);
    height: var(--bar-height);
    padding: 0 var(--stage-gutter);
    border-bottom: var(--hairline) solid var(--stage-line);

    font-size: var(--text-sm);
  }

  /* Controls keep the panel's ink, whatever the stage is painted in */
  .jump,
  .filter {
    display: flex;
    color: var(--ink);
  }

  .jump {
    width: 240px;
  }

  .filter {
    width: 168px;
  }

  .status {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: flex-end;
    gap: var(--space-sm);
    min-width: 0;
    margin: 0;
    overflow: hidden;

    color: color-mix(in srgb, var(--stage-ink) 65%, transparent);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .none {
    margin: var(--space-3xl) var(--stage-gutter);
    color: color-mix(in srgb, var(--stage-ink) 65%, transparent);
  }

  /* --- Rows --------------------------------------------------------- */

  .heading {
    display: flex;
    align-items: end;
    gap: var(--space-md);
    margin: 0;
    padding: 0 var(--stage-gutter) var(--space-sm);

    font-size: var(--text-md);
    font-weight: var(--weight-bold);
  }

  .tally {
    color: var(--ink-faint);
    font-weight: var(--weight-regular);
  }

  .line {
    display: flex;
    padding: 0 var(--stage-gutter);
  }

  /* The glyphs on one baseline, the code point under them */
  .cell {
    display: grid;
    flex: none;
    align-content: space-between;
    align-items: baseline;
    justify-content: center;
    justify-items: center;
    width: var(--cell-width);
    height: var(--cell-height);
    overflow: clip;
    border-radius: var(--radius-sm);

    cursor: copy;
    user-select: none;
  }

  .cell:hover {
    background: var(--hover);
  }

  .code {
    grid-column: 1 / -1;
    height: 16px;

    color: var(--ink-faint);
    font-family: var(--font-mono);
    font-size: var(--text-xs);
    line-height: 16px;
  }

  /* A character only one font has wears that variant's colour */
  .cell[data-only="a"] .code {
    color: var(--variant-a);
  }

  .cell[data-only="b"] .code {
    color: var(--variant-b);
  }

  /* --- Glyphs ------------------------------------------------------- */

  /* Apart in a split; else one on top of the other */
  .characters[data-apart="columns"] .cell {
    grid-template-columns: var(--box) var(--box);
  }

  .characters:not([data-apart]) .glyph {
    grid-area: 1 / 1;
  }

  /*
   * A character itself: nothing here may alter how glyphs rasterize.
   * Each variant's font arrives in the custom properties of the root;
   * the resets keep the UI's type settings from leaking in.
   */
  .glyph {
    min-width: 0;

    font-synthesis: none;
    font-variant: normal;
    line-height: var(--line);
    white-space: pre;
  }

  .glyph[data-variant="a"] {
    font-family: var(--a-font-family);
    font-feature-settings: var(--a-font-feature-settings);
    font-optical-sizing: var(--a-font-optical-sizing);
    font-size: var(--a-font-size);
    font-style: var(--a-font-style);
    font-variation-settings: var(--a-font-variation-settings);
    font-weight: var(--a-font-weight);
  }

  .glyph[data-variant="b"] {
    font-family: var(--b-font-family);
    font-feature-settings: var(--b-font-feature-settings);
    font-optical-sizing: var(--b-font-optical-sizing);
    font-size: var(--b-font-size);
    font-style: var(--b-font-style);
    font-variation-settings: var(--b-font-variation-settings);
    font-weight: var(--b-font-weight);
  }

  /* The font has no such character: a dashed box, no fallback glyph */
  .glyph[data-missing]::before {
    display: inline-block;
    width: 0.45em;
    height: 0.7em;
    border: var(--hairline) dashed var(--ink-faint);
    border-radius: var(--radius-sm);

    content: "";
  }

  /* --- Overlay: tint ------------------------------------------------ */

  .characters[data-view="tint"] .glyph[data-variant="a"] {
    color: var(--variant-a);
  }

  .characters[data-view="tint"] .glyph[data-variant="b"] {
    color: var(--variant-b);
    mix-blend-mode: var(--tint-blend);
  }

  /* --- Overlay: difference ------------------------------------------ */

  .characters[data-view="difference"] .glyph[data-variant="b"] {
    mix-blend-mode: difference;
  }

  /* Blended, the other variant's glyph says enough */
  .characters:is([data-view="tint"], [data-view="difference"])
    .glyph[data-missing] {
    display: none;
  }

  /* --- Overlay: flip ------------------------------------------------ */

  .characters[data-view="flip"][data-shown="a"] .glyph[data-variant="b"],
  .characters[data-view="flip"][data-shown="b"] .glyph[data-variant="a"] {
    visibility: hidden;
  }
</style>
