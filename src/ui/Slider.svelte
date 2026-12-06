<!--
@component
A range slider paired with a number field for exact values. The thumb
and fill take their colour from `--tone`, set by whatever wraps it.

With `stops` the thumb only rests on those values, evenly spaced and
marked on the track: the weights of a static font family.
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
    /** The only values allowed, ascending. `value` is one of them. */
    stops?: readonly number[];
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
    stops,
    disabled = false,
    onchange,
    extra,
  }: Props = $props();

  /**
   * What the range input runs over: the value itself, or with stops
   * their indices, so the browser does the snapping and the keys.
   */
  const scale = $derived(
    stops
      ? { min: 0, max: stops.length - 1, step: 1, at: stops.indexOf(value) }
      : { min, max, step, at: value },
  );

  // Where the thumb sits, 0 to 1
  const ratio = $derived.by(() => {
    const span = scale.max - scale.min;

    return span > 0 ? (scale.at - scale.min) / span : 0;
  });

  function slide(at: number): void {
    onchange(stops ? stops[at] : at);
  }

  /** An exact number lands on the closest stop. */
  function type(typed: number): void {
    if (!stops) return onchange(typed);

    const distance = (stop: number): number => Math.abs(stop - typed);

    onchange(stops.reduce((a, b) => (distance(b) < distance(a) ? b : a)));
  }
</script>

<div class="slider">
  <div class="track">
    {#if stops && stops.length > 1}
      {#each stops as stop, i (stop)}
        <span class="tick" style:--ratio={i / (stops.length - 1)}></span>
      {/each}
    {/if}

    <input
      type="range"
      class="range"
      aria-label={label}
      aria-valuetext={stops ? String(value) : undefined}
      min={scale.min}
      max={scale.max}
      step={scale.step}
      value={scale.at}
      {disabled}
      style:--ratio={ratio}
      oninput={(event) => slide(event.currentTarget.valueAsNumber)}
    />
  </div>

  {@render extra?.()}

  <NumberField
    label="{label}, exact"
    {value}
    {min}
    {max}
    {step}
    {disabled}
    onchange={type}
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

  .track {
    --thumb: 12px;
    --track: 2px;

    position: relative;

    display: flex;
    flex: 1;
    min-width: 0;
  }

  /* A stop: a notch through the track, where the thumb's centre lands */
  .tick {
    position: absolute;
    top: calc(50% - 4px);
    left: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--ratio));

    width: var(--hairline);
    height: 8px;
    margin-left: calc(var(--hairline) / -2);

    background: var(--line-strong);
    pointer-events: none;
  }

  .range {
    /* The thumb's centre, as a length along the track */
    --fill: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--ratio));
    --ink-tone: var(--tone, var(--ink));

    position: relative;

    flex: 1;
    min-width: 0;
    height: var(--control-md);
    margin: 0;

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
