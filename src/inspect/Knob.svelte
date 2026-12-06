<!--
@component
One knob row: a title, a link toggle while comparing, and a lane per
variant, or a single shared lane while the knob is linked. Specimen
has one lane, for its variant. A `note` under a lane says what the
value can't deliver.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import IconButton from "../ui/IconButton.svelte";
  import { IconLinked, IconUnlinked } from "../ui/icons";
  import { tooltip } from "../ui/tooltip.svelte";
  import {
    type InspectStore,
    VARIANT_IDS,
    type VariantId,
  } from "./inspect.svelte";
  import VariantBadge from "./VariantBadge.svelte";

  interface Props {
    store: InspectStore;
    /** Knob key, as used in `InspectState.links`. */
    key: string;
    title: string;
    /**
     * Draws one lane's control. Gets the variant to edit and the
     * control's accessible name, e.g. `Weight, B`.
     */
    lane: Snippet<[id: VariantId, label: string]>;
    /** A caveat about one variant's value; `undefined` for none. */
    note?: (id: VariantId) => string | undefined;
    /** The keys that nudge the knob, for a tooltip on its title. */
    keys?: string;
  }

  let { store, key, title, lane, note, keys }: Props = $props();

  const linked = $derived(store.isLinked(key));
  const split = $derived(store.comparing && !linked);

  // A shared lane edits through the first variant on screen; the store
  // mirrors it onto the other
  const lanes = $derived(split ? VARIANT_IDS : store.visible.slice(0, 1));
</script>

<div class="knob">
  <div class="head">
    <h3 class="title" {@attach keys ? tooltip(title, keys) : undefined}>
      {title}
    </h3>

    {#if store.comparing}
      <IconButton
        icon={linked ? IconLinked : IconUnlinked}
        label={linked ? "Set A and B separately" : "Use one value for A and B"}
        size="sm"
        onclick={() => store.setLinked(key, !linked)}
      />
    {/if}
  </div>

  <div class="lanes">
    {#each lanes as id (id)}
      <div class="lane" data-variant={split ? id : undefined}>
        {#if store.comparing}
          <VariantBadge variant={split ? id : "ab"} />
        {/if}

        {@render lane(id, split ? `${title}, ${id.toUpperCase()}` : title)}
      </div>

      <!-- A shared lane speaks for every variant on screen -->
      {#each split ? [id] : store.visible as noted (noted)}
        {@const text = note?.(noted)}

        {#if text}
          <p class="note">
            {#if store.comparing && !split}{noted.toUpperCase()}:{/if}
            {text}
          </p>
        {/if}
      {/each}
    {/each}
  </div>
</div>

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

  .lane {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-height: var(--control-md);
  }

  .note {
    margin: 0;

    color: var(--danger);
    font-size: var(--text-sm);
  }

  /* Sliders in a lane take its variant's colour */
  .lane[data-variant="a"] {
    --tone: var(--variant-a);
  }

  .lane[data-variant="b"] {
    --tone: var(--variant-b);
  }
</style>
