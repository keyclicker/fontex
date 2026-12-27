<!--
@component
A typeface that a note names. One the catalog has is drawn in its own
font, and a click selects it; any other is its name and year.
-->
<script lang="ts">
  import type { Typeface } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import FontSample from "../ui/FontSample.svelte";
  import type { LibraryStore } from "./library.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    typeface: Typeface;
    /** Don't fetch its font now: the pane may be moving on. */
    quiet: boolean;
  }

  let { store, fonts, typeface, quiet }: Props = $props();

  const SIZE = 17;

  const family = $derived(fonts.familyOf(typeface));
</script>

{#if family}
  <button type="button" class="font" onclick={() => store.select(family)}>
    <FontSample {fonts} {family} size={SIZE} {quiet} wrap />
  </button>
{:else}
  <span class="outside">
    {typeface.name}

    {#if typeface.year}
      <span class="year">{typeface.circa ? "c. " : ""}{typeface.year}</span>
    {/if}
  </span>
{/if}

<style>
  .font {
    display: flex;
    min-width: 0;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);

    background: transparent;
    cursor: pointer;
    line-height: 24px;
    text-align: left;
  }

  .font:hover {
    color: var(--accent);
  }

  /* A name, not a way in: set like the text around it */
  .outside {
    min-width: 0;

    font-size: var(--text-lg);
    font-weight: var(--weight-medium);
    line-height: 24px;
  }

  .year {
    color: var(--ink-faint);
    font-size: var(--text-sm);
    font-weight: var(--weight-regular);
  }
</style>
