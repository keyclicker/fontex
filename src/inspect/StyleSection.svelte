<!--
@component
The Style section of the panel: weight, size, optical size, then every
other axis of the fonts on screen.
-->
<script lang="ts">
  import PanelSection from "../ui/PanelSection.svelte";
  import AxisKnob from "./AxisKnob.svelte";
  import type { InspectStore } from "./inspect.svelte";
  import SizeKnob from "./SizeKnob.svelte";

  interface Props {
    store: InspectStore;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, open, ontoggle }: Props = $props();

  // Weight, size, optical size, then any other axis
  const PINNED_AXES = ["wght", "opsz"];

  const otherAxes = $derived(
    store.axisTags.filter((tag) => !PINNED_AXES.includes(tag)),
  );

  const has = (tag: string): boolean => store.axisTags.includes(tag);
</script>

<PanelSection title="Style" {open} {ontoggle}>
  {#if has("wght")}<AxisKnob {store} tag="wght" />{/if}
  <SizeKnob {store} />
  {#if has("opsz")}<AxisKnob {store} tag="opsz" />{/if}

  {#each otherAxes as tag (tag)}
    <AxisKnob {store} {tag} />
  {/each}
</PanelSection>
