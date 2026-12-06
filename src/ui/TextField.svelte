<!--
@component
A one-line text field, in two flavours.

- Live, with `value`: every edit goes to `onchange`.
- Submit-only, without: Enter hands what was typed to `onsubmit`,
  trimmed, and the field clears.
-->
<script lang="ts">
  import type { HTMLInputAttributes } from "svelte/elements";

  import Icon from "./Icon.svelte";
  import IconButton from "./IconButton.svelte";
  import { IconClear, type IconComponent } from "./icons";
  import Kbd from "./Kbd.svelte";

  interface Props {
    /** Names the field for screen readers. */
    label: string;
    type?: "text" | "url" | "search";
    placeholder?: string;
    /** Shown in front of the text. */
    icon?: IconComponent;
    /** The text of a live field. */
    value?: string;
    /** Every edit of a live field. */
    onchange?: (text: string) => void;
    /** Enter, with the trimmed text; never called with none. */
    onsubmit?: (text: string) => void;
    /** Escape. */
    oncancel?: () => void;
    /**
     * Sees every key before the field does. `preventDefault()` keeps
     * the key from the field, Enter and Escape included.
     */
    onkey?: (event: KeyboardEvent) => void;
    /**
     * Take the focus when the field appears, text selected. Inside a
     * `Popover` that is when the popover opens.
     */
    autofocus?: boolean;
    /** More attributes for the input, e.g. ARIA of a combobox. */
    attributes?: HTMLInputAttributes;
    /** Its name for `focusAnchor`. */
    anchor?: string;
    /** The shortcut that focuses it, shown while it is empty. */
    keys?: string;
  }

  let {
    label,
    type = "text",
    placeholder,
    icon,
    value,
    onchange,
    onsubmit,
    oncancel,
    onkey,
    autofocus = false,
    attributes,
    anchor,
    keys,
  }: Props = $props();

  let input: HTMLInputElement | undefined = $state();

  const live = $derived(value !== undefined);

  /** Put the caret in the field. */
  export function focus(): void {
    input?.focus();
  }

  function keydown(event: KeyboardEvent): void {
    onkey?.(event);
    if (event.defaultPrevented) return;

    if (event.key === "Escape" && oncancel) {
      event.preventDefault();
      oncancel();
    }

    if (event.key === "Enter") submit();
  }

  function submit(): void {
    const text = input!.value.trim();
    if (!text) return;

    onsubmit?.(text);
    if (!live) input!.value = "";
  }

  function clear(): void {
    onchange?.("");
    focus();
  }

  /**
   * Focus a field that asked for it. The attribute alone won't do: it
   * loses to whatever holds the focus, such as the button that made
   * the field appear. A closed `Popover` can't be focused yet; there
   * the attribute works, when the popover opens.
   */
  function grab(el: HTMLInputElement): void {
    if (autofocus) el.focus();
  }
</script>

<div class="field">
  {#if icon}<span class="icon"><Icon {icon} size="sm" /></span>{/if}

  <!-- Asked for by the owner, for a field the user just summoned -->
  <!-- svelte-ignore a11y_autofocus -->
  <input
    bind:this={input}
    class="input"
    aria-label={label}
    data-anchor={anchor}
    {type}
    {placeholder}
    {value}
    spellcheck="false"
    autocomplete="off"
    oninput={(event) => onchange?.(event.currentTarget.value)}
    onkeydown={keydown}
    onfocus={(event) => autofocus && event.currentTarget.select()}
    {autofocus}
    {@attach grab}
    {...attributes}
  />

  {#if live && value}
    <IconButton icon={IconClear} label="Clear" size="sm" onclick={clear} />
  {:else if keys}
    <span class="keys"><Kbd key={keys} /></span>
  {/if}
</div>

<style>
  .field {
    display: flex;
    flex: 1;
    align-items: center;
    gap: var(--space-sm);
    min-width: 0;
    height: var(--control-md);
    padding: 0 var(--space-2xs) 0 var(--space-md);
    border: var(--hairline) solid var(--line);
    border-radius: var(--radius-md);

    background: var(--field);
  }

  .field:hover {
    border-color: var(--line-strong);
  }

  /* The ring goes around the whole field, icon included */
  .field:has(.input:focus-visible) {
    border-color: var(--accent);
    outline: 2px solid var(--accent);
    outline-offset: -1px;
  }

  .icon {
    display: grid;
    color: var(--ink-faint);
  }

  .input {
    flex: 1;
    min-width: 0;
    height: 100%;
    padding: 0;
    border: 0;

    background: transparent;
    outline: none;
  }

  .input::placeholder {
    color: var(--ink-faint);
  }

  .keys {
    display: grid;
    padding-right: var(--space-xs);
  }

  /* The key has done its job */
  .field:focus-within .keys {
    display: none;
  }

  /* The field has its own clear button */
  .input::-webkit-search-cancel-button {
    display: none;
  }
</style>
