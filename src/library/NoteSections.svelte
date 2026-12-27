<!--
@component
What fontex-db's note says of a family: what it comes from, what is
similar, and a description. The tree, the names and the first line are
at hand; the rest of the note is fetched once the pane rests on the
family. Made anew for each family.
-->
<script lang="ts">
  import type { DbNote, DbText, Family } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import Button from "../ui/Button.svelte";
  import PanelSection from "../ui/PanelSection.svelte";
  import FamilyTree from "./FamilyTree.svelte";
  import type { LibraryStore } from "./library.svelte";
  import SourceLink from "./SourceLink.svelte";
  import Typeface from "./Typeface.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    family: Family;
    note: DbNote;
  }

  let { store, fonts, family, note }: Props = $props();

  // -------------------------------------------------------------------
  // The rest of the note
  // -------------------------------------------------------------------

  // How long a family stays selected before anything is fetched for
  // it: an arrow key held down runs through many
  const REST_MS = 150;

  let resting = $state(false);

  /** The note's text, once it is in. */
  let text: DbText | undefined = $state.raw();
  let failed = $state(false);

  $effect(() => {
    const timer = setTimeout(() => {
      resting = true;
      void read();
    }, REST_MS);

    return () => clearTimeout(timer);
  });

  async function read(): Promise<void> {
    failed = false;

    try {
      text = await fonts.readDbNote(family);
    } catch {
      failed = true;
    }
  }

  // -------------------------------------------------------------------
  // Words
  // -------------------------------------------------------------------

  const ancestors = $derived(fonts.ancestors(family));

  /** The note's paragraphs, each under its title. */
  const paragraphs = $derived(
    text && [
      { title: "Origin", body: text.origin },
      { title: "Look", body: text.look },
      { title: "Use it for", body: text.use },
      { title: "Avoid it for", body: text.avoid },
    ],
  );

  const written = $derived(
    new Date(note.written).toLocaleDateString(undefined, {
      dateStyle: "medium",
      timeZone: "UTC",
    }),
  );
</script>

{#if ancestors.length > 0}
  <PanelSection title="Family tree" {...store.section("tree")}>
    <FamilyTree {store} {fonts} {ancestors} quiet={!resting} />
  </PanelSection>
{/if}

<PanelSection title="Similar" {...store.section("similar")}>
  <ul class="similar">
    {#each note.similar as typeface (typeface.name)}
      {@const comparison = text?.similar.get(typeface.name)}

      <li>
        <div class="row">
          <Typeface {store} {fonts} {typeface} quiet={!resting} />
          {#if comparison?.source}<SourceLink url={comparison.source} />{/if}
        </div>

        {#if comparison?.differs}
          <p class="differs">{comparison.differs}</p>
        {:else if !text && !failed}
          <!-- Holds the line's place while it is on its way -->
          <p class="differs">&nbsp;</p>
        {/if}
      </li>
    {/each}
  </ul>
</PanelSection>

<PanelSection title="Description" {...store.section("description")}>
  <p class="summary">{note.summary}.</p>

  {#if paragraphs}
    {#each paragraphs as { title, body } (title)}
      <div>
        <h3 class="caption">{title}</h3>
        <p class="body">{body}</p>
      </div>
    {/each}
  {:else if failed}
    <div class="offline">
      <span>Couldn't load the rest.</span>
      <Button size="sm" onclick={read}>Try again</Button>
    </div>
  {:else}
    <p class="loading">Loading the rest…</p>
  {/if}

  <p class="written">Written by {note.writer}, {written}</p>
</PanelSection>

<style>
  p {
    margin: 0;
  }

  /* --- Similar ------------------------------------------------------ */

  .similar {
    display: grid;
    gap: var(--space-sm);
    grid-template-columns: minmax(0, 1fr);
    margin: 0;
    padding: 0;

    list-style: none;
  }

  .row {
    display: flex;
    align-items: baseline;
    gap: var(--space-md);
  }

  .differs {
    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  /* --- Description -------------------------------------------------- */

  .summary {
    font-weight: var(--weight-medium);
  }

  .caption {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }

  .summary,
  .body {
    line-height: 18px;
  }

  .offline {
    display: flex;
    align-items: center;
    justify-content: space-between;

    color: var(--ink-muted);
  }

  /* Said only once the wait is felt */
  .loading {
    animation: appear 90ms 400ms backwards;
    color: var(--ink-faint);
  }

  @keyframes appear {
    from {
      opacity: 0;
    }
  }

  .written {
    color: var(--ink-faint);
    font-size: var(--text-sm);
  }
</style>
