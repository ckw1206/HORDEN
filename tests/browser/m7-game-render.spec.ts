import { test, expect } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";
import { decodePngStats } from "./png-decode";

/**
 * `[M7]` — the run renderer's browser evidence (`14` §15.5's M7 row, `15` §M7).
 *
 * This spec drives **the renderer alone** (`createRunRenderer` from `@/render/scene`)
 * with synthetic `RenderSnapshot`s of the shape `publishRenderSnapshot` publishes
 * (`02` §9.1), and asserts the renderer turns them into real pixels. The whole game, driven
 * through the production build, is `p1-play.spec.ts`; this spec is what localises a failure
 * to the renderer when that one fails.
 *
 * **Why a blank document.** The page the renderer is mounted into is an empty document
 * served in place of `/`, so the game's own loop and WebGL context are not competing with the
 * one under test. The renderer module is reached by URL from the dev server, so the code
 * under test is exactly what the browser loaded.
 *
 * **How a frame is read.** The canvas does not preserve its drawing buffer, so a frame can
 * only be read in the task that drew it. Every measurement below draws and reads in one
 * synchronous run of `page.evaluate`, which is also why each is a measurement of the frame
 * just drawn and never of its predecessor.
 *
 * **The vacuity controls are the point (`AGENTS.md` §6, `14` §15.2).** Each metric is asserted
 * in both directions:
 *
 * 1. A populated snapshot must differ from a player-only one by many pixels; the same
 *    snapshot drawn twice must differ by none, so the first number is not noise.
 * 2. Interpolation must be observable: one pair of ticks drawn at `alpha = 0` and `1` must
 *    differ, and each must reproduce itself.
 * 3. The distance cull must cull: a crowd moved beyond `RENDER_DISTANCE_M` must draw exactly
 *    the player-only frame.
 *
 * The PNG is written to `test-results/evidence/M7/` — gitignored build output (`14` §15).
 * The grep tag `@M7` is what `pnpm exec playwright test --grep "@M7"` selects.
 */

const EVIDENCE = resolve(dirname(fileURLToPath(import.meta.url)), "../../test-results/evidence/M7");

/** The renderer's clear colour, `BACKGROUND_COLOR` in `render/scene/canvas-host`, as RGB bytes. */
const BACKGROUND: readonly [number, number, number] = [13, 15, 23];

/** The members of the renderer module the page uses, declared structurally. */
interface BrowserSceneModule {
  createRunRenderer(host: HTMLElement): {
    readonly canvas: HTMLCanvasElement;
    draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
    dispose(): void;
  };
  RENDER_DISTANCE_M: number;
}

test.describe("[M7] run renderer", () => {
  test("@M7 the renderer draws a snapshot to real pixels, and controls vary it", async ({
    page,
  }) => {
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    // An empty document at `/`: the dev server still serves modules under the same origin.
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>renderer</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    const result = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as BrowserSceneModule;

      const host = document.createElement("div");
      host.id = "m7-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);

      interface Row {
        x: number;
        z: number;
        meshKind: number;
        tint: number;
      }
      const LANES = 7;
      /** A snapshot of the published shape (`02` §9.1); row 0 is the player. */
      const snapshot = (tick: number, alpha: number, rows: readonly Row[]) => {
        const entities = new Float32Array(rows.length * LANES);
        const handles = new Float64Array(rows.length);
        rows.forEach((r, i) => {
          entities.set([i + 1, r.x, 0, r.z, 0, r.meshKind, r.tint], i * LANES);
          // The packed R-16.7 handle: slot index low, generation 1 high.
          handles[i] = 2 ** 32 + i + 1;
        });
        const player = rows[0]!;
        return {
          tick,
          alpha,
          entities,
          entityHandles: handles,
          player: { handle: 2 ** 32 + 1, x: player.x, y: 0, z: player.z, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
        };
      };

      const playerRow: Row = { x: 0, z: 0, meshKind: 4, tint: 0 };
      const crowd: Row[] = [playerRow];
      for (let i = 1; i <= 40; i += 1) {
        crowd.push({
          x: ((i % 8) - 4) * 3,
          z: 4 + Math.floor(i / 8) * 3,
          meshKind: i % 7 === 0 ? 2 : 1,
          tint: (i % 6) + 1,
        });
      }

      const probe = document.createElement("canvas");
      probe.width = renderer.canvas.width;
      probe.height = renderer.canvas.height;
      const probeContext = probe.getContext("2d", { willReadFrequently: true })!;

      /**
       * Draw `rows` twice and read the frame. The render clock advances only by `dtSeconds`
       * (the camera spring, the idle bob and the spawn pop all run on it), so every frame
       * here passes 0: a frame is then a function of its snapshot alone, and drawing one
       * snapshot twice is pixel-identical. The warm-up below, with a large step, settles
       * the camera spring and finishes the crowd's spawn pop first.
       */
      const frame = (tick: number, alpha: number, rows: readonly Row[]): Uint8ClampedArray => {
        renderer.draw(snapshot(tick, alpha, rows), 0, null);
        renderer.draw(snapshot(tick, alpha, rows), 0, null);
        probeContext.drawImage(renderer.canvas, 0, 0);
        return probeContext.getImageData(0, 0, probe.width, probe.height).data;
      };
      const differing = (a: Uint8ClampedArray, b: Uint8ClampedArray): number => {
        let count = 0;
        for (let i = 0; i < a.length; i += 4) {
          if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) count += 1;
        }
        return count;
      };
      const distinctColours = (a: Uint8ClampedArray): number => {
        const seen = new Set<number>();
        for (let i = 0; i < a.length; i += 4)
          seen.add((a[i]! << 16) | (a[i + 1]! << 8) | a[i + 2]!);
        return seen.size;
      };

      // --- Warm-up. The first draw of the crowd claims each row at the current render time
      // (its spawn pop starts there); the second, on a large step, finishes every pop and
      // settles the camera spring. Later frames then pass 0 and the render clock stands still.
      renderer.draw(snapshot(1, 0.5, crowd), 0, null);
      renderer.draw(snapshot(1, 0.5, crowd), 0.5, null);

      // --- Control 1: populated vs player-only, and each frame reproducing itself.
      const alone = frame(1, 1, [playerRow]);
      const aloneAgain = frame(1, 1, [playerRow]);
      const populated = frame(2, 1, crowd);
      const populatedAgain = frame(2, 1, crowd);

      // --- Control 2: alpha changes the drawn frame (R-2.12). Tick 3 holds the crowd
      // where it was; tick 4 moves it. `alpha = 0` draws the previous positions.
      frame(3, 1, crowd);
      const shifted = crowd.map((c, i) => (i === 0 ? c : { ...c, x: c.x + 2 }));
      const atZero = frame(4, 0, shifted);
      const atZeroAgain = frame(4, 0, shifted);
      const atOne = frame(4, 1, shifted);

      // --- Control 3: the distance cull fires. The whole crowd is far beyond the
      // render distance, so the frame must be the player-only frame.
      const far = crowd.map((c, i) => (i === 0 ? c : { ...c, z: c.z + mod.RENDER_DISTANCE_M * 4 }));
      const culled = frame(5, 1, far);

      // Leave the populated frame as the last one drawn, for the capture.
      frame(6, 1, crowd);

      return {
        distinct: { populated: distinctColours(populated), alone: distinctColours(alone) },
        populatedVsAlone: differing(populated, alone),
        aloneVsItself: differing(alone, aloneAgain),
        populatedVsItself: differing(populated, populatedAgain),
        alphaZeroVsOne: differing(atZero, atOne),
        alphaZeroVsItself: differing(atZero, atZeroAgain),
        culledVsAlone: differing(culled, alone),
        width: probe.width,
        height: probe.height,
      };
    });

    mkdirSync(EVIDENCE, { recursive: true });
    const screenshot = resolve(EVIDENCE, "M7-game-renderer.png");
    await page.locator("#m7-host").screenshot({ path: screenshot });
    expect(statSync(screenshot).size, "M7-game-renderer.png must be non-empty").toBeGreaterThan(0);
    const decoded = decodePngStats(screenshot, BACKGROUND);
    writeFileSync(
      resolve(EVIDENCE, "M7-game-renderer.json"),
      `${JSON.stringify({ ...result, decodedPng: decoded, png: screenshot }, null, 2)}\n`,
      "utf8",
    );

    // Positive: a crowd changes the frame, and the change is not render noise.
    expect(result.aloneVsItself, "a frame must reproduce itself").toBe(0);
    expect(result.populatedVsItself, "a frame must reproduce itself").toBe(0);
    expect(result.populatedVsAlone, "a crowd must change many pixels").toBeGreaterThan(2_000);
    expect(result.distinct.populated, "a crowd adds colours").toBeGreaterThan(
      result.distinct.alone,
    );

    // Interpolation is observable (R-2.12), and the control reproduces itself.
    expect(result.alphaZeroVsItself, "alpha 0 must reproduce itself").toBe(0);
    expect(result.alphaZeroVsOne, "alpha 0 and alpha 1 must draw differently").toBeGreaterThan(500);

    // The distance cull fires: a far crowd draws exactly the player-only frame.
    expect(result.culledVsAlone, "a crowd beyond the render distance must not be drawn").toBe(0);

    // The captured PNG must itself carry content.
    expect(decoded.width, "the PNG is the host's width").toBe(1280);
    expect(decoded.height, "the PNG is the host's height").toBe(720);
    expect(decoded.distinctColours, "the capture carries the archetype tints").toBeGreaterThan(3);
    expect(decoded.nonBackgroundPixels, "the capture is not a flat frame").toBeGreaterThan(5_000);

    assertNoErrors(diagnostics);
  });
});
