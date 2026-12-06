<!--
@component
The Font section of the panel: the family of each variant on screen,
and fonts of the user's own, from a file or a URL. In Specimen its
header names the variant shown.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import Button from "../ui/Button.svelte";
  import { IconFile } from "../ui/icons";
  import PanelSection from "../ui/PanelSection.svelte";
  import TextField from "../ui/TextField.svelte";
  import FontKnob from "./FontKnob.svelte";
  import type { InspectStore } from "./inspect.svelte";
  import VariantBadge from "./VariantBadge.svelte";

  interface Props {
    store: InspectStore;
    fonts: Fonts;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, fonts, open, ontoggle }: Props = $props();

  const FONT_FILE_TYPES = ".ttf,.otf,.woff,.woff2";

  let picker: HTMLInputElement | undefined = $state();

  function loadPicked(): void {
    for (const file of picker!.files ?? []) void store.addFontFile(file);

    picker!.value = "";
  }
</script>

<PanelSection title="Font" {open} {ontoggle}>
  {#snippet lead()}
    {#if !store.comparing}<VariantBadge variant={store.specimen} />{/if}
  {/snippet}

  <FontKnob {store} {fonts} />

  <div class="row">
    <Button icon={IconFile} onclick={() => picker!.click()}>Load file…</Button>
    <TextField
      label="Font URL"
      type="url"
      placeholder="or paste a font URL, Enter"
      onsubmit={(url) => void store.addFontUrl(url)}
    />
  </div>

  <input
    bind:this={picker}
    type="file"
    accept={FONT_FILE_TYPES}
    multiple
    hidden
    onchange={loadPicked}
  />

  {#if store.notice}
    <p class="hint" class:failed={store.notice.failed} role="status">
      {store.notice.text}
    </p>
  {/if}
</PanelSection>

<style>
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }

  .hint {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }

  .hint.failed {
    color: var(--danger);
  }
</style>
