<!--
@component
Where the system fonts stand, and the way forward: a button to grant
access, the progress of the first reading, or why they can't be had,
and another try. Shows nothing once they are listed.
-->
<script lang="ts">
  import { type Fonts, SYSTEM_STATUS_TEXT } from "../fonts/fonts.svelte";
  import Button from "./Button.svelte";
  import { IconSystem } from "./icons";
  import Progress from "./Progress.svelte";

  interface Props {
    fonts: Fonts;
    /** One line, for a footer: no explanations. */
    compact?: boolean;
  }

  let { fonts, compact = false }: Props = $props();

  const SYSTEM = "system";

  const system = $derived(fonts.source(SYSTEM));
  const progress = $derived(fonts.systemProgress);

  const reading = $derived(
    progress
      ? `Reading system fonts: ${progress.done} of ${progress.total}`
      : "Reading system fonts…",
  );

  /** What went wrong, where the fonts should be there but aren't. */
  const missing = $derived.by(() => {
    if (system?.status !== "ready" || system.count > 0) return undefined;

    return system.failure
      ? `Fontex couldn't list the installed fonts: ${system.failure}`
      : "The system named no installed fonts.";
  });
</script>

{#if system?.listing}
  <div class="access" class:compact role="status">
    <span class="text">{reading}</span>
    <Progress
      label="Reading system fonts"
      value={progress && progress.done / progress.total}
    />
  </div>
{:else if system && system.status === "needs-permission"}
  <div class="access" class:compact>
    {#if !compact}
      <span class="text">{SYSTEM_STATUS_TEXT[system.status]}</span>
    {/if}

    <Button
      icon={IconSystem}
      size={compact ? "sm" : "md"}
      onclick={() => void fonts.connectSystem()}
    >
      {compact ? "Add system fonts…" : "Grant access"}
    </Button>
  </div>
{:else if system && system.status !== "ready" && !compact}
  <div class="access">
    <span class="text">{SYSTEM_STATUS_TEXT[system.status]}</span>
  </div>
{:else if missing}
  <div class="access" class:compact>
    <span class="text">{compact ? "No system fonts" : missing}</span>

    <Button
      size={compact ? "sm" : "md"}
      onclick={() => void fonts.connectSystem()}
    >
      Try again
    </Button>
  </div>
{/if}

<style>
  .access {
    display: grid;
    gap: var(--space-lg);
    justify-items: center;

    color: var(--ink-muted);
  }

  .access.compact {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    font-size: var(--text-sm);
  }

  .compact .text {
    flex: none;
  }
</style>
