<!--
@component
The cheat sheet: every shortcut of the keymap, grouped by where it
works. The groups that work in the open mode are marked.
-->
<script lang="ts">
  import type { App } from "../shell/app";
  import Dialog from "../ui/Dialog.svelte";
  import IconButton from "../ui/IconButton.svelte";
  import { IconClear } from "../ui/icons";
  import Kbd from "../ui/Kbd.svelte";
  import { KEYMAP } from "./commands";
  import { inScope } from "./keymap";
  import { SCOPE_GROUPS, scopeKey } from "./scopes";

  interface Props {
    app: App;
  }

  let { app }: Props = $props();

  const WIDTH = 760;

  // Commands without a key are for the palette alone
  const groups = SCOPE_GROUPS.map(({ key, scope, title }) => ({
    key,
    scope,
    title,
    commands: KEYMAP.commands.filter(
      (command) => scopeKey(command.scope) === key && command.keys.length > 0,
    ),
  }));

  const close = (): void => app.shell.closeDialog();
</script>

<Dialog label="Keyboard shortcuts" width={WIDTH} onclose={close}>
  <header class="head">
    <h2 class="title">Keyboard shortcuts</h2>

    <p class="rule">
      Single keys wait while you type. <Kbd key="Esc" /> leaves a field.
    </p>

    <IconButton icon={IconClear} label="Close" keys="Esc" onclick={close} />
  </header>

  <div class="groups">
    {#each groups as { key, scope, title, commands } (key)}
      <section
        class="group"
        class:current={scope !== "app" && inScope(scope, app.shell.state.mode)}
      >
        <h3 class="name">{title}</h3>

        <dl class="rows">
          {#each commands as command (command.id)}
            <div class="row">
              <dt>{command.title}</dt>

              <dd class="keys">
                {#each KEYMAP.caps(command.id) as caps, i (i)}
                  {#if i > 0}<span class="or">or</span>{/if}

                  <span class="combo">
                    {#each caps as cap, j (j)}<Kbd key={cap} />{/each}
                  </span>
                {/each}
              </dd>
            </div>
          {/each}
        </dl>
      </section>
    {/each}
  </div>
</Dialog>

<style>
  .head {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-lg);
    padding: var(--space-md) var(--space-md) var(--space-md) var(--space-xl);
    border-bottom: var(--hairline) solid var(--line);
  }

  .title {
    margin: 0;

    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
  }

  .rule {
    flex: 1;
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  /* Two columns the browser balances; a group stays in one piece */
  .groups {
    padding: var(--space-xl);
    overflow-y: auto;

    column-count: 2;
    column-gap: var(--space-2xl);
  }

  .group {
    break-inside: avoid;
  }

  .group + .group {
    margin-top: var(--space-xl);
  }

  .name {
    margin: 0 0 var(--space-xs);

    color: var(--ink-faint);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    letter-spacing: 0.06em;
    text-transform: uppercase;
  }

  .group.current .name {
    color: var(--accent);
  }

  .rows {
    margin: 0;
  }

  .row {
    display: flex;
    align-items: center;
    gap: var(--space-lg);
    min-height: var(--control-sm);
    border-bottom: var(--hairline) solid var(--line);
  }

  .row:last-child {
    border-bottom: 0;
  }

  dt {
    flex: 1;
    min-width: 0;
  }

  .keys {
    display: flex;
    flex: none;
    align-items: center;
    gap: var(--space-sm);
    margin: 0;
  }

  .combo {
    display: flex;
    gap: var(--space-2xs);
  }

  .or {
    color: var(--ink-faint);
    font-size: var(--text-sm);
  }
</style>
