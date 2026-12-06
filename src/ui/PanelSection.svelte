<!--
@component
A titled block of a side panel. Its header collapses it; `actions`
sit at the header's right end. A collapsed section opens when a
control inside it is reached by its anchor.
-->
<script lang="ts">
  import type { Snippet } from "svelte";
  import { on } from "svelte/events";

  import { REVEAL } from "./anchors";
  import Icon from "./Icon.svelte";
  import { IconChevron } from "./icons";

  interface Props {
    title: string;
    open: boolean;
    ontoggle: (open: boolean) => void;
    /** Buttons of the section, e.g. `Add`. */
    actions?: Snippet;
    children: Snippet;
  }

  let { title, open, ontoggle, actions, children }: Props = $props();

  /** Open up for an anchored control in the body. */
  function reveals(body: HTMLElement): () => void {
    return on(body, REVEAL, () => {
      if (!open) ontoggle(true);
    });
  }
</script>

<section class="section">
  <h2 class="head">
    <button
      type="button"
      class="toggle"
      aria-expanded={open}
      onclick={() => ontoggle(!open)}
    >
      <span class="chevron"><Icon icon={IconChevron} size="sm" /></span>
      {title}
    </button>

    {@render actions?.()}
  </h2>

  <!-- Hidden, not removed: the controls inside keep their state -->
  <div class="body" hidden={!open} {@attach reveals}>
    {@render children()}
  </div>
</section>

<style>
  .section {
    border-bottom: var(--hairline) solid var(--line);
  }

  .head {
    display: flex;
    align-items: center;
    margin: 0;
    padding-right: var(--space-xs);

    font: inherit;
  }

  .toggle {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-xs);
    min-width: 0;
    height: var(--section-head);
    padding: 0 var(--space-md);
    border: 0;

    background: transparent;
    color: var(--ink-muted);
    cursor: pointer;
    font-size: var(--text-sm);
    font-weight: var(--weight-bold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .toggle:hover {
    color: var(--ink);
  }

  .toggle:focus-visible {
    outline-offset: -2px;
  }

  .chevron {
    display: grid;
    transition: rotate var(--ease);
  }

  .toggle[aria-expanded="true"] .chevron {
    rotate: 90deg;
  }

  .body {
    display: grid;
    gap: var(--space-md);
    padding: var(--space-2xs) var(--space-lg) var(--space-lg);

    /* Let the content shrink with a narrow panel */
    grid-template-columns: minmax(0, 1fr);
  }
</style>
