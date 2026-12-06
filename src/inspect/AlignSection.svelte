<!--
@component
The Align section of the panel: how A's text is laid against B's, in
Versus, and the height B is scaled to share with A, in Versus and in
Glyphs.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import PanelSection from "../ui/PanelSection.svelte";
  import Segmented, { type Segment } from "../ui/Segmented.svelte";
  import {
    type AlignMode,
    matchHeight,
    type SizeMatch,
    UNIT_LIMIT,
  } from "./align";
  import { type InspectStore, VARIANT_IDS } from "./inspect.svelte";

  interface Props {
    store: InspectStore;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, open, ontoggle }: Props = $props();

  // -------------------------------------------------------------------
  // Alignment
  // -------------------------------------------------------------------

  const ALIGNS: readonly Segment<AlignMode>[] = [
    {
      value: "natural",
      label: "Natural",
      keys: shortcut("inspect.align-natural"),
    },
    { value: "lines", label: "Lines", keys: shortcut("inspect.align-lines") },
    { value: "words", label: "Words", keys: shortcut("inspect.align-words") },
    {
      value: "letters",
      label: "Letters",
      keys: shortcut("inspect.align-letters"),
    },
  ];

  const ALIGN_HINTS: Record<AlignMode, string> = {
    natural: "A and B each wrap on their own, so their lines drift apart.",
    lines: "A line holds the same words in A and B, spaced as each font does.",
    words:
      "A word starts at the same place in A and B: " +
      "the narrower one gets the wider gaps. " +
      `The first ${UNIT_LIMIT.words} words show.`,
    letters:
      "A character sits in the same slot in A and B, " +
      "with no kerning or ligatures across slots. " +
      `The first ${UNIT_LIMIT.letters} characters show.`,
  };

  // -------------------------------------------------------------------
  // Size matching
  // -------------------------------------------------------------------

  const MATCHES: readonly Segment<SizeMatch>[] = [
    { value: "off", label: "Size as set", keys: shortcut("inspect.match") },
    {
      value: "x-height",
      label: "x-height",
      hint: "B at the size where its x is as tall as A's",
    },
    {
      value: "cap-height",
      label: "Cap height",
      hint: "B at the size where its capitals are as tall as A's",
    },
  ];

  const HEIGHTS = {
    "x-height": "x-height",
    "cap-height": "cap height",
  } as const;

  /** What size matching did, or which font keeps it from working. */
  const matchHint = $derived.by(() => {
    const { match } = store.state;
    if (match === "off") return undefined;

    const size = store.matchedSize;
    const height = HEIGHTS[match];

    if (size !== undefined) {
      return `B is set at ${size}px: its ${height} equals A's.`;
    }

    const without = VARIANT_IDS.find((id) => {
      const metrics = store.info(id)?.metrics;

      return metrics && matchHeight(metrics, match) === undefined;
    });

    return (
      without &&
      `${store.fontName(without)} states no ${height}: sizes stay as set.`
    );
  });
</script>

<PanelSection title="Align" {open} {ontoggle}>
  <!-- Only text lines up: the characters sit in cells of their own -->
  {#if store.mode === "versus"}
    <Segmented
      label="Alignment of A and B"
      segments={ALIGNS}
      value={store.state.align}
      onchange={(mode) => store.setAlign(mode)}
    />
    <p class="hint">{ALIGN_HINTS[store.state.align]}</p>
  {/if}

  <Segmented
    label="Size matching"
    segments={MATCHES}
    value={store.state.match}
    onchange={(match) => store.setMatch(match)}
  />
  {#if matchHint}<p class="hint">{matchHint}</p>{/if}
</PanelSection>

<style>
  .hint {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }
</style>
