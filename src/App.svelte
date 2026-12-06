<!--
@component
The app shell: the top bar, then the view of the open mode.
-->
<script lang="ts">
  import type { CompareStore } from "./compare/compare.svelte";
  import CompareView from "./compare/CompareView.svelte";
  import LibraryView from "./library/LibraryView.svelte";
  import DropZone from "./shell/DropZone.svelte";
  import type { Shell } from "./shell/shell.svelte";
  import TopBar from "./shell/TopBar.svelte";
  import IconButton from "./ui/IconButton.svelte";
  import { IconPanelLeft, IconPanelRight } from "./ui/icons";
  import Tooltip from "./ui/Tooltip.svelte";

  interface Props {
    shell: Shell;
    compare: CompareStore;
  }

  let { shell, compare }: Props = $props();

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
  <LibraryView />
{:else if mode === "compare"}
  <CompareView {shell} store={compare} />
{/if}

<DropZone prompt="Drop font files" onfile={loadDropped} />
<Tooltip />
