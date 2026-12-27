<!--
@component
The Library detail pane: one family up close. A specimen, where it
comes from and what is like it, what is known about it, the user's
rating, note and lists, its layer slots, and the way into Font.
-->
<script lang="ts">
  import { drawnStyle, type Family, styleName } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import LayerSlots from "../inspect/LayerSlots.svelte";
  import { ANCHOR, ratingShortcut, shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import FontSample from "../ui/FontSample.svelte";
  import { IconFont } from "../ui/icons";
  import PanelSection from "../ui/PanelSection.svelte";
  import Stars from "../ui/Stars.svelte";
  import Tag from "../ui/Tag.svelte";
  import TextArea from "../ui/TextArea.svelte";
  import {
    CATEGORY_LABELS,
    type LibraryStore,
    nearestNote,
  } from "./library.svelte";
  import ListChecks from "./ListChecks.svelte";
  import NoteSections from "./NoteSections.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    family: Family;
    /** Show the family in Font, on the selected layer. */
    onopen: () => void;
  }

  let { store, fonts, family, onopen }: Props = $props();

  // -------------------------------------------------------------------
  // Class and note
  // -------------------------------------------------------------------

  const fontClass = $derived(fonts.classOf(family));

  /** The class with its finer style, e.g. `Slab serif · Typewriter`. */
  const className = $derived(
    [fontClass?.name, fonts.subStyleOf(family)].filter(Boolean).join(" · "),
  );

  /** What fontex-db says of the family, where someone wrote it up. */
  const note = $derived(fonts.dbNote(family));

  // -------------------------------------------------------------------
  // Specimen
  // -------------------------------------------------------------------

  const HEADLINE_SIZE = 40;
  const TEXT_SIZE = 16;

  const PANGRAM =
    "Sphinx of black quartz, judge my vow. " +
    "The five boxing wizards jump quickly; 0123456789.";

  // In the list's preview style; the header says which real one
  const style = $derived(store.state.previewStyle);
  const nearest = $derived(nearestNote(family, style));

  // -------------------------------------------------------------------
  // Facts
  // -------------------------------------------------------------------

  /** What is known about the family, as label and value. */
  const facts = $derived.by(() => {
    const { category, designers, license, axes, weights, italics, subsets } =
      family;

    const rows: [label: string, value: string][] = [
      ["Source", fonts.sourceLabel(family)],
    ];

    if (category) rows.push(["Category", CATEGORY_LABELS[category]]);
    if (designers?.length) rows.push(["Designer", designers.join(", ")]);
    if (license) rows.push(["Licence", license]);

    if (!axes) {
      rows.push(["Axes", "Unknown: this font file can't be read"]);
    } else if (axes.length) {
      rows.push([
        "Axes",
        axes.map(({ tag, min, max }) => `${tag} ${min}–${max}`).join(", "),
      ]);
    }

    // A variable family covers its range; the faces matter otherwise
    if (!axes?.some((axis) => axis.tag === "wght")) {
      if (weights.length) rows.push(["Weights", weights.join(", ")]);
      if (italics.length) rows.push(["Italics", italics.join(", ")]);
    } else {
      rows.push(["Italic", italics.length ? "Yes" : "No"]);
    }

    if (subsets?.length) rows.push(["Scripts", subsets.join(", ")]);

    return rows;
  });
</script>

<header class="head">
  <div class="title">
    <h2 class="name">{family.name}</h2>

    <Stars
      value={fonts.userData.rating(family.id)}
      keys={ratingShortcut}
      onchange={(stars) => store.rate(family.id, stars)}
    />
  </div>

  <div class="tags">
    <Tag>{fonts.sourceLabel(family)}</Tag>
    {#if fontClass}
      <Tag hint={fontClass.definition}>{className}</Tag>
    {:else if family.category}
      <Tag>{CATEGORY_LABELS[family.category]}</Tag>
    {/if}
    {#if family.axes?.length}<Tag tone="accent">Variable</Tag>{/if}
  </div>

  <div class="open">
    <Button
      icon={IconFont}
      hint="Show it in Font, on the selected layer"
      keys={shortcut("library.open")}
      onclick={onopen}
    >
      Open in Font
    </Button>

    <LayerSlots store={store.layers} familyId={family.id} keys />
  </div>
</header>

<PanelSection
  title="Specimen"
  summary={nearest?.label ?? styleName(drawnStyle(family, style))}
  {...store.section("specimen")}
>
  <div class="specimen">
    <FontSample
      {fonts}
      {family}
      text={store.state.previewText}
      size={HEADLINE_SIZE}
      {style}
      quiet={store.settling}
      wrap
    />
    <FontSample
      {fonts}
      {family}
      text={PANGRAM}
      size={TEXT_SIZE}
      {style}
      quiet={store.settling}
      wrap
    />
  </div>

  {#if nearest}<p class="nearest">{nearest.hint}.</p>{/if}
</PanelSection>

{#if note}
  <!-- Anew for each family: what was fetched for one is not another's -->
  {#key family.id}
    <NoteSections {store} {fonts} {family} {note} />
  {/key}
{/if}

<PanelSection title="About" {...store.section("about")}>
  <dl class="facts">
    {#each facts as [label, value] (label)}
      <dt>{label}</dt>
      <dd>{value}</dd>
    {/each}
  </dl>
</PanelSection>

<PanelSection title="Note" {...store.section("note")}>
  <TextArea
    label="Note"
    placeholder="What you think of it, where it would fit…"
    value={fonts.userData.note(family.id)}
    onchange={(note) => fonts.userData.setNote(family.id, note)}
    anchor={ANCHOR.note}
  />
</PanelSection>

<PanelSection title="Lists" {...store.section("font-lists")}>
  <ListChecks {fonts} {family} anchor={ANCHOR.lists} />
</PanelSection>

<style>
  .head {
    display: grid;
    gap: var(--space-md);
    grid-template-columns: minmax(0, 1fr);
    padding: var(--space-lg);
    border-bottom: var(--hairline) solid var(--line);
  }

  .title {
    display: flex;
    align-items: center;
    gap: var(--space-md);
  }

  .name {
    flex: 1;
    min-width: 0;
    margin: 0;
    overflow: hidden;

    font-size: var(--text-xl);
    font-weight: var(--weight-bold);
    letter-spacing: -0.01em;
    line-height: 26px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tags,
  .open {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }

  /* The ways onto the layers: Font's, then the slots, at the far end */
  .open {
    align-items: center;
    justify-content: space-between;
    margin-top: var(--space-xs);
  }

  /* --- Specimen ----------------------------------------------------- */

  .specimen {
    display: grid;
    gap: var(--space-lg);
    grid-template-columns: minmax(0, 1fr);
    padding: var(--space-lg);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    background: var(--stage);
    color: var(--stage-ink);
    line-height: 1.3;
  }

  .nearest {
    margin: 0;

    color: var(--ink-faint);
    font-size: var(--text-sm);
  }

  /* --- Facts -------------------------------------------------------- */

  .facts {
    display: grid;
    gap: var(--space-sm) var(--space-lg);
    grid-template-columns: auto minmax(0, 1fr);
    margin: 0;
  }

  dt {
    color: var(--ink-muted);
  }

  dd {
    margin: 0;
    overflow-wrap: anywhere;
  }
</style>
