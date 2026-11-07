/**
 * `tests/unit/spawn/behaviour-modules.test.ts` — the per-module intent contract
 * (`14` §2 kind 1; `06` §3.1, §3.4, §3.5 step 5).
 *
 * **What is asserted.** Each module is a pure function from a fixed
 * `BehaviourInput` fixture to a `BehaviourIntent` (`06` §3.4, binding 06.3.1: a
 * module computes intent and never writes state). So each case fixes an input and
 * asserts the returned intent — the property that makes the director and the AI
 * step-testable with no render context (charter §2.6).
 *
 * Every test names the `R-*` it holds the module to. Each module is exercised in
 * **both** directions of its threshold (in range and out of range), because a
 * one-directional test cannot find a rule that rejects legal input
 * (`AGENTS.md` §6).
 */

import { describe, expect, it } from "vitest";
import {
  makeKiteRanged,
  makePursueMelee,
  makeRushDetonate,
  type BehaviourFactory,
  type BehaviourInput,
  type Neighbour,
} from "@/sim/ai/behaviours";
import type { EnemyDef } from "@/content/enemies";
import { enemyDefsById } from "@/content/enemies";
import type { EntityHandle } from "@/core/ids";

/**
 * A fixture entity handle. `EntityHandle` is branded (`core/ids`), so a raw
 * number is not assignable; the house pattern casts at the declaration site
 * (cf. `tests/unit/core/event-kind-collision.test.ts`).
 */
const HANDLE = 1 as EntityHandle;

/** The record a module is exercised against, looked up by id. */
function defOf(id: string): EnemyDef {
  const def = enemyDefsById().get(id);
  if (def === undefined) throw new Error(`test fixture: no enemy "${id}"`);
  return def;
}

/** Build an instance from a factory with the given authored params. */
function instanceOf(
  factory: BehaviourFactory,
  def: EnemyDef,
  params: Readonly<Record<string, number | string | boolean>>,
): ReturnType<BehaviourFactory> {
  return factory({
    def,
    params,
    world: { isAlive: () => true, positionOf: () => ({ x: 0, y: 0, z: 0 }), tick: 0 },
    rng: { nextFloat: () => 0.5 },
  });
}

/** A `BehaviourInput` with every field defaulted, overridden per case. */
function inputWith(over: Partial<BehaviourInput>): BehaviourInput {
  return {
    tick: 0,
    selfPos: { x: 0, y: 0, z: 0 },
    selfVel: { x: 0, y: 0, z: 0 },
    selfFacing: { x: 0, y: 0, z: 1 },
    playerPos: { x: 10, y: 0, z: 0 },
    playerAlive: true,
    distanceToPlayer: 10,
    hasLineOfSight: true,
    attackCooldownRemainingTicks: 0,
    aggroState: "CHASE",
    neighbours: [] as readonly Neighbour[],
    memory: 0,
    ...over,
  };
}

describe("pursue_melee (06 §3.3, R-11.8, R-11.9)", () => {
  const factory = makePursueMelee;
  const def = defOf("basic_crawler");

  it("seeks the player while out of range (R-11.8)", () => {
    const instance = instanceOf(factory, def, { stopRangeM: 1.4 });
    const intent = instance.think(HANDLE, inputWith({ distanceToPlayer: 10 }));

    // Seek is normalize(target - pos), scaled by the archetype's move speed.
    expect(intent.desiredVelocity.x).toBeCloseTo(def.stats.moveSpeed, 10);
    expect(intent.desiredVelocity.z).toBeCloseTo(0, 10);
    expect(intent.attack).toBeNull();
  });

  it("queues an attack in range with the cooldown ready (R-11.9)", () => {
    const instance = instanceOf(factory, def, { stopRangeM: 1.4 });
    const intent = instance.think(
      HANDLE,
      inputWith({ distanceToPlayer: 1.0, attackCooldownRemainingTicks: 0 }),
    );

    expect(intent.attack).not.toBeNull();
    expect(intent.stateChange).toBe("ATTACK");
    // Committed: no movement intent while attacking.
    expect(intent.desiredVelocity.x).toBe(0);
    expect(intent.desiredVelocity.z).toBe(0);
  });

  it("does not attack while the cooldown is running (R-11.9)", () => {
    // The other direction of the same rule: in range but on cooldown => no attack.
    const instance = instanceOf(factory, def, { stopRangeM: 1.4 });
    const intent = instance.think(
      HANDLE,
      inputWith({ distanceToPlayer: 1.0, attackCooldownRemainingTicks: 30 }),
    );

    expect(intent.attack).toBeNull();
  });

  it("does not attack while out of range even with a ready cooldown (R-11.9)", () => {
    const instance = instanceOf(factory, def, { stopRangeM: 1.4 });
    const intent = instance.think(
      HANDLE,
      inputWith({ distanceToPlayer: 5.0, attackCooldownRemainingTicks: 0 }),
    );

    expect(intent.attack).toBeNull();
    expect(intent.stateChange).toBe("CHASE");
  });

  it("yields a zero intent for coincident positions without NaN (R-18.18)", () => {
    // The degenerate direction: a zero-length seek must not divide by zero.
    const instance = instanceOf(factory, def, { stopRangeM: 1.4 });
    const intent = instance.think(
      HANDLE,
      inputWith({
        selfPos: { x: 3, y: 0, z: 3 },
        playerPos: { x: 3, y: 0, z: 3 },
        distanceToPlayer: 0,
      }),
    );

    expect(Number.isNaN(intent.desiredVelocity.x)).toBe(false);
    expect(Number.isNaN(intent.facing.x)).toBe(false);
    expect(intent.attack).not.toBeNull(); // distance 0 <= stopRange.
  });
});

describe("kite_ranged (06 §3.3, §4.1, R-11.9)", () => {
  const factory = makeKiteRanged;
  const def = defOf("ranged_spitter");
  // `fireRangeM` is the archetype's R-11.2 attack range, authored per record.
  const params = { bandMinM: 8.0, bandMaxM: 12.0, fireRangeM: 12.0 };

  it("retreats when the player closes inside bandMinM (06 §4.1)", () => {
    const instance = instanceOf(factory, def, params);
    const intent = instance.think(
      HANDLE,
      inputWith({
        selfPos: { x: 0, y: 0, z: 0 },
        playerPos: { x: 4, y: 0, z: 0 },
        distanceToPlayer: 4,
      }),
    );

    // Away from the player => negative X.
    expect(intent.desiredVelocity.x).toBeLessThan(0);
    // Facing still tracks the player so the shot leaves along the aim direction.
    expect(intent.facing.x).toBeCloseTo(1, 10);
  });

  it("closes when the player opens beyond bandMaxM (06 §4.1)", () => {
    const instance = instanceOf(factory, def, params);
    const intent = instance.think(
      HANDLE,
      inputWith({ playerPos: { x: 30, y: 0, z: 0 }, distanceToPlayer: 30 }),
    );

    expect(intent.desiredVelocity.x).toBeGreaterThan(0);
  });

  it("holds position inside the band (06 §4.1)", () => {
    const instance = instanceOf(factory, def, params);
    const intent = instance.think(
      HANDLE,
      inputWith({ playerPos: { x: 10, y: 0, z: 0 }, distanceToPlayer: 10 }),
    );

    expect(intent.desiredVelocity.x).toBe(0);
    expect(intent.desiredVelocity.z).toBe(0);
  });

  it("fires inside fireRangeM and stays silent beyond it (R-11.9)", () => {
    const instance = instanceOf(factory, def, params);

    const inRange = instance.think(
      HANDLE,
      inputWith({ playerPos: { x: 10, y: 0, z: 0 }, distanceToPlayer: 10 }),
    );
    expect(inRange.attack).not.toBeNull();
    expect(inRange.attack?.abilityRef).toBe("spitter_bolt");

    const outOfRange = instance.think(
      HANDLE,
      inputWith({ playerPos: { x: 20, y: 0, z: 0 }, distanceToPlayer: 20 }),
    );
    expect(outOfRange.attack).toBeNull();
  });

  it("does not fire while on cooldown (R-11.9)", () => {
    const instance = instanceOf(factory, def, params);
    const intent = instance.think(
      HANDLE,
      inputWith({
        playerPos: { x: 10, y: 0, z: 0 },
        distanceToPlayer: 10,
        attackCooldownRemainingTicks: 12,
      }),
    );

    expect(intent.attack).toBeNull();
  });

  it("reports the RANGED_KITE state (R-11.7)", () => {
    const instance = instanceOf(factory, def, params);
    const intent = instance.think(HANDLE, inputWith({ distanceToPlayer: 10 }));
    expect(intent.stateChange).toBe("RANGED_KITE");
  });
});

describe("rush_detonate (06 §3.3, R-11.10)", () => {
  const factory = makeRushDetonate;
  const def = defOf("explosive_bloom");
  const params = { detonationRadiusM: 2.0 };

  it("rushes at the player while outside the detonation radius (R-11.8)", () => {
    const instance = instanceOf(factory, def, params);
    const intent = instance.think(HANDLE, inputWith({ distanceToPlayer: 8 }));

    expect(intent.desiredVelocity.x).toBeCloseTo(def.stats.moveSpeed, 10);
    expect(intent.attack).toBeNull();
    expect(intent.stateChange).toBe("CHASE");
  });

  it("requests the detonation hook on entering the radius (R-11.10)", () => {
    const instance = instanceOf(factory, def, params);
    const intent = instance.think(HANDLE, inputWith({ distanceToPlayer: 1.5 }));

    expect(intent.attack).not.toBeNull();
    expect(intent.stateChange).toBe("ATTACK");
    // Committed: zero movement intent during the fuse.
    expect(intent.desiredVelocity.x).toBe(0);
    expect(intent.desiredVelocity.z).toBe(0);
  });

  it("stays committed once the fuse has started, even if the player retreats (R-11.10)", () => {
    // R-11.10 makes the wind-up committed; a rush that re-decided when the player
    // stepped back would not be committed. This is the direction a naive
    // "in range?" check gets wrong. The latch is the memory the intent returns,
    // threaded into the next think the way the movement system threads it.
    const instance = instanceOf(factory, def, params);
    const entered = instance.think(HANDLE, inputWith({ distanceToPlayer: 1.5 }));
    expect(entered.memory, "entering the radius latches the commit").toBeDefined();

    const afterRetreat = instance.think(
      HANDLE,
      inputWith({ distanceToPlayer: 9, memory: entered.memory! }),
    );
    expect(afterRetreat.attack).not.toBeNull();
    expect(afterRetreat.stateChange).toBe("ATTACK");
    expect(afterRetreat.desiredVelocity.x).toBe(0);
  });

  it("R-16.5: keeps the commit latch in the hashed memory slot, not in the instance", () => {
    // The commit decides later thinks, so it must live on the AI record the hash
    // folds. An instance that latched it privately would stay committed here even
    // though the memory it is handed says it is not.
    const instance = instanceOf(factory, def, params);
    instance.think(HANDLE, inputWith({ distanceToPlayer: 1.5 }));

    const fresh = instance.think(HANDLE, inputWith({ distanceToPlayer: 9, memory: 0 }));
    expect(fresh.attack).toBeNull();
    expect(fresh.stateChange).toBe("CHASE");

    // And a different instance handed the latched memory is committed: the state
    // travels with the enemy's record, not with the module object.
    const other = instanceOf(factory, def, params);
    const committed = instance.think(HANDLE, inputWith({ distanceToPlayer: 1.5 })).memory!;
    const resumed = other.think(HANDLE, inputWith({ distanceToPlayer: 9, memory: committed }));
    expect(resumed.attack).not.toBeNull();
  });
});

describe("the hot path allocates no vectors per think (AGENTS.md §4)", () => {
  /**
   * `AGENTS.md` §4: "a hot path is any code reached from the fixed-timestep
   * update… no allocation there". A behaviour's `think` is on that path.
   *
   * The measured property is **scratch reuse**: the vectors a `think` returns
   * must be the *same objects* on every call, because they are caller-owned
   * scratch allocated once at factory time. A module that returned fresh `Vec3`s
   * (the original allocating shape: `zero()`, `scale()`, `directionXZ()` each building a new
   * object) produces a different identity per call and fails here — which is
   * exactly the regression this pins.
   *
   * Identity, not a heap counter: `expect(a).toBe(b)` is a direct observation of
   * "no new object was handed out", and it cannot be satisfied by a module that
   * merely happens to allocate somewhere invisible.
   */
  const cases: readonly (readonly [string, BehaviourFactory, EnemyDef, Record<string, number>])[] =
    [
      ["pursue_melee", makePursueMelee, defOf("basic_crawler"), {}],
      ["kite_ranged", makeKiteRanged, defOf("ranged_spitter"), {}],
      ["rush_detonate", makeRushDetonate, defOf("explosive_bloom"), {}],
    ];

  for (const [name, factory, def, params] of cases) {
    it(`${name}: think reuses one scratch vector per field across calls`, () => {
      const instance = instanceOf(factory, def, params);

      // Two calls in the SAME state, then two in a DIFFERENT state, so a module
      // that reuses scratch only on one branch is still caught.
      const near = instance.think(HANDLE, inputWith({ distanceToPlayer: 0.5 }));
      const nearAgain = instance.think(HANDLE, inputWith({ distanceToPlayer: 0.5 }));
      const far = instance.think(HANDLE, inputWith({ distanceToPlayer: 40 }));

      expect(nearAgain.desiredVelocity, `${name}.desiredVelocity`).toBe(near.desiredVelocity);
      expect(nearAgain.facing, `${name}.facing`).toBe(near.facing);
      expect(far.desiredVelocity, `${name}.desiredVelocity across states`).toBe(
        near.desiredVelocity,
      );
      expect(far.facing, `${name}.facing across states`).toBe(near.facing);

      // And the scratch must not be the caller's input either — reusing an input
      // vector as scratch would corrupt the caller's world state.
      const input = inputWith({ distanceToPlayer: 0.5 });
      const intent = instance.think(HANDLE, input);
      expect(intent.desiredVelocity, `${name} writes into the caller's input`).not.toBe(
        input.selfPos,
      );
      expect(intent.facing, `${name} writes into the caller's input`).not.toBe(input.selfPos);
    });
  }
});
