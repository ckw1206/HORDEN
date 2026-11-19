/**
 * `render/models/loot-items` — the loot-drop meshes of gear items (`23` §8), by registry.
 * L4, headless: data only.
 *
 * One committed `.glb` per mesh (`public/assets/models/loot`, built by `tools/models/loot.py`).
 * A gear pickup row names its base item (`RenderSnapshot.lootItems`, `02` §9.1);
 * {@link lootItemKey} is the one lookup from a base item id to its mesh key, so no caller
 * branches on the item. An item with no entry draws the rarity marker (`R-24.7`).
 */

/**
 * The loot meshes: key to file (without extension), one per gear base item that has a mesh.
 * A shield, hammer or dagger mesh is added with the first base item that needs it (no base item
 * has an off-hand slot or a hammer or dagger weapon type).
 */
export const LOOT_ITEM_FILES: Readonly<Record<string, string>> = {
  sword: "loot_sword",
  bow: "loot_bow",
  axe: "loot_axe",
};

/** The mesh key of each `content/gear` base item that has one (`20` §2): the longbow, the axe, the greatsword. */
const MESH_OF_BASE: Readonly<Record<string, string>> = {
  windthread_longbow: "bow",
  ironroot_axe: "axe",
  dawnsplitter_greatsword: "sword",
};

/** The mesh key for a gear base item id, or `null` when it has no mesh. */
export function lootItemKey(baseId: string): string | null {
  return MESH_OF_BASE[baseId] ?? null;
}
