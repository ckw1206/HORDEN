/**
 * `render/models/recipes/goddess` — Solenne, the Hearthwarden (索蘭, 爐火守護者), the goddess of
 * Vigil of Solenne (D-682).
 *
 * The figure is a rigged glTF model, `assets/models/goddess/solenne.glb` (D-698). This file holds
 * what is built in code around it: the low stone dais, and the blue orb her Dawnbolts leave
 * from until her model has loaded. One unit is one metre, +Z forward, pivot bottom-centre.
 * The figure and orb are drawn at {@link SOLENNE_MODEL}'s `figureScale` about the dais top;
 * the dais keeps its authored size, because monsters close in on her at the sim's reach.
 */

import type { ModelPart } from "../types";

const DAIS_H = 0.45;

/** The two-step stone dais under her. Drawn unscaled. */
export const SOLENNE_DAIS_PARTS: readonly ModelPart[] = [
  { shape: "cylinder", size: [4.6, 0.28, 4.6], offset: [0, 0.14, 0], color: "stone", segments: 16 },
  {
    shape: "cylinder",
    size: [3.4, 0.2, 3.4],
    offset: [0, 0.38, 0],
    color: "path_sand",
    segments: 16,
  },
];

/** The orb above her palm, in her effects' blue ramp (D-698). */
export const SOLENNE_ORB_PARTS: readonly ModelPart[] = [
  { shape: "icosahedron", size: [0.34, 0.34, 0.34], offset: [0, 0, 0], color: "water" },
  {
    shape: "cone",
    size: [0.22, 0.4, 0.22],
    offset: [0, 0.3, 0],
    color: "flower_white",
    segments: 8,
  },
];

export const SOLENNE_MODEL = {
  id: "solenne",
  /** Height of the dais top, metres: the figure stands, and is scaled about, here. */
  daisH: DAIS_H,
  /**
   * The figure's draw scale over its authored size (D-682, amended: the owner asked for two to
   * three times). Presentation only: the sim's reach and hit tests read `GODDESS.radiusM`, not this.
   */
  figureScale: 2.5,
  /** Where the orb sits above the dais in the authored figure, metres: the actor positions it. */
  orbPos: [0.58, DAIS_H + 2.28, 0.6] as const,
  dais: { id: "solenne_dais", parts: SOLENNE_DAIS_PARTS },
  /** The figure itself, a rigged model under `public/assets/models` (`tools/models/goddess.py`). */
  file: "goddess/solenne",
  orb: { id: "solenne_orb", parts: SOLENNE_ORB_PARTS },
} as const;
