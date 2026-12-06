<!--
@component
The knob of one axis. A variation axis slides; the weights of a
static family snap to the ones it has; its italic is a switch.
Optical size adds an `Auto` toggle that hands the value to the
browser.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import Segmented, { type Segment } from "../ui/Segmented.svelte";
  import Slider from "../ui/Slider.svelte";
  import {
    axisKey,
    type CompareStore,
    type VariantId,
  } from "./compare.svelte";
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

  // The two faces behind the `ital` stand-in of a static family
  const SLANTS: readonly Segment<"0" | "1">[] = [
    { value: "0", label: "Upright" },
    { value: "1", label: "Italic" },
  ];

  /**
   * The variant a lane shows. A lane of its own shows its variant; a
   * shared one shows the first variant on screen whose font has the
   * axis, since A's font may lack what B's has.
   */
  function shown(lane: VariantId): VariantId {
    if (store.comparing && !store.isLinked(axisKey(tag))) return lane;

    return store.visible.find((id) => store.axis(id, tag)) ?? lane;
  }

  // The keys that nudge an axis, for the ones that have them
  const AXIS_KEYS: Record<string, string> = {
    wght: `${shortcut("compare.lighter")} ${shortcut("compare.bolder")}`,
  };

  /** Slider step that gives a few hundred stops across the axis. */
  function axisStep(span: number): number {
    if (span >= 100) return 1;
    if (span >= 10) return 0.1;

    return 0.01;
  }
</script>

<Knob
  {store}
  key={axisKey(tag)}
  title={AXIS_TITLES[tag] ?? tag}
  keys={AXIS_KEYS[tag]}
  note={tag === "wght" ? (id) => store.missingStyle(id) : undefined}
>
  {#snippet lane(laneId, label)}
    {@const id = shown(laneId)}
    {@const axis = store.axis(id, tag)}
    {@const auto = store.usesAutoOpsz(id)}

    {#if axis?.stops && tag === "ital"}
      <Segmented
        {label}
        segments={SLANTS}
        value={store.axisValue(id, tag) >= 0.5 ? "1" : "0"}
        onchange={(slant) => store.setAxis(id, tag, Number(slant))}
      />
    {:else if axis}
      <Slider
        {label}
        min={axis.min}
        max={axis.max}
        step={axisStep(axis.max - axis.min)}
        stops={axis.stops}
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
