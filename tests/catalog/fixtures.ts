/** Shared test fixtures: family records and a scriptable source. */

import type { Family, FontSource, LoadedFont } from "../../src/catalog";
import { knobAxes } from "../../src/catalog";
import { familyId, slugify } from "../../src/catalog/names";

/** Build a family record; `source` and `name` make the id. */
export function family(
  source: string,
  name: string,
  more: Partial<Family> = {},
): Family {
  return {
    id: familyId(source, slugify(name)),
    source,
    name,
    axes: [],
    weights: [400],
    italics: [],
    ...more,
  };
}

/** A source that lists what it is told and counts its loads. */
export class FakeSource implements FontSource {
  readonly label = "Fake";
  loads = 0;

  private listener = (): void => {};

  constructor(
    readonly id: string,
    public families: Family[],
  ) {}

  async status(): Promise<"ready"> {
    return "ready";
  }

  async list(): Promise<Family[]> {
    return this.families;
  }

  async load(found: Family): Promise<LoadedFont> {
    this.loads++;

    return {
      id: found.id,
      label: found.name,
      family: `css-${found.id}`,
      axes: knobAxes(found),
    };
  }

  preview(found: Family): string {
    return `preview-${found.id}`;
  }

  subscribe(listener: () => void): () => void {
    this.listener = listener;

    return () => {};
  }

  /** Replace the listing and tell the catalog. */
  relist(families: Family[]): void {
    this.families = families;
    this.listener();
  }
}
