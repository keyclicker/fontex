<!--
@component
Library mode. A placeholder: the catalog view replaces this body.
-->
<script lang="ts">
  import Icon from "../ui/Icon.svelte";
  import { IconLibrary } from "../ui/icons";
</script>

<main class="library">
  <div class="empty">
    <Icon icon={IconLibrary} />
    <h2 class="title">Library</h2>
    <p class="text">
      The font catalog will live here: Google Fonts, a curated registry,
      system fonts and your own files, with likes, lists and notes.
    </p>
  </div>
</main>

<style>
  .library {
    display: grid;
    place-items: center;
    min-height: 0;
    padding: var(--space-2xl);

    background: var(--panel);
  }

  .empty {
    display: grid;
    gap: var(--space-md);
    justify-items: center;
    max-width: 320px;

    color: var(--ink-muted);
    text-align: center;
  }

  .title {
    margin: 0;

    color: var(--ink);
    font-size: var(--text-lg);
    font-weight: var(--weight-bold);
  }

  .text {
    margin: 0;
  }
</style>
