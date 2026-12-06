<!--
@component
A dropdown over the browser's own menu. A stand-in until pickers with
previews exist; keep its props when replacing it.
-->
<script lang="ts" module>
  /** One choice of a {@link Select}. */
  export interface Choice<T extends string> {
    value: T;
    label: string;
  }
</script>

<script lang="ts" generics="T extends string">
  import Icon from "./Icon.svelte";
  import { IconSelect } from "./icons";

  interface Props {
    /** Names the dropdown for screen readers. */
    label: string;
    choices: readonly Choice<T>[];
    value: T;
    onchange: (value: T) => void;
  }

  let { label, choices, value, onchange }: Props = $props();
</script>

<div class="select">
  <select
    class="menu"
    aria-label={label}
    {value}
    onchange={(event) => onchange(event.currentTarget.value as T)}
  >
    {#each choices as choice (choice.value)}
      <option value={choice.value}>{choice.label}</option>
    {/each}
  </select>

  <span class="arrow"><Icon icon={IconSelect} size="sm" /></span>
</div>

<style>
  .select {
    position: relative;
    flex: 1;
    min-width: 0;
  }

  .menu {
    width: 100%;
    height: var(--control-md);
    padding: 0 var(--space-2xl) 0 var(--space-md);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    appearance: none;
    background: var(--raised);
    cursor: pointer;
    text-overflow: ellipsis;
  }

  .menu:hover {
    border-color: var(--line-strong);
    background: var(--raised-hover);
  }

  .arrow {
    position: absolute;
    top: 0;
    right: var(--space-sm);

    display: grid;
    place-items: center;
    height: 100%;

    color: var(--ink-muted);
    pointer-events: none;
  }
</style>
