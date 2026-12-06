<!--
@component
The command palette: the commands of the app and of the open mode,
found by a few letters and run with Enter. A command that can't run
right now is listed dimmed.
-->
<script lang="ts">
  import { tick } from "svelte";

  import type { App } from "../shell/app";
  import Dialog from "../ui/Dialog.svelte";
  import { IconSearch } from "../ui/icons";
  import Kbd from "../ui/Kbd.svelte";
  import { keyTarget } from "../ui/list-keys";
  import TextField from "../ui/TextField.svelte";
  import { type CommandId, KEYMAP, shortcut } from "./commands";
  import { fuzzyScore } from "./fuzzy";
  import type { Identified } from "./keymap";
  import { SCOPE_GROUPS } from "./scopes";

  interface Props {
    app: App;
  }

  let { app }: Props = $props();

  type Entry = Identified<App, CommandId>;

  const WIDTH = 480;

  // Rows a Page Up or Page Down moves by
  const PAGE = 8;

  const uid = $props.id();
  const listId = `${uid}-list`;
  const rowId = (entry: Entry): string => `${uid}-${entry.id}`;

  let text = $state("");
  let active = $state(0);

  let list: HTMLElement | undefined = $state();

  // -------------------------------------------------------------------
  // Rows
  // -------------------------------------------------------------------

  // All but the palette's own command: it is open already
  const entries: Entry[] = $derived(
    KEYMAP.inMode(app.shell.state.mode).filter(
      (command) => command.id !== "app.palette",
    ),
  );

  const scopeTitle = (entry: Entry): string | undefined =>
    SCOPE_GROUPS.find(({ scope }) => scope === entry.scope)?.title;

  const runnable = (entry: Entry): boolean => entry.enabled?.(app) ?? true;

  // In keymap order, or with a query the best match first
  const found = $derived.by(() => {
    if (!text.trim()) return entries;

    return entries
      .flatMap((entry) => {
        const score = fuzzyScore(text, entry.title);

        return score === undefined ? [] : [{ entry, score }];
      })
      .sort((a, b) => b.score - a.score)
      .map(({ entry }) => entry);
  });

  // -------------------------------------------------------------------
  // Search, move, run
  // -------------------------------------------------------------------

  function search(typed: string): void {
    text = typed;
    highlight(0);
  }

  /** Move the highlight and keep it in view. */
  function highlight(index: number): void {
    active = index;

    void tick().then(() =>
      list
        ?.querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" }),
    );
  }

  /** Close first: a command may want the focus the dialog holds. */
  async function run(entry: Entry | undefined): Promise<void> {
    if (!entry || !runnable(entry)) return;

    app.shell.closeDialog();
    await tick();

    await entry.run(app);
  }

  function navigate(event: KeyboardEvent): void {
    const { key } = event;

    if (key === "Enter") {
      event.preventDefault();
      return void run(found[active]);
    }

    // Home and End belong to the text being typed
    if (key === "Home" || key === "End") return;

    const target = keyTarget(key, active, found.length, PAGE);
    if (target === undefined) return;

    event.preventDefault();
    highlight(target);
  }
</script>

<Dialog
  label="Commands"
  width={WIDTH}
  top
  onclose={() => app.shell.closeDialog()}
>
  <div class="search">
    <TextField
      label="Find a command"
      type="search"
      icon={IconSearch}
      placeholder="Find a command"
      value={text}
      onchange={search}
      onkey={navigate}
      autofocus
      attributes={{
        role: "combobox",
        "aria-expanded": true,
        "aria-controls": listId,
        "aria-activedescendant": found[active] && rowId(found[active]),
      }}
    />
  </div>

  {#if found.length === 0}
    <p class="none">No command matches “{text.trim()}”</p>
  {:else}
    <div class="list" role="listbox" id={listId} bind:this={list}>
      {#each found as entry, index (entry.id)}
        {@const keys = shortcut(entry.id)}

        <!-- The search field holds the focus and the keys -->
        <!-- svelte-ignore a11y_click_events_have_key_events -->
        <div
          class="option"
          role="option"
          tabindex="-1"
          id={rowId(entry)}
          aria-selected={index === active}
          aria-disabled={!runnable(entry)}
          onclick={() => run(entry)}
          onpointermove={() => (active = index)}
        >
          <span class="title">{entry.title}</span>
          <span class="scope">{scopeTitle(entry)}</span>

          <span class="keys">
            {#if keys}<Kbd key={keys} />{/if}
          </span>
        </div>
      {/each}
    </div>
  {/if}

  <footer class="foot">
    <Kbd key="↑↓" /> move
    <Kbd key="Enter" /> run
    <Kbd key="Esc" /> close
  </footer>
</Dialog>

<style>
  .search {
    display: flex;
    flex: none;
    padding: var(--space-md);
    border-bottom: var(--hairline) solid var(--line);
  }

  .list {
    min-height: 0;
    max-height: 50dvh;
    padding: var(--space-xs) 0;
    overflow-y: auto;
  }

  .option {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    height: var(--section-head);
    margin: 0 var(--space-xs);
    padding: 0 var(--space-md);
    border-radius: var(--radius-sm);

    cursor: pointer;
  }

  .option[aria-selected="true"] {
    background: var(--accent-wash);
  }

  .option[aria-disabled="true"] {
    color: var(--ink-faint);
    cursor: default;
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .scope {
    flex: none;

    color: var(--ink-faint);
    font-size: var(--text-sm);
  }

  /* One width for all, so the scopes line up */
  .keys {
    display: flex;
    flex: none;
    justify-content: end;
    min-width: 56px;
  }

  .none {
    margin: 0;
    padding: var(--space-2xl) var(--space-lg);

    color: var(--ink-muted);
    overflow-wrap: anywhere;
    text-align: center;
  }

  .foot {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-xs);
    padding: var(--space-sm) var(--space-md);
    border-top: var(--hairline) solid var(--line);

    color: var(--ink-faint);
    font-size: var(--text-sm);
  }
</style>
