<!--
@component
The Library toolbar: what to find (search, category, variable only,
order) and how to show it (preview text and size).
-->
<script lang="ts">
  import { CATEGORIES } from "../catalog";
  import { ANCHOR, shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import { IconPreviewText, IconSearch } from "../ui/icons";
  import Select, { type Choice } from "../ui/Select.svelte";
  import Slider from "../ui/Slider.svelte";
  import TextField from "../ui/TextField.svelte";
  import {
    CATEGORY_LABELS,
    type LibraryState,
    type LibraryStore,
    PREVIEW_SIZE_LIMITS,
    type Sort,
  } from "./library.svelte";

  interface Props {
    store: LibraryStore;
  }

  let { store }: Props = $props();

  const CATEGORY_CHOICES: readonly Choice<LibraryState["category"]>[] = [
    { value: "all", label: "All categories" },
    ...CATEGORIES.map((value) => ({ value, label: CATEGORY_LABELS[value] })),
  ];

  const SORT_CHOICES: readonly Choice<Sort>[] = [
    { value: "name", label: "By name" },
    { value: "popularity", label: "By popularity" },
    { value: "rating", label: "By rating" },
  ];

  const count = $derived(store.results.length);
</script>

<header class="toolbar">
  <div class="group find">
    <TextField
      label="Search fonts"
      type="search"
      icon={IconSearch}
      placeholder="Search"
      value={store.text}
      onchange={(text) => store.setText(text)}
      oncancel={store.text ? () => store.setText("") : undefined}
      anchor={ANCHOR.search}
      keys={shortcut("library.search")}
    />

    <div class="choice">
      <Select
        label="Category"
        choices={CATEGORY_CHOICES}
        value={store.state.category}
        onchange={(category) => store.setCategory(category)}
      />
    </div>

    <Button
      pressed={store.state.variableOnly}
      hint="Only families with a variation axis"
      keys={shortcut("library.variable")}
      onclick={() => store.setVariableOnly(!store.state.variableOnly)}
    >
      Variable
    </Button>

    <div class="choice">
      <Select
        label="Order"
        choices={SORT_CHOICES}
        value={store.state.sort}
        onchange={(sort) => store.setSort(sort)}
      />
    </div>
  </div>

  <div class="group show">
    <TextField
      label="Preview text"
      icon={IconPreviewText}
      placeholder="Preview text: each font's name when empty"
      value={store.state.previewText}
      onchange={(text) => store.setPreviewText(text)}
    />

    <div class="size">
      <Slider
        label="Preview size"
        {...PREVIEW_SIZE_LIMITS}
        step={1}
        value={store.state.previewSize}
        onchange={(size) => store.setPreviewSize(size)}
      />
    </div>

    <span class="count" role="status">
      {count.toLocaleString()}
      {count === 1 ? "font" : "fonts"}
    </span>
  </div>
</header>

<style>
  .toolbar {
    display: grid;
    gap: var(--space-md);
    padding: var(--space-md) var(--space-lg);
    border-bottom: var(--hairline) solid var(--line);

    background: var(--panel);
  }

  .group {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
  }

  /* The text fields get the room the fixed controls leave */
  .choice {
    display: flex;
    flex: none;
    width: 136px;
  }

  .size {
    display: flex;
    flex: none;
    width: 200px;
  }

  .count {
    flex: none;
    min-width: 76px;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    text-align: right;
  }
</style>
