/**
 * `tests/browser/support/run-clock` — budgets counted on the run's own clock.
 *
 * The run advances a fixed number of ticks per second of play only while frames keep up: a frame
 * runs at most `MAX_SUB_STEPS` ticks and discards the rest (`R-14.2`), so on a host that draws
 * slowly a second of the run takes more than a second of wall time. A drive that must reach a
 * goal "within N seconds of play" is therefore bounded here by the HUD's run timer, which counts
 * run time and stands still while a choice or the pause menu holds the run, and never by the
 * wall clock alone.
 */

import type { Page } from "@playwright/test";

/**
 * How much slower than real time the run may go before a drive's wall-clock backstop ends it:
 * the backstop is the run-time budget times this. It only bounds a run whose clock has stopped
 * for good; a run that is merely slow is bounded by its own timer.
 */
export const SLOWEST_RUN_FACTOR = 4;

/**
 * The HUD's run timer in whole seconds ("Time 01:23"), or -1 while it shows none. The read never
 * waits for the timer: the HUD leaves the page when the run ends, and a drive polling this must
 * get its -1 at once to report the death instead of hanging on a missing element.
 */
export async function runSeconds(page: Page): Promise<number> {
  const text = await page.evaluate(
    () => document.querySelector('[data-testid="hud-timer"]')?.textContent ?? "",
  );
  const match = /(\d+):(\d+)/.exec(text);
  return match === null ? -1 : Number(match[1]) * 60 + Number(match[2]);
}

/** The wall-clock backstop, in ms, for a drive budgeted at `budgetS` seconds of the run. */
export function wallBackstopMs(budgetS: number): number {
  return budgetS * 1000 * SLOWEST_RUN_FACTOR;
}

/**
 * Wrap a drive's `done` check so the drive fails once the run timer has advanced `budgetS`
 * seconds past its first reading without `done` holding. The check itself is unchanged.
 */
export function withinRunSeconds(
  page: Page,
  budgetS: number,
  what: string,
  done: () => Promise<boolean>,
): () => Promise<boolean> {
  let startedAt = -1;
  return async () => {
    if (await done()) return true;
    const now = await runSeconds(page);
    if (now >= 0) {
      if (startedAt < 0) startedAt = now;
      if (now - startedAt > budgetS) {
        throw new Error(`${what}: not observed within ${budgetS} s of the run`);
      }
    }
    return false;
  };
}
