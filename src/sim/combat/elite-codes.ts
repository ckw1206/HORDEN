/**
 * `sim/combat/elite-codes` — how an elite is carried in the `Enemy` store's
 * `archetypeId` column, and the stats an elite carries (`R-11.18`, `R-11.20`,
 * `R-11.26`, `06` §6).
 *
 * **Why an encoding in the existing column.** Elites are `EliteDef` records, not
 * `EnemyDef` records (`11` §5.7 forbids elite tiers on `EnemyDef`), so an elite has
 * no catalogue index of its own. The `Enemy` row is `02` §4.4's four hashed
 * columns; widening it would change a shared schema. The smallest reversible
 * choice is to keep one integer column and make it a mixed-radix pair:
 *
 *     code = baseCode                                              — a plain archetype
 *     code = baseCode + N × digit                                  — an elite composed on it
 *         digit = eliteIndex + 1 + (E + 1) × (modifierIndex + 1)     — one `R-11.3` modifier
 *         digit + (E + 1) × (M + 1)                                  — an `R-11.26` elite: the
 *                                                                       second record is derived
 *                                                                       from the pool, never drawn,
 *                                                                       so no second digit rides
 *
 * with `N = ENEMY_DEFS.length`, `E = ELITE_DEFS.length`, `M = ELITE_MODIFIER_DEFS.length`,
 * `eliteIndex`/`modifierIndex` indices into `ELITE_DEFS`/`ELITE_MODIFIER_DEFS`. A plain
 * archetype's code is unchanged, so every consumer that reads a base code keeps
 * working; consumers that care about elites decode with this module. The value is
 * folded by `R-16.5` like any other `archetypeId`, so two runs agree on which
 * enemies are elites, and an `R-11.26` elite hashes as one column value because the
 * applier reads the pair through one decode.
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
 * content; linear indexed reads, no `Map`/`Set` iteration, no clock, no RNG. The
 * `R-11.26` merged records are folded at module load from the frozen pool arrays in
 * ascending registry order — no `sort`, no object-key order, no clock, no RNG.
 */

import { ENEMY_DEFS } from "@/content/enemies";
import {
  ELITE_DEFS,
  ELITE_MODIFIER_DEFS,
  eliteModifierIndexOf,
  MODIFIER_PARAM_COMBINE,
  MODIFIER_PARAM_NAMES,
  modifierParam,
  type EliteDef,
  type EliteModifierDef,
} from "@/content/enemies/elites";
import type { EliteModifierId } from "@/content/keys";

/** The `eliteIndex` a plain archetype code decodes to. */
export const NOT_ELITE = -1;

/** The radix of the encoding: the number of plain archetype codes. */
const BASE_CODE_COUNT = ENEMY_DEFS.length;

/** The radix of the elite digit: `0` is "no elite", `1..E` an elite. */
const ELITE_RADIX = ELITE_DEFS.length + 1;

/** The number of modifier-digit values: `0` is "no modifier", `1..M` a drawn one. */
const MODIFIER_DIGIT_COUNT = ELITE_MODIFIER_DEFS.length + 1;

/** The modifier index a code with no modifier decodes to: no `ELITE_MODIFIER_DEFS` record. */
export const NO_MODIFIER = -1;

/**
 * The size of one elite+modifier block: the elite digit radix times the modifier
 * digit count. An `R-11.26` code sits one block above its single-code twin, which
 * is how the dual flag is carried without a second drawn index to encode — the
 * second record is derived from the pool, never drawn.
 */
const MODIFIER_BLOCK_COUNT = ELITE_RADIX * MODIFIER_DIGIT_COUNT;

/** The largest digit a real code carries: the last elite with the last modifier, dual. */
const MAX_DIGIT =
  ELITE_DEFS.length + ELITE_RADIX * ELITE_MODIFIER_DEFS.length + MODIFIER_BLOCK_COUNT;

/** Whether `code` is a non-negative integer, the only shape a real code has. */
function isCode(code: number): boolean {
  return Number.isInteger(code) && code >= 0;
}

/**
 * One `R-11.26` elite's two applied modifiers as one record for the generic
 * applier: the additive params add, the multiplicative params multiply as factors
 * (so the `R-11.6` interval floor still applies to the product), and the on-death
 * burst params come from whichever side declares one — the burst fires if either
 * modifier has one. `id` and `kind` are informational, never branched on.
 */
export function mergeModifierRecords(
  first: EliteModifierDef,
  second: EliteModifierDef,
): EliteModifierDef {
  const params: Record<string, number | string> = {};
  const burstSide = modifierParam(first, "radiusM") > 0 ? first : second;
  for (const name of MODIFIER_PARAM_NAMES) {
    const rule = MODIFIER_PARAM_COMBINE[name];
    if (rule === "additive") {
      params[name] = modifierParam(first, name) + modifierParam(second, name);
    } else if (rule === "factor") {
      const a = modifierParam(first, name);
      const b = modifierParam(second, name);
      params[name] = a + b + a * b;
    } else {
      const value = burstSide.params[name];
      if (value !== undefined) params[name] = value;
    }
  }
  return { id: first.id, kind: first.kind, params };
}

/**
 * The `ELITE_MODIFIER_DEFS` indices of `pool`'s shipped modifiers, ascending.
 *
 * Built by walking the registry in ascending index and keeping each modifier the
 * pool names, so the order is the registry's by construction rather than by a
 * sort (`AGENTS.md` §4 forbids the built-in sort for an outcome-affecting order;
 * `R-16.4`: weighted-table walks are ascending id). An id the registry does not
 * ship is skipped, and a modifier is listed once however often the pool names it.
 */
export function elitePoolIndices(pool: readonly EliteModifierId[]): number[] {
  const indices: number[] = [];
  for (let at = 0; at < ELITE_MODIFIER_DEFS.length; at += 1) {
    for (let i = 0; i < pool.length; i += 1) {
      if (eliteModifierIndexOf(pool[i]!) === at) {
        indices.push(at);
        break;
      }
    }
  }
  return indices;
}

/**
 * Per elite (indexed as `ELITE_DEFS`), the `ELITE_MODIFIER_DEFS` indices of its
 * `modifierPool`, ascending — the one list both `R-11.3`'s draw indexes and
 * `R-11.26`'s "next in the pool" walks, so the order is the registry's, not the
 * order the record happens to list ids in (`R-16.4`).
 */
export const ELITE_POOL_INDICES: readonly (readonly number[])[] = ELITE_DEFS.map((def) =>
  Object.freeze(elitePoolIndices(def.modifierPool)),
);

/**
 * Per elite and pool position, the `R-11.26` record the generic applier reads:
 * the drawn modifier and the next entry after it in {@link ELITE_POOL_INDICES},
 * wrapping (derived, never drawn — `R-11.3`'s one draw per elite stays). Indexed by
 * `[eliteIndex][poolPosition]`; a pool of one element yields the same record
 * twice, which is the pool's own degenerate case, not a second draw.
 */
const ELITE_DUAL_MODIFIERS: readonly (readonly (EliteModifierDef | undefined)[])[] = ELITE_DEFS.map(
  (_def, eliteIndex) => {
    const pool = ELITE_POOL_INDICES[eliteIndex] as readonly number[];
    return Object.freeze(
      pool.map((firstReg, poolPosition) => {
        const secondReg = pool[(poolPosition + 1) % pool.length] as number;
        return Object.freeze(
          mergeModifierRecords(
            ELITE_MODIFIER_DEFS[firstReg] as EliteModifierDef,
            ELITE_MODIFIER_DEFS[secondReg] as EliteModifierDef,
          ),
        );
      }),
    );
  },
);

/**
 * The `Enemy.archetypeId` column value for `baseCode` realised as the elite at
 * `eliteIndex` of `ELITE_DEFS`, carrying the modifier at `modifierIndex` of
 * `ELITE_MODIFIER_DEFS`. `baseCode` itself when `eliteIndex` is {@link NOT_ELITE};
 * a code with no modifier when `modifierIndex` is {@link NO_MODIFIER}.
 *
 * `dual` marks an `R-11.26` elite — one realised from region 2 on, which carries
 * two modifiers instead of one; the code carries no second drawn index because the
 * second record is derived from the pool, never drawn.
 */
export function encodeArchetypeCode(
  baseCode: number,
  eliteIndex: number,
  modifierIndex: number = NO_MODIFIER,
  dual = false,
): number {
  if (eliteIndex < 0) return baseCode;
  const digit =
    eliteIndex + 1 + ELITE_RADIX * (modifierIndex + 1 + MODIFIER_DIGIT_COUNT * (dual ? 1 : 0));
  return baseCode + BASE_CODE_COUNT * digit;
}

/** The plain-archetype code inside `code`; an invalid code is returned unchanged. */
export function baseArchetypeCode(code: number): number {
  return isCode(code) ? code % BASE_CODE_COUNT : code;
}

/**
 * The digit of `code` above its base archetype (`0` for a plain archetype), or
 * `0` for a code outside the encoding's range, so a stray value is never read as a
 * plausible elite. Codes at or above one block carry the `R-11.26` dual flag; their
 * digit sits one block above the single range.
 */
function codeDigit(code: number): number {
  if (!isCode(code)) return 0;
  const raw = Math.floor(code / BASE_CODE_COUNT);
  return raw <= MAX_DIGIT ? raw : 0;
}

/** The single-range digit of `code` — the `R-11.3` one, or the `R-11.26` pair's first. */
function singleRangeDigit(code: number): number {
  const raw = codeDigit(code);
  if (raw === 0) return 0;
  return raw < MODIFIER_BLOCK_COUNT ? raw : raw - MODIFIER_BLOCK_COUNT;
}

/** The elite digit of `code` (`0` for a plain archetype or an invalid code). */
function eliteDigit(code: number): number {
  const digit = singleRangeDigit(code) % ELITE_RADIX;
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

/** The pool position of the drawn modifier of `code`, or `-1` (plain/invalid code). */
function drawnPoolPosition(code: number): number {
  const eliteIndex = eliteIndexOfCode(code);
  if (eliteIndex === NOT_ELITE) return -1;
  const pool = ELITE_POOL_INDICES[eliteIndex] as readonly number[];
  const drawn = Math.floor(singleRangeDigit(code) / ELITE_RADIX) - 1;
  for (let pos = 0; pos < pool.length; pos += 1) {
    if (pool[pos] === drawn) return pos;
  }
  return -1;
}

/** The `ELITE_MODIFIER_DEFS` index of the modifier drawn by `code`, or {@link NO_MODIFIER}. */
export function eliteModifierIndexOfCode(code: number): number {
  const pos = drawnPoolPosition(code);
  if (pos < 0) return NO_MODIFIER;
  const eliteIndex = eliteIndexOfCode(code) as number;
  const index = (ELITE_POOL_INDICES[eliteIndex] as readonly number[])[pos] as number;
  return index >= 0 && index < ELITE_MODIFIER_DEFS.length ? index : NO_MODIFIER;
}

/**
 * The `EliteModifierDef` encoded in `code`, or `undefined` (`R-11.3`). An
 * `R-11.26` elite decodes to the one record the generic applier reads: its
 * `R-6.4` add and interval/speed factors fold both modifiers in, and its burst
 * params come from whichever side declares one.
 */
export function eliteModifierForArchetypeCode(code: number): EliteModifierDef | undefined {
  const pos = drawnPoolPosition(code);
  if (pos < 0) return undefined;
  const eliteIndex = eliteIndexOfCode(code) as number;
  if (codeDigit(code) >= MODIFIER_BLOCK_COUNT) {
    const row = ELITE_DUAL_MODIFIERS[eliteIndex] as readonly (EliteModifierDef | undefined)[];
    return row[pos];
  }
  const index = (ELITE_POOL_INDICES[eliteIndex] as readonly number[])[pos] as number;
  return ELITE_MODIFIER_DEFS[index];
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
