/**
 * `pursue_melee` — seek the player and queue a melee attack in range
 * (`06` §3.3, `R-11.1`, L2).
 *
 * Used by `basic_crawler`, `fast_skitter` and `tank_bulwark` (`06` §2.3). Per
 * `06` §4.1 it uses plain `seek` rather than `arrive`, because melee wants to
 * close hard — `R-11.8`'s default desired direction is
 * `normalize(targetPos - pos)`.
 *
 * `stopRangeM` is authored per record from that archetype's `R-11.2` attack-range
 * column, so the module carries no archetype-specific number of its own.
 *
 * Returns intent only (`06` §3.1, binding 06.3.1): the movement system integrates
 * `desiredVelocity` and the attack executor resolves `attack`.
 */

import type { Vec3 } from "@/core/math";
import type {
  BehaviourFactory,
  BehaviourInput,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "./behaviour";
import { directionXZInto, scaleInto, zeroInto } from "./xz-math";

/**
 * The module's parameters, read from the record's `behaviours[].params` at
 * factory time (`06` §3.3). `stopRangeM` defaults to the record's own attack
 * range when absent, so a record may omit it and still behave correctly.
 */
interface PursueMeleeParams {
  /** Distance at which to stop closing, in metres (R-11.2's attack range). */
  readonly stopRangeM: number;
}

/** Read and validate the authored parameters at spawn, never per tick. */
function readParams(ctx: BehaviourSpawnCtx): PursueMeleeParams {
  const authored = ctx.params["stopRangeM"];
  return {
    stopRangeM: typeof authored === "number" ? authored : 1.4,
  };
}

/**
 * The factory (`06` §3.1). Registered in `BEHAVIOURS` under `"pursue_melee"`.
 */
export const makePursueMelee: BehaviourFactory = (ctx) => {
  const params = readParams(ctx);

  // Caller-owned scratch, allocated ONCE at spawn (`AGENTS.md` §4: no allocation
  // on the fixed-timestep path). `think` overwrites these in place, so a tick
  // allocates nothing but the returned intent object itself.
  const toPlayer: Vec3 = { x: 0, y: 0, z: 0 };
  const desiredVelocity: Vec3 = { x: 0, y: 0, z: 0 };

  return {
    kind: "pursue_melee",

    init(): void {
      // No per-entity state to seed: the intent is a pure function of the input.
    },

    think(_e: number, input: BehaviourInput): BehaviourIntent {
      directionXZInto(input.selfPos, input.playerPos, toPlayer);

      // R-11.8: seek, scaled to the archetype's own move speed. When in range the
      // enemy holds position so it does not shove through the player (06 §4.4:
      // enemies overlap the player rather than being blocked, so closing further
      // buys nothing).
      const moving = input.distanceToPlayer > params.stopRangeM;
      if (moving) {
        scaleInto(toPlayer, ctx.def.stats.moveSpeed, desiredVelocity);
      } else {
        zeroInto(desiredVelocity);
      }

      const attack =
        input.distanceToPlayer <= params.stopRangeM && input.attackCooldownRemainingTicks <= 0
          ? { aim: toPlayer }
          : null;

      return {
        desiredVelocity,
        facing: toPlayer,
        attack,
        stateChange: attack !== null ? "ATTACK" : "CHASE",
      };
    },

    exit(): void {
      // Nothing pooled and nothing retained.
    },
  };
};
