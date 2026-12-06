<!--
@component
A multi-line text field that reports every edit.
-->
<script lang="ts">
  interface Props {
    /** Names the field for screen readers. */
    label: string;
    value: string;
    rows?: number;
    placeholder?: string;
    onchange: (text: string) => void;
    /** Its name for `focusAnchor`. */
    anchor?: string;
  }

  let {
    label,
    value,
    rows = 4,
    placeholder,
    onchange,
    anchor,
  }: Props = $props();
</script>

<textarea
  class="area"
  aria-label={label}
  data-anchor={anchor}
  {rows}
  {placeholder}
  {value}
  spellcheck="false"
  oninput={(event) => onchange(event.currentTarget.value)}
></textarea>

<style>
  .area {
    display: block;
    width: 100%;
    min-height: calc(var(--control-md) * 2);
    padding: var(--space-sm) var(--space-md);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    background: var(--field);
    resize: vertical;
  }

  .area::placeholder {
    color: var(--ink-faint);
  }

  .area:hover {
    border-color: var(--line-strong);
  }

  .area:focus-visible {
    border-color: var(--accent);
    outline-offset: -1px;
  }
</style>
