<!--
@component
The Compare side panel: how to compare, what the stage shows, the
fonts and the style knobs, then what the font files hold: features to
switch, and facts to read.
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
  import AxisKnob from "./AxisKnob.svelte";
  import {
    ABOUT_SECTION,
    type CompareMode,
    type CompareStore,
    FEATURES_SECTION,
    type OverlayStyle,
    type SplitDirection,
    type StageContent,
  } from "./compare.svelte";
  import FeaturesSection from "./FeaturesSection.svelte";
  import FontKnob from "./FontKnob.svelte";
  import { SAMPLES } from "./samples";
  import SizeKnob from "./SizeKnob.svelte";

  interface Props {
    store: CompareStore;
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
    { value: "split", label: "Split", keys: shortcut("compare.split") },
    { value: "overlay", label: "Overlay", keys: shortcut("compare.overlay") },
  ];

  const DIRECTIONS: readonly Segment<SplitDirection>[] = [
    {
      value: "columns",
      label: "Columns",
      icon: IconColumns,
      keys: shortcut("compare.columns"),
    },
    {
      value: "rows",
      label: "Rows",
      icon: IconRows,
      keys: shortcut("compare.rows"),
    },
  ];

  const STYLES: readonly Segment<OverlayStyle>[] = [
    { value: "tint", label: "Tint", keys: shortcut("compare.tint") },
    {
      value: "difference",
      label: "Difference",
      keys: shortcut("compare.difference"),
    },
    { value: "flip", label: "Flip", keys: shortcut("compare.flip-overlay") },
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
    flip:
      "One variant at a time, rendered natively. " +
      `Press ${shortcut("compare.flip")} or click a label above the ` +
      "text to flip.",
  };

  // -------------------------------------------------------------------
  // Sample
  // -------------------------------------------------------------------

  const CONTENTS: readonly Segment<StageContent>[] = [
    { value: "text", label: "Text", icon: IconPreviewText },
    {
      value: "characters",
      label: "Characters",
      icon: IconCharacters,
      keys: shortcut("compare.characters"),
    },
  ];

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
    {#if store.comparing}
      <IconButton
        icon={IconSwap}
        label="Swap A and B"
        size="sm"
        keys={shortcut("compare.swap")}
        disabled={!store.swappable}
        onclick={() => store.swap()}
      />
    {/if}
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

<FeaturesSection {store} {...section(FEATURES_SECTION)} />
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
