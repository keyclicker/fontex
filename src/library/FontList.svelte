<!--
@component
The Library list: every family of the current scope, one row each,
drawn in its own font. The selected row is kept in view, whatever
selects it; the list button of a row opens that font's lists.
-->
<script lang="ts">
  import { untrack } from "svelte";

  import type { Family } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import Popover from "../ui/Popover.svelte";
  import VirtualList from "../ui/VirtualList.svelte";
  import FontRow from "./FontRow.svelte";
  import type { LibraryStore } from "./library.svelte";
  import ListChecks from "./ListChecks.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  // Caption line, sample padding and the row's hairline, in CSS px
  const ROW_CHROME = 40;

  // Sample line height, as in `FontRow`
  const LINE_HEIGHT = 1.3;

  const uid = $props.id();
  const rowId = (family: Family): string => `${uid}-${family.id}`;

  let list: VirtualList<Family> | undefined = $state();

  const rowHeight = $derived(
    ROW_CHROME + Math.ceil(store.state.previewSize * LINE_HEIGHT),
  );

  let opened = false;

  // Open on the selected family; a new search or scope starts on top
  $effect(() => {
    void [store.text, store.state.scope, store.state.category];
    void [store.state.variableOnly, store.state.sort];

    list?.reveal(opened ? 0 : Math.max(0, untrack(selectedIndex)));
    opened = true;
  });

  // -------------------------------------------------------------------
  // Selection
  // -------------------------------------------------------------------

  /** Where the selected family is in the list; `-1` when it isn't. */
  function selectedIndex(): number {
    return store.results.findIndex(
      (family) => family.id === store.state.selected,
    );
  }

  // Scroll to a row that got selected: by a key, most of the time
  $effect(() => {
    void store.state.selected;

    const index = untrack(selectedIndex);
    if (index >= 0) list?.reveal(index);
  });

  // The store pages by as many rows as the list shows
  $effect(() => {
    if (list) store.page = list.pageSize();
  });

  // -------------------------------------------------------------------
  // Lists menu
  // -------------------------------------------------------------------

  /** The open lists menu: whose it is, and the button it hangs on. */
  let menu: { family: Family; anchor: HTMLElement } | undefined =
    $state.raw();
</script>

<VirtualList
  bind:this={list}
  label="Fonts"
  items={store.results}
  {rowHeight}
  key={(family) => family.id}
  attributes={{
    role: "listbox",
    tabindex: 0,
    "aria-activedescendant": store.selected && rowId(store.selected),
  }}
>
  {#snippet row(family, _index, moving)}
    <FontRow
      {store}
      {fonts}
      {family}
      id={rowId(family)}
      quiet={moving || store.typing}
      onlists={(anchor) => (menu = { family, anchor })}
    />
  {/snippet}
</VirtualList>

<Popover
  label="Lists"
  anchor={menu?.anchor}
  open={!!menu}
  onclose={() => (menu = undefined)}
  width={220}
>
  {#if menu}
    <div class="menu">
      <ListChecks {fonts} family={menu.family} />
    </div>
  {/if}
</Popover>

<style>
  .menu {
    padding: var(--space-sm);
    overflow-y: auto;
  }
</style>
