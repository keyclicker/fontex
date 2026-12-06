<!--
@component
A progress bar for work that takes seconds. Without `value` it only
says that something is happening.
-->
<script lang="ts">
  interface Props {
    /** Names the work for screen readers. */
    label: string;
    /** 0 to 1; leave out while the amount of work is unknown. */
    value?: number;
  }

  let { label, value }: Props = $props();
</script>

<div
  class="progress"
  role="progressbar"
  aria-label={label}
  aria-valuemin={0}
  aria-valuemax={1}
  aria-valuenow={value}
>
  <div
    class="fill"
    class:unknown={value === undefined}
    style:width={value === undefined ? undefined : `${value * 100}%`}
  ></div>
</div>

<style>
  .progress {
    width: 100%;
    min-width: 120px;
    height: 4px;
    overflow: hidden;
    border-radius: 2px;

    background: var(--well);
  }

  .fill {
    height: 100%;
    border-radius: inherit;

    background: var(--accent);
  }

  .fill.unknown {
    width: 30%;
    animation: sweep 1.2s ease-in-out infinite alternate;
  }

  @keyframes sweep {
    from {
      margin-left: 0;
    }

    to {
      margin-left: 70%;
    }
  }
</style>
