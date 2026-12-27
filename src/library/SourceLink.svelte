<!--
@component
The way to the page that backs a statement, at the end of its row.
-->
<script lang="ts">
  import { tooltip } from "../ui/tooltip.svelte";

  interface Props {
    url: string;
  }

  let { url }: Props = $props();

  const site = $derived(new URL(url).hostname.replace(/^www\./, ""));
</script>

<a
  class="source"
  href={url}
  target="_blank"
  rel="noreferrer"
  {@attach tooltip(site)}
>
  source
</a>

<style>
  .source {
    flex: none;
    margin-left: auto;

    color: var(--ink-faint);
    font-size: var(--text-sm);
    text-decoration-color: var(--line-strong);
    text-underline-offset: 2px;
  }

  .source:hover {
    color: var(--ink);
  }
</style>
