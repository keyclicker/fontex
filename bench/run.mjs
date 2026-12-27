// Drives one app through the benchmark and samples its processes.
//
//   node run.mjs <label> <runs> <starts> <command…>
//
// Linux: PSS over the process tree. macOS: `footprint` over the app's
// processes and the WebKit services born with it. Windows: private
// working set over the process tree.
import { execFileSync, spawn } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const [label, runs, starts, program, ...args] = process.argv.slice(2);
const OUT = process.env.BENCH_OUT ?? "results.jsonl";
const PLATFORM = process.platform;

const sh = (cmd, a, options = {}) => {
  try {
    return execFileSync(cmd, a, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 26, ...options });
  } catch (error) {
    return error.stdout ?? "";
  }
};

// ---------------------------------------------------------------- processes

function linuxTree(root) {
  const kids = new Map();
  for (const pid of readdirSync("/proc").filter((n) => /^\d+$/.test(n))) {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      const parent = Number(stat.slice(stat.lastIndexOf(")")).split(" ")[2]);
      kids.set(parent, [...(kids.get(parent) ?? []), Number(pid)]);
    } catch {}
  }
  const walk = (pid) => [pid, ...(kids.get(pid) ?? []).flatMap(walk)];
  return walk(root);
}

function linuxSample(root) {
  const parts = {};
  let gpu = 0;
  let swap = 0;
  const clients = new Set();
  for (const pid of linuxTree(root)) {
    const cmd = (() => { try { return readFileSync(`/proc/${pid}/cmdline`, "utf8").split("\0"); } catch { return []; } })();
    if (!cmd.length) continue;
    const type = cmd.join(" ").match(/--type=([\w-]+)/)?.[1];
    const kind = cmd[0].includes("chrome-sandbox") ? "zygote" : type ?? (cmd[0].match(/WebKit\w+Process/)?.[0] ?? "main");
    // Pages swapped out still belong to the app: PSS and its swapped twin
    const rollup = sh("sudo", ["cat", `/proc/${pid}/smaps_rollup`]);
    const field = (name) => Number(new RegExp(`^${name}:\\s+(\\d+)`, "m").exec(rollup)?.[1] ?? 0) / 1024;
    const pss = field("Pss") + field("SwapPss");
    swap += field("SwapPss");
    parts[kind] = +((parts[kind] ?? 0) + pss).toFixed(1);

    // Graphics buffers: not in PSS; each DRM client once
    const info = sh("sudo", ["sh", "-c", `cat /proc/${pid}/fdinfo/* 2>/dev/null`]);
    for (const block of info.split(/^pos:/m)) {
      const id = /drm-client-id:\s+(\d+)/.exec(block)?.[1];
      if (!id || clients.has(id)) continue;
      clients.add(id);
      for (const m of block.matchAll(/drm-resident-(?:vram|gtt):\s+(\d+)/g)) gpu += Number(m[1]) / 1024;
    }
  }
  return { parts, gpu: +gpu.toFixed(1), swap: +swap.toFixed(1) };
}

const macWebKit = () => sh("pgrep", ["-f", "com.apple.WebKit"]).split("\n").filter(Boolean).map(Number);

function macSample(root, before) {
  const all = sh("ps", ["-axo", "pid=,ppid=,command="]).split("\n").map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean);
  const walk = (pid) => [pid, ...all.filter((p) => Number(p[2]) === pid).flatMap((p) => walk(Number(p[1])))];
  const pids = [...new Set([...walk(root), ...macWebKit().filter((pid) => !before.has(pid))])];
  const parts = {};
  for (const pid of pids) {
    const command = all.find((p) => Number(p[1]) === pid)?.[3];
    if (!command) continue;
    const kind = command.match(/com\.apple\.WebKit\.(\w+)/)?.[1] ?? command.match(/--type=([\w-]+)/)?.[1] ?? "main";
    const text = sh("sudo", ["footprint", "-p", String(pid), "-f", "bytes"]);
    const bytes = Number(/phys_footprint:\s+(\d+)/.exec(text)?.[1] ?? /Footprint:\s+(\d+)/i.exec(text)?.[1] ?? 0);
    parts[kind] = +((parts[kind] ?? 0) + bytes / 1048576).toFixed(1);
  }
  return { parts };
}

function windowsSample(root) {
  const script =
    "$p = Get-CimInstance Win32_Process | Select ProcessId,ParentProcessId,CommandLine,CreationDate;" +
    "$m = Get-CimInstance Win32_PerfRawData_PerfProc_Process | Select IDProcess,WorkingSetPrivate,PrivateBytes;" +
    "@{p=$p;m=$m} | ConvertTo-Json -Depth 3 -Compress";
  const { p, m } = JSON.parse(sh("powershell", ["-NoProfile", "-Command", script]));
  const memory = new Map(m.map((x) => [x.IDProcess, x]));
  const walk = (pid, seen = new Set()) => {
    if (seen.has(pid)) return [];
    seen.add(pid);
    return [pid, ...p.filter((x) => x.ParentProcessId === pid).flatMap((x) => walk(x.ProcessId, seen))];
  };
  const parts = {};
  for (const pid of walk(root)) {
    const command = p.find((x) => x.ProcessId === pid)?.CommandLine ?? "";
    const kind = command.match(/--type=([\w-]+)/)?.[1] ?? (/msedgewebview2/i.test(command) ? "webview2" : "main");
    parts[kind] = +((parts[kind] ?? 0) + Number(memory.get(pid)?.WorkingSetPrivate ?? 0) / 1048576).toFixed(1);
  }
  return { parts };
}

// Three samples, two seconds apart: the middle one
async function sample(app) {
  const all = [];
  for (let i = 0; i < 3; i++) {
    const one = PLATFORM === "linux" ? linuxSample(app.pid) : PLATFORM === "darwin" ? macSample(app.pid, app.before) : windowsSample(app.pid);
    all.push({ total: +Object.values(one.parts).reduce((a, b) => a + b, 0).toFixed(1), ...one });
    if (i < 2) await sleep(2000);
  }
  return all.sort((a, b) => a.total - b.total)[1];
}

// ---------------------------------------------------------------- the server

let plan = {};
let onmark = () => {};
const HEADERS = { "access-control-allow-origin": "*", "content-type": "application/json", "access-control-allow-private-network": "true" };

const server = createServer((request, response) => {
  let body = "";
  request.on("data", (d) => (body += d)).on("end", async () => {
    if (request.method === "OPTIONS") return response.writeHead(204, { ...HEADERS, "access-control-allow-headers": "*" }).end();
    let answer = {};
    if (request.url === "/plan") answer = plan;
    else if (request.url === "/mark") answer = (await onmark(JSON.parse(body))) ?? {};
    response.writeHead(200, HEADERS).end(JSON.stringify(answer));
  });
});
await new Promise((done, failed) => server.once("error", failed).listen(8791, "127.0.0.1", done));

const save = (record) => {
  const line = { label, platform: PLATFORM, ...record };
  appendFileSync(OUT, `${JSON.stringify(line)}\n`);
  console.log(JSON.stringify(line));
};

// A harness that is stopped takes its app along
let running;
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    running?.kill("SIGTERM");
    process.exit(1);
  });
}

/** The whole screen, unscaled and lossless. */
function shoot(file) {
  if (PLATFORM === "darwin") return sh("screencapture", ["-x", file]);
  if (PLATFORM === "linux") return sh("import", ["-window", "root", "-depth", "8", file]);

  sh("powershell", ["-NoProfile", "-Command",
    "Add-Type -A System.Windows.Forms,System.Drawing;" +
    "$b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds;" +
    "$i=New-Object Drawing.Bitmap $b.Width,$b.Height;" +
    "[Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size);" +
    `$i.Save('${file}')`]);
}

/** Draw the text samples in each theme and photograph them. */
async function renders(factor) {
  const end = await session({ plan: "render", factor }, "done", {
    onmark: (mark) => {
      const file = join(process.env.BENCH_SHOTS, `${label}-${PLATFORM}-${mark.scale}x-${mark.theme}${mark.part}.png`);
      shoot(file);
      save({ ...mark, shot: file.split(/[\\/]/).at(-1) });
    },
  });
  if (end.error) save({ name: "failed", error: end.error });
}

/** Photograph every view. */
async function tour() {
  await session({ plan: "tour" }, "done", {
    onmark: (mark) => {
      if (mark.name === "view") shoot(join(process.env.BENCH_SHOTS, `tour-${label}-${PLATFORM}-${mark.view}.png`));
      save(mark);
    },
  });
}

/** Start the app on a plan and wait until `until` has been marked. */
async function session(next, until, { timeout = 420_000, sampling = false, run, onmark: hook } = {}) {
  plan = next;
  const before = new Set(PLATFORM === "darwin" ? macWebKit() : []);
  const started = performance.now();
  const app = spawn(program, args, { stdio: "ignore", env: process.env });
  app.before = before;
  running = app;

  let finish;
  const finished = new Promise((r) => (finish = r));
  const timer = setTimeout(() => finish({ error: "timeout" }), timeout);
  onmark = async (mark) => {
    const at = performance.now() - started;
    if (mark.name === until || mark.name === "error") { finish({ ...mark, at }); return; }
    hook?.(mark);
    if (mark.name === "squeeze") {
      // What the system asks of every app once memory is short
      if (PLATFORM === "darwin") sh("sudo", ["memory_pressure", "-S", "-l", "warn"], { timeout: 20_000 });
      return;
    }
    if (sampling && !mark.name.startsWith("drag-")) save({ run, ...mark, memory: await sample(app) });
  };
  const result = await finished;
  clearTimeout(timer);

  await sleep(800);
  if (PLATFORM === "win32") sh("taskkill", ["/pid", String(app.pid), "/T"]);
  else app.kill("SIGTERM");
  for (let i = 0; i < 25 && app.exitCode === null && app.signalCode === null; i++) await sleep(200);
  if (PLATFORM === "win32") sh("taskkill", ["/pid", String(app.pid), "/T", "/F"]);
  else if (app.exitCode === null && app.signalCode === null) app.kill("SIGKILL");
  await sleep(2500);

  return result;
}

// ---------------------------------------------------------------- the runs

if (process.env.BENCH_MODE === "render") {
  await renders(Number(process.env.BENCH_FACTOR ?? 1));
  process.exit(0);
}

await session({ plan: "seed" }, "seeded", { timeout: 60_000 });
save({ name: "seed", ...(await session({ plan: "warm" }, "warm", { timeout: 120_000 })) });

if (process.env.BENCH_MODE === "tour") {
  await tour();
  process.exit(0);
}

const times = [];
for (let i = 0; i < Number(starts); i++) {
  const { at, ms, error } = await session({ plan: "start" }, "usable", { timeout: 60_000 });
  times.push({ at: Math.round(at), page: Math.round(ms), error });
}
if (times.length) save({ name: "starts", times });

for (let run = 1; run <= Number(runs); run++) {
  const load = PLATFORM === "linux" ? readFileSync("/proc/loadavg", "utf8").split(" ")[0] : undefined;
  const end = await session({ plan: "full", rest: Boolean(process.env.BENCH_REST) }, "done", { sampling: true, run });
  if (end.error) save({ run, name: "failed", error: end.error });
  else save({ run, name: "done", load });
}
process.exit(0);
