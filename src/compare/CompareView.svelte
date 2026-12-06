<!--
@component
Compare mode: the panel of knobs beside the stage.
-->
<script lang="ts">
  import type { Shell } from "../shell/shell.svelte";
  import PanelLayout from "../ui/PanelLayout.svelte";
  import { type CompareStore, PANEL_LIMITS } from "./compare.svelte";
  import Panel from "./Panel.svelte";
  import Stage from "./Stage.svelte";

  interface Props {
    shell: Shell;
    store: CompareStore;
  }

  let { shell, store }: Props = $props();
</script>

<PanelLayout
  label="Controls"
  side={shell.state.panelSide}
  width={store.state.panelWidth}
  limits={PANEL_LIMITS}
  onresize={(width) => store.setPanelWidth(width)}
>
  {#snippet panel()}
    <Panel {store} />
  {/snippet}

  <Stage {store} />
</PanelLayout>
