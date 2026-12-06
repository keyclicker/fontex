<!--
@component
Library mode: the sidebar picks a part of the catalog, the list shows
its families in their own fonts, the detail pane holds the selected
one.
-->
<script lang="ts">
  import type { VariantId } from "../compare/compare.svelte";
  import type { Fonts } from "../fonts/fonts.svelte";
  import Button from "../ui/Button.svelte";
  import Empty from "../ui/Empty.svelte";
  import {
    IconAllFonts,
    IconDislike,
    IconLibrary,
    IconLike,
    IconList,
    IconSearch,
    IconSystem,
    IconUserFonts,
  } from "../ui/icons";
  import PanelLayout from "../ui/PanelLayout.svelte";
  import SystemAccess from "../ui/SystemAccess.svelte";
  import Detail from "./Detail.svelte";
  import FontList from "./FontList.svelte";
  import {
    DETAIL_LIMITS,
    type LibraryStore,
    SIDEBAR_LIMITS,
  } from "./library.svelte";
  import Sidebar from "./Sidebar.svelte";
  import Toolbar from "./Toolbar.svelte";

  interface Props {
    store: LibraryStore;
    fonts: Fonts;
    /** Show a family in Compare, as variant A or B. */
    oncompare: (familyId: string, variant: VariantId) => void;
  }

  let { store, fonts, oncompare }: Props = $props();

  const SYSTEM = "system";
  const USER = "user";

  /** What an empty list says, for the scope that is open. */
  const nothing = $derived.by(() => {
    const { scope } = store.state;

    if (store.filtered) {
      return {
        icon: IconSearch,
        title: "No fonts match",
        text: "Nothing here fits the search and the filters.",
      };
    }

    if (scope.kind === "source" && scope.id === SYSTEM) {
      return { icon: IconSystem, title: "System fonts" };
    }

    if (scope.kind === "source" && scope.id === USER) {
      return {
        icon: IconUserFonts,
        title: "No fonts of your own yet",
        text:
          "Drop a font file on the window, or load a file or a URL in " +
          "Compare. Files last for the session; URLs come back.",
      };
    }

    if (scope.kind === "verdict" && scope.verdict === "liked") {
      return {
        icon: IconLike,
        title: "Nothing liked yet",
        text:
          "Thumbs-up a font to find it again here, and on top of the " +
          "font picker.",
      };
    }

    if (scope.kind === "verdict") {
      return {
        icon: IconDislike,
        title: "Nothing disliked",
        text:
          "Thumbs-down a font to keep it out of the way in the font " +
          "picker.",
      };
    }

    if (scope.kind === "list") {
      return {
        icon: IconList,
        title: "This list is empty",
        text:
          "Add fonts with the list button on a row, or in the detail " +
          "pane.",
      };
    }

    return { icon: IconAllFonts, title: "No fonts yet" };
  });

  const showsSystem = $derived(
    !store.filtered && nothing.icon === IconSystem,
  );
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

      {#if store.results.length > 0}
        <FontList {store} {fonts} />
      {:else}
        <div class="nothing">
          <Empty icon={nothing.icon} title={nothing.title} text={nothing.text}>
            {#if showsSystem}
              <SystemAccess {fonts} />
            {:else if store.filtered}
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
</style>
