/** Registry source: the families of `registry-fonts.ts`. */

import { addFace } from "./faces";
import { cssFamily, familyId } from "./names";
import { Once } from "./once";
import { REGISTRY, type RegistryEntry } from "./registry-fonts";
import { knobAxes, namedWeights, REGULAR, weightDescriptor } from "./style";
import type { Family, FontSource, LoadedFont, SourceStatus } from "./types";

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

  private readonly loads = new Once<LoadedFont>();

  constructor(private readonly entries: readonly RegistryEntry[] = REGISTRY) {}

  async status(): Promise<SourceStatus> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return this.entries.map(registryFamily);
  }

  load(family: Family): Promise<LoadedFont> {
    return this.loads.run(family.id, () => this.register(family));
  }

  /** No subsets upstream: a preview is the whole font. */
  preview(family: Family, _text?: string, fetch = true): string {
    if (fetch) this.load(family).catch(() => {});

    return cssFamily(family.id);
  }

  private async register(family: Family): Promise<LoadedFont> {
    const entry = this.entries.find(
      (candidate) => familyId(this.id, candidate.slug) === family.id,
    );
    if (!entry) throw new Error(`Not in the registry: ${family.id}`);

    const name = cssFamily(family.id);

    await Promise.all(
      entry.faces.map((face) =>
        addFace(name, face.url, {
          style: face.italic ? "italic" : "normal",
          weight: weightDescriptor(entry.axes ?? [], face.weight),
        }),
      ),
    );

    return {
      id: family.id,
      label: family.name,
      family: name,
      axes: knobAxes(family),
    };
  }
}
