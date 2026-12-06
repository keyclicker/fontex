<!--
@component
A keyboard key, as shortcut hints show it.
-->
<script lang="ts">
  interface Props {
    /** The key's name, e.g. `X`. */
    key: string;
  }

  let { key }: Props = $props();
</script>

<kbd class="kbd">{key}</kbd>

<style>
  .kbd {
    flex: none;
    min-width: var(--icon-md);
    padding: 0 var(--space-xs);
    border: var(--hairline) solid currentcolor;
    border-radius: var(--radius-sm);

    font: inherit;
    font-size: var(--text-xs);
    opacity: 0.7;
    text-align: center;
  }
</style>
