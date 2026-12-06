<!--
@component
Compare mode: the stage, and the panel of knobs as its inspector.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import type { Shell } from "../shell/shell.svelte";
  import PanelLayout from "../ui/PanelLayout.svelte";
  import { type CompareStore, PANEL_LIMITS } from "./compare.svelte";
  import Panel from "./Panel.svelte";
  import Stage from "./Stage.svelte";

  interface Props {
    shell: Shell;
    store: CompareStore;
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
