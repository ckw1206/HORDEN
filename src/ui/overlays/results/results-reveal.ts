/**
 * `ui/overlays/results/results-reveal` — the reveal sequence of `08` §8.4 as a pure state
 * machine: headline, then every card (stats, Essence, loot, recap) together with the actions.
 * Any key or click skips to the end; under reduced motion the sequence starts finished, so
 * the totals show instantly (`08` §12). Nothing here is a gate: the screen's exit buttons
 * are live in every state.
 */

/** `08` §8.4 steps 1-5 as indexes. */
export const REVEAL_FINAL_STAGE = 4;

/** The reveal's position: the step, and how many Essence rows have ticked in at step 3. */
export interface RevealState {
  readonly stage: number;
  readonly tick: number;
}

/** Pause between steps, in milliseconds (presentation timing, D-220). */
export const REVEAL_STEP_MS = 700;
/** Pause between Essence rows ticking in, in milliseconds (presentation timing, D-220). */
export const REVEAL_TICK_MS = 300;

/** The finished state: every step shown and every Essence row ticked in. */
export function finishedReveal(essenceRowCount: number): RevealState {
  return { stage: REVEAL_FINAL_STAGE, tick: essenceRowCount };
}

/** The state a screen opens in: finished under reduced motion, else at the headline. */
export function initialReveal(reduceMotion: boolean, essenceRowCount: number): RevealState {
  return reduceMotion ? finishedReveal(essenceRowCount) : { stage: 0, tick: 0 };
}

/** The next state; the Essence step first ticks its rows in one by one. */
export function nextReveal(state: RevealState, essenceRowCount: number): RevealState {
  if (state.stage >= REVEAL_FINAL_STAGE) return state;
  // The headline shows first; then every card appears together, fully filled in.
  return finishedReveal(essenceRowCount);
}

/** How long to wait before {@link nextReveal}, or `null` once finished. */
export function revealDelayMs(state: RevealState, essenceRowCount: number): number | null {
  if (state.stage >= REVEAL_FINAL_STAGE) return null;
  return state.stage === 2 && state.tick < essenceRowCount ? REVEAL_TICK_MS : REVEAL_STEP_MS;
}
