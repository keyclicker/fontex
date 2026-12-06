<!--
@component
Text drawn in a family's own font, through the catalog's cheap
preview: a subset with just these characters. Until it arrives, and
for characters the font lacks, the UI font shows.
-->
<script lang="ts">
  import type { Family } from "../catalog";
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
  }

  let {
    fonts,
    family,
    text,
    size,
    quiet = false,
    wrap = false,
  }: Props = $props();

  const shown = $derived(text || family.name);

  // Claimed while shown: a font nothing claims may be released
  const owner = {};

  $effect(() => {
    fonts.claim(owner, [family.id]);

    return () => fonts.claim(owner, []);
  });

  // Asking is what starts the fetch
  const preview = $derived(fonts.preview(family, shown, !quiet));

  const stack = $derived(
    preview
      ? `"${preview.replace(/["\\]/g, "\\$&")}", var(--font-ui)`
      : "var(--font-ui)",
  );
</script>

<span
  class="sample"
  class:wrap
  style:font-family={stack}
  style:font-size={size ? `${size}px` : undefined}>{shown}</span
>

<style>
  /* The part of a row that gives way: it shrinks, then cuts off */
  .sample {
    flex: 1;
    min-width: 0;
    overflow: hidden;

    /* The font's own regular, never a faked bold or italic */
    font-synthesis: none;
    font-variant-numeric: normal;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sample.wrap {
    overflow-wrap: anywhere;
    white-space: pre-wrap;
  }
</style>
