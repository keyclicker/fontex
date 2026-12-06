<!--
@component
The layer slots of a family, by letter: every layer, then the next free
one. A slot that holds the family shows the layer's badge, and a press
takes that layer away. The others are outlines: a press puts the family
there, in place of the layer's font, or on a new layer.

`--slots-free` hides the outlines (`hidden`) until the owner wants them
seen, as `--stars-unlit` does: a row of a long list shows only where
its font is.
-->
<script lang="ts">
  import { slotShortcut } from "../keys/commands";
  import { tooltip } from "../ui/tooltip.svelte";
  import type { InspectStore, Slot } from "./inspect.svelte";
  import LayerBadge from "./LayerBadge.svelte";

  interface Props {
    store: InspectStore;
    familyId: string;
    /** Show each slot's shortcut: the keys act on the selected font. */
    keys?: boolean;
  }

  let { store, familyId, keys = false }: Props = $props();

  /** What a press on a slot does, in words. */
  function label(slot: Slot): string {
    switch (slot.action) {
      case "add":
        return `Add as layer ${slot.letter}`;
      case "replace":
        return `Put on layer ${slot.letter}, in place of ${store.fontName(slot.layer)}`;
      case "remove":
        return `Take off layer ${slot.letter}`;
    }
  }
</script>

<span class="slots" role="group" aria-label="Layers">
  {#each store.slots(familyId) as slot, index (slot.letter)}
    {@const text = label(slot)}

    <button
      type="button"
      class="slot"
      class:filled={slot.action === "remove"}
      aria-label={text}
      aria-pressed={slot.action === "remove"}
      style:--layer={slot.action === "add"
        ? undefined
        : store.colour(slot.layer)}
      onclick={() => store.pressSlot(index, familyId)}
      {@attach tooltip(text, keys ? slotShortcut(slot.letter) : undefined)}
    >
      {#if slot.action === "remove"}
        <LayerBadge {store} layer={slot.layer} />
      {:else}
        <span class="outline">{slot.letter}</span>
      {/if}
    </button>
  {/each}
</span>

<style>
  .slots {
    display: flex;
    flex: none;
  }

  .slot {
    display: inline-grid;
    place-items: center;
    width: var(--control-sm);
    height: var(--control-sm);
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);

    background: transparent;
    cursor: pointer;
    transition: background var(--ease);
  }

  .slot:not(.filled) {
    visibility: var(--slots-free, visible);
  }

  .slot:hover {
    background: var(--hover);
  }

  /* A badge's box, its letter in a line: the layer's colour on hover */
  .outline {
    display: inline-grid;
    place-items: center;
    box-sizing: border-box;
    width: 16px;
    height: 16px;
    border: var(--hairline) solid var(--line-strong);
    border-radius: var(--radius-sm);

    color: var(--ink-faint);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    line-height: 1;
    transition:
      border-color var(--ease),
      color var(--ease);
  }

  .slot:hover .outline {
    border-color: var(--layer, var(--ink-muted));
    color: var(--layer, var(--ink-muted));
  }
</style>
