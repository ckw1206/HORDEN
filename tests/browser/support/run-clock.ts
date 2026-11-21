/**
 * `tests/browser/support/run-clock` — budgets counted on the run's own clock.
 *
 * The run advances a fixed number of ticks per second of play only while frames keep up: a frame
 * runs at most `MAX_SUB_STEPS` ticks and discards the rest (`R-14.2`), so on a host that draws
 * slowly a second of the run takes more than a second of wall time. A drive that must reach a
 * goal "within N seconds of play" is therefore bounded here by the HUD's run timer, which counts
 * run time and stands still while a choice or the pause menu holds the run, and never by the
 * wall clock alone. A timer that stands still for {@link RUN_STALL_MS} while nothing holds the
 * run fails the drive, and a run that is merely slow is bounded by its own budget; the wall
 * backstop ({@link wallBackstopMs}) only ends a drive that neither of them ends.
 */

import type { Page } from "@playwright/test";

/**
 * How long, on the wall clock, the run timer may stand still while no choice offer or pause menu
 * holds the run before a drive fails as stalled. Measured on the CI runner, software WebGL, the
 * run went no slower than 0.5 run seconds per wall second, so the timer advances at least every
 * 2 s: a margin of 15 times. A page held at `PW_CPU_THROTTLE=6` and `=10` showed a longest wall
 * gap between two unheld timer advances of 5.6 s and 4.8 s: still over five times inside it.
 */
export const RUN_STALL_MS = 30_000;

/**
 * The slowest the run advances against the wall clock on a host the browser gates must hold
 * on, run seconds per wall second: measured on the CI runner, software WebGL, dense scene
 * (about a hundred demons drawn).
 */
export const SLOWEST_RUN_RATE = 0.5;

/** The margin a test ceiling keeps over drives played at {@link SLOWEST_RUN_RATE}. */
export const RUN_RATE_MARGIN = 1.5;

/**
 * The wall time, ms, a test ceiling allows for drives that play `runSeconds` of the run: that
 * play at {@link SLOWEST_RUN_RATE}, times {@link RUN_RATE_MARGIN}.
 */
export function wallMsForRunSeconds(runSeconds: number): number {
  return (runSeconds / SLOWEST_RUN_RATE) * RUN_RATE_MARGIN * 1000;
}

/**
 * Wall ms a drive's backstop allows per second of its run budget: the same rate and margin a test
 * timeout is sized from ({@link wallMsForRunSeconds}), so the backstop never outlasts it.
 */
const BACKSTOP_WALL_MS_PER_RUN_S = wallMsForRunSeconds(1);

/** How often {@link untilRun} looks again, in ms. */
const POLL_MS = 100;

/** The run timer and whether a choice offer or the pause menu holds the run, in one page read. */
async function readRunClock(page: Page): Promise<{ seconds: number; held: boolean }> {
  const read = await page.evaluate(() => ({
    text: document.querySelector('[data-testid="hud-timer"]')?.textContent ?? "",
    held:
      document.querySelector('[data-testid="level-up-overlay"]') !== null ||
      document.querySelector('[data-testid="pause-menu"]') !== null,
  }));
  const match = /(\d+):(\d+)/.exec(read.text);
  return {
    seconds: match === null ? -1 : Number(match[1]) * 60 + Number(match[2]),
    held: read.held,
  };
}

/**
 * The HUD's run timer in whole seconds ("Time 01:23"), or -1 while it shows none. The read never
 * waits for the timer: the HUD leaves the page when the run ends, and a drive polling this must
 * get its -1 at once to report the death instead of hanging on a missing element.
 */
export async function runSeconds(page: Page): Promise<number> {
  return (await readRunClock(page)).seconds;
}

/**
 * The wall-clock backstop, in ms, for a drive budgeted at `budgetS` seconds of the run and
 * checked by {@link withinRunSeconds}, which ends a stalled drive after {@link RUN_STALL_MS} and
 * a slow one at its run budget. The backstop ends only a drive that neither check ends, such as
 * one held by an offer or the pause menu that never closes: the budget at the slowest measured
 * rate with its margin ({@link BACKSTOP_WALL_MS_PER_RUN_S}), and never less than one stall window.
 */
export function wallBackstopMs(budgetS: number): number {
  return Math.max(RUN_STALL_MS, budgetS * BACKSTOP_WALL_MS_PER_RUN_S);
}

/**
 * Wrap a drive's `done` check so the drive fails once the run timer has advanced `budgetS`
 * seconds past its first reading without `done` holding, or once the timer has stood still for
 * {@link RUN_STALL_MS} with no offer or pause menu up (a timer the page no longer shows stands
 * still too). The check itself is unchanged. The HUD's timer reads whole seconds, so the budget
 * ends at the first reading more than `budgetS` past the first one: after more than
 * `floor(budgetS)` and at most `floor(budgetS) + 1` seconds of the run, by where in its second
 * the first reading fell.
 */
export function withinRunSeconds(
  page: Page,
  budgetS: number,
  what: string,
  done: () => Promise<boolean>,
): () => Promise<boolean> {
  let startedAt = -1;
  let last = Number.NaN;
  let stillSince = 0;
  return async () => {
    if (await done()) return true;
    const clock = await readRunClock(page);
    const wall = Date.now();
    if (clock.held || clock.seconds !== last) {
      last = clock.seconds;
      stillSince = wall;
    }
    if (clock.seconds >= 0) {
      if (startedAt < 0) startedAt = clock.seconds;
      if (clock.seconds - startedAt > budgetS) {
        throw new Error(`${what}: not observed within ${budgetS} s of the run`);
      }
    }
    if (wall - stillSince > RUN_STALL_MS) {
      const shown = clock.seconds < 0 ? "no run timer on the page" : `at ${clock.seconds} s`;
      throw new Error(
        `${what}: the run's timer stood still for ${RUN_STALL_MS / 1000} s with nothing holding the run (${shown})`,
      );
    }
    return false;
  };
}

/**
 * Poll `check` until it returns a value other than `null`, and return that value. The wait is
 * bounded by {@link withinRunSeconds} at `budgetS` seconds of the run, and by
 * {@link wallBackstopMs} as a backstop.
 */
export async function untilRun<T>(
  page: Page,
  budgetS: number,
  what: string,
  check: () => Promise<T | null>,
): Promise<T> {
  const seen: { value: T | null } = { value: null };
  const done = withinRunSeconds(page, budgetS, what, async () => {
    seen.value = await check();
    return seen.value !== null;
  });
  const backstopMs = wallBackstopMs(budgetS);
  const deadline = Date.now() + backstopMs;
  while (!(await done())) {
    if (Date.now() > deadline) {
      throw new Error(`${what}: not observed within ${backstopMs} ms of wall time`);
    }
    await page.waitForTimeout(POLL_MS);
  }
  return seen.value!;
}
