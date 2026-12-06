<!--
@component
The layers, on top of the panel of Font, Compare and Characters: one
row per font, top first. A row's badge says its letter and colour,
which follow its place; the letter is the key that selects the layer.
Its name opens the font picker for that layer, its eye shows or hides
it in Compare and Characters. A click selects a layer too: the
sections below show its values. Drag
a row to reorder. A row ends with its layer's weight and size, each
only while the layers differ in it.

The header adds a layer, by the font picker, a font file or a URL.
-->
<script lang="ts">
  import type { Fonts } from "../fonts/fonts.svelte";
  import { ANCHOR, shortcut } from "../keys/commands";
  import FontPicker from "../ui/FontPicker.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import {
    IconAdd,
    IconDelete,
    IconFile,
    IconHidden,
    IconShown,
    IconUrl,
  } from "../ui/icons";
  import Popover from "../ui/Popover.svelte";
  import SortableList from "../ui/SortableList.svelte";
  import TextField from "../ui/TextField.svelte";
  import {
    type InspectStore,
    LAYER_LIMIT,
    type Layer,
    type LayerId,
  } from "./inspect.svelte";
  import { written } from "./restyle";
  import LayerBadge from "./LayerBadge.svelte";

  interface Props {
    store: InspectStore;
    fonts: Fonts;
  }

  let { store, fonts }: Props = $props();

  const uid = $props.id();

  const FONT_FILE_TYPES = ".ttf,.otf,.woff,.woff2";

  const addHint = $derived(
    store.full
      ? `No room for another: ${LAYER_LIMIT} layers at most. Remove one first.`
      : "Add a layer",
  );

  // -------------------------------------------------------------------
  // Own fonts
  // -------------------------------------------------------------------

  let filePicker: HTMLInputElement | undefined = $state();

  let urlButton: HTMLElement | undefined = $state();
  let urlOpen = $state(false);

  function loadPicked(): void {
    for (const file of filePicker!.files ?? []) void store.addFontFile(file);

    filePicker!.value = "";
  }

  function addUrl(url: string): void {
    urlOpen = false;
    void store.addFontUrl(url);
  }

  // -------------------------------------------------------------------
  // Rows
  // -------------------------------------------------------------------

  /** A layer's weight; none for a font that has no weights to choose. */
  const weightOf = (id: LayerId): number | undefined =>
    store.axis(id, "wght") && store.axisValue(id, "wght");

  /** Whether the layers differ in what `read` gives of each. */
  const differ = (read: (id: LayerId) => unknown): boolean =>
    new Set(store.layers.map(({ id }) => read(id))).size > 1;

  const weightsDiffer = $derived(differ(weightOf));
  const sizesDiffer = $derived(differ((id) => store.size(id)));

  /**
   * What sets a layer apart from the others, as its row says it: its
   * weight, its size, both (`400 · 28px`), or nothing while the layers
   * agree.
   */
  function values(id: LayerId): string {
    if (!store.font(id) || store.loadingName(id)) return "";

    const weight = weightOf(id);

    return [
      weightsDiffer && weight !== undefined ? [weight] : [],
      sizesDiffer ? [`${store.size(id)}px`] : [],
    ]
      .flat()
      .join(" · ");
  }

  /** What a row's eye does now. */
  function eyeLabel({ id, visible }: Layer): string {
    const action = visible ? "Hide" : "Show";

    return `${action} ${store.letter(id)} in Compare and Characters`;
  }
</script>

<section class="layers" aria-labelledby="{uid}-title">
  <header class="head">
    <h2 class="title" id="{uid}-title">Layers</h2>
    <span class="count">{store.layers.length}</span>

    <IconButton
      icon={IconFile}
      label={store.full ? addHint : "Add a font file as a layer"}
      size="sm"
      disabled={store.full}
      onclick={() => filePicker!.click()}
    />

    <IconButton
      icon={IconUrl}
      label={store.full ? addHint : "Add a font from a URL as a layer"}
      size="sm"
      pressed={urlOpen}
      disabled={store.full}
      onclick={(event) => {
        urlButton = event.currentTarget as HTMLElement;
        urlOpen = !urlOpen;
      }}
    />

    <FontPicker
      {fonts}
      look="icon"
      icon={IconAdd}
      label="Add a layer"
      hint={addHint}
      disabled={store.full}
      anchor={ANCHOR.addLayer}
      keys={shortcut("inspect.add")}
      onpick={(family) => void store.addLayer(family.id)}
    />
  </header>

  {#if store.layers.length}
    <SortableList
      label="Layers, top first"
      items={store.layers}
      key={(layer) => String(layer.id)}
      onmove={(from, to) => store.move(store.layers[from].id, to)}
    >
      {#snippet row(layer)}
        {@const selected = store.selected === layer.id}
        {@const letter = store.letter(layer.id)}

        <!-- Its key selects from the keyboard; the controls take Tab -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <!-- svelte-ignore a11y_no_static_element_interactions -->
        <div
          class="row"
          class:selected
          class:hidden={!layer.visible}
          aria-current={selected}
          onclick={() => store.select(layer.id)}
        >
          <LayerBadge {store} layer={layer.id} />

          <FontPicker
            {fonts}
            look="plain"
            label="Font of layer {letter}"
            value={layer.fontId}
            name={store.fontName(layer.id)}
            loading={store.loadingName(layer.id)}
            anchor={ANCHOR.layerFont(layer.id)}
            keys={selected ? shortcut("inspect.font") : undefined}
            onpick={(family) => void store.pickFont(layer.id, family.id)}
          />

          <!-- Written with the frame: a knob drag changes it every step -->
          <span class="values" {@attach written(() => values(layer.id))}></span>

          <span class="tools">
            <IconButton
              icon={layer.visible ? IconShown : IconHidden}
              label={eyeLabel(layer)}
              size="sm"
              keys={selected ? shortcut("inspect.visible") : undefined}
              onclick={(event) => {
                event.stopPropagation();
                store.toggleVisible(layer.id);
              }}
            />

            <IconButton
              icon={IconDelete}
              label="Remove layer {letter}"
              size="sm"
              keys={selected ? shortcut("inspect.remove") : undefined}
              onclick={(event) => {
                event.stopPropagation();
                store.removeLayer(layer.id);
              }}
            />
          </span>
        </div>
      {/snippet}
    </SortableList>
  {:else}
    <p class="hint">
      No layers. Add a font with +, or put one on a slot in the Library.
    </p>
  {/if}

  {#if store.failure}
    <p class="hint failed" role="status">{store.failure}</p>
  {/if}

  <input
    bind:this={filePicker}
    type="file"
    accept={FONT_FILE_TYPES}
    multiple
    hidden
    onchange={loadPicked}
  />

  <Popover
    label="Font URL"
    anchor={urlButton}
    open={urlOpen}
    onclose={() => (urlOpen = false)}
    width={280}
  >
    <div class="url">
      <TextField
        label="Font URL"
        type="url"
        placeholder="Paste a font URL, Enter"
        autofocus
        onsubmit={addUrl}
      />
    </div>
  </Popover>
</section>

<style>
  /* Its full height, always: the sections below scroll */
  .layers {
    display: grid;
    flex: none;
    gap: var(--space-2xs);
    grid-template-columns: minmax(0, 1fr);
    padding: 0 var(--space-xs) var(--space-md);
    border-bottom: var(--hairline) solid var(--line);
  }

  /* --- Header: as a section's, never collapsed ----------------------- */

  .head {
    display: flex;
    align-items: center;
    gap: var(--space-2xs);
    height: var(--section-head);
    padding: 0 0 0 var(--space-md);
  }

  .title {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-bold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .count {
    flex: 1;
    margin-left: var(--space-xs);

    color: var(--ink-faint);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
  }

  /* --- Rows --------------------------------------------------------- */

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    min-width: 0;
    height: var(--control-md);
    padding: 0 var(--space-2xs) 0 var(--space-md);
    border-radius: var(--radius-md);

    cursor: default;
  }

  .row:hover {
    background: var(--hover);
  }

  .row.selected {
    background: var(--accent-wash);
  }

  /* Hidden in Compare and Characters: faded, still selectable */
  .row.hidden > :global(:not(.tools)) {
    opacity: 0.45;
  }

  .values {
    flex: none;

    color: var(--ink-muted);
    font-family: var(--font-mono);
    font-size: var(--text-sm);
    white-space: nowrap;
  }

  .tools {
    display: flex;
    flex: none;
  }

  /* The tools of a row come forward on hover, or on the selected one */
  .row:not(:hover, .selected, .hidden) .tools {
    opacity: 0;
  }

  .row:focus-within .tools {
    opacity: 1;
  }

  .hint {
    margin: 0;
    padding: 0 var(--space-md);

    color: var(--ink-muted);
    font-size: var(--text-sm);
    overflow-wrap: anywhere;
  }

  .hint.failed {
    color: var(--danger);
  }

  .url {
    display: flex;
    padding: var(--space-md);
  }
</style>
