/**
 * `sim/combat/enemy-defence` — the defensive stats of an enemy read off its
 * `Enemy.archetypeId` code (`R-6.4`, `R-11.11`, `R-11.18`, `R-11.3`).
 *
 * The code names the base archetype, the elite (if any) and its modifier
 * (`sim/combat/elite-codes`), and every value here is a function of those three
 * frozen records, so two runs of one seed agree without any extra per-enemy state.
 *
 * **Determinism (`AGENTS.md` §4).** Linear reads of frozen content; no allocation,
 * clock or RNG.
 */

import { ENEMY_ATTACK_INTERVAL_FLOOR_S } from "@/content/balance";
import type { Element } from "@/core/content-enums";
import { ENEMY_DEFS } from "@/content/enemies";
import { modifierParam } from "@/content/enemies/elites";
import {
  baseArchetypeCode,
  eliteDefForArchetypeCode,
  eliteModifierForArchetypeCode,
} from "./elite-codes";

/**
 * `R-6.4`: the enemy's flat damage reduction — its archetype's `armorDR` (an
 * elite fixed record's `baseStatOverride` wins) plus the modifier's `armorDRAdd`.
 * `0` for an unknown code.
 */
export function enemyArmorDR(code: number): number {
  const elite = eliteDefForArchetypeCode(code);
  const base = ENEMY_DEFS[baseArchetypeCode(code)]?.stats.armorDR ?? 0;
  const own = elite?.baseStatOverride?.armorDR ?? base;
  const modifier = eliteModifierForArchetypeCode(code);
  return own + (modifier === undefined ? 0 : modifierParam(modifier, "armorDRAdd"));
}

/**
 * `R-6.5`/`R-6.6`: the enemy's resistance to `element` — its archetype's
 * `resistances` row (an elite fixed record's `baseStatOverride` wins). The
 * pipeline clamps it to `[RESIST_FLOOR, RESIST_CAP]`. `0` for an unknown code.
 */
export function enemyResistance(code: number, element: Element): number {
  const elite = eliteDefForArchetypeCode(code);
  const own =
    elite?.baseStatOverride?.resistances ?? ENEMY_DEFS[baseArchetypeCode(code)]?.stats.resistances;
  return own?.[element] ?? 0;
}

/**
 * `R-11.11`/`R-11.18`: the enemy's `poise`. An elite carries its record's poise;
 * any other enemy its archetype's. `0` for an unknown code (staggerable).
 */
export function enemyPoise(code: number): number {
  const elite = eliteDefForArchetypeCode(code);
  if (elite !== undefined) return elite.poise;
  return ENEMY_DEFS[baseArchetypeCode(code)]?.stats.poise ?? 0;
}

/**
 * `R-11.3`/`R-11.6`: the attack interval of an enemy whose archetype row says
 * `baseIntervalS`. A modifier's `attackIntervalPct` shortens or lengthens it, and
 * the result never drops below `ENEMY_ATTACK_INTERVAL_FLOOR_S`. A base of `0` (an
 * archetype with no interval) is returned unchanged.
 */
export function enemyAttackIntervalS(code: number, baseIntervalS: number): number {
  if (baseIntervalS <= 0) return baseIntervalS;
  const modifier = eliteModifierForArchetypeCode(code);
  if (modifier === undefined) return baseIntervalS;
  const scaled = baseIntervalS * (1 + modifierParam(modifier, "attackIntervalPct"));
  return scaled < ENEMY_ATTACK_INTERVAL_FLOOR_S ? ENEMY_ATTACK_INTERVAL_FLOOR_S : scaled;
}

/**
 * `R-11.3`: the move-speed multiplier of an enemy's modifier, `1 + moveSpeedPct`,
 * or `1` with none. The caller applies `ENEMY_SPEED_CAP_MPS`.
 */
export function enemyModifierSpeedMult(code: number): number {
  const modifier = eliteModifierForArchetypeCode(code);
  return modifier === undefined ? 1 : 1 + modifierParam(modifier, "moveSpeedPct");
}
