<!--
@component
How the list draws its fonts: the text, its size, and the style each
family is drawn in, where it has it. The body of the sidebar's
Preview section; the knobs are laid out as Inspect's.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import Segmented, { type Segment } from "../ui/Segmented.svelte";
  import Slider from "../ui/Slider.svelte";
  import TextArea from "../ui/TextArea.svelte";
  import {
    type LibraryStore,
    PREVIEW_SIZE_LIMITS,
    PREVIEW_WEIGHT_LIMITS,
  } from "./library.svelte";

  interface Props {
    store: LibraryStore;
  }

  let { store }: Props = $props();

  /** Every hundred of the weight scale: where the slider stops. */
  const WEIGHTS = Array.from(
    { length: 9 },
    (_, i) => PREVIEW_WEIGHT_LIMITS.min + i * PREVIEW_WEIGHT_LIMITS.step,
  );

  type Slope = "upright" | "italic";

  const SLOPES: readonly Segment<Slope>[] = [
    { value: "upright", label: "Upright" },
    {
      value: "italic",
      label: "Italic",
      hint: "Preview in italic, where a font has one",
      keys: shortcut("library.italic"),
    },
  ];

  const style = $derived(store.state.previewStyle);
</script>

<!-- Two lines: a sentence fits the rail without scrolling sideways -->
<TextArea
  label="Preview text"
  rows={2}
  placeholder="Preview text: each font's name when empty"
  value={store.state.previewText}
  onchange={(text) => store.setPreviewText(text)}
/>

<div class="knob">
  <span class="title">Size</span>
  <Slider
    label="Preview size"
    {...PREVIEW_SIZE_LIMITS}
    step={1}
    value={store.state.previewSize}
    onchange={(size) => store.setPreviewSize(size)}
  />
</div>

<div class="knob">
  <span class="title">Weight</span>
  <Slider
    label="Preview weight"
    {...PREVIEW_WEIGHT_LIMITS}
    stops={WEIGHTS}
    value={style.weight}
    onchange={(weight) => store.setPreviewWeight(weight)}
  />
</div>

<Segmented
  label="Upright or italic"
  segments={SLOPES}
  value={style.italic ? "italic" : "upright"}
  onchange={(slope) => store.setPreviewItalic(slope === "italic")}
/>

<style>
  /* A title over its slider, as an Inspect knob */
  .knob {
    display: grid;
    gap: var(--space-2xs);
    grid-template-columns: minmax(0, 1fr);
  }

  .title {
    display: flex;
    align-items: center;
    height: var(--control-sm);

    color: var(--ink-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }
</style>
