<!--
@component
The lists one font is on, as a checklist: tick to add, untick to
remove. The field at the end makes a new list with the font on it.
-->
<script lang="ts">
  import type { Family } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import Icon from "../ui/Icon.svelte";
  import { IconAdd, IconCheck } from "../ui/icons";
  import TextField from "../ui/TextField.svelte";

  interface Props {
    fonts: Fonts;
    family: Family;
    /** Its name for `focusAnchor`, which lands on its first control. */
    anchor?: string;
  }

  let { fonts, family, anchor }: Props = $props();

  function toggle(listId: string, listed: boolean): void {
    const { userData } = fonts;

    if (listed) userData.removeFromList(listId, family.id);
    else userData.addToList(listId, family.id);
  }

  function create(name: string): void {
    const { userData } = fonts;

    userData.addToList(userData.createList(name).id, family.id);
  }
</script>

<div class="checks" data-anchor={anchor}>
  {#each fonts.lists as list (list.id)}
    {@const listed = list.fonts.includes(family.id)}

    <button
      type="button"
      class="check"
      role="checkbox"
      aria-checked={listed}
      onclick={() => toggle(list.id, listed)}
    >
      <span class="box">
        {#if listed}<Icon icon={IconCheck} size="sm" />{/if}
      </span>
      <span class="name">{list.name}</span>
    </button>
  {/each}

  <div class="new">
    <TextField
      label="New list"
      icon={IconAdd}
      placeholder="New list, Enter"
      onsubmit={create}
    />
  </div>
</div>

<style>
  .checks {
    display: grid;
    gap: var(--space-2xs);
    grid-template-columns: minmax(0, 1fr);
  }

  .check {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    height: var(--control-md);
    padding: 0 var(--space-sm);
    border: 0;
    border-radius: var(--radius-md);

    background: transparent;
    cursor: pointer;
    text-align: left;
  }

  .check:hover {
    background: var(--hover);
  }

  .box {
    display: grid;
    flex: none;
    place-items: center;
    width: var(--icon-md);
    height: var(--icon-md);
    border: var(--hairline) solid var(--line-strong);
    border-radius: var(--radius-sm);

    background: var(--field);
  }

  .check[aria-checked="true"] .box {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }

  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .new {
    display: flex;
  }

  /* Set apart from the lists above it, when there are any */
  .check + .new {
    margin-top: var(--space-xs);
  }
</style>
