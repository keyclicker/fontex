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
  import Tag from "../ui/Tag.svelte";
  import TextField from "../ui/TextField.svelte";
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

    </p>

    <!-- One line, cut short: the sidebar says the rest -->
    <ul class="narrowing" aria-label="What narrows the list">
      {#each store.narrowing as { id, label } (id)}
        <li>
          <Tag
            tone="accent"
            removeLabel={`Remove ${label}`}
            onremove={() => store.dropNarrowing(id)}
          >
            {label}
          </Tag>
        </li>
      {/each}
    </ul>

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

  .said {
    flex: none;
    margin: 0;
  }

  /* Why so few are left: the room Clear leaves */
  .narrowing {
    display: flex;
    flex: 1;
    gap: var(--space-xs);
    min-width: 0;
    margin: 0;
    padding: 0;
    overflow: hidden;

    list-style: none;
  }

  .total {
    flex: none;

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }
</style>
