<!--
@component
Tabs that switch between views. A disabled tab stays visible, with its
`note` beside the label.
-->
<script lang="ts" module>
  import type { IconComponent } from "./icons";

  /** One tab of a {@link Tabs} strip. */
  export interface Tab<T extends string> {
    id: T;
    label: string;
    icon?: IconComponent;
    disabled?: boolean;
    /** Short tag after the label, e.g. `soon`. */
    note?: string;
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
      disabled={tab.disabled}
      onclick={() => onchange(tab.id)}
      {@attach tab.keys ? tooltip(tab.label, tab.keys) : undefined}
    >
      {#if tab.icon}<Icon icon={tab.icon} />{/if}
      {tab.label}
      {#if tab.note}<span class="note">{tab.note}</span>{/if}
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

  .tab:hover:enabled {
    background: var(--hover);
    color: var(--ink);
  }

  .tab[aria-selected="true"] {
    background: var(--raised);
    box-shadow: 0 0 0 var(--hairline) var(--line);
    color: var(--ink);
  }

  .tab:disabled {
    color: var(--ink-faint);
    cursor: default;
  }

  .note {
    padding: 0 var(--space-xs);
    border: var(--hairline) solid currentcolor;
    border-radius: var(--radius-sm);

    font-size: var(--text-xs);
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
</style>
