/**
 * The eviction policy: what to drop when fonts take more room than
 * their budget. Loaded faces and stored files are both held to it.
 */

/** Something that takes room and can be dropped. */
export interface Evictable {
  key: string;

  /** In the budget's unit: bytes, or a count. */
  size: number;

  /** When it was last needed. Any clock: higher is later. */
  used: number;

  /** In use right now: it counts toward the budget but always stays. */
  held: boolean;
}

/**
 * Pick what to drop so the rest fits the budget, least recently used
 * first. What is held stays, even if that leaves the rest over budget.
 *
 * @returns Keys to drop, in the order to drop them.
 *
 * @example
 * evictions(
 *   [
 *     { key: "old", size: 60, used: 1, held: false },
 *     { key: "shown", size: 60, used: 2, held: true },
 *     { key: "new", size: 60, used: 3, held: false },
 *   ],
 *   120,
 * ); // ["old"]
 */
export function evictions(
  entries: readonly Evictable[],
  budget: number,
): string[] {
  let total = entries.reduce((sum, entry) => sum + entry.size, 0);

  const idle = entries
    .filter((entry) => !entry.held)
    .sort((a, b) => a.used - b.used);

  const dropped: string[] = [];

  for (const entry of idle) {
    if (total <= budget) break;

    total -= entry.size;
    dropped.push(entry.key);
  }

  return dropped;
}
