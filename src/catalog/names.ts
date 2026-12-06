/** Naming helpers: family ids, search keys, CSS family names. */

/** `Source Serif 4` → `source-serif-4`. */
export function slugify(name: string): string {
  return searchKey(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** Build a family id: `<source>:<slug>`. */
export function familyId(source: string, slug: string): string {
  return `${source}:${slug}`;
}

/** The source a family id belongs to: `google:inter` → `google`. */
export function sourceOf(id: string): string {
  return id.slice(0, id.indexOf(":"));
}

/** Fold case and diacritics, so `caacupe` finds `Caacupé`. */
export function searchKey(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

/**
 * CSS `font-family` a source registers a family under.
 *
 * Namespaced on purpose: a web font named `Inter` would shadow the
 * system's `Inter`, and two sources may both carry one.
 */
export function cssFamily(id: string): string {
  return `fontex-${id.replace(":", "-")}`;
}

/**
 * CSS `font-family` of a family's list preview, where that isn't the
 * family itself: a subset, or faces nothing has fetched yet.
 */
export function previewFamily(id: string): string {
  return `${cssFamily(id)}-preview`;
}
