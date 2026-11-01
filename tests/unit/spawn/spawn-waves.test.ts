import { describe, expect, it } from "vitest";

/**
 * `R-1.6` — wave duration and count — and `R-11.17` — the budget throttle.
 *
 * `R-11.17` is a *throttle*, not a replacement: waves 1–4 run at `1.0` and the
 * elite wave at `ELITE_WAVE_BUDGET_MULT`, while the between-wave pause drops the
 * rate to **0** so orbs can be collected. `R-1.7` names the elite wave as the
 * **final** wave of a wave region, which is why `isEliteWave` is asserted against
 * `WAVES_PER_WAVE_REGION` rather than against the literal `5`.
 *
 * Both directions are asserted throughout: the elite wave multiplies and a normal
 * wave does not; the pause zeroes the rate and a running wave does not.
 */

import {
  isEliteWave,
  stepSurvivalEliteWindow,
  stepWaveClock,
  survivalEliteWindowMult,
  waveSpawnMult,
} from "@/sim/spawn";
import {
  ELITE_WAVE_BUDGET_MULT,
  ELITE_WAVE_GUARANTEED_ELITES,
  INTER_WAVE_PAUSE_S,
  SURVIVAL_ELITE_BUDGET_MULT,
  SURVIVAL_ELITE_PERIOD_S,
  SURVIVAL_ELITE_WINDOW_S,
  WAVES_PER_WAVE_REGION,
  WAVE_DURATION_S,
} from "@/content/balance";
import type { RunMode } from "@/core/content-enums";

function newState() {
  return {
    waveIndex: 1,
    waveElapsedS: 0,
    interWavePauseS: 0,
    guaranteedElitesPending: 0,
    survivalEliteWindow: { active: false, remainingS: 0 },
  };
}

function newThrottle() {
  return { rateMultiplier: 0, waveSpawnMult: 1.0 };
}

describe("R-1.7/R-11.17 the elite wave", () => {
  it("R-1.7: the elite wave is the FINAL wave of a wave region", () => {
    expect(isEliteWave(WAVES_PER_WAVE_REGION)).toBe(true);
    expect(isEliteWave(1)).toBe(false);
    expect(isEliteWave(2)).toBe(false);
    expect(isEliteWave(3)).toBe(false);
    expect(isEliteWave(4)).toBe(false);
  });

  it("R-11.17: waves 1-4 run at 1.0 and wave 5 at ELITE_WAVE_BUDGET_MULT", () => {
    // Both directions in one assertion set: a normal wave is exactly 1.0, and the
    // elite wave is the multiplier — not 1.0 and not some other value.
    expect(waveSpawnMult("classic", 1)).toBe(1.0);
    expect(waveSpawnMult("classic", 2)).toBe(1.0);
    expect(waveSpawnMult("classic", 3)).toBe(1.0);
    expect(waveSpawnMult("classic", 4)).toBe(1.0);
    expect(waveSpawnMult("classic", 5)).toBe(ELITE_WAVE_BUDGET_MULT);
    expect(waveSpawnMult("classic", 5)).toBe(1.5);
  });

  it("R-1.6: WAVE_DURATION_S is the wave length", () => {
    expect(WAVE_DURATION_S).toBe(30);
    expect(WAVES_PER_WAVE_REGION).toBe(5);
  });

  it("R-11.17: the rate is 0 throughout the between-wave pause", () => {
    // Drive a full wave, then step one tick: the pause has begun and the rate
    // must be exactly 0, not merely reduced.
    const state = newState();
    const out = newThrottle();
    stepWaveClock(state, "classic", 60 * WAVE_DURATION_S, out);
    // The tick that crosses the wave end enters the pause.
    stepWaveClock(state, "classic", 1, out);
    expect(state.interWavePauseS).toBeGreaterThan(0);
    expect(out.rateMultiplier).toBe(0);

    // And it stays 0 for the whole pause.
    stepWaveClock(state, "classic", 60, out);
    expect(out.rateMultiplier).toBe(0);
  });

  it("R-1.6/R-11.17: the next wave starts after the pause and the rate resumes", () => {
    // Past the pause the rate must be non-zero again, or the director would stall
    // permanently after the first wave.
    const state = newState();
    const out = newThrottle();
    stepWaveClock(state, "classic", 60 * WAVE_DURATION_S, out);
    stepWaveClock(state, "classic", 1, out);
    expect(state.interWavePauseS).toBeGreaterThan(0);

    // Step past the rest of the pause plus a tick.
    stepWaveClock(state, "classic", 60 * INTER_WAVE_PAUSE_S + 2, out);
    expect(state.waveIndex).toBe(2);
    expect(state.interWavePauseS).toBe(0);
    expect(out.rateMultiplier).toBe(1.0);
  });

  it("R-1.7: a guaranteed elite is granted at the elite wave's start", () => {
    // Walk to wave 5 and assert the grant appears exactly then. The count starts
    // at 0 and must be 0 on waves 1-4.
    const state = newState();
    const out = newThrottle();
    for (let wave = 1; wave < WAVES_PER_WAVE_REGION; wave += 1) {
      stepWaveClock(state, "classic", 60 * WAVE_DURATION_S + 1, out);
      stepWaveClock(state, "classic", 60 * INTER_WAVE_PAUSE_S + 2, out);
      expect(state.waveIndex).toBe(wave + 1);
      if (wave + 1 < WAVES_PER_WAVE_REGION) {
        expect(state.guaranteedElitesPending).toBe(0);
      }
    }
    expect(state.waveIndex).toBe(WAVES_PER_WAVE_REGION);
    expect(state.guaranteedElitesPending).toBe(ELITE_WAVE_GUARANTEED_ELITES);
    expect(state.guaranteedElitesPending).toBe(1);
  });

  it("R-1.6: past the last wave the region is complete and the rate stays 0", () => {
    // The director must idle rather than wrapping to wave 1 — region advance is
    // `R-1.9`'s concern, not the wave clock's.
    //
    // A wave region's total length is `WAVES_PER_WAVE_REGION * WAVE_DURATION_S`
    // of waves plus the pauses between them: 5*30 + 4*3 = 162 s. Step well past
    // that in one call, which also exercises the multi-boundary path — a clock
    // that advanced only one boundary per call would stop short here.
    const state = newState();
    const out = newThrottle();
    stepWaveClock(state, "classic", 60 * 400, out);

    expect(state.waveIndex).toBe(WAVES_PER_WAVE_REGION);
    expect(state.waveElapsedS).toBe(WAVE_DURATION_S);
    expect(out.rateMultiplier).toBe(0);
    // The elite wave's grant was made on entering wave 5 (`R-1.7`) and is still
    // pending, because nothing spawned it.
    expect(state.guaranteedElitesPending).toBe(ELITE_WAVE_GUARANTEED_ELITES);

    // Idempotent once complete: more time changes nothing.
    stepWaveClock(state, "classic", 60 * 1000, out);
    expect(state.waveIndex).toBe(WAVES_PER_WAVE_REGION);
    expect(out.rateMultiplier).toBe(0);
  });
});

describe("R-1.12 Survival timing", () => {
  it("R-1.12: Survival has no waves, so its throttle is the elite window", () => {
    // `06` §8.3: Survival has `regionIndex = 0` and no waves. Its multiplier is
    // 1.0 plus the elite window — never a wave multiplier.
    const state = newState();
    const out = newThrottle();
    stepWaveClock(state, "survival", 60 * 300, out);
    expect(out.waveSpawnMult).toBe(1.0);
    expect(state.waveIndex).toBe(1);
  });

  it("R-1.12: the elite window is a multiplier when active and 1.0 when not", () => {
    // Both directions.
    expect(survivalEliteWindowMult(false)).toBe(1.0);
    expect(survivalEliteWindowMult(true)).toBe(SURVIVAL_ELITE_BUDGET_MULT);
    expect(survivalEliteWindowMult(true)).toBe(2.0);
  });

  it("R-1.12: the window opens at SURVIVAL_ELITE_PERIOD_S and lasts its duration", () => {
    const eliteWindow = { active: false, remainingS: 0 };
    let elapsed = 0;

    // Just before the period: still closed.
    elapsed = stepSurvivalEliteWindow(eliteWindow, 60 * (SURVIVAL_ELITE_PERIOD_S - 1), elapsed);
    expect(eliteWindow.active).toBe(false);

    // Crossing the period opens it for exactly SURVIVAL_ELITE_WINDOW_S.
    elapsed = stepSurvivalEliteWindow(eliteWindow, 60 * 2, elapsed);
    expect(eliteWindow.active).toBe(true);
    expect(eliteWindow.remainingS).toBe(SURVIVAL_ELITE_WINDOW_S);

    // And it closes after its duration.
    stepSurvivalEliteWindow(eliteWindow, 60 * (SURVIVAL_ELITE_WINDOW_S + 1), elapsed);
    expect(eliteWindow.active).toBe(false);
  });

  it("R-1.12: the window's period is reset on opening, not accumulated", () => {
    // A drifting period would drift the boss and elite cadence with it. Reset to
    // 0 is what makes the cadence a fixed period.
    const eliteWindow = { active: false, remainingS: 0 };
    let elapsed = 0;
    elapsed = stepSurvivalEliteWindow(eliteWindow, 60 * (SURVIVAL_ELITE_PERIOD_S + 5), elapsed);
    expect(eliteWindow.active).toBe(true);
    expect(elapsed).toBe(0);
  });

  it("R-1.12: the window reopens on the next period after closing", () => {
    // Two full cycles, asserting the cadence repeats rather than firing once.
    const eliteWindow = { active: false, remainingS: 0 };
    let elapsed = 0;
    let opens = 0;

    for (let tick = 0; tick < 60 * (SURVIVAL_ELITE_PERIOD_S * 3); tick += 1) {
      const wasActive = eliteWindow.active;
      elapsed = stepSurvivalEliteWindow(eliteWindow, 1, elapsed);
      if (!wasActive && eliteWindow.active) opens += 1;
    }
    expect(opens).toBeGreaterThanOrEqual(2);
  });
});

describe("R-11.17 the throttle composes with the mode", () => {
  it("R-11.17: mode selects the multiplier source, never both", () => {
    // `06` §8.3: Classic's is the wave multiplier, Survival's is the elite
    // window. Applying both would double-count the elite bonus.
    const classicNormal = waveSpawnMult("classic" as RunMode, 1);
    const survivalNormal = waveSpawnMult("survival" as RunMode, 5);
    expect(classicNormal).toBe(1.0);
    // Survival ignores waveIndex entirely — wave 5's multiplier must not leak in.
    expect(survivalNormal).toBe(1.0);
  });
});
