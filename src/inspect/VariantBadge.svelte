<!--
@component
The coloured marker of variant A, B, or of both when they share a
value.
-->
<script lang="ts">
  import type { VariantId } from "./inspect.svelte";

  interface Props {
    variant: VariantId | "ab";
  }

  let { variant }: Props = $props();
</script>

{#if variant === "ab"}
  <span class="badge" data-variant="ab" role="img" aria-label="A and B"></span>
{:else}
  <span class="badge" data-variant={variant}>{variant.toUpperCase()}</span>
{/if}

<style>
  .badge {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 16px;
    height: 16px;
    border-radius: var(--radius-sm);

    color: var(--on-variant);
    font-size: var(--text-xs);
    font-weight: var(--weight-bold);
    line-height: 1;
  }

  .badge[data-variant="a"] {
    background: var(--variant-a);
  }

  .badge[data-variant="b"] {
    background: var(--variant-b);
  }

  .badge[data-variant="ab"] {
    background: linear-gradient(
      100deg,
      var(--variant-a) 50%,
      var(--variant-b) 50%
    );
  }
</style>
