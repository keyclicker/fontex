<!--
@component
A small label that classifies the thing beside it, e.g. a font's
source.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  interface Props {
    children: Snippet;
    /** `accent` marks the one that deserves a second look. */
    tone?: "plain" | "accent";
  }

  let { children, tone = "plain" }: Props = $props();
</script>

<span class="tag" data-tone={tone}>{@render children()}</span>

<style>
  .tag {
    flex: none;
    padding: 0 var(--space-xs);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-sm);

    color: var(--ink-muted);
    font-family: var(--font-ui);
    font-size: var(--text-xs);
    font-weight: var(--weight-medium);
    line-height: 14px;
    white-space: nowrap;
  }

  .tag[data-tone="accent"] {
    border-color: transparent;
    background: var(--accent-wash);
    color: var(--accent);
  }
</style>
