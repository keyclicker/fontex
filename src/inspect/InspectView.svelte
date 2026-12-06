<!--
@component
Font, Compare and Characters: the stage, and the panel of the open mode
as its inspector. One view for the three, so a switch between them
keeps every element.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import type { Shell } from "../shell/shell.svelte";
  import PanelLayout from "../ui/PanelLayout.svelte";
  import { type InspectStore, PANEL_LIMITS } from "./inspect.svelte";
  import Panel from "./Panel.svelte";
  import Stage from "./Stage.svelte";

  interface Props {
    shell: Shell;
    store: InspectStore;
    fonts: Fonts;
  }

  let { shell, store, fonts }: Props = $props();
</script>

<PanelLayout
  label="Controls"
  side="right"
  width={store.state.panelWidth}
  limits={PANEL_LIMITS}
  onresize={(width) => store.setPanelWidth(width)}
  open={shell.state.inspector}
  onopen={() => shell.setInspector(true)}
>
  {#snippet panel()}
    <Panel {store} {fonts} />
  {/snippet}

  <Stage {store} />
</PanelLayout>
