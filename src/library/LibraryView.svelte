<!--
@component
Library mode: the sidebar narrows the catalog, the list shows what is
left in each family's own font, under the pinned strip, and the detail
pane is the inspector of the selected family. The list button of a
row opens that font's lists here.
-->
<script lang="ts">
  import { type Family, HIGH_RATING } from "../catalog";
  import type { Fonts } from "../fonts/fonts.svelte";
  import type { VariantId } from "../inspect/inspect.svelte";
  import type { Shell } from "../shell/shell.svelte";
  import Button from "../ui/Button.svelte";
  import Empty from "../ui/Empty.svelte";
  import {
    IconAllFonts,
    IconLibrary,
    IconList,
    IconSearch,
    IconStar,
    IconSystem,
    IconUnrated,
    IconUserFonts,
  } from "../ui/icons";
  import PanelLayout from "../ui/PanelLayout.svelte";
  import Popover from "../ui/Popover.svelte";
  import SystemAccess from "../ui/SystemAccess.svelte";
  import Detail from "./Detail.svelte";
  import FontList from "./FontList.svelte";
  import {
    DETAIL_LIMITS,
    type LibraryStore,
    SIDEBAR_LIMITS,
  } from "./library.svelte";
  import ListChecks from "./ListChecks.svelte";
  import Pinned from "./Pinned.svelte";
  import Sidebar from "./Sidebar.svelte";
  import Toolbar from "./Toolbar.svelte";

  interface Props {
    shell: Shell;
    store: LibraryStore;
    fonts: Fonts;
    /** Show a family on its own, in Specimen. */
    onopen: (familyId: string) => void;
    /** Hold a family against the other variant, in Versus. */
    oncompare: (familyId: string, variant: VariantId) => void;
  }

  let { shell, store, fonts, onopen, oncompare }: Props = $props();

  const SYSTEM = "system";
  const USER = "user";

  /**
   * What an empty list says. One source, rating or list alone has
   * words of its own; anything more is a search that found nothing.
   */
  const nothing = $derived.by(() => {
    const { sources, rating, list, ...rest } = store.state.filters;
    const alone =
      !store.text.trim() &&
      Object.keys(rest).length === 0 &&
      [sources, rating, list].filter(Boolean).length === 1;

    if (alone && sources?.length === 1 && sources[0] === SYSTEM) {
      return { icon: IconSystem, title: "System fonts" };
    }

    if (alone && sources?.length === 1 && sources[0] === USER) {
      return {
        icon: IconUserFonts,
        title: "No fonts of your own yet",
        text:
          "Drop a font file on the window, or load a file or a URL in " +
          "Specimen. Files last for the session; URLs come back.",
      };
    }

    if (alone && rating?.max === 0) {
      return { icon: IconUnrated, title: "Every font here is rated" };
    }

    if (alone && rating) {
      return {
        icon: IconStar,
        title: "No fonts with this rating yet",
        text:
          "Rate a font with the stars on its row, or with the keys 1 " +
          `to 5. ${HIGH_RATING} stars or more put it on top of the font ` +
          "picker; fewer let it sink.",
      };
    }

    if (alone && list) {
      return {
        icon: IconList,
        title: "This list is empty",
        text:
          "Add fonts with the list button on a row, or in the detail " +
          "pane.",
      };
    }

    if (store.filtered) {
      return {
        icon: IconSearch,
        title: "No fonts match",
        text: "Nothing fits the search and the filters together.",
        clears: true,
      };
    }

    return { icon: IconAllFonts, title: "No fonts yet" };
  });

  // -------------------------------------------------------------------
  // Rows
  // -------------------------------------------------------------------

  /** The open lists menu: whose it is, and the button it hangs on. */
  let menu: { family: Family; anchor: HTMLElement } | undefined =
    $state.raw();

  const rows = {
    onlists: (family: Family, anchor: HTMLElement) =>
      (menu = { family, anchor }),
    onopen: (family: Family) => onopen(family.id),
  };
</script>

<PanelLayout
  label="Library"
  side="left"
  width={store.state.sidebarWidth}
  limits={SIDEBAR_LIMITS}
  onresize={(width) => store.setSidebarWidth(width)}
>
  {#snippet panel()}
    <Sidebar {store} {fonts} />
  {/snippet}

  <PanelLayout
    label="Font details"
    side="right"
    width={store.state.detailWidth}
    limits={DETAIL_LIMITS}
    onresize={(width) => store.setDetailWidth(width)}
    open={shell.state.inspector}
    onopen={() => shell.setInspector(true)}
  >
    {#snippet panel()}
      {#if store.selected}
        <Detail
          {store}
          {fonts}
          family={store.selected}
          oncompare={(variant) => oncompare(store.selected!.id, variant)}
        />
      {:else}
        <Empty
          icon={IconLibrary}
          title="No font selected"
          text="Pick a font in the list to see what is known about it."
        />
      {/if}
    {/snippet}

    <main class="browser">
      <Toolbar {store} />

      {#if store.pinned.length > 0}
        <Pinned {store} {fonts} {...rows} />
      {/if}

      {#if store.results.length > 0}
        <FontList {store} {fonts} {...rows} />
      {:else}
        <div class="nothing">
          <Empty icon={nothing.icon} title={nothing.title} text={nothing.text}>
            {#if nothing.icon === IconSystem}
              <SystemAccess {fonts} />
            {:else if nothing.clears}
              <Button onclick={() => store.clearFilters()}>
                Clear the filters
              </Button>
            {/if}
          </Empty>
        </div>
      {/if}
    </main>
  </PanelLayout>
</PanelLayout>

<Popover
  label="Lists"
  anchor={menu?.anchor}
  open={!!menu}
  onclose={() => (menu = undefined)}
  width={220}
>
  {#if menu}
    <div class="menu">
      <ListChecks {fonts} family={menu.family} />
    </div>
  {/if}
</Popover>

<style>
  .browser {
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;

    background: var(--stage);
  }

  .nothing {
    flex: 1;
    min-height: 0;
  }

  .menu {
    padding: var(--space-sm);
    overflow-y: auto;
  }
</style>
