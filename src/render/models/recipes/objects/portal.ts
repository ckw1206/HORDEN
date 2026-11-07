/**
 * `render/models/recipes/objects/portal` — the stage portal (`16` §12.4).
 *
 * A standing torus ring on a stone base, flanked by two crystal pillars, with a face disc
 * inside the ring. The renderer scales the disc by the charge fraction (`07` §9.4); the
 * recipe holds it at full size. The ring faces `+Z`.
 */

import type { ModelPart } from "../../types";
import type { UnlanedRecipe } from "./unlaned";
import { bobOnly } from "./dims";

/** `16` §5.1 `OBJ_PORTAL_RADIUS_M`: the ring's centre-line radius, in metres. */
export const OBJ_PORTAL_RADIUS_M = 1.2;

const TUBE_M = 0.18;
const BASE_HEIGHT_M = 0.3;
const RING_SEGMENTS = 12;

/** `16` §5.1 `OBJ_PORTAL_HEIGHT_M`: ground to the top of the ring, in metres. */
export const OBJ_PORTAL_HEIGHT_M = BASE_HEIGHT_M + 2 * OBJ_PORTAL_RADIUS_M + TUBE_M / 2;

const ringCentreY = BASE_HEIGHT_M + OBJ_PORTAL_RADIUS_M;
const ringOuterM = 2 * OBJ_PORTAL_RADIUS_M + TUBE_M;
const pillarOffsetX = OBJ_PORTAL_RADIUS_M + 0.55;

const parts: readonly ModelPart[] = [
  {
    shape: "cylinder",
    size: [ringOuterM + 0.6, BASE_HEIGHT_M, ringOuterM + 0.6],
    offset: [0, BASE_HEIGHT_M / 2, 0],
    color: "stone",
    segments: RING_SEGMENTS,
  },
  {
    shape: "torus",
    size: [ringOuterM, ringOuterM, TUBE_M],
    offset: [0, ringCentreY, 0],
    color: "sanctum_light",
    segments: RING_SEGMENTS,
  },
  {
    shape: "cylinder",
    size: [2 * OBJ_PORTAL_RADIUS_M, 0.04, 2 * OBJ_PORTAL_RADIUS_M],
    offset: [0, ringCentreY, 0],
    rotationDeg: [90, 0, 0],
    color: "sky_horizon",
    segments: RING_SEGMENTS,
  },
  {
    shape: "octahedron",
    size: [0.5, 1.6, 0.5],
    offset: [pillarOffsetX, BASE_HEIGHT_M + 0.8, 0],
    color: "sanctum_mid",
  },
  {
    shape: "octahedron",
    size: [0.5, 1.6, 0.5],
    offset: [-pillarOffsetX, BASE_HEIGHT_M + 0.8, 0],
    color: "sanctum_mid",
  },
];

/** The `portal` recipe: an individual mesh, outlined (`09` §3.1). */
export const PORTAL: UnlanedRecipe = {
  id: "portal",
  parts,
  outline: "unit",
  anim: bobOnly(0),
};
