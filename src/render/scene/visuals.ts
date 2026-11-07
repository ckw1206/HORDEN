/**
 * `render/scene/visuals` — the mesh-kind → visual registry (`09` §3.1, `10` §8 R14).
 * L4, headless: data only, no three.js, so completeness is unit-testable.
 *
 * The snapshot's `meshKind` lane picks a row of {@link VISUALS}. Adding a kind is one
 * entry in {@link MESH_KIND} and one in the table below; the type of the table makes a
 * missing entry a compile error, and nothing else branches on the kind. A lane the table
 * does not define draws as kind 0, the small "unspecified" mark, so a producer error is
 * visible rather than disguised as an archetype (`AGENTS.md` §5).
 *
 * Geometry here is original primitive placeholder art (`09` §10.6, `16` §5.3). Each
 * shape reads at a distance by silhouette alone (`09` §10.2): sphere, drum, block,
 * spire, wedge, gem, faceted ball. Dimensions are the drawn extent in metres and stay at
 * least as large as the collision shape they stand for (`09` §3.4).
 */

import { srgbToLinear } from "./palette";
import {
  ENEMY_INSTANCE_CAPACITY,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
} from "./scene-config";

/** The mesh-kind lane values the renderer knows (the snapshot's `meshKind` lane). */
export const MESH_KIND = {
  /** Also the fallback for a lane the table does not define. */
  UNSPECIFIED_OR_PROJECTILE: 0,
  ENEMY_BASIC: 1,
  ENEMY_ELITE: 2,
  BOSS: 3,
  PLAYER: 4,
  XP_ORB: 5,
  HEAL_GLOBE: 6,
} as const;

/** One defined mesh-kind lane value. */
export type MeshKindId = (typeof MESH_KIND)[keyof typeof MESH_KIND];

/** The unit shapes `shapes.ts` can build. */
export type ShapeKey =
  "sphere" | "box" | "cylinder" | "cone" | "prism" | "octahedron" | "icosahedron";

/** Where a row's colour comes from. */
export type ColorSource =
  | { readonly mode: "tint" }
  | { readonly mode: "fixed"; readonly srgb: readonly [number, number, number] };

/** One kind's visual. */
export interface VisualSpec {
  /** The lane value this row answers to. */
  readonly meshKind: MeshKindId;
  /** A stable name, for diagnostics. */
  readonly id: string;
  readonly shape: ShapeKey;
  /** Half-extent across local X, metres. */
  readonly halfX: number;
  /** Drawn height above the ground, metres. */
  readonly height: number;
  /** Half-extent along local Z (forward), metres. */
  readonly halfZ: number;
  /** Instance slots in this kind's pool, from the cap rule that bounds the kind. */
  readonly capacity: number;
  /** Lit by the scene lights when true; flat unlit emissive-style colour when false. */
  readonly lit: boolean;
  readonly color: ColorSource;
}

type VisualRow = Omit<VisualSpec, "meshKind">;

/** One entry per defined kind; the `Record` type makes an omission a compile error. */
const TABLE: Readonly<Record<MeshKindId, VisualRow>> = {
  [MESH_KIND.UNSPECIFIED_OR_PROJECTILE]: {
    id: "projectile",
    shape: "sphere",
    halfX: 0.2,
    height: 0.4,
    halfZ: 0.2,
    capacity: PROJECTILE_INSTANCE_CAPACITY, // R-11.14 MAX_PROJECTILES_ALIVE
    lit: false,
    color: { mode: "tint" },
  },
  [MESH_KIND.ENEMY_BASIC]: {
    id: "enemy-basic",
    shape: "cylinder",
    halfX: 0.5,
    height: 1.3,
    halfZ: 0.5,
    capacity: ENEMY_INSTANCE_CAPACITY, // R-11.14 POOL_ENEMY_CAPACITY
    lit: true,
    color: { mode: "tint" },
  },
  [MESH_KIND.ENEMY_ELITE]: {
    id: "enemy-elite",
    shape: "box",
    halfX: 0.7,
    height: 1.7,
    halfZ: 0.7,
    capacity: ENEMY_INSTANCE_CAPACITY,
    lit: true,
    color: { mode: "tint" },
  },
  [MESH_KIND.BOSS]: {
    id: "boss",
    shape: "cone",
    halfX: 1.6,
    height: 3.0,
    halfZ: 1.6,
    capacity: ENEMY_INSTANCE_CAPACITY, // a materialised boss takes an Enemy row (R-11.14)
    lit: true,
    color: { mode: "tint" },
  },
  [MESH_KIND.PLAYER]: {
    id: "player",
    shape: "prism",
    halfX: 0.5,
    height: 1.8,
    halfZ: 0.5,
    capacity: PLAYER_INSTANCE_CAPACITY, // 09 §3.1: one per run
    lit: true,
    color: { mode: "fixed", srgb: [0.95, 0.93, 0.85] },
  },
  [MESH_KIND.XP_ORB]: {
    id: "xp-orb",
    shape: "octahedron",
    halfX: 0.2,
    height: 0.4,
    halfZ: 0.2,
    capacity: POOL_ORB_CAPACITY, // 13 §5.5
    lit: false,
    color: { mode: "fixed", srgb: [0.35, 0.85, 0.95] },
  },
  [MESH_KIND.HEAL_GLOBE]: {
    id: "heal-globe",
    shape: "icosahedron",
    halfX: 0.3,
    height: 0.6,
    halfZ: 0.3,
    capacity: POOL_ORB_CAPACITY,
    lit: false,
    color: { mode: "fixed", srgb: [0.55, 0.95, 0.55] },
  },
};

/** The defined lane values, ascending. Index in {@link VISUALS} equals the lane value. */
export const MESH_KIND_IDS: readonly MeshKindId[] = [0, 1, 2, 3, 4, 5, 6];

/** The registry, indexed by `meshKind` lane value. */
export const VISUALS: readonly VisualSpec[] = MESH_KIND_IDS.map((meshKind) => ({
  meshKind,
  ...TABLE[meshKind],
}));

/** How many kinds are defined. */
export const MESH_KIND_COUNT = VISUALS.length;

/**
 * The registry index for a `meshKind` lane value. A lane that is not a defined whole
 * number is kind 0.
 */
export function visualIndexForMeshKind(meshKind: number): number {
  if (Number.isInteger(meshKind) && meshKind >= 0 && meshKind < MESH_KIND_COUNT) return meshKind;
  return MESH_KIND.UNSPECIFIED_OR_PROJECTILE;
}

/** A fixed colour in linear light, or `null` when the kind takes the row's tint. */
export function fixedLinearColor(visual: VisualSpec): readonly [number, number, number] | null {
  if (visual.color.mode !== "fixed") return null;
  const [r, g, b] = visual.color.srgb;
  return [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
}
