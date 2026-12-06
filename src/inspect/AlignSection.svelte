<!--
@component
The Align section of the panel: how the layers' texts are laid against
each other, in Compare, and the height every layer is scaled to share
with the first visible one, in Compare and in Characters.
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
  import { type InspectStore, letterOf } from "./inspect.svelte";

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
    natural: "Each layer wraps on its own, so their lines drift apart.",
    lines:
      "A line holds the same words in every layer, spaced as each font " +
      "does.",
    words:
      "A word starts at the same place in every layer: " +
      "the narrower ones get the wider gaps. " +
      `The first ${UNIT_LIMIT.words} words show.`,
    letters:
      "A character sits in the same slot in every layer, " +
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
      hint: "Each layer at the size where its x is as tall as the first's",
    },
    {
      value: "cap-height",
      label: "Cap height",
      hint:
        "Each layer at the size where its capitals are as tall as the " +
        "first's",
    },
  ];

  const HEIGHTS = {
    "x-height": "x-height",
    "cap-height": "cap height",
  } as const;

  /** What size matching did, or which font keeps it from working. */
  const matchHint = $derived.by(() => {
    const { match } = store.state;
    const reference = store.reference;
    if (match === "off" || !reference) return undefined;

    const height = HEIGHTS[match];

    const without = store.visible.find((id) => {
      const metrics = store.info(id)?.metrics;

      return metrics && matchHeight(metrics, match) === undefined;
    });

    if (without) {
      const name = store.fontName(without);

      return `${name} states no ${height}: its size stays as set.`;
    }

    const sizes = store.visible
      .filter((id) => id !== reference)
      .flatMap((id) => {
        const size = store.matchedSize(id);

        return size === undefined ? [] : [`${letterOf(id)} ${size}px`];
      });

    return sizes.length
      ? `Matched to ${letterOf(reference)}'s ${height}: ${sizes.join(", ")}.`
      : undefined;
  });
</script>

<PanelSection title="Align" {open} {ontoggle}>
  <!-- Only text lines up: the characters sit in cells of their own -->
  {#if store.mode === "compare"}
    <Segmented
      label="Alignment of the layers"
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
