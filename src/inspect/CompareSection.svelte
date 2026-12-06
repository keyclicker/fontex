<!--
@component
The Compare section of the panel: how Versus and Glyphs lay A and B
out, split or overlaid, and the options of each.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import IconButton from "../ui/IconButton.svelte";
  import { IconColumns, IconRows, IconSwap } from "../ui/icons";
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
      "A left, B right. " +
      "A stage too narrow for two columns shows rows instead.",
    rows: "A above B, each at the full width of the stage.",
  };

  const OVERLAY_HINTS: Record<OverlayStyle, string> = {
    tint:
      "A warm, B cool; where they agree the ink goes neutral. " +
      "Blending may switch text to grayscale antialiasing.",
    difference:
      "Only pixels that differ light up. " +
      "Blending may switch text to grayscale antialiasing.",
  };

  const SOLO_HINT =
    `${shortcut("inspect.solo-a")} shows A alone, ` +
    `${shortcut("inspect.solo-b")} B alone, natively drawn; ` +
    "the same key again brings the overlay back. " +
    "So does a click on a label above the text.";
</script>

<PanelSection title="Compare" {open} {ontoggle}>
  {#snippet actions()}
    <IconButton
      icon={IconSwap}
      label="Swap A and B"
      size="sm"
      keys={shortcut("inspect.swap")}
      disabled={!store.swappable}
      onclick={() => store.swap()}
    />
  {/snippet}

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
    <p class="hint">{SOLO_HINT}</p>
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
