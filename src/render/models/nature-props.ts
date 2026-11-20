/**
 * `render/models/nature-props` — the imported decorative props of each map (`23` §11, `R-27.8`).
 * L4, headless: data only.
 *
 * One committed `.glb` per prop (`public/assets/models/props`, built by
 * `tools/models/props/nature.py` from the CC0 Kenney Nature Kit). A map's list is the set that
 * map scatters; a map with no entry keeps the code-built props. `triangles` is the file's own
 * count, which `tests/unit/render/models/nature-props-glb.test.ts` checks against the bytes.
 * Where props stand, how many and which are big enough to block is `content/maps/props`; this
 * file adds what only the renderer knows (the mesh facts).
 */

import {
  MAP_PROP_SETS,
  decorPropInstances,
  requireMap,
  solidPropInstances,
  type PropSet,
  type PropSolid,
} from "@/content/maps";

/** One prop kind of a map: one `InstancedMesh` (plus one outline hull when `outline`). */
export interface NatureProp {
  /** The file name without extension; also the prop id. */
  readonly id: string;
  /** Instances the position hash offers (the most; the filter of `content/maps/props` drops some). */
  readonly count: number;
  readonly minScale: number;
  readonly maxScale: number;
  /** Draws an inverted-hull outline (trees, rocks, wood); ground cover and flowers do not. */
  readonly outline: boolean;
  /** Triangles in the file. */
  readonly triangles: number;
  /** Present for a big prop: its collider, which the sim gets from the same placement (`content/maps/props`). */
  readonly solid?: PropSolid;
}

/** The mesh facts of each prop file; where and how many come from `content/maps/props`. */
const FILES: Readonly<Record<string, { readonly outline: boolean; readonly triangles: number }>> = {
  verdant_tree_round: { outline: true, triangles: 114 },
  verdant_tree_oak: { outline: true, triangles: 196 },
  verdant_tree_tall: { outline: true, triangles: 72 },
  verdant_tree_pine: { outline: true, triangles: 78 },
  verdant_bush: { outline: true, triangles: 60 },
  verdant_grass: { outline: false, triangles: 36 },
  verdant_flower_pink: { outline: false, triangles: 76 },
  verdant_flower_gold: { outline: false, triangles: 76 },
  verdant_flower_white: { outline: false, triangles: 76 },
  verdant_rock_large: { outline: true, triangles: 80 },
  verdant_rock_tall: { outline: true, triangles: 136 },
  verdant_log: { outline: true, triangles: 96 },
  verdant_stump: { outline: true, triangles: 56 },
  ashen_tree_dead_oak: { outline: true, triangles: 132 },
  ashen_tree_dead_thin: { outline: true, triangles: 66 },
  ashen_tree_dead_round: { outline: true, triangles: 74 },
  ashen_stump: { outline: true, triangles: 120 },
  ashen_stump_round: { outline: true, triangles: 56 },
  ashen_log: { outline: true, triangles: 96 },
  ashen_rock_tall: { outline: true, triangles: 136 },
  ashen_rock_large: { outline: true, triangles: 80 },
  ashen_rock_spire: { outline: true, triangles: 38 },
  ashen_stone: { outline: false, triangles: 16 },
};

function propsOf(set: PropSet): readonly NatureProp[] {
  return set.kinds.map((kind): NatureProp => {
    const file = FILES[kind.id];
    if (file === undefined)
      throw new Error(`render/models/nature-props: no mesh facts for "${kind.id}"`);
    return { ...kind, ...file };
  });
}

/** The prop sets, by map id. */
export const NATURE_PROPS: Readonly<Record<string, readonly NatureProp[]>> = Object.fromEntries(
  Object.entries(MAP_PROP_SETS).map(([mapId, set]) => [mapId, propsOf(set)]),
);

/** Hash stream of a map's first kind: kinds of one map take consecutive indices from it. */
export const NATURE_KIND_BASE: Readonly<Record<string, number>> = Object.fromEntries(
  Object.entries(MAP_PROP_SETS).map(([mapId, set]) => [mapId, set.kindBase]),
);

/** The prop set of a map, or `undefined` when it has none. */
export function naturePropsOf(mapId: string): readonly NatureProp[] | undefined {
  return NATURE_PROPS[mapId];
}

/** Triangles a map's set draws, outline hulls included: every instance `content/maps` keeps. */
export function natureTriangles(mapId: string): number {
  const props = NATURE_PROPS[mapId];
  if (props === undefined) return 0;
  const map = requireMap(mapId);
  const kept = new Array<number>(props.length).fill(0);
  for (const s of solidPropInstances(map)) kept[s.kindIndex] = kept[s.kindIndex]! + 1;
  for (const d of decorPropInstances(map)) kept[d.kindIndex] = kept[d.kindIndex]! + 1;
  let total = 0;
  props.forEach((prop, i) => {
    total += kept[i]! * prop.triangles * (prop.outline ? 2 : 1);
  });
  return total;
}

/** Draw calls a map's set costs: one per kind, one more per outline hull. */
export function natureDrawCalls(mapId: string): number {
  let total = 0;
  for (const prop of NATURE_PROPS[mapId] ?? []) total += prop.outline ? 2 : 1;
  return total;
}

/**
 * The authored obstacles a model stands in for: an obstacle whose id starts with `prefix` is drawn
 * as one of `models`, stretched to its collider's box, instead of as a stone box (`07` §5.2). The
 * k-th obstacle of a prefix in a region takes `models[k % models.length]`. An obstacle no prefix
 * names (a ruin, a wall, a pillar) stays a box. A map with no entry draws every obstacle as a box.
 */
export const OBSTACLE_MODELS: Readonly<
  Record<string, readonly { readonly prefix: string; readonly models: readonly string[] }[]>
> = {
  map_verdant_wilds: [
    {
      prefix: "tree_",
      models: ["verdant_tree_round", "verdant_tree_oak", "verdant_tree_tall", "verdant_tree_pine"],
    },
    { prefix: "rock_", models: ["verdant_rock_large", "verdant_rock_tall"] },
  ],
  map_ashen_highlands: [
    { prefix: "basalt_", models: ["ashen_rock_tall", "ashen_rock_large"] },
    { prefix: "spire_", models: ["ashen_rock_spire"] },
  ],
};

/** One authored obstacle a model draws: which model, and the box it fills. */
export interface ObstacleModel {
  readonly obstacleId: string;
  readonly modelId: string;
}

/**
 * The obstacles of `obstacleIds` (in authored order) that a model of `mapId` stands in for, with
 * the model each takes.
 */
export function obstacleModelsOf(mapId: string, obstacleIds: readonly string[]): ObstacleModel[] {
  const rules = OBSTACLE_MODELS[mapId];
  if (rules === undefined) return [];
  const taken = new Array<number>(rules.length).fill(0);
  const out: ObstacleModel[] = [];
  for (const id of obstacleIds) {
    const r = rules.findIndex((rule) => id.startsWith(rule.prefix));
    if (r < 0) continue;
    const rule = rules[r]!;
    out.push({ obstacleId: id, modelId: rule.models[taken[r]! % rule.models.length]! });
    taken[r] = taken[r]! + 1;
  }
  return out;
}
