/**
 * Lays the aligned sample out. The stage draws every distinct text of
 * the sample's units once per variant in a probe nobody sees. A unit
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
import { VARIANT_IDS, type VariantId } from "./compare.svelte";
import { beforeStyles, restyle } from "./restyle";

/** What a fit lays out. */
export interface Layout {
  cut: Cut;
  /** Each variant's font, as inline styles: its probe is set in it. */
  fonts: Record<VariantId, Record<string, string>>;
}

// Marks for the stage's styles: a unit that ends a line, and a unit or
// a paragraph that holds text wider than one
const END = "end";
const LONG = "long";

/**
 * The custom property a unit's padding comes from: the room its text
 * leaves in a variant's layer for the wider twin.
 */
export function slackOf(id: VariantId, text: number): string {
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
 * The sheet holds, per variant, a `.probe` with one child per text of
 * the cut, and a `.layer` of `.para` elements. A paragraph holds one
 * empty `.run` in Lines, else its `.unit` elements in sample order,
 * padded by {@link slackOf}.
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
   * depend on has changed; `null` while the variants flow on their
   * own.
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

    for (const layer of this.all(".layer")) resized.observe(layer);

    const loaded = (): void => this.request();
    document.fonts.addEventListener("loadingdone", loaded);

    return () => {
      resized.disconnect();
      document.fonts.removeEventListener("loadingdone", loaded);

      this.sheet = undefined;
    };
  };

  // --- Reading -------------------------------------------------------

  /** The elements of a kind, one per variant, A first. */
  private all(selector: string): HTMLElement[] {
    return VARIANT_IDS.flatMap((id) => {
      const found = this.sheet?.querySelector<HTMLElement>(
        `${selector}[data-variant="${id}"]`,
      );

      return found ? [found] : [];
    });
  }

  /** Width of a line: the narrower layer's, 0 while the sheet hides. */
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

    probes.forEach((probe, i) => restyle(probe, layout.fonts[VARIANT_IDS[i]]));

    // Kept even when 0, so that a sheet coming out of hiding fits again
    const room = (this.room = this.measureRoom());

    const [a, b] = probes.map((probe) =>
      Array.from(probe.children, (text) => text.getBoundingClientRect().width),
    );

    // Between two states of the stage, or hidden: nothing to measure
    if (a?.length !== texts.length || b?.length !== texts.length || !room) {
      return;
    }

    const slots = mode !== "lines";
    const { ends, long } = breakLines(paragraphs, a, b, room, slots);

    if (slots) restyle(sheet, Fit.slack(a, b, room, mode === "letters"));

    for (const layer of this.all(".layer")) {
      if (slots) Fit.mark(layer, ends, long);
      else Fit.write(layer, layout.cut, ends, long);
    }
  };

  /**
   * The room each text leaves in either layer, as the custom
   * properties the units are padded by. A text wider than a line
   * shares no slot: it wraps by itself.
   */
  private static slack(
    a: readonly number[],
    b: readonly number[],
    room: number,
    centred: boolean,
  ): Record<string, string> {
    const slack: Record<string, string> = {};

    a.forEach((_, text) => {
      const slot = Math.max(a[text], b[text]);
      const shared = slot <= room;

      slack[slackOf("a", text)] = padding(shared ? slot - a[text] : 0, centred);
      slack[slackOf("b", text)] = padding(shared ? slot - b[text] : 0, centred);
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
   * text: it draws the other variant's copy from it.
   */
  private static stretch(el: HTMLElement, long: boolean): void {
    el.classList.toggle(LONG, long);

    if (long && el.dataset.text !== el.textContent) {
      el.dataset.text = el.textContent ?? "";
    }
  }
}
