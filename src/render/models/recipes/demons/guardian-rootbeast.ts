/**
 * `render/models/recipes/demons/guardian-rootbeast` — Briar Duke (`16` §12.3): a thorned
 * forest fiend. The renderer tints the instance by boss phase (`09` §3.1), so there is
 * one mesh. The vine belt is a torus turned 90° about X to lie flat.
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelPart, ModelRecipe } from "../../types";
import { DEMON_DIMS } from "./dims";
import { SPIKE_SEGMENTS, detail, eyes, ofH, pair, part, twin, withSegments } from "./part";

const d = DEMON_DIMS.guardian_rootbeast;

const BACK_THORNS: readonly (readonly [number, number, number])[] = [
  [0, 0.76, -0.4],
  [0.3, 0.64, -0.4],
  [-0.3, 0.64, -0.4],
  [0.5, 0.5, -0.3],
  [-0.5, 0.5, -0.3],
];

/** Three talons per fist, side by side, pointing forward. */
const CLAW_X: readonly number[] = [0.58, 0.66, 0.74];

/** Roses on the vine belt, on its ellipse `(x / 0.5)² + (z / 0.45)² = 1`. */
const ROSES: readonly (readonly [number, number, number])[] = [
  [0.42, 0.3, 0.25],
  [-0.42, 0.3, 0.25],
  [0.3, 0.3, -0.36],
  [-0.3, 0.3, -0.36],
];

export const GUARDIAN_ROOTBEAST_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.BOSS,
  id: "guardian_rootbeast",
  parts: [
    part(d, "sphere", [1.0, 0.42, 0.9], [0, 0.36, 0], "boss_main"),
    part(d, "sphere", [0.72, 0.3, 0.66], [0, 0.76, 0.12], "boss_main"),
    part(d, "box", [0.7, 0.06, 0.2], [0, 0.82, 0.4], "boss_dark"),
    ...pair(d, "cone", [0.1, 0.26, 0.1], [0.18, 1.0, 0], "boss_dark", 25),
    ...pair(d, "cone", [0.1, 0.26, 0.1], [0.34, 0.96, 0], "boss_dark", 25),
    ...pair(d, "cone", [0.12, 0.2, 0.12], [0.3, 0.94, 0.1], "demon_horn"),
    ...eyes(d, [0.14, 0.08, 0.08], [0.18, 0.8, 0.46], "boss_glow"),
    ...pair(d, "capsule", [0.28, 0.34, 0.28], [0.62, 0.42, 0.15], "boss_main"),
    ...pair(d, "sphere", [0.34, 0.24, 0.34], [0.66, 0.22, 0.25], "boss_dark"),
    ...pair(d, "box", [0.34, 0.2, 0.44], [0.26, 0.1, 0], "boss_dark"),
    ...BACK_THORNS.map((o): ModelPart => part(d, "cone", [0.22, 0.32, 0.22], o, "boss_dark")),
    part(d, "icosahedron", [0.22, 0.1, 0.22], [0, 0.4, 0.42], "boss_glow"),
    part(d, "torus", [1.0, 0.9, ofH(d, 0.1)], [0, 0.28, 0], "leaf_dark", [90, 0, 0]),
    ...detail(
      withSegments(
        [
          ...pair(d, "cone", [0.06, 0.14, 0.06], [0.14, 0.74, 0.42], "demon_horn"),
          ...pair(d, "cone", [0.06, 0.14, 0.06], [0.26, 1.1, 0], "boss_dark", 50),
          ...pair(d, "cone", [0.06, 0.14, 0.06], [0.44, 1.04, 0], "boss_dark", 55),
          ...pair(d, "cone", [0.14, 0.2, 0.14], [0.36, 0.66, 0.02], "leaf_light", 70),
          ...pair(d, "cone", [0.14, 0.2, 0.14], [0.3, 0.64, -0.2], "leaf_dark", 50),
          part(d, "cone", [0.14, 0.2, 0.14], [0, 0.68, -0.26], "leaf_light", [-60, 0, 0]),
          ...CLAW_X.flatMap((x) =>
            twin(d, "cone", [0.06, 0.12, 0.06], [x, 0.18, 0.44], "demon_horn", [90, 0, 0]),
          ),
          part(d, "cone", [0.12, 0.3, 0.12], [0, 0.22, -0.5], "boss_main", [-60, 0, 0]),
        ],
        SPIKE_SEGMENTS,
      ),
    ),
    ...detail(
      ROSES.map((o): ModelPart => part(d, "octahedron", [0.08, 0.06, 0.08], o, "flower_pink")),
    ),
  ],
  outline: "boss",
  anim: { bobHz: 0.6, squash: 0.4, cyclesPerM: 0.25, lean: 0.3, waddle: 1.2 },
};
