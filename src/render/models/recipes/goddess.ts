/**
 * `render/models/recipes/goddess` — Solenne, the Hearthwarden (索蘭, 爐火守護者), the goddess of
 * Vigil of Solenne (D-682).
 *
 * A segmented, un-skinned figure: a body on a low stone dais, a cloak of three panels, a halo of five
 * shards on a thin ring and a flame orb above one raised palm. The segments are separate geometries
 * so the actor can sway the cloak, spin the halo and pulse the orb with no skeleton (the rigging
 * failure of the modular-heroes attempt is not repeated). Texture-free: vertex colours from the
 * palette, toon shading and the ink outline of the "Inked Storybook Low-Poly" style.
 *
 * Original design: a robed figure on a low dais (0.45 m), lantern-crown halo, long sectioned cloak,
 * palm raised, +Z forward, pivot bottom-centre, one unit = one metre. The parts are authored at a
 * 1.75 m figure and drawn at {@link SOLENNE_MODEL}'s `figureScale` about the dais top, so she stands
 * about 2.5 times a hero's height and reads as the arena's landmark; the dais keeps its authored size,
 * because monsters close in on her at the sim's reach (`GODDESS.radiusM` plus their own range), just
 * past its edge.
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

/** Robe, torso, head, hood, arms, sash. Rigid. Drawn at `figureScale` about the dais top. */
export const SOLENNE_BODY_PARTS: readonly ModelPart[] = [
  // The robe, a tall cone that flares at the hem.
  {
    shape: "cone",
    size: [1.7, 1.15, 1.7],
    offset: [0, DAIS_H + 0.58, 0],
    color: "sanctum_light",
    segments: 14,
  },
  {
    shape: "cylinder",
    size: [1.5, 0.12, 1.5],
    offset: [0, DAIS_H + 0.08, 0],
    color: "flower_gold",
    segments: 14,
  },
  // Torso and sash.
  {
    shape: "capsule",
    size: [0.62, 0.78, 0.5],
    offset: [0, DAIS_H + 1.4, 0],
    color: "sanctum_light",
    segments: 10,
  },
  {
    shape: "cylinder",
    size: [0.68, 0.14, 0.56],
    offset: [0, DAIS_H + 1.12, 0],
    color: "flower_gold",
    segments: 10,
  },
  // Shoulders and the two arms: the left rests, the right is raised, palm up.
  {
    shape: "sphere",
    size: [0.34, 0.3, 0.34],
    offset: [-0.38, DAIS_H + 1.68, 0],
    color: "sanctum_mid",
    segments: 8,
  },
  {
    shape: "sphere",
    size: [0.34, 0.3, 0.34],
    offset: [0.38, DAIS_H + 1.68, 0],
    color: "sanctum_mid",
    segments: 8,
  },
  {
    shape: "capsule",
    size: [0.2, 0.62, 0.2],
    offset: [-0.46, DAIS_H + 1.3, 0.06],
    rotationDeg: [8, 0, 6],
    color: "sanctum_light",
    segments: 8,
  },
  {
    shape: "capsule",
    size: [0.2, 0.62, 0.2],
    offset: [0.55, DAIS_H + 1.78, 0.28],
    rotationDeg: [-70, 0, -10],
    color: "sanctum_light",
    segments: 8,
  },
  {
    shape: "sphere",
    size: [0.2, 0.18, 0.2],
    offset: [0.58, DAIS_H + 1.9, 0.6],
    color: "hero_warrior_skin",
    segments: 8,
  },
  {
    shape: "sphere",
    size: [0.18, 0.16, 0.18],
    offset: [-0.5, DAIS_H + 1.0, 0.1],
    color: "hero_warrior_skin",
    segments: 8,
  },
  // Head, face plane and the hood that frames it.
  {
    shape: "sphere",
    size: [0.42, 0.48, 0.42],
    offset: [0, DAIS_H + 1.98, 0],
    color: "hero_warrior_skin",
    segments: 12,
  },
  {
    shape: "sphere",
    size: [0.5, 0.52, 0.5],
    offset: [0, DAIS_H + 2.02, -0.06],
    color: "sanctum_mid",
    segments: 12,
  },
  {
    shape: "cone",
    size: [0.46, 0.38, 0.46],
    offset: [0, DAIS_H + 2.34, -0.05],
    color: "sanctum_mid",
    segments: 10,
  },
  {
    shape: "sphere",
    size: [0.07, 0.08, 0.05],
    offset: [-0.11, DAIS_H + 1.98, 0.2],
    color: "ink",
    segments: 6,
  },
  {
    shape: "sphere",
    size: [0.07, 0.08, 0.05],
    offset: [0.11, DAIS_H + 1.98, 0.2],
    color: "ink",
    segments: 6,
  },
];

/** Three cloak panels hanging behind her; the actor sways them out of phase. */
export const SOLENNE_CLOAK_PARTS: readonly (readonly ModelPart[])[] = [
  [
    {
      shape: "wedge",
      size: [0.8, 1.9, 0.14],
      offset: [0, DAIS_H + 1.0, -0.36],
      rotationDeg: [8, 0, 0],
      color: "sanctum_dark",
      segments: 4,
    },
  ],
  [
    {
      shape: "wedge",
      size: [0.7, 1.7, 0.12],
      offset: [-0.55, DAIS_H + 0.95, -0.28],
      rotationDeg: [6, 14, 6],
      color: "sanctum_mid",
      segments: 4,
    },
  ],
  [
    {
      shape: "wedge",
      size: [0.7, 1.7, 0.12],
      offset: [0.55, DAIS_H + 0.95, -0.28],
      rotationDeg: [6, -14, -6],
      color: "sanctum_mid",
      segments: 4,
    },
  ],
];

/** The halo: a thin ring and five lantern shards around it. Spun as one. */
export const SOLENNE_HALO_PARTS: readonly ModelPart[] = [
  {
    shape: "torus",
    size: [1.5, 1.5, 0.05],
    offset: [0, 0, 0],
    rotationDeg: [90, 0, 0],
    color: "flower_gold",
    segments: 20,
  },
  ...[0, 1, 2, 3, 4].map((k): ModelPart => {
    const a = (k / 5) * Math.PI * 2;
    return {
      shape: "octahedron",
      size: [0.22, 0.46, 0.22],
      offset: [Math.sin(a) * 0.75, 0, Math.cos(a) * 0.75],
      color: "flower_gold",
    };
  }),
];

/** The flame orb above her palm. */
export const SOLENNE_ORB_PARTS: readonly ModelPart[] = [
  { shape: "icosahedron", size: [0.34, 0.34, 0.34], offset: [0, 0, 0], color: "ember_flame" },
  {
    shape: "cone",
    size: [0.22, 0.4, 0.22],
    offset: [0, 0.3, 0],
    color: "ember_cream",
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
  /** Where the halo and the orb sit above the dais in the authored figure, metres: the actor positions them. */
  haloY: DAIS_H + 2.7,
  orbPos: [0.58, DAIS_H + 2.28, 0.6] as const,
  dais: { id: "solenne_dais", parts: SOLENNE_DAIS_PARTS },
  body: { id: "solenne_body", parts: SOLENNE_BODY_PARTS },
  cloak: SOLENNE_CLOAK_PARTS.map((parts, i) => ({ id: `solenne_cloak_${i}`, parts })),
  halo: { id: "solenne_halo", parts: SOLENNE_HALO_PARTS },
  orb: { id: "solenne_orb", parts: SOLENNE_ORB_PARTS },
} as const;
