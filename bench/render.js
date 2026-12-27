// The same text in both engines: one line per font and size, each at a
// whole pixel, over the app. A magenta square marks the page's origin.
export const FONTS = [
  { name: "Inter", file: "Inter.ttf", text: "Hamburgefonstiv, quartz & judge 0123456789" },
  { name: "Roboto", file: "Roboto.ttf", text: "Hamburgefonstiv, quartz & judge 0123456789" },
  { name: "EB Garamond", file: "EBGaramond.ttf", text: "Hamburgefonstiv, quartz & judge 0123456789" },
  { name: "Noto Sans SC", file: "NotoSansSC.ttf", text: "天地玄黃宇宙洪荒 日月盈昃 字体渲染比较" },
];
const SIZES = [12, 16, 48];
const THEMES = { light: ["#fcfcfc", "#111111"], dark: ["#111111", "#f2f2f2"] };

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// A display without a 2x mode draws the text at twice its size instead:
// the same device pixels, as long as the platform doesn't hint. A page
// holds half of the fonts then, and the largest size half of the text.
const cut = (text, size, factor) =>
  factor === 1 || size < 48 ? text : text.slice(0, text.startsWith("H") ? 23 : 9);

export default async function render({ factor = 1 }, tell) {
  for (const { name, file } of FONTS) {
    const face = new FontFace(`bench ${name}`, `url("/fonts/${file}")`, { weight: "100 900" });
    document.fonts.add(await face.load());
  }

  const sheet = document.createElement("div");
  sheet.style.cssText = "position:fixed;inset:0;z-index:99999;font-synthesis:none;font-optical-sizing:none;font-feature-settings:normal;font-variant:normal;letter-spacing:normal;font-weight:400;line-height:1;white-space:pre";
  document.body.append(sheet);

  const parts = factor === 1 ? [FONTS] : [FONTS.slice(0, 2), FONTS.slice(2)];
  const pages = Object.entries(THEMES).flatMap(([theme, colours]) => parts.map((fonts, part) => ({ theme, colours, fonts, part })));

  for (const { theme, colours: [paper, ink], fonts, part } of pages) {
    sheet.replaceChildren();
    sheet.style.background = paper;
    sheet.style.color = ink;

    const mark = document.createElement("div");
    mark.style.cssText = "position:absolute;left:0;top:0;width:8px;height:8px;background:#ff00ff";
    sheet.append(mark);

    let top = 24;
    const rows = [];
    for (const { name, text } of fonts) {
      for (const drawn of SIZES) {
        const size = drawn * factor;
        const row = document.createElement("div");
        const height = Math.ceil(size * 1.5);
        row.textContent = cut(text, drawn, factor);
        row.style.cssText = `position:absolute;left:24px;top:${top}px;height:${height}px;line-height:${height}px;font-family:"bench ${name}";font-size:${size}px`;
        // The same optical size in both: WebKitGTK doesn't pick one
        if (name === "Inter") row.style.fontVariationSettings = `"opsz" ${Math.min(32, Math.max(14, drawn))}`;
        sheet.append(row);
        rows.push({ name, size: drawn, top, height, row });
        top += height + 8;
      }
    }

    await wait(1200);
    const geometry = rows.map(({ name, size, top, height, row }) => {
      // A span ends where the engine puts the glyph; a range would be
      // rounded to whole pixels in WebKit
      const text = row.textContent;
      const ends = document.createElement("div");
      ends.style.cssText = `${row.style.cssText};visibility:hidden`;
      sheet.append(ends);
      const at = (length) => {
        const span = document.createElement("span");
        span.textContent = text.slice(0, length);
        ends.replaceChildren(span, text.slice(length));
        return +span.getBoundingClientRect().width.toFixed(3);
      };
      const lefts = [...text].map((_, i) => at(i));
      const width = at(text.length);
      ends.style.fontVariationSettings = "normal";
      ends.style.fontOpticalSizing = "auto";
      const auto = at(text.length);
      ends.remove();
      return { name, size, top, height, width, auto, lefts, text };
    });
    await tell("render", { theme, part, dpr: devicePixelRatio, scale: devicePixelRatio * factor, geometry });
  }
  await tell("done");
}
