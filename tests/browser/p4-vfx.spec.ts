import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@P4-vfx` — the skill effects (`22` §6, R-25.1).
 *
 * The gallery lab plays every registered set in its own grid cell. The spec crops each cell at
 * its impact time, downsamples it to 8 x 8 and asserts three things: the grid has exactly one
 * cell per registered set plus the empty one, every set's cell differs from the empty cell (a
 * blank or unrendered set fails), and no two cells are identical. Then one in-run screenshot per
 * class: the run renderer is driven with synthetic snapshots and every skill of the class cued
 * through `skillCast` / `flashHit`, the entry points the app's event sink calls.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

/** Sum of absolute differences of two 8 x 8 RGB samples. */
const distance = (a: number[], b: number[]): number =>
  a.reduce((sum, v, i) => sum + Math.abs(v - b[i]!), 0);

const CLASS_SKILLS: Record<string, string[]> = {
  archer: ["swiftshot", "tide_lance", "umbral_darts", "umbral_tempest", "quickening_gale"],
  mage: ["ember_mote", "cinder_bolt", "frost_shard", "voltaic_arc", "flame_nova", "pyre_cataclysm"],
  warrior: ["cleave", "bramble_sweep", "stone_eruption", "sundering_arc", "root_network"],
};

interface GalleryModule {
  createVfxGallery(host: HTMLElement): {
    cells: { setId: string }[];
    seek(t: number): void;
    sampleCells(): number[][];
  };
}

interface SceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    flashHit(handle: number, info: Record<string, unknown>): void;
    skillCast(info: Record<string, unknown>): void;
    dispose(): void;
  };
}

async function blankPage(page: import("@playwright/test").Page): Promise<void> {
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.route("**/", (route) => {
    void route.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>vfx</title><body style='margin:0;background:#0d0f17'>",
    });
  });
  await page.goto("/");
}

test.describe("[P4] skill effects", () => {
  test("@P4-vfx the gallery draws one distinct cell per set", async ({ page }) => {
    const diagnostics = collectErrors(page);
    await blankPage(page);
    const result = await page.evaluate(async () => {
      const url = "/src/app/dev/vfx-gallery.ts";
      const mod = (await import(/* @vite-ignore */ url)) as GalleryModule;
      const host = document.createElement("div");
      host.id = "p4-vfx-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const gallery = mod.createVfxGallery(host);
      return { ids: gallery.cells.map((c) => c.setId), samples: gallery.sampleCells() };
    });

    // The record: the whole grid mid-play.
    await page.evaluate(async () => {
      const url = "/src/app/dev/vfx-gallery.ts";
      const mod = (await import(/* @vite-ignore */ url)) as GalleryModule;
      document.getElementById("p4-vfx-host")!.remove();
      const host = document.createElement("div");
      host.id = "p4-vfx-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      mod.createVfxGallery(host).seek(0.32);
    });
    mkdirSync(ARTIFACTS, { recursive: true });
    const png = resolve(ARTIFACTS, "P4-vfx-gallery.png");
    await page.locator("#p4-vfx-host").screenshot({ path: png });
    expect(statSync(png).size).toBeGreaterThan(0);
    const empty = result.samples[result.samples.length - 1]!;
    expect(result.ids[result.ids.length - 1], "the last cell is the empty one").toBe("");
    // One cell per registered set (21 on this branch's base) plus the empty cell.
    expect(result.ids.length - 1).toBe(new Set(result.ids.slice(0, -1)).size);
    expect(result.ids.slice(0, -1).every((id) => id.startsWith("vfx_"))).toBe(true);

    for (let i = 0; i < result.ids.length - 1; i += 1) {
      expect(
        distance(result.samples[i]!, empty),
        `${result.ids[i]} differs from an empty cell`,
      ).toBeGreaterThan(12);
    }
    for (let i = 0; i < result.ids.length - 1; i += 1) {
      for (let j = i + 1; j < result.ids.length - 1; j += 1) {
        expect(
          distance(result.samples[i]!, result.samples[j]!),
          `${result.ids[i]} vs ${result.ids[j]}`,
        ).toBeGreaterThan(4);
      }
    }

    assertNoErrors(diagnostics);
  });

  for (const [cls, skills] of Object.entries(CLASS_SKILLS)) {
    test(`@P4-vfx in-run effects of the ${cls}`, async ({ page }) => {
      const diagnostics = collectErrors(page);
      await blankPage(page);
      const changed = await page.evaluate(
        async ({ skills: ids }) => {
          const url = "/src/render/scene/index.ts";
          const mod = (await import(/* @vite-ignore */ url)) as SceneModule;
          const host = document.createElement("div");
          host.id = "p4-vfx-run";
          host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
          document.body.appendChild(host);
          const renderer = mod.createRunRenderer(host);
          const handleOf = (i: number): number => 2 ** 32 + i + 1;
          const xs = [-3, -1.5, 0, 1.5, 3];
          const entities = new Float32Array((xs.length + 1) * 7);
          const handles = new Float64Array(xs.length + 1);
          entities.set([1, 0, 0, 0, 0, 4, 0], 0);
          handles[0] = handleOf(0);
          xs.forEach((x, i) => {
            entities.set([i + 2, x, 0, 6 + (i % 2), 0, 0, 0], (i + 1) * 7);
            handles[i + 1] = handleOf(i + 1);
          });
          const snapshot = (tick: number) => ({
            tick,
            alpha: 1,
            entities,
            entityHandles: handles,
            orbValues: new Float32Array(xs.length + 1),
            player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
            lockOnHandle: null,
            bosses: [],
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
          renderer.draw(snapshot(1), 1, null);
          renderer.draw(snapshot(1), 0, null);
          const before = read();
          ids.forEach((skillId, i) => {
            const target = handleOf(1 + (i % xs.length));
            renderer.skillCast({ skillId, x: 0, y: 0, z: 0.5, targetHandle: target });
            renderer.flashHit(target, {
              amount: 10 + i,
              wasCrit: i === 1,
              self: false,
              evaded: false,
              element: "Fire",
              abilityId: skillId,
            });
          });
          renderer.draw(snapshot(2), 0, null);
          renderer.draw(snapshot(2), 0.08, null);
          const after = read();
          let n = 0;
          for (let i = 0; i < after.length; i += 4) {
            const d =
              Math.abs(after[i]! - before[i]!) +
              Math.abs(after[i + 1]! - before[i + 1]!) +
              Math.abs(after[i + 2]! - before[i + 2]!);
            if (d > 60) n += 1;
          }
          return n;
        },
        { skills },
      );
      expect(changed, `the ${cls}'s skills must draw`).toBeGreaterThan(400);
      mkdirSync(ARTIFACTS, { recursive: true });
      const png = resolve(ARTIFACTS, `P4-vfx-${cls}.png`);
      await page.locator("#p4-vfx-run").screenshot({ path: png });
      expect(statSync(png).size).toBeGreaterThan(0);
      assertNoErrors(diagnostics);
    });
  }
});
