/**
 * Font memory: what is loaded into the page, who is showing it, and
 * the release of what nobody has needed for a while.
 *
 * A source registers what it loads with a way to release it. Whoever
 * shows a family claims it. Past a budget the least recently used
 * families go, never a claimed one.
 */

import { Emitter } from "./emitter";
import { evictions } from "./eviction";

const MB = 1024 * 1024;

/** How much stays loaded, shown or not. */
export interface MemoryBudget {
  /** Bytes of font files, over the fully loaded families. */
  families: number;

  /** Faces, over the list previews. */
  previews: number;
}

/**
 * Some fifty families ready to come back at once, and the previews of
 * a few hundred rows. A stored family reloads in milliseconds, so
 * there is little to gain from more.
 */
export const MEMORY_BUDGET: MemoryBudget = {
  families: 8 * MB,
  previews: 400,
};

// How long a pool over budget waits before it trims: releases come in
// batches, off the path that loaded the font
const TRIM_DELAY_MS = 1000;

/** One family's loaded faces of a kind. */
interface Resident {
  size: number;
  used: number;
  release: () => void;
}

/** The loaded faces of one kind, by family id. */
export class FontPool {
  private readonly residents = new Map<string, Resident>();

  private clock = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  /**
   * @param held - Whether a family is in use and has to stay.
   * @param budget - Room for every resident together, in the unit
   *   `put()` is given sizes in.
   * @param changed - Runs when faces came onto the page.
   */
  constructor(
    private readonly held: (id: string) => boolean,
    readonly budget: number,
    private readonly changed: () => void = () => {},
  ) {}

  /** Families loaded right now. */
  get count(): number {
    return this.residents.size;
  }

  /** What they take together. */
  get size(): number {
    let size = 0;
    for (const resident of this.residents.values()) size += resident.size;

    return size;
  }

  has(id: string): boolean {
    return this.residents.has(id);
  }

  /**
   * Register what was just loaded for a family.
   *
   * @param release - Takes it off the page again. Whoever asks for the
   *   family after that has to load it anew.
   */
  put(id: string, size: number, release: () => void): void {
    this.residents.set(id, { size, used: ++this.clock, release });
    this.settle();
    this.changed();
  }

  /** A loaded family took on more, e.g. a face for another script. */
  grow(id: string, size: number): void {
    const resident = this.residents.get(id);
    if (!resident) return;

    resident.size += size;
    this.settle();
    this.changed();
  }

  /** Note that a family was needed just now. */
  touch(id: string): void {
    const resident = this.residents.get(id);
    if (resident) resident.used = ++this.clock;
  }

  /**
   * Release the least recently used families until the rest fits.
   *
   * @param budget - `0` releases everything that isn't held.
   */
  trim(budget = this.budget): void {
    clearTimeout(this.timer);
    this.timer = undefined;

    const entries = [...this.residents].map(([key, { size, used }]) => ({
      key,
      size,
      used,
      held: this.held(key),
    }));

    for (const id of evictions(entries, budget)) {
      const { release } = this.residents.get(id)!;

      this.residents.delete(id);
      release();
    }
  }

  /** Trim soon, if over budget and not about to already. */
  private settle(): void {
    if (this.timer !== undefined || this.size <= this.budget) return;

    this.timer = setTimeout(() => this.trim(), TRIM_DELAY_MS);
  }
}

/**
 * Everything loaded into the page, and who shows what.
 *
 * @example
 * // A source, once a family's faces are on the page
 * memory.families.put(family.id, bytes, () => removeFaces(faces));
 *
 * // A view, for as long as it shows the family
 * memory.claim(view, [family.id]);
 * memory.claim(view, []);
 */
export class FontMemory {
  /** Fully loaded families; sizes in bytes of font files. */
  readonly families: FontPool;

  /** List previews; sizes in faces. */
  readonly previews: FontPool;

  /** Owner → the families it shows. */
  private readonly owners = new Map<object, readonly string[]>();

  /** Family id → how many owners show it. */
  private readonly claims = new Map<string, number>();

  private readonly changes = new Emitter();

  /** A change was noted that the listeners haven't heard of yet. */
  private telling = false;

  constructor(budget: MemoryBudget = MEMORY_BUDGET) {
    const held = (id: string): boolean => this.holds(id);
    const changed = (): void => this.changed();

    this.families = new FontPool(held, budget.families, changed);
    this.previews = new FontPool(held, budget.previews, changed);
  }

  /**
   * Hear when the fonts on the page changed: faces came on, a fetch
   * ended, a preview failed. A text drawn in a family's font asks
   * again whether it can be drawn.
   *
   * @returns A function that removes the listener again.
   */
  subscribe(listener: () => void): () => void {
    return this.changes.subscribe(listener);
  }

  /**
   * Say that the fonts on the page changed; see `subscribe`. Listeners
   * hear of it a moment later, once for all changes of a tick: a source
   * may put faces on the page while a row that asked is being drawn,
   * and a row can't be told to draw again in the middle of that.
   */
  changed(): void {
    if (this.telling) return;
    this.telling = true;

    queueMicrotask(() => {
      this.telling = false;
      this.changes.emit();
    });
  }

  /**
   * Say which families `owner` shows; this replaces what it claimed
   * before. A claimed family is never released, whatever shows it: a
   * preview or the whole family.
   *
   * Claim a family before loading it. Unclaimed, it may be released
   * the moment it is loaded.
   */
  claim(owner: object, ids: readonly string[]): void {
    const before = this.owners.get(owner) ?? [];

    // Up before down: a family in both never drops to zero
    for (const id of ids) this.claims.set(id, (this.claims.get(id) ?? 0) + 1);

    for (const id of before) {
      const count = this.claims.get(id)! - 1;

      if (count > 0) this.claims.set(id, count);
      else this.claims.delete(id);
    }

    if (ids.length > 0) this.owners.set(owner, ids);
    else this.owners.delete(owner);
  }

  /** Whether anyone shows the family. */
  holds(id: string): boolean {
    return this.claims.has(id);
  }

  /** Release everything nobody shows. */
  release(): void {
    this.families.trim(0);
    this.previews.trim(0);
  }
}
