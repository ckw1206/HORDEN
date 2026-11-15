/**
 * `render/models/recipes/demons/basic-crawler` — Gloomimp (`16` §12.3): a squat,
 * wide-grinning imp. {@link gloomimpParts} is shared with the Gloomlord, which grows the
 * same silhouette class.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelPart, ModelRecipe } from "../../types";
import { DEMON_DIMS, type Dims } from "./dims";
import { eyes, pair, part } from "./part";

/** The Gloomimp's parts at the given collider extents. */
export function gloomimpParts(d: Dims): ModelPart[] {
  return [
    part(d, "sphere", [1.15, 0.5, 1.0], [0, 0.28, 0], "demon_imp"),
    part(d, "sphere", [1.25, 0.48, 1.1], [0, 0.7, 0.05], "demon_imp"),
    part(d, "sphere", [0.7, 0.08, 0.3], [0, 0.58, 0.52], "ink"),
    ...pair(d, "cone", [0.16, 0.24, 0.16], [0.4, 0.96, 0], "demon_horn", 15),
    ...eyes(d, [0.2, 0.14, 0.12], [0.28, 0.74, 0.5]),
    ...pair(d, "sphere", [0.22, 0.2, 0.22], [0.62, 0.3, 0.15], "demon_imp"),
    ...pair(d, "sphere", [0.34, 0.1, 0.4], [0.3, 0.05, 0.1], "demon_imp"),
    part(d, "cone", [0.12, 0.35, 0.12], [0, 0.2, -0.55], "demon_imp", [-70, 0, 0]),
    part(d, "cone", [0.08, 0.08, 0.08], [0.14, 0.55, 0.6], "demon_horn", [180, 0, 0]),
    part(d, "cone", [0.08, 0.08, 0.08], [-0.14, 0.55, 0.6], "demon_horn", [180, 0, 0]),
    part(d, "sphere", [0.6, 0.24, 0.3], [0, 0.26, 0.36], "demon_horn"),
  ];
}

export const BASIC_CRAWLER_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ENEMY_BASIC,
  id: "basic_crawler",
  parts: gloomimpParts(DEMON_DIMS.basic_crawler),
  outline: "unit",
  anim: { bobHz: 1.6, squash: 1.1, cyclesPerM: 0.55, lean: 1.0, waddle: 1.0 },
};
