<!--
@component
The pinned strip, fixed above the list: the families pinned while
browsing, drawn like the rows so they can be held against whatever the
list shows. The search and the filters don't touch it. Past a few rows
it scrolls on its own.
-->
<script lang="ts">
  import type { Family } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import { shortcut } from "../keys/commands";
  import Button from "../ui/Button.svelte";
  import Icon from "../ui/Icon.svelte";
  import { IconPin } from "../ui/icons";
  import FontRow from "./FontRow.svelte";
  import { type LibraryStore, rowHeight } from "./library.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    /** A row's list button was pressed; `anchor` is that button. */
    onlists: (family: Family, anchor: HTMLElement) => void;
    /** A row was double-clicked. */
    onopen: (family: Family) => void;
  }

  let { store, fonts, onlists, onopen }: Props = $props();

  const uid = $props.id();
</script>

<section class="pinned" aria-labelledby="{uid}-title">
  <header class="head">
    <Icon icon={IconPin} size="sm" />
    <h2 class="title" id="{uid}-title">Pinned</h2>
    <span class="count">{store.pinned.length}</span>

    <Button
      size="sm"
      hint="Unpin every font"
      keys={shortcut("library.unpin-all")}
      onclick={() => store.clearPins()}
    >
      Clear
    </Button>
  </header>

  <div class="rows" role="listbox" aria-labelledby="{uid}-title">
    {#each store.pinned as family (family.id)}
      <div class="row" style:height="{rowHeight(store.state.previewSize)}px">
        <FontRow
          {store}
          {fonts}
          {family}
          id="{uid}-{family.id}"
          quiet={store.settling}
          onlists={(anchor) => onlists(family, anchor)}
          onopen={() => onopen(family)}
        />
      </div>
    {/each}
  </div>
</section>

<style>
  /* At most this share of the column: the list keeps the rest */
  .pinned {
    display: flex;
    flex: none;
    flex-direction: column;
    max-height: 40%;

    /* A band of chrome under it: two stages, one comparison */
    border-bottom: var(--space-xs) solid var(--panel);
    box-shadow: 0 var(--hairline) 0 var(--line);

    background: var(--stage);
  }

  .head {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-sm);
    height: var(--section-head);
    padding: 0 var(--space-lg) 0 var(--space-xl);
    border-bottom: var(--hairline) solid var(--line);

    background: var(--panel);
    color: var(--ink-muted);
  }

  .title {
    margin: 0;

    font-size: var(--text-sm);
    font-weight: var(--weight-bold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .count {
    flex: 1;

    color: var(--ink-faint);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
  }

  .rows {
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .row {
    display: grid;
    overflow: hidden;
  }
</style>
