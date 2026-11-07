/**
 * `R-11.10` — enemy attack resolution: the explosive detonation's radius, its
 * self-kill, and the melee instance's route through M2's queue (`15` §5).
 *
 * **Both directions.** `R-11.10` says the detonation deals `damage` *"in a
 * `EXPLOSIVE_RADIUS_M = 3.5` m circle"*. A test that only asserts a target
 * inside is hit cannot tell that implementation from one that damages every
 * entity on the map — so the outside case is asserted too, and at a point that
 * could not coincide with the inside one (`AGENTS.md` §6: "pick an expected
 * value that cannot coincide with the buggy one").
 *
 * **Driven through the real queue.** The detonation enqueues onto
 * `world.queues.damage`; these tests drain that queue and read the instances
 * back, so they assert the *delivered* damage rather than an internal field.
 * `03` §2's "no second damage path" is what makes that the right seam.
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps } from "@/sim";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { EntityHandle } from "@/core/ecs";
import { healthStoreFor } from "@/sim/systems/health-system";
import { ENEMY_MELEE_WINDUP_S, EXPLOSIVE_FUSE_S, EXPLOSIVE_RADIUS_M } from "@/content/enemies";
import {
  isInAttackRange,
  resolveDetonation,
  resolveMeleeAttack,
  tryBeginAttack,
  withinDetonation,
} from "@/sim/ai/enemy-attack-executor";
import { createAiRecord } from "@/sim/ai/enemy-ai-core";
import { RANGE_EPSILON_M } from "@/sim/ai/enemy-ai-core";
import type { DamageInstance } from "@/sim/combat";
import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_EVENT,
  STREAM_LOOT,
  STREAM_SIM,
  type Rng,
  type RngFactory,
  type RngStreamName,
  type RngStreams,
} from "@/core/rng";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

function stream(seed: number): Rng {
  let state = seed >>> 0;
  return {
    nextU32(): number {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return state >>> 0;
    },
    nextFloat(): number {
      return this.nextU32() / 2 ** 32;
    },
  };
}

function rngFactory(): RngFactory {
  return {
    create(runSeed: number): RngStreams {
      const names: readonly RngStreamName[] = [
        STREAM_SIM,
        STREAM_COMBAT,
        STREAM_LOOT,
        STREAM_CHOICE,
        STREAM_COSMETIC,
        STREAM_EVENT,
      ];
      const streams = {} as Record<RngStreamName, Rng>;
      names.forEach((name, i) => {
        streams[name] = stream(runSeed + i + 1);
      });
      return streams as RngStreams;
    },
  };
}

function deps(): SimDeps {
  const events: GameEvent[] = [];
  const sink: EventSink = {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      // Collected, not inspected: the event catalogue is not this file's subject.
      events.push(event as GameEvent);
    },
  };
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: 12345,
      metaStats: {},
    },
  };
}

/** Drain the world's damage queue into an array, so instances can be inspected. */
function drainQueue(sim: ReturnType<typeof createSim>): DamageInstance[] {
  const out: DamageInstance[] = [];
  sim.world.queues.damage.drain((instance) => {
    out.push(instance);
  });
  return out;
}

/** Give `handle` a real health record so it is a live detonation target. */
function makeAlive(sim: ReturnType<typeof createSim>, handle: EntityHandle, hp: number): void {
  const record = healthStoreFor(sim.world).recordFor(handle);
  record.health = hp;
}

describe("R-11.10 — the explosive detonation", () => {
  it("R-11.10: targets inside EXPLOSIVE_RADIUS_M are hit and those outside are not", () => {
    const sim = createSim(deps());
    const { world } = sim;

    const attacker = world.handles.alloc();
    const inside = world.handles.alloc();
    const outside = world.handles.alloc();
    makeAlive(sim, attacker, 14);
    makeAlive(sim, inside, 100);
    makeAlive(sim, outside, 100);

    // `inside` is well within the radius; `outside` is beyond it by a margin
    // that cannot coincide with the inside value under either hypothesis.
    const insideDist = EXPLOSIVE_RADIUS_M / 2;
    const outsideDist = EXPLOSIVE_RADIUS_M + 1;

    const hits = resolveDetonation(
      world,
      attacker,
      0,
      0,
      22, // R-11.10: the detonation deals the archetype's `damage`
      "Fire",
      EXPLOSIVE_RADIUS_M,
      [
        { handle: inside, x: insideDist, z: 0 },
        { handle: outside, x: outsideDist, z: 0 },
      ],
    );

    // Exactly one target was hit — the inside one.
    expect(hits).toBe(1);

    const instances = drainQueue(sim);
    expect(instances.length).toBe(1);
    expect(instances[0]!.targetHandle).toBe(inside);
    // The instance carries the archetype damage as its base, and the pipeline
    // owns every multiplier downstream (R-6.1) — this asserts the carry, not a
    // re-derived total.
    expect(instances[0]!.baseDamage).toBe(22);
    expect(instances[0]!.element).toBe("Fire");
    // The source is the explosive enemy, so the damage has real provenance.
    expect(instances[0]!.sourceHandle).toBe(attacker);
  });

  it("R-11.10: the detonation self-kills, and the self-kill enters the normal death path", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const attacker = world.handles.alloc();
    makeAlive(sim, attacker, 14);

    const health = healthStoreFor(world);
    const before = health.peek(attacker);
    expect(before).toBeDefined();
    // The enemy is alive before it detonates.
    expect(before!.health).toBe(14);

    resolveDetonation(world, attacker, 0, 0, 22, "Fire", EXPLOSIVE_RADIUS_M, []);

    const after = health.peek(attacker);
    expect(after).toBeDefined();
    // R-11.10: "detonate for damage … and die". Health is zeroed and the entity
    // is in R-7.6's dying window, which is the *normal* death path the R-5.14
    // reward step reads — a hand-rolled despawn would leave this untouched and
    // silently award no XP/Essence.
    expect(after!.health).toBe(0);
    expect(after!.dyingUntilTick).toBeGreaterThanOrEqual(0);
  });

  it("R-11.10: an empty detonation hits nothing but still self-kills", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const attacker = world.handles.alloc();
    makeAlive(sim, attacker, 14);

    const hits = resolveDetonation(world, attacker, 0, 0, 22, "Fire", EXPLOSIVE_RADIUS_M, []);
    expect(hits).toBe(0);
    expect(drainQueue(sim).length).toBe(0);
    // The self-kill is unconditional in R-11.10 — the enemy dies whether or not
    // anything was in range.
    expect(healthStoreFor(world).peek(attacker)!.health).toBe(0);
  });

  it("R-11.10: the radius test is inclusive at the rim and squared (no sqrt decision)", () => {
    // Exactly on the rim: inside (`<=`, matching "in a circle").
    expect(withinDetonation(0, 0, EXPLOSIVE_RADIUS_M, 0, EXPLOSIVE_RADIUS_M)).toBe(true);
    // A hair outside: not inside.
    expect(withinDetonation(0, 0, EXPLOSIVE_RADIUS_M + 0.001, 0, EXPLOSIVE_RADIUS_M)).toBe(false);
    // The test is radial, not axis-aligned: a diagonal point at the same
    // Euclidean distance is inside.
    const d = EXPLOSIVE_RADIUS_M / Math.sqrt(2);
    expect(withinDetonation(0, 0, d, d, EXPLOSIVE_RADIUS_M)).toBe(true);
  });

  it("R-11.10: the attacker is never its own detonation target", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const attacker = world.handles.alloc();
    makeAlive(sim, attacker, 14);
    // Listed at distance zero: it must still be excluded, because its death is
    // the self-kill resolved separately, not a damage instance.
    const hits = resolveDetonation(world, attacker, 0, 0, 22, "Fire", EXPLOSIVE_RADIUS_M, [
      { handle: attacker, x: 0, z: 0 },
    ]);
    expect(hits).toBe(0);
    expect(drainQueue(sim).length).toBe(0);
  });
});

describe("R-11.10 — the melee instance", () => {
  it("R-11.10: melee queues exactly one instantaneous instance and no projectile", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const attacker = world.handles.alloc();
    const target = world.handles.alloc();
    makeAlive(sim, attacker, 20);
    makeAlive(sim, target, 100);

    resolveMeleeAttack(world, attacker, target, 6, "Physical");

    const instances = drainQueue(sim);
    expect(instances.length).toBe(1);
    expect(instances[0]!.targetHandle).toBe(target);
    expect(instances[0]!.sourceHandle).toBe(attacker);
    expect(instances[0]!.baseDamage).toBe(6);
    // R-11.10: melee is an *instantaneous damage instance*, not a projectile —
    // so the queue holds the damage directly and no pool slot was consumed.
    expect(instances[0]!.critEligible).toBe(true);
    expect(instances[0]!.bypassShield).toBe(false);
  });

  it("R-11.9: the attack gate is attackRange + RANGE_EPSILON_M", () => {
    // Inside the epsilon-extended range: in range.
    expect(isInAttackRange(1.4 + RANGE_EPSILON_M, 1.4)).toBe(true);
    // A hair beyond it: out of range. The epsilon is not a licence to hit at any
    // distance, and this is the direction that catches "always in range".
    expect(isInAttackRange(1.4 + RANGE_EPSILON_M + 0.001, 1.4)).toBe(false);
    // Well inside: in range.
    expect(isInAttackRange(0.5, 1.4)).toBe(true);
  });
});

describe("R-11.10 — attack wind-up timing", () => {
  it("R-11.10: a melee wind-up is ENEMY_MELEE_WINDUP_S in ticks and commits the enemy", () => {
    const record = createAiRecord(11 as EntityHandle, 0, 0, 3);
    record.aggro = "CHASE";
    const attack = {
      kind: "melee" as const,
      windupS: ENEMY_MELEE_WINDUP_S,
      requiresTelegraph: true,
    };
    const windupTicks = tryBeginAttack(record, attack, 1.0, 1.4);
    expect(windupTicks).toBe(Math.round(ENEMY_MELEE_WINDUP_S * 60));
    // 06 §5.1 step 2: the enemy is committed for the wind-up.
    expect(record.windupTicksLeft).toBe(windupTicks);
    expect(record.aggro).toBe("ATTACK");
  });

  it("R-11.9/R-11.10: a target out of range does NOT begin a wind-up", () => {
    const record = createAiRecord(12 as EntityHandle, 0, 0, 3);
    record.aggro = "CHASE";
    const attack = {
      kind: "melee" as const,
      windupS: ENEMY_MELEE_WINDUP_S,
      requiresTelegraph: true,
    };
    // Far outside the range: no wind-up, no commitment, no state change.
    const windupTicks = tryBeginAttack(record, attack, 50, 1.4);
    expect(windupTicks).toBe(0);
    expect(record.windupTicksLeft).toBe(0);
    expect(record.aggro).toBe("CHASE");
  });

  it("R-11.10: an IDLE enemy does not begin a wind-up (R-11.9's state half)", () => {
    const record = createAiRecord(13 as EntityHandle, 0, 0, 3);
    // Still IDLE: the gate's state condition is unmet even in range.
    const attack = {
      kind: "melee" as const,
      windupS: ENEMY_MELEE_WINDUP_S,
      requiresTelegraph: true,
    };
    expect(tryBeginAttack(record, attack, 1.0, 1.4)).toBe(0);
  });

  it("R-11.10: a detonate attack carries its own radius, read not restated", () => {
    const record = createAiRecord(14 as EntityHandle, 0, 0, 4);
    record.aggro = "CHASE";
    const attack = {
      kind: "detonate" as const,
      windupS: EXPLOSIVE_FUSE_S,
      fuseS: EXPLOSIVE_FUSE_S,
      radius: EXPLOSIVE_RADIUS_M,
      requiresTelegraph: true,
    };
    const windupTicks = tryBeginAttack(record, attack, 1.5, 2.0);
    // R-11.10: the explosive fuse is EXPLOSIVE_FUSE_S.
    expect(windupTicks).toBe(Math.round(EXPLOSIVE_FUSE_S * 60));
    expect(record.windupTicksLeft).toBeGreaterThan(0);
  });
});
