/** Keyboard navigation shared by the lists with one active row. */

/**
 * Where a navigation key moves the active row.
 *
 * @param key - `KeyboardEvent.key`.
 * @param index - The active row; `-1` when there is none.
 * @param count - Rows in the list.
 * @param page - Rows that fit on screen, for Page Up and Page Down.
 * @returns The new active row; `undefined` when the key doesn't
 *   navigate or the list is empty.
 */
export function keyTarget(
  key: string,
  index: number,
  count: number,
  page: number,
): number | undefined {
  const steps: Record<string, number> = {
    ArrowUp: -1,
    ArrowDown: 1,
    PageUp: -page,
    PageDown: page,
    Home: -Infinity,
    End: Infinity,
  };

  const step = steps[key];
  if (step === undefined || count === 0) return undefined;

  return Math.min(count - 1, Math.max(0, index + step));
}
