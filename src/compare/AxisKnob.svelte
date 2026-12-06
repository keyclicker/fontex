<!--
@component
The knob of one variation axis. Optical size adds an `Auto` toggle
that hands the value to the browser.
-->
<script lang="ts">
  import Button from "../ui/Button.svelte";
  import Slider from "../ui/Slider.svelte";
  import { axisKey, type CompareStore } from "./compare.svelte";
  import Knob from "./Knob.svelte";

  interface Props {
    store: CompareStore;
    /** Four-character axis tag, e.g. `wght`. */
    tag: string;
  }

  let { store, tag }: Props = $props();

  // Friendly names of the registered axes; others show their raw tag
  const AXIS_TITLES: Record<string, string> = {
    wght: "Weight",
    opsz: "Optical size",
    wdth: "Width",
    slnt: "Slant",
    ital: "Italic",
    GRAD: "Grade",
  };

  /** Slider step that gives a few hundred stops across the axis. */
  function axisStep(span: number): number {
    if (span >= 100) return 1;
    if (span >= 10) return 0.1;

    return 0.01;
  }
</script>

<Knob {store} key={axisKey(tag)} title={AXIS_TITLES[tag] ?? tag}>
  {#snippet lane(id, label)}
    {@const axis = store.axis(id, tag)}
    {@const auto = store.usesAutoOpsz(id)}

    {#if axis}
      <Slider
        {label}
        min={axis.min}
        max={axis.max}
        step={axisStep(axis.max - axis.min)}
        value={store.axisValue(id, tag)}
        disabled={tag === "opsz" && auto}
        onchange={(value) => store.setAxis(id, tag, value)}
      >
        {#snippet extra()}
          {#if tag === "opsz"}
            <Button
              size="sm"
              pressed={auto}
              hint="Let the browser pick optical size from the font size"
              onclick={() => store.setAutoOpsz(id, !auto)}
            >
              Auto
            </Button>
          {/if}
        {/snippet}
      </Slider>
    {:else}
      <p class="missing">Not in this font</p>
    {/if}
  {/snippet}
</Knob>

<style>
  .missing {
    margin: 0;
    color: var(--ink-faint);
    font-size: var(--text-sm);
  }
</style>
