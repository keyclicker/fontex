<!--
@component
The app shell: the top bar, then the view of the open mode. The
keyboard is mounted here, once.
-->
<script lang="ts">
  import InspectView from "./inspect/InspectView.svelte";
  import Shortcuts from "./keys/Shortcuts.svelte";
  import LibraryView from "./library/LibraryView.svelte";
  import { type App, inspectFont } from "./shell/app";
  import DropZone from "./shell/DropZone.svelte";
  import TopBar from "./shell/TopBar.svelte";
  import Tooltip from "./ui/Tooltip.svelte";

  interface Props {
    app: App;
  }

  let { app }: Props = $props();

  const { shell, fonts, inspect, library } = $derived(app);

  const mode = $derived(shell.state.mode);

  /** A dropped font opens in Inspect, whichever mode is showing. */
  function loadDropped(file: File): void {
    shell.setMode("inspect");
    void inspect.addFontFile(file);
  }
</script>

<TopBar {shell} />

{#if mode === "library"}
  <LibraryView
    {shell}
    store={library}
    {fonts}
    oninspect={(familyId, variant) => inspectFont(app, familyId, variant)}
  />
{:else if mode === "inspect"}
  <InspectView {shell} store={inspect} {fonts} />
{/if}

<DropZone prompt="Drop font files" onfile={loadDropped} />
<Shortcuts {app} />
<Tooltip />
