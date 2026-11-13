/**
 * `KnockbackApplied` — the event that tells render a unit was shoved
 * (`02` §8.2 catalogue; `R-3.12` the applied impulse, `R-12.10` boss immunity,
 * `R-2.11` ascending order).
 *
 * The event exists so render never reads the velocity store: knockback is a sim
 * outcome, and its cue travels the same event stream as the damage that caused it
 * (`02` §8.2; render stays a snapshot reader, charter §6.2). There is no second,
 * implicit cue: a knockback that emits nothing is invisible.
 *
 * Everything is driven through the real path — an equipped `melee_arc` ability and
 * the swept tick — because that is the only caller of the knockback helper. The
 * impulse an event states must equal the impulse the unit's velocity row actually
 * received, which is what makes it the applied, capped value (`R-3.12`).
 * Impulse expectations are read from the content record and its level track, never
 * restated here.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { brambleSweep, cinderBolt } from "@/content/abilities";
import { BOSS_INTRO_S, guardianRootbeast } from "@/content/bosses";
import { secondsToTicks } from "@/core/time";
import { idx } from "@/core/ecs";
import type { EventPayload, GameEvent } from "@/core/events";
import type { EntityHandle } from "@/core/ids";
import type { Sim } from "@/sim";
import {
  applyKnockback,
  casterHandleFor,
  createAbilityStats,
  fillAbilityStats,
} from "@/sim/abilities";
import { startBossEncounter } from "@/sim/boss";
import {
  damageEvents,
  drive,
  equip,
  immortal,
  newHarness,
  spawnDummy,
  tape,
} from "../abilities/ability-harness";

/** The velocity store, read the way the knockback helper reads it. */
interface VelocityRows {
  has(i: number): boolean;
  set(i: number, row: Record<string, number>): void;
  vxOf(i: number): number;
  vzOf(i: number): number;
}

/** The catalogue row for a shove (`02` §8.2), envelope included. */
type KnockbackApplied = GameEvent<"KnockbackApplied"> & EventPayload["KnockbackApplied"];

function velocityOf(sim: Sim): VelocityRows {
  return sim.world.stores.byName.get("Velocity") as VelocityRows;
}

/** Give a unit the row a moving unit carries; without it nothing can be shoved. */
function makeMovable(sim: Sim, handle: EntityHandle): void {
  velocityOf(sim).set(idx(handle), { vx: 0, vz: 0 });
}

/** The impulse a unit actually received, measured on its own velocity row. */
function appliedImpulse(sim: Sim, handle: EntityHandle): number {
  const v = velocityOf(sim);
  return Math.hypot(v.vxOf(idx(handle)), v.vzOf(idx(handle)));
}

function knockbacks(events: readonly GameEvent[]) {
  const out: {
    targetHandle: EntityHandle;
    sourceHandle: EntityHandle;
    impulse: number;
    tick: number;
  }[] = [];
  for (const e of events) {
    if (e.kind !== "KnockbackApplied") continue;
    // The union carries a member whose `kind` is widened, so the narrowed member is
    // read through the catalogue row it is declared as.
    const p = e as unknown as KnockbackApplied;
    out.push({
      targetHandle: p.targetHandle,
      sourceHandle: p.sourceHandle,
      impulse: p.impulse,
      tick: p.tick,
    });
  }
  return out;
}

/** The authored knockback of `bramble_sweep` at `level`, read from its own track. */
function authoredKnockback(level: number): number {
  const stats = createAbilityStats();
  fillAbilityStats(brambleSweep, level, stats);
  return stats.knockback;
}

const CORE_DOC = readFileSync("docs/design/01-core-rules.md", "utf8");

/** `R-3.12`'s `KNOCKBACK_MAX_MPS`, read from the rulebook's own constant table. */
function rulebookKnockbackCap(): number {
  const row = CORE_DOC.match(/^\|\s*`KNOCKBACK_MAX_MPS`\s*\|\s*([0-9.]+)\s*\|/m);
  if (row === null) throw new Error("KNOCKBACK_MAX_MPS not found in the rulebook");
  return Number(row[1]);
}

describe("KnockbackApplied — the render cue for a shove (02 §8.2, R-3.12)", () => {
  it("one event per knocked unit, in ascending handle order, sourced from the caster", () => {
    const h = newHarness();
    const sim = h.sim;
    // Spawned out of distance order, so the expected order is the entity order
    // (R-2.11) and not what a distance or position sort would produce.
    const left = spawnDummy(sim, -1.1, 1.8);
    const near = spawnDummy(sim, 0, 1.5);
    const right = spawnDummy(sim, 0.9, 2);
    for (const handle of [left, near, right]) makeMovable(sim, handle);
    equip(sim, [brambleSweep]);

    drive(h, 4, tape(0));

    const events = h.drainEvents();
    const caster = casterHandleFor(sim);
    if (caster === null) throw new Error("harness: no player entity");
    const expected = authoredKnockback(1);
    // Controls: all three were inside the sweep and could move, so a missing event
    // is not a unit the arc never reached.
    expect(expected).toBeGreaterThan(0);
    for (const handle of [left, near, right]) {
      expect(damageEvents(events, handle).length).toBe(1);
      expect(velocityOf(sim).has(idx(handle))).toBe(true);
    }

    const knocks = knockbacks(events);
    expect(knocks.map((e) => e.targetHandle)).toEqual([left, near, right]);
    for (const e of knocks) {
      expect(e.sourceHandle).toBe(caster);
      expect(e.impulse).toBeCloseTo(expected, 6);
      expect(Number.isInteger(e.tick)).toBe(true);
      expect(e.tick).toBeGreaterThan(0);
      // The impulse the event states is the impulse the unit actually received.
      expect(appliedImpulse(sim, e.targetHandle)).toBeCloseTo(e.impulse, 6);
    }
  });

  it("carries the applied impulse, not a constant, when the level track raises it", () => {
    const h = newHarness();
    const sim = h.sim;
    const front = spawnDummy(sim, 0, 1.5);
    makeMovable(sim, front);
    equip(sim, [brambleSweep], null, [4]);

    drive(h, 4, tape(0));

    // Control: the level-4 track value is a different number from the base one, so
    // the claim below cannot be met by a hard-coded impulse.
    const expected = authoredKnockback(4);
    expect(expected).not.toBeCloseTo(authoredKnockback(1), 6);
    const events = h.drainEvents();
    expect(damageEvents(events, front).length).toBe(1);

    const knocks = knockbacks(events);
    expect(knocks).toHaveLength(1);
    expect(knocks[0]!.impulse).toBeCloseTo(expected, 6);
    expect(appliedImpulse(sim, front)).toBeCloseTo(expected, 6);
  });

  it("emits nothing for a unit that carries no velocity row", () => {
    const h = newHarness();
    const sim = h.sim;
    const shoved = spawnDummy(sim, 0.9, 2);
    const unmovable = spawnDummy(sim, -0.4, 1.2);
    makeMovable(sim, shoved);

    equip(sim, [brambleSweep]);
    drive(h, 4, tape(0));

    const events = h.drainEvents();
    // Controls: the two units differ in exactly one thing — the row — and the sweep
    // hit both.
    expect(velocityOf(sim).has(idx(unmovable))).toBe(false);
    expect(velocityOf(sim).has(idx(shoved))).toBe(true);
    expect(damageEvents(events, unmovable).length).toBe(1);
    expect(damageEvents(events, shoved).length).toBe(1);

    expect(knockbacks(events).map((e) => e.targetHandle)).toEqual([shoved]);
  });

  it("emits nothing for a boss, which is immune to knockback (R-12.10)", () => {
    const h = newHarness();
    const sim = h.sim;
    immortal(sim);
    const boss = spawnDummy(sim, -0.5, 2.3);
    const minion = spawnDummy(sim, 0.5, 2.3);
    makeMovable(sim, boss);
    makeMovable(sim, minion);
    const caster = casterHandleFor(sim);
    if (caster === null) throw new Error("harness: no player entity");
    const encounter = startBossEncounter(sim.world, guardianRootbeast, 1, caster, boss);
    // Driven past `R-12.9`'s authored intro on the real fsm, because during the
    // intro a boss is invulnerable and that would hide the very hit this test needs
    // to see. Knockback immunity (`R-12.10`) is not phase-dependent.
    equip(sim, [brambleSweep]);
    drive(h, secondsToTicks(BOSS_INTRO_S) + 90, tape(0));

    const events = h.drainEvents();
    // Controls: the fight is ACTIVE, the boss carried a velocity row and the sweep
    // damaged it, so the absent event is the immunity — not an i-frame window, a
    // missing row or a missed hit.
    expect(encounter.fsm.state).toBe("ACTIVE");
    expect(velocityOf(sim).has(idx(boss))).toBe(true);
    expect(damageEvents(events, boss).length).toBeGreaterThan(0);
    expect(damageEvents(events, minion).length).toBeGreaterThan(0);

    const knocked = knockbacks(events);
    expect(knocked.length).toBeGreaterThan(0);
    expect(knocked.map((e) => e.targetHandle)).not.toContain(boss);
    expect(knocked.map((e) => e.targetHandle)).toContain(minion);
  });

  it("emits nothing when a hit applies no impulse", () => {
    const h = newHarness();
    const sim = h.sim;
    const front = spawnDummy(sim, 0, 1.5);
    makeMovable(sim, front);
    // An authored ability that deals damage and moves nobody.
    expect(cinderBolt.knockback).toBe(0);
    equip(sim, [cinderBolt]);

    drive(h, 12, tape(0));

    const events = h.drainEvents();
    // Control: the ability did hit, so an empty list is not an unfired ability.
    expect(damageEvents(events, front).length).toBeGreaterThan(0);
    expect(knockbacks(events)).toEqual([]);
    expect(appliedImpulse(sim, front)).toBe(0);
  });

  it("states the capped impulse, not the force asked for, when the force is over budget", () => {
    // `R-3.12` caps the impulse at `KNOCKBACK_MAX_MPS`, and the capped value is what the
    // cue must carry: a cue stating the requested force would disagree with the sim by
    // the whole overshoot, which is the render-reads-velocity bug the event exists to
    // avoid. No authored ability reaches the cap — the largest is `bramble_sweep` at a
    // third of it — so the over-budget case is driven straight at the helper rather than
    // through content, and the cap is read from the rulebook so a value edited in code
    // alone fails here.
    const cap = rulebookKnockbackCap();
    const h = newHarness();
    const sim = h.sim;
    const shoved = spawnDummy(sim, 0, 1.5);
    makeMovable(sim, shoved);
    const caster = casterHandleFor(sim);
    if (caster === null) throw new Error("harness: no player entity");

    const asked = cap * 2;
    applyKnockback(sim, shoved, 1, 0, asked, caster);

    const events = h.drainEvents();
    const knocks = knockbacks(events);
    // Control: the shove landed and emitted, so an absent event cannot stand in for the
    // assertion below.
    expect(knocks).toHaveLength(1);
    // Both halves: the event states the cap, and the unit received exactly that.
    expect(knocks[0]!.impulse).toBeCloseTo(cap, 6);
    expect(appliedImpulse(sim, shoved)).toBeCloseTo(cap, 6);
    // The requested force is a different number, so the equality above is the cap and
    // not the amount asked for.
    expect(knocks[0]!.impulse).not.toBeCloseTo(asked, 6);
  });

  it("emits nothing for a shove of zero force, which caps to nothing", () => {
    const h = newHarness();
    const sim = h.sim;
    const shoved = spawnDummy(sim, 0, 1.5);
    makeMovable(sim, shoved);
    const caster = casterHandleFor(sim);
    if (caster === null) throw new Error("harness: no player entity");

    applyKnockback(sim, shoved, 1, 0, 0, caster);

    // A zero-force shove is not a shove: no impulse is written and nothing is announced.
    expect(knockbacks(h.drainEvents())).toEqual([]);
    expect(appliedImpulse(sim, shoved)).toBe(0);
  });
});
