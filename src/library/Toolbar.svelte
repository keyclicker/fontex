<!--
@component
The Library toolbar: how the list draws its fonts. Preview text and
order on top; size, weight and italic below. What narrows the list is
in the sidebar.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import { IconPreviewText } from "../ui/icons";
  import Select, { type Choice } from "../ui/Select.svelte";
  import Slider from "../ui/Slider.svelte";
  import TextField from "../ui/TextField.svelte";
  import {
    type LibraryStore,
    PREVIEW_SIZE_LIMITS,
    PREVIEW_WEIGHT_LIMITS,
    type Sort,
  } from "./library.svelte";

  interface Props {
    store: LibraryStore;
  }

  let { store }: Props = $props();

  const SORT_CHOICES: readonly Choice<Sort>[] = [
    { value: "name", label: "By name" },
    { value: "popularity", label: "By popularity" },
    { value: "rating", label: "By rating" },
  ];

  /** Every hundred of the weight scale: where the slider stops. */
  const WEIGHTS = Array.from(
    { length: 9 },
    (_, i) => PREVIEW_WEIGHT_LIMITS.min + i * PREVIEW_WEIGHT_LIMITS.step,
  );

  const style = $derived(store.state.previewStyle);
</script>

<header class="toolbar">
  <div class="group">
    <TextField
      label="Preview text"
      icon={IconPreviewText}
      placeholder="Preview text: each font's name when empty"
      value={store.state.previewText}
      onchange={(text) => store.setPreviewText(text)}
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

  <div class="group">
    <span class="label">Size</span>
    <div class="slider">
      <Slider
        label="Preview size"
        {...PREVIEW_SIZE_LIMITS}
        step={1}
        value={store.state.previewSize}
        onchange={(size) => store.setPreviewSize(size)}
      />
    </div>

    <span class="label">Weight</span>
    <div class="slider">
      <Slider
        label="Preview weight"
        {...PREVIEW_WEIGHT_LIMITS}
        stops={WEIGHTS}
        value={style.weight}
        onchange={(weight) => store.setPreviewWeight(weight)}
      />
    </div>

    <Button
      pressed={style.italic}
      hint="Preview in italic, where a font has one"
      keys={shortcut("library.italic")}
      onclick={() => store.setPreviewItalic(!style.italic)}
    >
      Italic
    </Button>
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

  .order {
    display: flex;
    flex: none;
    width: 136px;
  }

  .label {
    flex: none;

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  /* The sliders share what the label and the button leave */
  .slider {
    display: flex;
    flex: 1;
    min-width: 0;
    max-width: 240px;
    margin-right: var(--space-md);
  }
</style>
