<!--
@component
Picks one font family out of the whole catalog. A button shows the
current one, as a field or as plain text, or an icon alone for a
picker that adds a family; it opens a searchable list where every
family is drawn in its own font.

Recently used and high-rated families come first, low-rated ones
last. Type to search; arrows, Page Up/Down and Enter work from the
search field; Escape closes.
-->
<script lang="ts" module>
  import { type Family, isHighRating, isLowRating } from "../catalog";

  /**
   * One row of the list: a family, or the heading of a group. `key`
   * tells apart the rows of a family that is in several groups.
   */
  type Item =
    | { key: string; heading: string }
    | { key: string; family: Family; low: boolean };
</script>

<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import FontSample from "./FontSample.svelte";
  import Icon from "./Icon.svelte";
  import {
    IconCheck,
    type IconComponent,
    IconSearch,
    IconSelect,
  } from "./icons";
  import Kbd from "./Kbd.svelte";
  import { keyTarget } from "./list-keys";
  import Popover from "./Popover.svelte";
  import Spinner from "./Spinner.svelte";
  import Stars from "./Stars.svelte";
  import SystemAccess from "./SystemAccess.svelte";
  import TextField from "./TextField.svelte";
  import { tooltip } from "./tooltip.svelte";
  import VirtualList from "./VirtualList.svelte";

  interface Props {
    fonts: Fonts;
    /** Names the picker for screen readers, e.g. `Font of layer B`. */
    label: string;
    /** Id of the current family; none for a picker that adds one. */
    value?: string;
    /** What the button shows: the current family's name. */
    name?: string;
    /**
     * How the button looks: a field, text that blends into what holds
     * it, or `icon` alone.
     */
    look?: "field" | "plain" | "icon";
    /** The icon of an `icon` button. */
    icon?: IconComponent;
    /** Can't be opened now; `hint` says why. */
    disabled?: boolean;
    /** Tooltip text, the label by default. */
    hint?: string;
    /** Name of a family being loaded; the button shows it, busy. */
    loading?: string;
    onpick: (family: Family) => void;
    /** The button's name for `pressAnchor`. */
    anchor?: string;
    /** Keyboard shortcut; gives the button a tooltip to show it in. */
    keys?: string;
  }

  let {
    fonts,
    label,
    value,
    name = "",
    look = "field",
    icon,
    disabled = false,
    hint,
    loading,
    onpick,
    anchor,
    keys,
  }: Props = $props();

  // A button with no text to read always gets a tooltip
  const tip = $derived(
    keys || hint || look === "icon" ? tooltip(hint ?? label, keys) : undefined,
  );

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

    const low = id === "low";
    const rows = families.map((family) => ({
      key: `${id}:${family.id}`,
      family,
      low,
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

    const rating = (font: Family) => userData.rating(font.id);

    const rest = found.filter((font) => !isLowRating(rating(font)));
    const low = found.filter((font) => isLowRating(rating(font)));

    // A search is one ranked list; browsing gets the shortcuts on top
    if (searching) {
      return [...group("found", rest), ...group("low", low, "Low rated")];
    }

    // The sort is stable: A to Z among equals
    const high = rest
      .filter((font) => isHighRating(rating(font)))
      .sort((a, b) => rating(b) - rating(a));

    return [
      ...group("recent", fonts.recent, "Recent"),
      ...group("high", high, "Top rated"),
      ...group("all", rest, "All fonts"),
      ...group("low", low, "Low rated"),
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
  data-look={look}
  aria-label={label}
  aria-haspopup="listbox"
  aria-expanded={open}
  aria-busy={!!loading}
  {disabled}
  data-anchor={anchor}
  bind:this={trigger}
  onclick={() => (open ? close() : show())}
  onkeydown={triggerKeys}
  {@attach tip}
>
  {#if look === "icon" && icon}
    <Icon {icon} size="sm" />
  {:else}
    {#if loading}<Spinner />{/if}
    <span class="name" class:busy={!!loading}>{loading ?? name}</span>
    {#if look === "field"}
      <span class="arrow"><Icon icon={IconSelect} size="sm" /></span>
    {/if}
  {/if}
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
            class:low={item.low}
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

            <Stars value={fonts.userData.rating(item.family.id)} />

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

  /* Text that blends in: the row it sits in is the field */
  .trigger[data-look="plain"] {
    height: var(--control-sm);
    padding: 0 var(--space-xs);
    border-color: transparent;

    background: transparent;
    color: inherit;
  }

  .trigger[data-look="plain"]:hover,
  .trigger[data-look="plain"][aria-expanded="true"] {
    border-color: transparent;
    background: var(--hover);
  }

  /* An icon alone, as an `IconButton` of size `sm` */
  .trigger[data-look="icon"] {
    flex: none;
    justify-content: center;
    width: var(--control-sm);
    height: var(--control-sm);
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);

    background: transparent;
    color: var(--ink-muted);
  }

  .trigger[data-look="icon"]:hover:enabled,
  .trigger[data-look="icon"][aria-expanded="true"] {
    background: var(--hover);
    color: var(--ink);
  }

  .trigger:disabled {
    color: var(--ink-faint);
    cursor: default;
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

  .option.low {
    color: var(--ink-faint);
  }

  .mark {
    display: grid;
    flex: none;
    width: var(--icon-sm);

    color: var(--accent);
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
