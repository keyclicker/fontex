<!--
@component
The font size knob, in CSS px.
-->
<script lang="ts">
  import Slider from "../ui/Slider.svelte";
  import { type CompareStore, SIZE_KEY, SIZE_LIMITS } from "./compare.svelte";
  import Knob from "./Knob.svelte";

  interface Props {
    store: CompareStore;
  }

  let { store }: Props = $props();
</script>

<Knob {store} key={SIZE_KEY} title="Size">
  {#snippet lane(id, label)}
    <Slider
      {label}
      {...SIZE_LIMITS}
      step={1}
      value={store.state.variants[id].size}
      onchange={(size) => store.setSize(id, size)}
    />
  {/snippet}
</Knob>
