<!--
@component
The panel of Specimen, Versus and Glyphs: the sections the open mode
uses, in its order. The Font section leads in every mode.

A control never changes what is above it: what it brings or takes
away comes below it.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import AboutSection from "./AboutSection.svelte";
  import AlignSection from "./AlignSection.svelte";
  import CompareSection from "./CompareSection.svelte";
  import FeaturesSection from "./FeaturesSection.svelte";
  import FontSection from "./FontSection.svelte";
  import {
    ABOUT_SECTION,
    ALIGN_SECTION,
    featuresSection,
    type InspectStore,
  } from "./inspect.svelte";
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

<FontSection {store} {fonts} {...section("font")} />

{#if mode === "versus" || mode === "glyphs"}
  <CompareSection {store} {...section("compare")} />
  <AlignSection {store} {...section(ALIGN_SECTION)} />
{/if}

{#if mode === "specimen" || mode === "versus"}
  <SampleSection {store} {...section("sample")} />
{/if}

<StyleSection {store} {...section("style")} />

{#each store.visible as id (id)}
  <FeaturesSection {store} {id} {...section(featuresSection(id))} />
{/each}

{#if mode === "specimen" || mode === "versus"}
  <AboutSection {store} {...section(ABOUT_SECTION)} />
{/if}
