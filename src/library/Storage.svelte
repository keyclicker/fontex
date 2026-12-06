<!--
@component
What the font cache holds, and the two ways to empty it: the fonts
nobody keeps, or everything. Ratings, notes and lists stay either
way.
-->
<script lang="ts">
  import { type CacheTally, HIGH_RATING } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import Button from "../ui/Button.svelte";

  interface Props {
    fonts: Fonts;
  }

  let { fonts }: Props = $props();

  const KB = 1024;
  const MB = 1024 * KB;

  const usage = $derived(fonts.cacheUsage);

  /** `340 KB`, `8.4 MB`, `100 MB`. */
  function formatSize(bytes: number): string {
    if (bytes < MB) return `${Math.round(bytes / KB)} KB`;

    const megabytes = bytes / MB;
    const shown = megabytes < 10 ? megabytes.toFixed(1) : Math.round(megabytes);

    return `${shown} MB`;
  }

  /** `3 fonts, 1.2 MB`. */
  function describe({ families, bytes }: CacheTally): string {
    const count = families === 1 ? "1 font" : `${families} fonts`;

    return `${count}, ${formatSize(bytes)}`;
  }
</script>

<dl class="usage">
  <dt>Kept</dt>
  <dd>{describe(usage.kept)}</dd>

  <dt>Other</dt>
  <dd>{describe(usage.rest)}</dd>
</dl>

<p class="policy">
  Fonts you open are stored, and load without the network. Those with
  {HIGH_RATING} stars or more, or on a list, are kept. Others go past
  {formatSize(usage.budget)}, the longest unused first.
</p>

<div class="actions">
  <Button
    size="sm"
    disabled={usage.rest.families === 0}
    hint="Remove the stored fonts that aren't kept"
    onclick={() => void fonts.clearCache()}
  >
    Clear other
  </Button>
  <Button
    size="sm"
    hint={"Remove every stored font, and reread the system fonts. " +
      "Ratings, notes and lists stay"}
    onclick={() => void fonts.clearCache(true)}
  >
    Clear all
  </Button>
</div>

<style>
  .usage {
    display: grid;
    gap: var(--space-sm) var(--space-lg);
    grid-template-columns: auto minmax(0, 1fr);
    margin: 0;
  }

  dt {
    color: var(--ink-muted);
  }

  dd {
    margin: 0;
    overflow: hidden;

    font-variant-numeric: tabular-nums;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .policy {
    margin: 0;

    color: var(--ink-faint);
    font-size: var(--text-sm);
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }
</style>
