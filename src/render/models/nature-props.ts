/**
 * `render/models/nature-props` — the imported decorative props of each map (`23` §11, `R-27.8`).
 * L4, headless: data only.
 *
 * One committed `.glb` per prop (`public/assets/models/props`, built by
 * `tools/models/props/nature.py` from the CC0 Kenney Nature Kit). A map's list is the set that
 * map scatters; a map with no entry keeps the code-built props. `triangles` is the file's own
 * count, which `tests/unit/render/models/nature-props-glb.test.ts` checks against the bytes.
 * Props are render-only: nothing here reaches the sim (`R-2.12`).
 */

/** One prop kind of a map: one `InstancedMesh` (plus one outline hull when `outline`). */
export interface NatureProp {
  /** The file name without extension; also the prop id. */
  readonly id: string;
  /** Instances placed by the position hash. */
  readonly count: number;
  readonly minScale: number;
  readonly maxScale: number;
  /** Draws an inverted-hull outline (trees, rocks, wood); ground cover and flowers do not. */
  readonly outline: boolean;
  /** Triangles in the file. */
  readonly triangles: number;
}

const GROUND_SCALE = { minScale: 0.8, maxScale: 1.4 } as const;
const PROP_SCALE = { minScale: 0.8, maxScale: 1.3 } as const;

/** The Verdant Wilds' forest set (`map_verdant_wilds`). */
const VERDANT: readonly NatureProp[] = [
  { id: "verdant_tree_round", count: 14, ...PROP_SCALE, outline: true, triangles: 114 },
  { id: "verdant_tree_oak", count: 14, ...PROP_SCALE, outline: true, triangles: 196 },
  { id: "verdant_tree_tall", count: 14, ...PROP_SCALE, outline: true, triangles: 72 },
  { id: "verdant_tree_pine", count: 14, ...PROP_SCALE, outline: true, triangles: 78 },
  { id: "verdant_bush", count: 40, ...PROP_SCALE, outline: true, triangles: 60 },
  { id: "verdant_grass", count: 200, ...GROUND_SCALE, outline: false, triangles: 36 },
  { id: "verdant_flower_pink", count: 40, ...GROUND_SCALE, outline: false, triangles: 76 },
  { id: "verdant_flower_gold", count: 40, ...GROUND_SCALE, outline: false, triangles: 76 },
  { id: "verdant_flower_white", count: 40, ...GROUND_SCALE, outline: false, triangles: 76 },
  { id: "verdant_rock_large", count: 14, ...PROP_SCALE, outline: true, triangles: 80 },
  { id: "verdant_rock_tall", count: 12, ...PROP_SCALE, outline: true, triangles: 136 },
  { id: "verdant_log", count: 8, ...PROP_SCALE, outline: true, triangles: 96 },
  { id: "verdant_stump", count: 10, ...PROP_SCALE, outline: true, triangles: 56 },
];

/** The Ashen Highlands' dead wood and dark stone (`map_ashen_highlands`). */
const ASHEN: readonly NatureProp[] = [
  { id: "ashen_tree_dead_oak", count: 12, ...PROP_SCALE, outline: true, triangles: 132 },
  { id: "ashen_tree_dead_thin", count: 12, ...PROP_SCALE, outline: true, triangles: 66 },
  { id: "ashen_tree_dead_round", count: 12, ...PROP_SCALE, outline: true, triangles: 74 },
  { id: "ashen_stump", count: 10, ...PROP_SCALE, outline: true, triangles: 120 },
  { id: "ashen_stump_round", count: 10, ...PROP_SCALE, outline: true, triangles: 56 },
  { id: "ashen_log", count: 8, ...PROP_SCALE, outline: true, triangles: 96 },
  { id: "ashen_rock_tall", count: 14, ...PROP_SCALE, outline: true, triangles: 136 },
  { id: "ashen_rock_large", count: 12, ...PROP_SCALE, outline: true, triangles: 80 },
  { id: "ashen_rock_spire", count: 6, ...PROP_SCALE, outline: true, triangles: 38 },
  { id: "ashen_stone", count: 40, ...GROUND_SCALE, outline: false, triangles: 16 },
];

/** The prop sets, by map id. */
export const NATURE_PROPS: Readonly<Record<string, readonly NatureProp[]>> = {
  map_verdant_wilds: VERDANT,
  map_ashen_highlands: ASHEN,
};

/** Hash stream of a map's first kind: kinds of one map take consecutive indices from it. */
export const NATURE_KIND_BASE: Readonly<Record<string, number>> = {
  map_verdant_wilds: 16,
  map_ashen_highlands: 48,
};

/** The prop set of a map, or `undefined` when it has none. */
export function naturePropsOf(mapId: string): readonly NatureProp[] | undefined {
  return NATURE_PROPS[mapId];
}

/** Triangles a map's set draws at full count, outline hulls included. */
export function natureTriangles(mapId: string): number {
  let total = 0;
  for (const prop of NATURE_PROPS[mapId] ?? []) {
    total += prop.count * prop.triangles * (prop.outline ? 2 : 1);
  }
  return total;
}

/** Draw calls a map's set costs: one per kind, one more per outline hull. */
export function natureDrawCalls(mapId: string): number {
  let total = 0;
  for (const prop of NATURE_PROPS[mapId] ?? []) total += prop.outline ? 2 : 1;
  return total;
}
