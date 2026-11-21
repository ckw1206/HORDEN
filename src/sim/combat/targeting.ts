/**
 * `sim/combat/targeting` — the seven targeting strategies of `R-5.6` resolved
 * over the `R-2.10` spatial-hash candidate set (03-combat.md §5). Owns
 * candidate-array construction, the strategy dispatch table and the lowest-index
 * tie-break. It never scans all entities: candidates come from a grid query.
 *
 * **Candidate order is the contract (`R-2.11`, `R-16.4`).** Candidates are
 * gathered from the grid (already ascending by entity index), then filtered in
 * the fixed order 03 §5 gives — faction → alive → range (`RANGE_EPSILON_M`,
 * `R-5.7`) → line of sight (`R-5.7`) — and **never re-sorted after filtering**.
 * `random_valid` indexes into this ascending-index array, so a given
 * `STREAM_COMBAT` state and candidate set always select the same entity.
 *
 * **Ties (`R-5.6`).** "Ties are broken by ascending entity index (lowest id
 * wins) for every strategy." Because `candidates` is ascending by index, a
 * first-wins argmin/argmax over it **is** the lowest-index tie-break — no
 * secondary comparison, and no `Array.sort` (AGENTS.md §4). Selection uses only
 * squared distances and integer indices; no transcendental key enters a
 * tie-break (R-16.6).
 *
 * **No hot-path allocation (`AGENTS.md` §4).** A resolution walks the caller's
 * reusable `CandidateBuffer` and writes the single `TargetResult` the caller
 * owns. Nothing is allocated per call.
 */

import { sinCosOf, type SinCos, type Vec3 } from "@/core/math";
import type { EntityHandle } from "@/core/ecs";
import type { Rng } from "@/core/rng";
import type { CandidateBuffer } from "../spatial";

/** The seven strategies of `R-5.6`'s table. */
export type TargetStrategy =
  | "nearest"
  | "lowest_health"
  | "highest_health"
  | "random_valid"
  | "directional"
  | "ground_targeted"
  | "self_centered";

/** `R-5.7`'s range-check epsilon, added to every range test. */
export const RANGE_EPSILON_M = 0.05;

/** `R-5.6`'s directional half-angle, in degrees. */
export const DIRECTIONAL_CONE_DEG = 45;

/** The half-angle in radians (`DIRECTIONAL_CONE_DEG`; `R-5.6`). */
export const DIRECTIONAL_CONE_RAD = (DIRECTIONAL_CONE_DEG * Math.PI) / 180;

/** Which faction a query selects (`R-5.6`: `enemy` for player abilities). */
export type TargetFilter = "enemy" | "player";

/** A targeting request (03-combat.md §5's `TargetingQuery`). */
export interface TargetingQuery {
  /** Ability origin — caster capsule centre or muzzle (metres). */
  origin: Vec3;
  /** Ability range in metres; `RANGE_EPSILON_M` is added internally (`R-5.7`). */
  rangeM: number;
  /** The faction this query selects (`R-5.6`). */
  targetFilter: TargetFilter;
  /** Whether a candidate must be in line of sight (`R-5.7`). */
  requireLineOfSight: boolean;
  /** The strategy to resolve (`R-5.6`). */
  strategy: TargetStrategy;
  /** Aim direction; required for `directional` (`R-5.6`). */
  aimDir?: Vec3;
}

/** The resolved target (03-combat.md §5's `TargetResult`). */
export interface TargetResult {
  /** The chosen handle; `null` only for `self_centered` (`R-5.6`). */
  handle: EntityHandle | null;
  /** The resolved detonation/origin point. */
  point: Vec3;
}

/**
 * The inputs targeting reads besides the query itself. Injected rather than
 * reached through the store layout, so targeting is testable without a world.
 */
export interface TargetingWorld {
  /** The `R-2.10` grid, already rebuilt for this tick. */
  readonly grid: {
    queryRadius(x: number, z: number, radius: number, out: CandidateBuffer): CandidateBuffer;
  };
  /** The caller's reusable candidate buffer (no per-call allocation). */
  readonly buffer: CandidateBuffer;
  /** Whether `handle` is a live, non-DYING entity (`R-5.6`, R-7.6). */
  isAlive(handle: EntityHandle): boolean;
  /** Whether `handle`'s faction matches `filter` (`R-5.6`). */
  matchesFilter(handle: EntityHandle, filter: TargetFilter): boolean;
  /** Current HP of `handle` (`R-5.6` strategies 2/3). */
  healthOf(handle: EntityHandle): number;
  /**
   * Whether the segment `from`→`to` is unobstructed by `LAYER_WORLD` (`R-5.7`).
   * `to` is the caller's own scratch vector (`losTo`), rewritten per candidate,
   * so a line-of-sight pass allocates nothing (`AGENTS.md` §4). A predicate must
   * not retain it past the call.
   */
  hasLineOfSight(from: Vec3, to: Vec3): boolean;
  /** Caller-owned scratch vector handed to `hasLineOfSight` (never retained). */
  readonly losTo: Vec3;
  /**
   * Clamp a point to legal ground (`R-5.6` strategy 6), writing into `out` rather
   * than returning a fresh vector, so the strategy allocates nothing on the hot
   * path (`AGENTS.md` §4).
   */
  clampToGround(x: number, y: number, z: number, out: Vec3): void;
}

/** A scratch result so a hot-path caller allocates nothing (`AGENTS.md` §4). */
export interface MutableTargetResult {
  handle: EntityHandle | null;
  point: Vec3;
}

/** Allocate one reusable `MutableTargetResult`. */
export function createTargetResult(): MutableTargetResult {
  return { handle: null, point: { x: 0, y: 0, z: 0 } };
}

/** Squared XZ distance between a point and an entry position. */
function squaredDistance(x: number, z: number, ex: number, ez: number): number {
  const dx = ex - x;
  const dz = ez - z;
  return dx * dx + dz * dz;
}

/**
 * Build the ascending-index candidate set for `query` (03 §5 steps 1–5). The
 * grid query yields entries ascending by index; the fixed-order filter chain
 * then drops non-candidates without ever reordering the survivors, so the
 * result is still ascending by index (R-2.11). Returns `world.buffer`.
 */
export function buildCandidates(world: TargetingWorld, query: TargetingQuery): CandidateBuffer {
  const { origin } = query;
  const radius = query.rangeM + RANGE_EPSILON_M;
  const buffer = world.grid.queryRadius(origin.x, origin.z, radius, world.buffer);

  // In-place filter: keep the ascending order, compact the survivors left.
  const r2 = radius * radius;
  const entries = buffer.entries;
  let write = 0;
  for (let read = 0; read < buffer.length; read += 1) {
    const entry = entries[read]!;
    if (!world.matchesFilter(entry.handle, query.targetFilter)) continue;
    if (!world.isAlive(entry.handle)) continue;
    if (squaredDistance(origin.x, origin.z, entry.x, entry.z) > r2) continue;
    if (query.requireLineOfSight) {
      const to = world.losTo;
      to.x = entry.x;
      to.y = origin.y;
      to.z = entry.z;
      if (!world.hasLineOfSight(origin, to)) continue;
    }
    entries[write] = entry;
    write += 1;
  }
  buffer.length = write;
  return buffer;
}

/**
 * Resolve `query` against `world` and write into `out` (`R-5.6`). Dispatches to
 * one resolver per strategy — a lookup table keyed by strategy string, not a
 * `switch` (the no-`switch`-on-kind rule, charter §2.4) — and each resolver
 * returns the first winning candidate, which by ascending-index order is the
 * lowest-index tie-break.
 */
export function selectTargets(
  world: TargetingWorld,
  query: TargetingQuery,
  rng: Rng,
  out: MutableTargetResult,
): MutableTargetResult {
  const candidates = buildCandidates(world, query);
  resolvers[query.strategy](world, query, candidates, rng, out);
  return out;
}

/** One strategy resolver: pick over `candidates`, write `out`. */
type Resolver = (
  world: TargetingWorld,
  query: TargetingQuery,
  candidates: CandidateBuffer,
  rng: Rng,
  out: MutableTargetResult,
) => void;

/** Copy an entry's XZ into `out.point`, preserving the query's Y. */
function setPoint(out: MutableTargetResult, x: number, z: number, y: number): void {
  out.point.x = x;
  out.point.y = y;
  out.point.z = z;
}

const nearest: Resolver = (_world, query, candidates, _rng, out) => {
  if (candidates.length === 0) {
    out.handle = null;
    return;
  }
  let best = candidates.entries[0]!;
  let bestD2 = squaredDistance(query.origin.x, query.origin.z, best.x, best.z);
  for (let i = 1; i < candidates.length; i += 1) {
    const entry = candidates.entries[i]!;
    const d2 = squaredDistance(query.origin.x, query.origin.z, entry.x, entry.z);
    if (d2 < bestD2) {
      best = entry;
      bestD2 = d2;
    }
  }
  out.handle = best.handle;
  setPoint(out, best.x, best.z, query.origin.y);
};

const lowestHealth: Resolver = (world, query, candidates, _rng, out) => {
  pickByHealth(world, query, candidates, out, true);
};

const highestHealth: Resolver = (world, query, candidates, _rng, out) => {
  pickByHealth(world, query, candidates, out, false);
};

function pickByHealth(
  world: TargetingWorld,
  query: TargetingQuery,
  candidates: CandidateBuffer,
  out: MutableTargetResult,
  lowest: boolean,
): void {
  if (candidates.length === 0) {
    out.handle = null;
    return;
  }
  let best = candidates.entries[0]!;
  let bestHp = world.healthOf(best.handle);
  for (let i = 1; i < candidates.length; i += 1) {
    const entry = candidates.entries[i]!;
    const hp = world.healthOf(entry.handle);
    if (lowest ? hp < bestHp : hp > bestHp) {
      best = entry;
      bestHp = hp;
    }
  }
  out.handle = best.handle;
  setPoint(out, best.x, best.z, query.origin.y);
}

const randomValid: Resolver = (_world, query, candidates, rng, out) => {
  if (candidates.length === 0) {
    out.handle = null;
    return;
  }
  const i = Math.floor(rng.nextFloat() * candidates.length);
  const entry = candidates.entries[i]!;
  out.handle = entry.handle;
  setPoint(out, entry.x, entry.z, query.origin.y);
};

/** Scratch for `sinCosOf`, written and read inside one call (`R-16.6`'s platform-safe set). */
const trig: SinCos = { sin: 0, cos: 0 };

const directional: Resolver = (_world, query, candidates, _rng, out) => {
  const aim = query.aimDir;
  if (aim === undefined || candidates.length === 0) {
    out.handle = null;
    return;
  }
  // R-16.6: `Math.hypot` is forbidden in sim — the permitted transcendental set is
  // exactly `sin`, `cos`, `atan2`, `sqrt`. `sqrt(dx*dx + dz*dz)` is the sanctioned
  // form for normalisation and distance, and it is what the rule's own wording names.
  const aimLen = Math.sqrt(aim.x * aim.x + aim.z * aim.z);
  if (aimLen === 0) {
    out.handle = null;
    return;
  }
  const ax = aim.x / aimLen;
  const az = aim.z / aimLen;
  const cosHalf = sinCosOf(DIRECTIONAL_CONE_RAD, trig).cos;
  let best: (typeof candidates.entries)[number] | undefined;
  let bestD2 = Infinity;
  for (let i = 0; i < candidates.length; i += 1) {
    const entry = candidates.entries[i]!;
    const dx = entry.x - query.origin.x;
    const dz = entry.z - query.origin.z;
    const len = Math.sqrt(dx * dx + dz * dz); // R-16.6: sqrt, not hypot
    if (len === 0) continue;
    const cos = (dx * ax + dz * az) / len;
    if (cos < cosHalf) continue;
    const d2 = dx * dx + dz * dz;
    if (best === undefined || d2 < bestD2) {
      best = entry;
      bestD2 = d2;
    }
  }
  if (best === undefined) {
    out.handle = null;
    return;
  }
  out.handle = best.handle;
  setPoint(out, best.x, best.z, query.origin.y);
};

const groundTargeted: Resolver = (world, query, candidates, _rng, out) => {
  if (candidates.length === 0) {
    out.handle = null;
    return;
  }
  let sumX = 0;
  let sumZ = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    sumX += candidates.entries[i]!.x;
    sumZ += candidates.entries[i]!.z;
  }
  const cx = sumX / candidates.length;
  const cz = sumZ / candidates.length;
  // Tie-break: the lowest-index candidate nearest the centroid (R-5.6). The
  // candidates are ascending by index, so first-wins on equal distance is the
  // lowest-index rule.
  let best = candidates.entries[0]!;
  let bestD2 = squaredDistance(cx, cz, best.x, best.z);
  for (let i = 1; i < candidates.length; i += 1) {
    const entry = candidates.entries[i]!;
    const d2 = squaredDistance(cx, cz, entry.x, entry.z);
    if (d2 < bestD2) {
      best = entry;
      bestD2 = d2;
    }
  }
  world.clampToGround(cx, query.origin.y, cz, out.point);
  out.handle = best.handle;
};

const selfCentered: Resolver = (_world, query, _candidates, _rng, out) => {
  out.handle = null;
  setPoint(out, query.origin.x, query.origin.z, query.origin.y);
};

/**
 * The strategy → resolver table (`02` §5.6: behaviour is registry-keyed, not a
 * `switch` branch). Adding a strategy is a new entry here, never an edit to a
 * dispatcher.
 */
export const resolvers = {
  nearest,
  lowest_health: lowestHealth,
  highest_health: highestHealth,
  random_valid: randomValid,
  directional,
  ground_targeted: groundTargeted,
  self_centered: selfCentered,
} satisfies Record<TargetStrategy, Resolver>;
