<!--
@component
Window-wide drop target for files, with a veil while a drag is over
the page.
-->
<script lang="ts">
  interface Props {
    /** What the veil says, e.g. `Drop font files`. */
    prompt: string;
    onfile: (file: File) => void;
  }

  let { prompt, onfile }: Props = $props();

  // `dragenter`/`dragleave` fire per element: count to find the edge
  let depth = $state(0);

  function carriesFiles(event: DragEvent): boolean {
    return event.dataTransfer?.types.includes("Files") ?? false;
  }

  function enter(event: DragEvent): void {
    if (carriesFiles(event)) depth++;
  }

  function leave(event: DragEvent): void {
    if (carriesFiles(event)) depth = Math.max(0, depth - 1);
  }

  /** Without this the browser navigates to the dropped file. */
  function allow(event: DragEvent): void {
    if (carriesFiles(event)) event.preventDefault();
  }

  function drop(event: DragEvent): void {
    if (!carriesFiles(event)) return;

    event.preventDefault();
    depth = 0;

    for (const file of event.dataTransfer?.files ?? []) onfile(file);
  }
</script>

<svelte:window
  ondragenter={enter}
  ondragleave={leave}
  ondragover={allow}
  ondrop={drop}
/>

{#if depth > 0}
  <div class="veil">{prompt}</div>
{/if}

<style>
  .veil {
    position: fixed;
    inset: var(--space-lg);
    z-index: 10;

    display: grid;
    place-items: center;
    border: 2px dashed var(--accent);
    border-radius: var(--radius-lg);

    background: color-mix(in srgb, var(--panel) 90%, transparent);
    font-size: var(--text-xl);
    font-weight: var(--weight-bold);
    pointer-events: none;
  }
</style>
