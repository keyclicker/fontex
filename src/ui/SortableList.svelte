<!--
@component
A short list whose rows the pointer reorders: press a row and drag it
up or down, a line shows where it lands. A press that doesn't move is
an ordinary click, so the controls inside a row keep working.

The keys that move a row belong to the app's keymap, not to the list.
-->
<script lang="ts" generics="T">
  import type { Snippet } from "svelte";

  interface Props {
    /** Names the list for screen readers. */
    label: string;
    items: readonly T[];
    /** Tells the rows apart, through a reorder too. */
    key: (item: T) => string;
    /** Draws one row. */
    row: Snippet<[item: T, index: number]>;
    /** A row was dragged from `from` to land at index `to`. */
    onmove: (from: number, to: number) => void;
  }

  let { label, items, key, row, onmove }: Props = $props();

  // How far the pointer goes before a press becomes a drag, in CSS px
  const THRESHOLD = 4;

  let list: HTMLElement | undefined = $state();

  /** A row on the move: where it was, and where it would land. */
  interface Drag {
    from: number;
    to: number;
  }

  /** The drag going on; `null` at rest. */
  let drag = $state<Drag | null>(null);

  // Where the press began, until it moves far enough to be a drag
  let press: { index: number; y: number; id: number } | null = null;

  /** The index a row dropped at viewport height `y` lands at. */
  function landing(y: number): number {
    const rows = Array.from(list?.children ?? []);
    const below = rows.findIndex((el) => {
      const box = el.getBoundingClientRect();

      return y < box.top + box.height / 2;
    });

    // The gap a row leaves closes up before it lands
    const gap = below < 0 ? rows.length : below;

    return drag && gap > drag.from ? gap - 1 : gap;
  }

  function down(event: PointerEvent, index: number): void {
    if (event.button !== 0) return;

    // A box that floats out of a row, such as a picker's list, is no row
    if ((event.target as Element).closest("[popover]")) return;

    press ={ index, y: event.clientY, id: event.pointerId };
  }

  function move(event: PointerEvent): void {
    if (!press || event.pointerId !== press.id) return;

    if (!drag) {
      if (Math.abs(event.clientY - press.y) < THRESHOLD) return;

      // A drag now: the list takes the pointer, so the click the press
      // ends in lands on the list, not on a control in the row
      list!.setPointerCapture(event.pointerId);
      drag = { from: press.index, to: press.index };
    }

    drag.to = landing(event.clientY);
  }

  function up(event: PointerEvent): void {
    if (!press || event.pointerId !== press.id) return;

    const done = drag;

    press = null;
    drag = null;

    if (done && done.to !== done.from) onmove(done.from, done.to);
  }

  /** Where the drop line shows: before row `n`, or after the last. */
  const line = $derived(
    drag && drag.to !== drag.from
      ? drag.to > drag.from
        ? drag.to + 1
        : drag.to
      : null,
  );
</script>

<ul
  class="sortable"
  aria-label={label}
  class:dragging={!!drag}
  bind:this={list}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
>
  {#each items as item, index (key(item))}
    <li
      class="row"
      class:lifted={drag?.from === index}
      class:above={line === index}
      class:below={line === items.length && index === items.length - 1}
      onpointerdown={(event) => down(event, index)}
    >
      {@render row(item, index)}
    </li>
  {/each}
</ul>

<style>
  .sortable {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    margin: 0;
    padding: 0;

    list-style: none;
    touch-action: none;
  }

  .sortable.dragging {
    cursor: grabbing;
    user-select: none;
  }

  .row {
    position: relative;
    display: grid;
  }

  .lifted {
    opacity: 0.5;
  }

  /* The drop line, on the edge the row lands at */
  .above::before,
  .below::after {
    position: absolute;
    left: 0;
    right: 0;
    z-index: 1;
    height: 2px;
    border-radius: 1px;

    background: var(--accent);
    content: "";
    pointer-events: none;
  }

  .above::before {
    top: -1px;
  }

  .below::after {
    bottom: -1px;
  }
</style>
