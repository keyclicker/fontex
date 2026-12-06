<!--
@component
The panel of Font, Compare and Characters: the layers on top, held in
place, and under them the sections the open mode uses, in its order,
scrolling. Style, Features and About show the selected layer.

A control never changes what is above it: what it brings or takes
away comes below it.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import AboutSection from "./AboutSection.svelte";
  import AlignSection from "./AlignSection.svelte";
  import CompareSection from "./CompareSection.svelte";
  import FeaturesSection from "./FeaturesSection.svelte";
  import {
    ABOUT_SECTION,
    ALIGN_SECTION,
    FEATURES_SECTION,
    type InspectStore,
  } from "./inspect.svelte";
  import LayersPane from "./LayersPane.svelte";
  import SampleSection from "./SampleSection.svelte";
  import StyleSection from "./StyleSection.svelte";

  interface Props {
    store: InspectStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  /** Open state and toggle of the section saved under `id`. */
  const section = (id: string) => ({
    open: !store.state.collapsed[id],
    ontoggle: (open: boolean) => store.setCollapsed(id, !open),
  });

  const mode = $derived(store.mode);
</script>

<div class="panel">
  <LayersPane {store} {fonts} />

  <div class="sections">
    {#if store.comparing}
      <CompareSection {store} {...section("compare")} />
      <AlignSection {store} {...section(ALIGN_SECTION)} />
    {/if}

    {#if mode === "font" || mode === "compare"}
      <SampleSection {store} {...section("sample")} />
    {/if}

    {#if store.selected !== null}
      <StyleSection {store} {...section("style")} />
      <FeaturesSection
        {store}
        id={store.selected}
        {...section(FEATURES_SECTION)}
      />

      {#if mode === "font" || mode === "compare"}
        <AboutSection {store} {...section(ABOUT_SECTION)} />
      {/if}
    {/if}
  </div>
</div>

<style>
  .panel {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .sections {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }
</style>
