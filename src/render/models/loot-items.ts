/**
 * `render/models/loot-items` — the loot-drop meshes of gear items (`23` §8), by registry.
 * L4, headless: data only.
 *
 * A gear pickup row names its base item (`RenderSnapshot.lootItems`, `02` §9.1);
 * {@link lootItemKey} is the one lookup from a base item id to a mesh key, so no caller
 * branches on the item. No base item has a mesh: every gear pickup draws its rarity's
 * container (`R-24.7`, `recipes/objects/loot`).
 */

/** The loot meshes: key to file (without extension) under `public/assets/models/loot`. */
export const LOOT_ITEM_FILES: Readonly<Record<string, string>> = {};

/** The mesh key of each `content/gear` base item that has one. */
const MESH_OF_BASE: Readonly<Record<string, string>> = {};

/** The mesh key for a gear base item id, or `null` when it has no mesh. */
export function lootItemKey(baseId: string): string | null {
  return MESH_OF_BASE[baseId] ?? null;
}
