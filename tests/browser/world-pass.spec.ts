import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PERF_TIERS } from "../../src/render/scene/scene-config";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@WorldPass` — every region of both maps in the run renderer at the gameplay camera, with the
 * draw calls, triangles and CPU frame time of the settled scene (`DECISIONS.md` D-554). The
 * renderer is driven with a synthetic snapshot. `WORLD_TAG` (`BEFORE` or `AFTER`, default
 * `AFTER`) names the files written to `artifacts/world-pass/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/world-pass");
/** `13` §7.1 High: the draw-call budget (the rulebook has no constant for it, only the table). */
const HIGH_DRAW_CALLS = 150;
const TAG = process.env.WORLD_TAG ?? "AFTER";

interface SceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    dispose(): void;
  };
}

const MAPS = [
  { name: "verdant", mapId: "map_verdant_wilds" },
  { name: "ashen", mapId: "map_ashen_highlands" },
] as const;

/**
 * Where the player stands for each shot: the start, and a corner of the arena, where decoration
 * beyond the render distance is culled (`13` §7.5), so the two views draw different counts.
 */
const SPOTS: readonly { name: string; x: number; z: number; y?: number; region?: number }[] = [
  { name: "start", x: 0, z: 0 },
  { name: "corner", x: -60, z: 60 },
  // On the terrain of the 240 m arenas (D-672): on the rise before a Verdant hill.
  { name: "hills", x: 72, z: 90, y: 1.75 },
  // Beside a Verdant pond (water and shallows).
  { name: "pond", x: -84, z: 46 },
  // The Rootheart Sanctum (Verdant region 3) is a bowl: a hill on its west rim (D-675).
  { name: "bowl", x: -36, z: 20, y: 2, region: 3 },
];

async function blankPage(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>world</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
}

interface Measure {
  calls: number;
  triangles: number;
  frameMs: number;
}

for (const map of MAPS) {
  test(`@WorldPass ${map.name} regions at gameplay distance`, async ({ page }) => {
    test.setTimeout(240_000);
    const diagnostics = collectErrors(page);
    await blankPage(page);
    await page.evaluate(() => {
      const w = window as unknown as { __wp: { calls: number; tris: number } };
      w.__wp = { calls: 0, tris: 0 };
      const proto = WebGL2RenderingContext.prototype as unknown as Record<string, unknown>;
      const tri = (mode: number, count: number, inst: number): number =>
        mode === 4 ? (count / 3) * inst : 0;
      const wrap = (name: string, f: (a: number[]) => number): void => {
        const orig = proto[name] as (...a: number[]) => void;
        proto[name] = function (this: unknown, ...a: number[]) {
          w.__wp.calls += 1;
          w.__wp.tris += f(a);
          return orig.apply(this, a);
        };
      };
      wrap("drawElements", (a) => tri(a[0]!, a[1]!, 1));
      wrap("drawElementsInstanced", (a) => tri(a[0]!, a[1]!, a[4]!));
      wrap("drawArrays", (a) => tri(a[0]!, a[2]!, 1));
      wrap("drawArraysInstanced", (a) => tri(a[0]!, a[2]!, a[3]!));
    });
    mkdirSync(ARTIFACTS, { recursive: true });
    const metrics: Record<string, Measure> = {};
    const regionCount = 3;
    for (let region = 1; region <= regionCount; region += 1) {
      for (const spot of SPOTS) {
        if (spot.region !== undefined && spot.region !== region) continue;
        const result = await page.evaluate(
          async ({ mapId, region, spot }) => {
            const url = "/src/render/scene/index.ts";
            const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
            const host = document.createElement("div");
            host.id = "world-run";
            host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
            document.body.appendChild(host);
            const renderer = mod.createRunRenderer(host);
            const handle = (i: number): number => 2 ** 32 + i + 1;
            const snapshot = (tick: number) => ({
              tick,
              alpha: 1,
              mapId,
              regionIndex: region,
              entities: Float32Array.from([
                1,
                spot.x,
                spot.y ?? 0,
                spot.z,
                0,
                4,
                0,
                2,
                0,
                0,
                9,
                0,
                0,
                0,
              ]),
              entityHandles: Float64Array.from([handle(0), handle(1)]),
              orbValues: new Float32Array(2),
              player: {
                handle: handle(0),
                x: spot.x,
                y: spot.y ?? 0,
                z: spot.z,
                rotY: 0,
                grounded: true,
              },
              lockOnHandle: null,
              bosses: [],
              telegraphs: Float32Array.from([0, 0, 0, 0, 0]),
              telegraphCount: 0,
              bossIntro: { handle: 0, ticksLeft: 0, ticksTotal: 0 },
            });
            const w = window as unknown as { __wp: { calls: number; tris: number } };
            let tick = 1;
            // Let the imported set load: the draw-call count stops changing.
            let last = -1;
            let stable = 0;
            for (let wait = 0; wait < 150 && stable < 8; wait += 1) {
              await new Promise((r) => setTimeout(r, 100));
              w.__wp.calls = 0;
              renderer.draw(snapshot(tick++), 0.016, null);
              stable = w.__wp.calls === last ? stable + 1 : 0;
              last = w.__wp.calls;
            }
            const frames = 30;
            w.__wp.calls = 0;
            w.__wp.tris = 0;
            const t0 = performance.now();
            for (let i = 0; i < frames; i += 1) renderer.draw(snapshot(tick++), 0.016, null);
            const frameMs = (performance.now() - t0) / frames;
            const measured = {
              calls: w.__wp.calls / frames,
              triangles: w.__wp.tris / frames,
              frameMs,
            };
            renderer.draw(snapshot(tick++), 0.016, null);
            const copy = document.createElement("canvas");
            copy.width = renderer.canvas.width;
            copy.height = renderer.canvas.height;
            copy.getContext("2d")!.drawImage(renderer.canvas, 0, 0);
            const png = copy.toDataURL("image/png");
            renderer.dispose();
            return { ...measured, png };
          },
          { mapId: map.mapId, region, spot },
        );
        const { png, ...numbers } = result;
        metrics[`region${region}-${spot.name}`] = numbers;
        writeFileSync(
          resolve(ARTIFACTS, `${TAG}-${map.name}-r${region}-${spot.name}.png`),
          Buffer.from(png.slice(png.indexOf(",") + 1), "base64"),
        );
        await page.evaluate(() => {
          const host = document.getElementById("world-run");
          host?.remove();
        });
      }
    }
    writeFileSync(
      resolve(ARTIFACTS, `${TAG}-${map.name}-metrics.json`),
      JSON.stringify(metrics, null, 2),
    );
    expect(Object.keys(metrics).length).toBe(
      regionCount * SPOTS.filter((s) => s.region === undefined).length +
        SPOTS.filter((s) => s.region !== undefined).length,
    );
    // `13` §7.1 and §7.2, High tier: the scene stays inside the draw-call and triangle budgets.
    const high = PERF_TIERS.high;
    for (const [view, m] of Object.entries(metrics)) {
      expect(m.calls, `${view} draw calls`).toBeLessThanOrEqual(HIGH_DRAW_CALLS);
      expect(m.triangles, `${view} triangles`).toBeLessThanOrEqual(high.triangleBudget);
    }
    // The corner is far enough from the far side of the arena that the render-distance cull bites.
    for (let region = 1; region <= regionCount; region += 1) {
      expect(metrics[`region${region}-corner`]!.triangles, `region ${region}`).toBeLessThan(
        metrics[`region${region}-start`]!.triangles,
      );
    }
    assertNoErrors(diagnostics);
  });
}

/**
 * `R-30.5`: a telegraph is gameplay information, so ground cover never hides it. A circle telegraph
 * is staged on the densest grass of Verdant Wilds and drawn twice: as the renderer draws it, and
 * with every depth write forced on, so decoration hides what it stands on (the decal then loses
 * the pixels a tuft covers). Both pictures are written to
 * `artifacts/world-pass/`, and the decal must change clearly more pixels in the first.
 */
test("@WorldPass a telegraph over the densest grass is not hidden by it", async ({ page }) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await blankPage(page);
  const result = await page.evaluate(async () => {
    const mapsUrl = "/src/content/maps/index.ts";
    const maps = (await import(
      /* @vite-ignore */ mapsUrl
    )) as typeof import("../../src/content/maps");
    const sceneUrl = "/src/render/scene/index.ts";
    const mod = (await import(/* @vite-ignore */ sceneUrl)) as {
      createRunRenderer(host: HTMLElement): {
        readonly canvas: HTMLCanvasElement;
        draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
        dispose(): void;
      };
    };
    const map = maps.requireMap("map_verdant_wilds");
    const kinds = maps.MAP_PROP_SETS["map_verdant_wilds"]!.kinds;
    const grass = kinds.findIndex((k) => k.id === "verdant_grass");
    const tufts = maps.decorPropInstances(map).filter((d) => d.kindIndex === grass);
    const REACH = 4;
    // the circle centre with the most grass inside it, kept well inside the arena
    let best = { x: 0, z: 0, n: -1 };
    for (let x = -50; x <= 50; x += 1) {
      for (let z = -30; z <= 50; z += 1) {
        let n = 0;
        for (const t of tufts) if (Math.hypot(t.x - x, t.z - z) <= REACH) n += 1;
        if (n > best.n) best = { x, z, n };
      }
    }
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    const handleOf = (i: number): number => 2 ** 32 + i + 1;
    const LANES = 7;
    const SPAN = 40;
    const snapshot = (tick: number, attack: boolean) => {
      const entities = new Float32Array(2 * LANES);
      entities.set([1, best.x, 0, best.z - 9, 0, 4, 0], 0);
      entities.set([3, best.x, 0, best.z, Math.PI, 1, 0], LANES);
      const rows = new Float32Array(8);
      rows.set([1, tick - SPAN, tick, best.x, best.z, Math.PI, REACH, 0], 0);
      return {
        tick,
        alpha: 0,
        mapId: "map_verdant_wilds",
        regionIndex: 1,
        entities,
        entityHandles: Float64Array.from([handleOf(0), handleOf(1)]),
        player: { handle: handleOf(0), x: best.x, y: 0, z: best.z - 9, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
        attackRows: rows,
        attackKeys: ["tlg_melee_slam"],
        attackCount: attack ? 1 : 0,
      };
    };
    let tick = 100;
    // the imported set loads on its own; wait until the draw-call count stops changing
    const calls = { n: 0 };
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, unknown>;
    for (const name of ["drawElements", "drawElementsInstanced"]) {
      const orig = proto[name] as (...a: number[]) => void;
      proto[name] = function (this: unknown, ...a: number[]) {
        calls.n += 1;
        return orig.apply(this, a);
      };
    }
    let last = -1;
    let stable = 0;
    for (let wait = 0; wait < 150 && stable < 8; wait += 1) {
      await new Promise((r) => setTimeout(r, 100));
      calls.n = 0;
      renderer.draw(snapshot(tick++, false), 0.016, null);
      stable = calls.n === last ? stable + 1 : 0;
      last = calls.n;
    }
    const scratch = document.createElement("canvas");
    scratch.width = 1280;
    scratch.height = 720;
    const ctx = scratch.getContext("2d", { willReadFrequently: true })!;
    const shoot = (attack: boolean): Uint8ClampedArray => {
      for (let i = 0; i < 12; i += 1) renderer.draw(snapshot(tick++, attack), 1 / 60, null);
      ctx.drawImage(renderer.canvas, 0, 0, 1280, 720);
      return ctx.getImageData(0, 0, 1280, 720).data;
    };
    const png = (): string => scratch.toDataURL("image/png");
    const changedPixels = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
      let n = 0;
      for (let i = 0; i < a.length; i += 4) {
        const d =
          Math.abs(a[i]! - b[i]!) +
          Math.abs(a[i + 1]! - b[i + 1]!) +
          Math.abs(a[i + 2]! - b[i + 2]!);
        if (d > 60) n += 1;
      }
      return n;
    };
    const bare = shoot(false);
    const withTelegraph = shoot(true);
    const afterPng = png();
    const after = changedPixels(bare, withTelegraph);
    // the same two frames with every depth write on: decoration hides what it stands on
    const depthMask = proto["depthMask"] as (flag: boolean) => void;
    proto["depthMask"] = function (this: unknown) {
      return depthMask.call(this, true);
    };
    const bareForced = shoot(false);
    const forced = shoot(true);
    const beforePng = png();
    proto["depthMask"] = depthMask;
    const before = changedPixels(bareForced, forced);
    renderer.dispose();
    return { grass: best.n, after, before, afterPng, beforePng };
  });
  mkdirSync(ARTIFACTS, { recursive: true });
  for (const [tag, png] of [
    ["BEFORE", result.beforePng],
    ["AFTER", result.afterPng],
  ] as const) {
    writeFileSync(
      resolve(ARTIFACTS, `${tag}-telegraph-over-densest-grass.png`),
      Buffer.from(png.slice(png.indexOf(",") + 1), "base64"),
    );
  }
  writeFileSync(
    resolve(ARTIFACTS, "telegraph-over-densest-grass.json"),
    JSON.stringify(
      {
        tuftsUnderTheDecal: result.grass,
        changedPixelsBefore: result.before,
        changedPixelsAfter: result.after,
      },
      null,
      2,
    ),
  );
  expect(result.grass, "the telegraph stands on dense grass").toBeGreaterThanOrEqual(6);
  expect(result.after, "the decal draws over the grass").toBeGreaterThan(result.before * 1.05);
  assertNoErrors(diagnostics);
});

/**
 * `R-30.5`: a bush is volumetric decoration, so it keeps its depth writes and resolves its own
 * faces by depth (a back leaf never paints over a front one). A close-up of the bush nearest the
 * arena centre is written to `artifacts/world-pass/${TAG}-bush-closeup.png`; the material-level
 * guard is `tests/unit/render/scene/nature-props.test.ts`.
 */
test("@WorldPass a bush close-up is written for the depth ruling", async ({ page }) => {
  test.setTimeout(120_000);
  const diagnostics = collectErrors(page);
  await blankPage(page);
  const result = await page.evaluate(async () => {
    const mapsUrl = "/src/content/maps/index.ts";
    const maps = (await import(
      /* @vite-ignore */ mapsUrl
    )) as typeof import("../../src/content/maps");
    const sceneUrl = "/src/render/scene/index.ts";
    const mod = (await import(/* @vite-ignore */ sceneUrl)) as {
      createRunRenderer(host: HTMLElement): {
        readonly canvas: HTMLCanvasElement;
        draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
        dispose(): void;
      };
    };
    const map = maps.requireMap("map_verdant_wilds");
    const kinds = maps.MAP_PROP_SETS["map_verdant_wilds"]!.kinds;
    const bushKind = kinds.findIndex((k) => k.id === "verdant_bush");
    const bushes = maps.decorPropInstances(map).filter((d) => d.kindIndex === bushKind);
    let bush = bushes[0]!;
    for (const b of bushes) {
      if (Math.hypot(b.x, b.z - 6) < Math.hypot(bush.x, bush.z - 6)) bush = b;
    }
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
    document.body.appendChild(host);
    const renderer = mod.createRunRenderer(host);
    const handleOf = (i: number): number => 2 ** 32 + i + 1;
    const px = bush.x;
    const pz = bush.z - 3;
    const snapshot = (tick: number) => ({
      tick,
      alpha: 0,
      mapId: "map_verdant_wilds",
      regionIndex: 1,
      entities: Float32Array.from([1, px, 0, pz, 0, 4, 0]),
      entityHandles: Float64Array.from([handleOf(0)]),
      player: { handle: handleOf(0), x: px, y: 0, z: pz, rotY: 0, grounded: true },
      lockOnHandle: null,
      bosses: [],
      attackRows: new Float32Array(8),
      attackKeys: [],
      attackCount: 0,
    });
    let tick = 100;
    const calls = { n: 0 };
    const proto = WebGL2RenderingContext.prototype as unknown as Record<string, unknown>;
    for (const name of ["drawElements", "drawElementsInstanced"]) {
      const orig = proto[name] as (...a: number[]) => void;
      proto[name] = function (this: unknown, ...a: number[]) {
        calls.n += 1;
        return orig.apply(this, a);
      };
    }
    let last = -1;
    let stable = 0;
    for (let wait = 0; wait < 150 && stable < 8; wait += 1) {
      await new Promise((r) => setTimeout(r, 100));
      calls.n = 0;
      renderer.draw(snapshot(tick++), 0.016, null);
      stable = calls.n === last ? stable + 1 : 0;
      last = calls.n;
    }
    for (let i = 0; i < 12; i += 1) renderer.draw(snapshot(tick++), 1 / 60, null);
    const scratch = document.createElement("canvas");
    scratch.width = 1280;
    scratch.height = 720;
    scratch.getContext("2d")!.drawImage(renderer.canvas, 0, 0, 1280, 720);
    const png = scratch.toDataURL("image/png");
    renderer.dispose();
    return { png };
  });
  mkdirSync(ARTIFACTS, { recursive: true });
  writeFileSync(
    resolve(ARTIFACTS, `${TAG}-bush-closeup.png`),
    Buffer.from(result.png.slice(result.png.indexOf(",") + 1), "base64"),
  );
  assertNoErrors(diagnostics);
});
