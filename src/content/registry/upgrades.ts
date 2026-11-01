/**
 * `content/registry/upgrades` — the upgrade content store and its production
 * registry wiring (`11` §6.1, L1). Mirrors `./abilities`: the generic
 * `ContentRegistry` is keyed by a plain `string` collection kind, and this
 * module binds the `"upgrade"` kind to the authored catalogue so a consumer
 * resolves an `UpgradeDef` by id through the same read-only seam the sim
 * receives (`02` §2.3).
 *
 * **Adding an upgrade does not touch this file.** The store keys the catalogue
 * by each record's own `id` (`content/upgrades`'s `upgradesById`), so a new
 * record is picked up by the catalogue list alone.
 */

import type { UpgradeDef } from "@/content/upgrades";
import { UPGRADE_DEFS, upgradesById } from "@/content/upgrades";
import type { ContentStore } from "./registry";

/** The collection kind the upgrade store answers to (`11` §6.1's map keys). */
export const UPGRADE_STORE_KIND = "upgrade";

/**
 * A `ContentStore<UpgradeDef>` over the authored catalogue. Lookup is a `Map`
 * get keyed by the record's `id` — a keyed lookup, never a linear scan or an
 * iteration-order-dependent find (`AGENTS.md` §4).
 */
export function createUpgradeStore(
  defs: readonly UpgradeDef[] = UPGRADE_DEFS,
): ContentStore<UpgradeDef> {
  const byId = upgradesById(defs);
  return {
    kind: UPGRADE_STORE_KIND,
    get(id: string): UpgradeDef | undefined {
      return byId.get(id);
    },
  };
}
