<!--
@component
The font family knob: which loaded font each variant uses.
-->
<script lang="ts">
  import Select from "../ui/Select.svelte";
  import { type CompareStore, FONT_KEY } from "./compare.svelte";
  import Knob from "./Knob.svelte";

  interface Props {
    store: CompareStore;
  }

  let { store }: Props = $props();

  const choices = $derived(
    store.fonts.map((font) => ({ value: font.id, label: font.label })),
  );
</script>

<Knob {store} key={FONT_KEY} title="Family">
  {#snippet lane(id, label)}
    <!-- The font picker goes here, in place of the select -->
    <Select
      {label}
      {choices}
      value={store.state.variants[id].fontId}
      onchange={(fontId) => store.setFont(id, fontId)}
    />
  {/snippet}
</Knob>
