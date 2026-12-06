/** Fuzzy matching, for finding a command by a few of its letters. */

// What a matched letter is worth, by where it falls
const LETTER = 1;
const IN_A_ROW = 2;
const WORD_START = 3;

// Taken off per letter of the text, so the shorter of two ties wins
const LENGTH = 0.01;

/**
 * How well `query` matches `text`: its letters must all be there, in
 * order, but not side by side. Case and spaces in the query don't
 * count.
 *
 * @returns A score, higher for a better match: letters that start a
 *   word or follow one another count for more. `undefined` when the
 *   query doesn't match.
 */
export function fuzzyScore(query: string, text: string): number | undefined {
  const wanted = query.toLowerCase().replace(/\s/g, "");
  const letters = text.toLowerCase();

  let score = 0;
  let from = 0;
  let run = 0;

  for (const letter of wanted) {
    const at = letters.indexOf(letter, from);
    if (at < 0) return undefined;

    run = from > 0 && at === from ? run + 1 : 0;

    score += LETTER + run * IN_A_ROW;
    if (at === 0 || letters[at - 1] === " ") score += WORD_START;

    from = at + 1;
  }

  return score - letters.length * LENGTH;
}
