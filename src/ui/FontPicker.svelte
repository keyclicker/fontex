<!--
@component
Picks one font family out of the whole catalog. A button shows the
current one; it opens a searchable list where every family is drawn
in its own font.

Recently used and liked families come first, disliked ones last. Type
to search; arrows, Page Up/Down and Enter work from the search field;
Escape closes.
-->
<script lang="ts" module>
  import type { Family } from "../catalog";

  /**
   * One row of the list: a family, or the heading of a group. `key`
   * tells apart the rows of a family that is in several groups.
   */
  type Item =
    | { key: string; heading: string }
    | { key: string; family: Family; disliked: boolean };
</script>

<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import FontSample from "./FontSample.svelte";
  import Icon from "./Icon.svelte";
  import { IconCheck, IconLike, IconSearch, IconSelect } from "./icons";
  import Kbd from "./Kbd.svelte";
  import { keyTarget } from "./list-keys";
  import Popover from "./Popover.svelte";
  import Spinner from "./Spinner.svelte";
  import SystemAccess from "./SystemAccess.svelte";
  import TextField from "./TextField.svelte";
  import { tooltip } from "./tooltip.svelte";
  import VirtualList from "./VirtualList.svelte";

  interface Props {
    fonts: Fonts;
    /** Names the picker for screen readers, e.g. `Family, B`. */
    label: string;
    /** Id of the current family. */
    value: string;
    /** What the button shows: the current family's name. */
    name: string;
    /** Name of a family being loaded; the button shows it, busy. */
    loading?: string;
    onpick: (family: Family) => void;
    /** The button's name for `pressAnchor`. */
    anchor?: string;
    /** Keyboard shortcut; gives the button a tooltip to show it in. */
    keys?: string;
  }

  let { fonts, label, value, name, loading, onpick, anchor, keys }: Props =
    $props();

  const WIDTH = 340;
  const HEIGHT = 440;
  const ROW_HEIGHT = 28;

  const uid = $props.id();
  const listId = `${uid}-list`;

  let trigger: HTMLButtonElement | undefined = $state();
  let list: VirtualList<Item> | undefined = $state();

  let open = $state(false);
  let text = $state("");

  /** Position of the highlighted family among `options`. */
  let active = $state(0);

  // -------------------------------------------------------------------
  // Rows
  // -------------------------------------------------------------------

  /** Rows of one group, under its heading when it has one. */
  function group(id: string, families: Family[], heading?: string): Item[] {
    if (families.length === 0) return [];

    const disliked = id === "disliked";
    const rows = families.map((family) => ({
      key: `${id}:${family.id}`,
      family,
      disliked,
    }));

    return heading ? [{ key: id, heading }, ...rows] : rows;
  }

  // Built only while open: a closed picker costs nothing
  const items: Item[] = $derived.by(() => {
    if (!open) return [];

    const { userData } = fonts;
    const searching = !!text.trim();

    // Typed text wants the likeliest match first; browsing wants A to Z
    const found = fonts.search({
      text,
      sort: searching ? "popularity" : "name",
    });

    const verdict = (font: Family) => userData.verdict(font.id);

    const kept = found.filter((font) => verdict(font) !== "disliked");
    const disliked = found.filter((font) => verdict(font) === "disliked");

    // A search is one ranked list; browsing gets the shortcuts on top
    if (searching) {
      return [
        ...group("found", kept),
        ...group("disliked", disliked, "Disliked"),
      ];
    }

    const liked = kept.filter((font) => verdict(font) === "liked");

    return [
      ...group("recent", fonts.recent, "Recent"),
      ...group("liked", liked, "Liked"),
      ...group("all", kept, "All fonts"),
      ...group("disliked", disliked, "Disliked"),
    ];
  });

  /** Indices into `items` of the rows that can be picked. */
  const options = $derived(
    items.flatMap((item, index) => ("family" in item ? [index] : [])),
  );

  const activeItem = $derived(items[options[active]]);

  // Every family there is, for the search field to say so
  const total = $derived(open ? fonts.search().length : 0);

  // -------------------------------------------------------------------
  // Open, close, pick
  // -------------------------------------------------------------------

  function show(): void {
    text = "";
    active = 0;
    open = true;
  }

  function close(): void {
    open = false;
  }

  function pick(item: Item | undefined): void {
    if (!item || !("family" in item)) return;

    close();
    trigger?.focus();
    onpick(item.family);
  }

  function search(typed: string): void {
    text = typed;
    highlight(0);
  }

  /** Move the highlight and keep it in view. */
  function highlight(position: number): void {
    active = position;

    // The first family sits under its heading: show that too
    list?.reveal(position === 0 ? 0 : options[position]);
  }

  /** The pointer highlights what it is over, without scrolling. */
  function point(index: number): void {
    if (options[active] !== index) active = options.indexOf(index);
  }

  function navigate(event: KeyboardEvent): void {
    const { key } = event;

    if (key === "Enter") {
      event.preventDefault();
      return pick(activeItem);
    }

    // Home and End belong to the text being typed
    if (key === "Home" || key === "End") return;

    const page = list?.pageSize() ?? 1;
    const target = keyTarget(key, active, options.length, page);
    if (target === undefined) return;

    event.preventDefault();
    highlight(target);
  }

  /** Opening from the keyboard: the arrows drop the list down. */
  function triggerKeys(event: KeyboardEvent): void {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;

    event.preventDefault();
    show();
  }
</script>

<button
  type="button"
  class="trigger"
  aria-label={label}
  aria-haspopup="listbox"
  aria-expanded={open}
  aria-busy={!!loading}
  data-anchor={anchor}
  bind:this={trigger}
  onclick={() => (open ? close() : show())}
  onkeydown={triggerKeys}
  {@attach keys ? tooltip(label, keys) : undefined}
>
  {#if loading}<Spinner />{/if}
  <span class="name" class:busy={!!loading}>{loading ?? name}</span>
  <span class="arrow"><Icon icon={IconSelect} size="sm" /></span>
</button>

<Popover
  label="Fonts"
  anchor={trigger}
  {open}
  onclose={close}
  width={WIDTH}
  height={HEIGHT}
>
  <div class="search">
    <TextField
      label="Search fonts"
      type="search"
      icon={IconSearch}
      placeholder="Search {total.toLocaleString()} fonts"
      value={text}
      onchange={search}
      onkey={navigate}
      autofocus
      attributes={{
        role: "combobox",
        "aria-expanded": true,
        "aria-controls": listId,
        "aria-activedescendant": activeItem && `${uid}-${activeItem.key}`,
      }}
    />
  </div>

  {#if options.length === 0}
    <p class="none">No font matches “{text.trim()}”</p>
  {:else}
    <VirtualList
      bind:this={list}
      label="Fonts"
      {items}
      rowHeight={ROW_HEIGHT}
      key={(item) => item.key}
      attributes={{ id: listId, role: "listbox" }}
    >
      {#snippet row(item, index, moving)}
        {#if "heading" in item}
          <div class="heading" role="presentation">{item.heading}</div>
        {:else}
          {@const current = item.family.id === value}

          <!-- The search field holds the focus and the keys -->
          <!-- svelte-ignore a11y_click_events_have_key_events -->
          <div
            class="option"
            class:disliked={item.disliked}
            role="option"
            tabindex="-1"
            id="{uid}-{item.key}"
            aria-selected={options[active] === index}
            onclick={() => pick(item)}
            onpointermove={() => point(index)}
          >
            <span class="mark">
              {#if current}<Icon icon={IconCheck} size="sm" />{/if}
            </span>

            <FontSample {fonts} family={item.family} size={15} quiet={moving} />

            {#if fonts.userData.verdict(item.family.id) === "liked"}
              <span class="liked"><Icon icon={IconLike} size="sm" /></span>
            {/if}

            <span class="source">{fonts.sourceLabel(item.family)}</span>
          </div>
        {/if}
      {/snippet}
    </VirtualList>
  {/if}

  <footer class="foot">
    <SystemAccess {fonts} compact />

    <span class="hints">
      <Kbd key="↑↓" /> move
      <Kbd key="Enter" /> pick
      <Kbd key="Esc" /> close
    </span>
  </footer>
</Popover>

<style>
  /* --- Button ------------------------------------------------------- */

  .trigger {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-sm);
    min-width: 0;
    height: var(--control-md);
    padding: 0 var(--space-sm) 0 var(--space-md);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    background: var(--raised);
    cursor: pointer;
    text-align: left;
    transition: background var(--ease);
  }

  .trigger:hover,
  .trigger[aria-expanded="true"] {
    border-color: var(--line-strong);
    background: var(--raised-hover);
  }

  .name {
    flex: 1;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .name.busy {
    color: var(--ink-muted);
  }

  .arrow {
    display: grid;
    color: var(--ink-muted);
  }

  /* --- List --------------------------------------------------------- */

  .search {
    display: flex;
    padding: var(--space-md);
    border-bottom: var(--hairline) solid var(--line);
  }

  .heading {
    display: flex;
    align-items: end;
    padding: 0 var(--space-lg) var(--space-xs);

    color: var(--ink-faint);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
    margin: 0 var(--space-xs);
    padding: 0 var(--space-md) 0 var(--space-xs);
    border-radius: var(--radius-sm);

    cursor: pointer;
  }

  .option[aria-selected="true"] {
    background: var(--accent-wash);
  }

  .option.disliked {
    color: var(--ink-faint);
  }

  .mark {
    display: grid;
    flex: none;
    width: var(--icon-sm);

    color: var(--accent);
  }

  .liked {
    display: grid;
    color: var(--ink-faint);
  }

  .source {
    flex: none;

    color: var(--ink-faint);
    font-size: var(--text-sm);
  }

  .none {
    flex: 1;
    margin: 0;
    padding: var(--space-2xl) var(--space-lg);

    color: var(--ink-muted);
    overflow-wrap: anywhere;
    text-align: center;
  }

  /* --- Footer ------------------------------------------------------- */

  .foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-sm) var(--space-md);
    min-height: calc(var(--control-md) + var(--space-sm));
    padding: var(--space-xs) var(--space-md);
    border-top: var(--hairline) solid var(--line);

    color: var(--ink-faint);
    font-size: var(--text-sm);
  }

  .hints {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-xs);
    margin-left: auto;
  }
</style>
