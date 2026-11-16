import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@B4-loot` — the loot pickups in the run renderer (R-24.7, R-24.9; `09` §15.3).
 *
 * Like `p4-feedback.spec.ts`, this drives `createRunRenderer` alone with synthetic snapshots, so
 * the code under test is the renderer the game mounts. For each loot lane one pickup is drawn on
 * its own, reduced motion on so nothing moves, against a baseline frame without it; the rows of
 * pixels that changed give the drawn height. Measured in both directions: a beam lane draws
 * taller than a lane without one, the three beams rank by their rule heights, and gold's three
 * tiers rank by size. One frame holding every lane is saved as the visual record.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

interface BrowserSceneModule {
  MESH_KIND: Record<string, number>;
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    setReducedMotion(on: boolean): void;
    dispose(): void;
  };
}

test.describe("[B4] loot pickups", () => {
  test("@B4-loot beams rank by rarity and gold ranks by tier", async ({ page }) => {
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>loot</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    const result = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as BrowserSceneModule;
      const k = (name: string): number => {
        const v = mod.MESH_KIND[name];
        if (v === undefined) throw new Error(`no mesh kind ${name}`);
        return v;
      };
      const host = document.createElement("div");
      host.id = "b4-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      renderer.setReducedMotion(true);

      const LANES = 7;
      const PLAYER = 2 ** 32 + 1;
      /** Pickup rows carry the handle `slot = lane base + index`, as the sim publishes them. */
      const LOOT_SLOT_BASE = (1 << 20) + 2048;
      const snapshot = (tick: number, lanes: readonly { kind: number; x: number }[]) => {
        const entities = new Float32Array((lanes.length + 1) * LANES);
        const handles = new Float64Array(lanes.length + 1);
        entities.set([1, 0, 0, 0, 0, k("PLAYER"), 0], 0);
        handles[0] = PLAYER;
        lanes.forEach((l, i) => {
          const slot = LOOT_SLOT_BASE + i;
          entities.set([slot, l.x, 0, 6, 0, l.kind, 0], (i + 1) * LANES);
          handles[i + 1] = slot;
        });
        return {
          tick,
          alpha: 1,
          entities,
          entityHandles: handles,
          orbValues: new Float32Array(lanes.length + 1),
          player: { handle: PLAYER, x: 0, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
        };
      };

      const probe = document.createElement("canvas");
      probe.width = renderer.canvas.width;
      probe.height = renderer.canvas.height;
      const ctx = probe.getContext("2d", { willReadFrequently: true })!;
      const read = (): Uint8ClampedArray => {
        ctx.drawImage(renderer.canvas, 0, 0);
        return ctx.getImageData(0, 0, probe.width, probe.height).data;
      };
      const settle = (tick: number, lanes: readonly { kind: number; x: number }[]): void => {
        // Settle the camera spring and the spawn pop, then hold the clock.
        renderer.draw(snapshot(tick, lanes), 0, null);
        renderer.draw(snapshot(tick, lanes), 1, null);
        renderer.draw(snapshot(tick, lanes), 0, null);
      };

      settle(1, []);
      const baseline = read();
      const w = probe.width;
      const h = probe.height;
      // The pickup stands centred on screen above the player, whose own idle motion is below this band.
      const drawnHeight = (kind: number, tick: number): number => {
        settle(tick, [{ kind, x: 0 }]);
        const frame = read();
        let minY = h;
        let maxY = -1;
        for (let y = 0; y < Math.floor(h * 0.44); y += 1) {
          for (let x = Math.floor(w * 0.35); x < Math.floor(w * 0.65); x += 1) {
            const i = (y * w + x) * 4;
            const moved =
              Math.abs(frame[i]! - baseline[i]!) +
              Math.abs(frame[i + 1]! - baseline[i + 1]!) +
              Math.abs(frame[i + 2]! - baseline[i + 2]!);
            if (moved > 40) {
              if (y < minY) minY = y;
              if (y > maxY) maxY = y;
            }
          }
        }
        return maxY < 0 ? 0 : maxY - minY + 1;
      };

      const heights = {
        common: drawnHeight(k("LOOT_GEAR_COMMON"), 2),
        rare: drawnHeight(k("LOOT_GEAR_RARE"), 3),
        epic: drawnHeight(k("LOOT_GEAR_EPIC"), 4),
        ultimate: drawnHeight(k("LOOT_GEAR_ULTIMATE"), 5),
        coin: drawnHeight(k("GOLD_COIN"), 6),
        pouch: drawnHeight(k("GOLD_POUCH"), 7),
        heap: drawnHeight(k("GOLD_HEAP"), 8),
      };

      // The visual record: every lane in one row.
      const every = [
        k("LOOT_GEAR_COMMON"),
        k("LOOT_GEAR_RARE"),
        k("LOOT_GEAR_EPIC"),
        k("LOOT_GEAR_ULTIMATE"),
        k("LOOT_EMBER_SHARD"),
        k("LOOT_AETHER_CORE"),
        k("GOLD_COIN"),
        k("GOLD_POUCH"),
        k("GOLD_HEAP"),
      ].map((kind, i) => ({ kind, x: (i - 4) * 1.6 }));
      settle(9, every);
      return heights;
    });

    mkdirSync(ARTIFACTS, { recursive: true });
    const png = resolve(ARTIFACTS, "B4-loot.png");
    await page.locator("#b4-host").screenshot({ path: png });
    expect(statSync(png).size).toBeGreaterThan(0);

    expect(result.common, "a common item draws").toBeGreaterThan(5);
    expect(result.rare, "a rare beam is taller than the common item").toBeGreaterThan(
      result.common * 1.5,
    );
    expect(result.epic, "an epic beam is taller than a rare one").toBeGreaterThan(result.rare + 5);
    expect(result.ultimate, "an ultimate beam is taller than an epic one").toBeGreaterThan(
      result.epic + 5,
    );
    expect(result.coin, "a coin draws").toBeGreaterThan(2);
    expect(result.pouch, "a pouch is taller than a coin").toBeGreaterThan(result.coin);
    expect(result.heap, "a heap is taller than a pouch").toBeGreaterThan(result.pouch);

    assertNoErrors(diagnostics);
  });
});
