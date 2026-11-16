import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@P4-feedback` — damage numbers and the crit style in the run renderer (R-24.1–R-24.4), and
 * the XP orb tiers (R-24.5).
 *
 * Like `m7-game-render.spec.ts`, this drives `createRunRenderer` alone with synthetic snapshots
 * on an empty document, so the code under test is the renderer the game mounts. A normal hit
 * and a crit of the same amount go through `flashHit`, the renderer's hit entry point. The two
 * targets are drawn as the small lane-0 mark, so almost every pixel that changes between the
 * frame before the hits and the frame after them is a number.
 *
 * Measured in both directions: the frame with numbers differs from the one without on each
 * side; among the changed pixels, the crit side holds crit-coloured ones and the normal side none; the crit's drawn
 * height exceeds the normal number's.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

interface BrowserSceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    flashHit(handle: number, info: { amount: number; wasCrit: boolean; self: boolean }): void;
    setReducedMotion(on: boolean): void;
    dispose(): void;
  };
}

test.describe("[P4] combat feedback", () => {
  test("@P4-feedback a crit and a normal number are both drawn, the crit larger", async ({
    page,
  }) => {
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>feedback</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    const result = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as BrowserSceneModule;
      const host = document.createElement("div");
      host.id = "p4-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      // No rise and no pop: the numbers hold still while the hit flash runs out.
      renderer.setReducedMotion(true);

      interface Row {
        x: number;
        z: number;
        meshKind: number;
        value?: number;
      }
      const LANES = 7;
      const handleOf = (i: number): number => 2 ** 32 + i + 1;
      const snapshot = (tick: number, rows: readonly Row[]) => {
        const entities = new Float32Array(rows.length * LANES);
        const handles = new Float64Array(rows.length);
        const orbValues = new Float32Array(rows.length);
        rows.forEach((r, i) => {
          entities.set([i + 1, r.x, 0, r.z, 0, r.meshKind, 0], i * LANES);
          handles[i] = handleOf(i);
          orbValues[i] = r.value ?? 0;
        });
        return {
          tick,
          alpha: 1,
          entities,
          entityHandles: handles,
          orbValues,
          player: { handle: handleOf(0), x: 0, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
        };
      };

      const rows: Row[] = [
        { x: 0, z: 0, meshKind: 4 },
        { x: 2.2, z: 7, meshKind: 0 }, // normal target, screen left
        { x: -2.2, z: 7, meshKind: 0 }, // crit target, screen right
      ];

      const probe = document.createElement("canvas");
      probe.width = renderer.canvas.width;
      probe.height = renderer.canvas.height;
      const ctx = probe.getContext("2d", { willReadFrequently: true })!;
      const read = (): Uint8ClampedArray => {
        ctx.drawImage(renderer.canvas, 0, 0);
        return ctx.getImageData(0, 0, probe.width, probe.height).data;
      };

      // Settle the camera spring and the spawn pop, then hold the clock.
      renderer.draw(snapshot(1, rows), 0, null);
      renderer.draw(snapshot(1, rows), 1, null);
      renderer.draw(snapshot(1, rows), 0, null);
      const before = read();

      renderer.flashHit(handleOf(1), { amount: 42, wasCrit: false, self: false });
      renderer.flashHit(handleOf(2), { amount: 42, wasCrit: true, self: false });
      renderer.draw(snapshot(2, rows), 0, null);
      // Let the hit flash end (`PRES_HIT_FLASH_S`) while both numbers still live.
      renderer.draw(snapshot(2, rows), 0.2, null);
      const after = read();

      const w = probe.width;
      const h = probe.height;
      const half = w / 2;
      const band = Math.floor(h * 0.45);
      const box = [
        { minY: band, maxY: -1, changed: 0, critPixels: 0 },
        { minY: band, maxY: -1, changed: 0, critPixels: 0 },
      ];
      // The band above the player: the player's idle bob moves its own pixels between the two
      // frames, and it stands below the targets on screen.
      for (let y = 0; y < band; y += 1) {
        for (let x = 0; x < w; x += 1) {
          const i = (y * w + x) * 4;
          const r = after[i]!;
          const g = after[i + 1]!;
          const b = after[i + 2]!;
          const side = box[x < half ? 0 : 1]!;
          const moved =
            Math.abs(r - before[i]!) + Math.abs(g - before[i + 1]!) + Math.abs(b - before[i + 2]!);
          if (moved > 60) {
            side.changed += 1;
            if (r > 225 && g > 105 && g < 175 && b < 90) side.critPixels += 1;
            if (y < side.minY) side.minY = y;
            if (y > side.maxY) side.maxY = y;
          }
        }
      }
      return {
        normal: { ...box[0]!, height: box[0]!.maxY - box[0]!.minY + 1 },
        crit: { ...box[1]!, height: box[1]!.maxY - box[1]!.minY + 1 },
      };
    });

    mkdirSync(ARTIFACTS, { recursive: true });
    const critPng = resolve(ARTIFACTS, "P4-crit.png");
    await page.locator("#p4-host").screenshot({ path: critPng });
    expect(statSync(critPng).size).toBeGreaterThan(0);

    expect(result.normal.changed, "the normal number must draw").toBeGreaterThan(50);
    expect(result.crit.changed, "the crit number must draw").toBeGreaterThan(50);
    expect(result.crit.critPixels, "the crit is drawn in the crit colour").toBeGreaterThan(50);
    expect(result.normal.critPixels, "the normal number is not crit-coloured").toBe(0);
    expect(result.crit.height, "the crit is taller than the normal number").toBeGreaterThan(
      result.normal.height * 1.3,
    );

    // R-24.5: three XP orbs, one per tier, for the visual record.
    await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as BrowserSceneModule;
      document.getElementById("p4-host")!.remove();
      const host = document.createElement("div");
      host.id = "p4-orbs";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const values = [0, 1, 10, 50];
      const entities = new Float32Array(values.length * 7);
      const handles = new Float64Array(values.length);
      values.forEach((_value, i) => {
        entities.set(
          [i + 1, i === 0 ? 0 : (i - 2) * 1.2, 0, i === 0 ? 0 : 4, 0, i === 0 ? 4 : 5, 0],
          i * 7,
        );
        handles[i] = 2 ** 32 + i + 1;
      });
      const snap = {
        tick: 1,
        alpha: 1,
        entities,
        entityHandles: handles,
        orbValues: new Float32Array(values),
        player: { handle: 2 ** 32 + 1, x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
      };
      renderer.draw(snap, 0, null);
      renderer.draw(snap, 1, null);
      renderer.draw(snap, 0, null);
    });
    const orbsPng = resolve(ARTIFACTS, "P4-orbs.png");
    await page.locator("#p4-orbs").screenshot({ path: orbsPng });
    expect(statSync(orbsPng).size).toBeGreaterThan(0);

    assertNoErrors(diagnostics);
  });
});
