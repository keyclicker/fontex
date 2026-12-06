<!--
@component
The stage: sample text as plain DOM text in the real font, one layer
per variant. No canvas, transforms or forced smoothing, so glyphs
rasterize exactly as they would on any page.

In place of the text it can show every character the fonts cover; see
`Characters`.
-->
<script lang="ts">
  import { featureSettings, fontCss } from "../catalog";
  import { shortcut } from "../keys/commands";
  import Kbd from "../ui/Kbd.svelte";
  import Characters from "./Characters.svelte";
  import {
    type CompareStore,
    VARIANT_IDS,
    type VariantId,
  } from "./compare.svelte";
  import { styled } from "./restyle";
  import VariantBadge from "./VariantBadge.svelte";

  interface Props {
    store: CompareStore;
  }

  let { store }: Props = $props();

  const text = $derived(store.state.text);
  const flipping = $derived(store.view === "flip");

  // -------------------------------------------------------------------
  // Rendering
  // -------------------------------------------------------------------

  /** Inline styles that set text in a variant's font and settings. */
  function layerStyle(id: VariantId): Record<string, string> {
    const variant = store.state.variants[id];
    const font = store.font(id);
    const auto = store.usesAutoOpsz(id);

    // With auto on, `opsz` stays out: the browser derives it from size
    const { opsz, ...rest } = variant.axes;
    const values = auto || opsz === undefined ? rest : { ...rest, opsz };

    return {
      ...fontCss(font, values),
      "font-feature-settings": featureSettings(variant.features),
      "font-size": `${variant.size}px`,
      "font-optical-sizing": auto ? "auto" : "none",
    };
  }

  /** Legend line, e.g. `Inter · wght 400 · opsz auto · 28px`. */
  function caption(id: VariantId): string {
    const variant = store.state.variants[id];
    const font = store.font(id);

    // A font still on its way has left no values for these axes yet
    const known = font.axes.filter((axis) => axis.tag in variant.axes);

    const axes = known.map((axis) => {
      const auto = axis.tag === "opsz" && store.usesAutoOpsz(id);

      return `${axis.tag} ${auto ? "auto" : variant.axes[axis.tag]}`;
    });

    return [font.label, ...axes, `${variant.size}px`].join(" · ");
  }

  /** Keeps a layer in its variant's style, a write per frame at most. */
  const painted = (id: VariantId) => styled(() => layerStyle(id));

  const flipKey = shortcut("compare.flip");
</script>

<main
  class="stage"
  data-content={store.state.content}
  data-view={store.view}
  data-split={store.state.split}
  data-shown={store.state.shown}
>
  <header class="legend">
    {#each VARIANT_IDS as id (id)}
      <button
        type="button"
        class="chip"
        data-variant={id}
        disabled={!flipping}
        aria-pressed={flipping && store.state.shown === id}
        onclick={() => store.show(id)}
      >
        <VariantBadge variant={id} />
        <span class="caption">{caption(id)}</span>
      </button>
    {/each}

    {#if flipping && flipKey}
      <span class="flip-key"><Kbd key={flipKey} /></span>
    {/if}
  </header>

  <!--
    Hidden, not removed, while the characters show: the layers are the
    same elements when the text comes back. No whitespace inside one:
    it would show up in the sample.
  -->
  <div class="sheet" hidden={store.state.content !== "text"}>
    {#each VARIANT_IDS as id (id)}
      <p class="layer" data-variant={id} {@attach painted(id)}>{text}</p>
    {/each}
  </div>

  {#if store.state.content === "characters"}
    <Characters {store} fontStyle={layerStyle} />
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

  .flip-key {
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

    font-family: initial;
    font-synthesis: none;
    font-variant: normal;
    font-weight: 400;
    line-height: 1.25;
    overflow-wrap: break-word;
    white-space: pre-wrap;
  }

  /* --- Characters: the grid scrolls, the stage stands still ---------- */

  .stage[data-content="characters"] {
    overflow: hidden;
  }

  /* --- Off ---------------------------------------------------------- */

  .stage[data-view="off"] :is(.layer, .chip)[data-variant="b"] {
    display: none;
  }

  /* --- Split: rows -------------------------------------------------- */

  .stage[data-view="split"] .sheet {
    align-content: stretch;
  }

  .stage[data-view="split"] .layer {
    grid-area: auto;
    padding-bottom: var(--space-3xl);
  }

  .stage[data-view="split"] .layer[data-variant="b"] {
    border-top: var(--hairline) solid var(--stage-line);
  }

  /* --- Split: columns, in a stage wide enough for two --------------- */

  @container (width > 720px) {
    .stage[data-content="text"][data-view="split"][data-split="columns"]
      :is(.legend, .sheet) {
      display: grid;
      padding: 0;

      /* Whole pixels for A, so B rasterizes at the same subpixel phase */
      grid-template-columns: round(down, 50%, 1px) 1fr;
    }

    .stage[data-content="text"][data-view="split"][data-split="columns"]
      .layer {
      padding-bottom: 96px;
    }

    .stage[data-content="text"][data-view="split"][data-split="columns"] .chip {
      padding-inline: var(--stage-gutter);
    }

    .stage[data-content="text"][data-view="split"][data-split="columns"]
      :is(.layer, .chip)[data-variant="b"] {
      border-top: 0;
      border-left: var(--hairline) solid var(--stage-line);
    }
  }

  /* --- Overlay: tint ------------------------------------------------ */

  .stage[data-view="tint"] .layer[data-variant="a"] {
    color: var(--variant-a);
  }

  .stage[data-view="tint"] .layer[data-variant="b"] {
    color: var(--variant-b);
    mix-blend-mode: var(--tint-blend);
  }

  /* --- Overlay: difference ------------------------------------------ */

  .stage[data-view="difference"] {
    --stage: var(--difference-stage);
    --stage-ink: var(--difference-ink);
    --stage-line: var(--difference-line);
  }

  .stage[data-view="difference"] .layer[data-variant="b"] {
    mix-blend-mode: difference;
  }

  /* --- Overlay: flip ------------------------------------------------ */

  .stage[data-view="flip"][data-shown="a"] .layer[data-variant="b"],
  .stage[data-view="flip"][data-shown="b"] .layer[data-variant="a"] {
    visibility: hidden;
  }

  .stage[data-view="flip"] .chip[aria-pressed="false"] {
    opacity: 0.45;
  }
</style>
