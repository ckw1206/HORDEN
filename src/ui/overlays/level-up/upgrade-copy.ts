/**
 * `ui/overlays/level-up/upgrade-copy` — resolves an offered `upgradeDefId` to its card
 * copy (`08` §7.1: name and description from the `UpgradeDef`). `content` is below `ui`,
 * so this reads the authored records directly and never touches `sim` (IR-5).
 */

import type { UpgradeCategory } from "@/core/content-enums";
import type { UpgradeDefId } from "@/core/ids";
import { UPGRADE_DEFS } from "@/content/upgrades";

/** The authored text and category a card shows. */
export interface UpgradeCopy {
  readonly name: string;
  readonly description: string;
  readonly category: UpgradeCategory;
}

/** Looks up an upgrade's card copy; `undefined` for an id with no record. */
export type UpgradeCopyResolver = (id: UpgradeDefId) => UpgradeCopy | undefined;

let copyById: ReadonlyMap<string, UpgradeCopy> | null = null;

/** The resolver over the shipped content records. */
export const contentUpgradeCopy: UpgradeCopyResolver = (id) => {
  if (copyById === null) {
    const built = new Map<string, UpgradeCopy>();
    for (const def of UPGRADE_DEFS) {
      built.set(def.id, { name: def.name, description: def.description, category: def.category });
    }
    copyById = built;
  }
  return copyById.get(id);
};
