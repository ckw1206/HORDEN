import { test, expect, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ARENA_HALF_EXTENT_M,
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "@/render/scene";
import { SKIP_ESSENCE } from "@/sim/progression";
import { assertNoErrors, collectErrors } from "./m0-canvas.assert";
import { beginRun, beginRunFromCamp, openCamp } from "./p2-flow";
import {
  calibrateAxes,
  fleeUntil,
  offerGone,
  openOffer,
  someDemonMoved,
  startRegionBoxes,
  type DriveTally,
  type KeyAxes,
} from "./p15-bot";
import { installProbe, kindsDrawn, readPositions, readProbe } from "./p15-probe";
import { decodePngStats } from "./png-decode";
import { throttleCpu } from "./support/cpu-throttle";
import { wallBackstopMs, wallMsForRunSeconds, withinRunSeconds } from "./support/run-clock";

/**
 * `[P2]` — the menus, hub, kinematics, boss and save-flow gate (`15-roadmap.md` §12 P2, `14`
 * §15.5; charter §6.5).
 *
 * It runs in the `production` Playwright project, against `vite build` served by `vite
 * preview`. Like the P1 and P1.5 gates, everything is observed from outside the page: the DOM a
 * player sees (`data-testid` values owned by `ui/**`) and the matrices the renderer uploads to
 * the GPU (`./p15-probe`). The run seed is pinned through the page's entropy source; the app is
 * not told and no sim constant changes (`DECISIONS.md` D-94). The spec runs in real time.
 *
 * A full Classic victory takes about 18 real minutes in a browser, so it is proven by the
 * headless bot gate (`tests/headless/p2-classic-victory.test.ts`); this gate proves the flow and
 * the surfaces (`DECISIONS.md` D-285; the HUD objective is not asserted, D-407):
 *
 * - `flow`: Start, Boot, Main menu, Character select (a locked creature cannot advance, Emberling
 *   is selected), Mode select (Classic, Normal), Begin run; the HUD shows the region name, wave
 *   strip, dash pips, ability bar and the run-currency row, whose figure rises above zero as the
 *   run banks Essence; a jump changes the player's drawn height and a dash moves it further than
 *   a walk of the same duration.
 * - `save`: Pause, Settings (sensitivity persists across a reload, disabled controls are
 *   labelled), Exit (confirm), results (abandoned), Keep progress, Main menu shows the raised
 *   Essence balance and a reload keeps it; a second run that is not kept leaves it unchanged.
 * - `survival`: Survival on Normal until the first periodic boss, whose bar appears.
 *
 * **Vacuity controls (`14` §15.4).** The jump and dash readers are run against a paused page (`R-14.5`)
 * and must report no movement; the dash reader is also run with no `Shift` press; a Survival run
 * with no input must end without a boss bar; a run that is not kept leaves the balance unchanged.
 *
 * Artifacts go to `artifacts/browser/`.
 */

const ARTIFACTS = resolve(dirname(fileURLToPath(import.meta.url)), "../../artifacts/browser");
const COUNTERS = resolve(ARTIFACTS, "P2-counters.json");

/**
 * The run seed the page's entropy source returns. Seed 0xc1a551c1, chosen from 0xc1a551c0 upward
 * on the production build once big props block and the director places on the region (D-526):
 * the survival drive died before the first boss on 0xc1a551c0.
 */
/** First draw on a 2-vCPU software-GL runner: shader compiles can outrun Playwright's 5 s poll default. */
const FIRST_DRAW_MS = 60_000;
const PINNED_SEED = 0xc1a5_51c1;

/** Float lengths of the instance-matrix buffers, one per lane class (`09` §3.1). */
const ENEMY_FLOATS = ENEMY_INSTANCE_CAPACITY * 16;
const ORB_FLOATS = POOL_ORB_CAPACITY * 16;
const MATRIX_FLOATS = [
  PLAYER_INSTANCE_CAPACITY * 16,
  ENEMY_FLOATS,
  PROJECTILE_INSTANCE_CAPACITY * 16,
  ORB_FLOATS,
];

const NOT_IN_PHASE = "not in this phase";

/** The draw-call budget of `13` §7.1, High tier. */
const DRAW_CALL_BUDGET = 150;

async function prepare(page: Page): Promise<void> {
  await page.addInitScript(installProbe, {
    seed: PINNED_SEED,
    matrixFloats: MATRIX_FLOATS,
    positionFloats: [16, ENEMY_FLOATS, ORB_FLOATS],
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  mkdirSync(ARTIFACTS, { recursive: true });
}

const read = (page: Page) => (): ReturnType<typeof readPositions> =>
  readPositions(page, ENEMY_FLOATS);

function mergeCounters(update: Record<string, unknown>): void {
  const current: Record<string, unknown> = existsSync(COUNTERS)
    ? (JSON.parse(readFileSync(COUNTERS, "utf8")) as Record<string, unknown>)
    : {};
  writeFileSync(COUNTERS, `${JSON.stringify({ ...current, ...update }, null, 2)}\n`, "utf8");
}

async function assertPng(path: string): Promise<void> {
  expect(statSync(path).size, `${path} must be non-empty`).toBeGreaterThan(0);
  const stats = decodePngStats(path, [13, 15, 23]);
  expect(stats.distinctColours, `${path} must not be a flat frame`).toBeGreaterThan(3);
}

async function shot(page: Page, name: string): Promise<void> {
  const path = resolve(ARTIFACTS, name);
  // A failed drive can leave the software renderer wedged with a CDP backlog; an
  // unbounded screenshot would then hold the test hostage until its whole budget is
  // gone. Bound each attempt, retry once after a drain pause, then fail honestly.
  try {
    await page.screenshot({ path, timeout: 30_000 });
  } catch {
    await page.waitForTimeout(2_000);
    await page.screenshot({ path, timeout: 30_000 });
  }
  await assertPng(path);
}

/** The player matrix as last uploaded, or null. */
async function playerMatrix(page: Page): Promise<number[] | null> {
  return page.evaluate(() => {
    const s = (
      window as unknown as {
        __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
      }
    ).__p15Probe;
    for (const buffer of s.buffers) {
      if (buffer.floats === 16 && buffer.data !== null && buffer.data[15] === 1) {
        return Array.from(buffer.data);
      }
    }
    return null;
  });
}

interface Sample {
  readonly minY: number;
  readonly maxY: number;
  readonly endY: number;
  readonly startX: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endZ: number;
}

/**
 * Sample the drawn player until it has lifted and come back to `ground`, however long that takes
 * on this machine (bounded by a generous timeout). The promise is returned unawaited by the caller.
 */
function sampleJump(page: Page, ground: number): Promise<Sample> {
  return page.evaluate(
    ([groundY, timeoutMs]) =>
      new Promise<Sample>((resolveSample, reject) => {
        const s = (
          window as unknown as {
            __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
          }
        ).__p15Probe;
        let minY = groundY!;
        let maxY = groundY!;
        let x = 0;
        let z = 0;
        const began = performance.now();
        const tick = (): void => {
          for (const buffer of s.buffers) {
            if (buffer.floats === 16 && buffer.data !== null && buffer.data[15] === 1) {
              const y = buffer.data[13]!;
              x = buffer.data[12]!;
              z = buffer.data[14]!;
              minY = Math.min(minY, y);
              maxY = Math.max(maxY, y);
              if (maxY - groundY! > 0.5 && Math.abs(y - groundY!) < 0.1) {
                resolveSample({ minY, maxY, endY: y, startX: x, startZ: z, endX: x, endZ: z });
                return;
              }
            }
          }
          if (performance.now() - began > timeoutMs!) reject(new Error("the jump never landed"));
          else requestAnimationFrame(tick);
        };
        tick();
      }),
    [ground, 60_000] as const,
  );
}

/**
 * Sample the player's drawn matrix every animation frame for `ms`, in the page. The promise is
 * returned unawaited by the caller so keys can be pressed meanwhile.
 */
function sampleWindow(page: Page, ms: number): Promise<Sample> {
  return page.evaluate(
    (windowMs) =>
      new Promise<Sample>((resolveSample) => {
        const s = (
          window as unknown as {
            __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
          }
        ).__p15Probe;
        const matrix = (): Float32Array | null => {
          for (const buffer of s.buffers) {
            if (buffer.floats === 16 && buffer.data !== null && buffer.data[15] === 1) {
              return buffer.data;
            }
          }
          return null;
        };
        const first = matrix();
        if (first === null) throw new Error("the player has not been drawn");
        const start = { x: first[12]!, z: first[14]! };
        let minY = first[13]!;
        let maxY = first[13]!;
        let endY = first[13]!;
        let end = start;
        const began = performance.now();
        const tick = (): void => {
          const m = matrix();
          if (m !== null) {
            minY = Math.min(minY, m[13]!);
            maxY = Math.max(maxY, m[13]!);
            endY = m[13]!;
            end = { x: m[12]!, z: m[14]! };
          }
          if (performance.now() - began < windowMs) requestAnimationFrame(tick);
          else {
            resolveSample({
              minY,
              maxY,
              endY,
              startX: start.x,
              startZ: start.z,
              endX: end.x,
              endZ: end.z,
            });
          }
        };
        requestAnimationFrame(tick);
      }),
    ms,
  );
}

/** One reading of the drawn player against the dash recharge clock. */
interface RechargeSample {
  /** Share of the dash recharge still to run, `100..0` (the HUD's recharging pip). */
  readonly left: number;
  readonly x: number;
  readonly z: number;
}

/**
 * Dash from a standstill with `KeyW` held, in the page, and read the drawn player against the
 * dash recharge until the charge is back. The recharge is one timer of fixed length that starts
 * on the tick the dash spends its charge (`R-3.9`, `R-3.16`) and the HUD publishes the share of
 * it still to run on the recharging pip, so that share is a clock in run time: equal shares are
 * equal run durations however slowly the frames arrive. Both keys go down in one task, so they
 * reach the run in one input frame and the dash starts from the standing position along `KeyW`
 * (`R-3.8`). A reading is kept only on a frame where the published share changed, when the pip
 * and the drawn player belong to the same publish. The first reading is the standing player at
 * the full recharge; the last is the player when the charge returned.
 */
function sampleDashRecharge(page: Page): Promise<RechargeSample[]> {
  return page.evaluate(
    (timeoutMs) =>
      new Promise<RechargeSample[]>((resolveSamples, reject) => {
        const s = (
          window as unknown as {
            __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
          }
        ).__p15Probe;
        const matrix = (): Float32Array | null => {
          for (const buffer of s.buffers) {
            if (buffer.floats === 16 && buffer.data !== null && buffer.data[15] === 1) {
              return buffer.data;
            }
          }
          return null;
        };
        const send = (type: "keydown" | "keyup", code: string): void => {
          const target = document.querySelector("canvas") ?? document.body;
          target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
        };
        const pip = (): HTMLElement | null =>
          document.querySelector<HTMLElement>('[data-testid="hud-dash-pip-1"]');
        const samples: RechargeSample[] = [];
        const began = performance.now();
        let stillFrames = 0;
        let lastX = Number.NaN;
        let lastZ = Number.NaN;
        let pressed = false;
        let shiftHeld = false;
        let lastLeft = 100;
        const finish = (error: Error | null): void => {
          if (shiftHeld) send("keyup", "ShiftLeft");
          if (pressed) send("keyup", "KeyW");
          if (error === null) resolveSamples(samples);
          else reject(error);
        };
        const tick = (): void => {
          const m = matrix();
          const el = pip();
          if (performance.now() - began > timeoutMs) {
            finish(
              new Error(
                `the dash recharge was not read to its end: pressed ${String(pressed)}, ` +
                  `${samples.length} readings, pip ${el?.dataset["state"] ?? "absent"}`,
              ),
            );
            return;
          }
          if (m !== null && el !== null) {
            const x = m[12]!;
            const z = m[14]!;
            const state = el.dataset["state"];
            if (!pressed) {
              // Stand still with the charge ready before the keys go down.
              stillFrames = x === lastX && z === lastZ && state === "lit" ? stillFrames + 1 : 0;
              lastX = x;
              lastZ = z;
              if (stillFrames >= 5) {
                samples.push({ left: 100, x, z });
                send("keydown", "KeyW");
                send("keydown", "ShiftLeft");
                pressed = true;
                shiftHeld = true;
              }
            } else if (state === "recharging") {
              if (shiftHeld) {
                send("keyup", "ShiftLeft");
                shiftHeld = false;
              }
              const left = Number(el.style.getPropertyValue("--hz-recharge"));
              if (Number.isFinite(left) && left < lastLeft) {
                lastLeft = left;
                samples.push({ left, x, z });
              }
            } else if (state === "lit" && lastLeft < 100) {
              samples.push({ left: 0, x, z });
              finish(null);
              return;
            }
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      }),
    120_000,
  );
}

/**
 * Metres the drawn player covered between two shares of the dash recharge, `fromLeft` down to
 * `toLeft`: the position at each share is interpolated between the two readings around it.
 */
function metresOverRecharge(
  samples: readonly RechargeSample[],
  fromLeft: number,
  toLeft: number,
): number {
  const at = (left: number): { x: number; z: number } => {
    for (let i = 1; i < samples.length; i += 1) {
      const a = samples[i - 1]!;
      const b = samples[i]!;
      if (a.left >= left && b.left <= left) {
        const t = a.left === b.left ? 0 : (a.left - left) / (a.left - b.left);
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      }
    }
    throw new Error(`no dash recharge reading around ${left}%`);
  };
  const from = at(fromLeft);
  const to = at(toLeft);
  return Math.hypot(to.x - from.x, to.z - from.z);
}

/** The widest gap between two consecutive recharge readings, in percent of the recharge. */
function widestRechargeGap(samples: readonly RechargeSample[]): number {
  let widest = 0;
  for (let i = 1; i < samples.length; i += 1) {
    widest = Math.max(widest, samples[i - 1]!.left - samples[i]!.left);
  }
  return widest;
}

const litPips = (page: Page): Promise<number> =>
  page.locator('[data-testid^="hud-dash-pip-"][data-state="lit"]').count();

/**
 * The H8 run-currency figure, read from the pause menu's Run so far (`08` §6.2: it is not on
 * the HUD). Pauses the run the way a hidden page does (`R-14.5`), reads it and resumes.
 */
async function runEssence(page: Page): Promise<number> {
  await setHidden(page, true);
  try {
    await expect(page.getByTestId("pause-menu")).toBeVisible({ timeout: 2_000 });
    await page.getByTestId("pause-tab-run").click();
    const text = (
      (await page.getByTestId("pause-stat-essence").locator("dd").textContent()) ?? ""
    ).trim();
    const match = /^(\d+)$/.exec(text);
    if (match === null) throw new Error(`no run Essence figure in "${text}"`);
    return Number(match[1]);
  } finally {
    await setHidden(page, false);
    if ((await page.getByTestId("pause-menu").count()) > 0) {
      await page.getByTestId("pause-resume").click();
      await expect(page.getByTestId("pause-menu")).toHaveCount(0);
    }
    await page.locator("[data-game-host]").focus();
  }
}

const planar = (s: Sample): number => Math.hypot(s.endX - s.startX, s.endZ - s.startZ);

/** Pause the run the way a hidden page does (`R-14.5`). */
async function setHidden(page: Page, hidden: boolean): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
}

/**
 * Pause the run the way a hidden page does (`R-14.5`). A choice overlay that opened in the
 * meantime is answered first, and answered until none is open: only a live phase
 * (`RUN_ACTIVE`/`BOSS_INTRO`) pauses when the page hides, so hiding over an open offer shows
 * no pause menu. Level-up offers are picked and round-end offers skipped, counted into the
 * tally when one is given. A run that has ended can no longer pause, so it fails the wait at
 * once under its own name. Offers are answered outside the pause wait, and the time spent on
 * them does not count against it: an offer that will not close fails as that offer
 * ({@link offerGone}), not as a page that would not pause.
 */
async function openPause(page: Page, tally?: DriveTally): Promise<void> {
  let deadline = Date.now() + PAUSE_WAIT_MS;
  for (;;) {
    if ((await page.getByTestId("results-screen").count()) > 0) {
      throw new Error("the run ended before it could be paused (R-7.8, R-14.5)");
    }
    const answering = Date.now();
    while ((await page.getByTestId("level-up-overlay").count()) > 0) {
      await answerOverlay(page, tally);
    }
    deadline += Date.now() - answering;
    await setHidden(page, true);
    const paused = (await page.getByTestId("pause-menu").count()) > 0;
    await setHidden(page, false);
    if (paused) return;
    if (Date.now() > deadline) {
      throw new Error(`the hidden page did not pause within ${PAUSE_WAIT_MS} ms (R-14.5)`);
    }
    await page.waitForTimeout(100);
  }
}

/** How long {@link openPause} hides the page waiting for the pause menu, ms. */
const PAUSE_WAIT_MS = 20_000;

/** The least the drawn player must move after an offer closes to count as moving, metres. */
const MOVED_AFTER_OFFER_M = 0.05;

/**
 * Watch, in the page on every frame, the choice overlay closing and the drawn player after it:
 * how many times an overlay closed, and whether the player has moved {@link
 * MOVED_AFTER_OFFER_M} since the last close. {@link afterOffers} reads it.
 */
async function watchAfterOffers(page: Page): Promise<void> {
  await page.evaluate((minM) => {
    const host = window as unknown as {
      __afterOffers?: { closed: number; movedSinceLast: boolean };
      __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
    };
    const state = { closed: 0, movedSinceLast: false };
    host.__afterOffers = state;
    let open = false;
    let from: { x: number; z: number } | null = null;
    const player = (): { x: number; z: number } | null => {
      const buffer = host.__p15Probe.buffers.find(
        (b) => b.floats === 16 && b.data !== null && b.data[15] === 1,
      );
      return buffer === undefined ? null : { x: buffer.data![12]!, z: buffer.data![14]! };
    };
    const frame = (): void => {
      if (host.__afterOffers !== state) return;
      const nowOpen = document.querySelector('[data-testid="level-up-overlay"]') !== null;
      const at = player();
      if (open && !nowOpen) {
        state.closed += 1;
        state.movedSinceLast = false;
        from = at;
      } else if (!nowOpen && from !== null && at !== null) {
        if (Math.hypot(at.x - from.x, at.z - from.z) >= minM) state.movedSinceLast = true;
      }
      open = nowOpen;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }, MOVED_AFTER_OFFER_M);
}

/** What {@link watchAfterOffers} has seen so far. */
async function afterOffers(page: Page): Promise<{ closed: number; movedSinceLast: boolean }> {
  return page.evaluate(() => {
    const state = (
      window as unknown as { __afterOffers?: { closed: number; movedSinceLast: boolean } }
    ).__afterOffers;
    return state === undefined ? { closed: 0, movedSinceLast: false } : { ...state };
  });
}

async function hubEssence(page: Page): Promise<number> {
  const text = (await page.getByTestId("hub-essence").textContent()) ?? "";
  const match = /(\d+)/.exec(text);
  if (match === null) throw new Error(`no Essence balance in "${text}"`);
  return Number(match[1]);
}

/** Skip any open choice overlay once (`R-9.10`). */
async function skipOverlay(page: Page): Promise<void> {
  const skip = page.getByTestId("level-up-skip");
  if (await skip.isVisible()) await skip.click();
}

/**
 * Answer any open choice overlay the way this gate plays the run: pick the first card of a
 * level-up offer (`R-9.8`) and Skip a round-end offer (`R-19.10`); with a tally, record the
 * answer. A level-up offer is never skipped on the save run's way somewhere else: the level
 * threshold can cross while the pause menu or the settings screen is being reached, and the
 * gate proves that offer was picked, so the surface that meets it must pick it too. The answer
 * waits until its offer has left the screen, so a caller that loops or polls cannot answer one
 * offer twice and count it twice.
 */
async function answerOverlay(page: Page, tally?: DriveTally): Promise<void> {
  const open = await openOffer(page);
  if (open === null) return;
  if (open.startsWith("level|")) {
    await page.getByTestId("level-up-card-0").click();
    if (tally !== undefined) tally.levelPicked += 1;
  } else {
    await page.getByTestId("level-up-skip").click();
    if (tally !== undefined) tally.roundSkipped += 1;
  }
  await offerGone(page, open, "answering a choice offer");
}

/**
 * The HUD's level figure (`08` §6.2), or -1 while the HUD shows none. The read never waits: the
 * HUD leaves the page when the run ends, and the level drive must see that at once.
 */
async function hudLevel(page: Page): Promise<number> {
  const text = await page.evaluate(
    () => document.querySelector('[data-testid="hud-level"]')?.textContent ?? "",
  );
  const digits = text.replace(/\D+/g, "");
  return digits === "" ? -1 : Number(digits);
}

/**
 * How long `done` must hold before {@link playUntilLevel} ends its drive. The level rises the
 * instant the XP threshold crosses (`R-9.5`, `R-9.8`) while the offer screen opens only after
 * the grace ticks elapse (`R-9.8`), so exiting on the first true `done` could hand the run
 * back with the drive's own level-up offer about to open, unanswered.
 */
const OFFER_SETTLE_MS = 300;

/** How long {@link playUntilLevel} plays for its level before it fails, in seconds of the run. */
const LEVEL_DRIVE_S = 300;

/**
 * Run away from the demons, kiting, until the HUD level has risen past where the drive
 * started and no choice offer is left open: every level-up offer is answered by picking a
 * card (`R-9.8`) and every round-end offer by Skip (`R-19.10`), counted into `tally` as the
 * bot clicks them.
 */
async function playUntilLevel(
  page: Page,
  axes: KeyAxes,
  level: number,
  what: string,
  tally: DriveTally,
): Promise<void> {
  const answeredBefore = tally.levelPicked + tally.levelSkipped;
  await fleeUntil(page, {
    axes,
    probe: { enemies: ENEMY_FLOATS },
    // The level figure alone cannot be the goal: an offer queued by the crossing still has
    // to be answered. The grace before it opens is counted in ticks (`R-9.8`), which a slow
    // host stretches past any wall-clock hold, so the drive goes on until it has answered one
    // level-up offer for each level gained on the way to `level` (the drive starts one level
    // below it), the offer screen is gone, and that has held for {@link OFFER_SETTLE_MS}.
    done: withinRunSeconds(page, LEVEL_DRIVE_S, what, async () => {
      const reached = await hudLevel(page);
      return (
        reached >= level &&
        tally.levelPicked + tally.levelSkipped - answeredBefore >= reached - (level - 1) &&
        (await page.getByTestId("level-up-overlay").count()) === 0
      );
    }),
    stableDoneMs: OFFER_SETTLE_MS,
    tally,
    // XP pays out only on kills by the auto-firing abilities (`R-9.3`), and the threshold
    // grows with the level (`R-9.5`). At the bot's default threat radius a full-speed flee
    // holds the chasing pack along the auto-ability's reach edge, where kills barely pay out;
    // this smaller radius keeps the pursuers inside the reach so kills — and XP — keep
    // landing. The budget still bounds the drive, counted in seconds of the run
    // (`./support/run-clock`): a host that draws slowly gets the same play, not less of it.
    budgetMs: wallBackstopMs(LEVEL_DRIVE_S),
    what,
    halfExtentM: ARENA_HALF_EXTENT_M,
    threatRadiusM: 8,
    skipOverlays: "any",
    answerLevelWith: "pick",
    policy: "kite",
  });
}

/**
 * Pause, Exit, confirm; resolves on the results screen once its reveal has finished. With a
 * tally it is passed down to {@link openPause}, so an offer answered on the way out is counted.
 */
async function abandonRun(page: Page, tally?: DriveTally): Promise<void> {
  await openPause(page, tally);
  await page.getByTestId("pause-exit").click();
  await expect(page.getByTestId("pause-confirm")).toBeVisible();
  await page.getByTestId("confirm-danger").click();
  await expect(page.getByTestId("results-screen")).toBeVisible();
  await expect(page.getByTestId("results-screen")).toHaveAttribute("data-stage", "4", {
    timeout: 30_000,
  });
}

async function resultsEssence(page: Page): Promise<number> {
  // The total is formatted through `Intl` (UI v2 F9), so digit grouping is stripped first.
  const text = (await page.getByTestId("results-essence-total").textContent()) ?? "";
  return Number(text.replace(/[^\d]/g, ""));
}

/**
 * The committed profile document as the page's IndexedDB holds it (db `horden-save`, store
 * `profile`, key `local`, stored as the `12` §4 text envelope — the document is its payload),
 * so a saved balance is proven in storage itself, not only on the menu. `null` while no record
 * is committed: a true first launch leaves the slot absent until the first commit
 * (`12` §7.1 F1 — nothing is written for an absent record).
 */
async function profileRecord(page: Page): Promise<Record<string, unknown> | null> {
  return page.evaluate(
    () =>
      new Promise<Record<string, unknown> | null>((settled, failed) => {
        const request = indexedDB.open("horden-save", 1);
        request.addEventListener("error", () => failed(new Error("could not open horden-save")));
        request.addEventListener("success", () => {
          const db = request.result;
          const get = db.transaction("profile", "readonly").objectStore("profile").get("local");
          get.addEventListener("success", () => {
            db.close();
            const raw = get.result as unknown;
            if (raw === undefined) {
              settled(null);
              return;
            }
            const envelope: Record<string, unknown> =
              typeof raw === "string"
                ? (JSON.parse(raw) as Record<string, unknown>)
                : (JSON.parse(JSON.stringify(raw)) as Record<string, unknown>);
            settled((envelope["payload"] ?? {}) as Record<string, unknown>);
          });
          get.addEventListener("error", () =>
            failed(new Error("could not read the profile store")),
          );
        });
      }),
  );
}

/** The stored Essence balance in a profile record (`currency.essenceBalance`). */
function storedEssence(record: Record<string, unknown>): number {
  const currency = record["currency"] as { essenceBalance?: number } | undefined;
  const balance = currency?.essenceBalance;
  if (typeof balance !== "number") throw new Error("the profile record has no essenceBalance");
  return balance;
}

test.describe("[P2] menus, kinematics, saving and bosses on the production build", () => {
  test("@P2 flow: hub screens, the run's HUD, a jump and a dash", async ({ page }) => {
    // The sum of the test's own bounds, each wait at its limit: Camp and the HUD 60 s each; the
    // jump's sampler 60 s; the dash-recharge sampler 120 s; the Essence poll 60 s; seven 30 s
    // polls and waits (walk, lit pip, dash spend, recharge, hunt, kinds drawn, the jump's lift);
    // the pip's 10 s return; two default polls and 19 default expects at 5 s; about 4 s of fixed
    // waits and samples. That is 689 s; the ceiling sits just above it, so a test that fails
    // does so under the name of the wait that ran out.
    test.setTimeout(700_000);
    const diagnostics = collectErrors(page);
    await throttleCpu(page);
    await prepare(page);
    await page.goto("/");

    // (a) Start -> Boot -> Camp.
    await expect(page.getByTestId("start-screen")).toBeVisible();
    await openCamp(page);
    await expect(page.getByTestId("hub-essence")).toContainText("0");
    await shot(page, "P2-camp.png");

    // Roster: one creature can begin a run on a fresh profile; a locked one cannot.
    await expect(page.getByTestId("roster-emberling")).toHaveAttribute("data-locked", "false");
    for (const locked of ["aquafin", "thornback"]) {
      await expect(page.getByTestId(`roster-${locked}`)).toHaveAttribute("data-locked", "true");
      await page
        .getByTestId(`roster-${locked}-radio`)
        .evaluate((el) => (el as HTMLInputElement).click());
      await expect(page.getByTestId(`roster-${locked}`)).toHaveAttribute("data-selected", "true");
      await expect(page.getByTestId("begin-run")).toBeDisabled();
    }
    await page
      .getByTestId("roster-emberling-radio")
      .evaluate((el) => (el as HTMLInputElement).click());
    await expect(page.getByTestId("detail-name")).toHaveText("Maren"); // the Mage's hero name (D-562)
    await expect(page.getByTestId("detail-passive")).toContainText(NOT_IN_PHASE);
    await expect(page.getByTestId("begin-run")).toBeEnabled();
    await shot(page, "P2-character-select.png");

    // Mode: three region names in Classic, none in Survival.
    await page.getByTestId("mode-classic").evaluate((el) => (el as HTMLInputElement).click());
    await page.getByTestId("difficulty-Normal").evaluate((el) => (el as HTMLInputElement).click());
    await expect(page.getByTestId("region-name")).toHaveCount(3);
    await page.getByTestId("mode-survival").evaluate((el) => (el as HTMLInputElement).click());
    await expect(page.getByTestId("region-name")).toHaveCount(0);
    await page.getByTestId("mode-classic").evaluate((el) => (el as HTMLInputElement).click());
    await shot(page, "P2-mode-select.png");
    await page.getByTestId("begin-run").click();

    // (b) The run: HUD surfaces.
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await page.locator("[data-game-host]").focus();
    await expect
      .poll(async () => (await playerMatrix(page)) !== null, { timeout: FIRST_DRAW_MS })
      .toBe(true);
    await expect(page.getByTestId("hud-region-name")).not.toHaveText("");
    await expect(page.getByTestId("hud-wave-strip")).toBeVisible();
    await expect(page.getByTestId("hud-dash")).toBeVisible();
    await expect(page.getByTestId("hud-abilities")).toBeVisible();
    await expect.poll(() => litPips(page), { message: "a dash pip starts lit" }).toBeGreaterThan(0);
    // The run's Essence is read in the pause menu, not on the HUD (`08` §6.2 H8); the minimap
    // is up (`08` §6.10).
    await expect(page.getByTestId("hud-essence")).toHaveCount(0);
    await expect(page.getByTestId("hud-minimap")).toBeVisible();

    // Jump: the drawn height rises above its standing value and comes back.
    const ground = (await playerMatrix(page))![13]!;
    const jumpWindow = sampleJump(page, ground);
    // Space stays down until the drawn lift has passed the asserted height: releasing clamps the
    // upward speed (`R-3.7`), so an earlier release could top out below it. The lift is watched
    // in the page on every frame, so a short jump cannot pass between two readings.
    await page.keyboard.down("Space");
    await page.waitForFunction(
      (groundY) => {
        const s = (
          window as unknown as {
            __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null }> };
          }
        ).__p15Probe;
        // The player's buffer as `playerMatrix` picks it: the first live 16-float buffer.
        const player = s.buffers.find(
          (buffer) => buffer.floats === 16 && buffer.data !== null && buffer.data[15] === 1,
        );
        return player !== undefined && player.data![13]! - groundY > 0.5;
      },
      ground,
      { timeout: 30_000 },
    );
    await page.keyboard.up("Space");
    const jump = await jumpWindow;
    expect(jump.maxY - ground, "a jump lifts the drawn player").toBeGreaterThan(0.5);
    expect(Math.abs(jump.endY - ground), "the player lands back on the ground").toBeLessThan(0.1);

    // A walk spends no dash charge: hold W until the drawn player has moved, then read the pip.
    const walkFrom = (await playerMatrix(page))!;
    await page.keyboard.down("KeyW");
    await expect
      .poll(
        async () => {
          const m = (await playerMatrix(page))!;
          return Math.hypot(m[12]! - walkFrom[12]!, m[14]! - walkFrom[14]!);
        },
        { timeout: 30_000, message: "holding W walks the player" },
      )
      .toBeGreaterThan(0.5);
    const litBeforeWalk = await litPips(page);
    await page.keyboard.up("KeyW");
    expect(litBeforeWalk, "a walk spends no dash charge").toBeGreaterThan(0);

    // Dash and walk over equal run durations, held direction W: the first quarter of the dash
    // recharge holds the whole dash, the third quarter is a plain walk (`R-3.8`, `R-3.16`).
    await expect.poll(() => litPips(page), { timeout: 30_000 }).toBeGreaterThan(0);
    const recharge = await sampleDashRecharge(page);
    expect(
      widestRechargeGap(recharge),
      "the recharge clock is read finely enough to cut it into quarters",
    ).toBeLessThan(25);
    const dashMetres = metresOverRecharge(recharge, 100, 75);
    const walkMetres = metresOverRecharge(recharge, 50, 25);
    expect(walkMetres, "the walk after the dash covers ground").toBeGreaterThan(0);
    expect(dashMetres, "a dash moves further than a walk of the same duration").toBeGreaterThan(
      walkMetres * 1.8,
    );
    expect(dashMetres, "a dash covers real ground").toBeGreaterThan(2);
    await expect
      .poll(() => litPips(page), { timeout: 10_000, message: "the dash pip returns" })
      .toBeGreaterThan(0);

    // The dash above is pressed by events built in the page; this one comes from the keyboard
    // itself, the way a player's does, and must spend the charge: a pip leaves `lit` (`R-3.8`,
    // `R-3.16`). The pips are watched in the page on every frame, so a short recharge cannot
    // hide the spent pip between two readings.
    const litBeforeDash = await litPips(page);
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ShiftLeft");
    await page.waitForFunction(
      (litBefore) =>
        document.querySelectorAll('[data-testid^="hud-dash-pip-"][data-state="lit"]').length <
        litBefore,
      litBeforeDash,
      { timeout: 30_000 },
    );
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.up("KeyW");
    await expect
      .poll(() => litPips(page), { timeout: 30_000, message: "the pressed dash recharges" })
      .toBe(litBeforeDash);

    // The pack hunts: the player stands still and the demons drawn on the field close in
    // (`15-roadmap.md` §12 P2: the run shows the player and the enemies moving). Each reading
    // is compared with the one just before it, until a pair shows a demon that moved: one fixed
    // pair can fall where no demon is alive yet, or where a slow host has stepped too few ticks
    // between the two for any demon to cover `MOVED_MIN_M`; and a pair far apart reads a chasing
    // demon as a fresh spawn, past `SAME_DEMON_MAX_M` of its first reading.
    let huntBefore = (await read(page)()).enemies;
    await expect
      .poll(
        async () => {
          const huntNow = (await read(page)()).enemies;
          const moved = someDemonMoved(huntBefore, huntNow);
          huntBefore = huntNow;
          return moved;
        },
        {
          timeout: 30_000,
          intervals: [300],
          message: "demons chase a standing player: some drawn demon moves between two readings",
        },
      )
      .toBe(true);

    // Vacuity: a paused page ignores the same keys, so the readers report nothing.
    await setHidden(page, true);
    await expect(page.getByTestId("pause-menu")).toBeVisible();
    // Let the frame that was in flight settle before the reference reading.
    await page.waitForTimeout(400);
    const frozenGround = (await playerMatrix(page))![13]!;
    // The keys go to the game host, as in play; on the menu's own focus Space would press Resume.
    await page.locator("[data-game-host]").focus();
    const frozenWindow = sampleWindow(page, 600);
    await page.keyboard.down("Space");
    await page.keyboard.down("KeyW");
    await page.keyboard.down("ShiftLeft");
    await page.waitForTimeout(300);
    await page.keyboard.up("ShiftLeft");
    await page.keyboard.up("KeyW");
    await page.keyboard.up("Space");
    const frozen = await frozenWindow;
    // The drawn height carries a small idle sway, so the control is a share of the jump's rise.
    expect(frozen.maxY - frozenGround, "a paused run does not jump").toBeLessThan(
      (jump.maxY - ground) * 0.2,
    );
    expect(planar(frozen), "a paused run does not move").toBeLessThan(0.01);
    expect(await litPips(page), "a paused run spends no dash charge").toBeGreaterThan(0);
    await setHidden(page, false);
    await page.getByTestId("pause-resume").click();
    await expect(page.getByTestId("pause-menu")).toHaveCount(0);

    // Vacuity: with no Shift press the dash assertions fail.
    await page.waitForTimeout(1_700);
    const noShiftWindow = sampleWindow(page, 400);
    await page.keyboard.down("KeyW");
    await page.waitForTimeout(200);
    const litNoShift = await litPips(page);
    const noShift = await noShiftWindow;
    await page.keyboard.up("KeyW");
    expect(litNoShift, "with no Shift the dash pip stays lit").toBeGreaterThan(0);
    expect(planar(noShift), "with no Shift the run is a walk").toBeLessThanOrEqual(
      dashMetres / 1.8,
    );

    // The scene and the HUD, captured while the run is live.
    await expect
      .poll(async () => kindsDrawn(await readProbe(page)), { timeout: 30_000 })
      .toBeGreaterThanOrEqual(2);
    // The run's kills bank Essence directly (`R-9.3`, `R-15.4`), so the H8 figure is above
    // zero while the run is live; a run that earned nothing can never satisfy this (`08` §6.2).
    await expect
      .poll(() => runEssence(page), {
        timeout: 60_000,
        intervals: [2_000],
        message: "the run has earned Essence",
      })
      .toBeGreaterThan(0);
    const essenceOnHud = await runEssence(page);
    await shot(page, "P2-run-hud.png");
    const probe = await readProbe(page);
    expect(probe.maxCalls, "no frame exceeds the draw-call budget").toBeLessThanOrEqual(
      DRAW_CALL_BUDGET,
    );
    mergeCounters({
      flow: {
        groundY: ground,
        jumpMaxY: jump.maxY,
        jumpRise: jump.maxY - ground,
        jumpEndY: jump.endY,
        walkMetres,
        dashMetres,
        noShiftMetres: planar(noShift),
        frozenRise: frozen.maxY - frozenGround,
        frozenMetres: planar(frozen),
        hudEssence: essenceOnHud,
        kindsDrawn: kindsDrawn(probe),
        maxDrawCalls: probe.maxCalls,
        maxTriangles: probe.maxTriangles,
        frames: probe.frames,
      },
    });
    assertNoErrors(diagnostics);
  });

  test("@P2 save: settings persist, an abandoned run is kept or not as asked", async ({ page }) => {
    // Two level drives of up to `LEVEL_DRIVE_S` each, at the slowest rate the gates hold on
    // with its margin (`wallMsForRunSeconds`); the rest of the flow takes about 300 s.
    test.setTimeout(wallMsForRunSeconds(2 * LEVEL_DRIVE_S) + 300_000);
    const diagnostics = collectErrors(page);
    await throttleCpu(page);
    await prepare(page);
    await page.goto("/");
    await beginRun(page);
    await page.locator("[data-game-host]").focus();
    await expect
      .poll(async () => (await playerMatrix(page)) !== null, { timeout: FIRST_DRAW_MS })
      .toBe(true);
    const axes = await calibrateAxes(page, read(page));
    // Every choice overlay answered in this run is counted, whichever surface clicks it: a
    // pick applies an upgrade (`R-9.8`), a skip banks skip Essence (`R-9.10`, `R-19.10`),
    // and only skips appear in the results-screen ledger (`R-15.4`), reconciled against these
    // figures below. The bot's own drive is counted apart from the surfaces this spec drives
    // between drives, so the drive's pick cannot be credited to another clicker.
    const drive: DriveTally = { levelPicked: 0, levelSkipped: 0, roundSkipped: 0 };
    const surface: DriveTally = { levelPicked: 0, levelSkipped: 0, roundSkipped: 0 };

    // (c) Pause -> Settings: sensitivity persists; unbuilt controls are disabled and labelled.
    await openPause(page, surface);
    await shot(page, "P2-pause.png");
    // UI v2 F2 binds the build inspector and the run-so-far panel (`08` §8.1): two live tabs.
    await expect(page.getByTestId("pause-build")).toBeVisible();
    await page.getByTestId("pause-tab-run").click();
    await expect(page.getByTestId("pause-run-so-far")).toBeVisible();
    await expect(page.getByTestId("pause-inspector")).not.toContainText(NOT_IN_PHASE);
    await page.getByTestId("pause-settings").click();
    await expect(page.getByTestId("settings-overlay")).toBeVisible();
    // The shelved rows (`LATER_ROWS`) stay disabled and labelled. The three volume sliders are
    // live (`R-31.2`) and sit in the Audio section, enabled.
    for (const id of ["graphics", "threat-markers", "low-health-warning"]) {
      await expect(page.getByTestId(`setting-${id}-control`), id).toBeDisabled();
      await expect(page.getByTestId(`setting-${id}-control`), id).toContainText(NOT_IN_PHASE);
    }
    // Damage numbers is a live toggle in Look and feel (`R-24.16`).
    await page.getByTestId("settings-section-look").click();
    await expect(page.getByTestId("setting-damage-numbers-control")).toBeEnabled();
    await expect(page.getByTestId("setting-damage-numbers-control")).not.toContainText(
      NOT_IN_PHASE,
    );
    await page.getByTestId("settings-section-controls").click();
    const sensitivity = page.getByTestId("setting-cam-sensitivity-control");
    await expect(sensitivity).toBeEnabled();
    await sensitivity.fill("2.5");
    await expect(sensitivity).toHaveValue("2.5");
    await page.getByTestId("settings-section-audio").click();
    for (const id of ["master-volume", "music-volume", "sfx-volume"]) {
      await expect(page.getByTestId(`setting-${id}-control`), id).toBeEnabled();
    }
    const master = page.getByTestId("setting-master-volume-control");
    await master.fill("0.3");
    await expect(master).toHaveValue("0.3");
    const muted = page.getByTestId("setting-audio-muted-control");
    await expect(muted).toHaveAttribute("aria-pressed", "false");
    await muted.click();
    await expect(muted).toHaveAttribute("aria-pressed", "true");
    await page.getByTestId("settings-back").click();
    await expect(page.getByTestId("settings-overlay")).toHaveCount(0);
    await page.getByTestId("pause-resume").click();
    await expect(page.getByTestId("pause-menu")).toHaveCount(0);

    // Earn Essence: play one level past where the drive starts (`R-9.8`) — a threshold may
    // already have crossed and been answered on the way here — with every level-up offer
    // answered by picking a card (`R-9.8`) and every round-end offer by Skip (`R-19.10`).
    const driveGoal = (await hudLevel(page)) + 1;
    await watchAfterOffers(page);
    await playUntilLevel(page, axes, driveGoal, `reaching level ${driveGoal}`, drive);
    // Read in one round trip, before the pause: the drive has stopped steering, and the pack it
    // was kiting kills a player left standing (`R-7.8`), after which nothing pauses.
    const afterPick = await afterOffers(page);
    await openPause(page, surface);
    // A run held in `LEVEL_UP` steps no tick, so a drawn player that moved after the drive's
    // last offer closed is a run back in `RUN_ACTIVE` after the pick (`R-9.8`, `R-1.14`).
    expect(afterPick.closed, "the drive closed a choice offer").toBeGreaterThan(0);
    expect(
      afterPick.movedSinceLast,
      "the drawn player moved after the last offer closed: the pick returned the run to play",
    ).toBe(true);
    // The goal crossed after the drive began, so the drive itself met that offer: its own
    // clicks must show a card. A level-up pick banks no skip Essence (`R-9.10`); a bot that
    // skipped instead would show it in the skip total and unbalance the ledger below.
    expect(drive.levelPicked, "the bot's drive clicked a card in a level-up offer").toBeGreaterThan(
      0,
    );
    expect(
      drive.levelSkipped + surface.levelSkipped,
      "no level-up offer in this run was skipped",
    ).toBe(0);

    // (d) Pause (held since the drive ended) -> Exit (confirm) -> results (abandoned) -> Keep
    // progress.
    await abandonRun(page, surface);
    await expect(page.getByTestId("results-screen")).toHaveAttribute("data-outcome", "abandoned");
    await expect(page.getByTestId("results-headline")).not.toHaveText("");
    await expect(page.getByTestId("results-stats")).toBeVisible();
    await expect(page.getByTestId("results-essence-section")).toBeVisible();
    const earned = await resultsEssence(page);
    expect(
      earned,
      "the abandoned run earned Essence, so a zero balance cannot pass",
    ).toBeGreaterThan(0);
    // The results ledger (`R-15.4`) lists the run's Skip Essence (`R-9.10`) in its own row,
    // and it must hold exactly the skips counted at the DOM above, by the bot's drive and by
    // this spec's surfaces together. Every level-up offer was picked, so only round-end skips
    // (`R-19.10`) may appear: a surface that skipped a level-up instead of picking would bank
    // Essence no tally accounts for, and any other skew between the row and the counted clicks
    // breaks the same figure. With no skips at all the row is absent.
    const skipRow = page.getByTestId("results-essence-skip");
    let bankedSkip = 0;
    if ((await skipRow.count()) > 0) {
      const match = /(\d+)\s*$/.exec(((await skipRow.textContent()) ?? "").trim());
      bankedSkip = match === null ? Number.NaN : Number(match[1]);
    }
    expect(
      bankedSkip,
      "the skip Essence on the results ledger is exactly the round-end skips of the run",
    ).toBe((drive.roundSkipped + surface.roundSkipped) * SKIP_ESSENCE);
    await expect(page.getByTestId("results-unbanked")).toBeVisible();
    await shot(page, "P2-results.png");
    const savedBefore = await profileRecord(page);
    writeFileSync(
      resolve(ARTIFACTS, "P2-saved-before.json"),
      `${JSON.stringify(savedBefore ?? { absent: true }, null, 2)}\n`,
      "utf8",
    );
    expect(
      savedBefore,
      "a first launch has no committed profile record at all (`12` §7.1 F1 writes nothing for an absent record), so no stored balance exists before Keep",
    ).toBeNull();
    await page.getByTestId("results-keep").click();
    await expect(page.getByTestId("results-kept")).toBeVisible({ timeout: 30_000 });
    const savedAfter = await profileRecord(page);
    writeFileSync(
      resolve(ARTIFACTS, "P2-saved-after.json"),
      `${JSON.stringify(savedAfter, null, 2)}\n`,
      "utf8",
    );
    if (savedAfter === null) throw new Error("Keep committed no profile record at all");
    expect(storedEssence(savedAfter), "Keep writes the earned Essence into IndexedDB, once").toBe(
      earned,
    );
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("camp")).toBeVisible();
    const kept = await hubEssence(page);
    expect(kept, "Camp shows the kept Essence, once").toBe(earned);

    // Reload: the balance and the sensitivity persist.
    await page.reload();
    await openCamp(page);
    expect(await hubEssence(page), "the balance persists after reload").toBe(kept);
    await page.getByTestId("tab-settings").click();
    await expect(page.getByTestId("setting-cam-sensitivity-control")).toHaveValue("2.5");
    await page.getByTestId("settings-section-audio").click();
    await expect(page.getByTestId("setting-master-volume-control")).toHaveValue("0.3");
    await expect(page.getByTestId("setting-audio-muted-control")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await page.getByTestId("tab-camp").click();

    // (f) Vacuity: a run that is not kept credits nothing it was not asked to keep.
    await beginRunFromCamp(page);
    await expect(page.getByTestId("hud")).toBeVisible({ timeout: 60_000 });
    await page.locator("[data-game-host]").focus();
    await expect
      .poll(async () => (await playerMatrix(page)) !== null, { timeout: FIRST_DRAW_MS })
      .toBe(true);
    const axesB = await calibrateAxes(page, read(page));
    const driveGoalB = (await hudLevel(page)) + 1;
    await playUntilLevel(
      page,
      axesB,
      driveGoalB,
      `reaching level ${driveGoalB} in the second run`,
      {
        levelPicked: 0,
        levelSkipped: 0,
        roundSkipped: 0,
      },
    );
    // The pause comes straight after the drive here too; it answers any choice left open.
    await openPause(page);
    await abandonRun(page);
    const earnedB = await resultsEssence(page);
    expect(
      earnedB,
      "the unkept run earned Essence, so an unchanged balance is not vacuous",
    ).toBeGreaterThan(0);
    await page.getByTestId("results-main-menu").click();
    await expect(page.getByTestId("camp")).toBeVisible();
    expect(await hubEssence(page), "no Keep click means the balance is unchanged").toBe(kept);
    await page.reload();
    await openCamp(page);
    expect(await hubEssence(page), "the balance is unchanged after reload").toBe(kept);

    mergeCounters({
      save: { earnedKept: earned, balanceAfterKeep: kept, earnedNotKept: earnedB },
    });
    assertNoErrors(diagnostics);
  });

  test("@P2 survival: the first periodic boss shows its bar; no input shows none", async ({
    page,
  }) => {
    // The test's own worst case: the no-input wait, a reload, calibration and a full drive.
    // The drive budget is sized from measurement, not hope: a deep crowd costs frames, the
    // fixed step drops excess sub-steps (`MAX_SUB_STEPS`, R-14.2), and the sim clock runs at
    // roughly a sixth of real time at this depth — reaching the boss's tick takes ~20 wall
    // minutes. The test ceiling above must stay above the drive budget plus the other stages.
    test.setTimeout(3_000_000);
    const diagnostics = collectErrors(page);
    await prepare(page);

    // Vacuity: with no input the player dies before a boss exists.
    await page.goto("/");
    await beginRun(page, { mode: "survival" });
    await page.locator("[data-game-host]").focus();
    const idleStart = Date.now();
    while (!(await page.getByTestId("results-screen").isVisible())) {
      if (Date.now() - idleStart > 240_000) throw new Error("the idle player did not die in 240 s");
      expect(await page.getByTestId("hud-boss").count(), "no boss without a survived run").toBe(0);
      await skipOverlay(page);
      await page.waitForTimeout(500);
    }
    expect(await page.getByTestId("hud-boss").count(), "no boss bar on the idle run").toBe(0);

    // The run proper, played by lapping (`lapVector`): a wide ring around the arena through
    // the widest gap between demons and around the arena's boxes, gathering the orbs that lie
    // in reach. The pack strings out behind a run it cannot catch, the auto-fire works its
    // head, and banked orbs level the run (`R-9.5`) and heal it (`R-7.2`). The boss binds at
    // its Survival tick whatever the drive (`R-1.12`), so the drive is chosen for surviving to
    // it: on the sim grid of `tests/unit/app/p15-gate-bot.test.ts` lapping reaches the boss on
    // this seed on a fast host and on the slowest, where fleeing-then-closing does not. The
    // bar is still read, to pick sustain cards when it runs low and to name a death.
    // Fresh profile for the played run: earlier scenes in this file leave meta unlocks on the
    // origin (charter §6.5 saves are cross-run), and a meta-strengthens the run changes the
    // seeded spawn stream the drives play against. The idle half above has already shown
    // what it needs to show.
    await page.addInitScript(() => window.localStorage.clear());
    // Normal is the rulebook's reference setting (`R-11.5`) and the difficulty the fend shape
    // needs: at the easier settings the spawn budget itself is scaled down
    // (`R-11.13` reads `R-11.5`'s scalar), so kills, XP and levels all thin and the drive
    // above never opens its economy. The boss binds at its Survival tick on every setting
    // (`R-1.12`), and the vacuity half above stays on Normal, where the idle player still
    // dies before a boss exists.
    await page.reload();
    await beginRun(page, { mode: "survival", difficulty: "Normal" });
    await page.locator("[data-game-host]").focus();
    await expect
      .poll(async () => (await playerMatrix(page)) !== null, { timeout: FIRST_DRAW_MS })
      .toBe(true);
    const axes = await calibrateAxes(page, read(page));
    let reached = false;
    let failure = "";
    try {
      await fleeUntil(page, {
        axes,
        probe: { enemies: ENEMY_FLOATS, orbs: ORB_FLOATS },
        done: async () => (await page.getByTestId("hud-boss").count()) > 0,
        budgetMs: 2_100_000,
        what: "the first Survival boss",
        halfExtentM: ARENA_HALF_EXTENT_M,
        skipOverlays: "any",
        policy: "lap",
        solids: startRegionBoxes(),
        threatRadiusM: 8,
        answerLevelWith: "pick",
        watchHp: true,
      });
      reached = true;
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
    const timer = (
      (await page
        .getByTestId("hud-timer")
        .textContent()
        .catch(() => "")) ?? ""
    ).trim();
    // Freeze the frame before the evidence shot: a paused run lets the software
    // renderer quiesce instead of stacking screenshots behind live draw calls.
    if (reached) {
      try {
        await page.keyboard.press("Escape");
        await page.waitForTimeout(1_000);
      } catch {
        /* the shot below carries the real failure */
      }
    }
    // The evidence shot raced against a deadline: after a defeat the page can starve the
    // screencast (no new frames) or be closed outright, and an unhurried screenshot then
    // blocks until the test timeout buries the real failure recorded below.
    try {
      await Promise.race([
        shot(page, "P2-survival-boss.png"),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("evidence shot timed out")), 15_000),
        ),
      ]);
    } catch {
      mergeCounters({ survival: { shotSkipped: true } });
    }
    mergeCounters({
      survival: { bossBarSeen: reached, timer, failure: reached ? null : failure },
    });
    expect(failure, "the bot reached the first Survival boss").toBe("");
    await expect(page.getByTestId("hud-boss")).toBeVisible();
    await expect(page.getByTestId("hud-boss-text")).not.toHaveText("");
    assertNoErrors(diagnostics);
  });
});
