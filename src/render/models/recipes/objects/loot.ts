/**
 * `render/models/recipes/objects/loot` — the loot pickups (`R-23.12`, `R-24.7`, `R-24.9`).
 *
 * One lane per look: gear by rarity (one container per rarity in the rarity colour: a parcel,
 * a satchel, a banded chest, an ornate chest), the Ember Shard and Aether Core crystals, and
 * gold as a coin, a pouch and a heap. Each is built at unit size; the renderer scales a gold
 * lane by `GOLD_PICKUP_SCALE` and spins, bobs and pulses every lane (`09` §15.3). Every model
 * is centred on its pivot, so the registry lifts it off the ground like the orbs.
 */

import { MESH_KIND, type MeshKindId } from "@/core/contracts";
import type { ModelPart, ModelRecipe } from "../../types";
import { PICKUP_DIAMETER_M, bobOnly, scaledPart } from "./dims";

const d = PICKUP_DIAMETER_M;

/** A cylinder lying along X. */
const AXIS_X = [0, 0, 90] as const;

/** R-24.7, common: a parcel, a wrapped bundle tied with twine crossing on top under a knot. */
const PARCEL: readonly ModelPart[] = [
  scaledPart(d, "box", [1.4, 0.9, 1.1], [0, -0.05, 0], "drop.common"),
  scaledPart(d, "box", [1.46, 0.96, 0.14], [0, -0.05, 0], "bark"),
  scaledPart(d, "box", [0.14, 0.96, 1.16], [0, -0.05, 0], "bark"),
  scaledPart(d, "octahedron", [0.3, 0.2, 0.3], [0, 0.45, 0], "bark"),
  scaledPart(d, "box", [0.32, 0.08, 0.16], [-0.2, 0.47, 0], "bark", [0, 0, 25]),
  scaledPart(d, "box", [0.32, 0.08, 0.16], [0.2, 0.47, 0], "bark", [0, 0, -25]),
];

/** R-24.7, rare: a satchel, a rounded bag with a front flap, a buckle and a carrying strap. */
const SATCHEL: readonly ModelPart[] = [
  scaledPart(d, "box", [1.4, 0.7, 0.7], [0, -0.05, 0], "drop.rare"),
  scaledPart(d, "cylinder", [0.7, 1.4, 0.7], [0, -0.4, 0], "drop.rare", AXIS_X),
  scaledPart(d, "box", [1.46, 0.1, 0.76], [0, 0.32, 0], "drop.rare"),
  scaledPart(d, "box", [1.1, 0.5, 0.08], [0, 0.1, 0.38], "drop.rare"),
  scaledPart(d, "box", [0.22, 0.22, 0.06], [0, -0.05, 0.43], "flower_gold"),
  scaledPart(d, "box", [0.1, 0.55, 0.12], [-0.6, 0.6, 0], "bark"),
  scaledPart(d, "box", [0.1, 0.55, 0.12], [0.6, 0.6, 0], "bark"),
  scaledPart(d, "box", [1.3, 0.1, 0.12], [0, 0.88, 0], "bark"),
];

/** R-24.7, epic: a banded chest, a flat-lidded chest with two metal bands and a lock plate. */
const BANDED_CHEST: readonly ModelPart[] = [
  scaledPart(d, "box", [1.5, 0.8, 1.0], [0, -0.2, 0], "drop.epic"),
  scaledPart(d, "box", [1.56, 0.36, 1.06], [0, 0.38, 0], "drop.epic"),
  scaledPart(d, "box", [0.14, 1.22, 1.12], [-0.45, 0, 0], "stone"),
  scaledPart(d, "box", [0.14, 1.22, 1.12], [0.45, 0, 0], "stone"),
  scaledPart(d, "box", [1.6, 0.06, 1.1], [0, 0.2, 0], "stone"),
  scaledPart(d, "box", [0.26, 0.3, 0.08], [0, 0.2, 0.54], "ink"),
];

/** R-24.7, ultimate: an ornate chest, a domed lid with two bands, eight corner caps and a jewel. */
const ORNATE_CHEST: readonly ModelPart[] = [
  scaledPart(d, "box", [1.6, 0.9, 1.1], [0, -0.25, 0], "drop.ultimate"),
  scaledPart(d, "cylinder", [1.1, 1.6, 1.1], [0, 0.2, 0], "drop.ultimate", AXIS_X, 10),
  scaledPart(d, "cylinder", [1.18, 0.12, 1.18], [-0.5, 0.2, 0], "stone", AXIS_X, 10),
  scaledPart(d, "cylinder", [1.18, 0.12, 1.18], [0.5, 0.2, 0], "stone", AXIS_X, 10),
  ...[-1, 1].flatMap((x) =>
    [-1, 1].flatMap((z) =>
      [-0.64, 0.2].map((y) =>
        scaledPart(d, "box", [0.22, 0.22, 0.22], [x * 0.76, y, z * 0.51], "stone"),
      ),
    ),
  ),
  scaledPart(d, "octahedron", [0.28, 0.34, 0.16], [0, 0.18, 0.62], "demon_glow"),
];

function recipe(meshKind: MeshKindId, id: string, parts: readonly ModelPart[]): ModelRecipe {
  return { meshKind, id, parts, outline: "none", anim: bobOnly(0) };
}

/** The loot recipes, lane-bound, in lane order. */
export const LOOT_RECIPES: readonly ModelRecipe[] = [
  recipe(MESH_KIND.LOOT_GEAR_COMMON, "loot_gear_common", PARCEL),
  recipe(MESH_KIND.LOOT_GEAR_RARE, "loot_gear_rare", SATCHEL),
  recipe(MESH_KIND.LOOT_GEAR_EPIC, "loot_gear_epic", BANDED_CHEST),
  recipe(MESH_KIND.LOOT_GEAR_ULTIMATE, "loot_gear_ultimate", ORNATE_CHEST),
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
