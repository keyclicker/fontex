/**
 * Lays the aligned sample out. The stage draws every distinct text of
 * the sample's units once per layer in a probe nobody sees. A unit
 * is shaped alone, so a probe says how wide each unit of its text is.
 *
 * A fit measures the probes, then writes where the shared lines end:
 * as line breaks into the one run of text a paragraph is in Lines, as
 * marks on the unit elements of Words and Letters, which also get the
 * room a text leaves for its wider twin. It runs before the frame's
 * styles are written: the browser lays the sample out once per frame,
 * and shapes and draws all of it itself.
 */

import type { Attachment } from "svelte/attachments";

import { breakLines, brokenText, type Cut } from "./align";
import type { LayerId } from "./inspect.svelte";
import { beforeStyles, restyle } from "./restyle";

/** What a fit lays out. */
export interface Layout {
  cut: Cut;
  /** The layers laid out together, in order: their probes and lines. */
  layers: readonly LayerId[];
  /** Each layer's font, as inline styles: its probe is set in it. */
  fonts: Partial<Record<LayerId, Record<string, string>>>;
}

// Marks for the stage's styles: a unit that ends a line, and a unit or
// a paragraph that holds text wider than one
const END = "end";
const LONG = "long";

/**
 * The custom property a unit's padding comes from: the room its text
 * leaves in a layer for the widest twin.
 */
export function slackOf(id: LayerId, text: number): string {
  return `--slack-${id}-${text}`;
}

/**
 * The padding that leaves `room` beside a text: after it, or half on
 * either side when `centred`.
 */
function padding(room: number, centred: boolean): string {
  if (!room) return "0";

  // Layout counts in 64ths of a pixel: the halves must add up there
  const before = centred ? Math.floor(room * 32) / 64 : 0;

  return `0 ${room - before}px 0 ${before}px`;
}

/**
 * Keeps the units of a sheet on shared lines and in shared slots.
 *
 * The sheet holds, per layer, a `.probe` with one child per text of the
 * cut, and a `.layer` of `.para` elements, each marked `data-layer`. A
 * paragraph holds one empty `.run` in Lines, else its `.unit` elements
 * in sample order, padded by {@link slackOf}.
 *
 * @example
 * const fit = new Fit();
 *
 * $effect(() => fit.request(layout));
 * <div {@attach fit.attach}>…layers and probes…</div>
 */
export class Fit {
  private sheet: HTMLElement | undefined;
  private layout: Layout | null = null;

  // Width of a line at the last fit, to tell a resize from a reflow
  private room = 0;

  /**
   * Fit in the next frame. Call it whenever something the widths
   * depend on has changed; `null` while the layers flow on their own.
   */
  readonly request = (layout = this.layout): void => {
    this.layout = layout;

    if (layout) beforeStyles(this.run);
  };

  /** Watch a sheet: a new width or a font that came in fits again. */
  readonly attach: Attachment<HTMLElement> = (sheet) => {
    this.sheet = sheet;

    const resized = new ResizeObserver(() => {
      if (this.measureRoom() !== this.room) this.request();
    });

    resized.observe(sheet);

    const loaded = (): void => this.request();
    document.fonts.addEventListener("loadingdone", loaded);

    return () => {
      resized.disconnect();
      document.fonts.removeEventListener("loadingdone", loaded);

      this.sheet = undefined;
    };
  };

  // --- Reading -------------------------------------------------------

  /** The elements of a kind, one per layer laid out, in order. */
  private all(selector: string): HTMLElement[] {
    return (this.layout?.layers ?? []).flatMap((id) => {
      const found = this.sheet?.querySelector<HTMLElement>(
        `${selector}[data-layer="${id}"]`,
      );

      return found ? [found] : [];
    });
  }

  /** Width of a line: the narrowest layer's, 0 while the sheet hides. */
  private measureRoom(): number {
    const widths = this.all(".layer").map(
      (layer) =>
        layer.querySelector(".para")?.getBoundingClientRect().width ?? 0,
    );

    return Math.min(...widths);
  }

  // --- Fitting -------------------------------------------------------

  private readonly run = (): void => {
    const { layout, sheet } = this;
    if (!layout || !sheet) return;

    const { mode, texts, paragraphs } = layout.cut;
    const probes = this.all(".probe");

    probes.forEach((probe, i) =>
      restyle(probe, layout.fonts[layout.layers[i]] ?? {}),
    );

    // Kept even when 0, so that a sheet coming out of hiding fits again
    const room = (this.room = this.measureRoom());

    const widths = probes.map((probe) =>
      Array.from(probe.children, (text) => text.getBoundingClientRect().width),
    );

    // Between two states of the stage, or hidden: nothing to measure
    const measured =
      widths.length === layout.layers.length &&
      widths.every((layer) => layer.length === texts.length);

    if (!measured || !room) return;

    const slots = mode !== "lines";
    const { ends, long } = breakLines(paragraphs, widths, room, slots);

    if (slots) {
      restyle(
        sheet,
        Fit.slack(layout.layers, widths, room, mode === "letters"),
      );
    }

    for (const layer of this.all(".layer")) {
      if (slots) Fit.mark(layer, ends, long);
      else Fit.write(layer, layout.cut, ends, long);
    }
  };

  /**
   * The room each text leaves in each layer, as the custom properties
   * the units are padded by. A text wider than a line shares no slot:
   * it wraps by itself.
   */
  private static slack(
    layers: readonly LayerId[],
    widths: readonly (readonly number[])[],
    room: number,
    centred: boolean,
  ): Record<string, string> {
    const slack: Record<string, string> = {};

    widths[0]?.forEach((_, text) => {
      const slot = Math.max(...widths.map((layer) => layer[text]));
      const shared = slot <= room;

      layers.forEach((id, i) => {
        const spare = shared ? slot - widths[i][text] : 0;

        slack[slackOf(id, text)] = padding(spare, centred);
      });
    });

    return slack;
  }

  /** Mark the units of a layer; a mark only moves when a break does. */
  private static mark(
    layer: HTMLElement,
    ends: readonly boolean[],
    long: readonly boolean[],
  ): void {
    layer.querySelectorAll<HTMLElement>(".unit").forEach((unit, i) => {
      // No change, no write: `toggle` leaves a class that is right
      unit.classList.toggle(END, !!ends[i]);

      Fit.stretch(unit, !!long[i]);
    });
  }

  /** Write each paragraph of a layer into its run, lines broken. */
  private static write(
    layer: HTMLElement,
    cut: Cut,
    ends: readonly boolean[],
    long: readonly boolean[],
  ): void {
    const runs = layer.querySelectorAll<HTMLElement>(".run");
    let first = 0;

    brokenText(cut, ends).forEach((text, n) => {
      const last = first + cut.paragraphs[n].length;
      const wide = long.slice(first, last).some(Boolean);

      first = last;

      const run = runs[n];
      if (!run) return;

      if (run.textContent !== text) run.textContent = text;

      Fit.stretch(run.closest<HTMLElement>(".para")!, wide);
    });
  }

  /**
   * Mark what holds text wider than a line, and hand the stage that
   * text: it draws another layer's copy from it.
   */
  private static stretch(el: HTMLElement, long: boolean): void {
    el.classList.toggle(LONG, long);

    if (long && el.dataset.text !== el.textContent) {
      el.dataset.text = el.textContent ?? "";
    }
  }
}
