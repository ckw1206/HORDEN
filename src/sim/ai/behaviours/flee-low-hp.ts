/**
 * `flee_low_hp` — retreat from the player while health is at or below a fraction
 * (`06` §3.3, R-19.7, R-19.13).
 *
 * Used by `treasure_imp` (`06` §2.3), whose `fleeHpFrac` is the maximum, so it flees
 * at all times. While fleeing the module returns the inverse-seek velocity at the
 * record's move speed and requests no attack; above the fraction it holds still. A
 * flee, once begun, lasts at least `fleeHysteresisS` so a health value crossing the
 * threshold does not flicker the direction.
 *
 * Returns intent only (`06` §3.1, binding 06.3.1).
 */

import type { Vec3 } from "@/core/math";
import { secondsToTicks } from "@/core/time";
import type {
  BehaviourFactory,
  BehaviourInput,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "./behaviour";
import { directionXZInto, scaleInto, zeroInto } from "./xz-math";

/** The module's authored parameters (`06` §3.3). */
interface FleeLowHpParams {
  /** Flee while `health / maxHealth` is at or below this fraction. */
  readonly fleeHpFrac: number;
  /** Minimum ticks a flee lasts once begun. */
  readonly hysteresisTicks: number;
}

/** Read the authored parameters at spawn (`06` §3.1), never per tick. */
function readParams(ctx: BehaviourSpawnCtx): FleeLowHpParams {
  const frac = ctx.params["fleeHpFrac"];
  const hysteresis = ctx.params["fleeHysteresisS"];
  return {
    fleeHpFrac: typeof frac === "number" ? frac : 0.25,
    hysteresisTicks: secondsToTicks(typeof hysteresis === "number" ? hysteresis : 1.0),
  };
}

/** The factory (`06` §3.1). Registered under `"flee_low_hp"`. */
export const makeFleeLowHp: BehaviourFactory = (ctx) => {
  const params = readParams(ctx);
  const speed = ctx.def.stats.moveSpeed;

  // Caller-owned scratch, allocated once at spawn (`AGENTS.md` §4).
  const towardPlayer: Vec3 = { x: 0, y: 0, z: 0 };
  const desiredVelocity: Vec3 = { x: 0, y: 0, z: 0 };
  let fleeUntilTick = -1;

  return {
    kind: "flee_low_hp",

    init(): void {
      fleeUntilTick = -1;
    },

    think(_e: number, input: BehaviourInput): BehaviourIntent {
      directionXZInto(input.selfPos, input.playerPos, towardPlayer);

      const fraction = input.selfHealthFraction ?? 1;
      if (fraction <= params.fleeHpFrac) fleeUntilTick = input.tick + params.hysteresisTicks;

      if (input.tick < fleeUntilTick) {
        scaleInto(towardPlayer, -speed, desiredVelocity);
      } else {
        zeroInto(desiredVelocity);
      }

      return {
        desiredVelocity,
        facing: towardPlayer,
        attack: null,
        stateChange: "CHASE",
      };
    },

    exit(): void {
      // Nothing pooled and nothing retained.
    },
  };
};
