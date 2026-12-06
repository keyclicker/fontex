<!--
@component
A floating box anchored to an element: under it, or above when there
is more room there. It lives in the browser's top layer, so nothing
clips it.

Closes on Escape, on a press outside and when focus leaves. Escape
hands the focus back to the anchor. On opening, the focus goes to the
content's `autofocus` element, if it has one.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { on } from "svelte/events";

  interface Props {
    /** Names the box for screen readers. */
    label: string;
    /** The element it hangs on; usually the button that opens it. */
    anchor: HTMLElement | undefined;
    open: boolean;
    onclose: () => void;
    /** Width in CSS px; at least as wide as the anchor. */
    width?: number;
    /**
     * Height to take when there is room, in CSS px. Leave out for a
     * box as tall as its content.
     */
    height?: number;
    children: Snippet;
  }

  let { label, anchor, open, onclose, width = 0, height, children }: Props =
    $props();

  // Gap between anchor and box, and between box and viewport edge
  const GAP = 4;
  const MARGIN = 8;

  let box: HTMLElement | undefined = $state();

  /** Put the box by its anchor, inside the viewport. */
  function place(): void {
    if (!box || !anchor) return;

    // An anchor that left the page, e.g. a row scrolled out of a list
    if (!anchor.isConnected) return onclose();

    const at = anchor.getBoundingClientRect();
    const viewport = document.documentElement;

    const boxWidth = Math.max(width, at.width);
    const left = Math.min(at.left, viewport.clientWidth - boxWidth - MARGIN);

    const below = viewport.clientHeight - at.bottom - GAP - MARGIN;
    const above = at.top - GAP - MARGIN;

    // Below, unless the box would be cut short and above has more room
    const wanted = height ?? box.scrollHeight;
    const under = below >= wanted || below >= above;
    const room = Math.max(0, under ? below : above);

    box.style.width = `${Math.round(boxWidth)}px`;
    box.style.left = `${Math.round(Math.max(MARGIN, left))}px`;
    box.style.maxHeight = `${Math.floor(room)}px`;
    box.style.height = height ? `${Math.min(height, room)}px` : "";

    if (under) {
      box.style.top = `${Math.round(at.bottom + GAP)}px`;
      box.style.bottom = "";
    } else {
      const fromBottom = viewport.clientHeight - at.top + GAP;

      box.style.top = "";
      box.style.bottom = `${Math.round(fromBottom)}px`;
    }
  }

  /** Show the box, and keep it by its anchor while it is open. */
  function float(el: HTMLElement): () => void {
    el.showPopover();
    place();

    const stops = [
      on(window, "resize", place),
      on(window, "scroll", place, { capture: true }),
      on(window, "pointerdown", pressed, { capture: true }),
    ];

    return () => {
      for (const stop of stops) stop();
    };
  }

  /** A press anywhere but the box and its anchor closes it. */
  function pressed(event: PointerEvent): void {
    const target = event.target as Node;

    if (!box?.contains(target) && !anchor?.contains(target)) onclose();
  }

  function keydown(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;

    event.preventDefault();
    event.stopPropagation();

    // Before the box goes: its focus would fall to the page
    anchor?.focus();
    onclose();
  }

  /**
   * Focus that moves on to something outside leaves the box behind.
   * The anchor is not outside: its own press decides, or closing here
   * would let that press open the box again.
   */
  function focusout(event: FocusEvent): void {
    const next = event.relatedTarget;

    if (!(next instanceof Node)) return;
    if (!box?.contains(next) && !anchor?.contains(next)) onclose();
  }
</script>

{#if open}
  <div
    class="popover"
    role="dialog"
    tabindex="-1"
    aria-label={label}
    popover="manual"
    bind:this={box}
    onkeydown={keydown}
    onfocusout={focusout}
    {@attach float}
  >
    {@render children()}
  </div>
{/if}

<style>
  .popover {
    /* Undo the browser's centred popover */
    position: fixed;
    inset: auto;

    flex-direction: column;
    margin: 0;
    padding: 0;
    overflow: hidden;
    border: var(--hairline) solid var(--line-strong);
    border-radius: var(--radius-lg);

    background: var(--panel);
    box-shadow: var(--shadow-lg);
    color: var(--ink);
  }

  /* Only while shown: the browser hides a closed popover itself */
  .popover:popover-open {
    display: flex;
  }
</style>
