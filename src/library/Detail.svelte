<!--
@component
The Library detail pane: one family up close. A specimen, what is
known about it, the user's rating, note and lists, and the way into
Inspect.
-->
<script lang="ts">
  import { drawnStyle, type Family, styleName } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import type { VariantId } from "../inspect/inspect.svelte";
  import { ANCHOR, ratingShortcut, shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import FontSample from "../ui/FontSample.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import { IconInspect, IconPin } from "../ui/icons";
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

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    family: Family;
    /** Show the family in Inspect, as variant A or B. */
    oninspect: (variant: VariantId) => void;
  }

  let { store, fonts, family, oninspect }: Props = $props();

  /** Open state and toggle of the section saved under `id`. */
  const section = (id: string) => ({
    open: !store.state.collapsed[id],
    ontoggle: (open: boolean) => store.setCollapsed(id, !open),
  });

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

  const pinned = $derived(store.isPinned(family.id));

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

    <IconButton
      icon={IconPin}
      label={pinned ? "Unpin" : "Pin"}
      size="sm"
      pressed={pinned}
      keys={shortcut("library.pin")}
      onclick={() => store.togglePin(family.id)}
    />
  </div>

  <div class="tags">
    <Tag>{fonts.sourceLabel(family)}</Tag>
    {#if family.category}<Tag>{CATEGORY_LABELS[family.category]}</Tag>{/if}
    {#if family.axes?.length}<Tag tone="accent">Variable</Tag>{/if}
  </div>

  <div class="inspect">
    <Button
      icon={IconInspect}
      hint="Open in Inspect as A"
      keys={shortcut("library.inspect-a")}
      onclick={() => oninspect("a")}
    >
      Inspect as A
    </Button>
    <Button
      icon={IconInspect}
      hint="Open in Inspect as B, beside A"
      keys={shortcut("library.inspect-b")}
      onclick={() => oninspect("b")}
    >
      Inspect as B
    </Button>
  </div>
</header>

<PanelSection
  title="Specimen"
  summary={nearest?.label ?? styleName(drawnStyle(family, style))}
  {...section("specimen")}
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

<PanelSection title="About" {...section("about")}>
  <dl class="facts">
    {#each facts as [label, value] (label)}
      <dt>{label}</dt>
      <dd>{value}</dd>
    {/each}
  </dl>
</PanelSection>

<PanelSection title="Note" {...section("note")}>
  <TextArea
    label="Note"
    placeholder="What you think of it, where it would fit…"
    value={fonts.userData.note(family.id)}
    onchange={(note) => fonts.userData.setNote(family.id, note)}
    anchor={ANCHOR.note}
  />
</PanelSection>

<PanelSection title="Lists" {...section("font-lists")}>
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
  .inspect {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }

  .inspect {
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
