<!--
@component
A Features section of the panel: the OpenType features of one
variant's font, each with a switch, for that variant alone. While A
and B both show, each has a section of its own, headed by its badge.

A switch shows whether the feature is applied. It takes the accent
once the user moved it off the font's default.
-->
<script lang="ts">
  import { ANCHOR, shortcut } from "../keys/commands";
  import Icon from "../ui/Icon.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import { IconChevron, IconCopy, IconReset, IconSearch } from "../ui/icons";
  import PanelSection from "../ui/PanelSection.svelte";
  import Switch from "../ui/Switch.svelte";
  import TextField from "../ui/TextField.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import { count } from "./about";
  import {
    describeChoice,
    type FeatureRow,
    filterFeatures,
    flip,
    isOn,
    listFeatures,
    sameChoices,
  } from "./features";
  import {
    featureGroupSection,
    type InspectStore,
    otherVariant,
    type VariantId,
  } from "./inspect.svelte";
  import VariantBadge from "./VariantBadge.svelte";

  interface Props {
    store: InspectStore;
    /** The variant whose features these are. */
    id: VariantId;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, id, open, ontoggle }: Props = $props();

  // A list this long gets a field to filter it
  const FILTER_FROM = 12;

  // -------------------------------------------------------------------
  // The font
  // -------------------------------------------------------------------

  const info = $derived(store.info(id));

  const reading = $derived(info === undefined);
  const failed = $derived(info === null);

  const choices = $derived(store.features(id));

  /** Every tag the variant has a choice for. */
  const chosen = $derived(Object.keys(choices));

  // -------------------------------------------------------------------
  // The list
  // -------------------------------------------------------------------

  const list = $derived(listFeatures(info?.features, chosen));

  const rows = $derived(list.groups.flatMap((group) => group.rows));

  /** The features of the font, choices that outlived it aside. */
  const available = $derived(rows.filter((row) => !row.absent).length);

  let query = $state("");

  const groups = $derived(filterFeatures(list.groups, query));

  /** Whether a group shows its rows; a search opens every group. */
  function isOpen(group: string): boolean {
    return !!query || !store.state.collapsed[featureGroupSection(id, group)];
  }

  /** The rows of a group the user has switched. */
  function changedIn(rows: readonly FeatureRow[]): number {
    return rows.filter((row) => chosen.includes(row.tag)).length;
  }

  // -------------------------------------------------------------------
  // The header
  // -------------------------------------------------------------------

  const summary = $derived.by(() => {
    if (reading || failed) return undefined;

    const total = count(available);

    return chosen.length ? `${chosen.length} changed, ${total}` : total;
  });

  const other = $derived(otherVariant(id).toUpperCase());

  /** The other variant's choices differ from this one's. */
  const copyable = $derived(!sameChoices(store.otherFeatures(id), choices));

  /** A switch's name for screen readers, e.g. `Ligatures, B`. */
  function labelOf(row: FeatureRow): string {
    return store.comparing ? `${row.name}, ${id.toUpperCase()}` : row.name;
  }
</script>

<PanelSection title="Features" {open} {ontoggle} {summary}>
  {#snippet lead()}
    {#if store.comparing}<VariantBadge variant={id} />{/if}
  {/snippet}

  {#snippet actions()}
    {#if store.comparing}
      <IconButton
        icon={IconCopy}
        label="Copy {other}'s choices to {id.toUpperCase()}"
        size="sm"
        disabled={!copyable}
        onclick={() => store.copyFeatures(id)}
      />
    {/if}

    <IconButton
      icon={IconReset}
      label="Back to the font's defaults"
      size="sm"
      disabled={!chosen.length}
      onclick={() => store.resetFeatures(id)}
    />
  {/snippet}

  <div class="features" data-anchor={ANCHOR.features[id]}>
    {#if rows.length >= FILTER_FROM}
      <TextField
        label="Filter the features"
        type="search"
        placeholder="Filter by name or tag"
        icon={IconSearch}
        value={query}
        onchange={(text) => (query = text)}
        oncancel={() => (query = "")}
        keys={id === "a" ? shortcut("inspect.features") : undefined}
      />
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
              store.setCollapsed(featureGroupSection(id, group.id), shown)}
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
              {@const choice = choices[row.tag]}

              <li class="row">
                <span class="name" {@attach tooltip(row.description)}>
                  {row.name}
                </span>

                <code class="tag">{row.tag}</code>

                <Switch
                  label={labelOf(row)}
                  on={isOn(row, choice)}
                  changed={choice !== undefined}
                  hint={describeChoice(row, choice)}
                  onchange={() =>
                    store.setFeature(id, row.tag, flip(row, choice))}
                />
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
    {:else if rows.length === 0}
      <p class="hint">This font has no features to switch.</p>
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
