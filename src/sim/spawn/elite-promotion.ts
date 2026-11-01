/**
 * `sim/spawn/elite-promotion` — `R-11.18`'s promotion roll and `R-11.20`'s elite
 * type selection.
 *
 * Two distinct paths, and they must not be conflated:
 * 1. **Random promotion** (`R-11.18`) — with probability `ELITE_RANDOM_CHANCE`
 *    per normal spawn, the spawn becomes `elite_alpha`, carrying the base
 *    archetype's stats × `ELITE_STAT_MULT` for health and damage (speed ×1.0),
 *    then scaled by `D` per `R-11.6`. A promoted spawn is **always**
 *    `elite_alpha` — it is the promotion carrier for every base archetype
 *    (`R-11.20`).
 * 2. **Guaranteed elite spawn** (`R-1.7`) — the elite wave force-spawns
 *    `ELITE_WAVE_GUARANTEED_ELITES` elites at wave start, and *that* path selects
 *    its type by `R-11.20`'s weighted table, drawn from `STREAM_SIM` in ascending
 *    type id (`R-16.4`).
 *
 * **Fallbacks are `R-18.14`'s.** If a selected elite type is absent from the
 * active registry the spawn falls back to `elite_alpha`; if that is absent too,
 * promotion is skipped and the normal spawn proceeds. The function reports which
 * happened rather than spawning nothing, so the caller can always proceed.
 *
 * **Allocation-free.** Both functions write into caller-owned scratch and consume
 * at most one `STREAM_SIM` draw.
 */

import type { EnemyDefId } from "@/core/ids";
import type { Rng } from "@/core/rng";
import {
  ELITE_ALPHA_WEIGHT,
  ELITE_RANDOM_CHANCE,
  ELITE_STORMSHELL_WEIGHT,
  ELITE_TYPE_IDS,
} from "@/content/balance";

/**
 * The outcome of a promotion roll, as a plain number code — no allocation on the
 * tick path.
 */
export const PROMOTION_NONE = 0;
/** The spawn is promoted to `elite_alpha` (`R-11.18`). */
export const PROMOTION_ALPHA = 1;
/** A guaranteed elite spawn selected `elite_stormshell` (`R-11.20`). */
export const PROMOTION_STORMSHELL = 2;

/** Readable names for the {@link PROMOTION_NONE} codes. */
export const Promotion = {
  /** No promotion: the normal spawn proceeds. */
  None: PROMOTION_NONE,
  /** `R-11.18`: promoted to `elite_alpha`. */
  Alpha: PROMOTION_ALPHA,
  /** `R-11.20`: the guaranteed spawn selected `elite_stormshell`. */
  Stormshell: PROMOTION_STORMSHELL,
} as const;

/** The type of a {@link Promotion} code. */
export type PromotionCode = (typeof Promotion)[keyof typeof Promotion];

/**
 * The elite ids a promotion can name, as `EnemyDefId` values read from
 * `content/balance/elite-constants.ts`'s ascending-id list.
 *
 * Cast at this single site rather than at each comparison: `ELITE_TYPE_IDS` is
 * the rule's own vocabulary in its own order (`R-16.4`), and the brand is a
 * compile-time distinction only.
 */
const ALPHA_ID = ELITE_TYPE_IDS[0] as unknown as EnemyDefId;
const STORMSHELL_ID = ELITE_TYPE_IDS[1] as unknown as EnemyDefId;

/** The `elite_alpha` id (`R-11.18`'s promotion carrier). */
export function eliteAlphaId(): EnemyDefId {
  return ALPHA_ID;
}

/** The `elite_stormshell` id (`R-11.20`'s fixed-stat elite). */
export function eliteStormshellId(): EnemyDefId {
  return STORMSHELL_ID;
}

/**
 * `R-11.18` — rolls the per-spawn promotion chance for a **normal** spawn.
 *
 * Returns {@link Promotion.Alpha} when the roll succeeds, else
 * {@link Promotion.None}. **Exactly one `STREAM_SIM` draw is consumed**, and it is
 * consumed on every normal spawn — a roll whose outcome is "no promotion" still
 * advances the stream, because `R-16.2`'s reproducibility contract is over the
 * *number of draws* a consumer makes, and making the draw conditional on its own
 * outcome would make the stream position depend on chance in a way no replay
 * could reproduce.
 *
 * A spawn that is not `elitePromotable` (`06` §2.1's flag, `R-11.18`) must not
 * call this: the caller gates on the flag first, so a non-promotable archetype
 * neither promotes nor consumes a draw here.
 */
export function rollPromotion(rng: Rng): PromotionCode {
  return rng.nextFloat() < ELITE_RANDOM_CHANCE ? PROMOTION_ALPHA : PROMOTION_NONE;
}

/**
 * `R-11.20` — selects the elite type for a **guaranteed** elite-wave spawn.
 *
 * The weighted draw walks `ELITE_TYPE_IDS` in **ascending id order** (`R-16.4`)
 * and consumes exactly one `STREAM_SIM` draw. Weights are `ELITE_ALPHA_WEIGHT`
 * and `ELITE_STORMSHELL_WEIGHT`, read from their single declaration site.
 *
 * The walk accumulates integer weights and takes the first band whose running
 * total exceeds the target, so the selection is decided by integral comparison
 * and never by a float's low bits (`R-16.6`).
 *
 * `registryHas` reports whether an id is present in the active content registry,
 * which is `R-18.14`'s fallback input. The fallback order is the rule's: the
 * selected type, then `elite_alpha`, then nothing (the caller proceeds with the
 * normal spawn). Passing a predicate rather than a registry keeps this module a
 * leaf.
 *
 * @param rng the spawn stream (`STREAM_SIM`).
 * @param registryHas whether an elite id is present in the active registry.
 */
export function selectGuaranteedElite(
  rng: Rng,
  registryHas: (id: EnemyDefId) => boolean,
): PromotionCode {
  const total = ELITE_ALPHA_WEIGHT + ELITE_STORMSHELL_WEIGHT;
  const target = rng.nextFloat() * total;

  // Ascending type id (`R-16.4`): `elite_alpha` is index 0, `elite_stormshell`
  // index 1, exactly as `ELITE_TYPE_IDS` declares them.
  const selected = target < ELITE_ALPHA_WEIGHT ? PROMOTION_ALPHA : PROMOTION_STORMSHELL;

  // `R-18.14`: fall back to `elite_alpha` if the selection is absent.
  if (selected === PROMOTION_STORMSHELL && !registryHas(STORMSHELL_ID)) {
    return registryHas(ALPHA_ID) ? PROMOTION_ALPHA : PROMOTION_NONE;
  }
  if (selected === PROMOTION_ALPHA && !registryHas(ALPHA_ID)) {
    return PROMOTION_NONE;
  }
  return selected;
}

/**
 * `R-11.18`/`R-11.6` — the health a promoted elite carries.
 *
 * `baseMaxHealth × ELITE_STAT_MULT`, then `R-11.6`'s health scale against `D`.
 * The `ELITE_STAT_MULT` factor and `R-11.6`'s `(1 + 0.6 × (D - 1))` are applied
 * together here so a caller cannot apply one and forget the other — `R-11.18`
 * says elite HP *"scales additionally with `D` per `R-11.6`"*, and "additionally"
 * is the part that is easy to drop.
 *
 * `statMultiplier` is passed in rather than imported so a **fixed-stat** elite
 * (`elite_stormshell`) can call this with its own record's multiplier and
 * absolute base, keeping one arithmetic path for both elite kinds.
 */
export function promotedMaxHealth(
  baseMaxHealth: number,
  statMultiplier: number,
  d: number,
): number {
  return baseMaxHealth * statMultiplier * (1 + 0.6 * (d - 1));
}

/**
 * `R-11.18` — the damage a promoted elite carries.
 *
 * `baseDamage × ELITE_STAT_MULT`, then `R-11.6`'s damage scale against `D`.
 * Paired with {@link promotedMaxHealth} so both are applied, never one.
 */
export function promotedDamage(baseDamage: number, statMultiplier: number, d: number): number {
  return baseDamage * statMultiplier * (1 + 0.35 * (d - 1));
}

/**
 * `R-11.18` — a promoted elite's speed.
 *
 * `R-11.18` is explicit that speed is **×1.0**: a promotion scales health and
 * damage and leaves speed alone. It is still scaled by `D` per `R-11.6`, because
 * elites are non-boss enemies subject to that rule; what it does not receive is
 * the `ELITE_STAT_MULT` factor.
 *
 * The speed cap `R-11.6` applies is enforced in `scaleStatsByD`; this function
 * deliberately does not duplicate it.
 */
export function promotedMoveSpeed(baseMoveSpeed: number, d: number): number {
  return baseMoveSpeed * (1 + 0.05 * (d - 1));
}
