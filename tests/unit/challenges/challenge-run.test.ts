/**
 * The Challenge layer on a real headless run, and the Shy Gems orb rule in isolation.
 *
 * Rules held: R-1.17 (a challenge is a run constant folded into the R-16.5 hash only when
 * present), R-1.18 (No Healing zeroes every heal; Glass Jaw scales max health), R-1.19 (a
 * fleeing orb is collected inside the pickup radius and flees inside the band), R-9.4 (with no
 * flee the magnet pull is unchanged).
 */

import { describe, expect, it } from "vitest";
import {
  GLASS_JAW_MAX_HEALTH_MULT,
  SHY_GEMS_FLEE_RADIUS_MULT,
  SHY_GEMS_FLEE_SPEED_MPS,
} from "@/content/challenges";
import { PLAYER_BASE_HEALTH, type HealthStore } from "@/sim/combat";
import { healPlayer, playerHandleOf } from "@/sim/player";
import {
  MAGNET_PULL_SPEED_MPS,
  effectivePickupRadius,
  runHealingEffectiveness,
  stepOrbMagnetAndPickup,
  type OrbState,
} from "@/sim/progression";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const SEED = 0x5eed_c4a1;
const DT = 1 / 60;

const createOrb = (): OrbState => ({ value: 1, magnetState: "idle", x: 0, y: 0, z: 0 });

function run(challengeId?: string) {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    ...(challengeId === undefined ? {} : { challengeId }),
  });
}

function playerHealth(world: object) {
  const store = (world as { stores: { byName: ReadonlyMap<string, unknown> } }).stores.byName.get(
    "Health",
  ) as HealthStore;
  return store.peek(playerHandleOf(world as never)!)!;
}

describe("R-1.17: the challenge is a hashed run constant, neutral when absent", () => {
  it("R-1.17: a run with no challenge carries the neutral record", () => {
    expect(run().sim.world.progression.challenge.isNone).toBe(true);
  });

  it("R-1.17/R-16.5: two runs of one seed that differ only in challenge hash differently from tick 0", () => {
    const plain = run();
    const carnival = run("carnival");
    const diet = run("iron_diet");
    expect(carnival.hash()).not.toBe(plain.hash());
    expect(diet.hash()).not.toBe(plain.hash());
    expect(diet.hash()).not.toBe(carnival.hash());
  });

  it("R-1.17/R-16.5: the same challenge and seed give the same hash after stepping", () => {
    const a = run("carnival");
    const b = run("carnival");
    a.step(120);
    b.step(120);
    expect(a.hash()).toBe(b.hash());
  });
});

describe("R-1.18: Iron Diet on a real run", () => {
  it("R-1.18: Glass Jaw halves the player's starting max health and health", () => {
    const plain = playerHealth(run().sim.world);
    const diet = playerHealth(run("iron_diet").sim.world);
    expect(plain.maxHealth).toBe(PLAYER_BASE_HEALTH);
    expect(diet.maxHealth).toBe(PLAYER_BASE_HEALTH * GLASS_JAW_MAX_HEALTH_MULT);
    expect(diet.health).toBe(diet.maxHealth);
  });

  it("R-1.18: No Healing makes every heal restore nothing", () => {
    const { sim } = run("iron_diet");
    const record = playerHealth(sim.world);
    record.health = 10;
    expect(runHealingEffectiveness(sim.world.progression)).toBe(0);
    healPlayer(sim.world, 25, runHealingEffectiveness(sim.world.progression));
    expect(record.health).toBe(10);

    const plain = run();
    const plainRecord = playerHealth(plain.sim.world);
    plainRecord.health = 10;
    healPlayer(plain.sim.world, 25, runHealingEffectiveness(plain.sim.world.progression));
    expect(plainRecord.health).toBe(35);
  });
});

describe("R-1.19: a Shy Gem", () => {
  const pickup = effectivePickupRadius(0);
  const flee = (x: number) => {
    const orb = createOrb();
    orb.x = x;
    const collected = stepOrbMagnetAndPickup(
      orb,
      0,
      0,
      0,
      DT,
      undefined,
      SHY_GEMS_FLEE_SPEED_MPS,
      SHY_GEMS_FLEE_RADIUS_MULT,
    );
    return { collected, x: orb.x, z: orb.z };
  };

  it("R-1.19: inside the pickup radius is collected without moving", () => {
    expect(flee(pickup - 0.01)).toEqual({ collected: true, x: pickup - 0.01, z: 0 });
  });

  it("R-1.19: inside the flee band runs straight away at the flee speed", () => {
    const start = pickup + 0.5;
    const r = flee(start);
    expect(r.collected).toBe(false);
    expect(r.x).toBeCloseTo(start + SHY_GEMS_FLEE_SPEED_MPS * DT, 6);
    expect(r.z).toBe(0);
  });

  it("R-1.19: beyond the flee band stays put", () => {
    const start = pickup * SHY_GEMS_FLEE_RADIUS_MULT + 0.5;
    expect(flee(start)).toEqual({ collected: false, x: start, z: 0 });
  });

  it("R-1.19/R-9.4: with no flee speed the magnet still pulls toward the player", () => {
    const orb = createOrb();
    orb.x = pickup - 0.01;
    stepOrbMagnetAndPickup(orb, 0, 0, 0, DT);
    expect(orb.x).toBeCloseTo(pickup - 0.01 - MAGNET_PULL_SPEED_MPS * DT, 6);
  });

  it("R-1.19/R-3.1: a player running at full speed catches a fleeing gem", () => {
    const orb = createOrb();
    orb.x = pickup * SHY_GEMS_FLEE_RADIUS_MULT - 0.1;
    let playerX = 0;
    let caught = false;
    for (let t = 0; t < 600 && !caught; t += 1) {
      playerX += 6.0 * DT; // R-3.1 PLAYER_MAX_SPEED_MPS
      caught = stepOrbMagnetAndPickup(
        orb,
        playerX,
        0,
        0,
        DT,
        undefined,
        SHY_GEMS_FLEE_SPEED_MPS,
        SHY_GEMS_FLEE_RADIUS_MULT,
      );
    }
    expect(caught).toBe(true);
  });
});
