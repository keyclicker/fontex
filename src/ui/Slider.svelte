<!--
@component
A range slider paired with a number field for exact values. The thumb
and fill take their colour from `--tone`, set by whatever wraps it.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import NumberField from "./NumberField.svelte";

  interface Props {
    /** Names the slider for screen readers. */
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    disabled?: boolean;
    onchange: (value: number) => void;
    /** Extra controls between the track and the number. */
    extra?: Snippet;
  }

  let {
    label,
    value,
    min,
    max,
    step,
    disabled = false,
    onchange,
    extra,
  }: Props = $props();

  // Where the thumb sits, 0 to 1
  const ratio = $derived(max > min ? (value - min) / (max - min) : 0);
</script>

<div class="slider">
  <input
    type="range"
    class="range"
    aria-label={label}
    {min}
    {max}
    {step}
    {value}
    {disabled}
    style:--ratio={ratio}
    oninput={(event) => onchange(event.currentTarget.valueAsNumber)}
  />

  {@render extra?.()}

  <NumberField
    label="{label}, exact"
    {value}
    {min}
    {max}
    {step}
    {disabled}
    {onchange}
  />
</div>

<style>
  .slider {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-md);
    min-width: 0;
  }

  .range {
    --thumb: 12px;
    --track: 2px;

    /* The thumb's centre, as a length along the track */
    --fill: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--ratio));
    --ink-tone: var(--tone, var(--ink));

    flex: 1;
    min-width: 0;
    height: var(--control-md);

    appearance: none;
    background: transparent;
    cursor: pointer;
  }

  .range:disabled {
    cursor: default;
    opacity: 0.4;
  }

  .range::-webkit-slider-runnable-track {
    height: var(--track);
    border-radius: var(--track);
    background: linear-gradient(
      to right,
      var(--ink-tone) var(--fill),
      var(--line-strong) var(--fill)
    );
  }

  .range::-moz-range-track {
    height: var(--track);
    border-radius: var(--track);
    background: var(--line-strong);
  }

  .range::-moz-range-progress {
    height: var(--track);
    border-radius: var(--track);
    background: var(--ink-tone);
  }

  .range::-webkit-slider-thumb {
    width: var(--thumb);
    height: var(--thumb);
    margin-top: calc((var(--track) - var(--thumb)) / 2);
    border: 2px solid var(--panel);
    border-radius: 50%;

    appearance: none;
    background: var(--ink-tone);
    box-shadow: 0 0 0 var(--hairline) var(--ink-tone);
  }

  .range::-moz-range-thumb {
    width: calc(var(--thumb) - 4px);
    height: calc(var(--thumb) - 4px);
    border: 2px solid var(--panel);
    border-radius: 50%;

    background: var(--ink-tone);
    box-shadow: 0 0 0 var(--hairline) var(--ink-tone);
  }
</style>
