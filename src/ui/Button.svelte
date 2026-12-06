<!--
@component
A text button, with an optional leading icon. `pressed` makes it a
toggle.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import Icon from "./Icon.svelte";
  import type { IconComponent } from "./icons";
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    children: Snippet;
    onclick: () => void;
    icon?: IconComponent;
    size?: "sm" | "md";
    /** Toggle state; leave out for a plain button. */
    pressed?: boolean;
    disabled?: boolean;
    /** Tooltip text. */
    hint?: string;
    /** Keyboard shortcut to show in the tooltip. */
    keys?: string;
  }

  let {
    children,
    onclick,
    icon,
    size = "md",
    pressed,
    disabled = false,
    hint,
    keys,
  }: Props = $props();
</script>

<button
  type="button"
  class="button"
  data-size={size}
  aria-pressed={pressed}
  {disabled}
  {onclick}
  {@attach hint ? tooltip(hint, keys) : undefined}
>
  {#if icon}<Icon {icon} size="sm" />{/if}
  {@render children()}
</button>

<style>
  .button {
    display: inline-flex;
    flex: none;
    align-items: center;
    justify-content: center;
    gap: var(--space-sm);
    height: var(--control-md);
    padding: 0 var(--space-lg);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    background: var(--raised);
    cursor: pointer;
    transition: background var(--ease);
    white-space: nowrap;
  }

  .button[data-size="sm"] {
    height: var(--control-sm);
    padding: 0 var(--space-md);
    border-radius: var(--radius-sm);
    font-size: var(--text-sm);
  }

  .button:hover:enabled {
    border-color: var(--line-strong);
    background: var(--raised-hover);
  }

  .button[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-wash);
  }

  .button:disabled {
    color: var(--ink-faint);
    cursor: default;
  }
</style>
