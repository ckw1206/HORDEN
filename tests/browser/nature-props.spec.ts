import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@NatureProps` — the imported decorative props of each map in the run renderer
 * (`23` §11, `R-27.8`). The renderer is driven with a synthetic snapshot on each map. Before the
 * `.glb` set loads the code-built props show; once it has, the frame changes. One screenshot per
 * map is written to `artifacts/nature-props/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/nature-props");

interface SceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    dispose(): void;
  };
}

async function blankPage(page: Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>props</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
}

const MAPS = [
  { name: "verdant", mapId: "map_verdant_wilds" },
  { name: "ashen", mapId: "map_ashen_highlands" },
] as const;

for (const map of MAPS) {
  test(`@NatureProps ${map.name} draws its imported props in a run`, async ({ page }) => {
    test.setTimeout(120_000);
    const diagnostics = collectErrors(page);
    await blankPage(page);
    const result = await page.evaluate(
      async ({ mapId }) => {
        const url = "/src/render/scene/index.ts";
        const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
        const host = document.createElement("div");
        host.id = "props-run";
        host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
        document.body.appendChild(host);
        const renderer = mod.createRunRenderer(host);
        const handle = (i: number): number => 2 ** 32 + i + 1;
        const snapshot = (tick: number) => ({
          tick,
          alpha: 1,
          mapId,
          regionIndex: 1,
          entities: Float32Array.from([1, 0, 0, 0, 0, 4, 0, 2, 0, 0, 9, Math.PI, 0, 0]),
          entityHandles: Float64Array.from([handle(0), handle(1)]),
          orbValues: new Float32Array(2),
          player: { handle: handle(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
          telegraphs: Float32Array.from([0, 0, 0, 0, 0]),
          telegraphCount: 0,
          bossIntro: { handle: 0, ticksLeft: 0, ticksTotal: 0 },
        });
        const probe = document.createElement("canvas");
        probe.width = renderer.canvas.width;
        probe.height = renderer.canvas.height;
        const ctx = probe.getContext("2d", { willReadFrequently: true })!;
        const read = (): Uint8ClampedArray => {
          ctx.drawImage(renderer.canvas, 0, 0);
          return ctx.getImageData(0, 0, probe.width, probe.height).data;
        };
        renderer.draw(snapshot(1), 0, null);
        renderer.draw(snapshot(1), 0.016, null);
        const before = read();
        let tick = 2;
        let changed = 0;
        for (let wait = 0; wait < 100 && changed < 2000; wait += 1) {
          await new Promise((r) => setTimeout(r, 100));
          for (let i = 0; i < 6; i += 1) renderer.draw(snapshot(tick++), 0.016, null);
          const now = read();
          changed = 0;
          for (let i = 0; i < now.length; i += 4) {
            if (Math.abs(now[i]! - before[i]!) + Math.abs(now[i + 1]! - before[i + 1]!) > 60)
              changed += 1;
          }
        }
        return { changed };
      },
      { mapId: map.mapId },
    );
    expect(result.changed, "the imported set must replace the first frame").toBeGreaterThan(2000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const shot = resolve(ARTIFACTS, `${map.name}.png`);
    await page.locator("#props-run").screenshot({ path: shot });
    expect(statSync(shot).size).toBeGreaterThan(0);
    assertNoErrors(diagnostics);
  });
}
