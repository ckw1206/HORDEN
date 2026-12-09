import { test, expect } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@status-shots` — the status looks on a live run renderer at its own camera (`01` R-30.7,
 * R-30.10), and the frame time with a crowd afflicted and skill effects playing.
 *
 * The renderer is driven with synthetic snapshots through `statusChanged`, `skillCast` and
 * `flashHit`, the entry points the app's event sink calls. `?fx=low` draws without the status
 * layers, `?fx=high` with them. Run with `STATUS_SHOTS=1`; skipped otherwise.
 *
 * Artifacts: `artifacts/status/{gallery-<fx>,skills}.png` and `frame-times.json`.
 */

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/status");

interface Renderer {
  readonly canvas: HTMLCanvasElement;
  draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
  flashHit(handle: number, info: Record<string, unknown>): void;
  skillCast(info: Record<string, unknown>): void;
  statusChanged(info: Record<string, unknown>): void;
  dispose(): void;
}

test.skip(process.env.STATUS_SHOTS !== "1", "evidence run only: STATUS_SHOTS=1");

async function open(page: import("@playwright/test").Page, query: string): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route(
    (url) => url.pathname === "/",
    (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>status</title><body style='margin:0;background:#0d0f17'>",
      });
    },
  );
  await page.goto(`/?${query}`);
  await page.evaluate(() => {
    const w = window as unknown as Record<string, unknown>;
    const handleOf = (i: number): number => 2 ** 32 + i + 1;
    w.scene = async (positions: [number, number][]) => {
      const url = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ url)) as {
        createRunRenderer(host: HTMLElement): Renderer;
      };
      const host = document.createElement("div");
      host.id = "status-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const n = positions.length + 1;
      const entities = new Float32Array(n * 7);
      const handles = new Float64Array(n);
      entities.set([1, 0, 0, 0, 0, 4, 0], 0);
      handles[0] = handleOf(0);
      positions.forEach(([x, z], i) => {
        // Lane 1 is MESH_KIND.ENEMY_BASIC.
        entities.set([i + 2, x, 0, z, Math.PI, 1, 0], (i + 1) * 7);
        handles[i + 1] = handleOf(i + 1);
      });
      let tick = 1;
      const snapshot = () => ({
        tick: (tick += 1),
        alpha: 1,
        entities,
        entityHandles: handles,
        orbValues: new Float32Array(n),
        player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true, stunned: false },
        lockOnHandle: null,
        bosses: [],
      });
      const run = (frames: number): void => {
        for (let f = 0; f < frames; f += 1) renderer.draw(snapshot(), 1 / 60, null);
      };
      // Models and atlases load on their own.
      for (let f = 0; f < 90; f += 1) {
        run(1);
        await new Promise((done) => setTimeout(done, 60));
      }
      return { renderer, run, handleOf };
    };
  });
}

interface Scene {
  renderer: Renderer;
  run(frames: number): void;
  handleOf(i: number): number;
}
type SceneWindow = { scene(positions: [number, number][]): Promise<Scene> };

for (const fx of ["low", "high"]) {
  test(`@status-shots one enemy per status, fx=${fx}`, async ({ page }) => {
    test.setTimeout(180_000);
    const diagnostics = collectErrors(page);
    await open(page, `fx=${fx}`);
    await page.evaluate(async () => {
      const kinds = ["Burn", "Poison", "Freeze", "Shock", "Shock"];
      const at: [number, number][] = [
        [4.4, 5],
        [2.2, 5],
        [0, 5],
        [-2.2, 5],
        [-4.2, 5.4],
      ];
      const s = await (window as unknown as SceneWindow).scene(at);
      kinds.forEach((statusKind, i) => {
        s.renderer.statusChanged({ handle: s.handleOf(i + 1), statusKind, applied: true });
      });
      // Past the landing bursts, so only the lasting looks remain.
      s.run(50);
    });
    mkdirSync(OUT, { recursive: true });
    await page.locator("#status-host").screenshot({ path: resolve(OUT, `gallery-${fx}.png`) });
    assertNoErrors(diagnostics);
  });
}

test("@status-shots skill effects over a crowd", async ({ page }) => {
  test.setTimeout(180_000);
  const diagnostics = collectErrors(page);
  await open(page, "fx=high");
  await page.evaluate(async () => {
    const at: [number, number][] = [
      [4, 6],
      [0, 7],
      [-4, 6],
    ];
    const s = await (window as unknown as SceneWindow).scene(at);
    const skills = ["cinder_bolt", "frost_shard", "creeping_blight"];
    skills.forEach((abilityId, i) => {
      const target = s.handleOf(i + 1);
      s.renderer.flashHit(target, {
        amount: 20,
        wasCrit: false,
        self: false,
        evaded: false,
        element: "Fire",
        abilityId,
        sourceHandle: s.handleOf(0),
      });
    });
    s.run(6);
  });
  mkdirSync(OUT, { recursive: true });
  await page.locator("#status-host").screenshot({ path: resolve(OUT, "skills.png") });
  assertNoErrors(diagnostics);
});

test("@status-shots frame time with a crowd afflicted and effects playing", async ({ page }) => {
  test.setTimeout(600_000);
  const results: Record<string, unknown> = {};
  for (const fx of ["low", "high"]) {
    await open(page, `fx=${fx}`);
    results[fx] = await page.evaluate(async () => {
      const at: [number, number][] = [];
      for (let i = 0; i < 200; i += 1) at.push([((i % 20) - 10) * 0.9, 3 + Math.floor(i / 20)]);
      const s = await (window as unknown as SceneWindow).scene(at);
      const gl = (s.renderer.canvas.getContext("webgl2") ?? s.renderer.canvas.getContext("webgl"))!;
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      const device =
        info === null ? "unknown" : String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
      const px = new Uint8Array(4);
      const skills = [
        "thornline_eruption",
        "stone_eruption",
        "flame_nova",
        "pyre_cataclysm",
        "cinder_bolt",
        "frost_shard",
        "creeping_blight",
        "voltaic_arc",
      ];
      const measure = (afflicted: number, casting: boolean): Record<string, number> => {
        const kinds = ["Burn", "Poison", "Freeze", "Shock"];
        for (let i = 0; i < at.length; i += 1) {
          for (const statusKind of kinds) {
            s.renderer.statusChanged({ handle: s.handleOf(i + 1), statusKind, applied: false });
          }
          if (i < afflicted) {
            s.renderer.statusChanged({
              handle: s.handleOf(i + 1),
              statusKind: kinds[i % 4],
              applied: true,
            });
          }
        }
        s.run(60);
        const times: number[] = [];
        for (let f = 0; f < 180; f += 1) {
          if (casting && f % 6 === 0) {
            const skillId = skills[(f / 6) % skills.length]!;
            const target = s.handleOf(1 + ((f * 7) % at.length));
            s.renderer.skillCast({ skillId, x: 0, y: 0, z: 0.5, targetHandle: target });
            for (let h = 0; h < 6; h += 1) {
              s.renderer.flashHit(s.handleOf(1 + ((f + h * 11) % at.length)), {
                amount: 5,
                wasCrit: false,
                self: false,
                evaded: false,
                element: "Fire",
                abilityId: skillId,
                sourceHandle: s.handleOf(0),
              });
            }
          }
          const t0 = performance.now();
          s.run(1);
          // A one-pixel read waits for the frame to finish.
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
          times.push(performance.now() - t0);
        }
        times.sort((a, b) => a - b);
        return { medianMs: times[90]!, p95Ms: times[171]! };
      };
      const out = {
        device,
        idle: measure(0, false),
        afflicted20: measure(20, false),
        afflicted200: measure(200, false),
        afflicted20Casting: measure(20, true),
        afflicted200Casting: measure(200, true),
      };
      s.renderer.dispose();
      document.getElementById("status-host")!.remove();
      return out;
    });
  }
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, "frame-times.json"), JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results, null, 2));
  expect(Object.keys(results)).toEqual(["low", "high"]);
});

test("@status-shots R-25.5 skill effect CPU time and draw calls", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "fx=high");
  const result = await page.evaluate(async () => {
    const url = "/src/render/effects/index.ts";
    const fx = await import(/* @vite-ignore */ url);
    const pool = fx.createEffectPool();
    const mesh = fx.createEffectMesh(pool.capacity);
    const wispUrl = "/src/render/feedback/wisps.ts";
    const wisps = (await import(/* @vite-ignore */ wispUrl)).createWispPool();
    const player = { x: 0, y: 0, z: 0 };
    // `22` §5's worst case: both eruptions and the leap landing, hits on many targets.
    const skills = ["thornline_eruption", "stone_eruption", "leap"];
    const times: number[] = [];
    let drawCalls = 0;
    let live = 0;
    let frame = 0;
    const step = (): void => {
      if (frame % 20 === 0) {
        for (const id of skills) {
          fx.playCast(pool, id, 0, 0, 0, 0, 6, 0);
          fx.playLingerAtCast(pool, id, 0, 0, 0, 0, 6, true, 0);
        }
      }
      for (let h = 0; h < 3; h += 1) {
        fx.playImpact(pool, skills[h]!, frame * 3 + h, (frame % 9) - 4, 0, 4 + h, 0);
      }
      pool.update(1 / 60);
      mesh.update(pool, false, wisps, player);
      drawCalls = Math.max(drawCalls, mesh.drawCalls);
      live = Math.max(live, pool.live);
      frame += 1;
    };
    for (let f = 0; f < 300; f += 1) step();
    // Timed in batches: one frame is below the clock's resolution.
    for (let batch = 0; batch < 40; batch += 1) {
      const t0 = performance.now();
      for (let f = 0; f < 60; f += 1) step();
      times.push((performance.now() - t0) / 60);
    }
    times.sort((a, b) => a - b);
    return { medianCpuMs: times[20]!, p95CpuMs: times[38]!, drawCalls, maxLiveEffects: live };
  });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(resolve(OUT, "r25-5.json"), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
  expect(result.maxLiveEffects).toBeGreaterThan(0);
  expect(result.drawCalls).toBeGreaterThan(0);
});
