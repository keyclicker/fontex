<!--
@component
The font family knob: which family of the catalog each variant uses.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import FontPicker from "../ui/FontPicker.svelte";
  import { type CompareStore, FONT_KEY } from "./compare.svelte";
  import Knob from "./Knob.svelte";

  interface Props {
    store: CompareStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();
</script>

<Knob {store} key={FONT_KEY} title="Family">
  {#snippet lane(id, label)}
    <FontPicker
      {fonts}
      {label}
      value={store.state.variants[id].fontId}
      name={store.font(id).label}
      loading={store.loadingName(id)}
      onpick={(family) => void store.pickFont(id, family.id)}
    />
  {/snippet}
</Knob>
