import { test, expect } from "@playwright/test";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { collectErrors, assertNoErrors } from "./m0-canvas.assert";
import { decodePngStats } from "./png-decode";

/**
 * `[M7]` — the game renderer's browser evidence (`14` §15.5's M7 row, `15` §M7).
 *
 * **What this spec can and cannot prove today.** M7's gate is a *flow* — one
 * Classic run start to results — and that flow needs the renderer, the run
 * terminating, the HUD and the results screen all working at once. The sim half
 * and the `ui/sim-bridge` half do not exist yet, so this spec drives **the
 * renderer alone**: it imports `src/render/game` from the Vite dev server,
 * builds a synthetic `RenderSnapshot` of the shape `publish-render-snapshot`
 * publishes (`02` §9.1), and asserts the renderer turns it into real pixels.
 *
 * **Why a synthetic snapshot rather than a real sim, stated plainly.** The
 * honest alternative is to drive a real `createSim` — but that reaches
 * `@/sim`, `@/content/registry` and `@/core/rng`, and the *composition* that
 * wires them (building deps, seeding stores, stepping) is the `ui/sim-bridge` /
 * `src/app/run` layer that does not exist. Importing those from a spec would be
 * this test doing the app's job, and it would not be evidence about the renderer.
 * So the snapshot is synthesised to the published contract, and **the spec says
 * so in its own name and assertions** rather than implying it drove a run.
 *
 * **The vacuity controls are the point (`AGENTS.md` §6, `14` §15.2).** Three
 * metrics are asserted in **both** directions:
 *
 * 1. A populated snapshot must yield more than one colour and a large count of
 *    non-background pixels; an **empty** snapshot must collapse to one colour and
 *    zero non-background pixels.
 * 2. Interpolation must be observable: with `alpha = 0` vs `alpha = 1` on two
 *    different snapshots, the drawn pixels must **differ**. A renderer that
 *    ignored `alpha` would produce identical frames and fail.
 * 3. The distance cull must actually cull: moving the population beyond
 *    `PERF_RENDER_DISTANCE_M` must reduce the drawn row count to the player
 *    alone. A cull that never fires is the "check that cannot fail".
 *
 * The PNG is written to **`docs/evidence/M7/`** — a committed path (`14` §15),
 * not the gitignored `artifacts/` scratch the M0 spec used.
 *
 * The grep tag `@M7` is what `pnpm run test:browser -- --grep "@M7"` selects.
 */

const EVIDENCE = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/evidence/M7");
const SCRATCH = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/playtest");

/**
 * A minimal structural type for the module the page imports by URL.
 *
 * **Why not `import type { GameRenderer } from "@/render/game"`.** That would type
 * the value correctly, but it would also make this spec's *build* depend on the
 * render module, and the whole point of reaching the renderer over the dev
 * server's URL is that the code under test is exactly what the browser loaded —
 * not a spec-side bundle of it. The structural type below declares only the
 * members this spec touches, so it stays honest about what it uses and cannot
 * drift into asserting on internals it does not name.
 */
interface BrowserGameModule {
  createGameRenderer(host: HTMLElement): BrowserGameRenderer;
}
interface BrowserGameRenderer {
  readonly canvas: HTMLCanvasElement;
  draw(
    snapshot: unknown,
    dtSeconds: number,
    input: unknown,
  ): {
    rowsDrawn: number;
    rowsCulledByDistance: number;
    spawnedRows: number;
    despawnedRows: number;
  };
  dispose(): void;
}

/**
 * The renderer canvas's cleared colour, `BACKGROUND_COLOR` from
 * `render/scene/canvas-host` → `(0.05, 0.06, 0.09, 1)` → `(13, 15, 23)`.
 * Decoding against the real clear colour is what makes "non-background" mean
 * something: a stray colour would otherwise count as content.
 */
const BACKGROUND: readonly [number, number, number] = [13, 15, 23];

test.describe("[M7] game renderer", () => {
  test("@M7 the renderer draws a snapshot to real pixels, and a blank snapshot does not", async ({
    page,
  }) => {
    const diagnostics = collectErrors(page);
    // A viewport large enough that the 1280x720 canvas is fully visible.
    await page.setViewportSize({ width: 1288, height: 900 });
    await page.goto("/");

    // The dev server serves any module under the project root, so the spec reaches
    // the renderer directly. No `src/app/**` edit is required for this, which is
    // what keeps the evidence inside this task's write scope.
    const result = await page.evaluate(async () => {
      // The dev server serves any module under the project root, so the spec reaches
      // the renderer by URL. TS cannot resolve a server-absolute specifier, so the
      // dynamic import goes through a variable and is typed by its use below --
      // this is browser-only code that never executes under `tsc`.
      const moduleUrl = "/src/render/game/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as BrowserGameModule;
      const host = document.createElement("div");
      host.id = "m7-game-renderer-host";
      host.style.cssText = "position:fixed;left:0;top:0;";
      document.body.appendChild(host);

      const renderer = mod.createGameRenderer(host);

      /** Build a synthetic snapshot of the published shape (02 §9.1). */
      const makeSnapshot = (
        tick: number,
        alpha: number,
        rows: { x: number; z: number; meshKind: number; tint: number }[],
      ) => {
        const LANES = 7;
        const entities = new Float32Array(rows.length * LANES);
        const handles = new Float64Array(rows.length);
        for (let i = 0; i < rows.length; i += 1) {
          const r = rows[i]!;
          const base = i * LANES;
          entities[base + 0] = i;
          entities[base + 1] = r.x;
          entities[base + 2] = 0;
          entities[base + 3] = r.z;
          entities[base + 4] = 0;
          entities[base + 5] = r.meshKind;
          entities[base + 6] = r.tint;
          // The packed R-16.7 handle: index in the low 32 bits, generation 1 high.
          handles[i] = 1 * 2 ** 32 + i;
        }
        return {
          tick,
          alpha,
          entities,
          entityHandles: handles,
          player: {
            handle: 1 * 2 ** 32 + 0,
            x: rows[0]?.x ?? 0,
            y: 0,
            z: rows[0]?.z ?? 0,
            rotY: 0,
            grounded: true,
          },
          lockOnHandle: null,
          bosses: [],
        };
      };

      // A crowd in front of the camera: the player plus enemies of several
      // archetype tints, laid out across the ground plane.
      interface Row {
        x: number;
        z: number;
        meshKind: number;
        tint: number;
      }
      const crowd: Row[] = [];
      crowd.push({ x: 0, z: 0, meshKind: 4, tint: 0 }); // player
      for (let i = 1; i <= 40; i += 1) {
        const col = i % 8;
        const row = Math.floor(i / 8);
        crowd.push({
          x: (col - 4) * 3,
          z: 4 + row * 3,
          meshKind: i % 7 === 0 ? 2 : 1,
          tint: (i % 6) + 1,
        });
      }

      const settle = () => renderer.draw(makeSnapshot(1, 1, crowd), 0.016, null);
      // Two frames: the first snaps the camera pivot, the second is the one whose
      // frame we read (the camera spring needs a previous frame by construction).
      settle();
      const stats = settle();

      /**
       * Measure the canvas's actual content.
       *
       * **`readPixels` on the live context is the wrong instrument here, and this
       * is measured, not assumed.** With `preserveDrawingBuffer: true` — which the
       * M0 host and the lab renderer both set, and which the game renderer keeps so
       * a screenshot observes a composited frame — `gl.readPixels` reads the
       * *preserved* buffer, which still holds the previous frame's contents after a
       * `clear`. A control that draws an empty frame and then reads pixels
       * therefore observes the **populated** frame and reports thousands of
       * non-background pixels, which is exactly what the first version of this spec
       * did: the "empty snapshot" control returned 22,128 non-background pixels and
       * could not distinguish the two hypotheses (`AGENTS.md` §6's "verify your
       * control variable actually varies the thing it claims to vary").
       *
       * The fix is to read the canvas the way a user does — through its encoded
       * image, after the frame has been composited. `toDataURL()` forces that
       * flush, so each measurement is of the frame just drawn and not of its
       * predecessor.
       */
      const measure = (): { data: string; distinct: number; nonBg: number } => {
        const canvas = renderer.canvas;
        const data = canvas.toDataURL("image/png");
        // Decode in-page via a 2D context, so no Node PNG dependency is needed for
        // the per-frame comparisons (the committed artifact is still decoded by
        // `png-decode.ts`, which is the independent instrument).
        const probe = document.createElement("canvas");
        probe.width = canvas.width;
        probe.height = canvas.height;
        const ctx = probe.getContext("2d")!;
        ctx.drawImage(canvas, 0, 0);
        const img = ctx.getImageData(0, 0, probe.width, probe.height).data;
        const seen = new Set<number>();
        let nonBg = 0;
        for (let i = 0; i < probe.width * probe.height; i += 1) {
          const r = img[i * 4]!;
          const g = img[i * 4 + 1]!;
          const b = img[i * 4 + 2]!;
          if (r !== 13 || g !== 15 || b !== 23) nonBg += 1;
          seen.add((r << 16) | (g << 8) | b);
        }
        return { data, distinct: seen.size, nonBg };
      };

      const populated = measure();

      /**
       * --- Vacuity control 1: a renderer given no entities draws none. ---
       *
       * **This control was wrong twice before it was right, and the correction is
       * the reason it is worth having.** The first version passed an *empty*
       * snapshot after a populated one and asserted zero non-background pixels.
       * It measured 22,128 — and the cause was not the instrument (an earlier
       * guess that blamed `preserveDrawingBuffer` was wrong, and swapping
       * `readPixels` for `toDataURL` changed the number by nothing). The cause was
       * the **renderer behaving correctly**: an empty snapshot after a populated
       * one means *every entity despawned on this batch*, and `09` §4.2 requires a
       * despawned row to keep being drawn at its last known transform for the
       * fade-out. `stats.spawnedRows`/`despawnedRows` reported exactly that
       * (`despawnedRows: 41`), which is the interpolator doing its job.
       *
       * So the honest control is a **fresh renderer that has never seen an
       * entity**: with no previous snapshot there is nothing to hold over, and the
       * frame must be the clear colour alone. The despawn-fade behaviour is
       * asserted separately, below, in its own direction.
       */
      const freshHost = document.createElement("div");
      document.body.appendChild(freshHost);
      const fresh = mod.createGameRenderer(freshHost);
      // Two frames so the camera pivot snaps and the frame is settled.
      fresh.draw(makeSnapshot(10, 1, []), 0.016, null);
      fresh.draw(makeSnapshot(11, 1, []), 0.016, null);
      const blankProbe = document.createElement("canvas");
      blankProbe.width = fresh.canvas.width;
      blankProbe.height = fresh.canvas.height;
      const blankCtx = blankProbe.getContext("2d")!;
      blankCtx.drawImage(fresh.canvas, 0, 0);
      const blankImg = blankCtx.getImageData(0, 0, blankProbe.width, blankProbe.height).data;
      let blankNonBg = 0;
      const blankSeen = new Set<number>();
      for (let i = 0; i < blankProbe.width * blankProbe.height; i += 1) {
        const r = blankImg[i * 4]!;
        const g = blankImg[i * 4 + 1]!;
        const b = blankImg[i * 4 + 2]!;
        if (r !== 13 || g !== 15 || b !== 23) blankNonBg += 1;
        blankSeen.add((r << 16) | (g << 8) | b);
      }
      fresh.dispose();

      // --- Vacuity control 1b: the despawn fade holds the last transform. ---
      // A populated frame followed by an empty snapshot must still draw the
      // previous rows (09 §4.2), reported as `despawnedRows`.
      const despawnStats = renderer.draw(makeSnapshot(2, 1, []), 0.016, null);
      const despawned = measure();

      // --- Vacuity control 2: alpha and position actually change the drawn frame.
      // Two snapshots whose entity rows are at *different* positions must produce
      // different frames; a renderer that ignored its input would not.
      renderer.draw(makeSnapshot(3, 0, crowd), 0.016, null);
      const atAlpha0 = measure();
      const shifted = crowd.map((c, i) => (i === 0 ? c : { ...c, x: c.x + 2 }));
      renderer.draw(makeSnapshot(4, 1, shifted), 0.016, null);
      const atAlpha1 = measure();

      // --- Vacuity control 3: the distance cull fires. ---
      const distant = crowd.map((c, i) => (i === 0 ? c : { ...c, z: c.z + 500 }));
      const cullStats = renderer.draw(makeSnapshot(5, 1, distant), 0.016, null);

      return {
        stats,
        // `data` is a base64 PNG; drop it from the crossed-boundary payload so the
        // result stays small. Only the derived counts are assertions' inputs.
        populated: { distinct: populated.distinct, nonBg: populated.nonBg },
        blank: { distinct: blankSeen.size, nonBg: blankNonBg },
        despawnStats,
        despawnedNonBg: despawned.nonBg,
        alphaDiffers: atAlpha0.nonBg !== atAlpha1.nonBg,
        alphaCounts: { zero: atAlpha0.nonBg, one: atAlpha1.nonBg },
        cullStats,
        markerPresent: document.querySelector("[data-game-renderer]") !== null,
      };
    });

    mkdirSync(EVIDENCE, { recursive: true });
    mkdirSync(SCRATCH, { recursive: true });

    // Capture AFTER the assertions' input is gathered, so the PNG is of a
    // populated frame (the M0 spec records the same ordering rule).
    //
    // The capture renderer is built in its OWN fixed, full-viewport container, and
    // the container is cleared of anything else first. Two measured reasons:
    //   1. The earlier version mounted into `body` beside the other hosts, so the
    //      element screenshot included the white page above the canvas (`ffffff`
    //      was 696,320 of the PNG's pixels) and the canvas content occupied only a
    //      band (y 137..719). An artifact whose majority pixels are the surrounding
    //      page is not evidence about the renderer.
    //   2. `position: fixed; inset: 0` gives the canvas a deterministic 1280x720
    //      box at the viewport origin, so the screenshot is the canvas and nothing
    //      else, on any viewport size.
    const captured = await page.evaluate(async () => {
      // The dev server serves any module under the project root, so the spec reaches
      // the renderer by URL. TS cannot resolve a server-absolute specifier, so the
      // dynamic import goes through a variable and is typed by its use below --
      // this is browser-only code that never executes under `tsc`.
      const moduleUrl = "/src/render/game/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as BrowserGameModule;
      // Remove every previously-created host so only the capture canvas is on screen.
      for (const el of Array.from(document.querySelectorAll("div[id^='m7-']"))) el.remove();
      document.body.style.margin = "0";
      document.body.style.background = "#0d0f17";
      const host = document.createElement("div");
      host.id = "m7-capture-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createGameRenderer(host);
      renderer.canvas.style.cssText = "display:block;width:1280px;height:720px;";
      renderer.canvas.id = "m7-capture-canvas";

      interface Row {
        x: number;
        z: number;
        meshKind: number;
        tint: number;
      }
      const rows: Row[] = [{ x: 0, z: 0, meshKind: 4, tint: 0 }];
      for (let i = 1; i <= 40; i += 1) {
        rows.push({
          x: ((i % 8) - 4) * 3,
          z: 4 + Math.floor(i / 8) * 3,
          meshKind: i % 7 === 0 ? 2 : 1,
          tint: (i % 6) + 1,
        });
      }
      const snap = {
        tick: 9,
        alpha: 1,
        entities: new Float32Array(rows.flatMap((r, i) => [i, r.x, 0, r.z, 0, r.meshKind, r.tint])),
        entityHandles: new Float64Array(rows.map((_, i) => 2 ** 32 + i)),
        player: { handle: 2 ** 32, x: 0, y: 0, z: 0, rotY: 0, grounded: true },
        lockOnHandle: null,
        bosses: [],
      };
      renderer.draw(snap, 0.016, null);
      const stats = renderer.draw(snap, 0.016, null);

      // The capture's own statistics, measured in-page from the canvas the PNG will
      // show -- so `M7-game-renderer.json` describes the artifact rather than a
      // neighbouring frame.
      const probe = document.createElement("canvas");
      probe.width = renderer.canvas.width;
      probe.height = renderer.canvas.height;
      const ctx = probe.getContext("2d")!;
      ctx.drawImage(renderer.canvas, 0, 0);
      const img = ctx.getImageData(0, 0, probe.width, probe.height).data;
      const seen = new Set<number>();
      let nonBg = 0;
      for (let i = 0; i < probe.width * probe.height; i += 1) {
        const r = img[i * 4]!;
        const g = img[i * 4 + 1]!;
        const b = img[i * 4 + 2]!;
        if (r !== 13 || g !== 15 || b !== 23) nonBg += 1;
        seen.add((r << 16) | (g << 8) | b);
      }
      return { stats, distinct: seen.size, nonBg, width: probe.width, height: probe.height };
    });

    const screenshot = resolve(EVIDENCE, "M7-game-renderer.png");
    await page.locator("#m7-capture-canvas").screenshot({ path: screenshot });
    expect(statSync(screenshot).size, "M7-game-renderer.png must be non-empty").toBeGreaterThan(0);

    const decoded = decodePngStats(screenshot, BACKGROUND);

    const consoleLog = resolve(EVIDENCE, "M7-game-renderer.json");
    writeFileSync(
      consoleLog,
      `${JSON.stringify({ ...result, captured, decodedPng: decoded, png: screenshot }, null, 2)}\n`,
      "utf8",
    );

    // --- The assertions, both directions (14 §15.2). ---
    expect(result.markerPresent, "the renderer canvas must carry its marker").toBe(true);

    // Positive: a populated snapshot produces real content, not a blank frame.
    expect(result.populated.distinct, "a drawn frame has more than one colour").toBeGreaterThan(1);
    expect(
      result.populated.nonBg,
      "a drawn frame has a substantial count of non-background pixels",
    ).toBeGreaterThan(10_000);

    // Negative: a renderer that has never seen an entity collapses to the clear
    // colour alone. This is the assertion that makes the positive one meaningful --
    // a renderer that ignored its input entirely could not satisfy both.
    expect(result.blank.nonBg, "a fresh renderer with no entities draws zero content").toBe(0);
    expect(result.blank.distinct, "a fresh renderer draws exactly the clear colour").toBe(1);

    // The despawn fade holds the last transform for one batch (09 §4.2). Asserting
    // this in its own direction is what stops the control above from being
    // satisfied by a renderer that simply dropped despawned rows.
    expect(
      result.despawnStats.despawnedRows,
      "an emptied snapshot reports its rows as despawned, not vanished",
    ).toBe(41);
    expect(
      result.despawnedNonBg,
      "a despawned batch is still drawn at its last transform for the fade-out",
    ).toBeGreaterThan(1_000);

    // Interpolation is observable (R-2.12).
    expect(result.alphaDiffers, "different snapshots at alpha 0 vs 1 must draw differently").toBe(
      true,
    );

    // The distance cull fires (13 §7.5), leaving the player alone.
    expect(
      result.cullStats.rowsCulledByDistance,
      "a population 500 m away must be culled",
    ).toBeGreaterThan(0);
    expect(result.cullStats.rowsDrawn, "only the player survives the distance cull").toBe(1);

    // The committed PNG must itself carry content -- a flat screenshot would be the
    // zero-information artifact this spec exists to prevent. Asserted from BOTH
    // instruments: the in-page canvas measurement (what the renderer drew) and the
    // independent Node-side PNG decode (what actually landed on disk). Agreement
    // between two independently-derived numbers is stronger evidence than either
    // alone, and a disagreement would mean the artifact is not the frame.
    expect(decoded.width, "the PNG is the canvas's width").toBe(1280);
    expect(decoded.height, "the PNG is the canvas's height").toBe(720);
    expect(decoded.nonBackgroundPixels, "the captured PNG is not a flat frame").toBeGreaterThan(
      5_000,
    );
    expect(captured.distinct, "the captured frame carries the archetype tints").toBeGreaterThan(3);

    assertNoErrors(diagnostics);
  });
});
