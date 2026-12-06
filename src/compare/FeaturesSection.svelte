<!--
@component
The Features section of the panel: the OpenType features of the fonts
on screen, each with a switch. Linked, one switch drives A and B;
split, each variant has a column of its own.

A switch shows whether the feature is applied. It takes the accent
once the user moved it off the font's default.
-->
<script lang="ts">
  import { ANCHOR, shortcut } from "../keys/commands";
  import Icon from "../ui/Icon.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import {
    IconChevron,
    IconLinked,
    IconReset,
    IconSearch,
    IconUnlinked,
  } from "../ui/icons";
  import PanelSection from "../ui/PanelSection.svelte";
  import Switch from "../ui/Switch.svelte";
  import TextField from "../ui/TextField.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import { count } from "./about";
  import {
    type CompareStore,
    featureGroupSection,
    FEATURES_KEY,
    VARIANT_IDS,
    type VariantId,
  } from "./compare.svelte";
  import {
    describeChoice,
    type FeatureRow,
    filterFeatures,
    flip,
    isOn,
    listFeatures,
  } from "./features";
  import VariantBadge from "./VariantBadge.svelte";

  interface Props {
    store: CompareStore;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, open, ontoggle }: Props = $props();

  // A list this long gets a field to filter it
  const FILTER_FROM = 12;

  // -------------------------------------------------------------------
  // The fonts
  // -------------------------------------------------------------------

  const linked = $derived(store.isLinked(FEATURES_KEY));
  const split = $derived(store.comparing && !linked);

  // A shared switch edits through A; the store mirrors it onto B
  const lanes = $derived(split ? VARIANT_IDS : VARIANT_IDS.slice(0, 1));

  /** What is known of each font on screen. */
  const infos = $derived(store.visible.map((id) => store.info(id)));

  const reading = $derived(infos.includes(undefined));
  const failed = $derived(infos.includes(null));

  // -------------------------------------------------------------------
  // The list
  // -------------------------------------------------------------------

  /** Every tag a lane's variant has a choice for. */
  const chosen = $derived([
    ...new Set(lanes.flatMap((id) => Object.keys(store.features(id)))),
  ]);

  const list = $derived(
    listFeatures(
      Object.fromEntries(
        store.visible.map((id, i) => [id, infos[i]?.features]),
      ),
      chosen,
    ),
  );

  const total = $derived(
    list.groups.reduce((sum, group) => sum + group.rows.length, 0),
  );

  let query = $state("");

  const groups = $derived(filterFeatures(list.groups, query));

  /** Whether a group shows its rows; a search opens every group. */
  function isOpen(group: string): boolean {
    return !!query || !store.state.collapsed[featureGroupSection(group)];
  }

  /** The rows of a group the user has switched, on any lane. */
  function changedIn(rows: readonly FeatureRow[]): number {
    return rows.filter((row) => chosen.includes(row.tag)).length;
  }

  // -------------------------------------------------------------------
  // The header
  // -------------------------------------------------------------------

  /** Switchable features per font on screen: `39`, or `39 / 12`. */
  const counts = $derived.by(() => {
    const perFont = store.visible.map(
      (id) =>
        list.groups
          .flatMap((group) => group.rows)
          .filter((row) => row.fonts.includes(id)).length,
    );

    return [...new Set(perFont)].length > 1
      ? perFont.map(count).join(" / ")
      : count(perFont[0]);
  });

  const summary = $derived.by(() => {
    if (reading || failed) return undefined;

    return chosen.length ? `${chosen.length} changed, ${counts}` : counts;
  });

  // -------------------------------------------------------------------
  // Switches
  // -------------------------------------------------------------------

  /**
   * Whether a lane has a switch for a feature: its font has it, or
   * its variant still carries a choice for it. A shared lane speaks
   * for every font on screen.
   */
  function switchable(row: FeatureRow, id: VariantId): boolean {
    return !split || row.fonts.includes(id) || row.tag in store.features(id);
  }

  /** The variant whose font alone has a feature, if the fonts differ. */
  function onlyIn(row: FeatureRow): VariantId | undefined {
    return store.visible.length > 1 && row.fonts.length === 1
      ? row.fonts[0]
      : undefined;
  }
</script>

<PanelSection title="Features" {open} {ontoggle} {summary}>
  {#snippet actions()}
    {#if chosen.length}
      <IconButton
        icon={IconReset}
        label="Back to the font's defaults"
        size="sm"
        onclick={() => lanes.forEach((id) => store.resetFeatures(id))}
      />
    {/if}

    {#if store.comparing}
      <IconButton
        icon={linked ? IconLinked : IconUnlinked}
        label={linked ? "Set A and B separately" : "Use one value for A and B"}
        size="sm"
        onclick={() => store.setLinked(FEATURES_KEY, !linked)}
      />
    {/if}
  {/snippet}

  <div class="features" data-anchor={ANCHOR.features}>
    {#if total >= FILTER_FROM}
      <TextField
        label="Filter the features"
        type="search"
        placeholder="Filter by name or tag"
        icon={IconSearch}
        value={query}
        onchange={(text) => (query = text)}
        oncancel={() => (query = "")}
        keys={shortcut("compare.features")}
      />
    {/if}

    {#if split && groups.length}
      <div class="lanes" aria-hidden="true">
        {#each lanes as id (id)}
          <span class="lane"><VariantBadge variant={id} /></span>
        {/each}
      </div>
    {/if}

    {#each groups as group (group.id)}
      {@const changed = changedIn(group.rows)}
      {@const shown = isOpen(group.id)}

      <div class="group">
        <h3 class="head">
          <button
            type="button"
            class="toggle"
            aria-expanded={shown}
            onclick={() =>
              store.setCollapsed(featureGroupSection(group.id), shown)}
          >
            <span class="chevron">
              <Icon icon={IconChevron} size="sm" />
            </span>
            {group.title}

            <span class="tally">
              {changed
                ? `${changed} of ${group.rows.length}`
                : group.rows.length}
            </span>
          </button>
        </h3>

        {#if shown}
          <ul class="rows">
            {#each group.rows as row (row.tag)}
              {@const only = onlyIn(row)}

              <li class="row">
                <span class="name" {@attach tooltip(row.description)}>
                  {row.name}
                </span>

                {#if only && !split}<VariantBadge variant={only} />{/if}

                <code class="tag">{row.tag}</code>

                {#each lanes as id (id)}
                  {@const choice = store.features(id)[row.tag]}

                  <span class="lane">
                    {#if switchable(row, id)}
                      <Switch
                        label={split
                          ? `${row.name}, ${id.toUpperCase()}`
                          : row.name}
                        on={isOn(row, choice)}
                        changed={choice !== undefined}
                        hint={describeChoice(row, choice)}
                        onchange={() =>
                          store.setFeature(id, row.tag, flip(row, choice))}
                      />
                    {:else}
                      <span
                        class="none"
                        {@attach tooltip(
                          `Not in the font of ${id.toUpperCase()}`,
                        )}>–</span
                      >
                    {/if}
                  </span>
                {/each}
              </li>
            {/each}
          </ul>
        {/if}
      </div>
    {/each}

    {#if reading}
      <p class="hint">Reading the font…</p>
    {:else if failed}
      <p class="hint failed">The font's files couldn't be read.</p>
    {:else if total === 0}
      <p class="hint">
        {store.visible.length > 1 ? "These fonts have" : "This font has"}
        no features to switch.
      </p>
    {:else if groups.length === 0}
      <p class="hint">No feature matches “{query}”.</p>
    {/if}

    {#if list.shaper.length}
      <p class="hint">
        Applied by the text engine where a script needs them:
        <code class="tag">{list.shaper.join(" ")}</code>
      </p>
    {/if}
  </div>
</PanelSection>

<style>
  .features {
    display: grid;
    gap: var(--space-md);
    grid-template-columns: minmax(0, 1fr);

    /* Scrolled to the top, the section's header stays in view */
    scroll-margin-top: var(--section-head);
  }

  /* --- Lanes: one column of switches per variant -------------------- */

  .lanes {
    display: flex;
    justify-content: flex-end;
    gap: var(--space-md);
    margin-bottom: calc(-1 * var(--space-sm));
  }

  .lane {
    display: grid;
    flex: none;
    place-items: center;
    width: 26px;
  }

  .none {
    color: var(--ink-faint);
  }

  /* --- Groups ------------------------------------------------------- */

  .group {
    display: grid;
    gap: var(--space-2xs);
    grid-template-columns: minmax(0, 1fr);
  }

  .head {
    margin: 0;
    font: inherit;
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    width: 100%;
    height: var(--control-sm);
    padding: 0;
    border: 0;

    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-align: left;
  }

  .toggle:hover {
    color: var(--ink);
  }

  .chevron {
    display: grid;
    transition: rotate var(--ease);
  }

  .toggle[aria-expanded="true"] .chevron {
    rotate: 90deg;
  }

  .tally {
    margin-left: auto;

    color: var(--ink-faint);
    font-weight: var(--weight-regular);
  }

  /* --- Rows --------------------------------------------------------- */

  .rows {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    margin: 0;
    padding: 0;

    list-style: none;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-height: var(--control-sm);
    padding-left: calc(var(--icon-sm) + var(--space-xs));
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;

    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tag {
    flex: none;

    color: var(--ink-faint);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
  }

  .hint {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  .hint.failed {
    color: var(--danger);
  }

  .hint .tag {
    overflow-wrap: anywhere;
  }
</style>
