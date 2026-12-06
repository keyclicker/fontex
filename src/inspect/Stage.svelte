<!--
@component
The stage of Font, Compare and Characters: sample text as plain DOM
text in the real font, one paragraph per layer. No canvas, transforms
or forced smoothing, so glyphs rasterize exactly as they would on any
page. Font shows the selected layer, Compare every visible one.

The paragraphs stand in a fixed order, by layer id: what shows, where
and on top of what is written in attributes and CSS order, so that a
selection, a reorder, a hidden or a shown layer never builds the text
again.

In Compare the text can be aligned: cut into units that `Fit` keeps
on shared lines and in shared slots; see `align.ts`.

Characters shows every character the fonts cover in place of the text;
see `Characters`. Text is drawn in its layer's font or not at all: a
font on its way holds the text's place with a quiet band, a character
the font lacks shows as missing. With no font to show, the stage says
why.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import { featureSettings, fontCss, type FontState } from "../catalog";
  import { shortcut } from "../keys/commands";
  import Empty from "../ui/Empty.svelte";
  import { IconHidden, IconUnavailable } from "../ui/icons";
  import Kbd from "../ui/Kbd.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import { count } from "./about";
  import { cut, UNIT_LIMIT } from "./align";
  import Characters from "./Characters.svelte";
  import { Fit, slackOf } from "./fit";
  import {
    type InspectStore,
    LAYER_IDS,
    type LayerId,
    letterOf,
  } from "./inspect.svelte";
  import LayerBadge from "./LayerBadge.svelte";
  import { fontAlias, fontFromVars, fontVars } from "./layer-fonts";
  import { styled, written } from "./restyle";

  interface Props {
    store: InspectStore;
  }

  let { store }: Props = $props();

  const text = $derived(store.state.text);

  // Each character once: what the fonts are asked for
  const chars = $derived([...new Set(text)].join(""));

  /** Every layer, in the fixed order its elements stand in. */
  const ids = $derived(LAYER_IDS.filter((id) => store.layer(id)));

  /** The layers on the stage, top first. */
  const drawn = $derived(store.drawn);

  /** How the sample stands in each layer's font. */
  const states = $derived(
    Object.fromEntries(
      ids.map((id) => [id, store.fontState(id, chars)]),
    ) as Partial<Record<LayerId, FontState>>,
  );

  /** No layer on the stage has a font, or one on its way. */
  const blank = $derived(drawn.every((id) => states[id] === "failed"));

  /** What the stage says when it has nothing to draw: why, and the way on. */
  const empty = $derived.by(() => {
    if (!store.layers.length) {
      return {
        icon: IconUnavailable,
        title: "No layers",
        text: "Add a font in the layers, or pin one in the Library.",
      };
    }

    if (!drawn.length) {
      return {
        icon: IconHidden,
        title: "Every layer is hidden",
        text: "Show one with its eye in the layers.",
      };
    }

    const why = store.notice?.failed ? store.notice.text : "";

    return {
      icon: IconUnavailable,
      title: "No font to show",
      text: `${why} Pick another font, or reload to try again.`.trim(),
    };
  });

  // -------------------------------------------------------------------
  // Order
  // -------------------------------------------------------------------

  /** A layer's place on the stage, top first; `-1` off it. */
  const rankOf = (id: LayerId): number => drawn.indexOf(id);

  /**
   * Columns of a split, as a grid template: every column but the last
   * a whole number of pixels wide, so that each starts on a pixel and
   * every layer rasterizes at the same subpixel phase.
   */
  const columns = $derived.by(() => {
    const count = drawn.length;
    if (count < 2) return "1fr";

    return `repeat(${count - 1}, round(down, ${100 / count}%, 1px)) 1fr`;
  });

  // -------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------

  /**
   * Inline styles that set text in a layer's font and settings.
   *
   * @param state - Picks the mark after the font; the sample's state
   *   by default. A font on its way, or none, sets the text in the
   *   blank mark alone, at the layer's size: it holds its place.
   */
  function fontStyle(
    id: LayerId,
    state: FontState = states[id] ?? "loading",
  ): Record<string, string> {
    const layer = store.layer(id);
    const font = store.font(id);
    const auto = store.usesAutoOpsz(id);
    const size = `${store.size(id)}px`;

    if (!layer || !font || store.loading[id] !== undefined) {
      return {
        ...fontCss({ family: "", axes: [] }, {}, "loading"),
        "font-feature-settings": "normal",
        "font-size": size,
        "font-optical-sizing": "auto",
      };
    }

    // With auto on, `opsz` stays out: the browser derives it from size
    const { opsz, ...rest } = layer.axes;
    const values = auto || opsz === undefined ? rest : { ...rest, opsz };

    return {
      ...fontCss(font, values, state),
      "font-feature-settings": featureSettings(layer.features),
      "font-size": size,
      "font-optical-sizing": auto ? "auto" : "none",
    };
  }

  /**
   * A character in the grid: the grid knows which ones a font lacks
   * and marks them itself, so the blank mark stands for the rest.
   */
  const glyphStyle = (id: LayerId) => fontStyle(id, "loading");

  /**
   * A layer's own font. While the text is aligned, it also names the
   * font of another layer on the stage as `--ghost-*`: a text wider
   * than a line is set in that font too, unseen, so that it stands as
   * tall in both.
   */
  function layerStyle(id: LayerId): Record<string, string> {
    const own = fontStyle(id);
    const partner = drawn.find((other) => other !== id);

    return sample && partner ? { ...own, ...fontAlias("ghost", partner) } : own;
  }

  /**
   * Every layer's font as custom properties, for the unseen lines of
   * aligned text. A layer off the stage takes no room in them.
   */
  function sheetStyle(): Record<string, string> {
    if (!sample) return {};

    return Object.assign(
      {},
      ...ids.map((id) =>
        drawn.includes(id)
          ? fontVars(id, fontStyle(id))
          : fontVars(id, { "font-size": "0px" }),
      ),
    );
  }

  /** Legend line, e.g. `Inter · wght 400 · opsz auto · 28px`. */
  function caption(id: LayerId): string {
    const layer = store.layer(id);
    const font = store.font(id);
    const coming = store.loadingName(id);

    if (coming) return `Loading ${coming}…`;
    if (!layer || !font) return `Couldn't load ${store.fontName(id)}`;

    // A font still on its way has left no values for these axes yet
    const known = font.axes.filter((axis) => axis.tag in layer.axes);

    const axes = known.map((axis) => {
      const auto = axis.tag === "opsz" && store.usesAutoOpsz(id);

      return `${axis.tag} ${auto ? "auto" : layer.axes[axis.tag]}`;
    });

    return [font.label, ...axes, `${store.size(id)}px`].join(" · ");
  }

  /** Keeps a layer in its style, a write per frame at most. */
  const painted = (id: LayerId) => styled(() => layerStyle(id));

  const SELECT_KEYS = [shortcut("inspect.previous"), shortcut("inspect.next")];

  // A label selects its layer: with more than one, while comparing
  const selects = $derived(store.comparing && drawn.length > 1);

  // -------------------------------------------------------------------
  // Alignment
  // -------------------------------------------------------------------

  const align = $derived(store.alignment);

  /** The text cut into units; `null` while each layer flows alone. */
  const sample = $derived(align === "natural" ? null : cut(text, align));

  const fit = new Fit();

  $effect(() => {
    // What else moves a width: how the layers lie
    void [store.layout, store.state.split];

    const fonts = Object.fromEntries(drawn.map((id) => [id, fontStyle(id)]));

    fit.request(sample && { cut: sample, layers: drawn, fonts });
  });
</script>

<!--
  The unseen lines of aligned text: every layer's font around the
  layer's own, each with no text of its own. That makes a line as tall,
  and its baseline as low, as the same line of every other layer.
-->
{#snippet ghosts(chain: readonly LayerId[], units: Snippet)}
  {#if chain.length}
    <span class="ghost" style={fontFromVars(chain[0])}
      >{@render ghosts(chain.slice(1), units)}</span
    >
  {:else}
    {@render units()}
  {/if}
{/snippet}

<main
  class="stage"
  data-mode={store.mode}
  data-layout={store.layout}
  data-split={store.state.split}
  style:--split-columns={columns}
>
  <header class="legend">
    {#each drawn as id, rank (id)}
      <button
        type="button"
        class="chip"
        data-rank={rank}
        disabled={!selects}
        aria-pressed={selects ? store.selected === id : undefined}
        onclick={() => store.select(id)}
        {@attach selects ? tooltip(`Select ${letterOf(id)}`) : undefined}
      >
        <LayerBadge layer={id} />

        <!--
          With the frame, like the layers: written at once, a caption
          would lay the sample under it out again on every knob step.
        -->
        <span class="caption" {@attach written(() => caption(id))}></span>
      </button>
    {/each}

    {#if store.layers.length > 1 && SELECT_KEYS.every(Boolean)}
      <span
        class="select-keys"
        {@attach tooltip("Select the layer above, below")}
      >
        {#each SELECT_KEYS as key (key)}<Kbd key={key!} />{/each}
      </span>
    {/if}
  </header>

  <!--
    Hidden, not removed, in Characters: the layers are the same
    elements when the text comes back. Svelte trims the white space
    around the blocks inside one; any left would show up in the sample.
  -->
  <div
    class="sheet"
    hidden={store.mode === "characters" || blank}
    {@attach fit.attach}
    {@attach styled(sheetStyle)}
  >
    {#each ids as id (id)}
      {@const loading = states[id] === "loading"}
      {@const rank = rankOf(id)}
      <p
        class="layer"
        class:blank={states[id] === "failed"}
        data-layer={id}
        data-rank={rank < 0 ? undefined : rank}
        data-base={rank === drawn.length - 1 || undefined}
        hidden={rank < 0}
        style:order={rank}
        style:z-index={drawn.length - rank}
        {@attach painted(id)}
      >
        {#if sample}
          <!-- A change of mode builds the paragraphs anew, marks gone -->
          {#key sample.mode}
            {#each sample.paragraphs as units, n (n)}
              <span class="para">
                {#snippet own()}
                  {#if sample.mode === "lines"}
                    <span
                      class="run"
                      class:font-loading={loading}
                      style={fontFromVars(id)}
                    ></span>
                  {:else}
                    <span
                      class:font-loading={loading}
                      style={fontFromVars(id)}
                    >
                      {#each units as unit, i (i)}
                        <span
                          class="unit"
                          style:padding="var({slackOf(id, unit.text)}, 0)"
                          >{sample.texts[unit.text]}</span
                        >
                      {/each}
                    </span>
                  {/if}
                {/snippet}

                {@render ghosts(ids, own)}
              </span>
            {/each}
          {/key}
        {:else}
          <span class:font-loading={loading}>{text}</span>
        {/if}
      </p>
    {/each}

    {#if sample}
      <!-- Each text of the sample once per layer: what `Fit` measures -->
      <div class="probes" aria-hidden="true">
        {#each drawn as id (id)}
          <p class="probe" data-layer={id}>
            {#each sample.texts as text, i (i)}
              <span class="unit">{text}</span>
            {/each}
          </p>
        {/each}
      </div>
    {/if}

    {#if sample?.dropped}
      <p class="dropped">
        {count(sample.dropped)} more characters are not shown:
        {sample.mode === "words" ? "Words" : "Letters"} lays out the first
        {count(UNIT_LIMIT[sample.mode])}
        {sample.mode === "words" ? "words" : "characters"}.
      </p>
    {/if}
  </div>

  {#if blank}
    <div class="status">
      <Empty icon={empty.icon} title={empty.title} text={empty.text} />
    </div>
  {:else if store.mode === "characters"}
    <Characters {store} fontStyle={glyphStyle} />
  {/if}
</main>

<style>
  .stage {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: auto;
    container-type: inline-size;

    background: var(--stage);
    color: var(--stage-ink);
  }

  /* --- Legend ------------------------------------------------------- */

  .legend {
    position: sticky;
    top: 0;
    z-index: 1;

    display: flex;
    align-items: center;
    padding: 0 calc(var(--stage-gutter) - var(--space-md));
    border-bottom: var(--hairline) solid var(--stage-line);

    background: var(--stage);
  }

  .chip {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
    height: var(--section-head);
    padding: 0 var(--space-md);
    border: 0;

    background: none;
    color: var(--stage-ink);
    font-size: var(--text-sm);
    text-align: left;
  }

  .chip:enabled {
    cursor: pointer;
  }

  .chip:focus-visible {
    outline-offset: -2px;
  }

  /* The labels of the layers not selected, there to select them */
  .chip[aria-pressed="false"] {
    opacity: 0.6;
  }

  .caption {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .select-keys {
    display: flex;
    gap: var(--space-xs);
    margin-left: auto;
    padding: 0 var(--space-md);
  }

  /* --- Sheet -------------------------------------------------------- */

  .sheet {
    display: grid;
    flex: 1;
    align-content: start;

    /* Keep blend modes inside the sheet, backdrop included */
    isolation: isolate;
    background: var(--stage);
  }

  /*
   * The sample itself: nothing here may alter how glyphs rasterize.
   * The font arrives inline; the resets keep the UI's type settings
   * from leaking in.
   */
  .layer {
    grid-area: 1 / 1;
    min-width: 0;
    margin: 0;
    padding: var(--space-3xl) var(--stage-gutter) 96px;

    overflow-wrap: break-word;
    white-space: pre-wrap;
  }

  /* No font to draw with: nothing in a font that isn't its own */
  .layer.blank {
    visibility: hidden;
  }

  .layer,
  .probe {
    font-family: initial;
    font-synthesis: none;
    font-variant: normal;
    font-weight: 400;
    line-height: 1.25;
  }

  /* --- Aligned: lines that every layer shares ------------------------ */

  /* Lines end where `Fit` says, never by themselves */
  .para,
  .probe {
    display: block;
    margin: 0;
    white-space: pre;
  }

  /*
   * A unit is shaped alone, so it is as wide in a layer as in a probe:
   * text shaping stops at an inline box that isn't on the plain
   * baseline, and a length says so while it moves nothing.
   */
  .unit {
    vertical-align: 0;
  }

  /* `Fit` marks the last unit of a line */
  .unit:global(.end)::after {
    content: "\A";
  }

  /* Out of sight and out of the sheet's layout: measuring stays cheap */
  .probes {
    position: absolute;
    width: 0;
    height: 0;

    contain: strict;
    visibility: hidden;
  }

  /*
   * Text wider than a line wraps by itself, with another layer's copy
   * under it, unseen: the taller of the two sets the height. Both
   * stand in their own font alone, on one first baseline.
   */
  :is(.unit, .para):global(.long) {
    display: flex;
    align-items: baseline;
  }

  :is(.unit, .para):global(.long),
  .para:global(.long) .ghost {
    overflow-wrap: anywhere;
    white-space: break-spaces;
  }

  .para:global(.long) .ghost {
    min-width: 0;
    font: inherit !important;
  }

  :is(.unit, .para):global(.long)::after {
    flex: none;
    width: 100%;
    margin-left: -100%;

    content: attr(data-text);
    visibility: hidden;

    font-family: var(--ghost-font-family);
    font-feature-settings: var(--ghost-font-feature-settings);
    font-optical-sizing: var(--ghost-font-optical-sizing);
    font-size: var(--ghost-font-size);
    font-style: var(--ghost-font-style);
    font-variation-settings: var(--ghost-font-variation-settings);
    font-weight: var(--ghost-font-weight);
  }

  .dropped {
    grid-column: 1 / -1;
    order: 99;
    margin: 0;
    padding: 0 var(--stage-gutter) var(--space-3xl);

    color: color-mix(in srgb, var(--stage-ink) 65%, transparent);
    font-size: var(--text-sm);
  }

  /* --- Nothing on screen -------------------------------------------- */

  .status {
    flex: 1;

    /* The stage's own ink: the difference overlay turns it around */
    --ink: var(--stage-ink);
    --ink-muted: color-mix(in srgb, var(--stage-ink) 65%, transparent);
  }

  /* --- Characters: the grid scrolls, the stage stands still --------- */

  .stage[data-mode="characters"] {
    overflow: hidden;
  }

  /* --- Split: rows -------------------------------------------------- */

  .stage[data-layout="split"] .sheet {
    align-content: stretch;
  }

  .stage[data-layout="split"] .layer {
    grid-area: auto;
    padding-bottom: var(--space-3xl);
  }

  .stage[data-layout="split"] .layer:not([data-rank="0"]) {
    border-top: var(--hairline) solid var(--stage-line);
  }

  /* --- Split: columns, in a stage wide enough for them --------------- */

  @container (width > 720px) {
    .stage[data-mode="compare"][data-layout="split"][data-split="columns"]
      :is(.legend, .sheet) {
      display: grid;
      padding: 0;

      /* Whole pixels per column: see `columns` */
      grid-template-columns: var(--split-columns);
    }

    .stage[data-mode="compare"][data-layout="split"][data-split="columns"]
      .layer {
      padding-bottom: 96px;
    }

    .stage[data-mode="compare"][data-layout="split"][data-split="columns"]
      .chip {
      padding-inline: var(--stage-gutter);
    }

    /* Out of the columns: on the legend's right end, over the last */
    .stage[data-mode="compare"][data-layout="split"][data-split="columns"]
      .select-keys {
      position: absolute;
      top: 0;
      right: 0;
      bottom: 0;
      align-items: center;

      background: var(--stage);
    }

    .stage[data-mode="compare"][data-layout="split"][data-split="columns"]
      :is(.layer, .chip):not([data-rank="0"]) {
      border-top: 0;
      border-left: var(--hairline) solid var(--stage-line);
    }
  }

  /* --- Overlay: tint, each layer in its colour ---------------------- */

  .stage[data-layout="tint"] .layer {
    color: var(--layer);
  }

  .stage[data-layout="tint"] .layer:not([data-base]) {
    mix-blend-mode: var(--tint-blend);
  }

  /* --- Overlay: difference ------------------------------------------ */

  .stage[data-layout="difference"] {
    --stage: var(--difference-stage);
    --stage-ink: var(--difference-ink);
    --stage-line: var(--difference-line);
  }

  .stage[data-layout="difference"] .layer:not([data-base]) {
    mix-blend-mode: difference;
  }
</style>
