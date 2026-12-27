// Runs inside both apps, bench builds only: does what the harness says.
const HOST = "http://127.0.0.1:8791";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise((r) => requestAnimationFrame(r));

// The harness answers once it has sampled the processes
const tell = async (name, data = {}) =>
  (await fetch(`${HOST}/mark`, { method: "POST", body: JSON.stringify({ name, ...data }) })).json();

const until = async (check, ms = 60000) => {
  const end = performance.now() + ms;
  while (performance.now() < end) {
    const v = check();
    if (v) return v;
    await wait(50);
  }
  throw new Error(`Waited for ${check}`);
};
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const fontsIn = () => until(() => !$(".font-loading") && document.fonts.status === "loaded", 90000);

const press = async (code, key = code) => {
  document.activeElement?.blur();
  document.body.dispatchEvent(new KeyboardEvent("keydown", { code, key, bubbles: true, cancelable: true }));
  await wait(150);
};
const type = (selector, text) => {
  const el = $(selector);
  el.value = text;
  el.dispatchEvent(new Event("input", { bubbles: true }));
};

// Frame times of a workload, from the timestamps frames start at
const measure = async (ms, step) => {
  const t = [];
  const end = performance.now() + ms;
  let i = 0;

  // Whether the page itself stood still, or only its frames
  let beat = performance.now();
  let blocked = 0;
  const pulse = () => {
    blocked = Math.max(blocked, performance.now() - beat);
    beat = performance.now();
  };
  const timer = setInterval(pulse, 50);
  const seen = document.visibilityState;
  while (performance.now() < end) {
    step(i++);
    t.push(await frame());
  }
  clearInterval(timer);
  pulse();
  const d = t.slice(1).map((x, k) => x - t[k]).sort((a, b) => a - b);
  const sum = d.reduce((a, b) => a + b, 0);
  return {
    fps: +((1000 * d.length) / sum).toFixed(1),
    p95: +d[Math.floor(d.length * 0.95)].toFixed(1),
    p99: +d[Math.floor(d.length * 0.99)].toFixed(1),
    max: +d.at(-1).toFixed(1),
    late: +((100 * d.filter((x) => x > 25).length) / d.length).toFixed(1),
    blocked: Math.round(blocked),
    visible: `${seen} ${document.visibilityState} ${document.hasFocus()}`,
  };
};

const PANGRAMS = "The quick brown fox jumps over the lazy dog. Sphinx of black quartz, judge my vow. ";
const layer = (id, fontId) => ({ id, fontId, size: 20, axes: {}, autoOpsz: false, features: {}, visible: true });

function seed(mode) {
  // The last run left its CJK font selected
  localStorage.removeItem("fontex:library");
  localStorage.setItem("fontex:shell", JSON.stringify({ version: 5, mode, theme: "light", inspector: true }));
  localStorage.setItem("fontex:inspect", JSON.stringify({
    version: 10, text: PANGRAMS.repeat(40).slice(0, 2600), characters: "all", compare: "split", split: "columns",
    overlay: "tint", align: "natural", match: "off", links: {},
    layers: [layer(1, "registry:inter"), layer(2, "google:roboto"), layer(3, "google:montserrat"), layer(4, "google:open-sans")],
    selected: 1, panelWidth: 304, collapsed: {},
  }));
}

const usable = () => until(() => $$("[role=listbox] [role=option]").length > 3 && $("[aria-label='Search fonts']"));
const list = () => $$("*").find((e) => e.scrollHeight > 20000 && getComputedStyle(e).overflowY === "auto");
const layers = () => $$("p.layer:not([hidden])").map((p) => {
  const s = getComputedStyle(p);
  return `${s.fontFamily.split(",")[0]} ${s.fontWeight} ${p.offsetWidth}x${p.offsetHeight}`;
});

const click = (label) => $$("button, label, [role=radio]").find((b) => b.textContent.trim() === label)?.click();

async function drag(ms) {
  const range = $$("input[type=range]").find((e) => e.getAttribute("aria-label").startsWith("Weight"));
  const seen = new Map();
  const result = await measure(ms, (i) => {
    range.value = 400 + 280 * Math.sin(i / 30);
    range.dispatchEvent(new Event("input", { bubbles: true }));
    if (i % 20) return;
    for (const l of layers()) {
      const [f, w] = l.split(" ");
      if (!seen.has(f)) seen.set(f, new Set());
      seen.get(f).add(w);
    }
  });
  return { ...result, moved: Object.fromEntries([...seen].map(([f, w]) => [f, w.size])) };
}

const CJK = () => {
  let s = "";
  for (let i = 0; i < 1300; i++) s += String.fromCodePoint(0x4e00 + ((i * 37) % 20000));
  return s;
};

const plans = {
  // Every view once, for a picture; and what the engine offers
  async tour() {
    await usable();
    await wait(4000);
    const show = (name, data) => tell("view", { view: name, ...data });
    await show("library", {
      dpr: devicePixelRatio, w: innerWidth, h: innerHeight, ua: navigator.userAgent, secure: isSecureContext,
      clipboard: !!navigator.clipboard, idle: typeof requestIdleCallback,
      smoothing: getComputedStyle(document.body).webkitFontSmoothing,
      system: $$("button, [role=option], li, label").map((e) => e.textContent.trim()).find((t) => /^System/.test(t)),
    });

    await press("KeyE", "e"); await wait(2500); await fontsIn();
    await show("compare", { layers: layers() });
    for (const align of ["Lines", "Words", "Letters"]) {
      click(align); await wait(1000); await show(`split-${align}`);
    }
    click("Overlay"); await wait(1000); await show("overlay-letters");
    click("Difference"); await wait(1000); await show("overlay-difference");
    click("Tint"); click("Natural"); await wait(300);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyT", key: "T", shiftKey: true, bubbles: true }));
    await wait(1000); await show("overlay-dark");
    await press("KeyR", "r"); await wait(3000); await show("characters-dark");
    click("Split"); await wait(1000); await show("characters-split");
    await press("KeyW", "w"); await wait(1500); await show("font-dark");
    await tell("done");
  },
  // Two launches: the first writes the state, the second stores the fonts
  async seed() {
    // The app saves its own state once its fonts are in: write after
    await wait(5000);
    seed("compare");
    await wait(1500);
    await tell("seeded");
  },
  async warm() {
    await wait(1000);
    await fontsIn();
    await wait(2500);
    const drawn = layers();
    seed("library");
    await wait(1500);
    await tell("warm", { layers: drawn });
  },
  async start() {
    await usable();
    await frame();
    await tell("usable", { ms: performance.now() });
  },
  async full({ rest }) {
    await usable();
    await wait(8000);
    await tell("idle", { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, layers: layers() });

    const el = list();
    const steady = await measure(5000, () => { el.scrollTop += 24; });
    const fast = await measure(4000, () => { el.scrollTop += 200; });
    el.scrollTop = 0;
    await wait(500);
    while (el.scrollTop + el.clientHeight < el.scrollHeight - 2) {
      el.scrollTop += el.clientHeight;
      await wait(80);
    }
    await wait(5000);
    await tell("scrolled", { steady, fast, height: el.scrollHeight });

    location.hash = "#/compare";
    await wait(1000);
    await fontsIn();
    await wait(1000);
    const before = layers();
    await tell("drag-begin");
    const natural = await drag(6000);
    await tell("drag-end");
    click("Overlay"); await wait(500);
    click("Letters"); await wait(1000);
    const overlayLetters = await drag(4000);
    click("Split"); await wait(300);
    click("Natural"); await wait(5000);
    await tell("compare4", { natural, overlayLetters, before, chars: $("[aria-label='Sample text']")?.value.length });

    location.hash = "#/library";
    await usable();
    type("[aria-label='Search fonts']", "Noto Sans SC");
    await wait(1500);
    await press("Home");
    await press("KeyV", "v");
    location.hash = "#/compare";
    await wait(500);
    type("[aria-label='Sample text']", CJK());
    await wait(2000);
    await fontsIn();
    await wait(5000);
    await tell("cjk", { layers: layers(), faces: document.fonts.size });

    if (rest) {
      await wait(60000);
      await tell("rest");
      await tell("squeeze");
      await wait(5000);
      await tell("squeezed");
    }
    await tell("done");
  },
};

(async () => {
  const { plan, ...options } = await (await fetch(`${HOST}/plan`)).json();
  if (plan === "render") return (await import("./render.js")).default(options, tell);
  await plans[plan]?.(options);
})().catch((e) => tell("error", { error: `${e}\n${e.stack}` }));
