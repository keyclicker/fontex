<!--
@component
The Library sidebar: where the list's fonts come from. Sources with
their state on top, then the user's own groupings: liked, disliked
and named lists, which can be made, renamed and deleted here. Last,
what the font cache holds.
-->
<script lang="ts">
  import type { Verdict } from "../catalog";
  import type { Fonts, SourceState } from "../fonts/fonts.svelte";
  import Button from "../ui/Button.svelte";
  import Icon from "../ui/Icon.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import {
    IconAdd,
    IconAllFonts,
    IconBundled,
    type IconComponent,
    IconCurated,
    IconDelete,
    IconDislike,
    IconGoogle,
    IconLike,
    IconList,
    IconLocked,
    IconRename,
    IconSystem,
    IconUnavailable,
    IconUserFonts,
  } from "../ui/icons";
  import NavItem from "../ui/NavItem.svelte";
  import PanelSection from "../ui/PanelSection.svelte";
  import Spinner from "../ui/Spinner.svelte";
  import TextField from "../ui/TextField.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import type { LibraryStore } from "./library.svelte";
  import Storage from "./Storage.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  /** Open state and toggle of the section saved under `id`. */
  const section = (id: string) => ({
    open: !store.state.collapsed[id],
    ontoggle: (open: boolean) => store.setCollapsed(id, !open),
  });

  // -------------------------------------------------------------------
  // Sources
  // -------------------------------------------------------------------

  // By source id; a source without one gets the catalog's own icon
  const SOURCE_ICONS: Record<string, IconComponent> = {
    registry: IconCurated,
    google: IconGoogle,
    system: IconSystem,
    user: IconUserFonts,
    bundled: IconBundled,
  };

  /** What stands in for the count of a source that can't list. */
  const BLOCKED: Record<
    Exclude<SourceState["status"], "ready">,
    { icon: IconComponent; hint: string }
  > = {
    "needs-permission": { icon: IconLocked, hint: "Needs your permission" },
    denied: { icon: IconUnavailable, hint: "Blocked in the browser" },
    unavailable: { icon: IconUnavailable, hint: "Not in this browser" },
  };

  // -------------------------------------------------------------------
  // Verdicts
  // -------------------------------------------------------------------

  const VERDICTS: readonly {
    verdict: Verdict;
    label: string;
    icon: IconComponent;
  }[] = [
    { verdict: "liked", label: "Liked", icon: IconLike },
    { verdict: "disliked", label: "Disliked", icon: IconDislike },
  ];

  // -------------------------------------------------------------------
  // Lists
  // -------------------------------------------------------------------

  // Stands for the list that doesn't exist yet
  const NEW = "";

  /** Id of the list being named; `NEW` while one is being made. */
  let naming: string | undefined = $state();

  /** Id of the list about to be deleted, awaiting a yes. */
  let deleting: string | undefined = $state();

  function name(listId: string, text: string): void {
    const { userData } = fonts;

    if (listId === NEW) {
      store.setScope({ kind: "list", id: userData.createList(text).id });
    } else {
      userData.renameList(listId, text);
    }

    naming = undefined;
  }

  function remove(listId: string): void {
    store.deleteList(listId);
    deleting = undefined;
  }
</script>

{#snippet nameField(listId: string, current: string)}
  <div class="naming">
    <TextField
      label="List name"
      placeholder="List name, Enter"
      value={current}
      autofocus
      onsubmit={(text) => name(listId, text)}
      oncancel={() => (naming = undefined)}
      attributes={{ onblur: () => (naming = undefined) }}
    />
  </div>
{/snippet}

<PanelSection title="Sources" {...section("sources")}>
  <div class="nav">
    <NavItem
      icon={IconAllFonts}
      label="All fonts"
      count={fonts.search().length}
      current={store.inScope({ kind: "all" })}
      onclick={() => store.setScope({ kind: "all" })}
    />

    {#each fonts.sources as source (source.id)}
      {@const scope = { kind: "source", id: source.id } as const}

      <NavItem
        icon={SOURCE_ICONS[source.id] ?? IconAllFonts}
        label={source.label}
        count={source.count}
        current={store.inScope(scope)}
        onclick={() => store.setScope(scope)}
      >
        {#snippet trailing()}
          {#if source.listing}
            <Spinner />
          {:else if source.status !== "ready"}
            {@const blocked = BLOCKED[source.status]}

            <span class="blocked" {@attach tooltip(blocked.hint)}>
              <Icon icon={blocked.icon} size="sm" />
            </span>
          {:else}
            {source.count.toLocaleString()}
          {/if}
        {/snippet}
      </NavItem>
    {/each}
  </div>
</PanelSection>

<PanelSection title="Lists" {...section("lists")}>
  {#snippet actions()}
    <IconButton
      icon={IconAdd}
      label="New list"
      size="sm"
      onclick={() => (naming = NEW)}
    />
  {/snippet}

  <div class="nav">
    {#each VERDICTS as { verdict, label, icon } (verdict)}
      {@const scope = { kind: "verdict", verdict } as const}

      <NavItem
        {icon}
        {label}
        count={fonts.search({ verdict }).length}
        current={store.inScope(scope)}
        onclick={() => store.setScope(scope)}
      />
    {/each}

    {#each fonts.lists as list (list.id)}
      {@const scope = { kind: "list", id: list.id } as const}

      {#if naming === list.id}
        {@render nameField(list.id, list.name)}
      {:else if deleting === list.id}
        <div class="confirm">
          <span class="question">Delete “{list.name}”?</span>
          <Button size="sm" onclick={() => remove(list.id)}>Delete</Button>
          <Button size="sm" onclick={() => (deleting = undefined)}>Keep</Button>
        </div>
      {:else}
        <NavItem
          icon={IconList}
          label={list.name}
          count={fonts.search({ list: list.id }).length}
          current={store.inScope(scope)}
          onclick={() => store.setScope(scope)}
        >
          {#snippet actions()}
            <IconButton
              icon={IconRename}
              label="Rename"
              size="sm"
              onclick={() => (naming = list.id)}
            />
            <IconButton
              icon={IconDelete}
              label="Delete"
              size="sm"
              onclick={() => (deleting = list.id)}
            />
          {/snippet}
        </NavItem>
      {/if}
    {/each}

    {#if naming === NEW}
      {@render nameField(NEW, "")}
    {/if}
  </div>
</PanelSection>

<PanelSection title="Storage" {...section("storage")}>
  <Storage {fonts} />
</PanelSection>

<style>
  .nav {
    display: grid;
    gap: var(--space-2xs);
    grid-template-columns: minmax(0, 1fr);

    /* Items reach closer to the panel's edges than its controls do */
    margin: 0 calc(-1 * var(--space-xs));
  }

  .blocked {
    display: grid;
  }

  .naming {
    display: flex;
  }

  .confirm {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    min-height: var(--control-md);
    padding-left: var(--space-md);
  }

  .question {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
</style>
