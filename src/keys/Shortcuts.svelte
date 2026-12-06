<!--
@component
The keyboard of the whole app: the one listener for keys, and the two
dialogs the keymap opens. Mount once, at the app root.

A key press runs the command the keymap finds for it. A widget that
used the key itself, and said so with `preventDefault()`, keeps it.
-->
<script lang="ts">
  import type { App } from "../shell/app";
  import { IS_MAC } from "./binding";
  import CheatSheet from "./CheatSheet.svelte";
  import { KEYMAP } from "./commands";
  import { leavesField } from "./keymap";
  import Palette from "./Palette.svelte";

  interface Props {
    app: App;
  }

  let { app }: Props = $props();

  const dialog = $derived(app.shell.dialog);

  function press(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) return;

    const target = event.target instanceof HTMLElement ? event.target : null;

    const modified =
      event.ctrlKey || event.metaKey || event.altKey || event.shiftKey;

    // Out of the field: the single keys work again
    if (target && !modified && leavesField(event.code, target)) {
      event.preventDefault();
      target.blur();

      return;
    }

    const command = KEYMAP.find(event, {
      app,
      mode: app.shell.state.mode,
      target,
      mac: IS_MAC,
    });
    if (!command) return;

    event.preventDefault();
    void command.run(app);
  }
</script>

<svelte:window onkeydown={press} />

<!-- Mounted while open: every opening starts fresh -->
{#if dialog === "shortcuts"}
  <CheatSheet {app} />
{:else if dialog === "palette"}
  <Palette {app} />
{/if}
