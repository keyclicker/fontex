<!--
@component
What a typeface comes from, a line each, and under each what that
comes from in turn, set in on a line that ties it to its child.
-->
<script lang="ts">
  import type { Ancestor } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import FamilyTree from "./FamilyTree.svelte";
  import type { LibraryStore } from "./library.svelte";
  import SourceLink from "./SourceLink.svelte";
  import Typeface from "./Typeface.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    ancestors: Ancestor[];
    /** Don't fetch fonts now: the pane may be moving on. */
    quiet: boolean;
  }

  let { store, fonts, ancestors, quiet }: Props = $props();

  const RELATIONS: Record<Ancestor["relation"], string> = {
    "based-on": "Based on",
    "inspired-by": "Inspired by",
  };
</script>

<ul class="tree">
  {#each ancestors as ancestor (ancestor.record)}
    <li>
      <div class="row">
        <span class="relation">{RELATIONS[ancestor.relation]}</span>
        <Typeface {store} {fonts} typeface={ancestor} {quiet} />
        <SourceLink url={ancestor.source} />
      </div>

      {#if ancestor.from.length > 0}
        <div class="further">
          <FamilyTree {store} {fonts} ancestors={ancestor.from} {quiet} />
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .tree {
    margin: 0;
    padding: 0;

    list-style: none;
  }

  .row {
    display: flex;
    align-items: baseline;
    gap: var(--space-md);
  }

  .relation {
    flex: none;

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  .further {
    margin-left: var(--space-xs);
    padding-left: var(--space-md);
    border-left: var(--hairline) solid var(--line-strong);
  }
</style>
