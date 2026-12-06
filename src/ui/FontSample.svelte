<!--
@component
Text drawn in a family's own font, through the catalog's cheap
preview: a subset with just these characters. It is drawn in that
font or not at all: until the font is in, a quiet band holds its
place; a character the font lacks shows as missing; a font that
can't be had says so. A style the family lacks is drawn in its
nearest real one, never faked.
-->
<script lang="ts">
  import {
    drawnStyle,
    type Family,
    fontCss,
    knobAxes,
    type PreviewStyle,
    REGULAR,
  } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";

  interface Props {
    fonts: Fonts;
    family: Family;
    /** What to draw; the family's name by default. */
    text?: string;
    /** Font size in CSS px; the surrounding text's by default. */
    size?: number;
    /** Don't fetch now: show the font only if it is already here. */
    quiet?: boolean;
    /** Break into lines instead of cutting off at the edge. */
    wrap?: boolean;
    /** The style wanted; the family's regular by default. */
    style?: PreviewStyle;
  }

  let {
    fonts,
    family,
    text,
    size,
    quiet = false,
    wrap = false,
    style = { weight: REGULAR, italic: false },
  }: Props = $props();

  const shown = $derived(text || family.name);

  // Claimed while shown: a font nothing claims may be released
  const owner = {};

  $effect(() => {
    fonts.claim(owner, [family.id]);

    return () => fonts.claim(owner, []);
  });

  const drawn = $derived(drawnStyle(family, style));

  // Asking is what starts the fetch
  const font = $derived(fonts.preview(family, shown, !quiet, drawn));

  /**
   * The family's default instance at the drawn weight and slant, as a
   * preview subset is: once the whole family is in, it draws alike.
   */
  const css = $derived.by(() => {
    const axes = knobAxes(family);
    const values = Object.fromEntries(
      axes.map(({ tag, default: value }) => [tag, value]),
    );

    return fontCss(
      { family: font.family, axes },
      { ...values, wght: drawn.weight, ital: Number(drawn.italic) },
      font.state,
    );
  });
</script>

{#if font.state === "failed"}
  <span class="sample failed">Couldn't load {family.name}</span>
{:else}
  <span
    class="sample"
    class:wrap
    style:font-family={css["font-family"]}
    style:font-size={size ? `${size}px` : undefined}
    style:font-weight={drawn.weight}
    style:font-style={drawn.italic ? "italic" : "normal"}
    style:font-variation-settings={css["font-variation-settings"]}
    ><span class:font-loading={font.state === "loading"}>{shown}</span></span
  >
{/if}

<style>
  /* The part of a row that gives way: it shrinks, then cuts off */
  .sample {
    flex: 1;
    min-width: 0;
    overflow: hidden;

    /* The font's own regular, never a faked bold or italic */
    font-synthesis: none;
    font-variant-numeric: normal;

    /* A clean cut: an ellipsis would be drawn in the family's font,
       and its subset has no `…`, so it showed as three missing marks */
    text-overflow: clip;
    white-space: nowrap;
  }

  .sample.wrap {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }

  /* No font to show: plain words, never a stand-in */
  .failed {
    align-self: center;

    color: var(--ink-faint);
    font-size: var(--text-sm);
  }
</style>
