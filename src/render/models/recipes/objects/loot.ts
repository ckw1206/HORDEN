/**
 * `render/models/recipes/objects/loot` — the loot pickups (`R-23.12`, `R-24.7`, `R-24.9`).
 *
 * One lane per look: gear by rarity (one generic item silhouette in the rarity colour), the
 * Ember Shard and Aether Core crystals, and gold as a coin, a pouch and a heap. Each is built
 * at unit size; the renderer scales a gold lane by `GOLD_PICKUP_SCALE` and spins, bobs and
 * pulses every lane (`09` §15.3). Every model is centred on its pivot, so the registry lifts
 * it off the ground like the orbs.
 */

import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import type { ModelPart, ModelRecipe, PaletteToken } from "../../types";
import { PICKUP_DIAMETER_M, bobOnly, scaledPart } from "./dims";

const d = PICKUP_DIAMETER_M;

/** The generic item silhouette: a body block with a crossing strap, in one rarity colour. */
function gearParts(color: PaletteToken): readonly ModelPart[] {
  return [
    scaledPart(d, "box", [1.6, 1.1, 1.1], [0, 0, 0], color),
    scaledPart(d, "box", [0.7, 1.4, 1.4], [0, 0, 0], "physical"),
  ];
}

function recipe(meshKind: MeshKindId, id: string, parts: readonly ModelPart[]): ModelRecipe {
  return { meshKind, id, parts, outline: "none", anim: bobOnly(0) };
}

/** The loot recipes, lane-bound, in lane order. */
export const LOOT_RECIPES: readonly ModelRecipe[] = [
  recipe(MESH_KIND.LOOT_GEAR_COMMON, "loot_gear_common", gearParts("drop.common")),
  recipe(MESH_KIND.LOOT_GEAR_RARE, "loot_gear_rare", gearParts("drop.rare")),
  recipe(MESH_KIND.LOOT_GEAR_EPIC, "loot_gear_epic", gearParts("drop.epic")),
  recipe(MESH_KIND.LOOT_GEAR_ULTIMATE, "loot_gear_ultimate", gearParts("drop.ultimate")),
  // R-24.7: the Ember Shard is a small crystal, the Aether Core a large one.
  recipe(MESH_KIND.LOOT_EMBER_SHARD, "loot_ember_shard", [
    scaledPart(d, "octahedron", [0.9, 1.8, 0.9], [0, 0, 0], "drop.shard"),
  ]),
  recipe(MESH_KIND.LOOT_AETHER_CORE, "loot_aether_core", [
    scaledPart(d, "octahedron", [1.6, 3.0, 1.6], [0, 0, 0], "drop.core"),
    scaledPart(d, "octahedron", [0.8, 1.4, 0.8], [0, 0, 0], "physical"),
  ]),
  // R-24.9: a coin standing on edge, a pouch with a neck, a heap of coins.
  recipe(MESH_KIND.GOLD_COIN, "gold_coin", [
    scaledPart(d, "cylinder", [1.2, 0.2, 1.2], [0, 0, 0], "gold.small", [90, 0, 0]),
  ]),
  recipe(MESH_KIND.GOLD_POUCH, "gold_pouch", [
    scaledPart(d, "sphere", [1.3, 1.1, 1.3], [0, -0.15, 0], "gold.medium"),
    scaledPart(d, "cone", [0.6, 0.7, 0.6], [0, 0.55, 0], "gold.medium"),
  ]),
  recipe(MESH_KIND.GOLD_HEAP, "gold_heap", [
    scaledPart(d, "sphere", [1.8, 1.0, 1.8], [0, -0.25, 0], "gold.large"),
    scaledPart(d, "sphere", [1.1, 0.8, 1.1], [0.2, 0.3, 0.1], "gold.large"),
    scaledPart(d, "cylinder", [0.6, 0.12, 0.6], [-0.3, 0.55, -0.2], "gold.small", [60, 0, 20]),
  ]),
];
