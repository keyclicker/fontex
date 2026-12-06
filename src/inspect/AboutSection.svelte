<!--
@component
The About section of the panel: what the font files of the selected
layer say. Names, metrics, widths, contents and axes, read-only. Its
named instances are actions: picking one moves the axis knobs.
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
  import type { InspectStore, LayerId } from "./inspect.svelte";

  interface Props {
    store: InspectStore;
    open: boolean;
    ontoggle: (open: boolean) => void;
  }

  let { store, open, ontoggle }: Props = $props();

  // -------------------------------------------------------------------
  // Facts
  // -------------------------------------------------------------------

  /** The selected layer, if there is one: the facts are its own. */
  const columns = $derived(store.selected === null ? [] : [store.selected]);

  const infos = $derived(columns.map((id) => store.info(id)));

  /** The faces that are read. */
  const read = $derived(infos.flatMap((info) => (info ? [info] : [])));

  const ready = $derived(read.length === columns.length);
  const failed = $derived(infos.includes(null));

  const tables = $derived(ready ? alignFacts(read.map(describeFace)) : []);

  const summary = $derived(
    ready ? [...new Set(read.map(summarize))].join(" / ") : undefined,
  );

  /** Files of the face that no text has needed yet. */
  const unread = $derived(read.reduce((sum, info) => sum + info.unread, 0));

  // -------------------------------------------------------------------
  // Instances
  // -------------------------------------------------------------------

  // The choice that stands for values no instance is at
  const CUSTOM = "";

  /** The named instances of the selected layer, if it has some. */
  const lanes = $derived(
    columns.flatMap((id) => {
      const info = store.info(id);
      const instances = info ? instancesOf(info) : [];

      return instances.length ? [{ id, instances }] : [];
    }),
  );

  /** A layer's axis values as its text is drawn, auto `opsz` included. */
  function valuesOf(id: LayerId): Record<string, number> {
    return Object.fromEntries(
      (store.font(id)?.axes ?? []).map(({ tag }) => [
        tag,
        store.axisValue(id, tag),
      ]),
    );
  }
</script>

<PanelSection title="About" {open} {ontoggle} {summary}>
  {#each tables as table (table.title)}
    <div class="table">
      <h3 class="title">{table.title}</h3>

      <dl class="facts">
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
          <Select
            label="Named instance"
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
