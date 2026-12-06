<!--
@component
An on/off switch for a setting that has a default. Its position says
whether the setting is on; its colour says whether that was chosen
(`changed`) or is the default.
-->
<script lang="ts">
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    /** Names the switch for screen readers. */
    label: string;
    on: boolean;
    /** The user set it: it is not at its default. */
    changed?: boolean;
    onchange: (on: boolean) => void;
    /** Tooltip text, e.g. what the state means. */
    hint?: string;
  }

  let { label, on, changed = false, onchange, hint }: Props = $props();
</script>

<button
  type="button"
  class="switch"
  role="switch"
  aria-label={label}
  aria-checked={on}
  data-changed={changed}
  onclick={() => onchange(!on)}
  {@attach hint ? tooltip(hint) : undefined}
>
  <span class="thumb"></span>
</button>

<style>
  .switch {
    --track: var(--well);
    --thumb: var(--ink-faint);

    display: inline-flex;
    flex: none;
    align-items: center;
    width: 26px;
    height: 14px;
    padding: var(--space-2xs);
    border: 0;
    border-radius: 7px;

    background: var(--track);
    box-shadow: inset 0 0 0 var(--hairline) var(--line);
    cursor: pointer;
    transition: background var(--ease);
  }

  .thumb {
    width: 10px;
    height: 10px;
    border-radius: 50%;

    background: var(--thumb);
    transition: margin var(--ease);
  }

  .switch[aria-checked="true"] .thumb {
    margin-left: 12px;
  }

  /* On by default: plainly on, in no colour */
  .switch[aria-checked="true"] {
    --track: var(--ink-faint);
    --thumb: var(--raised-hover);
  }

  /* Chosen: the accent marks what the user changed, on or off */
  .switch[data-changed="true"] {
    --thumb: var(--accent);

    box-shadow: inset 0 0 0 var(--hairline) var(--accent);
  }

  .switch[data-changed="true"][aria-checked="true"] {
    --track: var(--accent);
    --thumb: var(--on-accent);
  }
</style>
