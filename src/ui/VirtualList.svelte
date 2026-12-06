<!--
@component
A scrolling list that only builds the rows on screen, so thousands of
items cost the same as a screenful. Every row is `rowHeight` tall; a
function there gives each item a height of its own.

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
    /**
     * Height of every row in CSS px, a whole number; or of each item's
     * row, for a list that mixes kinds of rows.
     */
    rowHeight: number | ((item: T) => number);
    /** Tells items apart; unique within `items`. */
    key: (item: T) => string;
    row: Snippet<[item: T, index: number, moving: boolean]>;
    /** More attributes for the scroller: a role, key handlers. */
    attributes?: HTMLAttributes<HTMLDivElement>;
    /** Index of the row at the top edge of the view; bind to read it. */
    top?: number;
    /**
     * Rows kept ready beyond each edge of the view. Fewer for tall,
     * costly rows.
     */
    overscan?: number;
  }

  let {
    label,
    items,
    rowHeight,
    key,
    row,
    attributes,
    top = $bindable(0),
    overscan = 4,
  }: Props = $props();

  // How long after the last scroll event the list counts as at rest
  const SETTLE_MS = 120;

  let scroller: HTMLElement | undefined = $state();

  let scrollTop = $state(0);
  let height = $state(0);
  let moving = $state(false);

  let settle: ReturnType<typeof setTimeout> | undefined;

  // -------------------------------------------------------------------
  // Geometry
  // -------------------------------------------------------------------

  /**
   * Where each row starts, and after the last where the list ends.
   * Only for rows of differing heights: equal ones are multiplied.
   */
  const offsets = $derived.by(() => {
    if (typeof rowHeight === "number") return undefined;

    const starts = new Float64Array(items.length + 1);

    items.forEach((item, i) => {
      starts[i + 1] = starts[i] + rowHeight(item);
    });

    return starts;
  });

  /** Where row `index` starts; `items.length` gives the list's height. */
  function offsetOf(index: number): number {
    return offsets ? offsets[index] : index * (rowHeight as number);
  }

  /** The row that holds the offset `y`; the last one beyond the end. */
  function rowAt(y: number): number {
    if (!offsets) return Math.floor(y / (rowHeight as number));

    let low = 0;
    let high = items.length - 1;

    // The last row that starts at or before `y`
    while (low < high) {
      const middle = (low + high + 1) >> 1;

      if (offsets[middle] <= y) low = middle;
      else high = middle - 1;
    }

    return low;
  }

  const first = $derived(Math.max(0, rowAt(scrollTop) - overscan));
  const last = $derived(
    Math.min(items.length, rowAt(scrollTop + height) + 1 + overscan),
  );

  const built = $derived(
    items.slice(first, last).map((item, i) => ({
      item,
      index: first + i,
      height: offsetOf(first + i + 1) - offsetOf(first + i),
    })),
  );

  $effect(() => {
    top = Math.max(0, Math.min(items.length - 1, rowAt(scrollTop)));
  });

  /** Rows that fit in the viewport, for paging. */
  export function pageSize(): number {
    const rows = offsets
      ? rowAt(scrollTop + height) - rowAt(scrollTop)
      : Math.floor(height / (rowHeight as number));

    return Math.max(1, rows);
  }

  /**
   * Scroll just far enough to bring a row fully into view.
   *
   * @param align - `start` puts the row at the top edge instead.
   */
  export function reveal(
    index: number,
    align: "nearest" | "start" = "nearest",
  ): void {
    if (!scroller) return;

    const start = offsetOf(index);
    const end = offsetOf(index + 1);

    if (align === "start" || start < scroller.scrollTop) {
      scroller.scrollTop = start;
    } else if (end > scroller.scrollTop + height) {
      scroller.scrollTop = end - height;
    }
  }

  // -------------------------------------------------------------------
  // Scrolling
  // -------------------------------------------------------------------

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
    style:height="{offsetOf(items.length)}px"
    style:padding-top="{offsetOf(first)}px"
  >
    {#each built as { item, index, height } (key(item))}
      <div class="row" style:height="{height}px">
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
