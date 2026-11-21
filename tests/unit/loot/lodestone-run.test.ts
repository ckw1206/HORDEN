/**
 * The Lodestone on a real sim (`R-23.30`, `DECISIONS.md` D-578): `LootSystem` collects it at the
 * player's feet, and every XP orb, heal globe and loot pickup on the ground then flies to the
 * player at `LODESTONE_PULL_SPEED_MPS`, through `ExperienceSystem` and `LootSystem`, under Shy
 * Gems' flee (`R-1.19`) and beyond the magnet radius (`R-9.4`). One placed after the collection
 * stays where it is.
 */
import { describe, expect, it } from "vitest";
import { LODESTONE_PULL_SPEED_MPS } from "@/content/gear";
import { dropKillLoot, dropOneFind } from "@/sim/loot";
import { spawnHealGlobe, spawnXpOrbs, type OrbState } from "@/sim/progression";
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
