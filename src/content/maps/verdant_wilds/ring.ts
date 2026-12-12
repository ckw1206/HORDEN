/**
 * `content/maps/verdant_wilds/ring` — the authored geometry of the bigger main arenas'
 * outer band (240 m, `docs/design/24-terrain-maps.md`): boulders, stone ridges, deep ponds,
 * shallow margins and the extra spawn anchors. The old 140 m arena's content sits unchanged in the
 * middle; this band is the new ground beyond it. L1, data only.
 *
 * A deep pond is a `pond_*` obstacle: it stops movement but lets sight and shots through, so the
 * validator exempts the `pond_` prefix from the "blocking obstacle blocks sight" rule.
 */

import type { ObstacleDef, Vec3, WaterDef } from "./types";

/** Id prefix of a deep pond's obstacle. */
export const POND_ID_PREFIX = "pond_";

const rock = (id: string, x: number, z: number, half: number, h: number): ObstacleDef => ({
  id,
  aabb: { minX: x - half, maxX: x + half, minY: 0, maxY: h, minZ: z - half, maxZ: z + half },
  blocksLineOfSight: true,
  blocksProjectiles: true,
  blocksMovement: true,
});

const ridge = (
  id: string,
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
): ObstacleDef => ({
  id,
  aabb: { minX, maxX, minY: 0, maxY: 2.8, minZ, maxZ },
  blocksLineOfSight: true,
  blocksProjectiles: true,
  blocksMovement: true,
});

interface PondRect {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

const pond = (id: string, r: PondRect): ObstacleDef => ({
  id: `${POND_ID_PREFIX}${id}`,
  aabb: { minX: r.minX, maxX: r.maxX, minY: 0, maxY: 0.5, minZ: r.minZ, maxZ: r.maxZ },
  blocksLineOfSight: false,
  blocksProjectiles: false,
  blocksMovement: true,
});

const SHORE_M = 3;

/** The deep pond and its shallow margin as water bodies. */
function waterOf(id: string, r: PondRect): readonly WaterDef[] {
  return [
    { id: `${id}_deep`, ...r, levelM: 0.1, deep: true },
    {
      id: `${id}_shallow`,
      minX: r.minX - SHORE_M,
      maxX: r.maxX + SHORE_M,
      minZ: r.minZ - SHORE_M,
      maxZ: r.maxZ + SHORE_M,
      levelM: 0.05,
      deep: false,
    },
  ];
}

const OUTER_PONDS: readonly PondRect[] = [
  { minX: -96, maxX: -80, minZ: 56, maxZ: 68 },
  { minX: 76, maxX: 94, minZ: -74, maxZ: -62 },
  { minX: -74, maxX: -64, minZ: -96, maxZ: -86 },
  { minX: 70, maxX: 84, minZ: 70, maxZ: 80 },
];

const DEEP_PONDS: readonly PondRect[] = [
  { minX: -100, maxX: -86, minZ: -50, maxZ: -38 },
  { minX: 84, maxX: 98, minZ: 50, maxZ: 62 },
  { minX: -20, maxX: -8, minZ: 90, maxZ: 100 },
];

export const OUTER_RING_OBSTACLES: readonly ObstacleDef[] = [
  rock("rock_outer_15", -102, -40, 3, 2.2),
  rock("rock_outer_16", -98, 22, 3, 2.2),
  rock("rock_outer_17", -108, 96, 3, 2.2),
  rock("rock_outer_18", -50, 104, 3, 2.2),
  rock("rock_outer_19", 6, 100, 3, 2.2),
  rock("rock_outer_20", 52, 100, 3, 2.2),
  rock("rock_outer_21", 104, 98, 3, 2.2),
  rock("rock_outer_22", 106, 30, 3, 2.2),
  rock("rock_outer_23", 98, -26, 3, 2.2),
  rock("rock_outer_24", 104, -100, 3, 2.2),
  rock("rock_outer_25", 36, -104, 3, 2.2),
  rock("rock_outer_26", -20, -102, 3, 2.2),
  rock("rock_outer_27", -104, -102, 3, 2.2),
  rock("rock_outer_28", -80, -60, 3, 2.2),
  ridge("rock_outer_29", -34, -8, 78, 82),
  ridge("rock_outer_30", 66, 92, 36, 40),
  ridge("rock_outer_31", -106, -80, -22, -18),
  ridge("rock_outer_32", 62, 66, -50, -26),
  ...OUTER_PONDS.map((r, i) => pond(`outer_${i + 1}`, r)),
];

export const OUTER_RING_WATER: readonly WaterDef[] = OUTER_PONDS.flatMap((r, i) =>
  waterOf(`outer_${i + 1}`, r),
);

export const OUTER_RING_ANCHORS: readonly Vec3[] = [
  { x: -90, y: 0, z: -90 },
  { x: 90, y: 0, z: -90 },
  { x: -90, y: 0, z: 90 },
  { x: 90, y: 0, z: 90 },
  { x: 0, y: 0, z: -92 },
  { x: 0, y: 0, z: 92 },
  { x: -92, y: 0, z: 0 },
  { x: 92, y: 0, z: 0 },
];

export const DEEP_RING_OBSTACLES: readonly ObstacleDef[] = [
  rock("rock_deep_ring_01", -104, 40, 3, 2.2),
  rock("rock_deep_ring_02", -100, 100, 3, 2.2),
  rock("rock_deep_ring_03", -40, 104, 3, 2.2),
  rock("rock_deep_ring_04", 40, 102, 3, 2.2),
  rock("rock_deep_ring_05", 104, 96, 3, 2.2),
  rock("rock_deep_ring_06", 106, 10, 3, 2.2),
  rock("rock_deep_ring_07", 100, -50, 3, 2.2),
  rock("rock_deep_ring_08", 96, -100, 3, 2.2),
  rock("rock_deep_ring_09", 30, -104, 3, 2.2),
  rock("rock_deep_ring_10", -40, -104, 3, 2.2),
  rock("rock_deep_ring_11", -104, -96, 3, 2.2),
  rock("rock_deep_ring_12", -106, -8, 3, 2.2),
  ridge("rock_deep_ring_13", 66, 90, -20, -16),
  ridge("rock_deep_ring_14", -80, -56, 30, 34),
  ridge("rock_deep_ring_15", 20, 44, 82, 86),
  ...DEEP_PONDS.map((r, i) => pond(`deep_${i + 1}`, r)),
];

export const DEEP_RING_WATER: readonly WaterDef[] = DEEP_PONDS.flatMap((r, i) =>
  waterOf(`deep_${i + 1}`, r),
);

export const DEEP_RING_ANCHORS: readonly Vec3[] = [
  { x: -90, y: 0, z: -80 },
  { x: 88, y: 0, z: -78 },
  { x: -88, y: 0, z: 80 },
  { x: 90, y: 0, z: 84 },
  { x: 0, y: 0, z: -92 },
  { x: 8, y: 0, z: 70 },
  { x: -94, y: 0, z: 10 },
  { x: 94, y: 0, z: -4 },
];
