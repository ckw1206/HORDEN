/* global window, document */
// Captures a layered normal skill (cast, travel, impact, linger) in the real run renderer.
//   node tools/vfx/capture-skill.mjs <port> <skillId> [outDir] [seconds,...]
// Needs a Vite dev server on `port`. Edge on the PC GPU (d3d11). Frames: <outDir>/<skillId>/<seconds>.png.
// Prints the draw calls and CPU the skill cost at each frame. SCENE=projectile|radial|zone|chain picks the
// kind of cast (default by skill); DARK=1 darkens the page's clear colour for a dark-map check.
import { chromium } from "file:///D:/projects/HORDEN/node_modules/playwright/index.mjs";
import { mkdirSync } from "node:fs";

const port = process.argv[2] ?? "5196";
const skillId = process.argv[3] ?? "ember_mote";
const outDir = `${process.argv[4] ?? "docs/design/23-mockups/ingame"}/${skillId}`;
const times = (process.argv[5] ?? "0.05,0.2,0.4,0.6,0.8,1.2,2.0").split(",").map(Number);
const SCENES = {
  ember_mote: "projectile",
  cinder_bolt: "projectile",
  frost_shard: "projectile",
  creeping_blight: "projectile",
  voltaic_arc: "chain",
  flame_nova: "radial",
  mage_blink: "dash",
  inferno_maelstrom: "radial",
  glacial_bloom: "zone",
};
const scene = process.env.SCENE ?? SCENES[skillId] ?? "projectile";
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: "msedge",
  args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 2 });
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
      body: "<!doctype html><title>skill</title><body style='margin:0;background:#0d0f17'>",
    }),
);
await page.goto(`http://localhost:${port}/?post=on&gputime=1${process.env.QUERY ?? ""}`);
await page.evaluate(
  async ({ skillId, scene }) => {
    const mod = await import(/* @vite-ignore */ "/src/render/scene/index.ts");
    const abilities = await import(/* @vite-ignore */ "/src/content/abilities/index.ts");
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    const handleOf = (id) => 2 ** 32 + id + 1;
    const kinds = [1, 7, 8];
    const row = abilities.ABILITY_DEFS.findIndex((d) => d.id === skillId);
    // Enemies: a pack ahead of the player (+z), the first one is the cast's target.
    const rows = [{ slot: 1, x: 0, z: 0, kind: 4 }];
    const targets = [
      [0, 8],
      [-2.2, 9.4],
      [2.4, 10],
      [-1, 11.5],
      [1.6, 12.4],
    ];
    if (scene === "radial") {
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        targets.splice(i, 1, [Math.sin(a) * 3.2, Math.cos(a) * 3.2]);
      }
    }
    if (scene === "zone") {
      targets.splice(0, 5, [0, 8], [-1.6, 8.8], [1.5, 7.4], [-0.6, 6.4], [0.9, 9.6]);
    }
    targets.forEach(([x, z], i) => rows.push({ slot: i + 2, x, z, kind: kinds[i % 3] }));
    const proj = { on: false, x: 0, z: 0 };
    const pl = { x: 0, z: scene === "dash" ? -2.5 : 0 };
    const snapshot = (tick) => {
      const all = proj.on ? [...rows, { slot: 99, x: proj.x, z: proj.z, kind: 0, tint: row + 1 }] : rows;
      const entities = new Float32Array(all.length * 7);
      const handles = new Float64Array(all.length);
      all.forEach((r, i) => {
        entities.set([r.slot, r.x, r.kind === 0 ? 1.1 : 0, r.z, Math.PI, r.kind, r.tint ?? 0], i * 7);
        handles[i] = handleOf(r.slot - 1);
      });
      return {
        tick,
        alpha: 1,
        entities,
        entityHandles: handles,
        orbValues: new Float32Array(all.length),
        player: { handle: handleOf(0), x: pl.x, y: 0, z: pl.z, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
      };
    };
    window.__skill = { pl, renderer, snapshot, tick: 1, proj, targets, handleOf, skillId, scene, abilities };
    renderer.draw(snapshot(1), 0, null);
    renderer.draw(snapshot(1), 1, null);
    renderer.draw(snapshot(1), 0.05, null);
  },
  { skillId, scene },
);
try {
  await page.evaluate(async () => {
    const u = window.__skill;
    for (let i = 0; i < 4000 && u.renderer.skills?.ready !== true; i += 1) {
      u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
      await new Promise((r) => setTimeout(r, 30));
    }
    if (u.renderer.skills?.ready !== true) throw new Error("skills not ready");
  });
} catch {
  console.log("NOT READY", errors.slice(0, 10).join(" --- "));
  console.log(await page.evaluate(() => JSON.stringify({ ult: window.__skill.renderer.ultimate, sk: window.__skill.renderer.skills })));
  await browser.close();
  process.exit(1);
}
await page.evaluate(async () => {
  const u = window.__skill;
  for (let i = 0; i < 90; i += 1) {
    u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
    await new Promise((r) => setTimeout(r, 16));
  }
});
// Start the cast and script the scene.
await page.evaluate(() => {
  const u = window.__skill;
  const t0 = performance.now();
  u.script = { t: 0 };
  u.hs = { done: 0 };
  const targetHandle = u.handleOf(1);
  u.renderer.skillCast({ skillId: u.skillId, x: 0, y: 0, z: 0, targetHandle });
  u.hit = (i, abilityId) =>
    u.renderer.flashHit(u.handleOf(i + 1), {
      amount: 20,
      wasCrit: false,
      self: false,
      evaded: false,
      element: "Fire",
      abilityId: abilityId ?? u.skillId,
      sourceHandle: u.handleOf(0),
    });
  void t0;
});
const samples = [];
let now = 0;
for (const t of times) {
  const info = await page.evaluate(
    async ({ t, now }) => {
      const u = window.__skill;
      const hitState = u.hs;
      const steps = Math.max(1, Math.round((t - now) * 60));
      const cpu = [];
      let calls = 0;
      let peakCalls = 0;
      for (let i = 0; i < steps; i += 1) {
        u.script.t += 1 / 60;
        const st = u.script.t;
        if (u.scene === "projectile") {
          // 14 m/s from the player's hand toward the first target at z = 8.
          const z = 0.5 + 14 * st;
          u.proj.on = z < 8 - 0.5 && st >= 0.04;
          u.proj.x = 0;
          u.proj.z = z;
          if (hitState.done === 0 && z >= 7.5) {
            hitState.done = 1;
            u.hit(0);
          }
        } else if (u.scene === "side") {
          // Crosses the view left to right at z = 4, so the body shows side-on.
          u.proj.on = st >= 0.04 && st < 0.9;
          u.proj.x = -5 + 11 * st;
          u.proj.z = 4;
        } else if (u.scene === "dash") {
          if (st >= 0.1 && hitState.done === 0) {
            hitState.done = 1;
            u.pl.z += 5.5;
          }
        } else if (u.scene === "chain") {
          const k = Math.floor((st - 0.05) / 0.06);
          if (st >= 0.05 && k >= hitState.done && hitState.done < 5) {
            u.hit(hitState.done);
            hitState.done += 1;
          }
        } else if (u.scene === "radial") {
          if (st >= 0.2 && hitState.done === 0) {
            hitState.done = 1;
            for (let i = 0; i < 6; i += 1) u.hit(i);
          }
        } else if (u.scene === "zone") {
          const k = Math.floor(st / 0.5);
          if (st >= 0.2 && k >= hitState.done && hitState.done < 4) {
            for (let i = 0; i < 4; i += 1) u.hit(i);
            hitState.done += 1;
          }
        }
        const a = performance.now();
        u.renderer.draw(u.snapshot(u.tick++), 1 / 60, null);
        cpu.push(performance.now() - a);
        peakCalls = Math.max(peakCalls, u.renderer.skills.drawCalls);
        calls = u.renderer.skills.drawCalls;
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
        meanLuma: Math.round(luma / n),
        whiteFraction: +(white / n).toFixed(4),
        cpuMaxMs: +Math.max(...cpu).toFixed(2),
        cpuMeanMs: +(cpu.reduce((s, x) => s + x, 0) / cpu.length).toFixed(2),
        skillDrawCalls: calls,
        skillPeakCalls: peakCalls,
        distorting: u.renderer.skills.distorting,
        programs: u.renderer.ultimate.programs,
      };
    },
    { t, now },
  );
  now = t;
  await page.waitForTimeout(150);
  const clip = process.env.FULL === "1" ? undefined : { x: 400, y: 90, width: 480, height: 420 };
  await page.screenshot({ path: `${outDir}/${String(t).replace(".", "_")}.png`, ...(clip ? { clip } : {}) });
  samples.push({ t, ...info });
}
console.log(JSON.stringify(samples, null, 1));
console.log(errors.slice(0, 8).join("\n---\n"));
await browser.close();
