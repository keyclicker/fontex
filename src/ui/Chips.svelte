<!--
@component
A wrap of toggle chips: pick any number of them, e.g. the scripts a
font must have. A chip shows its count after the label, and steps
back at zero. Past `limit`, the rest wait behind a `More` chip; a
picked chip always shows.
-->
<script lang="ts" module>
  /** One choice of a {@link Chips} set. */
  export interface Chip<T extends string> {
    value: T;
    label: string;
    /** How many things it would show, picked. */
    count?: number;
    /** Tooltip text. */
    hint?: string;
  }
</script>

<script lang="ts" generics="T extends string">
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    /** Names the group for screen readers. */
    label: string;
    chips: readonly Chip<T>[];
    /** The picked values. */
    value: readonly T[];
    onchange: (value: T[]) => void;
    /** Chips shown before `More`; all of them by default. */
    limit?: number;
  }

  let { label, chips, value, onchange, limit = Infinity }: Props = $props();

  let all = $state(false);

  const shown = $derived(
    all
      ? chips
      : chips.filter((chip, i) => i < limit || value.includes(chip.value)),
  );

  const hidden = $derived(chips.length - shown.length);

  function toggle(chip: T): void {
    onchange(
      value.includes(chip)
        ? value.filter((picked) => picked !== chip)
        : [...value, chip],
    );
  }
</script>

<div class="chips" role="group" aria-label={label}>
  {#each shown as chip (chip.value)}
    <button
      type="button"
      class="chip"
      class:none={chip.count === 0}
      aria-pressed={value.includes(chip.value)}
      onclick={() => toggle(chip.value)}
      {@attach chip.hint ? tooltip(chip.hint) : undefined}
    >
      {chip.label}
      {#if chip.count !== undefined}
        <span class="count">{chip.count.toLocaleString()}</span>
      {/if}
    </button>
  {/each}

  {#if hidden > 0 || all}
    <button type="button" class="chip more" onclick={() => (all = !all)}>
      {all ? "Fewer" : `${hidden} more`}
    </button>
  {/if}
</div>

<style>
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-xs);
  }

  .chip {
    display: inline-flex;
    align-items: center;
    gap: var(--space-xs);
    height: var(--control-sm);
    padding: 0 var(--space-sm);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-sm);

    background: var(--raised);
    color: var(--ink);
    cursor: pointer;
    font-size: var(--text-sm);
    transition:
      background var(--ease),
      border-color var(--ease);
    white-space: nowrap;
  }

  .chip:hover {
    border-color: var(--line-strong);
    background: var(--raised-hover);
  }

  .chip[aria-pressed="true"] {
    border-color: var(--accent);
    background: var(--accent-wash);
  }

  /* Nothing behind it among the rest: still there, a step back */
  .chip.none:not([aria-pressed="true"]) {
    color: var(--ink-faint);
  }

  .count {
    color: var(--ink-faint);
    font-family: var(--font-mono);
  }

  .more {
    border-style: dashed;
    background: transparent;
    color: var(--ink-muted);
  }
</style>
