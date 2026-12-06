<!--
@component
The stage of Specimen, Versus and Glyphs: sample text as plain DOM
text in the real font, one layer per variant. No canvas, transforms or
forced smoothing, so glyphs rasterize exactly as they would on any
page. Specimen shows one layer, Versus both.

In Versus the text can be aligned: cut into units that `Fit` keeps on
shared lines and in shared slots; see `align.ts`.

Glyphs shows every character the fonts cover in place of the text; see
`Characters`. Text is drawn in its variant's font or not at all: a
font on its way holds the text's place with a quiet band, a character
the font lacks shows as missing. With no font to show, the stage says
why.
-->
<script lang="ts">
  import { featureSettings, fontCss, type FontState } from "../catalog";
  import { shortcut } from "../keys/commands";
  import Empty from "../ui/Empty.svelte";
  import { IconUnavailable } from "../ui/icons";
  import Kbd from "../ui/Kbd.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import { count } from "./about";
  import { cut, UNIT_LIMIT } from "./align";
  import Characters from "./Characters.svelte";
  import { Fit, slackOf } from "./fit";
  import {
    type InspectStore,
    VARIANT_IDS,
    type VariantId,
  } from "./inspect.svelte";
  import { styled, written } from "./restyle";
  import VariantBadge from "./VariantBadge.svelte";

  interface Props {
    store: InspectStore;
  }

  let { store }: Props = $props();

  const text = $derived(store.state.text);

  // A label shows its variant alone: in any overlay, and in Specimen
  const flips = $derived(store.overlaid || store.mode === "specimen");

  // Each character once: what the fonts are asked for
  const chars = $derived([...new Set(text)].join(""));

  /** How the sample stands in each variant's font. */
  const states = $derived(
    Object.fromEntries(
      VARIANT_IDS.map((id) => [id, store.fontState(id, chars)]),
    ) as Record<VariantId, FontState>,
  );

  /** No variant on screen has a font, or one on its way. */
  const blank = $derived(store.visible.every((id) => states[id] === "failed"));

  /** What the stage says when no font came: why, and the way out. */
  const failure = $derived(
    [
      store.notice?.failed && store.notice.text,
      "Pick another font, or reload to try again.",
    ]
      .filter(Boolean)
      .join(" "),
  );

  // -------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------

  /**
   * Inline styles that set text in a variant's font and settings.
   *
   * @param state - Picks the mark after the font; the sample's state
   *   by default. A font on its way, or none, sets the text in the
   *   blank mark alone, at the variant's size: it holds its place.
   */
  function fontStyle(
    id: VariantId,
    state: FontState = states[id],
  ): Record<string, string> {
    const variant = store.state.variants[id];
    const font = store.font(id);
    const auto = store.usesAutoOpsz(id);
    const size = `${store.size(id)}px`;

    if (!font || store.loading[id] !== undefined) {
      return {
        ...fontCss({ family: "", axes: [] }, {}, "loading"),
        "font-feature-settings": "normal",
        "font-size": size,
        "font-optical-sizing": "auto",
      };
    }

    // With auto on, `opsz` stays out: the browser derives it from size
    const { opsz, ...rest } = variant.axes;
    const values = auto || opsz === undefined ? rest : { ...rest, opsz };

    return {
      ...fontCss(font, values, state),
      "font-feature-settings": featureSettings(variant.features),
      "font-size": size,
      "font-optical-sizing": auto ? "auto" : "none",
    };
  }

  /**
   * A character in the grid: the grid knows which ones a font lacks
   * and marks them itself, so the blank mark stands for the rest.
   */
  const glyphStyle = (id: VariantId) => fontStyle(id, "loading");

  /**
   * A layer's own font. While the text is aligned, it comes as
   * `--own-*` too, beside the other variant's as `--ghost-*`: every
   * line is set in both, one of them unseen, so that lines stand as
   * tall and baselines as low in A as in B.
   */
  function layerStyle(id: VariantId): Record<string, string> {
    const own = fontStyle(id);
    if (!sample) return own;

    const style = { ...own };
    const ghost = fontStyle(id === "a" ? "b" : "a");

    for (const property of Object.keys(own)) {
      style[`--own-${property}`] = own[property];
      style[`--ghost-${property}`] = ghost[property];
    }

    return style;
  }

  /** Legend line, e.g. `Inter · wght 400 · opsz auto · 28px`. */
  function caption(id: VariantId): string {
    const variant = store.state.variants[id];
    const font = store.font(id);
    const coming = store.loadingName(id);

    if (coming) return `Loading ${coming}…`;
    if (!font) return `Couldn't load ${store.fontName(id)}`;

    // A font still on its way has left no values for these axes yet
    const known = font.axes.filter((axis) => axis.tag in variant.axes);

    const axes = known.map((axis) => {
      const auto = axis.tag === "opsz" && store.usesAutoOpsz(id);

      return `${axis.tag} ${auto ? "auto" : variant.axes[axis.tag]}`;
    });

    return [font.label, ...axes, `${store.size(id)}px`].join(" · ");
  }

  /** Keeps a layer in its variant's style, a write per frame at most. */
  const painted = (id: VariantId) => styled(() => layerStyle(id));

  const SOLO_KEYS = {
    a: shortcut("inspect.solo-a"),
    b: shortcut("inspect.solo-b"),
  };

  const SHOW_KEYS = {
    a: shortcut("inspect.show-a"),
    b: shortcut("inspect.show-b"),
  };

  /** The keys of a label: those that do what a click on it does. */
  const flipKeys = $derived(store.comparing ? SOLO_KEYS : SHOW_KEYS);

  /** What a click on a variant's label does now. */
  function flipHint(id: VariantId): string {
    if (!store.comparing) return `Show ${id.toUpperCase()}`;

    return store.solo === id
      ? "Back to the overlay"
      : `${id.toUpperCase()} alone, as it renders`;
  }

  /** Show a variant by itself, or the overlay again. */
  function flip(id: VariantId): void {
    if (store.comparing) store.toggleSolo(id);
    else store.setSpecimen(id);
  }

  // -------------------------------------------------------------------
  // Alignment
  // -------------------------------------------------------------------

  const align = $derived(store.alignment);

  /** The text cut into units; `null` while each variant flows alone. */
  const sample = $derived(align === "natural" ? null : cut(text, align));

  const fit = new Fit();

  $effect(() => {
    // What else moves a width: how the layers lie
    void [store.layout, store.state.split];

    const fonts = { a: fontStyle("a"), b: fontStyle("b") };

    fit.request(sample && { cut: sample, fonts });
  });
</script>

<main
  class="stage"
  data-mode={store.mode}
  data-layout={store.layout}
  data-split={store.state.split}
  data-alone={store.alone}
>
  <header class="legend">
    {#each VARIANT_IDS as id (id)}
      <button
        type="button"
        class="chip"
        data-variant={id}
        disabled={!flips}
        aria-pressed={flips && store.alone === id}
        onclick={() => flip(id)}
        {@attach flips ? tooltip(flipHint(id), flipKeys[id]) : undefined}
      >
        <VariantBadge variant={id} />

        <!--
          With the frame, like the layers: written at once, a caption
          would lay the sample under it out again on every knob step.
        -->
        <span class="caption" {@attach written(() => caption(id))}></span>
      </button>
    {/each}

    {#if flips && flipKeys.a && flipKeys.b}
      <span
        class="flip-keys"
        {@attach tooltip(store.comparing ? "A alone, B alone" : "Show A, B")}
      >
        <Kbd key={flipKeys.a} />
        <Kbd key={flipKeys.b} />
      </span>
    {/if}
  </header>

  <!--
    Hidden, not removed, in Glyphs: the layers are the same elements
    when the text comes back. Svelte trims the white space
    around the blocks inside one; any left would show up in the sample.
  -->
  <div
    class="sheet"
    hidden={store.mode === "glyphs" || blank}
    {@attach fit.attach}
  >
    {#each VARIANT_IDS as id (id)}
      {@const loading = states[id] === "loading"}
      <p
        class="layer"
        class:blank={states[id] === "failed"}
        data-variant={id}
        {@attach painted(id)}
      >
        {#if sample}
          <!-- A change of mode builds the paragraphs anew, marks gone -->
          {#key sample.mode}
            {#each sample.paragraphs as units, n (n)}
              <span class="para">
                <span class="ghost">
                  {#if sample.mode === "lines"}
                    <span class="own run" class:font-loading={loading}></span>
                  {:else}
                    <span class="own" class:font-loading={loading}>
                      {#each units as unit, i (i)}
                        <span
                          class="unit"
                          style:padding="var({slackOf(id, unit.text)}, 0)"
                          >{sample.texts[unit.text]}</span
                        >
                      {/each}
                    </span>
                  {/if}
                </span>
              </span>
            {/each}
          {/key}
        {:else}
          <span class:font-loading={loading}>{text}</span>
        {/if}
      </p>
    {/each}

    {#if sample}
      <!-- Each text of the sample once per variant: what `Fit` measures -->
      <div class="probes" aria-hidden="true">
        {#each VARIANT_IDS as id (id)}
          <p class="probe" data-variant={id}>
            {#each sample.texts as text, i (i)}
              <span class="unit">{text}</span>
            {/each}
          </p>
        {/each}
      </div>
    {/if}

    {#if sample?.dropped}
      <p class="dropped">
        {count(sample.dropped)} more characters are not shown:
        {sample.mode === "words" ? "Words" : "Letters"} lays out the first
        {count(UNIT_LIMIT[sample.mode])}
        {sample.mode === "words" ? "words" : "characters"}.
      </p>
    {/if}
  </div>

  {#if blank}
    <div class="status">
      <Empty icon={IconUnavailable} title="No font to show" text={failure} />
    </div>
  {:else if store.mode === "glyphs"}
    <Characters {store} fontStyle={glyphStyle} />
  {/if}
</main>

<style>
  .stage {
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: auto;
    container-type: inline-size;

    background: var(--stage);
    color: var(--stage-ink);
  }

  /* --- Legend ------------------------------------------------------- */

  .legend {
    position: sticky;
    top: 0;
    z-index: 1;

    display: flex;
    align-items: center;
    padding: 0 calc(var(--stage-gutter) - var(--space-md));
    border-bottom: var(--hairline) solid var(--stage-line);

    background: var(--stage);
  }

  .chip {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
    height: var(--section-head);
    padding: 0 var(--space-md);
    border: 0;

    background: none;
    color: var(--stage-ink);
    font-size: var(--text-sm);
    text-align: left;
  }

  .chip:enabled {
    cursor: pointer;
  }

  .chip:focus-visible {
    outline-offset: -2px;
  }

  .caption {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .flip-keys {
    display: flex;
    gap: var(--space-xs);
    margin-left: auto;
    padding: 0 var(--space-md);
  }

  /* --- Sheet -------------------------------------------------------- */

  .sheet {
    display: grid;
    flex: 1;
    align-content: start;

    /* Keep blend modes inside the sheet, backdrop included */
    isolation: isolate;
    background: var(--stage);
  }

  /*
   * The sample itself: nothing here may alter how glyphs rasterize.
   * The font arrives inline; the resets keep the UI's type settings
   * from leaking in.
   */
  .layer {
    grid-area: 1 / 1;
    min-width: 0;
    margin: 0;
    padding: var(--space-3xl) var(--stage-gutter) 96px;

    overflow-wrap: break-word;
    white-space: pre-wrap;
  }

  /* No font to draw with: nothing in a font that isn't its own */
  .layer.blank {
    visibility: hidden;
  }

  .layer,
  .probe {
    font-family: initial;
    font-synthesis: none;
    font-variant: normal;
    font-weight: 400;
    line-height: 1.25;
  }

  /* --- Aligned: lines that A and B share ----------------------------- */

  /* Lines end where `Fit` says, never by themselves */
  .para,
  .probe {
    display: block;
    margin: 0;
    white-space: pre;
  }

  /*
   * Every line is set in both fonts: the other variant's around the
   * layer's own, with no text of its own. That makes a line as tall,
   * and its baseline as low, as the same line of the other layer.
   */
  .ghost {
    font-family: var(--ghost-font-family);
    font-feature-settings: var(--ghost-font-feature-settings);
    font-optical-sizing: var(--ghost-font-optical-sizing);
    font-size: var(--ghost-font-size);
    font-style: var(--ghost-font-style);
    font-variation-settings: var(--ghost-font-variation-settings);
    font-weight: var(--ghost-font-weight);
  }

  .own {
    font-family: var(--own-font-family);
    font-feature-settings: var(--own-font-feature-settings);
    font-optical-sizing: var(--own-font-optical-sizing);
    font-size: var(--own-font-size);
    font-style: var(--own-font-style);
    font-variation-settings: var(--own-font-variation-settings);
    font-weight: var(--own-font-weight);
  }

  /*
   * A unit is shaped alone, so it is as wide in a layer as in a probe:
   * text shaping stops at an inline box that isn't on the plain
   * baseline, and a length says so while it moves nothing.
   */
  .unit {
    vertical-align: 0;
  }

  /* `Fit` marks the last unit of a line */
  .unit:global(.end)::after {
    content: "\A";
  }

  /* Out of sight and out of the sheet's layout: measuring stays cheap */
  .probes {
    position: absolute;
    width: 0;
    height: 0;

    contain: strict;
    visibility: hidden;
  }

  /*
   * Text wider than a line wraps by itself, with the other variant's
   * copy under it, unseen: the taller of the two sets the height. Both
   * stand in their own font alone, on one first baseline.
   */
  :is(.unit, .para):global(.long) {
    display: flex;
    align-items: baseline;
  }

  :is(.unit, .para):global(.long),
  .para:global(.long) .ghost {
    overflow-wrap: anywhere;
    white-space: break-spaces;
  }

  .para:global(.long) .ghost {
    min-width: 0;
    font: inherit;
  }

  :is(.unit, .para):global(.long)::after {
    flex: none;
    width: 100%;
    margin-left: -100%;

    content: attr(data-text);
    visibility: hidden;

    font-family: var(--ghost-font-family);
    font-feature-settings: var(--ghost-font-feature-settings);
    font-optical-sizing: var(--ghost-font-optical-sizing);
    font-size: var(--ghost-font-size);
    font-style: var(--ghost-font-style);
    font-variation-settings: var(--ghost-font-variation-settings);
    font-weight: var(--ghost-font-weight);
  }

  .dropped {
    grid-column: 1 / -1;
    margin: 0;
    padding: 0 var(--stage-gutter) var(--space-3xl);

    color: color-mix(in srgb, var(--stage-ink) 65%, transparent);
    font-size: var(--text-sm);
  }

  /* --- No font on screen ------------------------------------------- */

  .status {
    flex: 1;

    /* The stage's own ink: the difference overlay turns it around */
    --ink: var(--stage-ink);
    --ink-muted: color-mix(in srgb, var(--stage-ink) 65%, transparent);
  }

  /* --- Characters: the grid scrolls, the stage stands still ---------- */

  .stage[data-mode="glyphs"] {
    overflow: hidden;
  }

  /* --- Single: Specimen's variant, the other out of the layout ------ */

  .stage[data-layout="single"][data-alone="a"] .layer[data-variant="b"],
  .stage[data-layout="single"][data-alone="b"] .layer[data-variant="a"] {
    display: none;
  }

  /* --- Split: rows -------------------------------------------------- */

  .stage[data-layout="split"] .sheet {
    align-content: stretch;
  }

  .stage[data-layout="split"] .layer {
    grid-area: auto;
    padding-bottom: var(--space-3xl);
  }

  .stage[data-layout="split"] .layer[data-variant="b"] {
    border-top: var(--hairline) solid var(--stage-line);
  }

  /* --- Split: columns, in a stage wide enough for two --------------- */

  @container (width > 720px) {
    .stage[data-mode="versus"][data-layout="split"][data-split="columns"]
      :is(.legend, .sheet) {
      display: grid;
      padding: 0;

      /* Whole pixels for A, so B rasterizes at the same subpixel phase */
      grid-template-columns: round(down, 50%, 1px) 1fr;
    }

    .stage[data-mode="versus"][data-layout="split"][data-split="columns"]
      .layer {
      padding-bottom: 96px;
    }

    .stage[data-mode="versus"][data-layout="split"][data-split="columns"]
      .chip {
      padding-inline: var(--stage-gutter);
    }

    .stage[data-mode="versus"][data-layout="split"][data-split="columns"]
      :is(.layer, .chip)[data-variant="b"] {
      border-top: 0;
      border-left: var(--hairline) solid var(--stage-line);
    }
  }

  /* --- Overlay: tint ------------------------------------------------ */

  .stage[data-layout="tint"] .layer[data-variant="a"] {
    color: var(--variant-a);
  }

  .stage[data-layout="tint"] .layer[data-variant="b"] {
    color: var(--variant-b);
    mix-blend-mode: var(--tint-blend);
  }

  /* --- Overlay: difference ------------------------------------------ */

  .stage[data-layout="difference"] {
    --stage: var(--difference-stage);
    --stage-ink: var(--difference-ink);
    --stage-line: var(--difference-line);
  }

  .stage[data-layout="difference"] .layer[data-variant="b"] {
    mix-blend-mode: difference;
  }

  /* --- One alone, in the overlay's place: native, no blending ------ */

  .stage[data-layout="solo"][data-alone="a"] .layer[data-variant="b"],
  .stage[data-layout="solo"][data-alone="b"] .layer[data-variant="a"] {
    visibility: hidden;
  }

  /* The label of the variant not shown, there to bring it */
  .stage:is([data-layout="solo"], [data-layout="single"])
    .chip[aria-pressed="false"] {
    opacity: 0.45;
  }
</style>
