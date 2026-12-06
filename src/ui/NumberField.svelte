<!--
@component
A compact field for one exact number, clamped to `min`..`max`.
-->
<script lang="ts">
  interface Props {
    /** Names the field for screen readers. */
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    disabled?: boolean;
    onchange: (value: number) => void;
  }

  let {
    label,
    value,
    min,
    max,
    step,
    disabled = false,
    onchange,
  }: Props = $props();

  let input: HTMLInputElement | undefined = $state();

  const decimals = $derived(Math.max(0, -Math.floor(Math.log10(step))));
  const text = $derived(String(+value.toFixed(decimals)));

  $effect(() => {
    // Don't fight the user's keystrokes
    if (input && document.activeElement !== input) input.value = text;
  });

  function type(): void {
    const typed = input!.valueAsNumber;

    if (Number.isFinite(typed)) onchange(Math.min(max, Math.max(min, typed)));
  }

  /** Typing is over: show what the value was clamped to. */
  function settle(): void {
    input!.value = text;
  }
</script>

<input
  bind:this={input}
  type="number"
  class="number"
  aria-label={label}
  {min}
  {max}
  {step}
  {disabled}
  oninput={type}
  onchange={settle}
/>

<style>
  .number {
    flex: none;
    width: 50px;
    height: var(--control-md);
    padding: 0 var(--space-sm);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    appearance: textfield;
    background: var(--field);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    text-align: right;
  }

  .number::-webkit-inner-spin-button {
    appearance: none;
  }

  .number:hover:enabled {
    border-color: var(--line-strong);
  }

  .number:focus-visible {
    border-color: var(--accent);
    outline-offset: -1px;
  }

  .number:disabled {
    color: var(--ink-faint);
  }
</style>
