<!--
@component
A scrolling list that only builds the rows on screen, so thousands of
items cost the same as a screenful. Every row is `rowHeight` tall.

`row` draws one item. Its third argument, `moving`, is true while the
list is being scrolled: skip what can wait, like fetching a preview.
-->
<script lang="ts" generics="T">
  import type { Snippet } from "svelte";
  import type { HTMLAttributes } from "svelte/elements";

  interface Props {
    /** Names the list for screen readers. */
    label: string;
    items: readonly T[];
    /** Height of every row in CSS px, a whole number. */
    rowHeight: number;
    /** Tells items apart; unique within `items`. */
    key: (item: T) => string;
    row: Snippet<[item: T, index: number, moving: boolean]>;
    /** More attributes for the scroller: a role, key handlers. */
    attributes?: HTMLAttributes<HTMLDivElement>;
  }

  let { label, items, rowHeight, key, row, attributes }: Props = $props();

  // Rows kept ready beyond each edge of the viewport
  const OVERSCAN = 4;

  // How long after the last scroll event the list counts as at rest
  const SETTLE_MS = 120;

  let scroller: HTMLElement | undefined = $state();

  let scrollTop = $state(0);
  let height = $state(0);
  let moving = $state(false);

  let settle: ReturnType<typeof setTimeout> | undefined;

  const first = $derived(
    Math.max(0, Math.floor(scrollTop / rowHeight) - OVERSCAN),
  );
  const last = $derived(
    Math.min(
      items.length,
      Math.ceil((scrollTop + height) / rowHeight) + OVERSCAN,
    ),
  );

  const built = $derived(
    items.slice(first, last).map((item, i) => ({ item, index: first + i })),
  );

  /** Rows that fit in the viewport, for paging. */
  export function pageSize(): number {
    return Math.max(1, Math.floor(height / rowHeight));
  }

  /** Scroll just far enough to bring a row fully into view. */
  export function reveal(index: number): void {
    if (!scroller) return;

    const top = index * rowHeight;
    const bottom = top + rowHeight;

    if (top < scroller.scrollTop) scroller.scrollTop = top;
    else if (bottom > scroller.scrollTop + height) {
      scroller.scrollTop = bottom - height;
    }
  }

  function scrolled(): void {
    scrollTop = scroller!.scrollTop;
    moving = true;

    clearTimeout(settle);
    settle = setTimeout(() => (moving = false), SETTLE_MS);
  }
</script>

<div
  class="list"
  aria-label={label}
  bind:this={scroller}
  bind:clientHeight={height}
  onscroll={scrolled}
  {...attributes}
>
  <!-- As tall as every row together; the padding skips the unbuilt -->
  <div
    class="rows"
    style:height="{items.length * rowHeight}px"
    style:padding-top="{first * rowHeight}px"
  >
    {#each built as { item, index } (key(item))}
      <div class="row" style:height="{rowHeight}px">
        {@render row(item, index, moving)}
      </div>
    {/each}
  </div>
</div>

<style>
  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
  }

  .list:focus-visible {
    outline-offset: -2px;
  }

  .rows {
    overflow: hidden;
  }

  .row {
    display: grid;
    overflow: hidden;
  }
</style>
