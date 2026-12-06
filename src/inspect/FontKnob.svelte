<!--
@component
The font family knob: which family of the catalog each variant uses.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import { ANCHOR, shortcut } from "../keys/commands";
  import FontPicker from "../ui/FontPicker.svelte";
  import {
    type InspectStore,
    FONT_KEY,
    type VariantId,
  } from "./inspect.svelte";
  import Knob from "./Knob.svelte";

  interface Props {
    store: InspectStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  const PICKER_KEYS: Record<VariantId, string | undefined> = {
    a: shortcut("inspect.font-a"),
    b: shortcut("inspect.font-b"),
  };
</script>

<Knob {store} key={FONT_KEY} title="Family">
  {#snippet lane(id, label)}
    <FontPicker
      {fonts}
      {label}
      value={store.state.variants[id].fontId}
      name={store.fontName(id)}
      loading={store.loadingName(id)}
      onpick={(family) => void store.pickFont(id, family.id)}
      anchor={ANCHOR.fontPicker[id]}
      keys={PICKER_KEYS[id]}
    />
  {/snippet}
</Knob>
