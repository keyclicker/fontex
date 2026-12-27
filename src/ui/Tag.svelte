<!--
@component
A small label that classifies the thing beside it, e.g. a font's
source. With `onremove` it also holds a setting that can be dropped,
e.g. a filter in force.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import Icon from "./Icon.svelte";
  import { IconClear } from "./icons";
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    children: Snippet;
    /** `accent` marks the one that deserves a second look. */
    tone?: "plain" | "accent";
    /** Tooltip text. */
    hint?: string;
    /** Adds a button that drops what the tag stands for. */
    onremove?: () => void;
    /** Names that button, e.g. `Remove the filter Serif`. */
    removeLabel?: string;
  }

  let {
    children,
    tone = "plain",
    hint,
    onremove,
    removeLabel,
  }: Props = $props();
</script>

<span
  class="tag"
  class:removable={onremove}
  data-tone={tone}
  {@attach hint ? tooltip(hint) : undefined}
>
  {@render children()}

  {#if onremove}
    <button
      type="button"
      class="remove"
      aria-label={removeLabel}
      onclick={onremove}
    >
      <Icon icon={IconClear} size="sm" />
    </button>
  {/if}
</span>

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

  /* --- Removable ---------------------------------------------------- */

  .removable {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2xs);
    padding-right: 0;

    font-size: var(--text-sm);
    line-height: 18px;
  }

  .remove {
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);

    background: none;
    color: inherit;
    cursor: pointer;
    opacity: 0.7;
  }

  .remove:hover {
    background: color-mix(in srgb, currentColor 14%, transparent);
    opacity: 1;
  }

  .remove :global(svg.icon) {
    width: 10px;
    height: 10px;
  }
</style>
