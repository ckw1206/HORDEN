/**
 * `content/registry/meta` — the permanent-upgrade and unlock content stores (`11` §6.1).
 * Each keys its catalogue by the record's own `id`, so a new record needs no edit here.
 */

import type { MetaUpgradeDef, UnlockDef } from "@/content/meta";
import { META_UPGRADE_DEFS, UNLOCK_DEFS } from "@/content/meta";
import type { ContentStore } from "./registry";

/** The collection kind the permanent-upgrade store answers to. */
export const META_UPGRADE_STORE_KIND = "metaUpgrade";
/** The collection kind the unlock store answers to. */
export const UNLOCK_STORE_KIND = "unlock";

function storeOf<T extends { readonly id: string }>(
  kind: string,
  defs: readonly T[],
): ContentStore<T> {
  const byId = new Map<string, T>();
  for (const def of defs) byId.set(def.id, def);
  return { kind, get: (id) => byId.get(id) };
}

/** A `ContentStore<MetaUpgradeDef>` over the authored catalogue. */
export function createMetaUpgradeStore(
  defs: readonly MetaUpgradeDef[] = META_UPGRADE_DEFS,
): ContentStore<MetaUpgradeDef> {
  return storeOf(META_UPGRADE_STORE_KIND, defs);
}

/** A `ContentStore<UnlockDef>` over the authored catalogue. */
export function createUnlockStore(
  defs: readonly UnlockDef[] = UNLOCK_DEFS,
): ContentStore<UnlockDef> {
  return storeOf(UNLOCK_STORE_KIND, defs);
}
