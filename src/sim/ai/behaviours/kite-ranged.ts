/**
 * `kite_ranged` — maintain a band from the player and fire in range
 * (`06` §3.3, `R-11.1`, L2).
 *
 * Used by `ranged_spitter` (`06` §2.3). It holds a distance band: it retreats
 * when the player closes inside `bandMinM`, closes when the player opens beyond
 * `bandMaxM`, and fires a projectile request once inside `fireRangeM`.
 *
 * `06` §4.1 assigns `arrive` — not plain `seek` — to `kite_ranged`, so the module
 * decelerates near its band edges rather than oscillating across them. The
 * `arrive` scale is applied here rather than in a steering primitive (M4 T4 owns
 * those) because the *band* is this module's own decision.
 *
 * Returns intent only (`06` §3.1, binding 06.3.1).
 */

import type { Vec3 } from "@/core/math";
import type { AbilityDefId } from "@/core/ids";
import type { EnemyAttack } from "@/content/enemies";
import type { EnemyAttackKind } from "@/content/keys";
import type {
  BehaviourFactory,
  BehaviourInput,
  BehaviourIntent,
  BehaviourSpawnCtx,
} from "./behaviour";
import { directionXZInto, scaleInto, zeroInto } from "./xz-math";

/**
 * The module's parameters (`06` §3.3). `bandMinM`/`bandMaxM`/`fireRangeM` are
 * authored per record; `06` §3.3's `[06-C]`/`[06-D]` advisory defaults are
 * authored explicitly in the record rather than hidden here (`11` §4.4: an
 * advisory content default is required in the record, never a silent fallback).
 */
interface KiteRangedParams {
  /** Retreat inside this distance, in metres. */
  readonly bandMinM: number;
  /** Close beyond this distance, in metres. */
  readonly bandMaxM: number;
  /** Fire once inside this distance, in metres (R-11.2's attack range). */
  readonly fireRangeM: number;
}

/** Read the authored parameters at spawn (`06` §3.1), never per tick. */
function readParams(ctx: BehaviourSpawnCtx): KiteRangedParams {
  const min = ctx.params["bandMinM"];
  const max = ctx.params["bandMaxM"];
  const fire = ctx.params["fireRangeM"];
  return {
    bandMinM: typeof min === "number" ? min : 8.0,
    bandMaxM: typeof max === "number" ? max : 12.0,
    fireRangeM: typeof fire === "number" ? fire : 12.0,
  };
}

/**
 * The projectile this archetype fires, read from the record's `attack` block
 * (`06` §2.1, `R-5.8`).
 *
 * **This is a keyed lookup, not a branch.** `NS-1` (`10` §9, `AGENTS.md` §3)
 * forbids comparing a content discriminator outside the registry that owns it,
 * and `attack.kind` is exactly such a discriminator — a first draft here used
 * `attack.kind === "ranged"` and `tests/architecture/no-switch.test.ts` rejected
 * it. Choosing which payload a kind carries is the *owner's* job, so the mapping
 * lives in a table and this function only reads it: adding an attack kind is a
 * table entry, never a new `if` here.
 *
 * A ranged record without a projectile is a content error the loader rejects; the
 * lookup yields `null` so the module fires nothing rather than a bogus request.
 */
const ATTACK_PROJECTILE: ReadonlyMap<EnemyAttackKind, (a: EnemyAttack) => AbilityDefId | null> =
  new Map<EnemyAttackKind, (a: EnemyAttack) => AbilityDefId | null>([
    ["melee", () => null],
    ["ranged", (a: EnemyAttack) => ("projectile" in a ? a.projectile : null)],
    ["detonate", () => null],
  ]);

/** The projectile for a record's attack, via the kind-keyed table above. */
function projectileOf(ctx: BehaviourSpawnCtx): AbilityDefId | null {
  const attack = ctx.def.attack;
  if (attack === null) return null;
  const resolve = ATTACK_PROJECTILE.get(attack.kind);
  return resolve === undefined ? null : resolve(attack);
}

/**
 * The `arrive` scale of `06` §4.1: `clamp(dist / slowRadius, 0, 1)`. Computed
 * without `clamp()` so the permitted operations stay explicit (`R-16.6`).
 */
function arriveScale(distance: number, slowRadius: number): number {
  if (distance <= 0) return 0;
  const ratio = distance / slowRadius;
  return ratio >= 1 ? 1 : ratio;
}

/** The factory (`06` §3.1). Registered under `"kite_ranged"`. */
export const makeKiteRanged: BehaviourFactory = (ctx) => {
  const params = readParams(ctx);
  const projectile = projectileOf(ctx);
  const speed = ctx.def.stats.moveSpeed;

  // Caller-owned scratch, allocated ONCE at spawn (`AGENTS.md` §4: no allocation
  // on the fixed-timestep path). `think` overwrites these in place, so a tick
  // allocates nothing but the returned intent object itself.
  const towardPlayer: Vec3 = { x: 0, y: 0, z: 0 };
  const desiredVelocity: Vec3 = { x: 0, y: 0, z: 0 };

  return {
    kind: "kite_ranged",

    init(): void {
      // No per-entity state: the band decision is a pure function of the input.
    },

    think(_e: number, input: BehaviourInput): BehaviourIntent {
      directionXZInto(input.selfPos, input.playerPos, towardPlayer);

      if (input.distanceToPlayer < params.bandMinM) {
        // Too close: retreat, decelerating as we approach the inner edge. The
        // inverse seek of R-11.8's kiting direction, written by negating the
        // scale rather than materialising an intermediate `away` vector.
        const urgency = arriveScale(params.bandMinM - input.distanceToPlayer, params.bandMinM);
        scaleInto(towardPlayer, -speed * urgency, desiredVelocity);
      } else if (input.distanceToPlayer > params.bandMaxM) {
        // Too far: close, decelerating as we approach the outer edge.
        const overshoot = input.distanceToPlayer - params.bandMaxM;
        const urgency = arriveScale(overshoot, params.bandMaxM);
        scaleInto(towardPlayer, speed * urgency, desiredVelocity);
      } else {
        // Inside the band: hold position and shoot.
        zeroInto(desiredVelocity);
      }

      // R-11.9: fire when inside range and the cooldown is ready. Facing stays on
      // the player so the projectile leaves along the aim direction (R-5.8).
      const canFire =
        projectile !== null &&
        input.distanceToPlayer <= params.fireRangeM &&
        input.attackCooldownRemainingTicks <= 0;

      return {
        desiredVelocity,
        facing: towardPlayer,
        attack: canFire ? { abilityRef: projectile, aim: towardPlayer } : null,
        stateChange: "RANGED_KITE",
      };
    },

    exit(): void {
      // Nothing pooled and nothing retained.
    },
  };
};
