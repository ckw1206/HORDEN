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
 *
 * with `N = ENEMY_DEFS.length` and `eliteIndex` an index into `ELITE_DEFS`. A plain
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
 * alone. A fixed elite reads absolute values from `baseStatOverride`. The `R-11.6`
 * difficulty scale is not applied by the spawn drain to any enemy, so none is
 * applied here either; the drain is the one place that would add it.
 *
 * **Determinism (`AGENTS.md` §4).** Pure integer and float arithmetic over frozen
 * content; linear indexed reads, no `Map`/`Set` iteration, no clock, no RNG.
 */

import { ENEMY_DEFS } from "@/content/enemies";
import { ELITE_DEFS, type EliteDef } from "@/content/enemies/elites";

/** The `eliteIndex` a plain archetype code decodes to. */
export const NOT_ELITE = -1;

/** The radix of the encoding: the number of plain archetype codes. */
const BASE_CODE_COUNT = ENEMY_DEFS.length;

/** Whether `code` is a non-negative integer, the only shape a real code has. */
function isCode(code: number): boolean {
  return Number.isInteger(code) && code >= 0;
}

/**
 * The `archetypeId` column value for `baseCode` realised as the elite at
 * `eliteIndex` of `ELITE_DEFS`; `baseCode` itself when `eliteIndex` is
 * {@link NOT_ELITE}.
 */
export function encodeArchetypeCode(baseCode: number, eliteIndex: number): number {
  return eliteIndex < 0 ? baseCode : baseCode + BASE_CODE_COUNT * (eliteIndex + 1);
}

/** The plain-archetype code inside `code`; an invalid code is returned unchanged. */
export function baseArchetypeCode(code: number): number {
  return isCode(code) ? code % BASE_CODE_COUNT : code;
}

/** The `ELITE_DEFS` index encoded in `code`, or {@link NOT_ELITE}. */
export function eliteIndexOfCode(code: number): number {
  if (!isCode(code)) return NOT_ELITE;
  const quotient = Math.floor(code / BASE_CODE_COUNT);
  return quotient > 0 && quotient <= ELITE_DEFS.length ? quotient - 1 : NOT_ELITE;
}

/** The `EliteDef` encoded in `code`, or `undefined` for a plain archetype. */
export function eliteDefForArchetypeCode(code: number): EliteDef | undefined {
  const index = eliteIndexOfCode(code);
  return index === NOT_ELITE ? undefined : ELITE_DEFS[index];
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
