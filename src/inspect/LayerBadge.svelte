<!--
@component
The coloured letter of a layer: `A` on its colour.
-->
<script lang="ts">
  import { type LayerId, letterOf } from "./inspect.svelte";

  interface Props {
    layer: LayerId;
  }

  let { layer }: Props = $props();
</script>

<span class="badge" data-layer={layer}>{letterOf(layer)}</span>

<style>
  .badge {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: var(--radius-sm);

    background: var(--layer);
    color: var(--on-layer);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    line-height: 1;
  }
</style>
