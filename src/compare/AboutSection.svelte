<!--
@component
The About section of the panel: what the font files of the variants on
screen say. Names, metrics, widths, contents and axes, read-only; two
different fonts stand side by side, so their numbers can be compared.
Its named instances are actions: picking one moves the axis knobs.
-->
<script lang="ts">
  import PanelSection from "../ui/PanelSection.svelte";
  import Select from "../ui/Select.svelte";
  import { tooltip } from "../ui/tooltip.svelte";
  import {
    alignFacts,
    describeFace,
    instanceAt,
    instancesOf,
    summarize,
  } from "./about";
  import type { CompareStore, VariantId } from "./compare.svelte";
  import VariantBadge from "./VariantBadge.svelte";

  interface Props {
    store: CompareStore;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, open, ontoggle }: Props = $props();

  // -------------------------------------------------------------------
  // Facts
  // -------------------------------------------------------------------

  /** One variant per face on screen: A alone when B draws with it too. */
  const columns = $derived(store.faces);

  const infos = $derived(columns.map((id) => store.info(id)));

  /** The faces that are read. */
  const read = $derived(infos.flatMap((info) => (info ? [info] : [])));

  const ready = $derived(read.length === columns.length);
  const failed = $derived(infos.includes(null));

  const tables = $derived(ready ? alignFacts(read.map(describeFace)) : []);

  const summary = $derived(
    ready ? [...new Set(read.map(summarize))].join(" / ") : undefined,
  );

  /** Files of the faces on screen that no text has needed yet. */
  const unread = $derived(read.reduce((sum, info) => sum + info.unread, 0));

  // -------------------------------------------------------------------
  // Instances
  // -------------------------------------------------------------------

  // The choice that stands for values no instance is at
  const CUSTOM = "";

  /** The named instances of each variant on screen that has some. */
  const lanes = $derived(
    store.visible.flatMap((id) => {
      const info = store.info(id);
      const instances = info ? instancesOf(info) : [];

      return instances.length ? [{ id, instances }] : [];
    }),
  );

  /** A variant's axis values as its text is drawn, auto `opsz` included. */
  function valuesOf(id: VariantId): Record<string, number> {
    return Object.fromEntries(
      (store.font(id)?.axes ?? []).map(({ tag }) => [
        tag,
        store.axisValue(id, tag),
      ]),
    );
  }
</script>

<PanelSection title="About" {open} {ontoggle} {summary}>
  {#if columns.length > 1 && ready}
    <div class="facts columns" aria-hidden="true">
      <span></span>
      {#each columns as id (id)}
        <span><VariantBadge variant={id} /></span>
      {/each}
    </div>
  {/if}

  {#each tables as table (table.title)}
    <div class="table">
      <h3 class="title">{table.title}</h3>

      <dl class="facts" data-columns={columns.length}>
        {#each table.rows as row (row.label)}
          <dt {@attach row.hint ? tooltip(row.hint) : undefined}>
            {row.label}
          </dt>

          {#each row.cells as cell, i (i)}
            <dd>
              {#if !cell}
                <span class="none">–</span>
              {:else if cell.href}
                <a href={cell.href} target="_blank" rel="noreferrer">
                  {cell.value}
                </a>
              {:else}
                {cell.value}
              {/if}
            </dd>
          {/each}
        {/each}
      </dl>
    </div>
  {/each}

  {#if lanes.length}
    <div class="table">
      <h3 class="title">Named instances</h3>

      {#each lanes as { id, instances } (id)}
        {@const current = instanceAt(instances, valuesOf(id))}

        <div class="lane">
          {#if store.comparing}<VariantBadge variant={id} />{/if}

          <Select
            label="Named instance{store.comparing
              ? `, ${id.toUpperCase()}`
              : ''}"
            choices={[
              { value: CUSTOM, label: "Custom" },
              ...instances.map(({ name }) => ({ value: name, label: name })),
            ]}
            value={current?.name ?? CUSTOM}
            onchange={(name) => {
              const instance = instances.find((one) => one.name === name);

              if (instance) store.applyInstance(id, instance.coordinates);
            }}
          />
        </div>
      {/each}
    </div>
  {/if}

  {#if failed}
    <p class="hint failed">The font's files couldn't be read.</p>
  {:else if !ready}
    <p class="hint">Reading the font…</p>
  {:else if unread}
    <p class="hint">
      Read from the files in use. {unread} more, for scripts no text has needed, are
      read when the stage shows the characters.
    </p>
  {/if}
</PanelSection>

<style>
  .table {
    display: grid;
    gap: var(--space-xs);
    grid-template-columns: minmax(0, 1fr);
  }

  .title {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
    font-weight: var(--weight-medium);
  }

  /* A label, then a value per font */
  .facts {
    display: grid;
    gap: var(--space-xs) var(--space-md);
    grid-template-columns: 92px minmax(0, 1fr);
    margin: 0;

    font-size: var(--text-sm);
  }

  .facts:is(.columns, [data-columns="2"]) {
    grid-template-columns: 92px repeat(2, minmax(0, 1fr));
  }

  dt {
    color: var(--ink-muted);
  }

  dd {
    display: -webkit-box;
    margin: 0;
    overflow: hidden;

    /* A licence can run to pages: three lines say which one it is */
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    overflow-wrap: anywhere;
  }

  a {
    color: inherit;
    text-decoration-color: var(--ink-faint);
    text-underline-offset: 2px;
  }

  a:hover {
    text-decoration-color: currentcolor;
  }

  .none {
    color: var(--ink-faint);
  }

  .lane {
    display: flex;
    align-items: center;
    gap: var(--space-md);
    min-height: var(--control-md);
  }

  .hint {
    margin: 0;

    color: var(--ink-muted);
    font-size: var(--text-sm);
  }

  .hint.failed {
    color: var(--danger);
  }
</style>
