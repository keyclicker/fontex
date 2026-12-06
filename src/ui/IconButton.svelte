<!--
@component
A square button that shows only an icon. `label` names it for screen
readers and the tooltip; `pressed` makes it a toggle.
-->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import type { IconComponent } from "./icons";
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    icon: IconComponent;
    label: string;
    /** Gets the click, for owners that anchor something to the button. */
    onclick: (event: MouseEvent) => void;
    size?: "sm" | "md";
    /** Toggle state; leave out for a plain button. */
    pressed?: boolean;
    disabled?: boolean;
    /** Keyboard shortcut to show in the tooltip. */
    keys?: string;
  }

  let {
    icon,
    label,
    onclick,
    size = "md",
    pressed,
    disabled = false,
    keys,
  }: Props = $props();
</script>

<button
  type="button"
  class="icon-button"
  data-size={size}
  aria-label={label}
  aria-pressed={pressed}
  {disabled}
  {onclick}
  {@attach tooltip(label, keys)}
>
  <Icon {icon} {size} />
</button>

<style>
  .icon-button {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: var(--control-md);
    height: var(--control-md);
    padding: 0;
    border: 0;
    border-radius: var(--radius-md);

    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    transition:
      background var(--ease),
      color var(--ease);
  }

  .icon-button[data-size="sm"] {
    width: var(--control-sm);
    height: var(--control-sm);
    border-radius: var(--radius-sm);
  }

  .icon-button:hover:enabled {
    background: var(--hover);
    color: var(--ink);
  }

  .icon-button[aria-pressed="true"] {
    background: var(--accent-wash);
    color: var(--accent);
  }

  .icon-button:disabled {
    color: var(--ink-faint);
    cursor: default;
  }
</style>
