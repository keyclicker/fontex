<!--
@component
The Compare section of the panel: how Compare and Characters lay the
visible layers out, split or overlaid, and the options of each.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import { IconColumns, IconRows } from "../ui/icons";
  import PanelSection from "../ui/PanelSection.svelte";
  import Segmented, { type Segment } from "../ui/Segmented.svelte";
  import type {
    CompareMode,
    InspectStore,
    OverlayStyle,
    SplitDirection,
  } from "./inspect.svelte";

  interface Props {
    store: InspectStore;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, open, ontoggle }: Props = $props();

  const MODES: readonly Segment<CompareMode>[] = [
    { value: "split", label: "Split", keys: shortcut("inspect.split") },
    { value: "overlay", label: "Overlay", keys: shortcut("inspect.overlay") },
  ];

  // One key flips the direction: each segment shows it
  const DIRECTIONS: readonly Segment<SplitDirection>[] = [
    {
      value: "columns",
      label: "Columns",
      icon: IconColumns,
      keys: shortcut("inspect.direction"),
    },
    {
      value: "rows",
      label: "Rows",
      icon: IconRows,
      keys: shortcut("inspect.direction"),
    },
  ];

  const STYLES: readonly Segment<OverlayStyle>[] = [
    { value: "tint", label: "Tint", keys: shortcut("inspect.tint") },
    {
      value: "difference",
      label: "Difference",
      keys: shortcut("inspect.difference"),
    },
  ];

  const SPLIT_HINTS: Record<SplitDirection, string> = {
    columns:
      "A column per layer, the top one left. " +
      "A stage too narrow for columns shows rows instead.",
    rows: "A row per layer, the top one first, each at the full width.",
  };

  const OVERLAY_HINTS: Record<OverlayStyle, string> = {
    tint:
      "Each layer in its colour, the top one on top; where they agree " +
      "the ink darkens. Blending may switch text to grayscale " +
      "antialiasing; a layer alone is drawn as it is.",
    difference:
      "The top two visible layers: only pixels that differ light up. " +
      "Blending may switch text to grayscale antialiasing.",
  };

  const EYE_HINT =
    `Hide layers with their eye, or ${shortcut("inspect.visible")} for ` +
    "the selected one.";
</script>

<PanelSection title="Compare" {open} {ontoggle}>
  <Segmented
    label="Compare"
    segments={MODES}
    value={store.state.compare}
    onchange={(mode) => store.setCompare(mode)}
  />

  {#if store.state.compare === "split"}
    <Segmented
      label="Split direction"
      segments={DIRECTIONS}
      value={store.state.split}
      onchange={(direction) => store.setSplit(direction)}
    />
    <p class="hint">{SPLIT_HINTS[store.state.split]}</p>
  {:else}
    <Segmented
      label="Overlay style"
      segments={STYLES}
      value={store.state.overlay}
      onchange={(style) => store.setOverlay(style)}
    />
    <p class="hint">{OVERLAY_HINTS[store.state.overlay]}</p>
    <p class="hint">{EYE_HINT}</p>
  {/if}
</PanelSection>

<style>
  .hint {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
</style>
