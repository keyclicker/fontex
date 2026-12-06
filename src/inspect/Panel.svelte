<!--
@component
The Inspect side panel: how to compare A and B, what the stage shows,
how A and B line up, the fonts and the style knobs, then what the font
files hold: features to switch, and facts to read.

A control never changes what is above it: what it brings or takes
away comes below it.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import { ANCHOR, shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import {
    IconCharacters,
    IconColumns,
    IconFile,
    IconPreviewText,
    IconRows,
    IconSwap,
  } from "../ui/icons";
  import PanelSection from "../ui/PanelSection.svelte";
  import Segmented, { type Segment } from "../ui/Segmented.svelte";
  import TextArea from "../ui/TextArea.svelte";
  import TextField from "../ui/TextField.svelte";
  import AboutSection from "./AboutSection.svelte";
  import {
    type AlignMode,
    matchHeight,
    type SizeMatch,
    UNIT_LIMIT,
  } from "./align";
  import AxisKnob from "./AxisKnob.svelte";
  import FeaturesSection from "./FeaturesSection.svelte";
  import FontKnob from "./FontKnob.svelte";
  import {
    ABOUT_SECTION,
    ALIGN_SECTION,
    type CompareMode,
    featuresSection,
    type InspectStore,
    type OverlayStyle,
    type SplitDirection,
    type StageContent,
    VARIANT_IDS,
  } from "./inspect.svelte";
  import { SAMPLES } from "./samples";
  import SizeKnob from "./SizeKnob.svelte";

  interface Props {
    store: InspectStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  /** Open state and toggle of the section saved under `id`. */
  const section = (id: string) => ({
    open: !store.state.collapsed[id],
    ontoggle: (open: boolean) => store.setCollapsed(id, !open),
  });

  // -------------------------------------------------------------------
  // Compare
  // -------------------------------------------------------------------

  const MODES: readonly Segment<CompareMode>[] = [
    { value: "off", label: "Off" },
    { value: "split", label: "Split", keys: shortcut("inspect.split") },
    { value: "overlay", label: "Overlay", keys: shortcut("inspect.overlay") },
  ];

  const DIRECTIONS: readonly Segment<SplitDirection>[] = [
    {
      value: "columns",
      label: "Columns",
      icon: IconColumns,
      keys: shortcut("inspect.columns"),
    },
    {
      value: "rows",
      label: "Rows",
      icon: IconRows,
      keys: shortcut("inspect.rows"),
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

  // -------------------------------------------------------------------
  // Sample
  // -------------------------------------------------------------------

  const CONTENTS: readonly Segment<StageContent>[] = [
    { value: "text", label: "Text", icon: IconPreviewText },
    {
      value: "characters",
      label: "Characters",
      icon: IconCharacters,
      keys: shortcut("inspect.characters"),
    },
  ];

  // -------------------------------------------------------------------
  // Align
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

  // -------------------------------------------------------------------
  // Fonts
  // -------------------------------------------------------------------

  const FONT_FILE_TYPES = ".ttf,.otf,.woff,.woff2";

  let picker: HTMLInputElement | undefined = $state();

  function loadPicked(): void {
    for (const file of picker!.files ?? []) void store.addFontFile(file);

    picker!.value = "";
  }

  // -------------------------------------------------------------------
  // Style
  // -------------------------------------------------------------------

  // Weight, size, optical size, then any other axis
  const PINNED_AXES = ["wght", "opsz"];

  const otherAxes = $derived(
    store.axisTags.filter((tag) => !PINNED_AXES.includes(tag)),
  );

  const has = (tag: string): boolean => store.axisTags.includes(tag);
</script>

<PanelSection title="Compare" {...section("compare")}>
  {#snippet actions()}
    <!-- Always there: the choice below must not change the header -->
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
  {:else if store.state.compare === "overlay"}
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

<PanelSection title="Sample" {...section("sample")}>
  <Segmented
    label="What the stage shows"
    segments={CONTENTS}
    value={store.state.content}
    onchange={(content) => store.setContent(content)}
  />

  {#if store.state.content === "text"}
    <TextArea
      label="Sample text"
      value={store.state.text}
      onchange={(text) => store.setText(text)}
      anchor={ANCHOR.sampleText}
    />

    <div class="row">
      {#each SAMPLES as sample (sample.label)}
        <Button size="sm" onclick={() => store.setText(sample.text)}>
          {sample.label}
        </Button>
      {/each}
    </div>
  {:else}
    <p class="hint">
      Every character the font covers, by Unicode block, set with the knobs and
      features below.
    </p>
  {/if}
</PanelSection>

<!-- How A and B line up: nothing to line up while A shows alone -->
{#if store.comparing}
  <PanelSection title="Align" {...section(ALIGN_SECTION)}>
    <Segmented
      label="Alignment of A and B"
      segments={ALIGNS}
      value={store.state.align}
      disabled={store.state.content !== "text"}
      onchange={(mode) => store.setAlign(mode)}
    />
    <p class="hint">
      {store.state.content === "text"
        ? ALIGN_HINTS[store.state.align]
        : "For the text: the characters sit in cells of their own."}
    </p>

    <Segmented
      label="Size matching"
      segments={MATCHES}
      value={store.state.match}
      onchange={(match) => store.setMatch(match)}
    />
    {#if matchHint}<p class="hint">{matchHint}</p>{/if}
  </PanelSection>
{/if}

<PanelSection title="Font" {...section("font")}>
  <FontKnob {store} {fonts} />

  <div class="row">
    <Button icon={IconFile} onclick={() => picker!.click()}>Load file…</Button>
    <TextField
      label="Font URL"
      type="url"
      placeholder="or paste a font URL, Enter"
      onsubmit={(url) => void store.addFontUrl(url)}
    />
  </div>

  <input
    bind:this={picker}
    type="file"
    accept={FONT_FILE_TYPES}
    multiple
    hidden
    onchange={loadPicked}
  />

  {#if store.notice}
    <p class="hint" class:failed={store.notice.failed} role="status">
      {store.notice.text}
    </p>
  {/if}
</PanelSection>

<PanelSection title="Style" {...section("style")}>
  {#if has("wght")}<AxisKnob {store} tag="wght" />{/if}
  <SizeKnob {store} />
  {#if has("opsz")}<AxisKnob {store} tag="opsz" />{/if}

  {#each otherAxes as tag (tag)}
    <AxisKnob {store} {tag} />
  {/each}
</PanelSection>

{#each store.visible as id (id)}
  <FeaturesSection {store} {id} {...section(featuresSection(id))} />
{/each}
<AboutSection {store} {...section(ABOUT_SECTION)} />

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }

  .hint {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }

  .hint.failed {
    color: var(--danger);
  }
</style>
