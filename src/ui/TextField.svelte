<!--
@component
A one-line text field. Enter submits what was typed, trimmed, and
clears the field.
-->
<script lang="ts">
  interface Props {
    /** Names the field for screen readers. */
    label: string;
    type?: "text" | "url" | "search";
    placeholder?: string;
    onsubmit: (text: string) => void;
  }

  let { label, type = "text", placeholder, onsubmit }: Props = $props();

  function submit(event: KeyboardEvent): void {
    const input = event.currentTarget as HTMLInputElement;
    const text = input.value.trim();

    if (event.key !== "Enter" || !text) return;

    onsubmit(text);
    input.value = "";
  }
</script>

<input
  class="field"
  aria-label={label}
  {type}
  {placeholder}
  spellcheck="false"
  onkeydown={submit}
/>

<style>
  .field {
    flex: 1;
    min-width: 0;
    height: var(--control-md);
    padding: 0 var(--space-md);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    background: var(--field);
  }

  .field::placeholder {
    color: var(--ink-faint);
  }

  .field:hover {
    border-color: var(--line-strong);
  }

  .field:focus-visible {
    border-color: var(--accent);
    outline-offset: -1px;
  }
</style>
