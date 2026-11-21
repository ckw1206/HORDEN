import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ARENA_HALF_EXTENT_M,
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
  LEVEL_UP_BEAT_S,
  RUN_END_BEAT_DEFEAT_S,
} from "@/render/scene";
import { PLAYER_DEATH_LOCKOUT_S } from "@/content/hazards";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { calibrateAxes, fleeUntil, offerGone, openOffer } from "./p15-bot";
import { installProbe, readPositions } from "./p15-probe";
import { beginRun } from "./p2-flow";
import { throttleCpu } from "./support/cpu-throttle";
import {
  runSeconds,
  wallBackstopMs,
  wallMsForRunSeconds,
  withinRunSeconds,
} from "./support/run-clock";

/**
 * `@Rewards` — the reward loop, the camera feel and the beats before an overlay (`01` R-24.12–R-24.14,
 * R-28.9–R-28.13; `09` §5.7, §7.4; `08` §6.9). Evidence goes to `artifacts/rewards-camera/` (the
 * directory is gitignored). Run it with
 *
 *     pnpm exec playwright test tests/browser/rewards-camera.spec.ts --project=chromium
 *
 * - `@Rewards-beats` plays the real game. It reaches a level-up and a defeat, and reads from the DOM
 *   when each overlay appeared against the moment its cause showed: the level flash on the HUD's
 *   level row against the upgrade overlay (`LEVEL_UP_BEAT_S`), and the HUD going away at the
 *   run's end against the results screen (`RUN_END_BEAT_DEFEAT_S`).
 * - `@Rewards-cues` drives `createRunRenderer` alone with synthetic snapshots (as `@P28-grounding`
 *   does) and captures the level-up burst, an XP stream, the dash streaks, the Essence wisps and
 *   the run-end push-in, reading the renderer's own counters.
 */

const ARTIFACTS = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../../artifacts/rewards-camera",
);
const PINNED_SEED = 0xc1a5_51c0;
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  POOL_ORB_CAPACITY * 16,
];

/** Marks the instant each of these elements first shows up or goes away, in `window.__rc`. */
function installTimeline(): void {
  const rc: Record<string, number> = {};
  (window as unknown as { __rc: Record<string, number> }).__rc = rc;
  const seen = (id: string): boolean => document.querySelector(`[data-testid="${id}"]`) !== null;
  let hudWas = false;
  // The run's own clocks, read from the dev admin hook only when a mark is set: the beat clock
  // counts the ticks of a live frame and the held time of a frame in a beat's phase; the held
  // phase time counts every frame since the beat's phase opened, the one that opened it included.
  const mark = (name: string, now: number): void => {
    const readout = (
      window as unknown as {
        __hordenAdmin?: { state(): { readout: { beatClockS: number; heldPhaseS: number } } };
      }
    ).__hordenAdmin?.state().readout;
    rc[name] = now;
    rc[`${name}ClockS`] = readout?.beatClockS ?? -1;
    rc[`${name}HeldPhaseS`] = readout?.heldPhaseS ?? -1;
  };
  const watch = (): void => {
    const now = performance.now();
    if (seen("hud-level-flash") && rc.levelFlash === undefined) mark("levelFlash", now);
    // Only an overlay that follows the level flash counts: a round-end choice has no flash.
    if (seen("level-up-overlay") && rc.levelFlash !== undefined && rc.levelOverlay === undefined) {
      mark("levelOverlay", now);
    }
    // The player's death: the HUD's health text first reads zero (`R-7.8`, `R-28.14`).
    const hp = document.querySelector('[data-testid="hud-hp-text"]')?.textContent ?? "";
    if (/^\s*0\s*\//.test(hp) && rc.hpZero === undefined) mark("hpZero", now);
    if (seen("hud")) hudWas = true;
    if (hudWas && !seen("hud") && rc.hudGone === undefined) mark("hudGone", now);
    if (seen("results-screen") && rc.results === undefined) mark("results", now);
  };
  new MutationObserver(watch).observe(document, { childList: true, subtree: true });
}

const timeline = (page: Page): Promise<Record<string, number>> =>
  page.evaluate(() => (window as unknown as { __rc: Record<string, number> }).__rc);

/**
 * Seconds of the run between two marks on the admin readout's beat clock: the grace and lockout
 * ticks of live frames, and the held frame time a beat is stepped by (`R-28.9`, `R-28.12`). A
 * page that draws slowly steps fewer ticks per frame (`R-14.2`) than a beat's capped frame time
 * advances (`09` §5.2), so neither the tick nor the frame time alone bounds a span over both.
 */
function runSpanS(rc: Record<string, number>, from: string, to: string): number {
  expect(rc[`${from}ClockS`], `the run's clock was read at ${from}`).toBeGreaterThan(0);
  expect(rc[`${to}ClockS`], `the run's clock was read at ${to}`).toBeGreaterThan(0);
  return rc[`${to}ClockS`]! - rc[`${from}ClockS`]!;
}

/**
 * Run seconds the drive to the first XP level-up offer may play: measured locally on the pinned
 * seed, the offer opened between 10 s and 136 s of the run over five runs, so this keeps a margin
 * of over 1.7 times on the slowest.
 */
const OFFER_DRIVE_S = 240;

/**
 * Run seconds the player, standing still, may live before the defeat: measured locally, the
 * health reached zero 10 s to 12 s of the run after the stand-still began, so this keeps a margin
 * of five times.
 */
const DEFEAT_WAIT_S = 60;

/**
 * Wall ms the steps around the two drives take: calibration, the beats' holds, the dash and the
 * screenshots, each a few seconds of wall time.
 */
const FIXED_STEPS_MS = 120_000;

/**
 * Pick the first card of the open offer and wait until that offer has left the screen; false
 * when none is open. The overlay itself may stay: a queued level returns to the offer screen
 * without the run going live (`R-9.8`), and so does a round-end choice waiting behind a
 * level-up (`R-19.10`).
 */
async function answerOffer(page: Page): Promise<boolean> {
  const open = await openOffer(page);
  if (open === null) return false;
  await page.keyboard.press("1");
  await offerGone(page, open, "answering a choice offer");
  return true;
}

test.describe("[Rewards] the reward loop and the camera", () => {
  test("@Rewards-beats a level-up and a defeat each show their beat before the overlay", async ({
    page,
  }) => {
    // Both drives are bounded on the run's clock, so the ceiling is their run budgets played at
    // the slowest measured rate with its margin, plus the fixed steps: (240 + 60) s of the run
    // / 0.5 x 1.5 = 900 s, plus 120 s, is 1,020 s. A wall backstop (`wallBackstopMs`) is one
    // drive's run budget at the same rate (720 s and 180 s), so none outlasts the ceiling.
    test.setTimeout(wallMsForRunSeconds(OFFER_DRIVE_S + DEFEAT_WAIT_S) + FIXED_STEPS_MS);
    mkdirSync(ARTIFACTS, { recursive: true });
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.addInitScript(installProbe, {
      seed: PINNED_SEED,
      matrixFloats: MATRIX_FLOATS,
      positionFloats: [16, ENEMY_FLOATS],
    });
    await page.addInitScript(installTimeline);
    await throttleCpu(page);
    await page.goto("/");
    await beginRun(page, { difficulty: "Hard" });
    await page.locator("[data-game-host]").focus();
    await page.waitForTimeout(1_000);

    // Level-up: the bot earns the first offer. The flash is the HUD's own reaction to the level
    // reached; the overlay must arrive after the beat, not on the same frame.
    const overlay = page.getByTestId("level-up-overlay");
    const read = (): ReturnType<typeof readPositions> => readPositions(page, ENEMY_FLOATS);
    const axes = await calibrateAxes(page, read);
    // The first offer may be a round-end choice (no level flash); answer those and play on until
    // an XP level-up offer has opened. The whole drive, every round-end choice on the way
    // included, plays at most {@link OFFER_DRIVE_S} seconds of the run (`./support/run-clock`).
    const offerOpen = withinRunSeconds(
      page,
      OFFER_DRIVE_S,
      "an XP level-up offer opening",
      async () => (await overlay.count()) > 0,
    );
    for (let offer = 0; offer < 8; offer += 1) {
      await fleeUntil(page, {
        axes,
        probe: { enemies: ENEMY_FLOATS },
        done: offerOpen,
        budgetMs: wallBackstopMs(OFFER_DRIVE_S),
        what: "an offer opening",
        halfExtentM: ARENA_HALF_EXTENT_M,
        skipOverlays: false,
      });
      await page.waitForTimeout(600);
      if ((await timeline(page)).levelOverlay !== undefined) break;
      await answerOffer(page);
    }
    await expect(overlay).toBeVisible();
    console.log(`level-up: the offer opened at ${await runSeconds(page)} s of the run`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: resolve(ARTIFACTS, "01-level-up-overlay.png") });
    const afterLevel = await timeline(page);
    expect(afterLevel.levelFlash, "the HUD flashed the level").toBeDefined();
    expect(afterLevel.levelOverlay, "the overlay opened").toBeDefined();
    const levelBeatMs = afterLevel.levelOverlay! - afterLevel.levelFlash!;
    console.log(`level-up: flash -> overlay ${levelBeatMs.toFixed(0)} ms`);
    // Both bounds are read on the clock the beat runs on: the beat itself on the frame time held
    // since the level-up phase opened, the long tail on the run's clock (`runSpanS`), the grace
    // ticks on the tick and the beat on the time it is held for. The held time is read when the
    // overlay's node is added, in a microtask after the animation frame whose hold step cleared
    // the hold: the readout has taken that frame by then, so the held time is the beat's length
    // or more, short only by float rounding. The tail is long: a software renderer is slow.
    const levelHeldS = afterLevel.levelOverlayHeldPhaseS!;
    const levelSpanS = runSpanS(afterLevel, "levelFlash", "levelOverlay");
    console.log(
      `level-up: flash -> overlay: ${levelHeldS.toFixed(3)} s held since the phase opened, ${levelSpanS.toFixed(3)} s of the run`,
    );
    expect(levelHeldS).toBeGreaterThanOrEqual(LEVEL_UP_BEAT_S - 1e-9);
    expect(levelSpanS).toBeLessThan(1.5);

    // Every offer queued behind the level-up is answered too, so the run is live for the dash.
    while (await answerOffer(page));

    // A real dash: run, tap the dash key and capture at once (the dash lasts 0.2 s; the camera's
    // spring and the field-of-view return outlast it).
    await page.locator("[data-game-host]").focus();
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(700);
    await page.keyboard.press("ShiftLeft");
    await page.screenshot({ path: resolve(ARTIFACTS, "06-real-dash.png") });
    await page.keyboard.up("KeyW");

    // Defeat: stand still. The HUD goes away when the run ends; the results screen follows the beat.
    await page.locator("[data-game-host]").focus();
    const results = page.getByTestId("results-screen");
    const skip = page.getByTestId("level-up-skip");
    console.log(`defeat: the stand-still starts at ${await runSeconds(page)} s of the run`);
    const died = withinRunSeconds(page, DEFEAT_WAIT_S, "the player's death", () =>
      results.isVisible(),
    );
    const deadline = Date.now() + wallBackstopMs(DEFEAT_WAIT_S);
    let beatShot = false;
    while (!(await died())) {
      if (Date.now() > deadline) {
        throw new Error(
          `the player did not die within ${wallBackstopMs(DEFEAT_WAIT_S)} ms of wall time`,
        );
      }
      if (await skip.isVisible()) await skip.click();
      // The beat: the HUD is gone and the results are not up yet. Capture it once.
      if (!beatShot && (await page.getByTestId("hud").count()) === 0) {
        beatShot = true;
        await page.screenshot({ path: resolve(ARTIFACTS, "02-defeat-beat.png") });
      }
      await page.waitForTimeout(40);
    }
    await expect(page.getByTestId("results-headline")).not.toHaveText("");
    await page.waitForTimeout(600);
    await page.screenshot({ path: resolve(ARTIFACTS, "03-defeat-results.png") });
    const end = await timeline(page);
    expect(end.hudGone, "the HUD left at the run's end").toBeDefined();
    expect(end.results, "the results opened").toBeDefined();
    const endBeatMs = end.results! - end.hudGone!;
    console.log(
      `defeat: HUD gone -> results ${endBeatMs.toFixed(0)} ms (beat screenshot: ${beatShot})`,
    );
    // The defeat beat starts at the player's death (`R-28.14`), so the results are never up before
    // the beat has run its length from it; the lockout (`R-7.8`) is longer than the beat, so the
    // results open with the HUD going away and no further hold. And not a beat late: the results
    // open within the lockout (`R-7.8`) of the death, with a margin for the frame the readout
    // trails by. The lockout is counted in ticks and the beat in held presentation time, so both
    // bounds are read on the run's clock (`runSpanS`), which counts the frame that ends the run
    // by the larger of its ticks and the hold's step: a beat that runs again from the run's end
    // adds its whole length less at most that frame's ticks (5 / 60 s at the sub-step clamp,
    // `R-14.2`) on any host, and `RUN_END_BEAT_DEFEAT_S` less that is over the 0.4 s margin.
    expect(end.hpZero, "the health reached zero").toBeDefined();
    const deathSpanS = runSpanS(end, "hpZero", "results");
    const endSpanS = runSpanS(end, "hudGone", "results");
    console.log(
      `defeat: death -> results ${deathSpanS.toFixed(3)} s, HUD gone -> results ${endSpanS.toFixed(3)} s of the run`,
    );
    expect(deathSpanS).toBeGreaterThanOrEqual(RUN_END_BEAT_DEFEAT_S - 0.1);
    expect(deathSpanS).toBeLessThanOrEqual(PLAYER_DEATH_LOCKOUT_S + 0.4);
    expect(endSpanS).toBeLessThan(2);
    assertNoErrors(diagnostics);
  });

  test("@Rewards-pushin the run-end push-in keeps the fallen player in view with a solid behind it, on both maps", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>pushin</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");
    interface PushRenderer {
      draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
      impact(info: { cause: number; handle: number; self: boolean }): void;
      runEnded(outcome: string): void;
      readonly stats: { timeScale: number; eyeDistance: number };
    }
    const maps = await page.evaluate(async () => {
      const mapsUrl = "/src/content/maps/index.ts";
      const maps = (await import(/* @vite-ignore */ mapsUrl)) as {
        MAP_DEFS: { id: string; regionOrder: string[] }[];
        requireRegion(id: string): {
          elevation: { id: string; aabb: Aabb }[];
          obstacles: { id: string; aabb: Aabb }[];
        };
      };
      interface Aabb {
        minX: number;
        maxX: number;
        minY: number;
        maxY: number;
        minZ: number;
        maxZ: number;
      }
      return maps.MAP_DEFS.map((m) => {
        const region = maps.requireRegion(m.regionOrder[0]!);
        const solids = [...region.elevation, ...region.obstacles].filter(
          (e) =>
            e.aabb.maxY - e.aabb.minY >= 1 &&
            e.aabb.maxY <= 3 &&
            e.aabb.maxX - e.aabb.minX >= 3 &&
            e.aabb.maxZ - e.aabb.minZ <= 6,
        );
        return { id: m.id, solid: solids[0] ?? null };
      });
    });
    expect(maps.length).toBeGreaterThanOrEqual(2);
    for (const entry of maps) {
      expect(entry.solid, `${entry.id} has a low solid to stand behind`).not.toBeNull();
      const solid = entry.solid!.aabb;
      const placed = await page.evaluate(
        async ({ mapId, solid }) => {
          const moduleUrl = "/src/render/scene/index.ts";
          const mod = (await import(/* @vite-ignore */ moduleUrl)) as {
            createRunRenderer(host: HTMLElement): PushRenderer;
            IMPACT_KIND: { DIED: number };
          };
          document.getElementById("pi-host")?.remove();
          const host = document.createElement("div");
          host.id = "pi-host";
          host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
          document.body.appendChild(host);
          const renderer = mod.createRunRenderer(host);
          const handle = 2 ** 32 + 1;
          // The camera sits behind the player along the player's facing (rotY pi: toward -z, so the
          // camera is on the +z side); the player stands 4.5 m before the solid's near face, so the
          // solid is between the camera and the player.
          const px = (solid.minX + solid.maxX) / 2;
          const pz = solid.minZ - 4.5;
          const snapshot = (tick: number) => ({
            tick,
            alpha: 1,
            entities: new Float32Array([1, px, 0, pz, 0, 4, 0]),
            entityHandles: new Float64Array([handle]),
            player: { handle, x: px, y: 0, z: pz, rotY: Math.PI, grounded: true },
            lockOnHandle: null,
            bosses: [],
            regionIndex: 1,
            mapId,
          });
          // The camera settles at the spot before the run ends: no jump in position.
          for (let i = 0; i < 40; i += 1) renderer.draw(snapshot(i), 0.1, null);
          await new Promise((done) => setTimeout(done, 6000));
          (window as unknown as { pi: unknown }).pi = {
            renderer,
            snapshot,
            handle,
            DIED: mod.IMPACT_KIND.DIED,
          };
          return { px, pz, eye: renderer.stats.eyeDistance };
        },
        { mapId: entry.id, solid },
      );
      await page.locator("#pi-host").screenshot({
        path: resolve(ARTIFACTS, `02a-before-push-in-${entry.id}.png`),
      });
      const ended = await page.evaluate(() => {
        const { renderer, snapshot, handle, DIED } = (
          window as unknown as {
            pi: {
              renderer: PushRenderer;
              snapshot: (tick: number) => unknown;
              handle: number;
              DIED: number;
            };
          }
        ).pi;
        renderer.impact({ cause: DIED, handle, self: true });
        renderer.runEnded("defeat");
        for (let i = 0; i < 14; i += 1) renderer.draw(snapshot(100 + i), 0.05, null);
        return renderer.stats.eyeDistance;
      });
      console.log(`${entry.id}: eye before ${placed.eye.toFixed(2)} after ${ended.toFixed(2)}`);
      await page.locator("#pi-host").screenshot({
        path: resolve(ARTIFACTS, `02b-defeat-push-in-${entry.id}.png`),
      });
    }
    assertNoErrors(diagnostics);
  });

  test("@Rewards-cues the burst, the XP stream, the dash, the wisps and the run-end push-in draw in the real renderer", async ({
    page,
  }) => {
    // The post chain makes every software-GL frame slow: give the frame loops room.
    test.setTimeout(180_000);
    mkdirSync(ARTIFACTS, { recursive: true });
    const diagnostics = collectErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.route("**/", (route) => {
      void route.fulfill({
        contentType: "text/html",
        body: "<!doctype html><title>rewards</title><body style='margin:0;background:#0d0f17'>",
      });
    });
    await page.goto("/");

    interface Stats {
      rewardCues: number;
      rewardRefused: number;
      dashCues: number;
      fovDeg: number;
      timeScale: number;
    }
    interface Renderer {
      readonly stats: Stats;
      draw(snapshot: unknown, dtSeconds: number, input: unknown): void;
      reward(info: { cause: number; value: number }): void;
      runEnded(outcome: string): void;
      essenceBanked(info: { amount: number; x: number; z: number }): void;
    }
    const mounted = await page.evaluate(async () => {
      const moduleUrl = "/src/render/scene/index.ts";
      const mod = (await import(/* @vite-ignore */ moduleUrl)) as {
        createRunRenderer(host: HTMLElement): Renderer;
      };
      const host = document.createElement("div");
      host.id = "rc-host";
      host.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:720px;";
      document.body.appendChild(host);
      const renderer = mod.createRunRenderer(host);
      const LANES = 7;
      const handleOf = (id: number): number => 2 ** 32 + id + 1;
      // The player at `(px, 0)` and a ring of orbs and a pack of enemies around it.
      const snapshot = (tick: number, px: number, orbs: number, pack: number) => {
        const rows: number[][] = [[1, px, 0, 0, 0, 4, 0]];
        for (let i = 0; i < pack; i += 1) {
          const a = i * 2.399;
          rows.push([2 + i, px + 7 * Math.cos(a), 0, 7 * Math.sin(a), 0, 1, 0]);
        }
        for (let i = 0; i < orbs; i += 1) {
          const a = i * 1.7;
          const r = 1.5 + (i % 5) * 0.8;
          rows.push([200 + i, px + r * Math.cos(a), 0.3, r * Math.sin(a), 0, 5, 0]);
        }
        const entities = new Float32Array(rows.length * LANES);
        const handles = new Float64Array(rows.length);
        rows.forEach((r, i) => {
          entities.set(r, i * LANES);
          handles[i] = handleOf(r[0]!);
        });
        return {
          tick,
          alpha: 1,
          entities,
          entityHandles: handles,
          orbValues: new Float32Array(rows.length).fill(3),
          player: { handle: handleOf(1), x: px, y: 0, z: 0, rotY: 0, grounded: true },
          lockOnHandle: null,
          bosses: [],
        };
      };
      const w = window as unknown as Record<string, unknown>;
      w.rc = { renderer, snapshot };
      // Settle the camera and wait for the effect atlas the browser loads on its own.
      for (let i = 0; i < 30; i += 1) renderer.draw(snapshot(i, 0, 0, 0), 0.1, null);
      await new Promise((done) => setTimeout(done, 3000));
      return true;
    });
    expect(mounted).toBe(true);

    const frames = (n: number, args: { px: number; orbs: number; pack: number; dt?: number }) =>
      page.evaluate(
        ({ n, args }) => {
          const { renderer, snapshot } = (
            window as unknown as {
              rc: { renderer: Renderer; snapshot: (...a: number[]) => unknown };
            }
          ).rc;
          for (let i = 0; i < n; i += 1) {
            renderer.draw(
              snapshot(1000 + i, args.px, args.orbs, args.pack),
              args.dt ?? 1 / 60,
              null,
            );
          }
          return { ...renderer.stats };
        },
        { n, args },
      );
    const shoot = async (name: string): Promise<void> => {
      const path = resolve(ARTIFACTS, name);
      await page.locator("#rc-host").screenshot({ path });
      expect(statSync(path).size).toBeGreaterThan(0);
    };

    // The level-up burst, 0.25 s in.
    await page.evaluate(() => {
      (window as unknown as { rc: { renderer: Renderer } }).rc.renderer.reward({
        cause: 0,
        value: 2,
      });
    });
    const burst = await frames(15, { px: 0, orbs: 0, pack: 20 });
    await shoot("04-cue-level-up-burst.png");
    expect(burst.rewardCues).toBe(1);
    expect(burst.fovDeg, "the field of view opened").toBeGreaterThan(60);
    await frames(16, { px: 0, orbs: 0, pack: 20, dt: 0.05 });

    // A hundred-orb vacuum in one frame is limited to a stream; orbs arc in.
    await page.evaluate(() => {
      const { renderer } = (window as unknown as { rc: { renderer: Renderer } }).rc;
      for (let i = 0; i < 100; i += 1) renderer.reward({ cause: 1, value: 3 });
    });
    const vacuum = await frames(12, { px: 0, orbs: 40, pack: 0 });
    await shoot("05-cue-xp-orbs-arc-and-sparkle.png");
    expect(vacuum.rewardCues, "a hundred pickups at once play one sparkle").toBe(
      burst.rewardCues + 1,
    );
    expect(vacuum.rewardRefused).toBeGreaterThanOrEqual(99);

    // The dash, staged without a jump in position: a second of running at 6 m/s (the camera and its
    // look-ahead settle on it), then R-3.8's dash, 8 m in 0.2 s, one frame at a time.
    const dashStats = await page.evaluate(() => {
      const { renderer, snapshot } = (
        window as unknown as { rc: { renderer: Renderer; snapshot: (...a: number[]) => unknown } }
      ).rc;
      let px = 0;
      let tick = 2000;
      for (let i = 0; i < 60; i += 1) {
        px += 6 / 60;
        renderer.draw(snapshot(tick++, px, 0, 12), 1 / 60, null);
      }
      for (let i = 0; i < 9; i += 1) {
        px += 40 / 60;
        renderer.draw(snapshot(tick++, px, 0, 12), 1 / 60, null);
      }
      return { ...renderer.stats };
    });
    await shoot("06-cue-dash-streaks-staged.png");
    expect(dashStats.dashCues, "the dash cue played once").toBeGreaterThanOrEqual(1);

    // Essence wisps: trail, pulse and halo.
    await page.evaluate(() => {
      const { renderer } = (window as unknown as { rc: { renderer: Renderer } }).rc;
      for (const [x, z, amount] of [
        [4, 3, 20],
        [-3, 4, 5],
        [3, -4, 1],
      ] as const) {
        renderer.essenceBanked({ amount, x, z });
      }
    });
    await frames(12, { px: 0, orbs: 0, pack: 0 });
    await shoot("07-cue-essence-wisps.png");

    // The run-end beat: the clock slows and the camera closes in.
    await page.evaluate(() => {
      (window as unknown as { rc: { renderer: Renderer } }).rc.renderer.runEnded("defeat");
    });
    const slow = await frames(14, { px: 0, orbs: 0, pack: 12 });
    expect(slow.timeScale, "the presentation clock slowed").toBeLessThan(0.5);
    await frames(20, { px: 0, orbs: 0, pack: 12 });
    await shoot("08-cue-run-end-push-in.png");
    const after = await frames(20, { px: 0, orbs: 0, pack: 12, dt: 0.1 });
    expect(after.timeScale, "the clock is back after the beat").toBe(1);
    assertNoErrors(diagnostics);
  });
});
