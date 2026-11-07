/**
 * `flee_low_hp` (`06` §3.3, R-19.7, R-19.13) and the Gilded Imp's path through the
 * real spawn drain: registered by key, appended last to `ENEMY_DEFS`, spawned by the
 * event, fleeing the player, and paying Essence when killed.
 */

import { describe, expect, it } from "vitest";
import { ENEMY_DEFS, treasureImp as impDef } from "@/content/enemies";
import { treasureImp as impEvent } from "@/content/events";
import { ENEMY_BEHAVIOUR_IDS } from "@/content/keys";
import type { EntityHandle } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import { idx } from "@/core/ecs";
import { enterDying } from "@/sim/combat";
import type { HealthStore } from "@/sim/combat";
import { BEHAVIOURS, makeFleeLowHp } from "@/sim/ai/behaviours";
import type { BehaviourInput } from "@/sim/ai/behaviours";
import { ROUND_EVENT_EFFECTS, createRoundScratch } from "@/sim/round";
import { enemyDefForArchetypeCode } from "@/sim/spawn";
import { ofKind, roundRun } from "../round/round-harness";

const HANDLE = 1 as unknown as EntityHandle;

function input(over: Partial<BehaviourInput>): BehaviourInput {
  return {
    tick: 0,
    selfPos: { x: 10, y: 0, z: 0 },
    selfVel: { x: 0, y: 0, z: 0 },
    selfFacing: { x: 1, y: 0, z: 0 },
    playerPos: { x: 0, y: 0, z: 0 },
    playerAlive: true,
    distanceToPlayer: 10,
    hasLineOfSight: true,
    attackCooldownRemainingTicks: 0,
    aggroState: "CHASE",
    neighbours: [],
    memory: 0,
    ...over,
  };
}

function fleeInstance(params: Record<string, number>) {
  return makeFleeLowHp({
    def: impDef,
    params,
    world: { isAlive: () => true, positionOf: () => ({ x: 0, y: 0, z: 0 }), tick: 0 },
    rng: { nextFloat: () => 0.5 },
  });
}

describe("flee_low_hp behaviour module (06 §3.3, R-19.7)", () => {
  it("R-19.7: is declared in the vocabulary and registered, with no cast on the record", () => {
    expect(ENEMY_BEHAVIOUR_IDS).toContain("flee_low_hp");
    expect(BEHAVIOURS.has("flee_low_hp")).toBe(true);
    expect(impDef.behaviours[0]!.key).toBe("flee_low_hp");
  });

  it("R-19.7: at the maximum threshold it runs directly away from the player at its move speed and never attacks", () => {
    const instance = fleeInstance({ fleeHpFrac: 1 });
    const intent = instance.think(HANDLE, input({ selfHealthFraction: 1 }));
    expect(intent.attack).toBeNull();
    expect(intent.desiredVelocity.x).toBeCloseTo(impDef.stats.moveSpeed, 6);
    expect(intent.desiredVelocity.z).toBeCloseTo(0, 6);
  });

  it("06 §3.3: above the threshold it holds still; at or below it flees, and the flee outlasts a recovery by the hysteresis", () => {
    const instance = fleeInstance({ fleeHpFrac: 0.25, fleeHysteresisS: 1.0 });
    expect(
      instance.think(HANDLE, input({ tick: 0, selfHealthFraction: 0.9 })).desiredVelocity.x,
    ).toBe(0);
    const fleeing = instance.think(HANDLE, input({ tick: 10, selfHealthFraction: 0.2 }));
    expect(fleeing.desiredVelocity.x).toBeGreaterThan(0);
    // The movement system threads the returned memory into the next think.
    const deadline = fleeing.memory!;
    const hysteresis = secondsToTicks(1.0);
    const held = instance.think(
      HANDLE,
      input({ tick: 10 + hysteresis - 1, selfHealthFraction: 0.9, memory: deadline }),
    );
    expect(held.desiredVelocity.x).toBeGreaterThan(0);
    const released = instance.think(
      HANDLE,
      input({ tick: 10 + hysteresis, selfHealthFraction: 0.9, memory: held.memory! }),
    );
    expect(released.desiredVelocity.x).toBe(0);
  });

  it("R-16.5: the flee deadline lives in the hashed memory slot, not in the instance", () => {
    // The deadline decides later thinks, so it must be on the AI record the hash
    // folds. An instance that kept it privately would still flee here although the
    // memory it is handed says no flee is running.
    const instance = fleeInstance({ fleeHpFrac: 0.25, fleeHysteresisS: 1.0 });
    const fleeing = instance.think(HANDLE, input({ tick: 10, selfHealthFraction: 0.2 }));
    expect(fleeing.memory).toBe(10 + secondsToTicks(1.0));

    const forgotten = instance.think(
      HANDLE,
      input({ tick: 11, selfHealthFraction: 0.9, memory: 0 }),
    );
    expect(forgotten.desiredVelocity.x).toBe(0);

    // A different instance handed the deadline keeps fleeing: the state travels
    // with the enemy's record.
    const other = fleeInstance({ fleeHpFrac: 0.25, fleeHysteresisS: 1.0 });
    const resumed = other.think(
      HANDLE,
      input({ tick: 11, selfHealthFraction: 0.9, memory: fleeing.memory! }),
    );
    expect(resumed.desiredVelocity.x).toBeGreaterThan(0);
  });
});

describe("Gilded Imp catalogue position (R-19.7, 06 §2.3)", () => {
  it("appends treasure_imp after the five basic archetypes so existing archetype codes keep their values", () => {
    expect(ENEMY_DEFS.slice(0, 5).map((d) => d.id)).toEqual([
      "basic_crawler",
      "fast_skitter",
      "tank_bulwark",
      "ranged_spitter",
      "explosive_bloom",
    ]);
    expect(enemyDefForArchetypeCode(5)?.id).toBe("treasure_imp");
  });
});

describe("Gilded Imp through the real drain (R-19.7, R-19.13)", () => {
  /** A survival run with the imp event already started, as the round loop would start it. */
  function startedImpRun() {
    const run = roundRun("survival");
    const { world } = run.sim;
    world.round.roundIndex = 1;
    const scratch = createRoundScratch();
    scratch.context.sim = run.sim;
    scratch.context.def = impEvent;
    ROUND_EVENT_EFFECTS.spawn_fleeing_enemy.start(scratch.context);
    world.round.eventId = "treasure_imp";
    world.round.eventTicksRemaining = secondsToTicks(impEvent.durationS);
    return run;
  }

  function impPosition(run: ReturnType<typeof roundRun>): { x: number; z: number } {
    const { world } = run.sim;
    const handle = world.round.eventImpHandle!;
    const transform = world.stores.byName.get("Transform") as {
      positionOf(index: number): { x: number; z: number } | undefined;
    };
    return transform.positionOf(idx(handle))!;
  }

  it("R-19.7: the drain realises the imp, the loop finds it, and it flees the player", () => {
    const run = startedImpRun();
    const { world } = run.sim;
    run.step(1);
    expect(world.round.eventImpHandle, "the loop recorded the imp").not.toBeNull();
    const code = (
      world.stores.byName.get("Enemy") as { archetypeCodeAt(i: number): number | undefined }
    ).archetypeCodeAt(idx(world.round.eventImpHandle!));
    expect(enemyDefForArchetypeCode(code!)?.id).toBe("treasure_imp");

    const distance = (): number => {
      const at = impPosition(run);
      return Math.hypot(at.x - world.progression.playerX, at.z - world.progression.playerZ);
    };
    const start = distance();
    run.step(180);
    // The imp accelerates toward its speed through the carried `Velocity` store, so
    // the sign of the gain is the rule.
    expect(distance()).toBeGreaterThan(start + 0.5);
  });

  it("R-19.13: killing the fleeing imp banks 25 Essence once, reason roundEvent", () => {
    const run = startedImpRun();
    const { world } = run.sim;
    run.step(30);
    const imp = world.round.eventImpHandle!;
    expect(imp).not.toBeNull();
    run.drainEvents();
    const before = world.progression.essenceEarned;
    const record = (world.stores.byName.get("Health") as HealthStore).recordFor(imp);
    record.health = 0;
    enterDying(record, world.tick);
    run.step(2);
    const banked = ofKind(run.drainEvents(), "EssenceBanked").filter(
      (e) => e.reason === ("roundEvent" as typeof e.reason),
    );
    expect(banked).toHaveLength(1);
    expect(banked[0]!.amount).toBe(25);
    expect(world.progression.essenceEarned).toBeGreaterThanOrEqual(before + 25);
  });
});
