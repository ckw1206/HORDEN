/**
 * `sim/combat/elite-codes` — how an elite is carried in the `Enemy` store's
 * `archetypeId` column, and the stats an elite carries (`R-11.18`, `R-11.20`,
 * `06` §6).
 *
 * **Why an encoding in the existing column.** Elites are `EliteDef` records, not
 * `EnemyDef` records (`11` §5.7 forbids elite tiers on `EnemyDef`), so an elite has
 * no catalogue index of its own. The `Enemy` row is `02` §4.4's four hashed
 * columns; widening it would change a shared schema. The smallest reversible
 * choice is to keep one integer column and make it a mixed-radix pair:
 *
 *     code = baseCode                                  — a plain archetype
 *     code = baseCode + N × (eliteIndex + 1)           — an elite composed on it
 *     code = baseCode + N × (eliteIndex + 1 + (E + 1) × (modifierIndex + 1))
 *                                                      — an elite carrying its `R-11.3` modifier
 *
 * with `N = ENEMY_DEFS.length`, `E = ELITE_DEFS.length`, `eliteIndex` an index into
 * `ELITE_DEFS` and `modifierIndex` an index into `ELITE_MODIFIER_DEFS`. A plain
 * archetype's code is unchanged, so every consumer that reads a base code keeps
 * working; consumers that care about elites decode with this module. The value is
 * folded by `R-16.5` like any other `archetypeId`, so two runs agree on which
 * enemies are elites.
 *
 * The decoders return `NOT_ELITE` / `undefined` for a negative or non-integer code
 * (`NO_ARCHETYPE_CODE` on a materialised boss), never a plausible elite.
 *
 * **Elite stats (`R-11.18`, `06` §6.3).** A promotion carrier scales its base
 * archetype's health and damage by the record's `statMultiplier` and leaves speed
 * alone. A fixed elite reads absolute values from `baseStatOverride`. These are
 * the *unscaled* elite values; the spawn drain applies `R-11.6`'s `D` scale on top
 * and records the result on the enemy's AI record.
 *
 * **Determinism (`AGENTS.md` §4).** Pure integer and float arithmetic over frozen
 * content; linear indexed reads, no `Map`/`Set` iteration, no clock, no RNG.
 */

import { ENEMY_DEFS } from "@/content/enemies";
import {
  ELITE_DEFS,
  ELITE_MODIFIER_DEFS,
  type EliteDef,
  type EliteModifierDef,
} from "@/content/enemies/elites";

/** The `eliteIndex` a plain archetype code decodes to. */
export const NOT_ELITE = -1;

/** The radix of the encoding: the number of plain archetype codes. */
const BASE_CODE_COUNT = ENEMY_DEFS.length;

/** The radix of the elite digit: `0` is "no elite", `1..E` an elite. */
const ELITE_RADIX = ELITE_DEFS.length + 1;

/** The modifier index a code with no modifier decodes to. */
export const NO_MODIFIER = -1;

/** Whether `code` is a non-negative integer, the only shape a real code has. */
function isCode(code: number): boolean {
  return Number.isInteger(code) && code >= 0;
}

/**
 * The `archetypeId` column value for `baseCode` realised as the elite at
 * `eliteIndex` of `ELITE_DEFS`, carrying the modifier at `modifierIndex` of
 * `ELITE_MODIFIER_DEFS`. `baseCode` itself when `eliteIndex` is {@link NOT_ELITE};
 * a code with no modifier when `modifierIndex` is {@link NO_MODIFIER}.
 */
export function encodeArchetypeCode(
  baseCode: number,
  eliteIndex: number,
  modifierIndex: number = NO_MODIFIER,
): number {
  if (eliteIndex < 0) return baseCode;
  const digit = eliteIndex + 1 + ELITE_RADIX * (modifierIndex + 1);
  return baseCode + BASE_CODE_COUNT * digit;
}

/** The plain-archetype code inside `code`; an invalid code is returned unchanged. */
export function baseArchetypeCode(code: number): number {
  return isCode(code) ? code % BASE_CODE_COUNT : code;
}

/** The largest digit a real code carries: the last elite with the last modifier. */
const MAX_DIGIT = ELITE_DEFS.length + ELITE_RADIX * ELITE_MODIFIER_DEFS.length;

/**
 * The digit of `code` above its base archetype (`0` for a plain archetype), or
 * `0` for a code outside the encoding's range, so a stray value is never read as a
 * plausible elite.
 */
function codeDigit(code: number): number {
  if (!isCode(code)) return 0;
  const digit = Math.floor(code / BASE_CODE_COUNT);
  return digit <= MAX_DIGIT ? digit : 0;
}

/** The elite digit of `code` (`0` for a plain archetype or an invalid code). */
function eliteDigit(code: number): number {
  const digit = codeDigit(code) % ELITE_RADIX;
  return digit <= ELITE_DEFS.length ? digit : 0;
}

/** The `ELITE_DEFS` index encoded in `code`, or {@link NOT_ELITE}. */
export function eliteIndexOfCode(code: number): number {
  const digit = eliteDigit(code);
  return digit === 0 ? NOT_ELITE : digit - 1;
}

/** The `EliteDef` encoded in `code`, or `undefined` for a plain archetype. */
export function eliteDefForArchetypeCode(code: number): EliteDef | undefined {
  const index = eliteIndexOfCode(code);
  return index === NOT_ELITE ? undefined : ELITE_DEFS[index];
}

/** The `ELITE_MODIFIER_DEFS` index encoded in `code`, or {@link NO_MODIFIER}. */
export function eliteModifierIndexOfCode(code: number): number {
  if (eliteDigit(code) === 0) return NO_MODIFIER;
  const modifier = Math.floor(codeDigit(code) / ELITE_RADIX) - 1;
  return modifier >= 0 && modifier < ELITE_MODIFIER_DEFS.length ? modifier : NO_MODIFIER;
}

/** The `EliteModifierDef` encoded in `code`, or `undefined` (`R-11.3`). */
export function eliteModifierForArchetypeCode(code: number): EliteModifierDef | undefined {
  const index = eliteModifierIndexOfCode(code);
  return index === NO_MODIFIER ? undefined : ELITE_MODIFIER_DEFS[index];
}

/** `R-11.18`/`R-11.20`: the elite's max health from its base archetype's. */
export function eliteMaxHealth(elite: EliteDef, baseMaxHealth: number): number {
  return elite.baseStatOverride?.maxHealth ?? baseMaxHealth * elite.statMultiplier;
}

/** `R-11.18`/`R-11.20`: the elite's per-hit damage from its base archetype's. */
export function eliteDamage(elite: EliteDef, baseDamage: number): number {
  return elite.baseStatOverride?.damage ?? baseDamage * elite.statMultiplier;
}

/** `R-11.18`/`R-11.20`: the elite's speed — ×1.0 of the base for a promotion carrier. */
export function eliteMoveSpeed(elite: EliteDef, baseMoveSpeed: number): number {
  return elite.baseStatOverride?.moveSpeed ?? baseMoveSpeed;
}
