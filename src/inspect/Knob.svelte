<!--
@component
One knob row: a title, a link toggle while there is more than one
layer, and the control. The control shows the selected layer's value
and writes to it, or to every layer while the knob is linked. A `note`
under it says what a value can't deliver.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import IconButton from "../ui/IconButton.svelte";
  import { IconLinked, IconUnlinked } from "../ui/icons";
  import { tooltip } from "../ui/tooltip.svelte";
  import type { InspectStore, LayerId } from "./inspect.svelte";
  import LayerBadge from "./LayerBadge.svelte";

  interface Props {
    store: InspectStore;
    /** Knob key, as used in `InspectState.links`. */
    key: string;
    title: string;
    /**
     * Draws the control. Gets the selected layer and the control's
     * accessible name, e.g. `Weight, B`.
     */
    control: Snippet<[id: LayerId, label: string]>;
    /** A caveat about one layer's value; `undefined` for none. */
    note?: (id: LayerId) => string | undefined;
    /** The keys that nudge the knob, for a tooltip on its title. */
    keys?: string;
  }

  let { store, key, title, control, note, keys }: Props = $props();

  const linked = $derived(store.isLinked(key));
  const several = $derived(store.layers.length > 1);

  // Unlinked, the value is the selected layer's own: its badge says so
  const own = $derived(several && !linked);

  /** The layers a note may speak for: all on screen while linked. */
  const noted = $derived(
    linked
      ? store.visible
      : store.selected === null
        ? []
        : [store.selected],
  );
</script>

{#if store.selected !== null}
  {@const id = store.selected}

  <div class="knob">
    <div class="head">
      <h3 class="title" {@attach keys ? tooltip(title, keys) : undefined}>
        {title}
      </h3>

      {#if several}
        <IconButton
          icon={linked ? IconLinked : IconUnlinked}
          label={linked
            ? "One value for every layer: set each on its own"
            : `${store.letter(id)}'s own value: use one for every layer`}
          size="sm"
          onclick={() => store.setLinked(key, !linked)}
        />
      {/if}
    </div>

    <div class="lanes">
      <div
        class="control"
        class:own
        style:--layer={own ? store.colour(id) : undefined}
      >
        {#if own}<LayerBadge {store} layer={id} />{/if}

        {@render control(id, own ? `${title}, ${store.letter(id)}` : title)}
      </div>

      {#each noted as layer (layer)}
        {@const text = note?.(layer)}

        {#if text}
          <p class="note">
            {#if noted.length > 1}{store.letter(layer)}:{/if}
            {text}
          </p>
        {/if}
      {/each}
    </div>
  </div>
{/if}

<style>
  .knob {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
  }

  /* Sits on its control: the link button rises into the gap above */
  .head {
    display: flex;
    align-items: end;
    justify-content: space-between;
    height: var(--control-title);
  }

  .title {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }

  /* Spaced as every other stack of controls in the panel */
  .lanes {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--stack-gap);
  }

  .control {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-height: var(--control-md);
  }

  /* A layer's own value takes its colour */
  .control.own {
    --tone: var(--layer);
  }

  .note {
    margin: 0;

    color: var(--danger);
    font-size: var(--text-sm);
  }
</style>
