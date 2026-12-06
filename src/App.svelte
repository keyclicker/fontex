<!--
@component
The app shell: the top bar, then the view of the open mode. The
keyboard is mounted here, once.
-->
<script lang="ts">
  import CompareView from "./compare/CompareView.svelte";
  import Shortcuts from "./keys/Shortcuts.svelte";
  import LibraryView from "./library/LibraryView.svelte";
  import { type App, openInCompare } from "./shell/app";
  import DropZone from "./shell/DropZone.svelte";
  import TopBar from "./shell/TopBar.svelte";
  import Tooltip from "./ui/Tooltip.svelte";

  interface Props {
    app: App;
  }

  let { app }: Props = $props();

  const { shell, fonts, compare, library } = $derived(app);

  const mode = $derived(shell.state.mode);

  /** A dropped font opens in Compare, whichever mode is showing. */
  function loadDropped(file: File): void {
    shell.setMode("compare");
    void compare.addFontFile(file);
  }
</script>

<TopBar {shell} />

{#if mode === "library"}
  <LibraryView
    {shell}
    store={library}
    {fonts}
    oncompare={(familyId, variant) => openInCompare(app, familyId, variant)}
  />
{:else if mode === "compare"}
  <CompareView {shell} store={compare} {fonts} />
{/if}

<DropZone prompt="Drop font files" onfile={loadDropped} />
<Shortcuts {app} />
<Tooltip />
