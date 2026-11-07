/**
 * `sim/boss/boss-scaling` — the boss's `R-12.11` scaling (`06` §9.1, `06` §8.2;
 * L2, `15` §5).
 *
 * **`R-12.11`, verbatim.** *"Boss `maxHealth` and `damage` are multiplied by the
 * appropriate scalar: in Classic, region scaling uses `R-11.6`'s `D` at encounter
 * start; in Survival, `D(t)` at spawn. `BOSS_HEALTH_SCALE_COEF = 0.5` applies to
 * `(D-1)` for boss health only (bosses scale more slowly than trash)."*
 *
 * **What that means arithmetically.** Trash scales linearly in `D`; a boss's
 * health scales in `D` only half as fast, so the multiplier is
 * `1 + BOSS_HEALTH_SCALE_COEF × (D - 1)`, and damage takes its own coefficient
 * (`BOSS_DAMAGE_SCALE_COEF`, `DECISIONS.md` D-93). `06` §8.2 restates the intent: *"bosses scale more slowly than trash"*.
 *
 * **`D` is not owned here.** `R-11.5` defines it and `sim/spawn/difficulty` owns
 * it (`06` §12's traceability row; `06` §13 is explicit that this document
 * consumes it). `R-13.3` forbids a third per-region multiplier, so this module
 * **takes `D` as an argument** and never computes a competing one — the caller
 * reads it from its owner. That is the whole reason this file is four functions
 * and not a fifth difficulty implementation.
 */

import { BOSS_DAMAGE_SCALE_COEF, BOSS_HEALTH_SCALE_COEF } from "@/content/bosses";

/**
 * `R-12.11` — the boss health multiplier for a difficulty scalar `D`.
 *
 * `1 + BOSS_HEALTH_SCALE_COEF × (D - 1)`. At `D = 1` (no scaling) this is exactly
 * `1`, which is the property that makes it safe to apply unconditionally: a boss
 * encountered at baseline difficulty is unscaled, not accidentally reduced.
 */
export function bossHealthMult(d: number): number {
  return 1 + BOSS_HEALTH_SCALE_COEF * (d - 1);
}

/**
 * `R-12.11` (amended, `DECISIONS.md` D-93) — the boss damage multiplier for a
 * difficulty scalar `D`: `1 + BOSS_DAMAGE_SCALE_COEF × (D - 1)`. At `D = 1` it is
 * exactly `1`; a coefficient of `1` would reproduce the earlier bare-`D` factor.
 */
export function bossDamageMult(d: number): number {
  return damageMultWith(d, BOSS_DAMAGE_SCALE_COEF);
}

/**
 * The damage multiplier for an explicit coefficient, `1 + coef × (D - 1)`. Exposed
 * so a test can show that a coefficient of `1` reproduces the bare-`D` factor the
 * amendment replaced.
 */
export function damageMultWith(d: number, coef: number): number {
  return 1 + coef * (d - 1);
}

/** A boss's scaled stats, as applied at spawn (`R-12.11`). */
export interface ScaledBossStats {
  /** Scaled max HP. */
  readonly maxHealth: number;
  /** Scaled damage. */
  readonly damage: number;
  /** The `D` the scaling was evaluated at, retained for diagnostics and tests. */
  readonly difficultyScalar: number;
}

/**
 * `R-12.11` — apply the two scalars to a boss's authored base stats. Pure: the
 * same `(base, D)` yields the same result, and nothing is cached between calls
 * (a cached scaled value would be per-encounter state that the `R-16.5` hash
 * would have to see, whereas recomputing is free).
 */
export function scaleBossStats(
  baseMaxHealth: number,
  baseDamage: number,
  d: number,
): ScaledBossStats {
  return {
    maxHealth: baseMaxHealth * bossHealthMult(d),
    damage: baseDamage * bossDamageMult(d),
    difficultyScalar: d,
  };
}
