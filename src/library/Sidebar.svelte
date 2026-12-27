<!--
@component
The Library sidebar: how the list draws its fonts on top, then
everything that narrows it, and it all combines: the sources, the
user's own groupings (by rating, and named lists, made, renamed and
deleted here), and what the fonts are: class, styles, axes and
scripts. Last, what the font cache holds. The search is above the
list.

A listed choice counts what it would show, the other filters as they
are.
-->
<script lang="ts">
  import {
    type FilterId,
    type Filters,
    type Rating,
    styleName,
    UNKNOWN,
    type WeightNeed,
  } from "../catalog";
  import type { Fonts, SourceState } from "../fonts/fonts.svelte";
  import { shortcut } from "../keys/commands";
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
  import Stars from "../ui/Stars.svelte";
  import TextField from "../ui/TextField.svelte";
  import { tooltip } from "../ui/tips.svelte";
  import {
    AXIS_LABELS,
    axisLabel,
    CLASS_GROUPS,
    type LibraryStore,
    RATING_SIGNS,
    type RatingRule,
    ratingRange,
    ratingRule,
    ratingStars,
    sameRange,
    scriptLabel,
    UNRATED,
    weightLabel,
  } from "./library.svelte";
  import Preview from "./Preview.svelte";
  import Storage from "./Storage.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  const filters = $derived(store.state.filters);
  const counts = $derived(store.facets.counts);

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

  const RULES: readonly Segment<RatingRule>[] = [
    { value: "min", label: RATING_SIGNS.min, hint: "At least this many stars" },
    {
      value: "max",
      label: RATING_SIGNS.max,
      hint: "At most this many stars, of the rated fonts",
    },
    { value: "exact", label: RATING_SIGNS.exact, hint: "Exactly this many" },
  ];

  // The rule outlives its stars: clearing them keeps the sign chosen
  let rule = $state<RatingRule>(savedRule() ?? "min");

  /** The rule the saved filter reads as, when the app opens. */
  function savedRule(): RatingRule | undefined {
    const { rating } = store.state.filters;

    return rating && ratingRule(rating);
  }

  const unrated = $derived(sameRange(filters.rating, UNRATED));

  /** The stars the filter asks for; none while it is off or on unrated. */
  const stars = $derived(
    filters.rating && !unrated ? ratingStars(filters.rating, rule) : 0,
  );

  /** Ask for `rating` stars under the rule; 0 drops the filter. */
  function setStars(rating: Rating): void {
    store.setFilter("rating", rating ? ratingRange(rule, rating) : undefined);
  }

  /** Change the rule, and read the stars that are set under it. */
  function setRule(next: RatingRule): void {
    const set = stars;

    rule = next;
    if (set) setStars(set);
  }

  // -------------------------------------------------------------------
  // Styles
  // -------------------------------------------------------------------

  /** A yes-or-no filter as its row offers it: unset, `true`, `false`. */
  type Need = "any" | "yes" | "no";

  const VARIABLE: readonly Segment<Need>[] = [
    { value: "any", label: "Any" },
    {
      value: "yes",
      label: "Yes",
      hint: "Families with a variation axis",
      keys: shortcut("library.variable"),
    },
    { value: "no", label: "No", hint: "Families of fixed styles" },
  ];

  const ITALICS: readonly Segment<Need>[] = [
    { value: "any", label: "Any" },
    { value: "yes", label: "Yes", hint: "Families with italics of their own" },
    { value: "no", label: "No", hint: "Families without italics" },
  ];

  const MONOSPACE: readonly Segment<Need>[] = [
    { value: "any", label: "Any" },
    { value: "yes", label: "Yes", hint: "Every character is one width" },
    { value: "no", label: "No", hint: "Characters differ in width" },
  ];

  /** Where a yes-or-no filter stands. */
  const need = (set: boolean | undefined): Need =>
    set === undefined ? "any" : set ? "yes" : "no";

  /** What a row's choice sets its filter to. */
  const needed = (value: Need): boolean | undefined =>
    value === "any" ? undefined : value === "yes";

  const ANY = "any";

  /** One weight bound, as a select offers it. */
  const bound = (weight: number): Choice<string> => ({
    value: String(weight),
    label: weightLabel(weight),
  });

  const LIGHTEST: readonly Choice<string>[] = [
    { value: ANY, label: "Any" },
    ...[300, 200, 100].map(bound),
  ];

  const BOLDEST: readonly Choice<string>[] = [
    { value: ANY, label: "Any" },
    ...[700, 800, 900].map(bound),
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
  // Classes
  // -------------------------------------------------------------------

  /** The chips of each group: its classes, then the fonts without. */
  const classGroups = $derived(
    CLASS_GROUPS.map(({ label, has, rest }) => {
      const classes = fonts.classes
        .filter(({ branch }) => has(branch))
        .map(({ id, name, definition }) => ({
          value: id,
          label: name,
          hint: definition,
        }));

      const chips: Chip<string>[] = [...classes, ...rest].map((choice) => ({
        ...choice,
        count: count("classes", choice.value),
      }));

      return { label, chips };
    }),
  );

  // -------------------------------------------------------------------
  // Axes and scripts
  // -------------------------------------------------------------------

  /**
   * The values a filter has across the catalog, most common first:
   * an order that holds still while the counts change.
   */
  const common = (id: FilterId): string[] =>
    [...store.everything.counts[id]]
      .filter(([value]) => value !== UNKNOWN)
      .sort((a, b) => b[1] - a[1])
      .map(([value]) => value);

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

  /**
   * Families a set filter leaves out only because their source
   * doesn't say: system fonts list no scripts, for one.
   */
  const unknown = (...ids: FilterId[]): number =>
    ids
      .filter((id) => filters[id] !== undefined)
      .reduce((total, id) => total + count(id, UNKNOWN), 0);

  // -------------------------------------------------------------------
  // Summaries
  // -------------------------------------------------------------------

  /** The preview's size and style, e.g. `28 px · Bold Italic`. */
  const previewSummary = $derived(
    `${store.state.previewSize} px · ${styleName(store.state.previewStyle)}`,
  );

  /**
   * A section's summary: its filters, and how many families they
   * leave out only for want of data. In the header, so nothing below
   * moves when it changes.
   */
  function sectionSummary(...ids: FilterId[]): string | undefined {
    const n = unknown(...ids);
    const out = n > 0 ? `${n.toLocaleString()} unknown left out` : [];

    const words = [store.summarize(...ids) ?? [], out].flat();

    return words.join(" · ") || undefined;
  }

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

<PanelSection title="Sources" {...store.section("sources")}>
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
          {:else if source.failure && source.count === 0}
            <span class="blocked" {@attach tooltip("Couldn't be listed")}>
              <Icon icon={IconUnavailable} size="sm" />
            </span>
          {:else}
            {count("sources", source.id).toLocaleString()}
          {/if}
        {/snippet}
      </NavItem>
    {/each}
  </div>
</PanelSection>

<PanelSection
  title="Rating"
  summary={sectionSummary("rating")}
  {...store.section("rating")}
>
  {#snippet actions()}
    <IconButton
      icon={IconUnrated}
      label="Only fonts without a rating"
      size="sm"
      pressed={unrated}
      onclick={() => toggle("rating", UNRATED, unrated)}
    />
  {/snippet}

  <!-- One row, as a photo library filters: a rule, then its stars -->
  <div class="rating">
    <Segmented
      label="Rating is"
      segments={RULES}
      value={rule}
      onchange={setRule}
    />

    <Stars value={stars} onchange={setStars} />
  </div>
</PanelSection>

<PanelSection title="Lists" {...store.section("lists")}>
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
  title="Preview"
  summary={previewSummary}
  {...store.section("preview")}
>
  <Preview {store} />
</PanelSection>

<PanelSection
  title="Class"
  summary={store.summarize("classes")}
  {...store.section("classes")}
>
  {#each classGroups as { label, chips } (label)}
    <div class="group">
      <span class="caption">{label}</span>

      <!-- Every group holds the whole pick, and changes its own part -->
      <Chips
        label="{label} classes"
        {chips}
        value={filters.classes ?? []}
        onchange={(classes) => store.setFilter("classes", classes)}
      />
    </div>
  {/each}
</PanelSection>

<PanelSection
  title="Styles"
  summary={sectionSummary("variable", "italic", "monospace", "weights")}
  {...store.section("styles")}
>
  <!-- One grid: every style filter is a caption and its control -->
  <div class="styles">
    <div class="needs">
      <span class="caption">Variable</span>
      <Segmented
        label="Variable"
        segments={VARIABLE}
        value={need(filters.variable)}
        onchange={(value) => store.setFilter("variable", needed(value))}
      />

      <span class="caption">Italics</span>
      <Segmented
        label="Italics"
        segments={ITALICS}
        value={need(filters.italic)}
        onchange={(value) => store.setFilter("italic", needed(value))}
      />

      <span class="caption">Monospace</span>
      <Segmented
        label="Monospace"
        segments={MONOSPACE}
        value={need(filters.monospace)}
        onchange={(value) => store.setFilter("monospace", needed(value))}
      />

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
  </div>
</PanelSection>

<PanelSection
  title="Axes"
  summary={sectionSummary("axes")}
  {...store.section("axes")}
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
  {...store.section("scripts")}
>
  <Chips
    label="Scripts"
    chips={scriptChips}
    value={filters.scripts ?? []}
    onchange={(scripts) => store.setFilter("scripts", scripts)}
    limit={8}
  />
</PanelSection>

<PanelSection title="Storage" {...store.section("storage")}>
  <Storage {fonts} />
</PanelSection>

<style>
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

  /* One row; a sidebar at its narrowest puts the stars under the rule */
  .rating {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-xs) var(--space-md);
  }

  /* The rule is as wide as its three signs, not the row */
  .rating :global(.segmented) {
    flex: none;
  }

  .group {
    display: grid;
    gap: var(--space-xs);
    grid-template-columns: minmax(0, 1fr);
  }

  .needs {
    display: grid;
    align-items: center;
    gap: var(--space-xs) var(--space-md);
    grid-template-columns: auto minmax(0, 1fr);
  }

  /* Too narrow for both: each caption goes over its control */
  .styles {
    container-type: inline-size;
  }

  @container (width < 182px) {
    .needs {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  .caption {
    color: var(--ink-muted);
    font-size: var(--text-sm);
  }
</style>
