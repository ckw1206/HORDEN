import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@WorldPass` — every region of both maps in the run renderer at the gameplay camera, with the
 * draw calls, triangles and CPU frame time of the settled scene (`DECISIONS.md` D-554). The
 * renderer is driven with a synthetic snapshot. `WORLD_TAG` (`BEFORE` or `AFTER`, default
 * `AFTER`) names the files written to `artifacts/world-pass/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/world-pass");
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

/** Where the player stands for each shot: the start, and a spot well inside the arena. */
const SPOTS = [
  { name: "start", x: 0, z: 0 },
  { name: "field", x: -32, z: 24 },
] as const;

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
              entities: Float32Array.from([1, spot.x, 0, spot.z, 0, 4, 0, 2, 0, 0, 9, 0, 0, 0]),
              entityHandles: Float64Array.from([handle(0), handle(1)]),
              orbValues: new Float32Array(2),
              player: { handle: handle(0), x: spot.x, y: 0, z: spot.z, rotY: 0, grounded: true },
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
    expect(Object.keys(metrics).length).toBe(regionCount * SPOTS.length);
    assertNoErrors(diagnostics);
  });
}
