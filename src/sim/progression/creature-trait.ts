/**
 * `sim/progression/creature-trait` — the creature's always-on passive (`04` §5.3, `R-15.8`,
 * D-668). At run start the creature's `passiveTraitId` names an upgrade record. Its stat
 * modifiers are folded into the run's pools like the class block (`R-20.3`), and its applied
 * count is recorded as one, which is what registers its granted triggers
 * (`sim/progression/granted-triggers`). It raises no `UpgradeApplied` event: the trait is not a
 * pick, so the build panel and the run tally never list it.
 *
 * This is a leaf on purpose: `bootstrap` calls it, and `sim/upgrades/apply` reaches `bootstrap`
 * through the ability barrel, so applying through `applyUpgrade` would close a cycle.
 *
 * Deterministic: a keyed content read and two appends; no clock, RNG or iteration order. Layer: L2.
 */

import { CHARACTER_DEFS } from "@/content/creatures";
import { UPGRADE_DEFS, upgradesById, type UpgradeDef } from "@/content/upgrades";
import { foldRunStartEntries, type RunEntry } from "./derived-stats";
import type { RunProgression } from "./run-progression";

const UPGRADE_BY_ID: ReadonlyMap<string, UpgradeDef> = upgradesById(UPGRADE_DEFS);

type StatModifierEffect = Extract<UpgradeDef["effects"][number], { kind: "statModifier" }>;

/** The run-start entry each effect kind folds; only stat modifiers do (a registry, not a kind branch). */
const ENTRY_OF_EFFECT: Readonly<Record<string, (effect: StatModifierEffect) => RunEntry>> = {
  statModifier: (effect) => ({ stat: effect.stat, mode: effect.mode, value: effect.value }),
};

/**
 * Apply `creatureId`'s passive trait to `run`, once. Does nothing for a creature with no trait or
 * an unknown id, and nothing when the trait is already applied.
 */
export function applyCreatureTrait(run: RunProgression, creatureId: string): void {
  const traitId = CHARACTER_DEFS.find((def) => def.id === creatureId)?.passiveTraitId ?? null;
  if (traitId === null) return;
  const def = UPGRADE_BY_ID.get(traitId);
  if (def === undefined || run.appliedCounts.some((entry) => entry.id === def.id)) return;
  const entries: RunEntry[] = [];
  for (const effect of def.effects) {
    const entry = ENTRY_OF_EFFECT[effect.kind]?.(effect as StatModifierEffect);
    if (entry !== undefined) entries.push(entry);
  }
  foldRunStartEntries(run, entries, def.id);
  run.appliedCounts.push({ id: def.id, count: 1 });
}
