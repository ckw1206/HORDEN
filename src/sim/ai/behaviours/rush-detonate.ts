/**
 * `rush_detonate` — close on the player, fuse, detonate, die (`06` §3.3,
 * `R-11.10`, L2).
 *
 * Used by `explosive_bloom` (`06` §2.3). The module seeks the player; once inside
 * the detonation radius it reports the special-ability hook that the attack
 * executor turns into the `R-11.10` fuse-then-detonate resolution. The enemy then
 * self-kills, which `R-11.10` counts as a normal death for reward purposes.
 *
 * The fuse itself is **not** run here: `06` §3.4 (binding 06.3.1) puts the wind-up
 * and the damage in `EnemyAttackExecutor`/the movement system, and a module only
 * returns intent. This module decides *when to ask*; the executor owns the
 * committed wind-up window during which movement intent is zeroed.
 *
 * Returns intent only.
 */

import type {
  BehaviourFactory,
  BehaviourInput,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "./behaviour";
import { directionXZInto, scaleInto, zeroInto } from "./xz-math";

/**
 * The module's parameters (`06` §3.3). `detonationRadiusM` is authored from the
 * archetype's `R-11.2` attack-range column (`R-11.10` fixes the value's meaning,
 * `R-11.2` carries it per archetype).
 */
interface RushDetonateParams {
  /** The distance at which the detonation sequence begins, in metres (R-11.10). */
  readonly detonationRadiusM: number;
}

/** Read the authored parameters at spawn (`06` §3.1), never per tick. */
function readParams(ctx: BehaviourSpawnCtx): RushDetonateParams {
  const authored = ctx.params["detonationRadiusM"];
  return { detonationRadiusM: typeof authored === "number" ? authored : 2.0 };
}

/**
 * The memory value meaning "committed to detonation" (`BehaviourInput.memory`).
 * `R-11.10` makes the wind-up committed, so a rush that has entered the fuse must
 * not re-decide when the player steps back out of radius. `0` at spawn means not
 * committed. The latch is per enemy and decides later thinks, so it lives on the
 * hashed AI record rather than in this instance (`R-16.5`).
 */
const COMMITTED = 1;

/** The factory (`06` §3.1). Registered under `"rush_detonate"`. */
export const makeRushDetonate: BehaviourFactory = (ctx) => {
  const params = readParams(ctx);
  const speed = ctx.def.stats.moveSpeed;
  // Caller-owned scratch, allocated ONCE at spawn (`AGENTS.md` §4: no allocation
  // on the fixed-timestep path). `think` overwrites these in place, so a tick
  // allocates nothing but the returned intent object itself.
  const toPlayer = { x: 0, y: 0, z: 0 };
  const desiredVelocity = { x: 0, y: 0, z: 0 };

  return {
    kind: "rush_detonate",

    init(): void {
      // No per-entity state: the commit latch is the record's memory slot.
    },

    think(_e: number, input: BehaviourInput): BehaviourIntent {
      directionXZInto(input.selfPos, input.playerPos, toPlayer);
      const inRange = input.distanceToPlayer <= params.detonationRadiusM;

      if (inRange || input.memory === COMMITTED) {
        // R-11.10: committed. Movement intent is zeroed for the wind-up duration
        // and the telegraph must be visible for its whole length.
        zeroInto(desiredVelocity);
        return {
          desiredVelocity,
          facing: toPlayer,
          // The hook the executor resolves into the fuse-then-detonate sequence.
          attack: { aim: toPlayer },
          stateChange: "ATTACK",
          memory: COMMITTED,
        };
      }

      // Still closing: rush at the archetype's own move speed (R-11.8).
      scaleInto(toPlayer, speed, desiredVelocity);
      return {
        desiredVelocity,
        facing: toPlayer,
        attack: null,
        stateChange: "CHASE",
      };
    },

    exit(): void {
      // Nothing pooled and nothing retained.
    },
  };
};
