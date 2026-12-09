/**
 * `content/maps/props` — the scattered nature props of each map and the colliders of the big
 * ones (`07` §5.6, `23` §11, `R-27.8`, `DECISIONS.md` D-526). L1.
 *
 * **One placement, two readers.** A prop's position is a pure function of `(kind index, instance
 * index)` ({@link placeProp}, drawing only from `core/math`'s `hash01`). `render` draws a mesh at
 * it; the sim gets a collider at it. Both read this module, so a drawn tree and a blocking tree
 * are the same object by construction and cannot drift.
 *
 * **Which props block.** A kind with a `solid` entry is a big prop (a tree, a large rock): its
 * base footprint and height are authored here. Every other kind (grass, flowers, bushes, stones,
 * logs, stumps) is decoration and has no collider.
 *
 * **Placement is region-independent, so the filter is per map.** A prop is dropped when its
 * footprint, grown by {@link PROP_AUTHORED_CLEAR_M}, touches an authored obstacle, platform, ramp
 * or hazard of **any** region of the map, comes within {@link PROP_WALL_CLEAR_M} of any region's
 * arena wall, comes within {@link PROP_PROP_CLEAR_M} of an earlier surviving prop, or lies within {@link PROP_POINT_CLEAR_M} of any
 * region's player start, spawn anchor or portal anchor. A prop that survives is therefore the
 * same in every region of the map, which lets `render` build one mesh set per map. A region then
 * takes the survivors whose footprint lies wholly inside its `bounds` as obstacles
 * ({@link propObstacles}); the rest stay scenery outside the arena wall.
 *
 * No iteration here decides a gameplay outcome through order: kinds and instances are walked by
 * ascending index, regions by the map's `regionOrder`.
 */

import { hash01 } from "@/core/math";
import type { HazardBounds } from "@/content/hazards";
import type { Aabb, MapDef, ObstacleDef, RegionDef } from "./verdant_wilds/types";

/** Half-width of the square the props scatter over, metres. */
export const PROP_SPREAD_M = 110;

/** Props keep this far from the origin (the player start), metres. */
export const PROP_CLEAR_RADIUS_M = 6;

/**
 * The gap kept between a blocking prop's footprint and any authored solid or hazard, metres: the
 * largest boss's capsule diameter (`R-12`, radius 2.0 m) plus half a metre, so no pocket narrower
 * than a boss can form between a prop and an authored solid (`R-27.8`). Owner to confirm
 * (`DECISIONS.md` D-526).
 */
export const PROP_AUTHORED_CLEAR_M = 4.5;

/**
 * The gap kept between a blocking prop's footprint and a player start, spawn anchor or portal
 * anchor, metres. Owner to confirm (`DECISIONS.md` D-526).
 */
export const PROP_POINT_CLEAR_M = 4;

/**
 * The gap kept between a blocking prop's footprint and the arena wall of any region, metres: the
 * same boss lane as {@link PROP_AUTHORED_CLEAR_M}, and more than twice the largest capsule radius
 * of any mover, because the arena clamp (`R-2.4`) runs after the solid sweep and would otherwise
 * push a mover into a prop standing within a radius of the wall (`R-27.8`). Owner to confirm
 * (`DECISIONS.md` D-526).
 */
export const PROP_WALL_CLEAR_M = 4.5;

/**
 * The gap kept between two blocking props' footprints, metres: a boss lane, so a cluster of props
 * cannot make a pocket narrower than a boss (`R-27.8`). A later instance in `(kind, instance)`
 * order yields to an earlier survivor. Owner to confirm (`DECISIONS.md` D-526).
 */
export const PROP_PROP_CLEAR_M = 4.5;

/**
 * Half-width of the square the big props scatter over, metres: just past the main arena's wall
 * (`R-2.3`), so nearly every candidate can stand inside an arena instead of out of reach behind
 * the wall (`R-27.8`).
 */
export const PROP_SOLID_SPREAD_M = 76;

/** Half-width of the square the decoration scatters over, metres: the arena and a rim past the wall (`R-27.8`). */
export const PROP_DECOR_SPREAD_M = 74;

/** The gap kept between a decoration's footprint and an authored solid, platform or hazard, metres (`R-27.8`). */
export const PROP_DECOR_CLEAR_M = 0.4;

/** The gap kept between a decoration's footprint and a player start or portal anchor, metres: the portal pad stays bare (`R-27.8`). */
export const PROP_DECOR_POINT_CLEAR_M = 3;

/** The most decoration instances one map draws (`R-27.8`): a cap of the rulebook, not a target. */
export const PROP_DECOR_INSTANCES_MAX = 3000;

/** Prefix of a generated obstacle id; `render` skips these when it draws the authored boxes. */
export const PROP_OBSTACLE_ID_PREFIX = "prop_";

/** The default half-width of a decoration's footprint, metres. */
const DECOR_FOOT_M = 0.6;

/** Tries at a position outside the clear radius before the last one is taken as it falls. */
const PLACEMENT_TRIES = 8;

/** Prime strides that decorrelate the hash streams of the position, yaw and scale draws. */
const STREAM_STRIDE = 7919;
const KIND_STRIDE = 100003;

/** The collider of a big prop kind. */
export interface PropSolid {
  /** Half-width of the square base footprint at scale 1, metres (the trunk or the rock's base). */
  readonly halfM: number;
  /** Height of the collider at scale 1, metres (the model's own height). */
  readonly heightM: number;
}

/** One prop kind of a map. */
export interface PropKind {
  /** The model file name without extension; also the prop id. */
  readonly id: string;
  /** Instances placed by the hash. */
  readonly count: number;
  readonly minScale: number;
  readonly maxScale: number;
  /** Present for a prop that blocks movement, sight and shots. */
  readonly solid?: PropSolid;
  /**
   * Decoration only: instances stand in groups of `size` inside a square of half-width `radiusM`
   * round a hashed centre, so ground cover reads as patches and not as an even sprinkle.
   */
  readonly clump?: { readonly size: number; readonly radiusM: number };
  /** Decoration only: the half-width of the footprint kept clear of authored geometry, metres (default 0.6). */
  readonly footM?: number;
}

/** The props of one map. Kind `i` of the set draws from hash stream `kindBase + i`. */
export interface PropSet {
  readonly kindBase: number;
  readonly kinds: readonly PropKind[];
}

const GROUND_SCALE = { minScale: 0.8, maxScale: 1.4 } as const;
const PROP_SCALE = { minScale: 0.8, maxScale: 1.3 } as const;

// Footprints: a tree's is its trunk, at least 0.3 m; a rock's is about three quarters of its base.
// Heights are the collider's: a model may be drawn lower than it (the size ladder, `23` §8.1).
const VERDANT: PropSet = {
  kindBase: 16,
  kinds: [
    { id: "verdant_tree_round", count: 40, ...PROP_SCALE, solid: { halfM: 0.4, heightM: 5.0 } },
    { id: "verdant_tree_oak", count: 40, ...PROP_SCALE, solid: { halfM: 0.7, heightM: 4.4 } },
    { id: "verdant_tree_tall", count: 40, ...PROP_SCALE, solid: { halfM: 0.3, heightM: 6.2 } },
    { id: "verdant_tree_pine", count: 40, ...PROP_SCALE, solid: { halfM: 0.3, heightM: 6.6 } },
    { id: "verdant_bush", count: 150, ...PROP_SCALE, clump: { size: 4, radiusM: 3 }, footM: 1 },
    { id: "verdant_grass", count: 1100, ...GROUND_SCALE, clump: { size: 6, radiusM: 3.5 } },
    { id: "verdant_flower_pink", count: 110, ...GROUND_SCALE, clump: { size: 6, radiusM: 2.5 } },
    { id: "verdant_flower_gold", count: 110, ...GROUND_SCALE, clump: { size: 6, radiusM: 2.5 } },
    { id: "verdant_flower_white", count: 110, ...GROUND_SCALE, clump: { size: 6, radiusM: 2.5 } },
    { id: "verdant_rock_large", count: 36, ...PROP_SCALE, solid: { halfM: 0.8, heightM: 0.61 } },
    { id: "verdant_rock_tall", count: 30, ...PROP_SCALE, solid: { halfM: 0.8, heightM: 2.2 } },
    { id: "verdant_log", count: 30, ...PROP_SCALE, footM: 1.2 },
    { id: "verdant_stump", count: 40, ...PROP_SCALE, footM: 0.8 },
    { id: "verdant_mushrooms", count: 24, ...PROP_SCALE, footM: 0.8 },
    { id: "verdant_stone", count: 90, ...GROUND_SCALE, clump: { size: 3, radiusM: 2 } },
  ],
};

const ASHEN: PropSet = {
  kindBase: 48,
  kinds: [
    { id: "ashen_tree_dead_oak", count: 36, ...PROP_SCALE, solid: { halfM: 0.5, heightM: 4.4 } },
    { id: "ashen_tree_dead_thin", count: 36, ...PROP_SCALE, solid: { halfM: 0.4, heightM: 5.4 } },
    { id: "ashen_tree_dead_round", count: 36, ...PROP_SCALE, solid: { halfM: 0.4, heightM: 5.0 } },
    { id: "ashen_stump", count: 70, ...PROP_SCALE, footM: 0.8 },
    { id: "ashen_stump_round", count: 70, ...PROP_SCALE, footM: 0.8 },
    { id: "ashen_log", count: 40, ...PROP_SCALE, footM: 1.2 },
    { id: "ashen_rock_tall", count: 36, ...PROP_SCALE, solid: { halfM: 0.85, heightM: 2.4 } },
    { id: "ashen_rock_large", count: 30, ...PROP_SCALE, solid: { halfM: 0.9, heightM: 0.72 } },
    { id: "ashen_rock_spire", count: 16, ...PROP_SCALE, solid: { halfM: 1.2, heightM: 2.86 } },
    { id: "ashen_stone", count: 1100, ...GROUND_SCALE, clump: { size: 8, radiusM: 4 } },
    { id: "ashen_dry_grass", count: 340, ...GROUND_SCALE, clump: { size: 5, radiusM: 3 } },
    { id: "ashen_thorn", count: 56, ...PROP_SCALE, clump: { size: 2, radiusM: 2 }, footM: 0.7 },
    { id: "ashen_obsidian", count: 32, ...PROP_SCALE, footM: 0.8 },
  ],
};

/** The prop sets, by map id. A map with none keeps the code-built props. */
export const MAP_PROP_SETS: Readonly<Record<string, PropSet>> = {
  map_verdant_wilds: VERDANT,
  map_ashen_highlands: ASHEN,
};

/** One placed prop instance. */
export interface PropPlacement {
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

/**
 * Write the placement of instance `i` of hash stream `kindIndex` into `out`: a position in the
 * square of half-width `spreadM` and outside `clearRadiusM` of the origin, a yaw and a scale in
 * `[minScale, maxScale]`. Deterministic: a function of the arguments alone.
 */
export function placeProp(
  out: PropPlacement,
  kindIndex: number,
  i: number,
  minScale: number,
  maxScale: number,
  spreadM: number,
  clearRadiusM: number,
): PropPlacement {
  const seed = kindIndex * KIND_STRIDE + i * 11;
  let x = 0;
  let z = 0;
  for (let attempt = 0; attempt < PLACEMENT_TRIES; attempt += 1) {
    x = (hash01(seed + attempt * STREAM_STRIDE) * 2 - 1) * spreadM;
    z = (hash01(seed + attempt * STREAM_STRIDE + 1) * 2 - 1) * spreadM;
    if (x * x + z * z >= clearRadiusM * clearRadiusM) break;
  }
  out.x = x;
  out.z = z;
  out.yaw = hash01(seed + 2) * Math.PI * 2;
  out.scale = minScale + (maxScale - minScale) * hash01(seed + 3);
  return out;
}

/** A big prop that survived the filter: where it stands and the box it fills. */
export interface SolidProp {
  readonly kindId: string;
  /** Index of the kind within its set; the hash stream is `kindBase + kindIndex`. */
  readonly kindIndex: number;
  /** Instance index within the kind. */
  readonly instance: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
  /** Half-width of the square footprint, metres. */
  readonly halfM: number;
  readonly heightM: number;
}

function overlapsBox(
  x: number,
  z: number,
  halfM: number,
  box: Aabb | HazardBounds,
  marginM: number,
): boolean {
  return (
    x + halfM + marginM > box.minX &&
    x - halfM - marginM < box.maxX &&
    z + halfM + marginM > box.minZ &&
    z - halfM - marginM < box.maxZ
  );
}

function nearPoint(x: number, z: number, halfM: number, p: { x: number; z: number }): boolean {
  const dx = Math.max(Math.abs(p.x - x) - halfM, 0);
  const dz = Math.max(Math.abs(p.z - z) - halfM, 0);
  return dx * dx + dz * dz < PROP_POINT_CLEAR_M * PROP_POINT_CLEAR_M;
}

function regionsOf(map: MapDef): readonly RegionDef[] {
  const out: RegionDef[] = [];
  for (let i = 0; i < map.regionOrder.length; i += 1) {
    const region = map.regions.get(map.regionOrder[i]!);
    if (region !== undefined) out.push(region);
  }
  return out;
}

/** Whether a footprint touches the band within {@link PROP_WALL_CLEAR_M} of a wall line of `b`, either side. */
function touchesWallBand(
  b: { readonly minX: number; readonly maxX: number; readonly minZ: number; readonly maxZ: number },
  x: number,
  z: number,
  halfM: number,
): boolean {
  const m = PROP_WALL_CLEAR_M;
  const withinX = x + halfM > b.minX - m && x - halfM < b.maxX + m;
  const withinZ = z + halfM > b.minZ - m && z - halfM < b.maxZ + m;
  const nearX =
    (x + halfM + m > b.maxX && x - halfM - m < b.maxX) ||
    (x + halfM + m > b.minX && x - halfM - m < b.minX);
  const nearZ =
    (z + halfM + m > b.maxZ && z - halfM - m < b.maxZ) ||
    (z + halfM + m > b.minZ && z - halfM - m < b.minZ);
  return (nearX && withinZ) || (nearZ && withinX);
}

function blockedByAuthored(
  regions: readonly RegionDef[],
  x: number,
  z: number,
  halfM: number,
): boolean {
  for (const region of regions) {
    if (touchesWallBand(region.bounds, x, z, halfM)) return true;
    for (const o of region.obstacles) {
      if (overlapsBox(x, z, halfM, o.aabb, PROP_AUTHORED_CLEAR_M)) return true;
    }
    for (const p of region.elevation) {
      if (overlapsBox(x, z, halfM, p.aabb, PROP_AUTHORED_CLEAR_M)) return true;
    }
    for (const h of region.hazards) {
      if (overlapsBox(x, z, halfM, h.aabb, PROP_AUTHORED_CLEAR_M)) return true;
    }
    if (nearPoint(x, z, halfM, region.playerStart)) return true;
    for (const a of region.spawnAnchors) if (nearPoint(x, z, halfM, a)) return true;
    for (const a of region.portalAnchors) if (nearPoint(x, z, halfM, a)) return true;
  }
  return false;
}

/**
 * The load-time check of `R-27.8` on a map's big props: each is clear of every region's authored
 * solids, platforms, hazards, walls, starts, spawn anchors and portals, and of every other big
 * prop, by the rulebook gaps. Returns one message per violation, each naming this file, the
 * prop and the rule; empty when the set is valid.
 */
export function validateSolidProps(map: MapDef, solids: readonly SolidProp[]): string[] {
  const issues: string[] = [];
  const regions = regionsOf(map);
  for (let i = 0; i < solids.length; i += 1) {
    const s = solids[i]!;
    const who = `content/maps/props.ts: ${map.id} ${s.kindId}#${s.instance}`;
    if (blockedByAuthored(regions, s.x, s.z, s.halfM)) {
      issues.push(
        `${who}: its footprint is within PROP_AUTHORED_CLEAR_M / PROP_WALL_CLEAR_M / PROP_POINT_CLEAR_M of authored geometry, a wall or an anchor (violates R-27.8)`,
      );
    }
    for (let j = 0; j < i; j += 1) {
      const o = solids[j]!;
      if (
        Math.abs(s.x - o.x) < s.halfM + o.halfM + PROP_PROP_CLEAR_M &&
        Math.abs(s.z - o.z) < s.halfM + o.halfM + PROP_PROP_CLEAR_M
      ) {
        issues.push(
          `${who}: it is within PROP_PROP_CLEAR_M of ${o.kindId}#${o.instance} (violates R-27.8)`,
        );
      }
    }
  }
  return issues;
}

/**
 * The load-time check of `R-27.8` on a map's decoration: none stands in authored geometry, a
 * start, a portal pad or a big prop, or outside {@link PROP_DECOR_SPREAD_M}, and the map draws at
 * most {@link PROP_DECOR_INSTANCES_MAX}. One message per violation, each naming this file, the kind and the rule.
 */
export function validateDecorProps(
  map: MapDef,
  decor: readonly DecorProp[],
  solids: readonly SolidProp[],
): string[] {
  const issues: string[] = [];
  const set = MAP_PROP_SETS[map.id];
  const regions = regionsOf(map);
  if (decor.length > PROP_DECOR_INSTANCES_MAX) {
    issues.push(
      `content/maps/props.ts: ${map.id} draws ${decor.length} decorations, over PROP_DECOR_INSTANCES_MAX (violates R-27.8)`,
    );
  }
  for (let i = 0; i < decor.length; i += 1) {
    const d = decor[i]!;
    const kind = set?.kinds[d.kindIndex];
    const who = `content/maps/props.ts: ${map.id} ${kind?.id ?? `kind ${d.kindIndex}`} decoration #${i}`;
    if (kind === undefined || kind.solid !== undefined) {
      issues.push(`${who}: it is not a decoration kind of the map's set (violates R-27.8)`);
      continue;
    }
    if (Math.abs(d.x) > PROP_DECOR_SPREAD_M || Math.abs(d.z) > PROP_DECOR_SPREAD_M) {
      issues.push(`${who}: it stands outside PROP_DECOR_SPREAD_M (violates R-27.8)`);
    }
    if (decorBlocked(regions, solids, d.x, d.z, (kind.footM ?? DECOR_FOOT_M) * d.scale)) {
      issues.push(
        `${who}: it stands within PROP_DECOR_CLEAR_M of authored geometry or a big prop, or within PROP_DECOR_POINT_CLEAR_M of a start or portal (violates R-27.8)`,
      );
    }
  }
  return issues;
}

function assertNoIssues(issues: readonly string[]): void {
  if (issues.length > 0) {
    throw new Error(`${issues.length} prop placement error(s):\n${issues.join("\n")}`);
  }
}

const solidCache = new WeakMap<MapDef, readonly SolidProp[]>();

/**
 * Every big prop of `map` that survives the filter, in `(kind, instance)` ascending order. Built
 * on first use and cached by the map record.
 */
export function solidPropInstances(map: MapDef): readonly SolidProp[] {
  const hit = solidCache.get(map);
  if (hit !== undefined) return hit;
  const set = MAP_PROP_SETS[map.id];
  const out: SolidProp[] = [];
  if (set !== undefined) {
    const regions = regionsOf(map);
    const at: PropPlacement = { x: 0, z: 0, yaw: 0, scale: 1 };
    for (let k = 0; k < set.kinds.length; k += 1) {
      const kind = set.kinds[k]!;
      if (kind.solid === undefined) continue;
      for (let i = 0; i < kind.count; i += 1) {
        placeProp(
          at,
          set.kindBase + k,
          i,
          kind.minScale,
          kind.maxScale,
          PROP_SOLID_SPREAD_M,
          PROP_CLEAR_RADIUS_M,
        );
        const halfM = kind.solid.halfM * at.scale;
        if (blockedByAuthored(regions, at.x, at.z, halfM)) continue;
        let crowded = false;
        for (let j = 0; j < out.length && !crowded; j += 1) {
          const other = out[j]!;
          crowded =
            Math.abs(at.x - other.x) < halfM + other.halfM + PROP_PROP_CLEAR_M &&
            Math.abs(at.z - other.z) < halfM + other.halfM + PROP_PROP_CLEAR_M;
        }
        if (crowded) continue;
        out.push({
          kindId: kind.id,
          kindIndex: k,
          instance: i,
          x: at.x,
          z: at.z,
          yaw: at.yaw,
          scale: at.scale,
          halfM,
          heightM: kind.solid.heightM * at.scale,
        });
      }
    }
  }
  assertNoIssues(validateSolidProps(map, out));
  solidCache.set(map, out);
  return out;
}

/** A decoration that survived the filter: render only, never a collider. */
export interface DecorProp {
  /** Index of the kind within its set; the hash stream is `kindBase + kindIndex`. */
  readonly kindIndex: number;
  readonly x: number;
  readonly z: number;
  readonly yaw: number;
  readonly scale: number;
}

const decorCache = new WeakMap<MapDef, readonly DecorProp[]>();

/** Whether a decoration footprint touches authored geometry of any region, a start or a portal pad, or a surviving big prop. */
function decorBlocked(
  regions: readonly RegionDef[],
  solids: readonly SolidProp[],
  x: number,
  z: number,
  footM: number,
): boolean {
  for (const region of regions) {
    for (const o of region.obstacles) {
      if (overlapsBox(x, z, footM, o.aabb, PROP_DECOR_CLEAR_M)) return true;
    }
    for (const p of region.elevation) {
      if (overlapsBox(x, z, footM, p.aabb, PROP_DECOR_CLEAR_M)) return true;
    }
    for (const h of region.hazards) {
      if (overlapsBox(x, z, footM, h.aabb, PROP_DECOR_CLEAR_M)) return true;
    }
    if (nearDecorPoint(x, z, region.playerStart)) return true;
    for (const a of region.portalAnchors) if (nearDecorPoint(x, z, a)) return true;
  }
  for (let j = 0; j < solids.length; j += 1) {
    const s = solids[j]!;
    if (
      Math.abs(x - s.x) < footM + s.halfM + PROP_DECOR_CLEAR_M &&
      Math.abs(z - s.z) < footM + s.halfM + PROP_DECOR_CLEAR_M
    ) {
      return true;
    }
  }
  return false;
}

function nearDecorPoint(x: number, z: number, p: { x: number; z: number }): boolean {
  return (
    Math.abs(p.x - x) < PROP_DECOR_POINT_CLEAR_M && Math.abs(p.z - z) < PROP_DECOR_POINT_CLEAR_M
  );
}

/**
 * Every decoration of `map` that survives the filter, in `(kind, instance)` ascending order, built
 * on first use and cached by the map record. A decoration is a pure function of the hash and the
 * map's authored records, so render draws exactly these and the sim never reads them (`R-27.8`).
 */
export function decorPropInstances(map: MapDef): readonly DecorProp[] {
  const hit = decorCache.get(map);
  if (hit !== undefined) return hit;
  const set = MAP_PROP_SETS[map.id];
  const out: DecorProp[] = [];
  if (set !== undefined) {
    const regions = regionsOf(map);
    const solids = solidPropInstances(map);
    const at: PropPlacement = { x: 0, z: 0, yaw: 0, scale: 1 };
    const centre: PropPlacement = { x: 0, z: 0, yaw: 0, scale: 1 };
    for (let k = 0; k < set.kinds.length; k += 1) {
      const kind = set.kinds[k]!;
      if (kind.solid !== undefined) continue;
      const stream = set.kindBase + k;
      for (let i = 0; i < kind.count; i += 1) {
        placeProp(
          at,
          stream,
          i,
          kind.minScale,
          kind.maxScale,
          PROP_DECOR_SPREAD_M,
          PROP_CLEAR_RADIUS_M,
        );
        if (kind.clump !== undefined) {
          placeProp(
            centre,
            stream,
            Math.floor(i / kind.clump.size),
            1,
            1,
            PROP_DECOR_SPREAD_M,
            PROP_CLEAR_RADIUS_M,
          );
          const seed = stream * KIND_STRIDE + i * 11;
          at.x = centre.x + (hash01(seed + 5) * 2 - 1) * kind.clump.radiusM;
          at.z = centre.z + (hash01(seed + 6) * 2 - 1) * kind.clump.radiusM;
          if (Math.abs(at.x) > PROP_DECOR_SPREAD_M || Math.abs(at.z) > PROP_DECOR_SPREAD_M)
            continue;
        }
        if (decorBlocked(regions, solids, at.x, at.z, (kind.footM ?? DECOR_FOOT_M) * at.scale))
          continue;
        out.push({ kindIndex: k, x: at.x, z: at.z, yaw: at.yaw, scale: at.scale });
      }
    }
  }
  assertNoIssues(validateDecorProps(map, out, solidPropInstances(map)));
  decorCache.set(map, out);
  return out;
}

/** The generated obstacle of one big prop: all three blocking flags on (`07` §5.1). */
function obstacleOf(prop: SolidProp): ObstacleDef {
  return {
    id: `${PROP_OBSTACLE_ID_PREFIX}${prop.kindId}_${prop.instance}`,
    aabb: {
      minX: prop.x - prop.halfM,
      maxX: prop.x + prop.halfM,
      minY: 0,
      maxY: prop.heightM,
      minZ: prop.z - prop.halfM,
      maxZ: prop.z + prop.halfM,
    },
    blocksLineOfSight: true,
    blocksProjectiles: true,
    blocksMovement: true,
  };
}

/** The surviving big props whose footprint lies wholly inside `region`'s bounds, as obstacles. */
export function propObstacles(map: MapDef, region: RegionDef): readonly ObstacleDef[] {
  const b = region.bounds;
  const out: ObstacleDef[] = [];
  for (const prop of solidPropInstances(map)) {
    if (
      prop.x - prop.halfM <= b.minX ||
      prop.x + prop.halfM >= b.maxX ||
      prop.z - prop.halfM <= b.minZ ||
      prop.z + prop.halfM >= b.maxZ
    ) {
      continue;
    }
    out.push(obstacleOf(prop));
  }
  return out;
}
