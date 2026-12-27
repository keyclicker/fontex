/** Registry source: the families of `registry-fonts.ts`. */

import type { FaceSpec } from "./cache";
import { lazyFace, removeFaces } from "./faces";
import { cssFamily, familyId, previewFamily } from "./names";
import { REGISTRY, type RegistryEntry } from "./registry-fonts";
import { knobAxes, namedWeights, REGULAR, weightDescriptor } from "./style";
import type {
  FaceInfo,
  FaceStyle,
  Family,
  FontSource,
  LoadedFont,
  PreviewFont,
  SourceStatus,
} from "./types";
import { WebFonts } from "./webfonts";

export const REGISTRY_SOURCE_ID = "registry";

/** Turn a registry entry into a family record. */
export function registryFamily(entry: RegistryEntry): Family {
  const axes = entry.axes ?? [];

  /** Weights of the upright (`italic: false`) or italic faces. */
  const weightsOf = (italic: boolean): number[] => {
    const faces = entry.faces.filter((face) => !!face.italic === italic);
    if (faces.length === 0) return [];

    return entry.axes
      ? namedWeights(axes)
      : faces.map((face) => face.weight ?? REGULAR).sort((a, b) => a - b);
  };

  return {
    id: familyId(REGISTRY_SOURCE_ID, entry.slug),
    source: REGISTRY_SOURCE_ID,
    name: entry.name,
    category: entry.category,
    axes,
    weights: weightsOf(false),
    italics: weightsOf(true),
    designers: entry.designers,
    license: entry.license,
    replaces: entry.replaces,
  };
}

/** Our own curated families, loaded from their upstream files. */
export class RegistrySource implements FontSource {
  readonly id = REGISTRY_SOURCE_ID;
  readonly label = "Curated";

  /** Ids of the families whose preview faces are on the page. */
  private readonly previewed = new Set<string>();

  /**
   * @param web - Loads and stores the families; on its own, nothing
   *   is stored.
   */
  constructor(
    private readonly entries: readonly RegistryEntry[] = REGISTRY,
    private readonly web: WebFonts = new WebFonts(),
  ) {}

  async status(): Promise<SourceStatus> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return this.entries.map(registryFamily);
  }

  async load(family: Family): Promise<LoadedFont> {
    const entry = this.entry(family);
    if (!entry) throw new Error(`Not in the registry: ${family.id}`);

    await this.web.load(family.id, async () => facesOf(entry));

    return {
      id: family.id,
      label: family.name,
      family: cssFamily(family.id),
      axes: knobAxes(family),
    };
  }

  async info(
    family: Family,
    style: FaceStyle,
    whole: boolean,
  ): Promise<FaceInfo> {
    const entry = this.entry(family);
    if (!entry) throw new Error(`Not in the registry: ${family.id}`);

    return this.web.info(family.id, async () => facesOf(entry), style, whole);
  }

  /**
   * No subsets upstream: a preview is the whole font. The browser
   * fetches it when a row first draws, and nothing is stored, unless
   * the family is at hand already.
   */
  preview(family: Family, _text?: string, fetch = true): PreviewFont {
    const { id } = family;
    const preview = this.previewed.has(id)
      ? { family: previewFamily(id), state: "ready" as const }
      : undefined;

    const row = this.web.row(id, fetch, () => this.load(family), preview);
    if (row) return row;

    // Not while the row is being drawn: new faces make it draw again
    if (fetch) queueMicrotask(() => this.show(family));

    return preview ?? { family: previewFamily(id), state: "loading" };
  }

  private entry(family: Family): RegistryEntry | undefined {
    return this.entries.find(
      (candidate) => familyId(this.id, candidate.slug) === family.id,
    );
  }

  /** Put a family's preview faces on the page, once. */
  private show(family: Family): void {
    const { previews } = this.web.memory;
    const entry = this.entry(family);

    previews.touch(family.id);
    if (!entry || this.previewed.has(family.id)) return;

    const name = previewFamily(family.id);
    const faces = facesOf(entry).map(({ url, descriptors }) =>
      lazyFace(name, url, { ...descriptors, display: "swap" }),
    );

    this.previewed.add(family.id);

    previews.put(family.id, faces.length, () => {
      removeFaces(faces);
      this.previewed.delete(family.id);
    });
  }
}

/** The files of a registry family, each fetched with it. */
function facesOf(entry: RegistryEntry): FaceSpec[] {
  return entry.faces.map((face) => ({
    url: face.url,
    eager: true,
    descriptors: {
      style: face.italic ? "italic" : "normal",
      weight: weightDescriptor(entry.axes ?? [], face.weight),
    },
  }));
}
