<!--
@component
The font size knob, in CSS px.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import Slider from "../ui/Slider.svelte";
  import { type InspectStore, SIZE_KEY, SIZE_LIMITS } from "./inspect.svelte";
  import Knob from "./Knob.svelte";

  interface Props {
    store: InspectStore;
  }

  let { store }: Props = $props();

  const keys = `${shortcut("inspect.smaller")} ${shortcut("inspect.larger")}`;
</script>

<Knob {store} key={SIZE_KEY} title="Size" {keys}>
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
