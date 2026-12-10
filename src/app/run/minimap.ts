/**
 * `app/run/minimap` — builds the HUD minimap view-model (`08` §6.10, `R-28.16`) from the snapshot
 * the run already draws: the player's position and facing, the enemy, elite and boss rows, the
 * live portal, the current region's walls and the camera's yaw. L6. Nothing is drawn here and
 * nothing reaches the sim; the result is a plain {@link MinimapView} the run owner hands to the
 * store, and only when its picture changed. The work buffers are allocated once, so a publish
 * that changes nothing allocates nothing.
 */

import { MESH_KIND, type RenderSnapshot } from "@/core/contracts";
import { MAP_DEFS, type RegionKey } from "@/content/maps";
import {
  MINIMAP_ENEMY_PINS_MAX,
  MINIMAP_MARK_PINS_MAX,
  MINIMAP_PUBLISH_S,
  MINIMAP_RIM_PCT,
  minimapPoint,
  quantizeAngleDeg,
  quantizePct,
  type MinimapBounds,
  type MinimapPin,
  type MinimapPinKind,
  type MinimapView,
} from "@/ui";

/** The row stride of `RenderSnapshot.entities` (`[index, x, y, z, rotY, meshKind, tint]`). */
const LANES = 7;

/** The builder of the minimap view-model. */
export interface MinimapProjector {
  /** The current view-model, or `null` before the first publish; replaced, never mutated. */
  readonly state: MinimapView | null;
  /**
   * Advance by `dtSeconds` of real frame time and rebuild from `snapshot` for a camera looking
   * along yaw `yaw`, inside the region `regionNameKey` (`null` draws no walls). Returns whether
   * {@link MinimapProjector.state} changed.
   */
  update(
    snapshot: Readonly<RenderSnapshot>,
    yaw: number,
    regionNameKey: string | null,
    dtSeconds: number,
  ): boolean;
  /** Back to nothing (a new run). */
  reset(): void;
}

/** `R-28.16`: the walls of the region `key` (`RegionDef.bounds`), or `null` for an unknown key. */
export function regionBounds(key: string | null): MinimapBounds | null {
  if (key === null) return null;
  for (let m = 0; m < MAP_DEFS.length; m += 1) {
    const region = MAP_DEFS[m]!.regions.get(key as RegionKey);
    if (region !== undefined) return region.bounds;
  }
  return null;
}

function isBossKind(kind: number): boolean {
  return kind === MESH_KIND.BOSS || kind === MESH_KIND.BOSS_FINAL;
}

function isEliteKind(kind: number): boolean {
  return kind === MESH_KIND.ENEMY_ELITE || kind === MESH_KIND.ELITE_STORMSHELL;
}

function isEnemyKind(kind: number): boolean {
  return (
    kind === MESH_KIND.ENEMY_BASIC ||
    kind === MESH_KIND.ENEMY_FAST ||
    kind === MESH_KIND.ENEMY_TANK ||
    kind === MESH_KIND.ENEMY_RANGED ||
    kind === MESH_KIND.ENEMY_EXPLOSIVE ||
    kind === MESH_KIND.ENEMY_TREASURE
  );
}

/** A ranked list of face points: kept sorted by rank, at most `capacity` long. */
interface Ranked {
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly rank: Float64Array;
  count: number;
}

function ranked(capacity: number): Ranked {
  return {
    x: new Float64Array(capacity),
    y: new Float64Array(capacity),
    rank: new Float64Array(capacity),
    count: 0,
  };
}

/** Insert `(x, y)` by ascending `rank`; past the capacity the highest rank falls off. */
function offer(list: Ranked, x: number, y: number, rank: number): void {
  const cap = list.rank.length;
  let at = list.count;
  while (at > 0 && list.rank[at - 1]! > rank) at -= 1;
  if (at >= cap) return;
  const last = list.count < cap ? list.count : cap - 1;
  for (let k = last; k > at; k -= 1) {
    list.x[k] = list.x[k - 1]!;
    list.y[k] = list.y[k - 1]!;
    list.rank[k] = list.rank[k - 1]!;
  }
  list.x[at] = x;
  list.y[at] = y;
  list.rank[at] = rank;
  if (list.count < cap) list.count += 1;
}

/** The kind of a mark: bosses rank below 100, the portal at 100, elites above it by radius. */
function markKind(rank: number): MinimapPinKind {
  return rank < 100 ? "boss" : rank === 100 ? "objective" : "elite";
}

/** Draw order on the face: enemies, then elites, then the portal, then bosses on top. */
const MARK_ORDER: readonly MinimapPinKind[] = ["elite", "objective", "boss"];
/** The kind every enemy pin carries. */
const ENEMY_PIN: MinimapPinKind = "enemy";

/** Build a projector. */
export function createMinimapProjector(): MinimapProjector {
  let state: MinimapView | null = null;
  let sincePublish = MINIMAP_PUBLISH_S;
  const point = [0, 0, 0];
  const enemies = ranked(MINIMAP_ENEMY_PINS_MAX);
  const marks = ranked(MINIMAP_MARK_PINS_MAX);
  const walls = new Float64Array(8);
  let hasWalls = false;
  const cornerX = new Float64Array(4);
  const cornerZ = new Float64Array(4);

  /** Snap `point` onto the face; one past the rim is pulled onto it when `toRim`. */
  function clampToRim(toRim: boolean): boolean {
    const r = point[2]!;
    if (r <= MINIMAP_RIM_PCT) return true;
    if (!toRim) return false;
    const k = MINIMAP_RIM_PCT / r;
    point[0] = 50 + (point[0]! - 50) * k;
    point[1] = 50 + (point[1]! - 50) * k;
    return true;
  }

  /** The bearing of `point` on the face: 0 is up, clockwise positive, snapped. */
  function bearingOfPoint(): number {
    return quantizeAngleDeg((Math.atan2(point[0]! - 50, 50 - point[1]!) * 180) / Math.PI);
  }

  /** Whether the work buffers draw the same picture as `state`. */
  function unchanged(headingDeg: number, northDeg: number): boolean {
    if (state === null) return false;
    if (state.headingDeg !== headingDeg || state.northDeg !== northDeg) return false;
    if ((state.walls !== null) !== hasWalls) return false;
    if (state.walls !== null) {
      for (let i = 0; i < 8; i += 1) if (state.walls[i] !== walls[i]) return false;
    }
    if (state.pins.length !== enemies.count + marks.count) return false;
    let p = 0;
    for (let i = 0; i < enemies.count; i += 1, p += 1) {
      const pin = state.pins[p]!;
      if (pin.kind !== ENEMY_PIN || pin.xPct !== enemies.x[i] || pin.yPct !== enemies.y[i]) {
        return false;
      }
    }
    for (let o = 0; o < MARK_ORDER.length; o += 1) {
      for (let i = 0; i < marks.count; i += 1) {
        if (markKind(marks.rank[i]!) !== MARK_ORDER[o]) continue;
        const pin = state.pins[p]!;
        if (pin.kind !== MARK_ORDER[o] || pin.xPct !== marks.x[i] || pin.yPct !== marks.y[i]) {
          return false;
        }
        p += 1;
      }
    }
    return true;
  }

  function publish(headingDeg: number, northDeg: number): MinimapView {
    const pins: MinimapPin[] = [];
    for (let i = 0; i < enemies.count; i += 1) {
      pins.push({ kind: ENEMY_PIN, xPct: enemies.x[i]!, yPct: enemies.y[i]! });
    }
    for (let o = 0; o < MARK_ORDER.length; o += 1) {
      for (let i = 0; i < marks.count; i += 1) {
        const kind = markKind(marks.rank[i]!);
        if (kind === MARK_ORDER[o]) pins.push({ kind, xPct: marks.x[i]!, yPct: marks.y[i]! });
      }
    }
    return { headingDeg, northDeg, walls: hasWalls ? Array.from(walls) : null, pins };
  }

  return {
    get state(): MinimapView | null {
      return state;
    },
    update(snapshot, yaw, regionNameKey, dtSeconds): boolean {
      if (dtSeconds > 0) sincePublish += dtSeconds;
      if (sincePublish < MINIMAP_PUBLISH_S) return false;
      sincePublish = 0;

      const px = snapshot.player.x;
      const pz = snapshot.player.z;
      enemies.count = 0;
      marks.count = 0;
      const rows = Math.min(
        snapshot.entityHandles.length,
        Math.floor(snapshot.entities.length / LANES),
      );
      for (let i = 0; i < rows; i += 1) {
        const base = i * LANES;
        const kind = snapshot.entities[base + 5]!;
        const boss = isBossKind(kind);
        const elite = !boss && isEliteKind(kind);
        if (!boss && !elite && !isEnemyKind(kind)) continue;
        minimapPoint(
          snapshot.entities[base + 1]! - px,
          snapshot.entities[base + 3]! - pz,
          yaw,
          point,
        );
        const r = point[2]!;
        if (!clampToRim(boss)) continue;
        const x = quantizePct(point[0]!);
        const y = quantizePct(point[1]!);
        if (boss) offer(marks, x, y, r < 99 ? r : 99);
        else if (elite) offer(marks, x, y, 101 + r);
        else offer(enemies, x, y, r);
      }
      if (snapshot.portalLive) {
        minimapPoint(snapshot.portal.x - px, snapshot.portal.z - pz, yaw, point);
        clampToRim(true);
        offer(marks, quantizePct(point[0]!), quantizePct(point[1]!), 100);
      }

      const bounds = regionBounds(regionNameKey);
      hasWalls = bounds !== null;
      if (bounds !== null) {
        cornerX[0] = bounds.minX;
        cornerX[1] = bounds.maxX;
        cornerX[2] = bounds.maxX;
        cornerX[3] = bounds.minX;
        cornerZ[0] = bounds.minZ;
        cornerZ[1] = bounds.minZ;
        cornerZ[2] = bounds.maxZ;
        cornerZ[3] = bounds.maxZ;
        for (let c = 0; c < 4; c += 1) {
          minimapPoint(cornerX[c]! - px, cornerZ[c]! - pz, yaw, point);
          walls[c * 2] = quantizePct(point[0]!);
          walls[c * 2 + 1] = quantizePct(point[1]!);
        }
      }

      minimapPoint(Math.sin(snapshot.player.rotY), Math.cos(snapshot.player.rotY), yaw, point);
      const headingDeg = bearingOfPoint();
      minimapPoint(0, 1, yaw, point);
      const northDeg = bearingOfPoint();

      if (unchanged(headingDeg, northDeg)) return false;
      state = publish(headingDeg, northDeg);
      return true;
    },
    reset(): void {
      state = null;
      sincePublish = MINIMAP_PUBLISH_S;
      enemies.count = 0;
      marks.count = 0;
    },
  };
}
