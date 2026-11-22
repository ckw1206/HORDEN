/**
 * `sim/spawn/wave-controller` — the wave clock (`R-1.6`) and the budget throttle
 * (`R-11.17`).
 *
 * This module owns **when a wave is running and what the spawn-rate multiplier
 * is** — nothing else. It holds no accumulator, spawns nothing and reads no
 * entity state, so it is step-testable in isolation and allocation-free.
 *
 * **Constants are read from their owner.** `WAVES_PER_WAVE_REGION`,
 * `WAVE_DURATION_S`, `ELITE_WAVE_BUDGET_MULT`, `INTER_WAVE_PAUSE_S` and the
 * `R-1.12` Survival window values live in
 * `content/balance/wave-constants.ts`; this module restates none of them
 * (`AGENTS.md` §1, §3).
 */

import {
  ELITE_WAVE_BUDGET_MULT,
  ELITE_WAVE_GUARANTEED_ELITES,
  SURVIVAL_ELITE_BUDGET_MULT,
  SURVIVAL_ELITE_PERIOD_S,
  SURVIVAL_ELITE_WINDOW_S,
  WAVES_PER_WAVE_REGION,
} from "@/content/balance";
import { LIVE_TUNING } from "@/content/tuning";
import { TICKS_PER_SECOND } from "@/core/time";
import type { RunMode } from "@/core/content-enums";

/**
 * Whether a wave index is the **elite wave** (`R-1.7`): the final wave of a wave
 * region, i.e. `waveIndex == WAVES_PER_WAVE_REGION`.
 *
 * A named predicate rather than an inline comparison, because two call sites need
 * it — the throttle multiplier and the guaranteed-elite grant — and because the
 * rule is *"the final wave"*, not *"wave 5"*: if `WAVES_PER_WAVE_REGION` ever
 * changed, `waveIndex == 5` would silently keep pointing at the old wave while
 * this predicate follows the rule.
 */
export function isEliteWave(waveIndex: number): boolean {
  return waveIndex === WAVES_PER_WAVE_REGION;
}

/**
 * `R-11.17` — the wave's spawn multiplier.
 *
 * `1.0` for waves 1–4 and `ELITE_WAVE_BUDGET_MULT` for the elite wave. During the
 * between-wave pause the effective rate is **0**, which this function reports via
 * {@link WaveThrottle.rateMultiplier} rather than as a tiny multiplier — `R-11.17`
 * says the rate *"drops to 0"*, and a scaled-down non-zero rate would still leak
 * spawns through the accumulator.
 *
 * **Survival has no waves** (`06` §8.3: `regionIndex = 0`, no waves), so its only
 * multiplier is the `R-1.12` elite window, applied by
 * {@link survivalEliteWindowMult}. Classic's is the wave multiplier. The two are
 * never combined: `06` §8.3 selects by mode before this is read.
 */
export function waveSpawnMult(mode: RunMode, waveIndex: number): number {
  if (mode === "survival") return 1.0;
  return isEliteWave(waveIndex) ? ELITE_WAVE_BUDGET_MULT : 1.0;
}

/**
 * `R-1.12` — the Survival elite-window multiplier: `SURVIVAL_ELITE_BUDGET_MULT`
 * while the window is active, else `1.0`.
 *
 * `06` §8.3 says Survival runs *"the accumulator … continuously"* with the elite
 * window applying its multiplier for `SURVIVAL_ELITE_WINDOW_S`; `R-1.12` frames
 * the window as *"adding `SURVIVAL_ELITE_BUDGET_MULT` × the current spawn rate"*.
 * Because it multiplies the current rate, the window is a multiplier and not an
 * additive grant, so it composes with `D` exactly as `R-1.12` describes.
 */
export function survivalEliteWindowMult(eliteWindowActive: boolean): number {
  return eliteWindowActive ? SURVIVAL_ELITE_BUDGET_MULT : 1.0;
}

/**
 * The per-tick throttle decision, as plain numbers.
 *
 * A struct-free result would need two return values; a fresh object per tick
 * would allocate on the hot path (`AGENTS.md` §4). So the controller writes into
 * a caller-owned, reused scratch record instead — {@link WaveThrottle} — which
 * the director allocates once when its state is created.
 */
export interface WaveThrottle {
  /** The multiplier applied to the spawn rate this tick; `0` during the pause. */
  rateMultiplier: number;
  /** The `R-11.17` multiplier in force, before the pause zeroes the rate. */
  waveSpawnMult: number;
}

/**
 * Advances the wave clock by `dtTicks` and fills `out` with this tick's throttle.
 *
 * Mutates `state` in place and writes into `out`; **allocates nothing**, so it is
 * safe on the per-tick path.
 *
 * Semantics, all from `R-1.6`/`R-1.7`/`R-11.17`:
 * - A wave runs for `WAVE_DURATION_S`; `waveElapsedS` accumulates while it runs.
 * - On reaching the duration the wave completes and the director enters the
 *   `INTER_WAVE_PAUSE_S` pause, during which the rate is **0** (`R-11.17`).
 * - When the pause elapses, the next wave starts: `waveIndex` advances, the
 *   elite-wave multiplier takes effect, and `guaranteedElitesPending` is set to
 *   `ELITE_WAVE_GUARANTEED_ELITES` if the new wave is an elite wave (`R-1.7`).
 * - Past the last wave the region's waves are complete; `waveIndex` holds at
 *   `WAVES_PER_WAVE_REGION` and the rate stays 0, so the director idles rather
 *   than wrapping. Region advance is `R-1.9`'s concern, not the wave clock's.
 *
 * Survival (`mode === "survival"`) skips the wave clock entirely: there are no
 * waves (`06` §8.3), so `waveIndex` stays 1 and the throttle is the `R-1.12`
 * elite window multiplied by `1.0`.
 */
export function stepWaveClock(
  state: WaveClockState,
  mode: RunMode,
  dtTicks: number,
  out: WaveThrottle,
): void {
  const dtS = dtTicks / TICKS_PER_SECOND;

  if (mode === "survival") {
    out.waveSpawnMult = 1.0;
    out.rateMultiplier = survivalEliteWindowMult(state.survivalEliteWindow.active);
    return;
  }

  consumeWaveTime(state, dtS);

  // The throttle is read *after* the clock has consumed the interval, so it
  // reflects the state the director is now in: 0 during a pause, 0 once the
  // region's waves are complete, and the wave multiplier while a wave runs.
  out.waveSpawnMult = waveSpawnMult(mode, state.waveIndex);
  const regionComplete =
    state.waveIndex >= WAVES_PER_WAVE_REGION && state.waveElapsedS >= LIVE_TUNING.waveDurationS;
  out.rateMultiplier = state.interWavePauseS > 0 || regionComplete ? 0 : out.waveSpawnMult;
}

/**
 * Consumes `dtS` seconds of wave-clock time, crossing **every** boundary the
 * interval spans.
 *
 * **Why this exists rather than the single-step logic above.** A call with a
 * large `dt` — a test stepping 300 s, or a long frame catch-up — must not lose
 * waves. A single-step implementation advances at most one boundary per call and
 * silently discards the remainder of the interval, so five waves would take five
 * calls instead of one, and the wave index would lag real time. `R-1.6` says a
 * wave completes *when its duration elapses*; the clock therefore owes the
 * correct wave for the time that actually passed.
 *
 * The loop is bounded by `2 * WAVES_PER_WAVE_REGION + 2`, so it terminates: each
 * iteration consumes one state change (a wave end or a pause end), and the clock
 * can cross at most that many. Once the region's last wave is complete the clock
 * idles at index `WAVES_PER_WAVE_REGION` and any remaining time is consumed as
 * "region done" rather than looping.
 *
 * Allocation-free: a bounded loop over primitives.
 */
function consumeWaveTime(state: WaveClockState, dtS: number): void {
  let remaining = dtS;

  // Guard the loop count so a pathological `dt` cannot spin. Each iteration
  // consumes at least one *state change* — a wave end or a pause end — and the
  // clock can only cross `WAVES_PER_WAVE_REGION` wave ends plus one pause end per
  // wave, so `2 * WAVES_PER_WAVE_REGION + 2` is a safe upper bound on the number
  // of changes in one call. A tighter bound silently drops waves when a single
  // call spans a wave end *and* a pause end.
  const maxIterations = 2 * WAVES_PER_WAVE_REGION + 2;
  for (let guard = 0; guard < maxIterations; guard += 1) {
    if (remaining <= 0) return;

    // The region is complete: no further waves, and the clock holds.
    if (
      state.waveIndex >= WAVES_PER_WAVE_REGION &&
      state.interWavePauseS <= 0 &&
      state.waveElapsedS >= LIVE_TUNING.waveDurationS
    ) {
      state.waveElapsedS = LIVE_TUNING.waveDurationS;
      return;
    }

    if (state.interWavePauseS > 0) {
      // Inside the pause. Consume what is left of it; the rate is 0 throughout
      // (`R-11.17`), so no wave time is credited here.
      if (remaining < state.interWavePauseS) {
        state.interWavePauseS -= remaining;
        return;
      }
      remaining -= state.interWavePauseS;
      state.interWavePauseS = 0;
      // The pause elapsed: start the next wave unless the region is done.
      if (state.waveIndex < WAVES_PER_WAVE_REGION) {
        state.waveIndex += 1;
        state.waveElapsedS = 0;
        // `R-1.7`: the elite wave force-spawns its elites at wave start.
        if (isEliteWave(state.waveIndex)) {
          state.guaranteedElitesPending += ELITE_WAVE_GUARANTEED_ELITES;
        }
      }
      continue;
    }

    // Inside a running wave. Consume what is left of it.
    const waveRemaining = LIVE_TUNING.waveDurationS - state.waveElapsedS;
    if (remaining < waveRemaining) {
      state.waveElapsedS += remaining;
      return;
    }
    remaining -= waveRemaining;
    state.waveElapsedS = LIVE_TUNING.waveDurationS;

    if (state.waveIndex >= WAVES_PER_WAVE_REGION) {
      // The last wave has ended; the region's waves are complete. `waveElapsedS`
      // is already at the full duration, which is what marks the clock as done
      // rather than paused.
      return;
    }
    // The wave ended: enter the pause (`R-11.17`).
    state.interWavePauseS = LIVE_TUNING.interWavePauseS;
  }
}

/**
 * `R-13.5` — resets the wave clock at a region transition: wave index, wave time,
 * pause and pending guaranteed elites are region-scoped, so the new region starts
 * its waves as region 1 does (`R-1.6`, `R-11.17`). The banked accumulator is not
 * region-scoped (`R-11.13`) and the Survival fields belong to a mode without
 * regions, so neither is touched. Allocates nothing.
 */
export function resetWaveClockForRegion(state: WaveClockState): void {
  state.waveIndex = 1;
  state.waveElapsedS = 0;
  state.interWavePauseS = 0;
  state.guaranteedElitesPending = 0;
}

/**
 * The wave-clock fields of `06` §7.8's director state, as a structural view.
 *
 * Declared structurally so this module stays a leaf that `spawn-director.ts` can
 * call with its own state object — the three fields listed are exactly the ones
 * the clock reads and writes, and no more.
 */
export interface WaveClockState {
  /** `1..WAVES_PER_WAVE_REGION` (`R-1.6`). */
  waveIndex: number;
  /** Seconds into the current wave, versus `WAVE_DURATION_S` (`R-1.6`). */
  waveElapsedS: number;
  /** Countdown from `INTER_WAVE_PAUSE_S`; `0` while a wave runs (`R-11.17`). */
  interWavePauseS: number;
  /** `R-1.7`'s pending guaranteed elites, granted at an elite wave's start. */
  guaranteedElitesPending: number;
  /** `R-1.12`'s Survival elite window. */
  survivalEliteWindow: { active: boolean; remainingS: number };
}

/**
 * `R-1.12` — advances the Survival elite window by `dtTicks`.
 *
 * The window opens every `SURVIVAL_ELITE_PERIOD_S` and lasts
 * `SURVIVAL_ELITE_WINDOW_S`. `survivalElitePeriodS` counts up; when it reaches
 * the period the window opens and the counter resets, so the cadence is a fixed
 * period rather than a drifting one.
 *
 * Classic mode never calls this: it has no elite window, and its elite wave is
 * `R-1.7`'s instead.
 *
 * Allocates nothing — it writes only the two fields of the passed window.
 *
 * The parameter is named `eliteWindow`, not `window`: `IR-9`'s
 * `no-restricted-globals` rule flags any identifier spelled `window`, because it
 * cannot distinguish the DOM global from a same-named local. This is
 * `R-1.12`'s Survival elite window, so the clearer name is also the one that
 * passes the gate — and the gate is right to insist (`AGENTS.md` §3).
 */
export function stepSurvivalEliteWindow(
  eliteWindow: { active: boolean; remainingS: number },
  dtTicks: number,
  periodElapsedS: number,
): number {
  const dtS = dtTicks / TICKS_PER_SECOND;

  if (eliteWindow.active) {
    eliteWindow.remainingS -= dtS;
    if (eliteWindow.remainingS <= 0) {
      eliteWindow.remainingS = 0;
      eliteWindow.active = false;
    }
  }

  let elapsed = periodElapsedS + dtS;
  if (!eliteWindow.active && elapsed >= SURVIVAL_ELITE_PERIOD_S) {
    // Clamp the overshoot to 0 so the window's length is exactly
    // `SURVIVAL_ELITE_WINDOW_S` regardless of the step size that opened it.
    elapsed = 0;
    eliteWindow.active = true;
    eliteWindow.remainingS = SURVIVAL_ELITE_WINDOW_S;
  }
  return elapsed;
}
