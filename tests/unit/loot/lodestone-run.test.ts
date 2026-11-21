/**
 * The Lodestone on a real sim (`R-23.30`, `DECISIONS.md` D-578): `LootSystem` collects it at the
 * player's feet, and every XP orb, heal globe and loot pickup on the ground then flies to the
 * player at `LODESTONE_PULL_SPEED_MPS`, through `ExperienceSystem` and `LootSystem`, under Shy
 * Gems' flee (`R-1.19`) and beyond the magnet radius (`R-9.4`). One placed after the collection
 * stays where it is, whichever collection took the Lodestone: `LootSystem`, a round clear, the
 * portal or the final boss's fall (`R-23.12`).
 */
import { describe, expect, it } from "vitest";
import { LODESTONE_PULL_SPEED_MPS } from "@/content/gear";
import { BOSS_DEFS } from "@/content/bosses";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { NULL_HANDLE } from "@/core/ecs";
import type { InputFrame } from "@/core/input";
import { startBossEncounter } from "@/sim/boss";
import { setInvulnerable } from "@/sim/combat";
import { dropKillLoot, dropOneFind } from "@/sim/loot";
import { playerHandleOf } from "@/sim/player";
import { spawnHealGlobe, spawnXpOrbs, type OrbState } from "@/sim/progression";
import { healthStoreFor } from "@/sim/systems/health-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const STEP_M = LODESTONE_PULL_SPEED_MPS / 60;

function shyGemsRun() {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 0x10de_57e1,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    challengeId: "carnival", // Shy Gems: orbs near the player flee (R-1.19)
    answerLevelUps: true,
  });
}

describe("R-23.30 a Lodestone collected in a run", () => {
  it("R-23.30: pulls every orb, heal globe and loot pickup at 30 m/s, ignoring the magnet and the flee; a later orb stays put", () => {
    const h = shyGemsRun();
    const world = h.sim.world;
    const run = world.progression;
    const sink = { emit: () => undefined };
    const px = run.playerX;
    const pz = run.playerZ;
    expect(run.challenge.orbFleeSpeedMps).toBeGreaterThan(0);

    // Ground: an XP orb 20 m east, a heal globe 3.5 m north (inside the flee band), gold 18 m south.
    spawnXpOrbs(run, "basic", 1, 1, px + 20, pz);
    spawnHealGlobe(run, 15, px, pz + 3.5);
    dropKillLoot(world, sink, "basic", true, px, pz - 18);
    const xp = run.orbs[run.orbs.length - 2]!;
    const globe = run.orbs[run.orbs.length - 1]!;
    const gold = world.loot.pickups[world.loot.pickups.length - 1]!;
    expect(gold.lootKind).toBe("gold");

    dropOneFind(world, sink, "lodestone", px, pz);
    h.step(1); // LootSystem collects the Lodestone at the feet
    expect(world.loot.pickups.some((p) => p.lootKind === "lodestone")).toBe(false);
    expect([xp.magnetState, globe.magnetState, gold.magnetState]).toEqual([
      "vacuumed",
      "vacuumed",
      "vacuumed",
    ]);

    // An orb placed after the collection, 25 m west: never marked and never moved.
    spawnXpOrbs(run, "basic", 1, 1, px - 25, pz);
    const later: OrbState = run.orbs[run.orbs.length - 1]!;

    const dist = (o: { x: number; z: number }) => Math.hypot(o.x - run.playerX, o.z - run.playerZ);
    const xp0 = dist(xp);
    const gold0 = dist(gold);
    h.step(10);
    expect(xp0 - dist(xp)).toBeCloseTo(10 * STEP_M, 6);
    expect(gold0 - dist(gold)).toBeCloseTo(10 * STEP_M, 6);
    // The heal globe sat inside the flee band: it came in rather than running away.
    expect(run.orbs.includes(globe)).toBe(false);

    const goldBefore = world.loot.ledger.gold;
    h.step(40);
    expect(run.orbs.includes(xp)).toBe(false);
    expect(world.loot.pickups.includes(gold)).toBe(false);
    expect(world.loot.ledger.gold).toBeGreaterThan(goldBefore);
    expect(later.magnetState).toBe("idle");
    expect(run.orbs.includes(later)).toBe(true);
    expect(Math.hypot(later.x - (px - 25), later.z - pz)).toBe(0);
  });

  it("R-23.30, R-16.5: the same seed and the same Lodestone give the same hash", () => {
    const go = () => {
      const h = shyGemsRun();
      const run = h.sim.world.progression;
      spawnXpOrbs(run, "basic", 1, 1, run.playerX + 20, run.playerZ);
      dropOneFind(h.sim.world, { emit: () => undefined }, "lodestone", run.playerX, run.playerZ);
      h.step(30);
      return h.hash();
    };
    expect(go()).toBe(go());
  });
});

const SINK = { emit: () => undefined };
const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** A Classic fixture run with an invulnerable player, so it lives through a whole wave. */
function classicRun(runSeed: number) {
  const h = makeSim({
    content: createFixtureSpec(),
    runSeed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  const player = playerHandleOf(h.sim.world);
  if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
  return h;
}

/** Place an XP orb at (`x`,`z`) and return it. */
function xpOrbAt(run: Parameters<typeof spawnXpOrbs>[0], x: number, z: number): OrbState {
  spawnXpOrbs(run, "basic", 1, 1, x, z);
  return run.orbs[run.orbs.length - 1]!;
}

describe("R-23.30 a Lodestone taken by a round clear, the portal or the final boss's fall", () => {
  it("R-23.30, R-23.12: a round clear that takes a Lodestone marks the orbs, never its own drops or anything later", () => {
    const h = classicRun(0x15a1);
    const world = h.sim.world;
    const run = world.progression;
    h.step(1700);
    h.drainEvents();
    // The Lodestone and an orb lie far outside the magnet radius until the clear.
    dropOneFind(world, SINK, "lodestone", run.playerX + 80, run.playerZ);
    const before = xpOrbAt(run, run.playerX - 70, run.playerZ);
    let cleared = false;
    for (let i = 0; i < 400 && !cleared; i += 1) {
      h.step(1, { at: () => IDLE });
      cleared = h.drainEvents().some((e) => e.kind === "RoundCleared");
    }
    expect(cleared).toBe(true);
    expect(world.loot.pickups.some((p) => p.lootKind === "lodestone")).toBe(false);
    expect(before.magnetState).toBe("vacuumed");
    // Everything on the ground now spawned at or after the clear.
    expect(world.loot.pickups.every((p) => p.magnetState !== "vacuumed")).toBe(true);

    const later = xpOrbAt(run, run.playerX + 60, run.playerZ + 10);
    const lx = later.x;
    const lz = later.z;
    h.step(20, { at: () => IDLE });
    expect(later.magnetState).toBe("idle");
    expect([later.x, later.z]).toEqual([lx, lz]);
    expect(world.loot.pickups.every((p) => p.magnetState !== "vacuumed")).toBe(true);
  });

  it("R-23.30, R-23.12: the portal takes a Lodestone, and an orb in the new region stays idle", () => {
    const anchor = requireRegion("region_verdant_outer" as never).portalAnchors[0]!;
    const h = classicRun(0xc1a5_51c0);
    const world = h.sim.world;
    const run = world.progression;
    h.step(1);
    world.stage.state = "PORTAL_SPAWNED";
    dropOneFind(world, SINK, "lodestone", anchor.x + 80, anchor.z);
    for (let i = 0; i < 400 && world.stage.regionIndex === 1; i += 1) {
      run.playerX = anchor.x;
      run.playerZ = anchor.z;
      h.step(1, { at: () => IDLE });
    }
    expect(world.stage.regionIndex).toBe(2);
    expect(world.loot.pickups.some((p) => p.lootKind === "lodestone")).toBe(false);

    // New region: an orb and a gold pickup, both far from the player. The gold keeps
    // `LootSystem` running, so a vacuum left over from the portal would reach the orb.
    const later = xpOrbAt(run, run.playerX + 25, run.playerZ);
    const lx = later.x;
    const lz = later.z;
    dropKillLoot(world, SINK, "basic", true, run.playerX - 20, run.playerZ);
    h.step(10, { at: () => IDLE });
    expect(later.magnetState).toBe("idle");
    expect([later.x, later.z]).toEqual([lx, lz]);
    expect(world.loot.pickups.length).toBeGreaterThan(0);
    expect(world.loot.pickups.every((p) => p.magnetState === "idle")).toBe(true);
  });

  it("R-23.30, R-23.12: the final boss's fall takes a Lodestone on the ground and marks the orbs", () => {
    const h = classicRun(0x5eed05f2);
    const world = h.sim.world;
    h.step(1);
    world.stage.regionId = "region_rootheart_sanctum";
    world.stage.state = "FINAL_REGION";
    world.progression.playerX = -36;
    world.progression.playerZ = 0;
    const finalBoss = BOSS_DEFS.find((def) => def.isFinal);
    if (finalBoss === undefined) throw new Error("fixture lost the final boss record");
    const encounter = startBossEncounter(world, finalBoss, 1, NULL_HANDLE, world.handles.alloc());
    encounter.fsm.health = 0;
    encounter.fsm.state = "DEAD";
    encounter.fsm.deathTicksLeft = 120;
    dropOneFind(world, SINK, "lodestone", 40, 0);
    const orb = xpOrbAt(world.progression, 40, 30);
    h.step(60);
    expect(world.run.outcome).toBe("won");
    expect(world.loot.pickups.length).toBe(0);
    expect(orb.magnetState).toBe("vacuumed");
  });
});
