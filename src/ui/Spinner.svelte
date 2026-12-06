<!--
@component
A turning mark for "working on it". Decorative: say what is loading
in text beside it.
-->
<script lang="ts">
  import Icon from "./Icon.svelte";
  import { IconSpinner } from "./icons";

  interface Props {
    size?: "sm" | "md";
  }

  let { size = "sm" }: Props = $props();
</script>

<span class="spinner"><Icon icon={IconSpinner} {size} /></span>

<style>
  .spinner {
    display: inline-grid;
    flex: none;

    animation: turn 0.8s linear infinite;
    color: var(--ink-muted);
  }

  @keyframes turn {
    to {
      rotate: 360deg;
    }
  }
</style>
