/**
 * `sim/ai/flow-field` — the coarse static-nav flow field that unsticks enemies blocked by big
 * terrain features (ponds, ridges, rock walls) on the bigger maps (`docs/design/24-terrain-maps.md`,
 * the R-11.4 amendment in D-672).
 *
 * **Scope.** Enemies keep their local avoidance (`R-11.8`). Only an enemy whose forward probe is
 * blocked, and whose target is the field's goal, reads this field: instead of the perpendicular tangent it steers toward the neighbouring
 * cell that is closer to the player. Nothing else about the movement pipeline changes.
 *
 * **The field.** The region's bounds are cut into {@link NAV_CELL_M} cells. A cell is blocked when
 * its centre lies in a solid taller than a step grown by {@link NAV_CLEARANCE_M} (so a body fits
 * through a gap the field routes through). The grown solid is wider than a cell, so a wall never
 * leaks; blocking every cell it merely overlapped sealed gaps a body walks through (D-694). {@link FlowField.refresh} floods a 4-connected breadth-first
 * distance from the player's cell, every {@link FLOW_REFRESH_TICKS} ticks, on the absolute tick —
 * about 14 400 cell visits for a 240 m arena, no allocation. {@link FlowField.direction} picks the
 * lowest-distance of 8 neighbours in a fixed order (strict `<`, so ties go to the first), which
 * makes both calls pure functions of the player's cell and the region.
 *
 * **Determinism (`AGENTS.md` §4, R-16.6).** Integer queue, fixed neighbour order, no clock, no
 * randomness, no float comparison that depends on order. The blocked grid is derived from immutable
 * content and cached per solid set.
 */

import { MAX_STEP_HEIGHT_M } from "@/content/hazards";
import type { SolidSet } from "../world";

/** Nav cell edge, metres (D-694: 4 m cells sealed gaps of up to about 10 m that a body walks through). */
export const NAV_CELL_M = 2;
/** How far a solid is grown before it blocks a cell, metres: a body's radius with a margin. */
export const NAV_CLEARANCE_M = 1.2;
/** A boss's field is grown this far instead: the widest boss body (Rootheart, 2.0 m) plus {@link NAV_CLEARANCE_M}. */
export const BOSS_NAV_CLEARANCE_M = 3.2;
/** The field is rebuilt on every tick that is a multiple of this. */
export const FLOW_REFRESH_TICKS = 15;

interface NavGrid {
  readonly minX: number;
  readonly minZ: number;
  readonly cols: number;
  readonly rows: number;
  readonly blocked: Uint8Array;
}

const gridCache = new WeakMap<SolidSet, Map<number, NavGrid>>();

/** The bounds a nav grid covers. */
export interface NavBounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

function gridFor(solids: SolidSet, bounds: NavBounds, clearance: number): NavGrid {
  let byClearance = gridCache.get(solids);
  if (byClearance === undefined) {
    byClearance = new Map();
    gridCache.set(solids, byClearance);
  }
  const hit = byClearance.get(clearance);
  if (hit !== undefined) return hit;
  const cols = Math.ceil((bounds.maxX - bounds.minX) / NAV_CELL_M);
  const rows = Math.ceil((bounds.maxZ - bounds.minZ) / NAV_CELL_M);
  const blocked = new Uint8Array(cols * rows);
  for (const box of solids.boxes) {
    if (box.isRamp || box.maxY - solids.floorY <= MAX_STEP_HEIGHT_M) continue;
    // A cell is blocked when its centre lies in the grown solid: a body standing there would touch
    // it. Grown walls are wider than a cell, so no wall leaks between two centres.
    const c0 = Math.max(0, Math.ceil((box.minX - clearance - bounds.minX) / NAV_CELL_M - 0.5));
    const c1 = Math.min(
      cols - 1,
      Math.floor((box.maxX + clearance - bounds.minX) / NAV_CELL_M - 0.5),
    );
    const r0 = Math.max(0, Math.ceil((box.minZ - clearance - bounds.minZ) / NAV_CELL_M - 0.5));
    const r1 = Math.min(
      rows - 1,
      Math.floor((box.maxZ + clearance - bounds.minZ) / NAV_CELL_M - 0.5),
    );
    for (let r = r0; r <= r1; r += 1) for (let c = c0; c <= c1; c += 1) blocked[r * cols + c] = 1;
  }
  const built: NavGrid = { minX: bounds.minX, minZ: bounds.minZ, cols, rows, blocked };
  byClearance.set(clearance, built);
  return built;
}

/** The 8 neighbours, in the fixed order ties resolve by: orthogonal first, then diagonal. */
const DC = [1, -1, 0, 0, 1, 1, -1, -1] as const;
const DR = [0, 0, 1, -1, 1, -1, 1, -1] as const;

/** One sim's flow field state. Rewritten in place; holds nothing the sim hashes. */
export class FlowField {
  private grid: NavGrid | null = null;
  private dist = new Int16Array(0);
  private queue = new Int32Array(0);
  private builtTick = -1;
  private ready = false;
  private goalX = Number.NaN;
  private goalZ = Number.NaN;

  private readonly clearance: number;

  /** `clearance`: how far solids are grown, metres; {@link BOSS_NAV_CLEARANCE_M} for bosses. */
  constructor(clearance: number = NAV_CLEARANCE_M) {
    this.clearance = clearance;
  }

  /** Rebuild the field toward `(px, pz)` when the tick is a refresh tick or the region changed. */
  refresh(solids: SolidSet, bounds: NavBounds, tick: number, px: number, pz: number): void {
    this.goalX = px;
    this.goalZ = pz;
    const grid = gridFor(solids, bounds, this.clearance);
    if (grid !== this.grid) {
      this.grid = grid;
      this.dist = new Int16Array(grid.cols * grid.rows);
      this.queue = new Int32Array(grid.cols * grid.rows);
      this.builtTick = -1;
      this.ready = false;
    }
    if (this.builtTick === tick || (this.ready && tick % FLOW_REFRESH_TICKS !== 0)) return;
    this.builtTick = tick;
    const { cols, rows, blocked } = grid;
    const dist = this.dist;
    dist.fill(-1);
    let pc = Math.floor((px - grid.minX) / NAV_CELL_M);
    let pr = Math.floor((pz - grid.minZ) / NAV_CELL_M);
    pc = pc < 0 ? 0 : pc >= cols ? cols - 1 : pc;
    pr = pr < 0 ? 0 : pr >= rows ? rows - 1 : pr;
    const queue = this.queue;
    let head = 0;
    let tail = 0;
    const start = pr * cols + pc;
    dist[start] = 0;
    queue[tail++] = start;
    while (head < tail) {
      const cell = queue[head++]!;
      const c = cell % cols;
      const r = (cell - c) / cols;
      const next = dist[cell]! + 1;
      for (let k = 0; k < 4; k += 1) {
        const nc = c + DC[k]!;
        const nr = r + DR[k]!;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const n = nr * cols + nc;
        if (dist[n] !== -1 || blocked[n] === 1) continue;
        dist[n] = next;
        queue[tail++] = n;
      }
    }
    this.ready = true;
  }

  /**
   * Whether the field leads to `(x, z)`: this tick's goal is that very point. A walker headed for
   * anyone else (a co-op player, a taunting summon, the hero in a defense run) must not follow it.
   */
  leadsTo(x: number, z: number): boolean {
    return this.ready && x === this.goalX && z === this.goalZ;
  }

  /**
   * Whether a straight walk from `(x, z)` to `(tx, tz)` crosses a blocked nav cell. The starting
   * cell is exempt (an enemy hugging a face stands in a grown cell), and so is the target's.
   */
  lineBlocked(x: number, z: number, tx: number, tz: number): boolean {
    const grid = this.grid;
    if (grid === null || !this.ready) return false;
    const { cols, rows, blocked } = grid;
    const clampC = (v: number): number => (v < 0 ? 0 : v >= cols ? cols - 1 : v);
    const clampR = (v: number): number => (v < 0 ? 0 : v >= rows ? rows - 1 : v);
    const c0 = clampC(Math.floor((x - grid.minX) / NAV_CELL_M));
    const r0 = clampR(Math.floor((z - grid.minZ) / NAV_CELL_M));
    const c1 = clampC(Math.floor((tx - grid.minX) / NAV_CELL_M));
    const r1 = clampR(Math.floor((tz - grid.minZ) / NAV_CELL_M));
    const dc = c1 > c0 ? c1 - c0 : c0 - c1;
    const dr = r1 > r0 ? r1 - r0 : r0 - r1;
    const sc = c0 < c1 ? 1 : -1;
    const sr = r0 < r1 ? 1 : -1;
    let err = dc - dr;
    let c = c0;
    let r = r0;
    while (c !== c1 || r !== r1) {
      const e2 = 2 * err;
      if (e2 > -dr) {
        err -= dr;
        c += sc;
      }
      if (e2 < dc) {
        err += dc;
        r += sr;
      }
      if ((c !== c1 || r !== r1) && blocked[r * cols + c] === 1) return true;
    }
    return false;
  }

  /**
   * The unit direction from `(x, z)` toward the neighbouring cell closest to the player, written
   * into `out`. Returns `false` when the cell is unreachable, is the player's cell or no field is
   * built, so the caller keeps its local avoidance.
   */
  direction(x: number, z: number, out: { x: number; z: number }): boolean {
    const grid = this.grid;
    if (grid === null || !this.ready) return false;
    const { cols, rows, blocked } = grid;
    let c = Math.floor((x - grid.minX) / NAV_CELL_M);
    let r = Math.floor((z - grid.minZ) / NAV_CELL_M);
    c = c < 0 ? 0 : c >= cols ? cols - 1 : c;
    r = r < 0 ? 0 : r >= rows ? rows - 1 : r;
    const here = this.dist[r * cols + c]!;
    // A cell inside a grown solid (the enemy is hugging the face) has no distance of its own:
    // it follows its best neighbour all the same.
    let best = here === -1 ? 32767 : here;
    let bc = -1;
    let br = -1;
    for (let k = 0; k < 8; k += 1) {
      const nc = c + DC[k]!;
      const nr = r + DR[k]!;
      if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const d = this.dist[nr * cols + nc]!;
      if (d === -1 || d >= best) continue;
      if (k >= 4 && (blocked[r * cols + nc] === 1 || blocked[nr * cols + c] === 1)) continue;
      best = d;
      bc = nc;
      br = nr;
    }
    if (bc === -1) return false;
    const tx = grid.minX + (bc + 0.5) * NAV_CELL_M - x;
    const tz = grid.minZ + (br + 0.5) * NAV_CELL_M - z;
    const len = Math.sqrt(tx * tx + tz * tz);
    if (!(len > 1e-6)) return false;
    out.x = tx / len;
    out.z = tz / len;
    return true;
  }
}
