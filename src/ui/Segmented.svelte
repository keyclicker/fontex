<!--
@component
A row of mutually exclusive choices for one setting. A segment shows
its label, with an icon in front and a count after when it has them.
A `disabled` row keeps its place and its value, faded.
-->
<script lang="ts" module>
  import type { IconComponent } from "./icons";

  /** One choice of a {@link Segmented} control. */
  export interface Segment<T extends string> {
    value: T;
    label: string;
    icon?: IconComponent;
    /** How many things the choice holds, shown after the label. */
    count?: number;
    /** Tooltip text; with `keys` alone the tooltip shows the label. */
    hint?: string;
    /** Keyboard shortcut to show in the tooltip. */
    keys?: string;
  }
</script>

<script lang="ts" generics="T extends string">
  import Icon from "./Icon.svelte";
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    /** Names the group for screen readers. */
    label: string;
    segments: readonly Segment<T>[];
    value: T;
    onchange: (value: T) => void;
    /** The setting doesn't apply now; say why next to it. */
    disabled?: boolean;
  }

  let { label, segments, value, onchange, disabled = false }: Props =
    $props();

  /** The tooltip of a segment that has something to add. */
  function tip({ label, hint, keys }: Segment<T>) {
    return hint || keys ? tooltip(hint ?? label, keys) : undefined;
  }
</script>

<div class="segmented" role="group" aria-label={label}>
  {#each segments as segment (segment.value)}
    <button
      type="button"
      class="segment"
      aria-pressed={segment.value === value}
      {disabled}
      onclick={() => onchange(segment.value)}
      {@attach tip(segment)}
    >
      {#if segment.icon}<Icon icon={segment.icon} size="sm" />{/if}
      {segment.label}
      {#if segment.count !== undefined}
        <span class="count">{segment.count.toLocaleString()}</span>
      {/if}
    </button>
  {/each}
</div>

<style>
  .segmented {
    display: flex;
    flex: 1;
    gap: var(--space-2xs);
    height: var(--control-md);
    padding: var(--space-2xs);
    border-radius: var(--radius-md);

    background: var(--well);
  }

  .segment {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    gap: var(--space-sm);

    /*
     * Equal shares, but never less than its label: in a control as
     * wide as its content, an equal share would cut the longest one
     */
    min-width: max-content;
    padding: 0 var(--space-md);
    border: 0;
    border-radius: var(--radius-sm);

    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    transition:
      background var(--ease),
      color var(--ease);
    white-space: nowrap;
  }

  .segment:enabled:hover {
    color: var(--ink);
  }

  .segment:disabled {
    cursor: default;
    opacity: 0.5;
  }

  .count {
    color: var(--ink-faint);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
  }

  .segment[aria-pressed="true"] {
    background: var(--raised);
    box-shadow: 0 0 0 var(--hairline) var(--line);
    color: var(--ink);
    font-weight: var(--weight-medium);
  }
</style>
