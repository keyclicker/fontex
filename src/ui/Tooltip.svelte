<!--
@component
Draws the open tooltip under its anchor, or above it when there is no
room. Mount once, at the app root.
-->
<script lang="ts">
  import Kbd from "./Kbd.svelte";
  import { tips } from "./tooltip.svelte";

  // Gap between anchor and tip, and between tip and viewport edge
  const GAP = 6;

  let el: HTMLElement | undefined = $state();

  $effect(() => {
    const tip = tips.current;
    if (!tip || !el) return;

    const { anchor } = tip;
    const { offsetWidth: width, offsetHeight: height } = el;
    const viewport = document.documentElement;

    const centered = anchor.left + anchor.width / 2 - width / 2;
    const left = Math.max(
      GAP,
      Math.min(centered, viewport.clientWidth - width - GAP),
    );

    const below = anchor.bottom + GAP;
    const fits = below + height + GAP <= viewport.clientHeight;
    const top = fits ? below : anchor.top - GAP - height;

    el.style.left = `${Math.round(left)}px`;
    el.style.top = `${Math.round(top)}px`;
  });
</script>

{#if tips.current}
  <!-- The control's own label already tells assistive tech -->
  <div class="tip" aria-hidden="true" bind:this={el}>
    {tips.current.text}
    {#if tips.current.keys}<Kbd key={tips.current.keys} />{/if}
  </div>
{/if}

<style>
  .tip {
    position: fixed;
    z-index: 100;

    display: flex;
    align-items: center;
    gap: var(--space-md);
    max-width: 260px;
    padding: var(--space-xs) var(--space-md);
    border-radius: var(--radius-md);

    background: var(--tip);
    box-shadow: var(--shadow);
    color: var(--on-tip);
    font-size: var(--text-sm);
    pointer-events: none;
  }
</style>
