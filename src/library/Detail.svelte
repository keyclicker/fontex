<!--
@component
The Library detail pane: one family up close. A specimen, what is
known about it, the user's note and lists, and the way into Compare.
-->
<script lang="ts">
  import type { Family } from "../catalog";
  import type { VariantId } from "../compare/compare.svelte";
  import type { Fonts } from "../fonts/fonts.svelte";
  import { ANCHOR, shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import FontSample from "../ui/FontSample.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import { IconCompare, IconDislike, IconLike } from "../ui/icons";
  import PanelSection from "../ui/PanelSection.svelte";
  import Tag from "../ui/Tag.svelte";
  import TextArea from "../ui/TextArea.svelte";
  import { CATEGORY_LABELS, type LibraryStore } from "./library.svelte";
  import ListChecks from "./ListChecks.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    family: Family;
    /** Show the family in Compare, as variant A or B. */
    oncompare: (variant: VariantId) => void;
  }

  let { store, fonts, family, oncompare }: Props = $props();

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
      rows.push(["Axes", "Unknown: this font file can't be read yet"]);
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

  // -------------------------------------------------------------------
  // Verdict
  // -------------------------------------------------------------------

  const verdict = $derived(fonts.userData.verdict(family.id));
</script>

<header class="head">
  <div class="title">
    <h2 class="name">{family.name}</h2>

    <IconButton
      icon={IconLike}
      label="Like"
      pressed={verdict === "liked"}
      keys={shortcut("library.like")}
      onclick={() => fonts.judge(family.id, "liked")}
    />
    <IconButton
      icon={IconDislike}
      label="Dislike"
      pressed={verdict === "disliked"}
      keys={shortcut("library.dislike")}
      onclick={() => fonts.judge(family.id, "disliked")}
    />
  </div>

  <div class="tags">
    <Tag>{fonts.sourceLabel(family)}</Tag>
    {#if family.category}<Tag>{CATEGORY_LABELS[family.category]}</Tag>{/if}
    {#if family.axes?.length}<Tag tone="accent">Variable</Tag>{/if}
  </div>

  <div class="compare">
    <Button
      icon={IconCompare}
      hint="Open in Compare as A"
      keys={shortcut("library.compare-a")}
      onclick={() => oncompare("a")}
    >
      Compare as A
    </Button>
    <Button
      icon={IconCompare}
      hint="Open in Compare as B, beside A"
      keys={shortcut("library.compare-b")}
      onclick={() => oncompare("b")}
    >
      Compare as B
    </Button>
  </div>
</header>

<PanelSection title="Specimen" {...section("specimen")}>
  <div class="specimen">
    <FontSample
      {fonts}
      {family}
      text={store.state.previewText}
      size={HEADLINE_SIZE}
      quiet={store.typing}
      wrap
    />
    <FontSample {fonts} {family} text={PANGRAM} size={TEXT_SIZE} wrap />
  </div>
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
    gap: var(--space-2xs);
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
  .compare {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-sm);
  }

  .compare {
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
