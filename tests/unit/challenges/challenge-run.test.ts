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
  ORB_RADIUS_M,
  effectivePickupRadius,
  runHealingEffectiveness,
  spawnXpOrbs,
  stepOrbFlee,
  stepOrbMagnetAndPickup,
  type OrbState,
} from "@/sim/progression";
import { requireRegion, type RegionDef } from "@/content/maps/verdant_wilds";
import { buildSolidSet, enemySolidsFor, type SolidSet } from "@/sim/world";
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
  const ARENA = { minX: -70, maxX: 70, minZ: -70, maxZ: 70 };
  const stepFlee = (orb: OrbState, playerX: number, solids: SolidSet | null = null) =>
    stepOrbFlee(
      orb,
      playerX,
      0,
      0,
      DT,
      SHY_GEMS_FLEE_SPEED_MPS,
      SHY_GEMS_FLEE_RADIUS_MULT,
      ARENA,
      solids,
    );
  const flee = (x: number) => {
    const orb = createOrb();
    orb.x = x;
    const collected = stepFlee(orb, 0);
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
      caught = stepFlee(orb, playerX);
    }
    expect(caught).toBe(true);
  });

  it("R-1.19/R-2.4: a gem fleeing into the arena wall stops inside it and is still caught", () => {
    const orb = createOrb();
    orb.x = 69.5;
    let playerX = 66; // 3.5 m away: outside the pickup radius, inside the flee band
    let caught = false;
    for (let t = 0; t < 600 && !caught; t += 1) {
      caught = stepFlee(orb, playerX);
      expect(orb.x).toBeLessThanOrEqual(ARENA.maxX - ORB_RADIUS_M);
      // The player walks toward the wall and stops at it (its own R-2.4 clamp).
      playerX = Math.min(playerX + 6.0 * DT, ARENA.maxX - 0.5);
    }
    expect(caught).toBe(true);
  });

  it("R-1.19: a gem does not flee through an obstacle", () => {
    const boulder = buildSolidSet(
      0,
      [],
      [{ aabb: { minX: 2, maxX: 4, minY: 0, maxY: 3, minZ: -1, maxZ: 1 } }],
    );
    const orb = createOrb();
    orb.x = 1.98;
    expect(stepFlee(orb, 1.98 - pickup - 0.5, boulder)).toBe(false);
    expect(orb.x).toBe(1.98);
    // In open ground the same step is taken.
    expect(stepFlee(orb, 1.98 - pickup - 0.5, buildSolidSet(0, [], []))).toBe(false);
    expect(orb.x).toBeGreaterThan(1.98);
  });
});

describe("R-1.19: Shy Gems on a real run", () => {
  /** One XP orb placed in the flee band east of the player; one tick; its distance after. */
  function distanceAfterOneTick(challengeId?: string): { before: number; after: number } {
    const h = run(challengeId);
    const prog = h.sim.world.progression;
    const offset = effectivePickupRadius(0) + 0.5;
    spawnXpOrbs(prog, "basic", 1, 1, prog.playerX + offset, prog.playerZ);
    const orb = prog.orbs[prog.orbs.length - 1]!;
    const before = Math.hypot(orb.x - prog.playerX, orb.z - prog.playerZ);
    h.step(1);
    return { before, after: Math.hypot(orb.x - prog.playerX, orb.z - prog.playerZ) };
  }

  it("R-1.19: under carnival an orb in the flee band moves away from the player", () => {
    const { before, after } = distanceAfterOneTick("carnival");
    expect(after).toBeCloseTo(before + SHY_GEMS_FLEE_SPEED_MPS * DT, 5);
  });

  it("R-1.19: with no challenge the same orb stays put (outside the R-9.4 magnet)", () => {
    const { before, after } = distanceAfterOneTick();
    expect(after).toBeCloseTo(before, 9);
  });
});

describe("R-1.19: Shy Gems on a real run stay inside the region and stop at its obstacles", () => {
  /**
   * A carnival run with the player moved to (playerX, z) and one XP orb placed at (orbX, z): in
   * the flee band, east of the player. Steps one tick and returns the orb's x.
   */
  function orbXAfterOneTick(playerX: number, orbX: number, z: number): number {
    const h = run("carnival");
    const prog = h.sim.world.progression;
    prog.playerX = playerX;
    prog.playerZ = z;
    spawnXpOrbs(prog, "basic", 1, 1, orbX, z);
    const orb = prog.orbs[prog.orbs.length - 1]!;
    h.step(1);
    return orb.x;
  }

  function regionOf() {
    const { sim } = run("carnival");
    return requireRegion(sim.world.stage.regionId as RegionDef["id"]);
  }

  it("R-1.19/R-2.4: an orb at the region's east edge does not flee past its bounds", () => {
    const { bounds } = regionOf();
    const limit = bounds.maxX - ORB_RADIUS_M;
    const orbX = limit - 0.01;
    const x = orbXAfterOneTick(orbX - effectivePickupRadius(0) - 0.5, orbX, 0);
    expect(x).toBeLessThanOrEqual(limit);
    expect(x).toBeGreaterThan(orbX - 1e-9);
  });

  it("R-1.19: an orb against one of the region's obstacles does not step through it", () => {
    // The first solid that is a wall at ground height (not a ramp, spans the orb's band).
    const box = enemySolidsFor(regionOf()).boxes.find(
      (b) => !b.isRamp && b.minY < 2 * ORB_RADIUS_M && b.maxY > 0,
    )!;
    const z = (box.minZ + box.maxZ) / 2;
    // The centre sits 1 cm short of the face, so one flee step would cross it.
    const orbX = box.minX - 0.01;
    const x = orbXAfterOneTick(orbX - effectivePickupRadius(0) - 0.5, orbX, z);
    expect(x).toBe(orbX);
  });
});
