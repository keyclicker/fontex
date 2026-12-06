<!--
@component
A side panel beside the main content, on the `side` it is given. The
line between them resizes the panel, by drag or arrow keys. A panel
that isn't `open` leaves its room to the content, and asks to open
when a control inside it is reached by its anchor.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { on } from "svelte/events";

  import { REVEAL } from "./anchors";
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    /** Names the panel for screen readers. */
    label: string;
    side: "left" | "right";
    /** Panel width in CSS px, a whole number. */
    width: number;
    limits: { min: number; max: number };
    onresize: (width: number) => void;
    /** Whether the panel shows. */
    open?: boolean;
    /** A control inside the closed panel was reached: open it. */
    onopen?: () => void;
    panel: Snippet;
    children: Snippet;
  }

  let {
    label,
    side,
    width,
    limits,
    onresize,
    open = true,
    onopen,
    panel,
    children,
  }: Props = $props();

  // How far an arrow key moves the divider, in CSS px
  const KEY_STEP = 16;

  let layout: HTMLElement | undefined = $state();

  /** The panel width that puts the divider under the pointer. */
  function widthAt(event: PointerEvent): number {
    const box = layout!.getBoundingClientRect();

    const x = event.clientX;

    return side === "left" ? x - box.left : box.right - x;
  }

  function grab(event: PointerEvent): void {
    if (event.button !== 0) return;

    // The capture ends by itself when the pointer goes up
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  function drag(event: PointerEvent): void {
    const divider = event.currentTarget as HTMLElement;

    if (divider.hasPointerCapture(event.pointerId)) onresize(widthAt(event));
  }

  function nudge(event: KeyboardEvent): void {
    const { key } = event;
    if (key !== "ArrowLeft" && key !== "ArrowRight") return;

    // The divider follows the arrow, whichever side the panel is on
    const rightwards = key === "ArrowRight" ? 1 : -1;
    const outwards = side === "left" ? rightwards : -rightwards;

    event.preventDefault();
    onresize(width + outwards * KEY_STEP);
  }

  /** Open up for an anchored control in the panel. */
  function reveals(aside: HTMLElement): () => void {
    return on(aside, REVEAL, () => {
      if (!open) onopen?.();
    });
  }
</script>

<div class="layout" data-side={side} bind:this={layout}>
  <!-- Hidden, not removed: the controls inside keep their state -->
  <aside
    class="panel"
    aria-label={label}
    style:width="{width}px"
    hidden={!open}
    {@attach reveals}
  >
    {@render panel()}
  </aside>

  <!-- A focusable separator with a value is a widget, per ARIA -->
  <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
  <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
  <div
    class="divider"
    role="separator"
    tabindex="0"
    aria-label="{label} width"
    aria-orientation="vertical"
    aria-valuemin={limits.min}
    aria-valuemax={limits.max}
    aria-valuenow={width}
    hidden={!open}
    onpointerdown={grab}
    onpointermove={drag}
    onkeydown={nudge}
    {@attach tooltip("Drag to resize")}
  ></div>

  <div class="content">
    {@render children()}
  </div>
</div>

<style>
  .layout {
    display: flex;
    min-height: 0;
  }

  .layout[data-side="right"] {
    flex-direction: row-reverse;
  }

  .panel {
    flex: none;
    max-width: calc(100% - var(--content-min-width));
    overflow-y: auto;

    background: var(--panel);
  }

  .divider {
    position: relative;
    z-index: 2;

    flex: none;
    width: var(--hairline);
    background: var(--line);
    cursor: col-resize;
    touch-action: none;
  }

  /* A grab area wider than the line */
  .divider::before {
    position: absolute;
    inset: 0 calc(-1 * var(--space-xs));
    content: "";
  }

  .divider:is(:hover, :active, :focus-visible) {
    background: var(--accent);
    outline: var(--hairline) solid var(--accent);
  }

  .content {
    display: grid;
    flex: 1;
    min-width: 0;
    min-height: 0;
  }
</style>
