/* global window, document */
// Captures a staged ultimate firing in the real run renderer (not the prototype page).
//   node tools/vfx/capture-ultimate.mjs [port] [outDir] [skillId] [seconds,...]
// Needs a Vite dev server on `port` (default 5195). Edge on the PC GPU (d3d11); prints the draw
// call and CPU numbers it measured. Frames: <outDir>/<skillId>-<seconds>.png.
import { chromium } from "file:///D:/projects/HORDEN/node_modules/playwright/index.mjs";
import { mkdirSync } from "node:fs";

const port = process.argv[2] ?? "5195";
const outDir = process.argv[3] ?? "docs/design/23-mockups/ingame";
const skillId = process.argv[4] ?? "pyre_cataclysm";
const times = (process.argv[5] ?? "0.35,1.1,1.6,3.0").split(",").map(Number);
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on("console", (m) => {
  if (["error", "warning"].includes(m.type())) errors.push(m.text().slice(0, 500));
});
page.on("pageerror", (e) => errors.push(`PAGEERR ${e.message.slice(0, 500)}`));
await page.route(
  (url) => url.pathname === "/",
  (route) =>
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>ult</title><body style='margin:0;background:#0d0f17'>",
    }),
);
await page.goto(`http://localhost:${port}/?post=on&gputime=1${process.env.QUERY ?? ""}`);
await page.evaluate(async () => {
  const url = "/src/render/scene/index.ts";
  const mod = await import(/* @vite-ignore */ url);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
  document.body.appendChild(host);
  const renderer = mod.createRunRenderer(host);
  const handleOf = (id) => 2 ** 32 + id + 1;
  const kinds = [1, 7, 8];
  const rows = [{ slot: 1, x: 0, z: 0, kind: 4 }];
  for (let i = 0; i < 30; i += 1) {
    rows.push({
      slot: i + 2,
      x: ((i % 10) - 4.5) * 1.6,
      z: 4 + Math.floor(i / 10) * 2.4,
      kind: kinds[i % 3],
    });
  }
  const snapshot = (tick) => {
    const entities = new Float32Array(rows.length * 7);
    const handles = new Float64Array(rows.length);
    rows.forEach((r, i) => {
      entities.set([r.slot, r.x, 0, r.z, Math.PI, r.kind, 0], i * 7);
      handles[i] = handleOf(r.slot - 1);
    });
    return {
      tick,
      alpha: 1,
      entities,
      entityHandles: handles,
      orbValues: new Float32Array(rows.length),
      player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
      lockOnHandle: null,
      bosses: [],
    };
  };
  window.__ult = { renderer, snapshot, tick: 1 };
  renderer.draw(snapshot(1), 0, null);
  renderer.draw(snapshot(1), 1, null);
  renderer.draw(snapshot(1), 0.05, null);
});
// Wait for the meshes and the models to load.
await page.waitForFunction(() => window.__ult.renderer.ultimate?.ready === true, null, {
  timeout: 240000,
});
await page.evaluate(async () => {
  const u = window.__ult;
  for (let i = 0; i < 90; i += 1) {
    u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
    await new Promise((r) => setTimeout(r, 16));
  }
});
const base = await page.evaluate(() => {
  const u = window.__ult;
  const t = [];
  for (let i = 0; i < 30; i += 1) {
    const a = performance.now();
    u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
    t.push(performance.now() - a);
  }
  t.sort((x, y) => x - y);
  const probe = document.createElement("canvas");
  probe.width = u.renderer.canvas.width;
  probe.height = u.renderer.canvas.height;
  const ctx = probe.getContext("2d", { willReadFrequently: true });
  u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
  ctx.drawImage(u.renderer.canvas, 0, 0);
  const px = ctx.getImageData(0, 0, probe.width, probe.height).data;
  let luma = 0;
  for (let i = 0; i < px.length; i += 4) luma += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
  return { meanLuma: luma / (px.length / 4), cpuMedianMs: t[15], gpuMs: u.renderer.post?.gpuMs, programs: u.renderer.ultimate.programs };
});
await page.evaluate((id) => {
  const u = window.__ult;
  if (id !== "none") u.renderer.skillCast({ skillId: id, x: 0, y: 0, z: 0, targetHandle: -1 });
  window.__frames = [];
}, skillId);
if (process.env.PROFILE === "1") {
  // Per-frame CPU of the first 150 frames after the cast: the spike frames and what changed with them.
  const rows = await page.evaluate(() => {
    const u = window.__ult;
    const out = [];
    for (let i = 0; i < 150; i += 1) {
      const a = performance.now();
      u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
      out.push({ f: i, ms: +(performance.now() - a).toFixed(1), programs: u.renderer.ultimate.programs, calls: u.renderer.ultimate.drawCalls, depth: u.renderer.ultimate.depthPasses });
    }
    return out;
  });
  console.log("PROFILE", JSON.stringify(rows.filter((r) => r.ms > 12 || r.f % 15 === 0)));
  await browser.close();
  process.exit(0);
}
const samples = [];
let now = 0;
for (const t of times) {
  const info = await page.evaluate(
    async ({ t, now }) => {
      const u = window.__ult;
      const steps = Math.max(1, Math.round((t - now) * 60));
      const cpu = [];
      for (let i = 0; i < steps; i += 1) {
        const a = performance.now();
        u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
        cpu.push(performance.now() - a);
      }
      const probe = document.createElement("canvas");
      probe.width = u.renderer.canvas.width;
      probe.height = u.renderer.canvas.height;
      const ctx = probe.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(u.renderer.canvas, 0, 0);
      const px = ctx.getImageData(0, 0, probe.width, probe.height).data;
      let luma = 0;
      let white = 0;
      for (let i = 0; i < px.length; i += 4) {
        luma += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
        if (px[i] > 235 && px[i + 1] > 235 && px[i + 2] > 235) white += 1;
      }
      const n = px.length / 4;
      return {
        meanLuma: luma / n,
        whiteFraction: white / n,
        cpuMaxMs: Math.max(...cpu),
        cpuMeanMs: cpu.reduce((s, x) => s + x, 0) / cpu.length,
        drawCalls: u.renderer.ultimate.drawCalls,
        depthPasses: u.renderer.ultimate.depthPasses,
        distorting: u.renderer.ultimate.distorting,
        dim: u.renderer.ultimate.dim,
        programs: u.renderer.ultimate.programs,
        gpuMs: u.renderer.post?.gpuMs,
      };
    },
    { t, now },
  );
  now = t;
  await page.waitForTimeout(200);
  await page.screenshot({ path: `${outDir}/${skillId}-${String(t).replace(".", "_")}.png` });
  samples.push({ t, ...info });
}
console.log(JSON.stringify({ baseline: base, samples }, null, 1));
// Daylight contrast (R-25.14): the impact frames must not wash to white.
const WHITE_MAX = Number(process.env.WHITE_MAX ?? 0.06);
const LUMA_RISE_MAX = Number(process.env.LUMA_RISE_MAX ?? 45);
let failed = false;
for (const s of samples) {
  if (s.t >= 1.4 && s.t <= 2.2 && (s.whiteFraction > WHITE_MAX || s.meanLuma > base.meanLuma + LUMA_RISE_MAX)) {
    failed = true;
    console.log("CONTRAST FAIL", JSON.stringify(s));
  }
}
console.log(failed ? "contrast: FAIL" : "contrast: ok");
console.log(errors.slice(0, 8).join("\n---\n"));
await browser.close();
if (failed) process.exitCode = 1;
