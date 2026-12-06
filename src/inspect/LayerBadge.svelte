<!--
@component
The coloured letter of a layer: `Z` on its colour. Both follow the
layer's place in the list, and the letter is the key that selects it.
-->
<script lang="ts">
  import type { InspectStore, LayerId } from "./inspect.svelte";

  interface Props {
    store: InspectStore;
    layer: LayerId;
  }

  let { store, layer }: Props = $props();
</script>

<span class="badge" style:--layer={store.colour(layer)}
  >{store.letter(layer)}</span
>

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
