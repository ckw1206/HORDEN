/**
 * `render/materials/registry` — the material registry (`09` §10.13). L4, headless, data only.
 *
 * One row per material id. A row names the detail pattern it samples (or none), how many
 * metres one tile of the pattern spans, how far the pattern moves brightness either side of
 * the palette colour, and how much of its own colour the surface emits. Adding a material is
 * one row here; a binding point (`render/scene/material-binding`) picks rows by id.
 */

import type { DetailPattern } from "./textures";

/** Every material id, in registry order. */
export const MATERIAL_IDS = [
  "terrain.meadow",
  "terrain.grove",
  "terrain.sanctum",
  "terrain.ashfield",
  "terrain.basalt",
  "terrain.cinder",
  "world.obstacle",
  "world.prop",
  "creature.player",
  "creature.enemy",
  "pickup.orb",
  "vfx.projectile",
] as const;
export type MaterialId = (typeof MATERIAL_IDS)[number];

/** One material's definition. */
export interface MaterialDef {
  /** The detail texture sampled, or `null` for a flat surface. */
  readonly pattern: DetailPattern | null;
  /** Metres one tile of the pattern spans in object space. */
  readonly tileM: number;
  /** The brightness swing either side of 1, in `[0, 1)`; texel 0.5 leaves the colour as it is. */
  readonly strength: number;
  /** Share of the surface's own colour added as emission, `[0, 1]`; 0 for a surface that does not glow. */
  readonly glow: number;
}

/** The registry. Values are presentation tunables (`09` §10.13), not rulebook numbers. */
export const MATERIAL_DEFS: Readonly<Record<MaterialId, MaterialDef>> = {
  "terrain.meadow": { pattern: "blades", tileM: 1.6, strength: 0.16, glow: 0 },
  "terrain.grove": { pattern: "mottle", tileM: 3.0, strength: 0.2, glow: 0 },
  "terrain.sanctum": { pattern: "cells", tileM: 2.4, strength: 0.22, glow: 0 },
  "terrain.ashfield": { pattern: "mottle", tileM: 2.6, strength: 0.18, glow: 0 },
  "terrain.basalt": { pattern: "cells", tileM: 2.0, strength: 0.2, glow: 0 },
  "terrain.cinder": { pattern: "grain", tileM: 1.8, strength: 0.22, glow: 0.05 },
  "world.obstacle": { pattern: "grain", tileM: 1.2, strength: 0.14, glow: 0 },
  "world.prop": { pattern: "grain", tileM: 0.7, strength: 0.12, glow: 0 },
  "creature.player": { pattern: "speckle", tileM: 0.45, strength: 0.08, glow: 0 },
  "creature.enemy": { pattern: "cells", tileM: 0.5, strength: 0.12, glow: 0 },
  "pickup.orb": { pattern: "speckle", tileM: 0.25, strength: 0.1, glow: 0.35 },
  "vfx.projectile": { pattern: null, tileM: 1, strength: 0, glow: 0.6 },
};
