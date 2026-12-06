import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { BUNDLED_FONTS } from "../../src/catalog/bundled";
import { axisRanges } from "../../src/catalog/info";
import { readFont } from "../../src/core";

describe.each(BUNDLED_FONTS)("bundled $label", (font) => {
  const dir = `node_modules/@fontsource-variable/${font.slug}/files`;
  const files = readdirSync(dir).filter((name) =>
    name.endsWith("-opsz-normal.woff2"),
  );

  it.each(files)("%s has the declared axes", async (name) => {
    const { axes } = await readFont(readFileSync(join(dir, name)));

    expect(axisRanges(axes)).toEqual(font.axes);
  });
});
