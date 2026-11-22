/**
 * `sim/abilities/arrow-attribute` — the run's active arrow attribute and what it adds to the
 * class's basic attack (`R-21.14`, `R-21.15`, `R-22.23`; L2).
 *
 * The active attribute is derived, not stored: it is the attribute of the last attribute card in
 * the run's applied counts (`R-10.11`). Each card is applied at most once (`uniquePerRun`), so
 * the counts' push order is the order the cards were picked, and the counts are already hashed.
 *
 * Determinism (`AGENTS.md` §4): the counts are walked by index, the status chances are computed
 * once at load with `*` and `/`, and lookups are `Map.get`, never an iteration. Allocation-free
 * after load.
 */

import { ABILITY_DEFS, type StatusApplication } from "@/content/abilities";
import {
  ARROW_ATTRIBUTE_ACTIVE,
  ARROW_ATTRIBUTE_DEFS,
  arrowAttributeChance,
  type ArrowAttributeDef,
} from "@/content/arrow-attributes";
import { classById } from "@/content/classes";
import type { BuildTuning } from "@/content/skill-trees";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { attributeTuningSum } from "./tunings";

/** The attribute each attribute card sets, by upgrade id; read structurally, never by `kind`. */
const ATTRIBUTE_OF_UPGRADE: ReadonlyMap<string, ArrowAttributeDef> = (() => {
  const out = new Map<string, ArrowAttributeDef>();
  for (const def of UPGRADE_DEFS) {
    for (const effect of def.effects) {
      if (!("attributeId" in effect)) continue;
      const attribute = ARROW_ATTRIBUTE_DEFS.find((a) => a.id === effect.attributeId);
      if (attribute !== undefined) out.set(def.id, attribute);
    }
  }
  return out;
})();

/** `R-21.15` — each attribute's statuses at the basic attack's scaled chance, by attribute id. */
const SCALED_STATUSES: ReadonlyMap<string, readonly StatusApplication[]> = (() => {
  const out = new Map<string, readonly StatusApplication[]>();
  for (const attribute of ARROW_ATTRIBUTE_DEFS) {
    const basicId = classById(attribute.classId)?.basicAttackId;
    const basic = ABILITY_DEFS.find((a) => a.id === basicId);
    const intervalS = basic?.attackIntervalS ?? attribute.skillIntervalS;
    out.set(
      attribute.id,
      attribute.statusApplications.map((application, i) => ({
        ...application,
        chance: arrowAttributeChance(attribute, i, intervalS),
      })),
    );
  }
  return out;
})();

const NO_STATUSES: readonly StatusApplication[] = [];

/** The attribute card's attribute, or `undefined` for any other upgrade. */
export function attributeOfUpgrade(upgradeId: string): ArrowAttributeDef | undefined {
  return ATTRIBUTE_OF_UPGRADE.get(upgradeId);
}

/** `R-21.14` — the active attribute: the last applied attribute card's, or `null`. */
export function activeArrowAttribute(
  appliedCounts: readonly { readonly id: string; readonly count: number }[],
): ArrowAttributeDef | null {
  for (let i = appliedCounts.length - 1; i >= 0; i -= 1) {
    const entry = appliedCounts[i]!;
    if (entry.count < 1) continue;
    const attribute = ATTRIBUTE_OF_UPGRADE.get(entry.id);
    if (attribute !== undefined) return attribute;
  }
  return null;
}

/**
 * `R-21.14` — the attribute that acts on an instance of `abilityId`: the active attribute when
 * `abilityId` is the basic attack of the run's class and the attribute belongs to that class;
 * `null` otherwise, so no other class and no other ability is touched.
 */
export function arrowAttributeActingOn(
  appliedCounts: readonly { readonly id: string; readonly count: number }[],
  playerClass: { readonly classId: string; readonly basicAttackId: string } | null,
  abilityId: string | null,
): ArrowAttributeDef | null {
  if (playerClass === null || abilityId !== playerClass.basicAttackId) return null;
  const attribute = activeArrowAttribute(appliedCounts);
  return attribute !== null && attribute.classId === playerClass.classId ? attribute : null;
}

/** `R-21.15` — the attribute's statuses at the basic attack's scaled chances. */
export function arrowAttributeStatuses(attribute: ArrowAttributeDef): readonly StatusApplication[] {
  return SCALED_STATUSES.get(attribute.id) ?? NO_STATUSES;
}

/** `R-22.23` — the tree's `field` for `attribute`: its own tunings plus the `active` ones. */
export function arrowAttributeTuning(
  tunings: readonly BuildTuning[],
  attribute: ArrowAttributeDef,
  field: "statusChanceAdd" | "bounceCountAdd",
): number {
  return (
    attributeTuningSum(tunings, attribute.id, field) +
    attributeTuningSum(tunings, ARROW_ATTRIBUTE_ACTIVE, field)
  );
}

/** `R-21.14`, `R-21.6`, `R-22.23` — the bounces the attribute adds to the basic attack. */
export function arrowAttributeBounces(
  tunings: readonly BuildTuning[],
  attribute: ArrowAttributeDef,
): number {
  return attribute.bounceCount + arrowAttributeTuning(tunings, attribute, "bounceCountAdd");
}

/** `R-21.16` — the damage factor on the attribute's bounce hops (1 when it sets none). */
export function arrowAttributeBounceDamageMult(attribute: ArrowAttributeDef): number {
  return attribute.bounceDamageMult ?? 1;
}
