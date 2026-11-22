/**
 * `@DeathModel` — the player keeps its class model through death (`R-7.6`, `R-27.13`, `23` §8).
 * The run renderer is driven in the page with the snapshots a run publishes: the class's player
 * row while alive, then the player's death event, then frames whose entity block carries no
 * player row and whose player handle is null, as after the `R-7.6` despawn. The renderer's
 * `stats.playerModel` names the class file it drew on every frame. Writes
 * `artifacts/death-class-model/<class>-dead.png`.
 */

import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/death-class-model",
);

const CLASSES = [
  { file: "archer", lane: "PLAYER_AQUAFIN" },
  { file: "warrior", lane: "PLAYER_THORNBACK" },
] as const;

for (const cls of CLASSES) {
  test(`@DeathModel the ${cls.file} model stays the ${cls.file} after the player dies`, async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>start</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");
    const seen = await page.evaluate(async (laneName) => {
      interface R {
        draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
        impact(info: { cause: number; handle: number; self: boolean }): void;
        readonly stats: { playerModel: string };
      }
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as {
        createRunRenderer(host: HTMLElement): R;
        IMPACT_KIND: { DIED: number };
        MESH_KIND: Record<string, number>;
      };
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const handle = 2 ** 32 + 1;
      const lane = mod.MESH_KIND[laneName]!;
      const base = {
        alpha: 1,
        lockOnHandle: null,
        bosses: [],
        regionIndex: 1,
        mapId: "map_verdant_wilds",
      };
      const alive = (tick: number) => ({
        ...base,
        tick,
        entities: new Float32Array([1, 0, 0, 0, 0, lane, 0]),
        entityHandles: new Float64Array([handle]),
        player: { handle, x: 0, y: 0, z: 0, rotY: Math.PI, grounded: true },
      });
      const despawned = (tick: number) => ({
        ...base,
        tick,
        entities: new Float32Array(0),
        entityHandles: new Float64Array(0),
        player: { handle: 0, x: 0, y: 0, z: 0, rotY: Math.PI, grounded: true },
      });
      const frame = () => new Promise((done) => requestAnimationFrame(done));
      // Alive until the class model has loaded and draws.
      let tick = 0;
      for (; tick < 600 && renderer.stats.playerModel === ""; tick += 1) {
        renderer.draw(alive(tick), 1 / 60, null);
        await frame();
      }
      const before = renderer.stats.playerModel;
      renderer.impact({ cause: mod.IMPACT_KIND.DIED, handle, self: true });
      for (let i = 0; i < 8; i += 1, tick += 1) renderer.draw(alive(tick), 1 / 60, null);
      // The player row is gone: every frame from here is the despawned player.
      const after: string[] = [];
      for (let i = 0; i < 90; i += 1, tick += 1) {
        renderer.draw(despawned(tick), 1 / 60, null);
        after.push(renderer.stats.playerModel);
        await frame();
      }
      return { before, after };
    }, cls.lane);
    expect(seen.before, "the class model drew while alive").toBe(cls.file);
    expect(new Set(seen.after), "every frame after the despawn draws the class model").toEqual(
      new Set([cls.file]),
    );
    mkdirSync(ARTIFACTS, { recursive: true });
    await page.screenshot({ path: resolve(ARTIFACTS, `${cls.file}-dead.png`) });
    assertNoErrors(diagnostics);
  });
}
