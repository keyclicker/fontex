<!--
@component
One icon from `icons.ts`, at the app's size and stroke. Decorative:
the control around it carries the name.
-->
<script lang="ts">
  import type { IconComponent } from "./icons";

  interface Props {
    icon: IconComponent;
    size?: "sm" | "md";
  }

  let { icon: Glyph, size = "md" }: Props = $props();
</script>

<Glyph class="icon" data-size={size} aria-hidden="true" />

<style>
  /* The SVG belongs to the icon set's component, out of scope here */
  :global(svg.icon) {
    flex: none;
    width: var(--icon-md);
    height: var(--icon-md);
    stroke-width: var(--icon-stroke);
  }

  :global(svg.icon[data-size="sm"]) {
    width: var(--icon-sm);
    height: var(--icon-sm);
  }
</style>
