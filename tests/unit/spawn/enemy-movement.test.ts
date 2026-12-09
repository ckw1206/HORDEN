/**
 * `06` §3.4 (BINDING) — intent purity, and the movement system's application of
 * it (`15` §5).
 *
 * **The property.** `06.3.1`: *"Modules compute intent; the movement system
 * applies it. Behaviour modules never write a transform, velocity, or attack
 * state directly."* Two things follow, and this file tests both:
 *
 * 1. **Intent is pure.** The same `BehaviourInput` fixture yields a deep-equal
 *    intent every time, so a module carries no hidden state and a replay is
 *    reproducible. This is the property that makes the director and FSM
 *    step-testable with no render context (charter §2.6).
 * 2. **Application is the system's.** `EnemyAISystem` is the thing that writes a
 *    transform, and it writes it from the intent — demonstrated by driving the
 *    real system and reading the position back.
 *
 * **The R-11.7 cadence is asserted here through the system**, not only through
 * the predicate: `shouldThinkThisTick` returning `true` is necessary but not
 * sufficient, because the system could ignore it. The movement test therefore
 * asserts that a transform moves on the phased tick and that the module's
 * `think` is not called on an off-tick.
 */

import { describe, expect, it, vi } from "vitest";
import { createSim, type SimDeps } from "@/sim";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { idx, type EntityHandle } from "@/core/ecs";
import { healthStoreFor } from "@/sim/systems/health-system";
import { StatusEffectSystem, applyStatusToEntity } from "@/sim/systems/status-effect-system";
import {
  EnemyAISystem,
  attachEnemy,
  aiRecordFor,
  detachEnemy,
} from "@/sim/ai/enemy-movement-system";
import { AI_THINK_INTERVAL_TICKS } from "@/sim/ai/enemy-ai-core";
import { isCommitted } from "@/sim/ai/enemy-ai-core";
import type {
  BehaviourFactory,
  BehaviourInput,
  BehaviourInstance,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "@/sim/ai/behaviours/behaviour";
import { createBehaviourRegistry } from "@/sim/ai/behaviours/registry";
import { enemyDefsById, type EnemyDef } from "@/content/enemies";
import { SEPARATION_STRENGTH } from "@/sim/ai/steering";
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
      runSeed: 999,
    },
  };
}

/** A fixed `BehaviourInput` fixture — the same value every call. */
function fixtureInput(overrides: Partial<BehaviourInput> = {}): BehaviourInput {
  return {
    tick: 12,
    selfPos: { x: 1, y: 0, z: 2 },
    selfVel: { x: 0.5, y: 0, z: 0 },
    selfFacing: { x: 1, y: 0, z: 0 },
    playerPos: { x: 10, y: 0, z: 2 },
    playerAlive: true,
    distanceToPlayer: 9,
    hasLineOfSight: true,
    attackCooldownRemainingTicks: 0,
    aggroState: "CHASE",
    neighbours: [],
    memory: 0,
    ...overrides,
  };
}

/**
 * A **fresh** `BehaviourInput` carrying exactly the same values as
 * {@link fixtureInput}. Each call allocates new nested objects, so two calls are
 * `toEqual` but never `toBe` — which is what makes the purity assertions
 * meaningful: the same *world state*, delivered as distinct objects.
 *
 * This is deliberately not "mutate the input": mutating an input
 * creates a *different* world state, so a correct pure function must return a
 * different intent, and that form false-positives on `pursue_melee`.
 */
function freshInput(overrides: Partial<BehaviourInput> = {}): BehaviourInput {
  return fixtureInput(overrides);
}

/** A behaviour instance that counts its `think` calls and returns a fixed intent. */
function countingBehaviour(counter: { thinks: number }): BehaviourFactory {
  return (): BehaviourInstance => ({
    kind: "pursue_melee",
    init(): void {},
    think(): BehaviourIntent {
      counter.thinks += 1;
      return {
        desiredVelocity: { x: 3, y: 0, z: 0 },
        facing: { x: 1, y: 0, z: 0 },
        attack: null,
      };
    },
    exit(): void {},
  });
}

/** A minimal spawn ctx for the factories above; the behaviour ignores it. */
function spawnCtxFor(sim: ReturnType<typeof createSim>): BehaviourSpawnCtx {
  return {
    def: {} as BehaviourSpawnCtx["def"],
    params: {},
    world: {
      isAlive: () => true,
      positionOf: () => ({ x: 0, y: 0, z: 0 }),
      tick: sim.world.tick,
    },
    rng: { nextFloat: () => 0.5 },
  };
}

/** Ensure the world has a Transform store, then place `handle` at `(x, z)`. */
function placeAt(
  sim: ReturnType<typeof createSim>,
  handle: EntityHandle,
  x: number,
  z: number,
): void {
  const stores = (sim.world.stores as { byName: Map<string, unknown> }).byName;
  let transform = stores.get("Transform") as
    | {
        set(i: number, row: Record<string, number>): void;
        get(i: number): Record<string, number> | undefined;
      }
    | undefined;
  if (transform === undefined) {
    transform = makeSoAStore(["x", "y", "z", "facingX", "facingZ"]);
    stores.set("Transform", transform);
  }
  transform.set(idx(handle), { x, y: 0, z, facingX: 1, facingZ: 0 });
}

/** A minimal SoA store, enough for the movement system's reads and writes. */
function makeSoAStore(fields: readonly string[]): {
  set(i: number, row: Record<string, number>): void;
  get(i: number): Record<string, number> | undefined;
  forEachRow(fn: (i: number, row: Record<string, number>) => void): void;
} {
  const rows: (Record<string, number> | undefined)[] = [];
  return {
    set(i, row) {
      const copy: Record<string, number> = {};
      for (const f of fields) copy[f] = row[f] ?? 0;
      rows[i] = copy;
    },
    get(i) {
      return rows[i];
    },
    forEachRow(fn) {
      for (let i = 0; i < rows.length; i += 1) {
        const r = rows[i];
        if (r !== undefined) fn(i, r);
      }
    },
  };
}

describe("06 §3.4 (binding) — behaviour intent is pure and application is the system's", () => {
  /**
   * This block drives the **three registered modules** through the real registry, so
   * deleting or breaking a module fails here.
   *
   * **The form is "fresh objects with the SAME values", not "mutate the input".**
   * Mutating an input makes it a *different world state*, so a correct pure
   * function must then return a *different* intent — that form produced a false
   * positive on `pursue_melee`, which is demonstrably pure. Fresh objects with
   * identical values are the same world state, so a pure module must return a
   * deep-equal intent while an impure one (accumulated state, a clock, a live
   * cache) diverges.
   */
  it("06.3.1: each REGISTERED module yields a deep-equal intent for fresh-but-equal inputs", () => {
    const registry = createBehaviourRegistry();
    const registered = registry.registeredIds();
    // Guard the guard: an empty registry would make this test vacuously pass.
    expect(registered.length).toBe(4);
    expect([...registered].sort()).toEqual(
      ["flee_low_hp", "kite_ranged", "pursue_melee", "rush_detonate"].sort(),
    );

    const defs = [...enemyDefsById().values()];
    for (const id of registered) {
      const factory = registry.factoryFor(id);
      expect(factory, `factory for ${id}`).toBeDefined();

      // The archetype whose behaviour stack names this module, so it is
      // exercised with the record it actually ships for.
      const def = defs.find((d) => d.behaviours.some((b) => b.key === id));
      expect(def, `an authored archetype using ${id}`).toBeDefined();

      const instance = (factory as BehaviourFactory)({
        def: def as EnemyDef,
        params: {},
        world: { isAlive: () => true, positionOf: () => ({ x: 0, y: 0, z: 0 }), tick: 0 },
        rng: { nextFloat: () => 0.5 },
      });

      // Two FRESH input objects carrying identical values: the same world state.
      const first = instance.think(1 as EntityHandle, freshInput());
      const second = instance.think(1 as EntityHandle, freshInput());
      expect(second, `${id} must be a pure function of its input`).toEqual(first);

      // Calling the same instance again must not accumulate state.
      const third = instance.think(1 as EntityHandle, freshInput());
      expect(third, `${id} must not accumulate state across thinks`).toEqual(first);
    }
  });

  it("06.3.1: a registered module's intent does not alias its input (no shared mutable state)", () => {
    // The other direction: purity also means the returned intent must not be a
    // live view onto the caller's input. If it aliased, the caller mutating its
    // own input next tick would retroactively change an already-returned intent.
    const registry = createBehaviourRegistry();
    const defs = [...enemyDefsById().values()];

    for (const id of registry.registeredIds()) {
      const def = defs.find((d) => d.behaviours.some((b) => b.key === id));
      const factory = registry.factoryFor(id) as BehaviourFactory;
      const instance = factory({
        def: def as EnemyDef,
        params: {},
        world: { isAlive: () => true, positionOf: () => ({ x: 0, y: 0, z: 0 }), tick: 0 },
        rng: { nextFloat: () => 0.5 },
      });

      const input = freshInput();
      const inputPlayerPos = input.playerPos;
      const intent = instance.think(1 as EntityHandle, input);

      expect(intent.desiredVelocity, `${id}.desiredVelocity aliases the input`).not.toBe(
        inputPlayerPos,
      );
      expect(intent.facing, `${id}.facing aliases the input`).not.toBe(inputPlayerPos);
      expect(intent.desiredVelocity, `${id}.desiredVelocity aliases facing`).not.toBe(
        intent.facing,
      );
    }
  });

  it("R-11.7: the system calls think on the phased tick and NOT on the off-tick", () => {
    const sim = createSim(deps());
    const counter = { thinks: 0 };
    const handle = sim.world.handles.alloc();
    const index = idx(handle);
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    placeAt(sim, handle, 0, 0);
    attachEnemy(sim.world, handle, 0, 0, 3, countingBehaviour(counter), spawnCtxFor(sim));

    // The first tick this entity thinks on is its index phase (R-11.7).
    const phase = index % AI_THINK_INTERVAL_TICKS;

    // Drive to the phased tick without thinking first.
    sim.world.tick = phase;
    EnemyAISystem.run(sim, sim.world.input);
    expect(counter.thinks).toBe(1);

    // The very next tick is not its phase: the module must NOT be called.
    sim.world.tick = phase + 1;
    EnemyAISystem.run(sim, sim.world.input);
    expect(counter.thinks).toBe(1);

    // One full interval later it thinks again.
    sim.world.tick = phase + AI_THINK_INTERVAL_TICKS;
    EnemyAISystem.run(sim, sim.world.input);
    expect(counter.thinks).toBe(2);
  });

  it("R-11.8: the system writes a transform from the intent (application, not intent)", () => {
    const sim = createSim(deps());
    const counter = { thinks: 0 };
    const handle = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    placeAt(sim, handle, 0, 0);
    attachEnemy(sim.world, handle, 0, 0, 3, countingBehaviour(counter), spawnCtxFor(sim));

    const transform = (sim.world.stores as { byName: Map<string, unknown> }).byName.get(
      "Transform",
    ) as { get(i: number): Record<string, number> | undefined };

    const before = transform.get(idx(handle))!;
    expect(before["x"]).toBe(0);

    // The intent asks for +X at 3 m/s. Integration is bounded by
    // ENEMY_ACCEL_MPSS × dt in the first tick, but it must be strictly positive
    // and strictly +X — the module never touched this row itself.
    sim.world.tick = idx(handle) % AI_THINK_INTERVAL_TICKS;
    EnemyAISystem.run(sim, sim.world.input);
    const afterTick1 = transform.get(idx(handle))!;
    expect(afterTick1["x"]).toBeGreaterThan(0);
    expect(afterTick1["z"]).toBe(0);

    // Over many ticks it keeps closing on the intent's direction.
    const afterOne = afterTick1["x"] ?? 0;
    sim.world.tick += 1;
    EnemyAISystem.run(sim, sim.world.input);
    const afterTick2 = transform.get(idx(handle))!;
    expect(afterTick2["x"]).toBeGreaterThan(afterOne);
  });

  it("R-11.8: separation pushes two overlapping enemies apart through the system", () => {
    const sim = createSim(deps());
    // Two neighbours placed inside SEPARATION_RADIUS_M of each other, both with
    // a zero desired direction: only separation can move them.
    const idle = (): BehaviourFactory => () => ({
      kind: "pursue_melee",
      init(): void {},
      think(): BehaviourIntent {
        return {
          desiredVelocity: { x: 0, y: 0, z: 0 },
          facing: { x: 1, y: 0, z: 0 },
          attack: null,
        };
      },
      exit(): void {},
    });

    const a = sim.world.handles.alloc();
    const b = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(a).health = 20;
    healthStoreFor(sim.world).recordFor(b).health = 20;
    placeAt(sim, a, 0, 0);
    placeAt(sim, b, 0.2, 0);
    attachEnemy(sim.world, a, 0, 0, 3, idle(), spawnCtxFor(sim));
    attachEnemy(sim.world, b, 0.2, 0, 3, idle(), spawnCtxFor(sim));

    // Both think, then both apply. A and B must move in opposite X directions.
    // The cadence phases differ, so drive several ticks to let both think.
    for (let t = 0; t < AI_THINK_INTERVAL_TICKS * 2; t += 1) {
      sim.world.tick = t;
      EnemyAISystem.run(sim, sim.world.input);
    }

    const transform = (sim.world.stores as { byName: Map<string, unknown> }).byName.get(
      "Transform",
    ) as { get(i: number): Record<string, number> | undefined };
    const aX = transform.get(idx(a))!["x"]!;
    const bX = transform.get(idx(b))!["x"]!;
    // They started at 0 and 0.2; separation must have widened the gap.
    expect(bX - aX).toBeGreaterThan(0.2);
    // And the magnitudes are bounded by the SEPARATION_STRENGTH term, so this is
    // repulsion rather than an unbounded explosion.
    expect(Math.abs(bX - aX)).toBeLessThan(0.2 + SEPARATION_STRENGTH * 3);
  });

  it("R-8.3: a frozen enemy does not move, and moves again once the Freeze is gone", () => {
    const sim = createSim(deps());
    const counter = { thinks: 0 };
    const handle = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    placeAt(sim, handle, 0, 0);
    attachEnemy(sim.world, handle, 0, 0, 3, countingBehaviour(counter), spawnCtxFor(sim));
    const transform = (sim.world.stores as { byName: Map<string, unknown> }).byName.get(
      "Transform",
    ) as { get(i: number): Record<string, number> | undefined };
    const x = (): number => transform.get(idx(handle))!["x"]!;

    const run = (from: number, ticks: number): void => {
      for (let t = from; t < from + ticks; t += 1) {
        sim.world.tick = t;
        EnemyAISystem.run(sim, sim.world.input);
      }
    };
    run(0, AI_THINK_INTERVAL_TICKS * 2);
    const walked = x();
    expect(walked).toBeGreaterThan(0);

    const applied = applyStatusToEntity(
      sim,
      handle,
      "Freeze",
      { sourceHandle: null, sourceDamage: 0, nowTick: sim.world.tick, element: "Water" },
      { alive: true, invulnerable: false, cappedToZero: false },
    );
    expect(applied?.kind).toBe("Freeze");
    run(AI_THINK_INTERVAL_TICKS * 2, 30);
    expect(x()).toBe(walked);

    // Past the 1.5 s of R-8.3: the status system expires it.
    const later = AI_THINK_INTERVAL_TICKS * 2 + 200;
    for (let t = AI_THINK_INTERVAL_TICKS * 2; t < later; t += 1) {
      sim.world.tick = t;
      StatusEffectSystem.run(sim, sim.world.input);
    }
    run(later, 30);
    expect(x()).toBeGreaterThan(walked);
  });

  it("06.3.1: detaching an enemy clears its AI record so a recycled slot is clean", () => {
    const sim = createSim(deps());
    const counter = { thinks: 0 };
    const handle = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    placeAt(sim, handle, 0, 0);
    attachEnemy(sim.world, handle, 0, 0, 3, countingBehaviour(counter), spawnCtxFor(sim));
    expect(aiRecordFor(sim.world, handle)).toBeDefined();

    detachEnemy(sim.world, handle, "despawn");
    expect(aiRecordFor(sim.world, handle)).toBeUndefined();
  });

  it("R-11.11: a committed enemy is not moved by the system (06 §5.1 step 2)", () => {
    const sim = createSim(deps());
    const counter = { thinks: 0 };
    const handle = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    placeAt(sim, handle, 0, 0);
    const record = attachEnemy(
      sim.world,
      handle,
      0,
      0,
      3,
      countingBehaviour(counter),
      spawnCtxFor(sim),
    );
    // Put the enemy into a wind-up, which commits it.
    record.aggro = "ATTACK";
    record.windupTicksLeft = 5;
    expect(isCommitted(record)).toBe(true);

    const transform = (sim.world.stores as { byName: Map<string, unknown> }).byName.get(
      "Transform",
    ) as { get(i: number): Record<string, number> | undefined };

    // Drive a tick on which it would think; the intent is non-zero but the
    // commitment zeroes it, so the position must not move.
    sim.world.tick = idx(handle) % AI_THINK_INTERVAL_TICKS;
    EnemyAISystem.run(sim, sim.world.input);
    const row = transform.get(idx(handle))!;
    expect(row["x"]).toBe(0);
    expect(row["z"]).toBe(0);
  });

  it("06.3.1: the module is never handed a writable transform — intent is the only channel", () => {
    // A module receives `BehaviourInput` (read-only values) and returns
    // `BehaviourIntent`. This asserts the *shape* of that boundary: the input's
    // position is a value, not a live store row, so mutating it cannot move the
    // entity.
    const sim = createSim(deps());
    let sawInput: BehaviourInput | undefined;
    const spy: BehaviourFactory = () => ({
      kind: "pursue_melee",
      init(): void {},
      think(_e: EntityHandle, input: BehaviourInput): BehaviourIntent {
        sawInput = input;
        return {
          desiredVelocity: { x: 0, y: 0, z: 0 },
          facing: { x: 1, y: 0, z: 0 },
          attack: null,
        };
      },
      exit(): void {},
    });

    const handle = sim.world.handles.alloc();
    healthStoreFor(sim.world).recordFor(handle).health = 20;
    placeAt(sim, handle, 7, 3);
    attachEnemy(sim.world, handle, 7, 3, 3, spy, spawnCtxFor(sim));
    sim.world.tick = idx(handle) % AI_THINK_INTERVAL_TICKS;
    EnemyAISystem.run(sim, sim.world.input);

    expect(sawInput).toBeDefined();
    // The module saw the entity's real position...
    expect(sawInput!.selfPos.x).toBe(7);
    // ...as a plain value object. Writing through it must not reach the store.
    vi.spyOn(console, "warn").mockImplementation(() => {});
    sawInput!.selfPos.x = 999;
    const transform = (sim.world.stores as { byName: Map<string, unknown> }).byName.get(
      "Transform",
    ) as { get(i: number): Record<string, number> | undefined };
    // The store row is unaffected by the module's write to its own copy.
    expect(transform.get(idx(handle))!["x"]).not.toBe(999);
  });
});
