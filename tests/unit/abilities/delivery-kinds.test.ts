import { describe, expect, it } from "vitest";
import {
  brambleSweep,
  cinderBolt,
  flameNova,
  infernoMaelstrom,
  stoneEruption,
  voltaicArc,
} from "@/content/abilities";
import { idx } from "@/core/ecs";
import { secondsToTicks } from "@/core/time";
import { abilityZonesFor } from "@/sim/systems/ability-zones";
import {
  damageEvents,
  drive,
  equip,
  healthOf,
  newHarness,
  spawnDummy,
  tape,
} from "./ability-harness";

/**
 * Each authored delivery kind fires in the production tick and damages a hostile
 * unit by its formula (`04` §3.1, `R-5.12`, `R-5.13`, `R-6.2`). The tests drive
 * `stepSimulation` through the harness and read `DamageDealt`, so each is red if
 * the behaviour, its registration or the wiring is missing.
 */

describe("aoe_burst — flame_nova (R-5.13, R-5.6 self_centered)", () => {
  it("fires around the player and hits a unit inside the radius by its formula", () => {
    const h = newHarness();
    const near = spawnDummy(h.sim, 3, 0);
    const far = spawnDummy(h.sim, 20, 0);
    const { active } = equip(h.sim, [flameNova]);
    drive(h, secondsToTicks(flameNova.impactDelayS!) + 3, tape());
    const events = damageEvents(h.drainEvents());
    const onNear = events.filter((e) => e.targetHandle === near && e.abilityId === "flame_nova");
    expect(onNear).toHaveLength(1);
    expect(onNear[0]!.amount).toBe(26);
    expect(healthOf(h.sim, far)).toBe(1_000_000);
    expect(active[0]!.cooldownRemainingTicks).toBeGreaterThan(0);
  });

  it("does not fire with nobody within reach (R-5.3: a valid target must exist)", () => {
    const h = newHarness();
    spawnDummy(h.sim, 30, 0);
    const { active } = equip(h.sim, [flameNova]);
    drive(h, 5, tape());
    expect(active[0]!.cooldownRemainingTicks).toBe(0);
  });

  it("the player's damage pool applies (R-6.2: event buff, flat and pct modifiers)", () => {
    const h = newHarness();
    const near = spawnDummy(h.sim, 3, 0);
    h.sim.world.progression.modifiers.push(
      { stat: "damageFlat", op: "flat", value: 4 } as never,
      { stat: "damagePct", op: "pctAdd", value: 0.25 } as never,
    );
    equip(h.sim, [flameNova]);
    drive(h, secondsToTicks(flameNova.impactDelayS!) + 3, tape(), 0.5);
    const hit = damageEvents(h.drainEvents(), near)[0]!;
    // (26 + 4) * (1 + 0.25 + 0.5)
    expect(hit.amount).toBeCloseTo(52.5, 6);
  });
});

describe("chain — voltaic_arc (R-5.12)", () => {
  /** A line of units, 3 m apart along +x starting 4 m from the player. */
  function line(h: ReturnType<typeof newHarness>, n: number) {
    const out = [];
    for (let i = 0; i < n; i += 1) out.push(spawnDummy(h.sim, 4 + i * 3, 0));
    return out;
  }

  it("hits the target then jumps chainCount times, each to the nearest unhit unit in range", () => {
    const h = newHarness();
    const units = line(h, 6);
    const stray = spawnDummy(h.sim, 4 + 3 * 3, 8.5); // 8.5 m off the line: beyond chainRangeM
    equip(h.sim, [voltaicArc]);
    drive(h, 4, tape());
    const hit = new Set(damageEvents(h.drainEvents()).map((e) => e.targetHandle));
    expect([...hit].sort()).toEqual([units[0]!, units[1]!, units[2]!, units[3]!].sort());
    expect(hit.has(units[4]!)).toBe(false);
    expect(hit.has(stray)).toBe(false);
  });

  it("every hit carries the formula damage", () => {
    const h = newHarness();
    line(h, 4);
    equip(h.sim, [voltaicArc]);
    drive(h, 4, tape());
    for (const e of damageEvents(h.drainEvents())) expect(e.amount).toBe(13);
  });

  it("a level-3 arc chains to one more unit (track: chainCount +1)", () => {
    const h = newHarness();
    const units = line(h, 6);
    equip(h.sim, [voltaicArc], null, [3]);
    drive(h, 4, tape());
    const hit = new Set(damageEvents(h.drainEvents()).map((e) => e.targetHandle));
    expect(hit.has(units[4]!)).toBe(true);
    expect(hit.has(units[5]!)).toBe(false);
  });
});

describe("D-651 max-level target cap", () => {
  it("a level-5 voltaic_arc strikes every unit in range, however many and however spread", () => {
    const h = newHarness();
    const units = [];
    // 10 units, 4 m apart on a line (beyond chainRangeM), the farthest 13 m out; one beyond range.
    for (let i = 0; i < 10; i += 1) units.push(spawnDummy(h.sim, 4 + (i % 4) * 3, i - 5));
    const out = spawnDummy(h.sim, 25, 0);
    equip(h.sim, [voltaicArc], null, [5]);
    drive(h, 4, tape());
    const hit = new Set(damageEvents(h.drainEvents()).map((e) => e.targetHandle));
    for (const u of units) expect(hit.has(u)).toBe(true);
    expect(hit.has(out)).toBe(false);
  });

  it("a level-4 voltaic_arc keeps its chain cap", () => {
    const h = newHarness();
    const units = [];
    for (let i = 0; i < 8; i += 1) units.push(spawnDummy(h.sim, 4 + i * 1.2, 0));
    equip(h.sim, [voltaicArc], null, [4]);
    drive(h, 4, tape());
    const hit = new Set(damageEvents(h.drainEvents()).map((e) => e.targetHandle));
    expect(hit.size).toBe(1 + 4);
  });

  it("a flame_nova burst hits every unit in its radius with no target cap", () => {
    const h = newHarness();
    const units = [];
    for (let i = 0; i < 60; i += 1) units.push(spawnDummy(h.sim, 1 + (i % 5), (i % 8) - 4));
    equip(h.sim, [flameNova], null, [5]);
    drive(h, secondsToTicks(flameNova.impactDelayS!) + 3, tape());
    const hit = new Set(damageEvents(h.drainEvents()).map((e) => e.targetHandle));
    expect(hit.size).toBe(60);
  });
});

describe("D-651 flame_nova leaves burning ground", () => {
  it("ticks the lingering flames on a unit that stays inside, at a fraction of the burst", () => {
    const h = newHarness();
    const near = spawnDummy(h.sim, 3, 0);
    const far = spawnDummy(h.sim, 20, 0);
    equip(h.sim, [flameNova]);
    drive(h, secondsToTicks(flameNova.impactDelayS! + flameNova.areaDurationS) + 6, tape());
    const onNear = damageEvents(h.drainEvents()).filter(
      (e) => e.targetHandle === near && e.abilityId === "flame_nova",
    );
    const ticks = Math.floor(flameNova.areaDurationS / flameNova.areaTickIntervalS);
    expect(onNear).toHaveLength(1 + ticks);
    expect(onNear[0]!.amount).toBe(26);
    for (const e of onNear.slice(1))
      expect(e.amount).toBeCloseTo(26 * flameNova.lingerDamageMult!, 5);
    expect(healthOf(h.sim, far)).toBe(1_000_000);
  });

  it("the flames hurt a unit that walks in after the burst", () => {
    const h = newHarness();
    const early = spawnDummy(h.sim, 3, 0);
    equip(h.sim, [flameNova]);
    drive(h, secondsToTicks(flameNova.impactDelayS!) + 3, tape());
    h.drainEvents();
    const late = spawnDummy(h.sim, 2, 2);
    drive(h, secondsToTicks(flameNova.areaTickIntervalS! + 0.3), tape());
    const hit = new Set(damageEvents(h.drainEvents()).map((e) => e.targetHandle));
    expect(hit.has(late)).toBe(true);
    expect(hit.has(early)).toBe(true);
  });
});

describe("ground_zone — stone_eruption (R-5.13)", () => {
  it("places a zone on the unit and ticks every areaTickIntervalS for areaDurationS", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 8, 0);
    equip(h.sim, [stoneEruption]);
    drive(h, secondsToTicks(5), tape());
    const hits = damageEvents(h.drainEvents(), unit).filter(
      (e) => e.abilityId === "stone_eruption",
    );
    // 3.0 s / 0.5 s = 6 ticks from the first cast; the 7 s cooldown outlasts the run.
    expect(hits).toHaveLength(6);
    for (const e of hits) expect(e.amount).toBe(7);
    const spacing = hits[1]!.tick - hits[0]!.tick;
    expect(spacing).toBe(secondsToTicks(0.5));
  });

  it("a level-4 field lasts 1 s longer (track: areaDurationS +1)", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 8, 0);
    equip(h.sim, [stoneEruption], null, [4]);
    drive(h, secondsToTicks(5), tape());
    const hits = damageEvents(h.drainEvents(), unit).filter(
      (e) => e.abilityId === "stone_eruption",
    );
    expect(hits).toHaveLength(8);
  });
});

describe("aura — inferno_maelstrom (R-5.13)", () => {
  it("persists past areaDurationS by refreshing, and never stacks a second aura", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 3, 0);
    equip(h.sim, [infernoMaelstrom]);
    drive(h, secondsToTicks(9), tape());
    const hits = damageEvents(h.drainEvents(), unit).filter(
      (e) => e.abilityId === "inferno_maelstrom",
    );
    const last = hits[hits.length - 1]!.tick;
    expect(last).toBeGreaterThan(secondsToTicks(8));
    expect(abilityZonesFor(h.sim).liveCount).toBe(1);
    // one wave per 0.5 s while the unit stays in range
    expect(hits.length).toBeGreaterThanOrEqual(16);
  });

  it("stops ticking once the ability stops being re-cast and the duration lapses", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 3, 0);
    const { active } = equip(h.sim, [infernoMaelstrom]);
    drive(h, secondsToTicks(1), tape());
    // Remove the ability: no refresh, so the aura expires within its duration.
    (h.sim.world.slots!.active as unknown[])[0] = null;
    void active;
    h.drainEvents();
    drive(h, secondsToTicks(6), tape());
    const hits = damageEvents(h.drainEvents(), unit);
    const last = hits[hits.length - 1]!.tick;
    expect(last).toBeLessThan(h.sim.world.tick - secondsToTicks(1));
  });
});

describe("melee_arc — bramble_sweep (R-5.6 directional, R-5.12)", () => {
  // Aim yaw 0 faces +z. The arc is 70 deg total, range 2.6 m.
  it("hits inside the arc and range only", () => {
    const h = newHarness();
    const front = spawnDummy(h.sim, 0, 2);
    const behind = spawnDummy(h.sim, 0, -2);
    const side = spawnDummy(h.sim, 2, 0.5);
    const tooFar = spawnDummy(h.sim, 0, 5);
    equip(h.sim, [brambleSweep]);
    drive(h, 4, tape(0));
    const hit = new Set(damageEvents(h.drainEvents()).map((e) => e.targetHandle));
    expect(hit.has(front)).toBe(true);
    expect(hit.has(behind)).toBe(false);
    expect(hit.has(side)).toBe(false);
    expect(hit.has(tooFar)).toBe(false);
  });

  it("deals the authored damage and knocks the unit back along the sweep", () => {
    const h = newHarness();
    const front = spawnDummy(h.sim, 0, 2);
    const velocity = h.sim.world.stores.byName.get("Velocity") as {
      set(i: number, r: unknown): void;
      vxOf(i: number): number;
      vzOf(i: number): number;
    };
    velocity.set(idx(front), { vx: 0, vz: 0 });
    equip(h.sim, [brambleSweep]);
    drive(h, 4, tape(0));
    const hits = damageEvents(h.drainEvents(), front);
    expect(hits).toHaveLength(1);
    expect(hits[0]!.amount).toBe(18);
    // knockback 6 m/s along caster-to-victim (+z): the impulse lands on the carried velocity.
    expect(velocity.vzOf(idx(front))).toBeCloseTo(6, 6);
    expect(velocity.vxOf(idx(front))).toBeCloseTo(0, 6);
  });

  it("a level-3 sweep is 15 degrees wider (track: angleDeg +15)", () => {
    // A unit 40 degrees off the aim at 2 m: outside 35 deg, inside 42.5 deg.
    const deg = (40 * Math.PI) / 180;
    const x = 2 * Math.sin(deg);
    const z = 2 * Math.cos(deg);
    const at = (level: number) => {
      const h = newHarness();
      spawnDummy(h.sim, 0, 2); // keeps a directional target in the cone
      const wide = spawnDummy(h.sim, x, z);
      equip(h.sim, [brambleSweep], null, [level]);
      drive(h, 4, tape(0));
      return damageEvents(h.drainEvents()).some((e) => e.targetHandle === wide);
    };
    expect(at(1)).toBe(false);
    expect(at(3)).toBe(true);
  });
});

describe("projectile damage carries its ability (R-5.14, 02 §8.2)", () => {
  it("a player projectile hit emits DamageDealt naming the ability, with the pool applied", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 5, 0);
    equip(h.sim, [cinderBolt]);
    drive(h, secondsToTicks(1.5), tape(), 1);
    const hits = damageEvents(h.drainEvents(), unit);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]!.abilityId).toBe("cinder_bolt");
    expect(hits[0]!.amount).toBe(56);
  });
});
