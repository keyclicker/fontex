<!--
@component
The app shell: the top bar, then the view of the open mode.
-->
<script lang="ts">
  import type { CompareStore, VariantId } from "./compare/compare.svelte";
  import CompareView from "./compare/CompareView.svelte";
  import type { Fonts } from "./fonts/fonts.svelte";
  import type { LibraryStore } from "./library/library.svelte";
  import LibraryView from "./library/LibraryView.svelte";
  import DropZone from "./shell/DropZone.svelte";
  import type { Shell } from "./shell/shell.svelte";
  import TopBar from "./shell/TopBar.svelte";
  import IconButton from "./ui/IconButton.svelte";
  import { IconPanelLeft, IconPanelRight } from "./ui/icons";
  import Tooltip from "./ui/Tooltip.svelte";

  interface Props {
    shell: Shell;
    fonts: Fonts;
    compare: CompareStore;
    library: LibraryStore;
  }

  let { shell, fonts, compare, library }: Props = $props();

  const mode = $derived(shell.state.mode);

  // The side the panel would move to
  const otherSide = $derived(
    shell.state.panelSide === "left" ? "right" : "left",
  );

  /** A dropped font opens in Compare, whichever mode is showing. */
  function loadDropped(file: File): void {
    shell.setMode("compare");
    void compare.addFontFile(file);
  }

  /** From the Library: the font loads while Compare opens. */
  function openInCompare(familyId: string, variant: VariantId): void {
    shell.setMode("compare");
    void compare.openFont(variant, familyId);
  }
</script>

<TopBar {shell}>
  {#snippet actions()}
    {#if mode === "compare"}
      <IconButton
        icon={otherSide === "left" ? IconPanelLeft : IconPanelRight}
        label="Dock the panel {otherSide}"
        onclick={() => shell.setPanelSide(otherSide)}
      />
    {/if}
  {/snippet}
</TopBar>

{#if mode === "library"}
  <LibraryView store={library} {fonts} oncompare={openInCompare} />
{:else if mode === "compare"}
  <CompareView {shell} store={compare} {fonts} />
{/if}

<DropZone prompt="Drop font files" onfile={loadDropped} />
<Tooltip />
