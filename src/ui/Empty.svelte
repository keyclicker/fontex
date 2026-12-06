<!--
@component
What a view shows instead of content: nothing here yet, nothing
found, or a step to take first. `children` hold the way out.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import Icon from "./Icon.svelte";
  import type { IconComponent } from "./icons";

  interface Props {
    icon: IconComponent;
    title: string;
    text?: string;
    /** Actions or progress, under the text. */
    children?: Snippet;
  }

  let { icon, title, text, children }: Props = $props();
</script>

<div class="empty">
  <Icon {icon} />
  <h2 class="title">{title}</h2>
  {#if text}<p class="text">{text}</p>{/if}

  {#if children}
    <div class="more">{@render children()}</div>
  {/if}
</div>

<style>
  .empty {
    display: grid;
    gap: var(--space-md);
    align-content: center;
    justify-items: center;
    height: 100%;
    max-width: 340px;
    margin: 0 auto;
    padding: var(--space-2xl);

    color: var(--ink-muted);
    text-align: center;
  }

  .title {
    margin: 0;

    color: var(--ink);
    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
  }

  .text {
    margin: 0;
  }

  .more {
    display: grid;
    gap: var(--space-md);
    justify-items: center;
    margin-top: var(--space-xs);
  }
</style>
