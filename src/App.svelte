<!--
@component
The app shell: the top bar, then the view of the open mode. The
keyboard is mounted here, once.

Specimen, Versus and Glyphs share one view: a switch between them
keeps its elements, so no font loads again and nothing flashes.
-->
<script lang="ts">
  import InspectView from "./inspect/InspectView.svelte";
  import Shortcuts from "./keys/Shortcuts.svelte";
  import LibraryView from "./library/LibraryView.svelte";
  import { type App, openFile, openSpecimen, openVersus } from "./shell/app";
  import DropZone from "./shell/DropZone.svelte";
  import TopBar from "./shell/TopBar.svelte";
  import Tooltip from "./ui/Tooltip.svelte";

  interface Props {
    app: App;
  }

  let { app }: Props = $props();

  const { shell, fonts, inspect, library } = $derived(app);
</script>

<TopBar {shell} />

{#if shell.inspectMode}
  <InspectView {shell} store={inspect} {fonts} />
{:else}
  <LibraryView
    {shell}
    store={library}
    {fonts}
    onopen={(familyId) => openSpecimen(app, familyId)}
    oncompare={(familyId, variant) => openVersus(app, familyId, variant)}
  />
{/if}

<DropZone prompt="Drop font files" onfile={(file) => openFile(app, file)} />
<Shortcuts {app} />
<Tooltip />
