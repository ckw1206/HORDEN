/**
 * `R-13.5` — the spawn director's wave clock is region-scoped: crossing the region-1 portal
 * restarts it at wave 1, so `R-11.13`'s rate is live again in region 2 (`R-1.6`, `R-11.17`).
 *
 * The probe finishes region 1's clock by hand (the last wave elapsed, no pause), the state a
 * real region 1 leaves behind, then holds the player on the portal until the transition fires.
 */

import { describe, expect, it } from "vitest";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { WAVES_PER_WAVE_REGION } from "@/content/balance";
import { LIVE_TUNING } from "@/content/tuning";
import { stepWaveClock, type WaveThrottle } from "@/sim/spawn";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const ANCHOR = requireRegion("region_verdant_outer" as never).portalAnchors[0]!;
const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

describe("region transition resets the director's wave clock (R-13.5, R-11.13, R-11.17)", () => {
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
  const clock = world.budget;
  clock.waveIndex = WAVES_PER_WAVE_REGION;
  clock.waveElapsedS = LIVE_TUNING.waveDurationS;
  clock.interWavePauseS = 0;
  clock.guaranteedElitesPending = 1;
  const throttle: WaveThrottle = { rateMultiplier: -1, waveSpawnMult: -1 };
  stepWaveClock(
    { ...clock, survivalEliteWindow: { ...clock.survivalEliteWindow } },
    "classic",
    1,
    throttle,
  );
  const rateBefore = throttle.rateMultiplier;

  world.stage.state = "PORTAL_SPAWNED";
  for (let i = 0; i < 400 && world.stage.regionIndex === 1; i += 1) {
    world.progression.playerX = ANCHOR.x;
    world.progression.playerZ = ANCHOR.z;
    h.step(1, { at: () => IDLE });
  }

  it("region 1's finished clock has a zero rate, so the probe starts from the bug's state", () => {
    expect(rateBefore).toBe(0);
  });

  it("the transition reached region 2 and restarted the clock at wave 1", () => {
    expect(world.stage.regionIndex).toBe(2);
    expect(world.budget.regionIndex).toBe(2);
    expect(world.budget.waveIndex).toBe(1);
    expect(world.budget.interWavePauseS).toBe(0);
    expect(world.budget.guaranteedElitesPending).toBe(0);
    expect(world.budget.waveElapsedS).toBeLessThan(LIVE_TUNING.waveDurationS);
  });

  it("the director's spawn rate in region 2 is above zero", () => {
    const out: WaveThrottle = { rateMultiplier: -1, waveSpawnMult: -1 };
    stepWaveClock(world.budget, "classic", 1, out);
    expect(out.rateMultiplier).toBeGreaterThan(0);
  });
});
