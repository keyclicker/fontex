<!--
@component
The Library sidebar: everything that narrows the list, and it all
combines. The search and what is active on top; then the sources, the
user's own groupings (by rating, and named lists, made, renamed and
deleted here), and what the fonts are: category, styles, axes and
scripts. Last, what the font cache holds.

Each choice counts what it would show, the other filters as they are.
-->
<script lang="ts">
  import {
    CATEGORIES,
    type FilterId,
    type Filters,
    type RatingRange,
    UNKNOWN,
    type WeightNeed,
  } from "../catalog";
  import type { Fonts, SourceState } from "../fonts/fonts.svelte";
  import { ANCHOR, shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import Chips, { type Chip } from "../ui/Chips.svelte";
  import Icon from "../ui/Icon.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import {
    IconAdd,
    IconAllFonts,
    type IconComponent,
    IconCurated,
    IconDelete,
    IconGoogle,
    IconList,
    IconLocked,
    IconRename,
    IconSearch,
    IconStar,
    IconSystem,
    IconUnavailable,
    IconUnrated,
    IconUserFonts,
  } from "../ui/icons";
  import NavItem from "../ui/NavItem.svelte";
  import PanelSection from "../ui/PanelSection.svelte";
  import Segmented, { type Segment } from "../ui/Segmented.svelte";
  import Select, { type Choice } from "../ui/Select.svelte";
  import Spinner from "../ui/Spinner.svelte";
  import TextField from "../ui/TextField.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import {
    AXIS_LABELS,
    CATEGORY_LABELS,
    type LibraryStore,
    RATING_SCOPES,
    scriptLabel,
  } from "./library.svelte";
  import Storage from "./Storage.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  /** Open state and toggle of the section saved under `id`. */
  const section = (id: string) => ({
    open: !store.state.collapsed[id],
    ontoggle: (open: boolean) => store.setCollapsed(id, !open),
  });

  const filters = $derived(store.state.filters);
  const counts = $derived(store.facets.counts);

  /** The whole catalog, unfiltered: its size, and what is common. */
  const everything = $derived(fonts.facets());

  /** How many families a filter's value would show. */
  const count = (id: FilterId, value: string): number =>
    counts[id].get(value) ?? 0;

  /** Families of every value of a filter: those the rest let through. */
  const sum = (id: FilterId): number =>
    [...counts[id].values()].reduce((total, n) => total + n, 0);

  /** Pick a value of a one-choice filter; picked again, drop it. */
  function toggle<K extends FilterId>(
    id: K,
    value: Filters[K],
    current: boolean,
  ): void {
    store.setFilter(id, current ? undefined : value);
  }

  // -------------------------------------------------------------------
  // Sources
  // -------------------------------------------------------------------

  // By source id; a source without one gets the catalog's own icon
  const SOURCE_ICONS: Record<string, IconComponent> = {
    registry: IconCurated,
    google: IconGoogle,
    system: IconSystem,
    user: IconUserFonts,
  };

  /** What stands in for the count of a source that can't list. */
  const BLOCKED: Record<
    Exclude<SourceState["status"], "ready">,
    { icon: IconComponent; hint: string }
  > = {
    "needs-permission": { icon: IconLocked, hint: "Needs your permission" },
    denied: { icon: IconUnavailable, hint: "Blocked in the browser" },
    unavailable: { icon: IconUnavailable, hint: "Not in this browser" },
  };

  // -------------------------------------------------------------------
  // Rating
  // -------------------------------------------------------------------

  const sameRange = (a?: RatingRange, b?: RatingRange): boolean =>
    a?.min === b?.min && a?.max === b?.max;

  /** Families rated within a range, the other filters as they are. */
  function rated({ min, max }: RatingRange): number {
    let total = 0;

    for (let stars = min; stars <= max; stars++) {
      total += count("rating", String(stars));
    }

    return total;
  }

  // -------------------------------------------------------------------
  // Styles
  // -------------------------------------------------------------------

  type Kind = "any" | "variable" | "static";

  const KINDS: readonly Segment<Kind>[] = [
    { value: "any", label: "Any" },
    {
      value: "variable",
      label: "Variable",
      hint: "Families with a variation axis",
      keys: shortcut("library.variable"),
    },
    { value: "static", label: "Static", hint: "Families of fixed styles" },
  ];

  const kind = $derived<Kind>(
    filters.variable === undefined
      ? "any"
      : filters.variable
        ? "variable"
        : "static",
  );

  const ANY = "any";

  /** One weight bound, as a select offers it. */
  const bound = (weight: number, name: string): Choice<string> => ({
    value: String(weight),
    label: `${name} ${weight}`,
  });

  const LIGHTEST: readonly Choice<string>[] = [
    { value: ANY, label: "Any" },
    bound(300, "Light"),
    bound(200, "Extra light"),
    bound(100, "Thin"),
  ];

  const BOLDEST: readonly Choice<string>[] = [
    { value: ANY, label: "Any" },
    bound(700, "Bold"),
    bound(800, "Extra bold"),
    bound(900, "Black"),
  ];

  const AT_LEAST: readonly Choice<string>[] = [
    { value: ANY, label: "Any number" },
    ...[2, 3, 4, 6, 9].map((n) => ({
      value: String(n),
      label: n === 9 ? "All nine" : `${n} or more`,
    })),
  ];

  /** Change one bound of the weights; `any` drops it. */
  function setWeight(key: keyof WeightNeed, value: string): void {
    const need = { ...filters.weights };

    if (value === ANY) delete need[key];
    else need[key] = Number(value);

    store.setFilter("weights", need);
  }

  // -------------------------------------------------------------------
  // Axes and scripts
  // -------------------------------------------------------------------

  /**
   * The values a filter has across the catalog, most common first:
   * an order that holds still while the counts change.
   */
  const common = (id: FilterId): string[] =>
    [...everything.counts[id]]
      .filter(([value]) => value !== UNKNOWN)
      .sort((a, b) => b[1] - a[1])
      .map(([value]) => value);

  const axisLabel = (tag: string): string => AXIS_LABELS[tag] ?? tag;

  const axisChips = $derived<Chip<string>[]>(
    common("axes").map((tag) => ({
      value: tag,
      label: axisLabel(tag),
      count: count("axes", tag),
      hint: AXIS_LABELS[tag] && tag,
    })),
  );

  const scriptChips = $derived<Chip<string>[]>(
    common("scripts").map((script) => ({
      value: script,
      label: scriptLabel(script),
      count: count("scripts", script),
    })),
  );

  const categoryChips = $derived<Chip<(typeof CATEGORIES)[number]>[]>(
    CATEGORIES.map((category) => ({
      value: category,
      label: CATEGORY_LABELS[category],
      count: count("categories", category),
    })),
  );

  /**
   * Families a set filter leaves out only because their source
   * doesn't say: system fonts have no category, for one.
   */
  const unknown = (...ids: FilterId[]): number =>
    ids
      .filter((id) => filters[id] !== undefined)
      .reduce((total, id) => total + count(id, UNKNOWN), 0);

  // -------------------------------------------------------------------
  // What is active
  // -------------------------------------------------------------------

  /** Each set filter in a few words, by filter. */
  const described = $derived.by(() => {
    const words: Partial<Record<FilterId, string>> = {};
    const { sources, rating, list, categories, variable } = filters;
    const { italic, weights, axes, scripts } = filters;

    if (sources) {
      words.sources = sources
        .map((id) => fonts.source(id)?.label ?? id)
        .join(", ");
    }

    if (rating) {
      const scope = RATING_SCOPES.find(({ range }) =>
        sameRange(range, rating),
      );

      words.rating = `★ ${scope?.label ?? `${rating.min}–${rating.max}`}`;
    }

    if (list) words.list = fonts.userData.list(list)?.name ?? "A list";

    if (categories) {
      words.categories = categories.map((c) => CATEGORY_LABELS[c]).join(", ");
    }

    if (variable !== undefined) {
      words.variable = variable ? "Variable" : "Static";
    }

    if (italic !== undefined) {
      words.italic = italic ? "Italics" : "No italics";
    }

    if (weights) words.weights = describeWeights(weights);
    if (axes) words.axes = axes.map(axisLabel).join(", ");
    if (scripts) words.scripts = scripts.map(scriptLabel).join(", ");

    return words;
  });

  /** The words of some filters, joined; none set: nothing. */
  const summary = (...ids: FilterId[]): string | undefined =>
    ids.flatMap((id) => described[id] ?? []).join(" · ") || undefined;

  /**
   * A section's summary: its filters, and how many families they
   * leave out only for want of data. In the header, so nothing below
   * moves when it changes.
   */
  function sectionSummary(...ids: FilterId[]): string | undefined {
    const n = unknown(...ids);
    const out = n > 0 ? `${n.toLocaleString()} unknown left out` : [];

    return [summary(...ids) ?? [], out].flat().join(" · ") || undefined;
  }

  /** `Light to Black, 4+ weights`: what the weights must reach. */
  function describeWeights({ lightest, boldest, count }: WeightNeed): string {
    const name = (choices: readonly Choice<string>[], weight?: number) =>
      choices.find(({ value }) => value === String(weight))?.label;

    const light = name(LIGHTEST, lightest);
    const bold = name(BOLDEST, boldest);

    const reach =
      light && bold
        ? `${light} to ${bold}`
        : light
          ? `Down to ${light}`
          : bold && `Up to ${bold}`;

    return [reach, count && `${count}+ weights`].filter(Boolean).join(", ");
  }

  /** The search and every set filter, in a few words. */
  const active = $derived.by(() => {
    const text = store.text.trim();
    const filtered = summary(...(Object.keys(described) as FilterId[]));

    return [text && `“${text}”`, filtered].filter(Boolean).join(" · ");
  });

  // -------------------------------------------------------------------
  // Lists
  // -------------------------------------------------------------------

  // Stands for the list that doesn't exist yet
  const NEW = "";

  /** Id of the list being named; `NEW` while one is being made. */
  let naming: string | undefined = $state();

  /** Id of the list about to be deleted, awaiting a yes. */
  let deleting: string | undefined = $state();

  function name(listId: string, text: string): void {
    const { userData } = fonts;

    if (listId === NEW) {
      store.setFilter("list", userData.createList(text).id);
    } else {
      userData.renameList(listId, text);
    }

    naming = undefined;
  }

  function remove(listId: string): void {
    store.deleteList(listId);
    deleting = undefined;
  }
</script>

{#snippet nameField(listId: string, current: string)}
  <div class="naming">
    <TextField
      label="List name"
      placeholder="List name, Enter"
      value={current}
      autofocus
      onsubmit={(text) => name(listId, text)}
      oncancel={() => (naming = undefined)}
      attributes={{ onblur: () => (naming = undefined) }}
    />
  </div>
{/snippet}

<div class="rail">
  <div class="find">
    <TextField
      label="Search fonts"
      type="search"
      icon={IconSearch}
      placeholder="Search"
      value={store.text}
      onchange={(text) => store.setText(text)}
      oncancel={store.text ? () => store.setText("") : undefined}
      anchor={ANCHOR.search}
      keys={shortcut("library.search")}
    />

    <!-- Always this tall: what is below never moves under the pointer -->
    <div class="status">
      <span class="total" role="status">
        {#if store.filtered}
          {store.results.length.toLocaleString()} of
        {/if}
        {everything.total.toLocaleString()} fonts
      </span>

      <Button
        size="sm"
        disabled={!store.filtered}
        hint="Clear the search and every filter"
        keys={shortcut("library.clear-filters")}
        onclick={() => store.clearFilters()}
      >
        Clear
      </Button>
    </div>

    <p
      class="active"
      class:none={!active}
      {@attach active ? tooltip(active) : undefined}
    >
      {active || "No filters"}
    </p>
  </div>

  <!-- Only the sections scroll: the search and the summary stay put -->
  <div class="sections">
    <PanelSection title="Sources" {...section("sources")}>
      <div class="nav">
        <NavItem
          icon={IconAllFonts}
          label="All fonts"
          count={sum("sources")}
          current={!filters.sources}
          onclick={() => store.setFilter("sources", undefined)}
        />

        {#each fonts.sources as source (source.id)}
          {@const current = !!filters.sources?.includes(source.id)}

          <NavItem
            icon={SOURCE_ICONS[source.id] ?? IconAllFonts}
            label={source.label}
            {current}
            onclick={() => toggle("sources", [source.id], current)}
          >
            {#snippet trailing()}
              {#if source.listing}
                <Spinner />
              {:else if source.status !== "ready"}
                {@const blocked = BLOCKED[source.status]}

                <span class="blocked" {@attach tooltip(blocked.hint)}>
                  <Icon icon={blocked.icon} size="sm" />
                </span>
              {:else}
                {count("sources", source.id).toLocaleString()}
              {/if}
            {/snippet}
          </NavItem>
        {/each}
      </div>
    </PanelSection>

    <PanelSection title="Rating" {...section("rating")}>
      <div class="nav">
        {#each RATING_SCOPES as { label, range } (label)}
          {@const current = sameRange(filters.rating, range)}

          <NavItem
            icon={range.max ? IconStar : IconUnrated}
            {label}
            count={rated(range)}
            {current}
            onclick={() => toggle("rating", range, current)}
          />
        {/each}
      </div>
    </PanelSection>

    <PanelSection title="Lists" {...section("lists")}>
      {#snippet actions()}
        <IconButton
          icon={IconAdd}
          label="New list"
          size="sm"
          onclick={() => (naming = NEW)}
        />
      {/snippet}

      <div class="nav">
        {#each fonts.lists as list (list.id)}
          {@const current = filters.list === list.id}

          {#if naming === list.id}
            {@render nameField(list.id, list.name)}
          {:else if deleting === list.id}
            <div class="confirm">
              <span class="question">Delete “{list.name}”?</span>
              <Button size="sm" onclick={() => remove(list.id)}>Delete</Button>
              <Button size="sm" onclick={() => (deleting = undefined)}>
                Keep
              </Button>
            </div>
          {:else}
            <NavItem
              icon={IconList}
              label={list.name}
              count={count("list", list.id)}
              {current}
              onclick={() => toggle("list", list.id, current)}
            >
              {#snippet actions()}
                <IconButton
                  icon={IconRename}
                  label="Rename"
                  size="sm"
                  onclick={() => (naming = list.id)}
                />
                <IconButton
                  icon={IconDelete}
                  label="Delete"
                  size="sm"
                  onclick={() => (deleting = list.id)}
                />
              {/snippet}
            </NavItem>
          {/if}
        {/each}

        {#if naming === NEW}
          {@render nameField(NEW, "")}
        {/if}
      </div>
    </PanelSection>

    <PanelSection
      title="Category"
      summary={sectionSummary("categories")}
      {...section("categories")}
    >
      <Chips
        label="Category"
        chips={categoryChips}
        value={filters.categories ?? []}
        onchange={(categories) => store.setFilter("categories", categories)}
      />
    </PanelSection>

    <PanelSection
      title="Styles"
      summary={sectionSummary("variable", "italic", "weights")}
      {...section("styles")}
    >
      <Segmented
        label="Variable or static"
        segments={KINDS}
        value={kind}
        onchange={(value) =>
          store.setFilter(
            "variable",
            value === "any" ? undefined : value === "variable",
          )}
      />

      <Chips
        label="Italics"
        chips={[
          {
            value: "italic",
            label: "Italics",
            count: count("italic", "italic"),
            hint: "Families with italics of their own",
          },
        ]}
        value={filters.italic ? ["italic"] : []}
        onchange={(value) =>
          store.setFilter("italic", value.length ? true : undefined)}
      />

      <div class="weights">
        <span class="caption">Lightest</span>
        <Select
          label="Lightest weight, at least as light as"
          choices={LIGHTEST}
          value={String(filters.weights?.lightest ?? ANY)}
          onchange={(value) => setWeight("lightest", value)}
        />

        <span class="caption">Boldest</span>
        <Select
          label="Boldest weight, at least as bold as"
          choices={BOLDEST}
          value={String(filters.weights?.boldest ?? ANY)}
          onchange={(value) => setWeight("boldest", value)}
        />

        <span class="caption">Weights</span>
        <Select
          label="Number of weights"
          choices={AT_LEAST}
          value={String(filters.weights?.count ?? ANY)}
          onchange={(value) => setWeight("count", value)}
        />
      </div>
    </PanelSection>

    <PanelSection
      title="Axes"
      summary={sectionSummary("axes")}
      {...section("axes")}
    >
      <Chips
        label="Variation axes"
        chips={axisChips}
        value={filters.axes ?? []}
        onchange={(axes) => store.setFilter("axes", axes)}
        limit={6}
      />
    </PanelSection>

    <PanelSection
      title="Scripts"
      summary={sectionSummary("scripts")}
      {...section("scripts")}
    >
      <Chips
        label="Scripts"
        chips={scriptChips}
        value={filters.scripts ?? []}
        onchange={(scripts) => store.setFilter("scripts", scripts)}
        limit={8}
      />
    </PanelSection>

    <PanelSection title="Storage" {...section("storage")}>
      <Storage {fonts} />
    </PanelSection>
  </div>
</div>

<style>
  /* --- Search and what is active ------------------------------------ */

  .rail {
    display: flex;
    flex-direction: column;
    height: 100%;
  }

  .sections {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .find {
    display: grid;
    flex: none;
    gap: var(--space-sm);
    grid-template-columns: minmax(0, 1fr);
    padding: var(--space-md) var(--space-lg);
    border-bottom: var(--hairline) solid var(--line);

    background: var(--panel);
  }

  .status {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-sm);
    min-height: var(--control-sm);
  }

  .total {
    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  /* One line, cut short: the tooltip and the sections say the rest */
  .active {
    margin: 0;
    overflow: hidden;

    color: var(--accent);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .active.none {
    color: var(--ink-faint);
    font-weight: var(--weight-regular);
  }

  /* --- Navigation ---------------------------------------------------- */

  .nav {
    display: grid;
    gap: var(--space-2xs);
    grid-template-columns: minmax(0, 1fr);

    /* Items reach closer to the panel's edges than its controls do */
    margin: 0 calc(-1 * var(--space-xs));
  }

  .blocked {
    display: grid;
  }

  .naming {
    display: flex;
  }

  .confirm {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    min-height: var(--control-md);
    padding-left: var(--space-md);
  }

  .question {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  /* --- Filters ------------------------------------------------------- */

  .weights {
    display: grid;
    align-items: center;
    gap: var(--space-xs) var(--space-md);
    grid-template-columns: auto minmax(0, 1fr);
  }

  .caption {
    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

</style>
