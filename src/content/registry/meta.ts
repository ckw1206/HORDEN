/**
 * `content/registry/meta` — the unlock content store (`11` §6.1). It keys the catalogue by the
 * record's own `id`, so a new record needs no edit here.
 */

import type { UnlockDef } from "@/content/meta";
import { UNLOCK_DEFS } from "@/content/meta";
import type { ContentStore } from "./registry";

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

/** A `ContentStore<UnlockDef>` over the authored catalogue. */
export function createUnlockStore(
  defs: readonly UnlockDef[] = UNLOCK_DEFS,
): ContentStore<UnlockDef> {
  return storeOf(UNLOCK_STORE_KIND, defs);
}
