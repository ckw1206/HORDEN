/**
 * `R-13.5` — the spawn director's wave clock is region-scoped: each region transition restarts it
 * at wave 1 with no pause and no pending elite (`R-11.17`'s amendment), so `R-11.13`'s rate is live
 * again in the new region, region 3 included, where the director's fifth wave is `R-1.7`'s elite
 * wave (`R-1.6`'s and `R-1.7`'s amendments). The banked accumulator is not region-scoped and
 * carries over (`R-11.13`, `R-11.17`'s amendment).
 *
 * Before each transition the probe holds the clock by hand in a mid-region state (a pause after
 * an early wave, a pending elite, a banked budget below every spawn cost, so the transition tick
 * spends nothing), then holds the player on the portal until the transition fires.
 */

import { describe, expect, it } from "vitest";
import { requireRegion } from "@/content/maps/verdant_wilds";
import {
  ELITE_WAVE_BUDGET_MULT,
  ELITE_WAVE_GUARANTEED_ELITES,
  WAVES_PER_WAVE_REGION,
} from "@/content/balance";
import { LIVE_TUNING } from "@/content/tuning";
import { setInvulnerable } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { stepWaveClock, type WaveThrottle } from "@/sim/spawn";
import { healthStoreFor } from "@/sim/systems/health-system";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};
/** A banked budget below every fixture archetype's and elite's `spawnCost` (`R-11.2`). */
const BANKED = 0.25;

interface ClockSnapshot {
  readonly regionIndex: number;
  readonly waveIndex: number;
  readonly waveElapsedS: number;
  readonly interWavePauseS: number;
  readonly guaranteedElitesPending: number;
  readonly budget: number;
}

function snapshot(h: SimHarness): ClockSnapshot {
  const b = h.sim.world.budget;
  return {
    regionIndex: h.sim.world.stage.regionIndex,
    waveIndex: b.waveIndex,
    waveElapsedS: b.waveElapsedS,
    interWavePauseS: b.interWavePauseS,
    guaranteedElitesPending: b.guaranteedElitesPending,
    budget: b.budget,
  };
}

/**
 * Holds the clock paused after `waveIndex` with an elite pending and `BANKED` points, and the
 * player on `regionId`'s portal, until the transition fires. Returns the clock as it stood at the
 * start of the transition tick and as that tick left it.
 */
function crossPortal(
  h: SimHarness,
  regionId: string,
  waveIndex: number,
): { before: ClockSnapshot; after: ClockSnapshot; budgetRegionIndex: number } {
  const { world } = h.sim;
  const anchor = requireRegion(regionId as never).portalAnchors[0]!;
  const from = world.stage.regionIndex;
  world.stage.state = "PORTAL_SPAWNED";
  let before = snapshot(h);
  for (let i = 0; i < 400 && world.stage.regionIndex === from; i += 1) {
    world.budget.waveIndex = waveIndex;
    world.budget.waveElapsedS = LIVE_TUNING.waveDurationS;
    world.budget.interWavePauseS = LIVE_TUNING.interWavePauseS;
    world.budget.guaranteedElitesPending = ELITE_WAVE_GUARANTEED_ELITES;
    world.budget.budget = BANKED;
    world.progression.playerX = anchor.x;
    world.progression.playerZ = anchor.z;
    before = snapshot(h);
    h.step(1, { at: () => IDLE });
  }
  return { before, after: snapshot(h), budgetRegionIndex: world.budget.regionIndex };
}

describe("region transitions reset the director's wave clock (R-13.5, R-11.13, R-11.17, R-1.6, R-1.7)", () => {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const { world } = h.sim;
  h.step(1);
  const player = playerHandleOf(world);
  if (player !== undefined) setInvulnerable(healthStoreFor(world).recordFor(player), 1e12);

  const into2 = crossPortal(h, "region_verdant_outer", 2);
  const rate2: WaveThrottle = { rateMultiplier: -1, waveSpawnMult: -1 };
  stepWaveClock({ ...world.budget }, "classic", 1, rate2);

  const into3 = crossPortal(h, "region_verdant_deep", 3);

  // Region 3: play the director's clock to its fifth wave. The bank is emptied during the last
  // pause so the guaranteed elite cannot be spent on the tick it is granted.
  let wave4Mult = -1;
  let atWave5: { waveSpawnMult: number; pending: number; regionIndex: number } | null = null;
  for (let i = 0; i < 5 * 60 * 60 && atWave5 === null; i += 1) {
    const b = world.budget;
    if (b.waveIndex === WAVES_PER_WAVE_REGION - 1 && b.interWavePauseS > 0) b.budget = 0;
    h.step(1, { at: () => IDLE });
    if (b.waveIndex === WAVES_PER_WAVE_REGION - 1 && b.interWavePauseS === 0) {
      wave4Mult = b.waveSpawnMult;
    }
    if (b.waveIndex === WAVES_PER_WAVE_REGION) {
      atWave5 = {
        waveSpawnMult: b.waveSpawnMult,
        pending: b.guaranteedElitesPending,
        regionIndex: world.stage.regionIndex,
      };
    }
  }

  it("each probe starts mid-region: a pause after an early wave, an elite pending, points banked", () => {
    for (const { before } of [into2, into3]) {
      expect(before.waveIndex).toBeLessThan(WAVES_PER_WAVE_REGION);
      expect(before.interWavePauseS).toBeGreaterThan(0);
      expect(before.guaranteedElitesPending).toBe(ELITE_WAVE_GUARANTEED_ELITES);
      expect(before.budget).toBe(BANKED);
    }
  });

  it("1 → 2: the clock restarts at wave 1 with no pause, no time and no pending elite", () => {
    expect(into2.before.regionIndex).toBe(1);
    expect(into2.after.regionIndex).toBe(2);
    expect(into2.budgetRegionIndex).toBe(2);
    expect(into2.after.waveIndex).toBe(1);
    expect(into2.after.interWavePauseS).toBe(0);
    expect(into2.after.waveElapsedS).toBe(0);
    expect(into2.after.guaranteedElitesPending).toBe(0);
  });

  it("1 → 2: the banked budget carries over the transition unchanged", () => {
    expect(into2.after.budget).toBe(into2.before.budget);
  });

  it("1 → 2: the director's spawn rate in region 2 is above zero", () => {
    expect(rate2.rateMultiplier).toBeGreaterThan(0);
  });

  it("2 → 3: entering the final region restarts the clock at wave 1 and keeps the bank", () => {
    expect(into3.before.regionIndex).toBe(2);
    expect(into3.after.regionIndex).toBe(3);
    expect(into3.budgetRegionIndex).toBe(3);
    expect(into3.after.waveIndex).toBe(1);
    expect(into3.after.interWavePauseS).toBe(0);
    expect(into3.after.waveElapsedS).toBe(0);
    expect(into3.after.guaranteedElitesPending).toBe(0);
    expect(into3.after.budget).toBe(into3.before.budget);
  });

  it("region 3: the director's fifth wave is the elite wave, its rate × ELITE_WAVE_BUDGET_MULT and one elite granted", () => {
    expect(wave4Mult).toBe(1);
    expect(atWave5).not.toBeNull();
    expect(atWave5!.regionIndex).toBe(3);
    expect(atWave5!.waveSpawnMult).toBe(ELITE_WAVE_BUDGET_MULT);
    expect(atWave5!.pending).toBe(ELITE_WAVE_GUARANTEED_ELITES);
  });
});
