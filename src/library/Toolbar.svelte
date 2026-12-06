<!--
@component
The Library toolbar: what to find. The search and the order on top;
under them how many fonts are left, what narrows them, and a way to
drop it all. How the fonts are drawn and the filters are in the
sidebar.
-->
<script lang="ts">
  import { ANCHOR, shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import { IconSearch } from "../ui/icons";
  import Select, { type Choice } from "../ui/Select.svelte";
  import TextField from "../ui/TextField.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import type { LibraryStore, Sort } from "./library.svelte";

  interface Props {
    store: LibraryStore;
  }

  let { store }: Props = $props();

  const SORT_CHOICES: readonly Choice<Sort>[] = [
    { value: "name", label: "By name" },
    { value: "popularity", label: "By popularity" },
    { value: "rating", label: "By rating" },
  ];
</script>

<header class="toolbar">
  <div class="find">
    <TextField
      label="Search fonts"
      type="search"
      icon={IconSearch}
      placeholder="Search fonts"
      value={store.text}
      onchange={(text) => store.setText(text)}
      oncancel={store.text ? () => store.setText("") : undefined}
      anchor={ANCHOR.search}
      keys={shortcut("library.search")}
    />

    <div class="order">
      <Select
        label="Order"
        choices={SORT_CHOICES}
        value={store.state.sort}
        onchange={(sort) => store.setSort(sort)}
      />
    </div>
  </div>

  <!-- Always this tall: the list never moves under the pointer -->
  <div class="status">
    <p class="said">
      <span class="total" role="status">
        {#if store.filtered}
          {store.results.length.toLocaleString()} of
        {/if}
        {store.everything.total.toLocaleString()} fonts
      </span>

      <!-- One line, cut short: the tooltip and the sidebar say the rest -->
      {#if store.active}
        <span class="active" {@attach tooltip(store.active)}>
          {store.active}
        </span>
      {/if}
    </p>

    <Button
      size="sm"
      disabled={!store.filtered}
      hint="Clear the search and every filter"
      keys={shortcut("library.clear-filters")}
      onclick={() => store.clearFilters()}
    >
      Clear
    </Button>
  </div>
</header>

<style>
  .toolbar {
    display: grid;
    gap: var(--space-sm);
    padding: var(--space-md) var(--space-lg) var(--space-sm);
    border-bottom: var(--hairline) solid var(--line);

    background: var(--panel);
  }

  .find {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
  }

  .order {
    display: flex;
    flex: none;
    width: 136px;
  }

  .status {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
    min-height: var(--control-sm);
  }

  /* How many are left and why: the room Clear leaves */
  .said {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: var(--space-md);
    min-width: 0;
    margin: 0;
  }

  .total {
    flex: none;

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  .active {
    min-width: 0;
    overflow: hidden;

    color: var(--accent);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
