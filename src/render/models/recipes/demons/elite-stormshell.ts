/**
 * `render/models/recipes/demons/elite-stormshell` — Thunderhorn (`16` §12.3): a shelled
 * demon crowned with lightning, authored against the elite capsule until the record
 * resolves its own (`16` §4.3).
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelRecipe } from "../../types";
import { DEMON_DIMS } from "./dims";
import { eyes, ofH, pair, part } from "./part";

const d = DEMON_DIMS.elite_stormshell;

export const ELITE_STORMSHELL_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.ELITE_STORMSHELL,
  id: "elite_stormshell",
  parts: [
    part(d, "sphere", [1.3, 0.6, 1.3], [0, 0.4, 0], "demon_tank"),
    ...pair(d, "cone", [0.28, 0.26, 0.28], [0.4, 0.66, -0.2], "stone"),
    ...pair(d, "cone", [0.28, 0.26, 0.28], [0.3, 0.62, 0.3], "stone"),
    part(d, "sphere", [0.85, 0.3, 0.8], [0, 0.84, 0.3], "demon_tank"),
    ...pair(d, "cone", [0.2, 0.4, 0.2], [0.38, 1.06, 0.3], "demon_horn", 30),
    ...pair(d, "octahedron", [0.14, 0.14, 0.14], [0.52, 1.28, 0.3], "lightning"),
    part(d, "octahedron", [0.12, 0.2, 0.12], [0, 1.12, 0.3], "lightning"),
    ...pair(d, "octahedron", [0.12, 0.2, 0.12], [0.2, 1.08, 0.3], "lightning"),
    ...eyes(d, [0.16, 0.1, 0.1], [0.22, 0.86, 0.66], "lightning"),
    ...pair(d, "sphere", [0.34, 0.1, 0.4], [0.3, 0.05, 0.05], "demon_tank"),
    part(d, "torus", [1.32, 1.32, ofH(d, 0.06)], [0, 0.22, 0], "elite_gold", [90, 0, 0]),
    part(d, "cone", [0.18, 0.36, 0.18], [0, 0.24, -0.62], "stone", [-70, 0, 0]),
    part(d, "octahedron", [0.12, 0.18, 0.12], [0, 0.3, -0.86], "lightning"),
  ],
  outline: "unit",
  anim: { bobHz: 0.9, squash: 0.6, cyclesPerM: 0.4, lean: 0.5, waddle: 1.3 },
};
