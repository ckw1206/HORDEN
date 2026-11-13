import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import {
  ENEMY_INSTANCE_CAPACITY,
  PERF_TIERS,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
  ARENA_HALF_EXTENT_M,
} from "@/render/scene";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { calibrateAxes, fleeUntil } from "./p15-bot";
import { readPositions, installProbe } from "./p15-probe";
import {
  bestLoadSample,
  evaluateStressSample,
  evaluateTargetRows,
  hostFingerprint,
  installPerfCapture,
  loadBudgets,
  loadMeasuredWindowSeconds,
  loadTargetThresholds,
  readLastSample,
  readRendererString,
  readRows,
  sampleAt,
  summariseFrameTimes,
  type FrameRows,
} from "./p3-perf-capture";

/**
 * `[P3-perf]` — the render-counter capture on the production build (`15-roadmap.md` §12 P3,
 * `13` §7.1, §7.2, §12.1, `14` §15.3, §15.5; `DECISIONS.md` D-306, D-309).
 *
 * Owner command, on a machine with a GPU (the production server is started by the config, which
 * builds `dist/` and serves it with `vite preview`):
 *
 *     P3_TARGET_HW=1 pnpm exec playwright test --project production --grep "@P3-perf" --headed
 *
 * With `P3_TARGET_HW=1` the spec also asserts rows A1 to A4 of `13` §12 on the frame times it
 * recorded and writes `artifacts/perf/P3-target-timings.json`. `13` §12 gates those rows on the
 * full measured window the stress scene defines (`13` §10), so a target run plays on for that
 * window from the frame last drawn when the spec's poll first sees the enemy lane at the cap
 * (possibly a few frames after the first frame at the cap) and refuses to record or assert
 * anything when the window comes up short — a player death ends it quietly, and the run then
 * fails on the window instead. The window is not held at the load: the bot keeps playing and the
 * enemy count moves, so both artifacts report the window's load profile (frames at the cap, their
 * share, the fewest enemy rows) beside the rows judged on it. A target run fails at once on a
 * software renderer, before the window starts. Without
 * `P3_TARGET_HW` frame times are only recorded: this host's headless Chromium draws on a
 * software rasteriser, whose timings are not evidence (`14` §15.2), so the A1 to A4 rows are
 * written `"unmeasured on target"`.
 *
 * Everything is observed from outside the page (`./p3-perf-capture`): the shipped bundle has no
 * test API. The run is the shipped game, played by the P1.5 bot (`./p15-bot`), which keeps its
 * distance so the spawner's crowd gathers behind it; the sample the counters are judged on is a
 * frame drawn while the enemy lane holds {@link STRESS_ENEMY_ROWS} live rows, the counters and
 * the load being one row of the capture's per-frame table (`14` §15.3 condition 1).
 *
 * **Vacuity controls (`14` §15.4).** The first test runs the same judging function on a
 * synthetic zero sample, on a blank page (the capture installed on a document with no game) and
 * on the shipped game's first frame, which is drawn before any crowd exists: each must fail the
 * `> 0` or the load assertions the main test passes. Over-budget synthetic samples must fail the
 * budgets and a sample within them must pass, so the judge is checked in both directions.
 *
 * Artifacts go to `artifacts/perf/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/perf");

/** The run seed the page's entropy source returns. */
const PINNED_SEED = 0xc1a5_51c0;

const TARGET_HW = process.env.P3_TARGET_HW === "1";

/** The enemy lane's live rows that count as the stress load: `R-11.14`'s cap on live enemies. */
const STRESS_ENEMY_ROWS = MAX_ENEMIES_ALIVE;

/** How long the crowd is given to reach {@link STRESS_ENEMY_ROWS}, ms of play. */
const LOAD_WAIT_MS = 900_000;

/**
 * The measured window on target hardware, ms of play at the load: the window of `13` §10's
 * stress scene, read from the Duration row at run time the way the budgets are, so the hold is
 * the window the document defines and never a copy of it.
 */
const TARGET_WINDOW_MS = loadMeasuredWindowSeconds() * 1000;

/** A short hold at the load on any host, so more than one frame is judged, ms. */
const HOLD_MS = 3_000;

/**
 * The run the capture plays: Survival, the mode of `13` §10's scene. Hard is the
 * difficulty the drive can fill the concurrency cap (`MAX_ENEMIES_ALIVE`, R-11.14) on within
 * the load budget: the spawn budget scales with the difficulty multiplier, and the bot holds
 * its kills rare, so the lane fills by spawning alone.
 */
const RUN_MODE = "survival";
const RUN_DIFFICULTY = "Hard";

const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const PROJECTILE_FLOATS = PROJECTILE_INSTANCE_CAPACITY * 16;
const ORB_FLOATS = POOL_ORB_CAPACITY * 16;
const MATRIX_FLOATS = [PLAYER_INSTANCE_CAPACITY * 16, ENEMY_FLOATS, PROJECTILE_FLOATS, ORB_FLOATS];

async function open(page: Page, options: { waitForGame?: boolean } = {}): Promise<void> {
  await page.addInitScript(installPerfCapture, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    enemyFloats: ENEMY_FLOATS,
    projectileFloats: PROJECTILE_FLOATS,
  });
  if (options.waitForGame !== false) {
    // The bot steers from the positions the renderer was told to draw (`./p15-probe`).
    await page.addInitScript(installProbe, {
      seed: PINNED_SEED,
      matrixFloats: MATRIX_FLOATS,
      positionFloats: [16, ENEMY_FLOATS, ORB_FLOATS],
    });
  }
  await page.goto("/");
  if (options.waitForGame === false) return;
  // The shipped hub path: the start screen's Play, then on Camp the default creature, a mode and
  // a difficulty, Begin run.
  await page.getByTestId("start-play").click();
  await page.getByTestId(`mode-${RUN_MODE}`).check({ force: true });
  await page.getByTestId(`difficulty-${RUN_DIFFICULTY}`).check({ force: true });
  await page.getByTestId("begin-run").click();
  await expect(page.getByTestId("hud")).toBeVisible();
  await page.locator("[data-game-host]").focus();
}

const read = (page: Page) => (): ReturnType<typeof readPositions> =>
  readPositions(page, ENEMY_FLOATS, ORB_FLOATS);

/** The rows from frame `from` on. */
function slice(rows: FrameRows, from: number): FrameRows {
  return {
    calls: rows.calls.slice(from),
    triangles: rows.triangles.slice(from),
    enemyLive: rows.enemyLive.slice(from),
    projectileLive: rows.projectileLive.slice(from),
    frameMs: rows.frameMs.slice(from),
  };
}

test.describe("[P3-perf] render counters on the production build", () => {
  test("@P3-perf control: zero load and a blank page fail the counter assertions", async ({
    page,
  }) => {
    const budgets = loadBudgets();
    const atLoad = { index: 0, enemyLive: STRESS_ENEMY_ROWS, projectileLive: 1 };

    // Good input passes, bad input fails (`AGENTS.md` §6).
    expect(
      evaluateStressSample(
        { ...atLoad, calls: budgets.drawCalls, triangles: budgets.triangles },
        budgets,
        STRESS_ENEMY_ROWS,
      ),
      "a sample at the stress load and exactly on both budgets passes",
    ).toEqual([]);
    expect(
      evaluateStressSample(
        { ...atLoad, calls: budgets.drawCalls + 1, triangles: 1 },
        budgets,
        STRESS_ENEMY_ROWS,
      ),
      "one draw call over the budget fails",
    ).toEqual([expect.stringContaining("draw calls exceed")]);
    expect(
      evaluateStressSample(
        { ...atLoad, calls: 1, triangles: budgets.triangles + 1 },
        budgets,
        STRESS_ENEMY_ROWS,
      ),
      "one triangle over the budget fails",
    ).toEqual([expect.stringContaining("triangles exceed")]);

    // Zero load: a sample with nothing drawn fails `> 0` and the load condition.
    const zero = evaluateStressSample(
      { index: 0, calls: 0, triangles: 0, enemyLive: 0, projectileLive: 0 },
      budgets,
      STRESS_ENEMY_ROWS,
    );
    expect(zero, "a zero sample fails calls > 0").toContain("calls > 0 fails");
    expect(zero, "a zero sample fails triangles > 0").toContain("triangles > 0 fails");
    expect(zero.join("\n"), "a zero sample is not at the stress load").toContain(
      "stress load not reached",
    );
    // A counter under budget at an empty scene still fails: the load condition alone catches it.
    expect(
      evaluateStressSample(
        { index: 0, calls: 10, triangles: 1000, enemyLive: 0, projectileLive: 0 },
        budgets,
        STRESS_ENEMY_ROWS,
      ),
      "in-budget counters at an empty scene fail the load condition",
    ).toEqual([expect.stringContaining("stress load not reached")]);

    // Blank page: the same capture on a document with no game reads no frame at all, so a
    // non-zero reading in the main test is the game's.
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>blank</title><body style='margin:0'>",
      });
    });
    await open(page, { waitForGame: false });
    await page.waitForTimeout(500);
    const blank = await readRows(page);
    expect(blank.calls, "a blank page draws no frame").toHaveLength(0);
    expect(bestLoadSample(blank), "a blank page has no sample").toBeNull();
    expect(
      evaluateStressSample(bestLoadSample(blank), budgets, STRESS_ENEMY_ROWS),
      "a blank page fails calls > 0",
    ).toEqual(["no frame was drawn: calls > 0 fails"]);
  });

  test("@P3-perf control: the shipped game's first frame is not at the stress load", async ({
    page,
  }) => {
    const budgets = loadBudgets();
    await open(page);
    await expect
      .poll(async () => (await readLastSample(page)) !== null, { timeout: 30_000 })
      .toBe(true);
    const first = sampleAt(await readRows(page), 0);
    expect(first.calls, "the first frame drew something").toBeGreaterThan(0);
    expect(first.triangles, "the first frame submitted triangles").toBeGreaterThan(0);
    expect(
      evaluateStressSample(first, budgets, STRESS_ENEMY_ROWS),
      "the first frame, drawn before any crowd gathers, fails the load condition",
    ).toEqual([expect.stringContaining("stress load not reached")]);
  });

  test("@P3-perf draw calls and triangles at the stress load stay within the High-tier budgets", async ({
    page,
  }) => {
    test.setTimeout(LOAD_WAIT_MS + TARGET_WINDOW_MS + 180_000);
    const diagnostics = collectErrors(page);
    const budgets = loadBudgets();
    const thresholds = loadTargetThresholds();
    expect(
      budgets.triangles,
      "the document's triangle budget is the one the renderer's LOD plan is built on",
    ).toBe(PERF_TIERS.high.triangleBudget);
    await page.setViewportSize({ width: 1280, height: 720 });
    await open(page);
    mkdirSync(ARTIFACTS, { recursive: true });
    const browser = page.context().browser()?.version() ?? "unknown";
    const renderer = await page.evaluate(readRendererString);
    const host = hostFingerprint(browser, renderer);
    if (TARGET_HW) {
      expect(host.softwareGl, `target timings need a GPU, the renderer is ${renderer}`).toBe(false);
    }

    const axes = await calibrateAxes(page, read(page));
    const drive = (done: () => Promise<boolean>, budgetMs: number, what: string): Promise<void> =>
      fleeUntil(page, {
        axes,
        probe: { enemies: ENEMY_FLOATS, orbs: ORB_FLOATS },
        done,
        budgetMs,
        what,
        halfExtentM: ARENA_HALF_EXTENT_M,
        skipOverlays: "any",
        // Kite the lane: the drive stages on the `KeyS` side of the nearest demon and walks
        // toward it, which wakes the pack; the flee push takes over inside the threat
        // radius, so the lane is held from off contact at the auto-fire's reach, and kills
        // keep landing. The goal is the concurrency cap (`MAX_ENEMIES_ALIVE`, R-11.14)
        // reached by spawning alone, so the run must not grow into the spawner: level-up
        // offers are skipped, the build stays at its base damage, and the kills the
        // auto-fire still lands thin the pack only while the ramp is behind. Standing off
        // the pack is what lets recovery (`R-7.2`) refill the bar between contacts. The bar
        // gates the break-off retreat so a cornered run retreats instead of dying.
        policy: "kite",
        threatRadiusM: 8,
        watchHp: true,
      });

    // Play until the enemy lane holds the stress load in the frame just drawn.
    const peakSeen = { enemyLive: 0 };
    await drive(
      async () => {
        const last = await readLastSample(page);
        if (last === null) return false;
        peakSeen.enemyLive = Math.max(peakSeen.enemyLive, last.enemyLive);
        if (process.env.P3_PERF_LOG === "1" && last.index % 40 === 0) {
          console.log(`frame ${last.index} enemies ${last.enemyLive} calls ${last.calls}`);
        }
        return last.enemyLive >= STRESS_ENEMY_ROWS;
      },
      LOAD_WAIT_MS,
      `the enemy lane holding ${STRESS_ENEMY_ROWS} live rows`,
    );
    const loadFrame = (await readLastSample(page))!.index;

    // Play on from the frame last drawn when the poll above first saw the cap (possibly a few
    // frames after the first frame at the cap): a short span on any host, the measured window on
    // target hardware. The enemy count is not held; it is recorded per frame.
    const holdMs = TARGET_HW ? TARGET_WINDOW_MS : HOLD_MS;
    const heldStart = Date.now();
    try {
      await drive(async () => Date.now() - heldStart >= holdMs, holdMs + 10_000, "the hold");
    } catch (error) {
      // A player death inside the hold ends it early, leaving heldMs short of holdMs; on a
      // target run the window checks below fail on it (`13` §12 judges A1 to A4 over the full
      // measured window). A record-only run keeps what it recorded.
      if (!/died first/.test(String(error))) throw error;
    }
    const heldMs = Date.now() - heldStart;

    // Let the frame in flight land before reading the rows, so the recorded window reaches the
    // end of the hold: the first callback runs after the last one was drawn, the second after
    // that row was pushed.
    await page.evaluate(
      () =>
        new Promise<void>((settled) => {
          requestAnimationFrame(() => requestAnimationFrame(() => settled()));
        }),
    );

    const all = await readRows(page);
    const atLoad = slice(all, loadFrame);
    const sample = bestLoadSample(atLoad)!;
    const failures = evaluateStressSample(sample, budgets, STRESS_ENEMY_ROWS);

    // Every frame drawn at the load, not only the heaviest by enemy rows.
    let framesAtLoad = 0;
    let maxCalls = 0;
    let maxTriangles = 0;
    let minEnemyRows = Infinity;
    for (let i = 0; i < atLoad.calls.length; i++) {
      minEnemyRows = Math.min(minEnemyRows, atLoad.enemyLive[i]!);
      if (atLoad.enemyLive[i]! < STRESS_ENEMY_ROWS) continue;
      framesAtLoad += 1;
      maxCalls = Math.max(maxCalls, atLoad.calls[i]!);
      maxTriangles = Math.max(maxTriangles, atLoad.triangles[i]!);
    }
    const first = sampleAt(all, 0);
    // The window's load profile: every frame from that observed frame to the end of the run,
    // and how many of them the enemy lane drew at the cap. Reported, not asserted.
    const windowLoad = {
      framesInWindow: atLoad.calls.length,
      framesAtCap: framesAtLoad,
      shareAtCap: atLoad.calls.length > 0 ? framesAtLoad / atLoad.calls.length : 0,
      minEnemyRowsInWindow: minEnemyRows,
    };

    // Frame times: recorded, asserted only on target hardware, and judged on A4's own
    // dropped-frame line.
    const summary = summariseFrameTimes(atLoad.frameMs, thresholds.droppedMs);
    const wholeRun = summariseFrameTimes(all.frameMs, thresholds.droppedMs);
    const softwareLabel = "software GL, timings not target";
    const unmeasured = "unmeasured on target";
    // Whether this run really held `13` §10's full measured window, the span §12 judges A1 to
    // A4 on. The target block below turns a "no" into a failing check; until then it keeps an
    // unmet window from being recorded as a verdict anywhere.
    const windowIsFull =
      heldMs >= TARGET_WINDOW_MS && summary !== null && summary.windowSeconds * 1000 >= heldMs;
    const shortWindow = "not judged: the hold did not run the full measured window (13 §12)";
    const judged = TARGET_HW && !host.softwareGl && windowIsFull;
    const targetRows = judged ? evaluateTargetRows(summary!, thresholds) : null;
    const targetRow = (id: string): unknown =>
      !TARGET_HW
        ? unmeasured
        : host.softwareGl
          ? softwareLabel
          : windowIsFull
            ? targetRows!.find((row) => row.id === id)
            : shortWindow;

    const scene =
      "The page plays Survival on Normal with the pinned test seed and the kiting bot; " +
      "this is the browser load, not the 13 §10 stress scene, so no row here measures " +
      "that scene (14 §15.5).";

    // Written before the assertions, so a failing run still leaves its evidence.
    writeFileSync(
      resolve(ARTIFACTS, "P3-render-counters.json"),
      `${JSON.stringify(
        {
          host,
          scene,
          timings: host.softwareGl ? softwareLabel : TARGET_HW ? "target hardware" : unmeasured,
          budgets: {
            drawCallsHigh: budgets.drawCalls,
            trianglesHigh: budgets.triangles,
            source: "13-performance.md section 7.1 and 7.2, read from the tables",
          },
          stressLoad: {
            requiredEnemyRows: STRESS_ENEMY_ROWS,
            enemyRowsAtSample: sample.enemyLive,
            projectileRowsAtSample: sample.projectileLive,
            framesAtLoad,
            peakEnemyRowsSeen: Math.max(peakSeen.enemyLive, ...atLoad.enemyLive),
            ...windowLoad,
          },
          counters: {
            sampleFrame: sample.index + loadFrame,
            callsAtSample: sample.calls,
            trianglesAtSample: sample.triangles,
            maxCallsAtLoad: maxCalls,
            maxTrianglesAtLoad: maxTriangles,
            firstFrame: { calls: first.calls, triangles: first.triangles },
            A7: {
              measured: maxCalls,
              budget: budgets.drawCalls,
              pass: maxCalls <= budgets.drawCalls,
            },
            A8: {
              measured: maxTriangles,
              budget: budgets.triangles,
              pass: maxTriangles <= budgets.triangles,
            },
          },
          frameTimes: {
            note: `${host.softwareGl ? softwareLabel : "hardware GL"}; recorded, not asserted off the target`,
            heldMs,
            atLoad: summary,
            wholeRun,
          },
          targetRows: {
            A1: targetRow("A1"),
            A2: targetRow("A2"),
            A3: targetRow("A3"),
            A4: targetRow("A4"),
            A12: unmeasured,
            L1: unmeasured,
          },
        },
        null,
        2,
      )}\n`,
      "utf8",
    );

    // The counter gate (`14` §15.3): the load is reached in the sampled frame, the counters are
    // above zero and move with the scene, and both are within the High-tier budgets.
    expect(
      failures,
      `the heaviest frame at the stress load (frame ${sample.index + loadFrame})`,
    ).toEqual([]);
    expect(framesAtLoad, "frames were drawn at the stress load").toBeGreaterThan(0);
    expect(maxCalls, "the load frames draw (calls > 0)").toBeGreaterThan(0);
    expect(maxTriangles, "the load frames submit triangles (triangles > 0)").toBeGreaterThan(0);
    expect(
      maxCalls,
      "no frame at the load exceeds the draw-call budget (13 §7.1)",
    ).toBeLessThanOrEqual(budgets.drawCalls);
    expect(
      maxTriangles,
      "no frame at the load exceeds the triangle budget (13 §7.2)",
    ).toBeLessThanOrEqual(budgets.triangles);
    expect(
      sample.calls,
      "the load draws more than the first frame (counters move with load)",
    ).toBeGreaterThan(first.calls);
    expect(
      sample.triangles,
      "the load submits more triangles than the first frame",
    ).toBeGreaterThan(first.triangles);

    if (TARGET_HW) {
      expect(summary, "frame times were recorded at the load").not.toBeNull();
      // `13` §12 gates A1 to A4 over the full measured window of `13` §10's stress scene, so a
      // target run must hold that window completely before any row of it is recorded or
      // asserted. A hold that ended early — the player dying, or the page stopping drawing
      // inside the hold — is a truncated window, not a measurement.
      expect(
        heldMs,
        "the hold ran the full measured window before A1 to A4 are recorded or asserted " +
          "(13 §12 judges those rows over the full measured window of 13 §10's scene; a window " +
          "cut short, by a player death for one, is not a measurement)",
      ).toBeGreaterThanOrEqual(TARGET_WINDOW_MS);
      expect(
        summary!.windowSeconds * 1000,
        "the frames recorded inside the hold cover the full measured window the A1 to A4 rows " +
          "are judged on (13 §12)",
      ).toBeGreaterThanOrEqual(heldMs);
      writeFileSync(
        resolve(ARTIFACTS, "P3-target-timings.json"),
        `${JSON.stringify(
          {
            host,
            scene,
            thresholdsSource: "13-performance.md section 12",
            windowLoad: { requiredEnemyRows: STRESS_ENEMY_ROWS, ...windowLoad },
            summary,
            rows: targetRows,
          },
          null,
          2,
        )}\n`,
        "utf8",
      );
      expect(targetRows, "A1 to A4 are judged (13 §12)").toHaveLength(4);
      for (const row of targetRows!) {
        expect(row.pass, `${row.id} ${row.criterion}: ${row.measured} (${row.threshold})`).toBe(
          true,
        );
      }
    }
    assertNoErrors(diagnostics);
  });
});
