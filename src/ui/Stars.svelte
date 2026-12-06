<!--
@component
A rating in stars. With `onchange` it is a control: a click on a star
gives that many, a click on the last lit one takes the rating back.
Without it, the lit stars alone show what the rating is.

`--stars-unlit` hides the unlit stars of the control (`hidden`) until
its owner wants them seen: a rated row of a long list reads at a
glance, and an unrated one stays clean.
-->
<script lang="ts">
  import { type Rating, RATINGS } from "../catalog";
  import Icon from "./Icon.svelte";
  import { IconStar } from "./icons";
  import { tooltip } from "./tooltip.svelte";

  interface Props {
    value: Rating;
    /** Gets the new rating; 0 when the rating was taken back. */
    onchange?: (rating: Rating) => void;
    size?: "sm" | "md";
    /** The shortcut of a rating; gives its star a tooltip to show it. */
    keys?: (rating: Rating) => string | undefined;
  }

  let { value, onchange, size = "md", keys }: Props = $props();

  const name = (rating: Rating): string =>
    rating === 1 ? "1 star" : `${rating} stars`;
</script>

{#if onchange}
  <span class="stars" role="group" aria-label="Rating">
    {#each RATINGS as rating (rating)}
      {@const shortcut = keys?.(rating)}

      <button
        type="button"
        class="star"
        class:lit={rating <= value}
        data-size={size}
        aria-label={name(rating)}
        aria-pressed={rating === value}
        onclick={() => onchange(rating === value ? 0 : rating)}
        {@attach shortcut ? tooltip(name(rating), shortcut) : undefined}
      >
        <Icon icon={IconStar} {size} />
      </button>
    {/each}
  </span>
{:else if value}
  <span class="stars" role="img" aria-label={name(value)}>
    {#each RATINGS.slice(0, value) as rating (rating)}
      <span class="star lit readout"><Icon icon={IconStar} size="sm" /></span>
    {/each}
  </span>
{/if}

<style>
  .stars {
    display: flex;
    flex: none;
  }

  .star {
    display: grid;
    place-items: center;

    color: var(--ink-faint);
  }

  .star.lit {
    color: var(--star);
  }

  .star.lit :global(svg) {
    fill: currentcolor;
  }

  /* --- Control ------------------------------------------------------ */

  /* Stars touch, so the pointer is on one wherever it is on the row */
  button.star {
    width: calc(var(--icon-md) + var(--space-xs));
    height: var(--control-md);
    padding: 0;
    border: 0;
    border-radius: var(--radius-sm);

    background: transparent;
    cursor: pointer;
  }

  button.star[data-size="sm"] {
    width: calc(var(--icon-sm) + var(--space-xs));
    height: var(--control-sm);
  }

  button.star:not(.lit) {
    visibility: var(--stars-unlit, visible);
  }

  /*
   * Under the pointer, the outlines up to its star darken: what a
   * click would give. The fill stays with the rating that is set.
   */
  .stars:hover button.star:not(.lit) {
    color: var(--ink);
  }

  .stars:hover button.star:hover ~ button.star:not(.lit) {
    color: var(--ink-faint);
  }

  /* --- Readout ------------------------------------------------------ */

  .readout :global(svg) {
    width: 11px;
    height: 11px;
  }
</style>
