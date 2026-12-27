<!--
@component
A box over the whole app, which waits behind a veil until the box
goes. It is open for as long as it is on the page: mount it to open
it. It lives in the browser's top layer and keeps the focus in.

Escape and a press on the veil ask to close it; the focus then
returns to where it was. On opening, the focus goes to the content's
`autofocus` element, or else to the box itself.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { on } from "svelte/events";

  interface Props {
    /** Names the box for screen readers. */
    label: string;
    /** Asked to close: take the dialog off the page. */
    onclose: () => void;
    /** Width in CSS px, when the window has room for it. */
    width: number;
    /** Sit near the top, as a box that grows downwards should. */
    top?: boolean;
    children: Snippet;
  }

  let { label, onclose, width, top = false, children }: Props = $props();

  /** Show the box as a modal for as long as it is on the page. */
  function modal(box: HTMLDialogElement): () => void {
    box.showModal();

    // Not to the first button inside, as the browser would have it
    if (!box.querySelector("[autofocus]")) box.focus();

    const stops = [
      // Escape, which the browser handles itself
      on(box, "close", onclose),

      // But WebKit keeps it from the box when a search field has the
      // focus, even one with nothing left to clear
      on(box, "keydown", (event) => {
        const { value } = event.target as Partial<HTMLInputElement>;
        if (event.key !== "Escape" || event.defaultPrevented || value) return;

        event.preventDefault();
        onclose();
      }),

      // The veil is the box's own backdrop: a press there hits the box
      on(box, "pointerdown", (event) => {
        if (event.target === box) onclose();
      }),
    ];

    return () => {
      for (const stop of stops) stop();

      // Hands the focus back to where it came from
      box.close();
    };
  }
</script>

<dialog
  class="dialog"
  class:top
  tabindex="-1"
  aria-label={label}
  style:width="{width}px"
  {@attach modal}
>
  <div class="box">
    {@render children()}
  </div>
</dialog>

<style>
  .dialog {
    max-width: calc(100vw - 2 * var(--space-2xl));
    max-height: calc(100dvh - 2 * var(--space-2xl));
    padding: 0;
    overflow: hidden;
    border: var(--hairline) solid var(--line-strong);
    border-radius: var(--radius-lg);

    background: var(--panel);
    box-shadow: var(--shadow-lg);
    color: var(--ink);
    outline: none;
  }

  .dialog.top {
    margin-top: 12dvh;
  }

  .dialog::backdrop {
    background: var(--veil);
  }

  /* Fills the dialog, so that only the veil is the dialog itself */
  .box {
    display: flex;
    flex-direction: column;
    max-height: inherit;
  }
</style>
