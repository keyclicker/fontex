<!--
@component
One family in the Library list or the pinned strip: its name and
what it is on a caption line, the preview text in its own font below.
The stars, the list and the pin buttons show while the row has
attention, or once they are set. A double click opens the family.
-->
<script lang="ts">
  import { type Family, isLowRating } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import { ratingShortcut, shortcut } from "../keys/commands";
  import FontSample from "../ui/FontSample.svelte";
  import Icon from "../ui/Icon.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import { IconAddToList, IconNote, IconPin } from "../ui/icons";
  import Stars from "../ui/Stars.svelte";
  import Tag from "../ui/Tag.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import {
    type LibraryStore,
    nearestNote,
    PREVIEW_LINE_HEIGHT,
  } from "./library.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    family: Family;
    /** DOM id, for the list's `aria-activedescendant`. */
    id: string;
    /** Don't fetch a preview now; the list is on the move. */
    quiet: boolean;
    /** The list button was pressed; `anchor` is that button. */
    onlists: (anchor: HTMLElement) => void;
    /** The row was double-clicked. */
    onopen: () => void;
  }

  let { store, fonts, family, id, quiet, onlists, onopen }: Props = $props();

  const rating = $derived(fonts.userData.rating(family.id));
  const note = $derived(fonts.userData.note(family.id));
  const listed = $derived(fonts.userData.listsOf(family.id).length > 0);

  const pinned = $derived(store.isPinned(family.id));
  const nearest = $derived(nearestNote(family, store.state.previewStyle));

  const selected = $derived(store.state.selected === family.id);

  /** Open on a double click, unless it was on a control of the row. */
  function open(event: MouseEvent): void {
    if ((event.target as Element).closest("button")) return;

    onopen();
  }
</script>

<!--
  The list holds the focus and the keys. The click is taken on its way
  down: the row is selected before a control in it acts, so a rating
  that takes the row out of the list moves the selection on.
-->
<!-- svelte-ignore a11y_click_events_have_key_events -->
<div
  class="font"
  class:low={isLowRating(rating)}
  role="option"
  tabindex="-1"
  {id}
  aria-selected={selected}
  onclickcapture={() => store.select(family)}
  ondblclick={open}
>
  <div class="caption">
    <span class="name">{family.name}</span>
    <span class="source">{fonts.sourceLabel(family)}</span>
    {#if family.axes?.length}<Tag tone="accent">Variable</Tag>{/if}

    {#if nearest}
      <span class="nearest" {@attach tooltip(nearest.hint)}>
        {nearest.label}
      </span>
    {/if}

    {#if note}
      <span class="note" {@attach tooltip(note)}>
        <Icon icon={IconNote} size="sm" />
      </span>
    {/if}

    <span class="actions">
      <!-- The keys act on the selected font: only its row shows them -->
      <Stars
        value={rating}
        size="sm"
        keys={selected ? ratingShortcut : undefined}
        onchange={(stars) => store.rate(family.id, stars)}
      />

      <span class="toggle" class:set={listed}>
        <IconButton
          icon={IconAddToList}
          label="Add to a list"
          size="sm"
          pressed={listed}
          onclick={(event) => onlists(event.currentTarget as HTMLElement)}
        />
      </span>

      <span class="toggle" class:set={pinned}>
        <IconButton
          icon={IconPin}
          label={store.pinLabel(family.id)}
          size="sm"
          pressed={pinned}
          disabled={!store.canPin(family.id)}
          keys={selected ? shortcut("library.pin") : undefined}
          onclick={() => store.togglePin(family.id)}
        />
      </span>
    </span>
  </div>

  <div class="line" style:line-height={PREVIEW_LINE_HEIGHT}>
    <FontSample
      {fonts}
      {family}
      text={store.state.previewText}
      size={store.state.previewSize}
      style={store.state.previewStyle}
      {quiet}
    />
  </div>
</div>

<style>
  .font {
    display: grid;
    align-content: center;
    gap: var(--space-2xs);
    grid-template-columns: minmax(0, 1fr);
    padding: 0 var(--space-lg) 0 var(--space-xl);
    border-bottom: var(--hairline) solid var(--stage-line);

    /* A bar down the left edge marks the selected row */
    box-shadow: inset 2px 0 0 transparent;
    cursor: default;
  }

  .font:hover {
    background: var(--hover);
  }

  .font[aria-selected="true"] {
    background: var(--accent-wash);
    box-shadow: inset 2px 0 0 var(--accent);
  }

  /* --- Caption ------------------------------------------------------ */

  .caption {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    height: var(--control-sm);

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .source {
    flex: none;
    color: var(--ink-faint);
  }

  .note {
    display: grid;
    color: var(--ink-faint);
  }

  /* The style it is drawn in, where it lacks the asked one: quiet */
  .nearest {
    flex: none;
    color: var(--ink-faint);
  }

  .actions {
    display: flex;
    gap: var(--space-md);
    margin-left: auto;

    /* What isn't set waits for the row to get attention */
    --stars-unlit: hidden;
  }

  .toggle:not(.set) {
    visibility: hidden;
  }

  .font:is(:hover, :focus-within, [aria-selected="true"]) .actions {
    --stars-unlit: visible;
  }

  .font:is(:hover, :focus-within, [aria-selected="true"]) .toggle {
    visibility: visible;
  }

  /* --- Sample ------------------------------------------------------- */

  .line {
    display: flex;

    color: var(--stage-ink);
  }

  /* A font rated out of the running steps back */
  .low .line {
    opacity: 0.35;
  }
</style>
