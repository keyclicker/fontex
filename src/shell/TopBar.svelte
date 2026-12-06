<!--
@component
The bar across the top: the logo and mode tabs on the left; the
inspector toggle, the shortcuts and the theme switch on the right.
-->
<script lang="ts">
  import { shortcut } from "../keys/commands";
  import IconButton from "../ui/IconButton.svelte";
  import {
    IconDark,
    IconInspector,
    IconKeyboard,
    IconLight,
  } from "../ui/icons";
  import Tabs from "../ui/Tabs.svelte";
  import { MODES, type Shell } from "./shell.svelte";
  import Wordmark from "./Wordmark.svelte";

  interface Props {
    shell: Shell;
  }

  let { shell }: Props = $props();

  const tabs = MODES.map(({ id, label, icon }) => ({
    id,
    label,
    icon,
    keys: shortcut(`app.${id}`),
  }));

  const dark = $derived(shell.state.theme === "dark");
  const inspector = $derived(shell.state.inspector);
</script>

<header class="bar">
  <h1 class="logo"><Wordmark /></h1>

  <nav class="modes">
    <Tabs
      label="Mode"
      {tabs}
      value={shell.state.mode}
      onchange={(mode) => shell.setMode(mode)}
    />
  </nav>

  <div class="actions">
    <IconButton
      icon={IconInspector}
      label={inspector ? "Hide the inspector" : "Show the inspector"}
      pressed={inspector}
      keys={shortcut("app.inspector")}
      onclick={() => shell.toggleInspector()}
    />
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

  /* The A/B mark and the word, as tall as each other */
  .logo {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    height: 14px;
    margin: 0;

    color: var(--ink);

    /* Optical: the word's baseline on the tab labels' baseline */
    translate: 0 -3px;
  }

  /* The A/B mark, as in the favicon */
  .logo::before {
    width: 10px;
    height: 100%;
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
