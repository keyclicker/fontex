<!--
@component
Tabs that switch between views.
-->
<script lang="ts" module>
  import type { IconComponent } from "./icons";

  /** One tab of a {@link Tabs} strip. */
  export interface Tab<T extends string> {
    id: T;
    label: string;
    icon?: IconComponent;
    /** Keyboard shortcut; gives the tab a tooltip to show it in. */
    keys?: string;
  }
</script>

<script lang="ts" generics="T extends string">
  import Icon from "./Icon.svelte";
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    /** Names the strip for screen readers. */
    label: string;
    tabs: readonly Tab<T>[];
    value: T;
    onchange: (id: T) => void;
  }

  let { label, tabs, value, onchange }: Props = $props();
</script>

<div class="tabs" role="tablist" aria-label={label}>
  {#each tabs as tab (tab.id)}
    <button
      type="button"
      class="tab"
      role="tab"
      aria-selected={tab.id === value}
      onclick={() => onchange(tab.id)}
      {@attach tab.keys ? tooltip(tab.label, tab.keys) : undefined}
    >
      {#if tab.icon}<Icon icon={tab.icon} />{/if}
      {tab.label}
    </button>
  {/each}
</div>

<style>
  .tabs {
    display: flex;
    gap: var(--space-2xs);
  }

  .tab {
    display: flex;
    align-items: center;
    gap: var(--space-sm);
    height: var(--control-md);
    padding: 0 var(--space-lg) 0 var(--space-md);
    border: 0;
    border-radius: var(--radius-md);

    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    font-weight: var(--weight-medium);
    transition:
      background var(--ease),
      color var(--ease);
  }

  .tab:hover {
    background: var(--hover);
    color: var(--ink);
  }

  .tab[aria-selected="true"] {
    background: var(--raised);
    box-shadow: 0 0 0 var(--hairline) var(--line);
    color: var(--ink);
  }
</style>
