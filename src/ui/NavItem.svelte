<!--
@component
One destination in a sidebar: an icon, a name, and at the far end a
count or whatever `trailing` draws. `actions` take the far end over
while the pointer or the focus is on the item.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import Icon from "./Icon.svelte";
  import type { IconComponent } from "./icons";

  interface Props {
    icon: IconComponent;
    label: string;
    /** This is where the user is. */
    current: boolean;
    onclick: () => void;
    /** How many things are behind it. */
    count?: number;
    /** Shown instead of the count, e.g. a spinner. */
    trailing?: Snippet;
    /** Buttons that act on the item. */
    actions?: Snippet;
  }

  let { icon, label, current, onclick, count, trailing, actions }: Props =
    $props();
</script>

<div class="item" class:acts={!!actions} aria-current={current || undefined}>
  <button type="button" class="go" {onclick}>
    <Icon {icon} size="sm" />
    <span class="label">{label}</span>
  </button>

  <span class="trailing">
    {#if trailing}
      {@render trailing()}
    {:else if count !== undefined}
      {count.toLocaleString()}
    {/if}
  </span>

  {#if actions}
    <span class="actions">{@render actions()}</span>
  {/if}
</div>

<style>
  .item {
    display: flex;
    align-items: center;
    height: var(--control-md);
    padding-right: var(--space-sm);
    border-radius: var(--radius-md);

    color: var(--ink-muted);
    transition:
      background var(--ease),
      color var(--ease);
  }

  .item:hover {
    background: var(--hover);
    color: var(--ink);
  }

  .item[aria-current] {
    background: var(--accent-wash);
    color: var(--ink);
  }

  .go {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
    height: 100%;
    padding: 0 var(--space-md);
    border: 0;
    border-radius: inherit;

    background: transparent;
    cursor: pointer;
    text-align: left;
  }

  .item[aria-current] .go {
    font-weight: var(--weight-medium);
  }

  .label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .trailing {
    display: flex;
    flex: none;
    align-items: center;

    color: var(--ink-faint);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
  }

  .actions {
    display: none;
    flex: none;
    margin-right: calc(-1 * var(--space-xs));
  }

  /* The actions replace the count while the item has attention */
  .item.acts:is(:hover, :focus-within) .trailing {
    display: none;
  }

  .item.acts:is(:hover, :focus-within) .actions {
    display: flex;
  }
</style>
