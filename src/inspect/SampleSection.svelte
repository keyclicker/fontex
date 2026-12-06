<!--
@component
The Sample section of the panel: the text the stage sets, and ready
samples to put in its place.
-->
<script lang="ts">
  import { ANCHOR } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import PanelSection from "../ui/PanelSection.svelte";
  import TextArea from "../ui/TextArea.svelte";
  import type { InspectStore } from "./inspect.svelte";
  import { SAMPLES } from "./samples";

  interface Props {
    store: InspectStore;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, open, ontoggle }: Props = $props();
</script>

<PanelSection title="Sample" {open} {ontoggle}>
  <TextArea
    label="Sample text"
    value={store.state.text}
    onchange={(text) => store.setText(text)}
    anchor={ANCHOR.sampleText}
  />

  <div class="row">
    {#each SAMPLES as sample (sample.label)}
      <Button size="sm" onclick={() => store.setText(sample.text)}>
        {sample.label}
      </Button>
    {/each}
  </div>
</PanelSection>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }
</style>
