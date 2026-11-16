/**
 * `render/models/loot-items` — the loot-drop meshes of gear items (`23` §8), by registry.
 * L4, headless: data only.
 *
 * One committed `.glb` per weapon type (`public/assets/models/loot`, built by
 * `tools/models/loot.py`). {@link lootItemFile} is the one lookup from a gear item to its
 * mesh; a caller never branches on the item. The run's loot rows still carry only the rarity
 * lane, not the item, so nothing draws these yet: the render snapshot would have to name the
 * item (a `02` contract change, left to the owner).
 */

/** The loot item meshes, by the gear base's weapon type or slot key. */
export const LOOT_ITEM_FILES: Readonly<Record<string, string>> = {
  sword: "loot_sword",
  shield: "loot_shield",
  bow: "loot_bow",
  axe: "loot_axe",
  hammer: "loot_hammer",
  dagger: "loot_dagger",
};

/** The mesh file (without extension) for a gear key, or `null` when it has none (the generic drop draws). */
export function lootItemFile(key: string): string | null {
  return LOOT_ITEM_FILES[key] ?? null;
}
