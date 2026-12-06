<!--
@component
The bar across the top: the wordmark and mode tabs on the left, the
open mode's `actions` and the theme switch on the right.
-->
<script lang="ts">
  import type { Snippet } from "svelte";

  import { shortcut } from "../keys/commands";
  import IconButton from "../ui/IconButton.svelte";
  import { IconDark, IconKeyboard, IconLight } from "../ui/icons";
  import Tabs from "../ui/Tabs.svelte";
  import { type ModeId, MODES, type Shell } from "./shell.svelte";

  interface Props {
    shell: Shell;
    /** Buttons of the open mode, left of the app's own. */
    actions?: Snippet;
  }

  let { shell, actions }: Props = $props();

  // The key that opens each mode that has one
  const MODE_KEYS: Partial<Record<ModeId, string>> = {
    library: shortcut("app.library"),
    compare: shortcut("app.compare"),
  };

  const tabs = MODES.map(({ id, label, icon, ready }) => ({
    id,
    label,
    icon,
    disabled: !ready,
    note: ready ? undefined : "soon",
    keys: MODE_KEYS[id],
  }));

  const dark = $derived(shell.state.theme === "dark");
</script>

<header class="bar">
  <h1 class="wordmark">Fontex</h1>

  <nav class="modes">
    <Tabs
      label="Mode"
      {tabs}
      value={shell.state.mode}
      onchange={(mode) => shell.setMode(mode)}
    />
  </nav>

  <div class="actions">
    {@render actions?.()}

    <IconButton
      icon={IconKeyboard}
      label="Keyboard shortcuts"
      keys={shortcut("app.shortcuts")}
      onclick={() => shell.toggleDialog("shortcuts")}
    />
    <IconButton
      icon={dark ? IconLight : IconDark}
      label={dark ? "Switch to the light theme" : "Switch to the dark theme"}
      keys={shortcut("app.theme")}
      onclick={() => shell.toggleTheme()}
    />
  </div>
</header>

<style>
  .bar {
    display: flex;
    align-items: center;
    gap: var(--space-xl);
    height: var(--bar-height);
    padding: 0 var(--space-lg);
    border-bottom: var(--hairline) solid var(--line);

    background: var(--bar);
  }

  .wordmark {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    margin: 0;

    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
    letter-spacing: -0.01em;
  }

  /* The A/B mark, as in the favicon */
  .wordmark::before {
    width: 10px;
    height: 14px;
    border-radius: var(--radius-sm);

    background: linear-gradient(
      90deg,
      var(--variant-a) 50%,
      var(--variant-b) 50%
    );
    content: "";
  }

  .actions {
    display: flex;
    align-items: center;
    gap: var(--space-xs);
    margin-left: auto;
  }
</style>
