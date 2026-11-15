/**
 * `render/models/recipes/demons/finalboss-rootheart` — Heartroot Archfiend (`16` §12.3): a
 * crowned archfiend around a glowing root-heart. The crown ring and the root coils are
 * tori turned about X to lie flat (the coils tilt 20° either way).
 */

import { MESH_KIND } from "@/core/contracts";
import type { ModelPart, ModelRecipe } from "../../types";
import { DEMON_DIMS } from "./dims";
import { SPIKE_SEGMENTS, detail, eyes, ofH, pair, part, twin, withSegments } from "./part";

const d = DEMON_DIMS.finalboss_rootheart;

/** `[sin, cos]` of the six crown-horn angles, 60° apart, written out so no trigonometry runs. */
const CROWN_RING: readonly (readonly [number, number])[] = [
  [0, 1],
  [0.866, 0.5],
  [0.866, -0.5],
  [0, -1],
  [-0.866, -0.5],
  [-0.866, 0.5],
];

/**
 * The three root coils: `[tiltDeg, diameter ×W, offsetY ×H]`. The flat coil rings the whole
 * footprint, so the model reaches the collider's depth; the two tilted coils are smaller and
 * sit higher so their low edge clears the ground.
 */
const COILS: readonly (readonly [number, number, number])[] = [
  [90, 1.05, 0.1],
  [70, 0.7, 0.16],
  [110, 0.7, 0.16],
];

/** Three talons per hand, side by side, pointing forward. */
const TALON_X: readonly number[] = [0.54, 0.62, 0.7];

export const FINALBOSS_ROOTHEART_RECIPE: ModelRecipe = {
  meshKind: MESH_KIND.BOSS_FINAL,
  id: "finalboss_rootheart",
  parts: [
    part(d, "sphere", [0.95, 0.4, 0.85], [0, 0.38, 0], "boss_dark"),
    part(d, "icosahedron", [0.34, 0.14, 0.3], [0, 0.42, 0.4], "boss_glow"),
    part(d, "sphere", [0.66, 0.26, 0.62], [0, 0.78, 0.1], "boss_main"),
    ...withSegments(
      CROWN_RING.map(([s, c]): ModelPart =>
        part(d, "cone", [0.1, 0.3, 0.1], [0.28 * s, 0.96, 0.1 + 0.28 * c], "demon_horn"),
      ),
      SPIKE_SEGMENTS,
    ),
    part(d, "torus", [0.62, 0.62, ofH(d, 0.08)], [0, 0.94, 0.1], "elite_gold", [90, 0, 0]),
    ...eyes(d, [0.14, 0.08, 0.08], [0.17, 0.8, 0.42], "boss_glow"),
    ...pair(d, "wedge", [0.8, 0.5, 0.08], [0.8, 0.62, -0.3], "boss_main"),
    ...withSegments(
      pair(d, "cone", [0.2, 0.36, 0.2], [0.58, 0.64, 0], "boss_dark"),
      SPIKE_SEGMENTS,
    ),
    ...pair(d, "capsule", [0.26, 0.34, 0.26], [0.58, 0.4, 0.15], "boss_main"),
    ...pair(d, "octahedron", [0.3, 0.22, 0.3], [0.62, 0.2, 0.25], "boss_glow"),
    ...pair(d, "box", [0.32, 0.2, 0.42], [0.24, 0.1, 0], "boss_dark"),
    ...COILS.map(([tilt, dia, y]): ModelPart =>
      part(d, "torus", [dia, dia, ofH(d, 0.06)], [0, y, 0], "leaf_dark", [tilt, 0, 0]),
    ),
    ...pair(d, "wedge", [0.5, 0.34, 0.06], [0.62, 0.58, -0.36], "boss_dark"),
    ...detail(
      withSegments(
        [
          part(d, "torus", [0.44, 0.19, 0.03], [0, 0.42, 0.45], "boss_glow"),
          ...TALON_X.flatMap((x) =>
            twin(d, "cone", [0.05, 0.1, 0.05], [x, 0.14, 0.42], "demon_horn", [90, 0, 0]),
          ),
          ...twin(d, "cone", [0.05, 0.1, 0.05], [0.1, 0.69, 0.4], "demon_horn", [180, 0, 0]),
          ...pair(d, "cone", [0.1, 0.2, 0.1], [0.36, 0.08, 0.2], "leaf_dark", 70),
        ],
        SPIKE_SEGMENTS,
      ),
    ),
    ...detail([
      part(d, "octahedron", [0.07, 0.07, 0.07], [0, 0.94, 0.42], "boss_glow"),
      ...pair(d, "octahedron", [0.07, 0.07, 0.07], [0.2, 0.94, 0.34], "boss_glow"),
    ]),
  ],
  outline: "boss",
  anim: { bobHz: 0.5, squash: 0.3, cyclesPerM: 0.22, lean: 0.25, waddle: 1.0 },
};
