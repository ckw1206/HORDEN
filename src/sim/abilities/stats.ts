/**
 * `sim/abilities/stats` — an ability's level-scaled numbers (`04` §6.1/§6.3,
 * `R-10.7`, `R-10.8`; L2).
 *
 * The def is the level-1 record; `upgradeTrack` entries are cumulative deltas
 * (`04` §6.1: "a value present at level 3 persists into level 4"). Every delivery
 * behaviour reads its numbers through {@link fillAbilityStats} so a level raises
 * damage, count, area and the rest on every delivery path from one implementation.
 *
 * Allocation-free: {@link fillAbilityStats} writes into a caller-owned record and
 * walks the (at most six) track entries by index.
 */

import type { AbilityDef } from "@/content/abilities";
import { secondsToTicks } from "@/core/time";

/** The level-scaled numbers a behaviour fires with. */
export interface AbilityStats {
  baseDamage: number;
  range: number;
  radiusM: number;
  angleDeg: number;
  areaDurationS: number;
  projectileCount: number;
  piercing: number;
  multiHitTicks: number;
  critChanceBonus: number;
  knockback: number;
  chainCount: number;
  chainRangeM: number;
  /** `R-21.6`: bounces a projectile may spend. */
  bounceCount: number;
  /** `R-21.8`: circles a `ground_line` places. */
  lineCount: number;
  /** D-651: a counted area skill hits every hostile in range (its max-level evolution). */
  unlimitedTargets: boolean;
}

/** A zeroed {@link AbilityStats}, built once per world or module. */
export function createAbilityStats(): AbilityStats {
  return {
    baseDamage: 0,
    range: 0,
    radiusM: 0,
    angleDeg: 0,
    areaDurationS: 0,
    projectileCount: 1,
    piercing: 0,
    multiHitTicks: 1,
    critChanceBonus: 0,
    knockback: 0,
    chainCount: 0,
    chainRangeM: 0,
    bounceCount: 0,
    lineCount: 0,
    unlimitedTargets: false,
  };
}

/**
 * Fill `out` with `def`'s numbers at `level` (`04` §6.3 step 2: base plus every
 * track entry up to the level). `baseDamageMult` entries multiply; the `*Add`
 * entries sum.
 */
export function fillAbilityStats(def: AbilityDef, level: number, out: AbilityStats): AbilityStats {
  let damageMult = 1;
  out.range = def.range;
  out.radiusM = def.radiusM;
  out.angleDeg = def.angleDeg;
  out.areaDurationS = def.areaDurationS;
  out.projectileCount = def.projectileCount;
  out.piercing = def.piercing;
  out.multiHitTicks = def.multiHitTicks;
  out.critChanceBonus = def.critChanceBonus;
  out.knockback = def.knockback;
  out.chainCount = def.chainCount;
  out.chainRangeM = def.chainRangeM;
  out.bounceCount = def.bounceCount;
  out.lineCount = def.lineCount ?? 0;
  out.unlimitedTargets = false;
  const track = def.upgradeTrack;
  for (let i = 0; i < track.length; i += 1) {
    const entry = track[i]!;
    if (entry.level > level) continue;
    if (entry.baseDamageMult !== undefined) damageMult *= entry.baseDamageMult;
    if (entry.rangeAdd !== undefined) out.range += entry.rangeAdd;
    if (entry.radiusAdd !== undefined) out.radiusM += entry.radiusAdd;
    if (entry.angleDegAdd !== undefined) out.angleDeg += entry.angleDegAdd;
    if (entry.areaDurationAddS !== undefined) out.areaDurationS += entry.areaDurationAddS;
    if (entry.projectileCountAdd !== undefined) out.projectileCount += entry.projectileCountAdd;
    if (entry.piercingAdd !== undefined) out.piercing += entry.piercingAdd;
    if (entry.multiHitTicksAdd !== undefined) out.multiHitTicks += entry.multiHitTicksAdd;
    if (entry.critChanceAdd !== undefined) out.critChanceBonus += entry.critChanceAdd;
    if (entry.knockbackAdd !== undefined) out.knockback += entry.knockbackAdd;
    if (entry.chainCountAdd !== undefined) out.chainCount += entry.chainCountAdd;
    if (entry.chainRangeAddM !== undefined) out.chainRangeM += entry.chainRangeAddM;
    if (entry.bounceCountAdd !== undefined) out.bounceCount += entry.bounceCountAdd;
    if (entry.lineCountAdd !== undefined) out.lineCount += entry.lineCountAdd;
    if (entry.unlimitedTargets === true) out.unlimitedTargets = true;
  }
  out.baseDamage = def.baseDamage * damageMult;
  return out;
}

/** The cumulative cadence multiplier (`attackIntervalMult` or `cooldownMult`) at `level`. */
export function cadenceMultiplierAt(def: AbilityDef, level: number): number {
  let mult = 1;
  const track = def.upgradeTrack;
  for (let i = 0; i < track.length; i += 1) {
    const entry = track[i]!;
    if (entry.level > level) continue;
    if (entry.attackIntervalMult !== undefined) mult *= entry.attackIntervalMult;
    if (entry.cooldownMult !== undefined) mult *= entry.cooldownMult;
  }
  return mult;
}

/** `R-10.7`: the cadence in whole ticks at `level` (`cadenceSeconds` is the level-1 value). */
export function cadenceTicksAtLevel(
  def: AbilityDef,
  cadenceSeconds: number,
  level: number,
): number {
  return secondsToTicks(cadenceSeconds * cadenceMultiplierAt(def, level));
}

/** The cumulative `statusChanceAdd[statusIndex]` at `level`. */
export function statusChanceAddAt(def: AbilityDef, level: number, statusIndex: number): number {
  let sum = 0;
  const track = def.upgradeTrack;
  for (let i = 0; i < track.length; i += 1) {
    const entry = track[i]!;
    if (entry.level > level) continue;
    const add = entry.statusChanceAdd?.[statusIndex];
    if (add !== undefined) sum += add;
  }
  return sum;
}
