/**
 * `ui/overlays/level-up/upgrade-copy` — resolves an offered `upgradeDefId` to its card
 * copy (`08` §7.1: name and description from the `UpgradeDef`) and to what the F3 compare
 * row needs (UI v2 C10): the ability an upgrade levels, with its track's effect text
 * (`04` §6), or the abilities an evolution replaces (`R-10.12`). `content` is below `ui`, so
 * this reads the authored records directly and never touches `sim` (IR-5).
 *
 * An effect is read structurally (`"abilityId" in effect`), never by branching on its `kind`
 * (NS-1).
 */

import type { UpgradeCategory } from "@/core/content-enums";
import type { UpgradeDefId } from "@/core/ids";
import { ABILITY_DEFS } from "@/content/abilities";
import { EVOLUTION_DEFS } from "@/content/evolutions";
import { UPGRADE_DEFS } from "@/content/upgrades";

/** The ability an upgrade touches, as the compare row shows it. */
export interface AbilityTrackCopy {
  readonly abilityId: string;
  readonly name: string;
  /** The track's effect text by level (`04` §6); a level with no entry is absent. */
  readonly effectByLevel: Readonly<Record<number, string>>;
}

/** The authored text and category a card shows. */
export interface UpgradeCopy {
  readonly name: string;
  readonly description: string;
  readonly category: UpgradeCategory;
  /** The ability this upgrade grants or levels, or `null`. */
  readonly ability: AbilityTrackCopy | null;
  /** The ingredient abilities an evolution consumes (`R-10.12`); empty otherwise. */
  readonly replaces: readonly string[];
}

/** Looks up an upgrade's card copy; `undefined` for an id with no record. */
export type UpgradeCopyResolver = (id: UpgradeDefId) => UpgradeCopy | undefined;

let copyById: ReadonlyMap<string, UpgradeCopy> | null = null;

function buildCopy(): ReadonlyMap<string, UpgradeCopy> {
  const abilities = new Map<string, AbilityTrackCopy>();
  for (const def of ABILITY_DEFS) {
    const effectByLevel: Record<number, string> = {};
    for (const entry of def.upgradeTrack) effectByLevel[entry.level] = entry.effectText;
    abilities.set(def.id, { abilityId: def.id, name: def.name, effectByLevel });
  }
  const evolutions = new Map<string, readonly string[]>();
  for (const evo of EVOLUTION_DEFS) {
    evolutions.set(
      evo.id,
      evo.recipe.ingredients.map((i) => abilities.get(i.abilityDefId)?.name ?? i.abilityDefId),
    );
  }
  const built = new Map<string, UpgradeCopy>();
  for (const def of UPGRADE_DEFS) {
    let ability: AbilityTrackCopy | null = null;
    let replaces: readonly string[] = [];
    for (const effect of def.effects) {
      if ("abilityId" in effect) ability = abilities.get(effect.abilityId) ?? null;
      if ("evolutionId" in effect) replaces = evolutions.get(effect.evolutionId) ?? [];
    }
    built.set(def.id, {
      name: def.name,
      description: def.description,
      category: def.category,
      ability,
      replaces,
    });
  }
  return built;
}

/** The resolver over the shipped content records. */
export const contentUpgradeCopy: UpgradeCopyResolver = (id) => {
  copyById ??= buildCopy();
  return copyById.get(id);
};
