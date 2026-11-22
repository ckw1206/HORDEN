/**
 * `sim/abilities/tunings` — the run's tree tunings applied to an ability's numbers
 * (`R-22.16`, `R-22.19`; L2). A tuning is one track-shaped step the run's held skills add to a
 * named ability, applied on top of the level-scaled numbers of `fillAbilityStats`. The run's
 * list is frozen at run start, short (a few dozen at most) and read by index: allocation-free.
 */

import { SKILL_TREE_DEFS, type BuildTuning, type TuningField } from "@/content/skill-trees";
import type { AbilityStats } from "./stats";

/** How each `*Add` field changes the resolved numbers; `statusChanceAdd` and `cooldownMult` are read elsewhere. */
const ADDERS: Readonly<Partial<Record<TuningField, (out: AbilityStats, value: number) => void>>> = {
  rangeAdd: (out, v) => {
    out.range += v;
  },
  radiusAdd: (out, v) => {
    out.radiusM += v;
  },
  projectileCountAdd: (out, v) => {
    out.projectileCount += v;
  },
  piercingAdd: (out, v) => {
    out.piercing += v;
  },
  multiHitTicksAdd: (out, v) => {
    out.multiHitTicks += v;
  },
  critChanceAdd: (out, v) => {
    out.critChanceBonus += v;
  },
  angleDegAdd: (out, v) => {
    out.angleDeg += v;
  },
  knockbackAdd: (out, v) => {
    out.knockback += v;
  },
  chainCountAdd: (out, v) => {
    out.chainCount += v;
  },
  bounceCountAdd: (out, v) => {
    out.bounceCount += v;
  },
  lineCountAdd: (out, v) => {
    out.lineCount += v;
  },
  areaDurationAddS: (out, v) => {
    out.areaDurationS += v;
  },
};

/** `R-22.16` — add the run's tunings of `abilityId` to `out` (already filled by `fillAbilityStats`). */
export function applyTunings(
  tunings: readonly BuildTuning[],
  abilityId: string,
  out: AbilityStats,
): AbilityStats {
  for (let i = 0; i < tunings.length; i += 1) {
    const t = tunings[i] as BuildTuning;
    if (t.abilityId !== abilityId) continue;
    const add = ADDERS[t.field];
    if (add !== undefined) add(out, t.value);
  }
  return out;
}

/** `R-22.16` — the run's summed `field` for `abilityId` (`0` when none). */
export function tuningSum(
  tunings: readonly BuildTuning[],
  abilityId: string,
  field: TuningField,
): number {
  let sum = 0;
  for (let i = 0; i < tunings.length; i += 1) {
    const t = tunings[i] as BuildTuning;
    if (t.abilityId === abilityId && t.field === field) sum += t.value;
  }
  return sum;
}

/** `R-22.23` — the run's summed `field` for attribute target `attributeId` (`0` when none). */
export function attributeTuningSum(
  tunings: readonly BuildTuning[],
  attributeId: string,
  field: TuningField,
): number {
  let sum = 0;
  for (let i = 0; i < tunings.length; i += 1) {
    const t = tunings[i] as BuildTuning;
    if (t.attributeId === attributeId && t.field === field) sum += t.value;
  }
  return sum;
}

/** `R-22.16` — the run's cooldown factor for `abilityId` (`1` when none). */
export function tuningCooldownMult(tunings: readonly BuildTuning[], abilityId: string): number {
  let mult = 1;
  for (let i = 0; i < tunings.length; i += 1) {
    const t = tunings[i] as BuildTuning;
    if (t.abilityId === abilityId && t.field === "cooldownMult") mult *= t.value;
  }
  return mult;
}

/**
 * `R-22.16` — the most projectiles the tree can add to any one ability (every skill that names it
 * at its maximum rank); sizes the fan scratch (`R-5.10`) beside the heartwood add. Computed once.
 */
export const TUNING_PROJECTILE_ADD_MAX: number = (() => {
  const per = new Map<string, number>();
  for (const tree of SKILL_TREE_DEFS) {
    for (const node of tree.nodes) {
      for (const t of node.tunings ?? []) {
        if (t.field !== "projectileCountAdd") continue;
        for (const id of t.abilityIds) per.set(id, (per.get(id) ?? 0) + t.value * node.maxRank);
      }
    }
  }
  let max = 0;
  for (const v of per.values()) if (v > max) max = v;
  return max;
})();
