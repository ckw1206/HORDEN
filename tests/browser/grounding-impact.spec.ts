import { test, expect } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";

/**
 * `@P28-grounding` — the grounding and impact layer in the real run renderer (`01` §28).
 *
 * Like `p4-feedback.spec.ts`, this drives `createRunRenderer` alone with synthetic snapshots, so
 * the code under test is the renderer the game mounts. It reads the renderer's own counters
 * (`RunRenderer.stats`) rather than pixels, and keeps one screenshot of a fight as evidence:
 *
 * - R-28.1: every drawn actor has a blob shadow disc, one per player and enemy row, and a jump
 *   keeps the player's disc on the ground.
 * - R-28.2, R-28.3: a death starts a ghost and a puff, the ghost is drawn after the enemy has
 *   left the snapshot, and it is gone after `DEATH_GHOST_S`.
 * - R-28.4: an ultimate puts an impulse in the shake controller, and reduced motion does not.
 * - R-28.8: a critical kill holds the picture for a few frames.
 *
 * Artifact: `artifacts/browser/P28-fight.png` (the directory is gitignored).
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");

interface Stats {
  shadows: number;
  ghosts: number;
  ghostsSpawned: number;
  puffs: number;
  shakeImpulses: number;
  heldFrames: number;
}
interface Renderer {
  readonly canvas: HTMLCanvasElement;
  readonly stats: Stats;
  draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
  flashHit(handle: number, info: Record<string, unknown>): void;
  impact(info: { cause: number; handle: number; self: boolean }): void;
  setReducedMotion(on: boolean): void;
  dispose(): void;
}
interface SceneModule {
  createRunRenderer(host: HTMLElement): Renderer;
  IMPACT_KIND: { DIED: number; ULTIMATE: number };
}

test.describe("[P28] grounding and impact", () => {
  test("@P28-grounding shadows draw under every actor, a death plays a ghost and a puff, a fight is captured", async ({
    page,
  }) => {
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>grounding</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    // Step 1: mount, draw the pack, jump, shake, and kill three of the pack. The renderer stays on
    // `window` so the next step can carry on from the same frame.
    const first = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as SceneModule;
      const host = document.createElement("div");
      host.id = "p28-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);

      interface Row {
        id: number;
        x: number;
        z: number;
        meshKind: number;
      }
      const LANES = 7;
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      const snapshot = (tick: number, rows: readonly Row[], playerY = 0, grounded = true) => {
        const entities = new Float32Array(rows.length * LANES);
        const handles = new Float64Array(rows.length);
        rows.forEach((r, i) => {
          entities.set([r.id + 1, r.x, 0, r.z, Math.PI, r.meshKind, 0], i * LANES);
          handles[i] = handleOf(r.id);
        });
        return {
          tick,
          alpha: 1,
          entities,
          entityHandles: handles,
          player: { handle: handleOf(0), x: 0, y: playerY, z: 0, rotY: 0, grounded },
          lockOnHandle: null,
          bosses: [],
        };
      };

      // The player (id 0) and a pack in front of it: a grid of three enemy lanes.
      const kinds = [1, 7, 8];
      const rows: Row[] = [{ id: 0, x: 0, z: 0, meshKind: 4 }];
      for (let i = 0; i < 18; i += 1) {
        rows.push({
          id: i + 1,
          x: ((i % 6) - 2.5) * 2.2,
          z: 3.5 + Math.floor(i / 6) * 2.6,
          meshKind: kinds[i % 3]!,
        });
      }
      const dying = [3, 4, 9];
      const survivors = rows.filter((r) => !dying.includes(r.id));

      renderer.draw(snapshot(1, rows), 0, null);
      renderer.draw(snapshot(1, rows), 1, null);
      renderer.draw(snapshot(1, rows), 0.05, null);
      const grounded = renderer.stats.shadows;
      // The effect sprites come from an atlas image the browser loads on its own.
      await new Promise((done) => setTimeout(done, 3000));

      // A jump keeps every disc (the player's stays on the ground).
      renderer.draw(snapshot(2, rows, 1.8, false), 0.016, null);
      const jumping = renderer.stats.shadows;
      renderer.draw(snapshot(3, rows), 0.016, null);

      // Reduced motion: an ultimate shakes nothing; with it off, it shakes.
      renderer.setReducedMotion(true);
      renderer.impact({ cause: mod.IMPACT_KIND.ULTIMATE, handle: handleOf(0), self: true });
      renderer.draw(snapshot(3, rows), 0.016, null);
      const reduced = renderer.stats.shakeImpulses;
      renderer.setReducedMotion(false);
      renderer.impact({ cause: mod.IMPACT_KIND.ULTIMATE, handle: handleOf(0), self: true });
      renderer.draw(snapshot(3, rows), 0.016, null);
      const shaken = renderer.stats.shakeImpulses;
      const heldBefore = renderer.stats.heldFrames;

      // Three enemies die and leave the snapshot; one of them to a critical hit.
      renderer.flashHit(handleOf(3), { amount: 88, wasCrit: true, self: false, evaded: false });
      for (const id of dying) {
        renderer.impact({ cause: mod.IMPACT_KIND.DIED, handle: handleOf(id), self: false });
      }
      // The critical kill holds the picture; one long frame spends the hold, then the ghosts play.
      renderer.draw(snapshot(4, survivors), 0.016, null);
      const heldFrames = renderer.stats.heldFrames - heldBefore;
      renderer.draw(snapshot(5, survivors), 0.08, null);
      for (let t = 0; t < 3; t += 1) renderer.draw(snapshot(6 + t, survivors), 0.025, null);
      const playing = { ...renderer.stats };
      const w = window as unknown as Record<string, unknown>;
      w.p28 = { renderer, snapshot, survivors };
      return { rows: rows.length, grounded, jumping, reduced, shaken, heldFrames, playing };
    });

    // The fight, mid-death: ghosts squashing, puffs rising, crit numbers up.
    mkdirSync(ARTIFACTS, { recursive: true });
    const fightPng = resolve(ARTIFACTS, "P28-fight.png");
    await page.locator("#p28-host").screenshot({ path: fightPng });
    expect(statSync(fightPng).size).toBeGreaterThan(0);

    // Step 2: let the ghosts end.
    const done = await page.evaluate(() => {
      const w = window as unknown as {
        p28: {
          renderer: Renderer;
          snapshot: (tick: number, rows: readonly unknown[]) => unknown;
          survivors: readonly unknown[];
        };
      };
      const { renderer, snapshot, survivors } = w.p28;
      for (let t = 0; t < 40; t += 1) renderer.draw(snapshot(20 + t, survivors), 0.03, null);
      return { ...renderer.stats };
    });

    expect(first.grounded, "one disc per actor row").toBe(first.rows);
    expect(first.jumping, "a jump keeps every disc").toBe(first.rows);
    expect(first.reduced, "reduced motion takes no shake impulse").toBe(0);
    expect(first.shaken, "an ultimate puts an impulse in the shake controller").toBeGreaterThan(0);
    expect(first.heldFrames, "a critical kill holds the picture").toBeGreaterThan(0);
    expect(first.playing.ghostsSpawned, "three deaths, three ghosts").toBe(3);
    expect(first.playing.puffs, "three deaths, three puffs").toBe(3);
    expect(first.playing.ghosts, "the ghosts are alive after the enemies left").toBe(3);
    expect(done.ghosts, "the ghosts end").toBe(0);
    assertNoErrors(diagnostics);
  });
});
