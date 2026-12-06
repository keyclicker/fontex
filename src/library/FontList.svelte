<!--
@component
The Library list: every family the filters let through, one row each,
drawn in its own font. The selected row is kept in view, whatever
selects it.
-->
<script lang="ts">
  import { untrack } from "svelte";

  import type { Family } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import VirtualList from "../ui/VirtualList.svelte";
  import FontRow from "./FontRow.svelte";
  import { type LibraryStore, rowHeight } from "./library.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    /** A row's list button was pressed; `anchor` is that button. */
    onlists: (family: Family, anchor: HTMLElement) => void;
    /** A row was double-clicked. */
    onopen: (family: Family) => void;
  }

  let { store, fonts, onlists, onopen }: Props = $props();

  const uid = $props.id();
  const rowId = (family: Family): string => `${uid}-${family.id}`;

  let list: VirtualList<Family> | undefined = $state();

  let opened = false;

  // Open on the selected family; a new search or filter starts on top
  $effect(() => {
    void [store.text, store.state.filters, store.state.sort];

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
</script>

<VirtualList
  bind:this={list}
  label="Fonts"
  items={store.results}
  rowHeight={rowHeight(store.state.previewSize)}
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
      quiet={moving || store.settling}
      onlists={(anchor) => onlists(family, anchor)}
      onopen={() => onopen(family)}
    />
  {/snippet}
</VirtualList>
