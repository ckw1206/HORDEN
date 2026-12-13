/**
 * `render/scene/snapshot-bridge` — the instance data bridge from a `RenderSnapshot` to
 * per-kind instance pools (`09` §4, `R-2.12`). L4, headless: it reads a snapshot and
 * writes only its own buffers, never sim state.
 *
 * ## Interpolation
 *
 * The bridge keeps the packed rows of the previous **tick** (`prev`) and the most recent
 * one (`last`). When a snapshot arrives with a new `tick`, `last` becomes `prev` and the
 * snapshot is copied into `last`. A frame that ran no tick (a display faster than the sim)
 * therefore still blends the same two ticks, so motion stays smooth as `alpha` advances.
 * A frame that stepped several ticks leaves `prev` that many ticks back; the blend factor then
 * spans the gap so the drawn moment stays `tick - 1 + alpha` and motion does not stall and jump.
 * The snapshot's own arrays are reused by the sim's double buffer, so they are copied, never
 * held by reference.
 *
 * Rows match by the lossless packed handle (`R-16.7`), never by position, so a recycled
 * slot is a new entity and never blends from the old one. Rows are ascending by slot index
 * (`R-2.11`), so matching is a single merge walk over both blocks. A row present only in the
 * snapshot is drawn at its current transform (it pops in); a row present only in `prev` is
 * not drawn.
 *
 * ## Facing
 *
 * The sim leaves an enemy row's yaw column unwritten; a creature's mesh heading is derived
 * here from the movement published between `prev` and `last` (`R-2.12`), blended across
 * `alpha` the way position is, and held while a tick publishes no movement — so a mesh
 * faces the direction it actually travelled and a standing mesh keeps its last facing.
 * Boss rows are excluded: a boss's facing is owned by the boss aim path (`R-12.14`), so the
 * lane's published yaw column is drawn as-is. This is view math; it never feeds back into
 * core state.
 *
 * An enemy's drawn yaw then follows that heading through a critically damped spring with a
 * rate cap and a dead-zone (`R-28.6`), once per frame per slot, so a mesh turns instead of
 * snapping. A frame with no time step snaps to the heading.
 *
 * ## Shadows
 *
 * Every drawn player and enemy row also writes one disc into the bridge's shadow pool (`R-28.1`):
 * at the row's ground height, sized from its model's footprint and its drawn width, faded and
 * shrunk by its height above the ground. The renderer draws the pool as one instanced mesh.
 *
 * ## Animation
 *
 * (The animator's work follows.)
 *
 * With an {@link Animator} the bridge hands it each drawn row's interpolated pose, and the
 * animator writes the instance matrix (idle bob, walk squash, lean, spawn pop) and scales
 * the colour for a hit flash (`09` §10.10). Without one a row is drawn at its pose.
 *
 * ## Allocation
 *
 * Every buffer is sized once from the cap rules and reused. {@link SnapshotBridge.update}
 * writes into them and allocates nothing (`09` §4.4, `AGENTS.md` §4).
 */

import { sampleTerrainInto, type TerrainGrid } from "@/core/math";
import type { RenderSnapshot } from "@/core/contracts";
import { XP_ORB_COLORS, XP_ORB_SCALE, xpOrbTier } from "@/render/feedback";
import {
  PALETTE_LINEAR,
  YAW_DEADZONE_DEG,
  YAW_RATE_MAX_DEG_S,
  YAW_SMOOTH_S,
  srgbToLinear,
  type Animator,
} from "@/render/models";
import {
  COLOR_FLOATS,
  MATRIX_FLOATS,
  ACT_FLOATS,
  POSE_FLOATS,
  createInstancePool,
  type InstancePool,
} from "./instance-pool";
import { writeTintColor } from "./palette";
import { PROJECTILE_SET_OF_TINT, writeProjectileTint } from "./projectile-tint";
import {
  arrowGlowFor,
  arrowGlowIndex,
  createAttachedBodies,
  liveSetIndex,
  type AttachedBodies,
} from "@/render/effects";
import {
  ENEMY_INSTANCE_CAPACITY,
  LOOT_INSTANCE_CAPACITY,
  PERF_TIERS,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
  RENDER_DISTANCE_M,
  SHADOW_FADE_HEIGHT_M,
  SHADOW_HEIGHT_SHRINK,
  SHADOW_INSTANCES_MAX,
  SHADOW_LIFT_M,
  SHADOW_OPACITY,
  SHADOW_RADIUS_FRAC,
  SHADOW_RADIUS_MAX_M,
  SHADOW_RADIUS_MIN_M,
  TWO_PI,
  lodDistanceM,
} from "./scene-config";
import type { LodPlan } from "./lod";
import { MESH_KIND, VISUALS, visualIndexForMeshKind } from "./visuals";

/** High tier, no near-enemy cap: the plan a bridge uses when none is given (`13` §9.2). */
const DEFAULT_LOD_PLAN: LodPlan = {
  distanceM: lodDistanceM(PERF_TIERS.high.lodBias),
  nearCap: ENEMY_INSTANCE_CAPACITY,
};

/**
 * R-24.5 — per XP orb tier, the instance colour that turns the orb's `orb_xp` body into the
 * tier's colour (the instance colour multiplies the vertex colour), three linear floats each.
 */
const XP_TIER_TINT: Float32Array = (() => {
  const out = new Float32Array(XP_ORB_COLORS.length * 3);
  const body = PALETTE_LINEAR.orb_xp;
  for (let t = 0; t < XP_ORB_COLORS.length; t += 1) {
    const hex = XP_ORB_COLORS[t]!;
    out[t * 3] = srgbToLinear(((hex >> 16) & 0xff) / 255) / body[0];
    out[t * 3 + 1] = srgbToLinear(((hex >> 8) & 0xff) / 255) / body[1];
    out[t * 3 + 2] = srgbToLinear((hex & 0xff) / 255) / body[2];
  }
  return out;
})();

/**
 * R-24.5 — draw the orb in `pool`'s last acquired slot at its tier: the tier's scale on the
 * instance matrix and the tier's colour on the instance colour, together. The collection
 * radius is the sim's and does not change.
 */
export function applyXpOrbTier(pool: InstancePool, value: number): void {
  const slot = pool.live - 1;
  if (slot < 0) return;
  const tier = xpOrbTier(value);
  const scale = XP_ORB_SCALE[tier]!;
  const m = slot * MATRIX_FLOATS;
  for (let k = 0; k < 11; k += 1) {
    if (k !== 3 && k !== 7) pool.matrices[m + k] = pool.matrices[m + k]! * scale;
  }
  const c = slot * COLOR_FLOATS;
  pool.colors[c] = pool.colors[c]! * XP_TIER_TINT[tier * 3]!;
  pool.colors[c + 1] = pool.colors[c + 1]! * XP_TIER_TINT[tier * 3 + 1]!;
  pool.colors[c + 2] = pool.colors[c + 2]! * XP_TIER_TINT[tier * 3 + 2]!;
}

/** Lanes per packed entity row: `[index, x, y, z, rotY, meshKind, tint]` (`02` §9.1). */
export const ENTITY_LANES = 7;

/**
 * Most rows the bridge reads from one snapshot: every pooled class at its cap, plus the
 * player. Rows beyond it are ignored and counted, never grown into.
 */
export const MAX_SNAPSHOT_ROWS =
  ENEMY_INSTANCE_CAPACITY +
  PROJECTILE_INSTANCE_CAPACITY +
  POOL_ORB_CAPACITY +
  LOOT_INSTANCE_CAPACITY +
  PLAYER_INSTANCE_CAPACITY;

const TWO_POW_32 = 4294967296;

/** The interpolated player pose the camera follows. */
export interface PlayerPose {
  /** The visual lane the player row was drawn in. */
  lane: number;
  x: number;
  y: number;
  z: number;
  rotY: number;
}

/** Counters for the last {@link SnapshotBridge.update}. */
export interface BridgeStats {
  /** Rows written into pools. */
  drawn: number;
  /** Rows skipped by the distance cull (`13` §7.5). */
  culled: number;
  /** Drawn rows that took the coarse level of their lane (`13` §7.5). */
  coarse: number;
  /** Rows refused by a full pool (drop and count, `13` §3). */
  dropped: number;
  /** Rows beyond {@link MAX_SNAPSHOT_ROWS}, or with a non-finite transform. */
  skipped: number;
  /** Rows blended between `prev` and the snapshot. */
  blended: number;
  /** Rows present only in the snapshot. */
  spawned: number;
  /** `R-21.14`: projectile bodies drawn with an arrow attribute's glow. */
  glowing: number;
  /** `R-21.14`: the glow index (`arrow-glow`) of the last glowing body, `-1` when none glowed. */
  glow: number;
}

/** The bridge: one pool per registry kind, refilled each frame. */
export interface SnapshotBridge {
  /** The animation driver the bridge feeds, or `null` when rows are drawn static. */
  readonly animator: Animator | null;
  /** One pool per entry of `VISUALS`, in registry order. */
  readonly pools: readonly InstancePool[];
  /**
   * One pool per entry of `VISUALS` for the coarse level, or `null` for a lane that declares
   * none (`13` §7.5).
   */
  readonly farPools: readonly (InstancePool | null)[];
  /**
   * The blob shadow discs of the last update (`R-28.1`): each slot's matrix places and sizes a
   * unit disc on the ground and the red channel of its colour is the disc's opacity.
   */
  readonly shadows: InstancePool;
  /**
   * The projectile bodies of the last update (`R-32.2`): one per drawn projectile row whose skill
   * has an attached effect body, at the row's position and heading. The generic bolt's own row is
   * collapsed so only the body draws.
   */
  readonly attached: AttachedBodies;
  /** The player's pose from the last update. */
  readonly player: Readonly<PlayerPose>;
  /**
   * D-651: a player projectile leaves the cast socket (the Mage's staff hand), not the feet. The
   * sim's muzzle stays at the caster's feet, so a projectile row is drawn `liftM` higher, easing
   * back to its flight height over `fadeM` metres from the player. `liftM` 0 draws as published.
   */
  readonly launch: { liftM: number; fadeM: number };
  /**
   * The current map's heightfield, or `null` on flat ground. A blob shadow is a flat disc, so on a
   * slope it is lifted by the rise under its rim, or the uphill half sinks into the hill.
   */
  readonly terrain: { grid: TerrainGrid | null };
  readonly stats: Readonly<BridgeStats>;
  /**
   * Rebuild every pool from `snapshot`, interpolating with `snapshot.alpha`. Rows farther
   * than `cullDistanceM` from the player are skipped; the player is never culled.
   * `dtSeconds` is the frame time the enemy turn spring advances by (`R-28.6`); without one
   * the yaw snaps to the heading.
   */
  update(snapshot: Readonly<RenderSnapshot>, cullDistanceM?: number, dtSeconds?: number): void;
  /**
   * Stop drawing the row of `handle` for the next {@link HIDDEN_ROW_S} seconds of frame time. A
   * killed enemy stays in the snapshot through its `DYING` window (`R-7.6`) while its death ghost
   * plays, so the live row would draw beside the ghost as a second, standing body.
   */
  hide(handle: number): void;
  /** Forget the previous ticks (a new run). */
  reset(): void;
}

/** How long a hidden row stays hidden, seconds: past the `DYING` window (`R-7.6`, 0.4 s). */
export const HIDDEN_ROW_S = 1;
/** Hidden rows at once; a hide past the cap replaces the oldest. */
const HIDDEN_ROW_MAX = 128;

/** One tick's retained rows. */
interface TickBlock {
  lanes: Float32Array;
  handles: Float64Array;
  count: number;
}

function createTickBlock(rowCapacity: number): TickBlock {
  return {
    lanes: new Float32Array(rowCapacity * ENTITY_LANES),
    handles: new Float64Array(rowCapacity),
    count: 0,
  };
}

/** The slot index inside a packed `R-16.7` handle (`generation × 2³² + index`). */
export function slotOfHandle(handle: number): number {
  return handle % TWO_POW_32;
}

/** Blend two positions. */
export function lerp(prev: number, curr: number, alpha: number): number {
  return prev + (curr - prev) * alpha;
}

/**
 * Blend two yaws along the shortest arc (`09` §4.2), so a turn across ±π is a few degrees
 * rather than a near-full spin.
 */
export function angleLerp(prev: number, curr: number, alpha: number): number {
  let delta = curr - prev;
  delta -= TWO_PI * Math.round(delta / TWO_PI);
  return prev + delta * alpha;
}

/**
 * The mesh yaw that faces the published movement `(deltaX, deltaZ)`: yaw `0` faces +Z and
 * a positive yaw turns +Z toward +X (`09` §11.3, the forward convention of `R-14.7`), so
 * the angle reads `atan2` of `(x, z)`. A pair that is exactly zero returns `held`: a
 * standing instance keeps its last facing instead of snapping to the angle of a zero
 * vector. View math only — derived headings never feed back into core state.
 */
export function headingFromDelta(deltaX: number, deltaZ: number, held: number): number {
  if (deltaX === 0 && deltaZ === 0) return held;
  return Math.atan2(deltaX, deltaZ);
}

/**
 * Write the column-major matrix `T(x,y,z) · Ry(rotY) · S(sx,sy,sz)` into
 * `out[offset..offset+15]`. `rotY = 0` faces +Z (`09` §11.3); a positive yaw turns +Z toward +X,
 * the forward convention of `R-14.7`.
 */
export function composeInstanceMatrix(
  out: Float32Array,
  offset: number,
  x: number,
  y: number,
  z: number,
  rotY: number,
  sx: number,
  sy: number,
  sz: number,
): void {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  out[offset] = c * sx;
  out[offset + 1] = 0;
  out[offset + 2] = -s * sx;
  out[offset + 3] = 0;
  out[offset + 4] = 0;
  out[offset + 5] = sy;
  out[offset + 6] = 0;
  out[offset + 7] = 0;
  out[offset + 8] = s * sz;
  out[offset + 9] = 0;
  out[offset + 10] = c * sz;
  out[offset + 11] = 0;
  out[offset + 12] = x;
  out[offset + 13] = y;
  out[offset + 14] = z;
  out[offset + 15] = 1;
}

/**
 * Build the bridge. `rowCapacity` bounds the rows read per snapshot and defaults to
 * {@link MAX_SNAPSHOT_ROWS}; pool capacities come from the registry.
 */
export function createSnapshotBridge(
  rowCapacity: number = MAX_SNAPSHOT_ROWS,
  animator: Animator | null = null,
  lod: LodPlan = DEFAULT_LOD_PLAN,
): SnapshotBridge {
  const pools: InstancePool[] = [];
  const farPools: (InstancePool | null)[] = [];
  for (let i = 0; i < VISUALS.length; i += 1) {
    const visual = VISUALS[i]!;
    pools.push(createInstancePool(visual.capacity));
    farPools.push(visual.hasLod ? createInstancePool(visual.capacity) : null);
  }
  const lodDistanceSq = lod.distanceM * lod.distanceM;
  const playerVisual: number = MESH_KIND.PLAYER;
  // The class lane of the last player row drawn. Once the player despawns (`R-7.6`) the block
  // carries no player row, and the player keeps this lane, so the class model that plays the
  // death clip (`R-27.13`) stays the run's class; `MESH_KIND.PLAYER` only before any row is seen.
  let classLane: number = playerVisual;
  const xpOrbVisual: number = MESH_KIND.XP_ORB;
  const projectileVisual: number = MESH_KIND.UNSPECIFIED_OR_PROJECTILE;
  /** Height a launched Mage bolt keeps above its sim row after leaving the hand, metres. */
  const FLIGHT_HEIGHT_M = 0.9;
  const launch = { liftM: 0, fadeM: 5 };
  const terrain: { grid: TerrainGrid | null } = { grid: null };
  const rim = new Float64Array(5);

  let prev = createTickBlock(rowCapacity);
  let last = createTickBlock(rowCapacity);
  let hasPrev = false;
  let hasLast = false;
  let lastTick = 0;
  // The tick `prev` holds. It is `lastTick - 1` only when no frame skipped a tick; a frame that
  // stepped two or more ticks leaves a wider gap, and the blend below spans it.
  let prevTick = 0;

  // Derived movement heading per row slot: the heading held at the last publish and the
  // one before it, so a turn blends across `alpha` the way position does. Sized once from
  // the row cap and reused (`R-2.12`; `09` §4.4 forbids per-frame allocation). Enemy rows
  // answer to the pooled enemy store, so their slots stay inside the cap. The publish
  // stamp starts at `-1`, a value no snapshot tick carries, so every slot's first publish
  // — a run's very first tick included — seeds the heading from the row's published yaw.
  const headingHeld = new Float64Array(MAX_SNAPSHOT_ROWS);
  const headingPrev = new Float64Array(MAX_SNAPSHOT_ROWS);
  const headingTick = new Int32Array(MAX_SNAPSHOT_ROWS).fill(-1);

  // The turn spring of each enemy slot (`R-28.6`): the drawn yaw, its angular speed, the held
  // goal heading and whether the slot has been drawn since it was claimed.
  const yawCur = new Float64Array(MAX_SNAPSHOT_ROWS);
  const yawVel = new Float64Array(MAX_SNAPSHOT_ROWS);
  const yawGoal = new Float64Array(MAX_SNAPSHOT_ROWS);
  const yawSeen = new Uint8Array(MAX_SNAPSHOT_ROWS);
  const yawMaxRad = (YAW_RATE_MAX_DEG_S * Math.PI) / 180;
  const yawDeadzoneRad = (YAW_DEADZONE_DEG * Math.PI) / 180;

  // The heading of each projectile row, derived from its own movement: the published yaw of a
  // projectile is always 0, so a body that rides it would otherwise fly facing +Z (`R-32.2`).
  // Keyed by the row's index lane; the last position and tick are what a delta is read from.
  const PROJECTILE_HEADING_SLOTS = 1024;
  const projHeading = new Float64Array(PROJECTILE_HEADING_SLOTS);
  const projX = new Float64Array(PROJECTILE_HEADING_SLOTS);
  const projZ = new Float64Array(PROJECTILE_HEADING_SLOTS);
  const projTick = new Int32Array(PROJECTILE_HEADING_SLOTS).fill(-1);
  const shadows = createInstancePool(SHADOW_INSTANCES_MAX);
  const attached = createAttachedBodies(PROJECTILE_INSTANCE_CAPACITY);
  // The player's ground height: its height on the last grounded tick, held through a jump.
  const ground = new Float64Array(2);
  const GROUND_Y = 0;
  const GROUND_SET = 1;
  const shadowRadiusOf = new Float32Array(VISUALS.length);
  for (let i = 0; i < VISUALS.length; i += 1) {
    shadowRadiusOf[i] = Math.min(
      SHADOW_RADIUS_MAX_M,
      Math.max(SHADOW_RADIUS_MIN_M, VISUALS[i]!.footprintM * SHADOW_RADIUS_FRAC),
    );
  }

  const player: PlayerPose = { lane: 0, x: 0, y: 0, z: 0, rotY: 0 };
  const stats: BridgeStats = {
    drawn: 0,
    culled: 0,
    coarse: 0,
    dropped: 0,
    skipped: 0,
    blended: 0,
    glowing: 0,
    glow: -1,
    spawned: 0,
  };

  /**
   * Advance the turn spring of `slot` toward the heading `target` by `dt` seconds and return
   * nothing: the drawn yaw is left in `yawCur[slot]` (`R-28.6`). A critically damped spring of
   * time constant `YAW_SMOOTH_S`, its speed capped at `YAW_RATE_MAX_DEG_S`; a target within the
   * dead-zone of the held goal does not move the goal. No time step, or a slot not yet seen,
   * snaps.
   */
  function turn(slot: number, target: number, dt: number): void {
    if (yawSeen[slot] === 0 || !(dt > 0)) {
      yawSeen[slot] = 1;
      yawCur[slot] = target;
      yawGoal[slot] = target;
      yawVel[slot] = 0;
      return;
    }
    let gap = target - yawGoal[slot]!;
    gap -= TWO_PI * Math.round(gap / TWO_PI);
    if (gap > yawDeadzoneRad || gap < -yawDeadzoneRad) yawGoal[slot] = target;
    const cur = yawCur[slot]!;
    let toGoal = yawGoal[slot]! - cur;
    toGoal -= TWO_PI * Math.round(toGoal / TWO_PI);
    const goal = cur + toGoal;
    // Critically damped spring (the closed form of a smooth-damp step).
    const omega = 2 / YAW_SMOOTH_S;
    const x = omega * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const maxChange = yawMaxRad * YAW_SMOOTH_S;
    let change = cur - goal;
    change = change > maxChange ? maxChange : change < -maxChange ? -maxChange : change;
    const aim = cur - change;
    const temp = (yawVel[slot]! + omega * change) * dt;
    yawVel[slot] = (yawVel[slot]! - omega * temp) * decay;
    let out = aim + (change + temp) * decay;
    if (goal - cur > 0 === out > goal) {
      out = goal;
      yawVel[slot] = 0;
    }
    yawCur[slot] = out - TWO_PI * Math.round(out / TWO_PI);
  }

  /**
   * `R-28.1`: write the blob shadow of the row just drawn in `pool`'s slot `slot` for lane
   * `visualIndex`, standing on `groundY`. Its width is the drawn width of the row (the length of
   * the matrix's first column, so a pop, a squash and `R-1.18`'s scale carry over); its opacity
   * and radius fall with the height above the ground.
   */
  function writeShadow(
    pool: InstancePool,
    slot: number,
    visualIndex: number,
    x: number,
    y: number,
    z: number,
    groundY: number,
  ): void {
    const d = shadows.acquire();
    if (d < 0) return;
    const m = slot * MATRIX_FLOATS;
    const a = pool.matrices[m]!;
    const b = pool.matrices[m + 1]!;
    const c = pool.matrices[m + 2]!;
    const width = Math.sqrt(a * a + b * b + c * c);
    const above = y - groundY;
    const fade = above <= 0 ? 0 : above >= SHADOW_FADE_HEIGHT_M ? 1 : above / SHADOW_FADE_HEIGHT_M;
    const r = shadowRadiusOf[visualIndex]! * width * (1 - SHADOW_HEIGHT_SHRINK * fade);
    composeInstanceMatrix(
      shadows.matrices,
      d * MATRIX_FLOATS,
      x,
      groundY + SHADOW_LIFT_M,
      z,
      0,
      r,
      1,
      r,
    );
    const grid = terrain.grid;
    // Only the player's disc is sheared onto the slope: an enemy's is small and the sample is not free
    // per row (the frame budget allows no per-row allocation).
    if (grid !== null && r > 0 && VISUALS[visualIndex]!.cls === "player") {
      // A flat disc sinks into a slope: shear it onto the ground plane (gradient from the rim).
      sampleTerrainInto(grid, x + r, z, rim, 0);
      sampleTerrainInto(grid, x - r, z, rim, 1);
      sampleTerrainInto(grid, x, z + r, rim, 2);
      sampleTerrainInto(grid, x, z - r, rim, 3);
      sampleTerrainInto(grid, x, z, rim, 4);
      // The plane through the centre still sinks where the ground curves up (a hollow): lift it by
      // the larger bow of the rim over its chord.
      const bowX = (rim[0]! + rim[1]!) / 2 - rim[4]!;
      const bowZ = (rim[2]! + rim[3]!) / 2 - rim[4]!;
      const bow = bowX > bowZ ? bowX : bowZ;
      const at = d * MATRIX_FLOATS;
      if (bow > 0) shadows.matrices[at + 13] = groundY + SHADOW_LIFT_M + bow;
      shadows.matrices[at + 1] = (rim[0]! - rim[1]!) / 2;
      shadows.matrices[at + 9] = (rim[2]! - rim[3]!) / 2;
    }
    const k = d * COLOR_FLOATS;
    shadows.colors[k] = SHADOW_OPACITY * (1 - fade);
    shadows.colors[k + 1] = 0;
    shadows.colors[k + 2] = 0;
  }

  /** Write one drawn row into `pool` (a lane's near or far pool); returns whether a slot was free. */
  function emit(
    pool: InstancePool,
    visualIndex: number,
    handle: number,
    x: number,
    y: number,
    z: number,
    rotY: number,
    tint: number,
    groundY: number,
  ): boolean {
    const slot = pool.acquire();
    if (slot < 0) return false;
    pool.ids[slot] = handle;
    const colorBase = slot * COLOR_FLOATS;
    writeTintColor(pool.colors, colorBase, tint);
    if (animator !== null) {
      animator.apply(
        pool.matrices,
        slot * MATRIX_FLOATS,
        pool.colors,
        colorBase,
        visualIndex,
        handle,
        x,
        y,
        z,
        rotY,
        pool.poses,
        slot * POSE_FLOATS,
        pool.acts,
        slot * ACT_FLOATS,
      );
    } else {
      composeInstanceMatrix(
        pool.matrices,
        slot * MATRIX_FLOATS,
        x,
        y + VISUALS[visualIndex]!.liftM,
        z,
        rotY,
        1,
        1,
        1,
      );
    }
    const cls = VISUALS[visualIndex]!.cls;
    if (cls === "enemy" || cls === "player") writeShadow(pool, slot, visualIndex, x, y, z, groundY);
    return true;
  }

  // Handles whose live row is not drawn (`SnapshotBridge.hide`), each with its seconds left.
  const hiddenHandles = new Float64Array(HIDDEN_ROW_MAX);
  const hiddenLeft = new Float32Array(HIDDEN_ROW_MAX);
  let hiddenCount = 0;
  let hiddenNext = 0;

  return {
    animator,
    pools,
    farPools,
    shadows,
    attached,
    player,
    launch,
    terrain,
    stats,

    hide(handle: number): void {
      if (hiddenCount < HIDDEN_ROW_MAX) hiddenCount += 1;
      hiddenHandles[hiddenNext] = handle;
      hiddenLeft[hiddenNext] = HIDDEN_ROW_S;
      hiddenNext = hiddenNext + 1 === HIDDEN_ROW_MAX ? 0 : hiddenNext + 1;
    },

    reset(): void {
      hiddenCount = 0;
      hiddenNext = 0;
      hiddenLeft.fill(0);
      animator?.reset();
      hasPrev = false;
      hasLast = false;
      prev.count = 0;
      last.count = 0;
      // Forget derived headings too: a new run starts every mesh at the published yaw.
      headingHeld.fill(0);
      headingPrev.fill(0);
      headingTick.fill(-1);
      yawSeen.fill(0);
      ground[GROUND_SET] = 0;
      classLane = playerVisual;
      shadows.releaseAll();
    },

    update(
      snapshot: Readonly<RenderSnapshot>,
      cullDistanceM: number = RENDER_DISTANCE_M,
      dtSeconds: number = 0,
    ): void {
      const lanes = snapshot.entities;
      const handles = snapshot.entityHandles;
      const orbValues = snapshot.orbValues;
      const rows = Math.min(Math.floor(lanes.length / ENTITY_LANES), handles.length);
      const count = Math.min(rows, rowCapacity);
      const alphaRaw = snapshot.alpha;
      const alphaTick = alphaRaw > 0 ? (alphaRaw < 1 ? alphaRaw : 1) : 0;

      // Roll the tick blocks when a new tick arrives; a smaller tick is a new run.
      if (!hasLast || snapshot.tick < lastTick) {
        hasPrev = false;
        hasLast = false;
        // A new run: forget derived headings, exactly as `reset` does.
        headingHeld.fill(0);
        headingPrev.fill(0);
        headingTick.fill(-1);
        projTick.fill(-1);
        yawSeen.fill(0);
        ground[GROUND_SET] = 0;
        classLane = playerVisual;
      }
      if (!hasLast || snapshot.tick !== lastTick) {
        const recycled = prev;
        prev = last;
        last = recycled;
        hasPrev = hasLast;
        prevTick = lastTick;
        for (let i = 0, n = count * ENTITY_LANES; i < n; i += 1) last.lanes[i] = lanes[i]!;
        // Orbs and projectiles publish handle 0 and carry their pool slot in the slot lane; key
        // them by it, so a row matches its own previous row and never another handle-0 row.
        for (let i = 0; i < count; i += 1) {
          const h = handles[i]!;
          last.handles[i] = h !== 0 ? h : lanes[i * ENTITY_LANES]!;
        }
        last.count = count;
        lastTick = snapshot.tick;
        hasLast = true;
      }

      // The drawn moment is `tick - 1 + alpha` (R-2.12). `prev` holds the last tick a frame drew,
      // which is `tick - 1` only when no tick was skipped; a frame that stepped two ticks has
      // `prev` two ticks back, and `alpha` alone would hold the picture near `prev` and then jump,
      // so the factor spans the gap: (gap - 1 + alpha) / gap, equal to `alpha` for a gap of one.
      const gap = lastTick - prevTick;
      const alpha = hasPrev && gap > 1 ? (gap - 1 + alphaTick) / gap : alphaTick;

      if (hiddenCount > 0 && dtSeconds !== undefined && dtSeconds > 0) {
        for (let k = 0; k < hiddenCount; k += 1) hiddenLeft[k] = hiddenLeft[k]! - dtSeconds;
      }
      for (let v = 0; v < pools.length; v += 1) {
        pools[v]!.releaseAll();
        farPools[v]?.releaseAll();
      }
      shadows.releaseAll();
      attached.clear();
      // R-21.14: the active arrow attribute glows the basic attack's body in its colour.
      const arrowGlow = arrowGlowIndex(snapshot.arrowAttribute);
      stats.glowing = 0;
      stats.glow = -1;
      let nearEnemyRows = 0;
      stats.drawn = 0;
      stats.coarse = 0;
      stats.culled = 0;
      stats.dropped = 0;
      stats.skipped = rows - count;
      stats.blended = 0;
      stats.spawned = 0;

      const playerHandle: number = snapshot.player.handle;
      const cx = snapshot.player.x;
      const cy = snapshot.player.y;
      const cz = snapshot.player.z;
      const maxSq = cullDistanceM * cullDistanceM;
      let playerSeen = false;
      let p = 0;
      const prevLanes = prev.lanes;
      const prevHandles = prev.handles;
      const prevCount = hasPrev ? prev.count : 0;

      for (let i = 0; i < count; i += 1) {
        const base = i * ENTITY_LANES;
        const rawHandle = handles[i]!;
        const handle = rawHandle !== 0 ? rawHandle : lanes[base]!;
        const slot = slotOfHandle(handle);

        // Merge walk: skip previous rows with a lower slot, then test for this handle.
        while (p < prevCount && slotOfHandle(prevHandles[p]!) < slot) p += 1;
        let matched = -1;
        if (p < prevCount) {
          if (prevHandles[p] === handle) {
            matched = p;
            p += 1;
          } else if (slotOfHandle(prevHandles[p]!) === slot) {
            // Same slot, different generation: a recycled slot is a different entity.
            p += 1;
          }
        }

        let x = lanes[base + 1]!;
        let y = lanes[base + 2]!;
        let z = lanes[base + 3]!;
        let rotY = lanes[base + 4]!;
        if (matched >= 0) {
          const pb = matched * ENTITY_LANES;
          x = lerp(prevLanes[pb + 1]!, x, alpha);
          y = lerp(prevLanes[pb + 2]!, y, alpha);
          z = lerp(prevLanes[pb + 3]!, z, alpha);
          rotY = angleLerp(prevLanes[pb + 4]!, rotY, alpha);
          stats.blended += 1;
        } else if (hasPrev) {
          stats.spawned += 1;
        }

        if (!Number.isFinite(x + y + z + rotY)) {
          stats.skipped += 1;
          continue;
        }

        if (hiddenCount > 0) {
          let hidden = false;
          for (let k = 0; k < hiddenCount; k += 1) {
            if (hiddenHandles[k] === handle && hiddenLeft[k]! > 0) {
              hidden = true;
              break;
            }
          }
          if (hidden) continue;
        }

        const visualIndex = visualIndexForMeshKind(lanes[base + 5]!);
        if (visualIndex === projectileVisual && launch.liftM > 0) {
          const lx = x - player.x;
          const lz = z - player.z;
          const from = Math.sqrt(lx * lx + lz * lz);
          // D-652: the bolt leaves the staff hand and then flies at body height, so it never sinks to the
          // feet-level sim row on its way to the target.
          const flight = launch.liftM < FLIGHT_HEIGHT_M ? launch.liftM : FLIGHT_HEIGHT_M;
          y +=
            from < launch.fadeM
              ? flight + (launch.liftM - flight) * (1 - from / launch.fadeM)
              : flight;
        }
        if (
          slot < MAX_SNAPSHOT_ROWS &&
          VISUALS[visualIndex]!.cls === "enemy" &&
          !VISUALS[visualIndex]!.boss
        ) {
          // Derived facing (`R-2.12`): the mesh turns toward the movement the two held
          // ticks publish, updated once per slot per publish — frames inside a tick only
          // advance `alpha`, and the blend below smooths a turn the way position is
          // smoothed. The heading is view math; it never reaches core state.
          if (headingTick[slot]! !== snapshot.tick) {
            headingTick[slot] = snapshot.tick;
            headingPrev[slot] = headingHeld[slot]!;
            if (matched >= 0) {
              const hb = matched * ENTITY_LANES;
              headingHeld[slot] = headingFromDelta(
                lanes[base + 1]! - prevLanes[hb + 1]!,
                lanes[base + 3]! - prevLanes[hb + 3]!,
                headingHeld[slot]!,
              );
            } else {
              // First drawn tick of a slot (a spawn or a recycled index): face the row's
              // published yaw until a movement delta exists.
              headingHeld[slot] = rotY;
              headingPrev[slot] = rotY;
              yawSeen[slot] = 0;
            }
          }
          turn(slot, angleLerp(headingPrev[slot]!, headingHeld[slot]!, alpha), dtSeconds);
          rotY = yawCur[slot]!;
        }

        const isPlayer = handle === playerHandle;
        if (isPlayer) {
          playerSeen = true;
          player.x = x;
          player.y = y;
          player.z = z;
          player.rotY = rotY;
          if (VISUALS[visualIndex]!.cls === "player") classLane = visualIndex;
          const lane = classLane;
          player.lane = lane;
          if (snapshot.player.grounded || ground[GROUND_SET] === 0) {
            ground[GROUND_Y] = y;
            ground[GROUND_SET] = 1;
          }
          if (emit(pools[lane]!, lane, handle, x, y, z, rotY, 0, ground[GROUND_Y]!))
            stats.drawn += 1;
          else stats.dropped += 1;
          continue;
        }

        const dx = x - cx;
        const dy = y - cy;
        const dz = z - cz;
        const distanceSq = dx * dx + dy * dy + dz * dz;
        if (distanceSq > maxSq) {
          stats.culled += 1;
          continue;
        }

        // LOD (`13` §7.5): a lane with a coarse level draws it beyond the tier's distance, and
        // once the frame's near-enemy cap is spent, so the worst case stays inside the budget.
        const farPool = farPools[visualIndex]!;
        let pool = pools[visualIndex]!;
        if (farPool !== null) {
          const isEnemy = VISUALS[visualIndex]!.cls === "enemy";
          if (distanceSq > lodDistanceSq || (isEnemy && nearEnemyRows >= lod.nearCap)) {
            pool = farPool;
          } else if (isEnemy) {
            nearEnemyRows += 1;
          }
        }
        if (emit(pool, visualIndex, handle, x, y, z, rotY, lanes[base + 6]!, y)) {
          if (visualIndex === projectileVisual) {
            writeProjectileTint(pool.colors, (pool.live - 1) * COLOR_FLOATS, lanes[base + 6]!);
            const body = liveSetIndex(PROJECTILE_SET_OF_TINT[lanes[base + 6]!] ?? -1);
            if (body >= 0) {
              // Face the way the row moved between ticks; a row first seen (or seen after a gap)
              // faces away from the player, where every shot starts.
              const k = lanes[base]! & (PROJECTILE_HEADING_SLOTS - 1);
              if (projTick[k]! !== snapshot.tick) {
                const rawX = lanes[base + 1]!;
                const rawZ = lanes[base + 3]!;
                projHeading[k] =
                  projTick[k]! >= 0 && snapshot.tick - projTick[k]! <= 2
                    ? headingFromDelta(rawX - projX[k]!, rawZ - projZ[k]!, projHeading[k]!)
                    : headingFromDelta(rawX - cx, rawZ - cz, 0);
                projX[k] = rawX;
                projZ[k] = rawZ;
                projTick[k] = snapshot.tick;
              }
              rotY = projHeading[k]!;
            }
            const glow = body >= 0 ? arrowGlowFor(arrowGlow, body) : -1;
            if (body >= 0 && attached.add(body, x, y, z, rotY, glow)) {
              if (glow >= 0) {
                stats.glowing += 1;
                stats.glow = glow;
              }
              // The skill's own body draws; the generic bolt keeps its translation, nothing else.
              pool.matrices.fill(
                0,
                (pool.live - 1) * MATRIX_FLOATS,
                (pool.live - 1) * MATRIX_FLOATS + 12,
              );
            }
          }
          if (visualIndex === xpOrbVisual && orbValues !== undefined) {
            applyXpOrbTier(pool, orbValues[i] ?? 0);
          }
          stats.drawn += 1;
          if (pool === farPool) stats.coarse += 1;
        } else stats.dropped += 1;
      }

      if (!playerSeen) {
        // The entity block did not carry the player; draw it from the snapshot's own field.
        const sp = snapshot.player;
        player.x = sp.x;
        player.y = sp.y;
        player.z = sp.z;
        player.rotY = sp.rotY;
        player.lane = classLane;
        if (sp.grounded || ground[GROUND_SET] === 0) {
          ground[GROUND_Y] = sp.y;
          ground[GROUND_SET] = 1;
        }
        if (
          emit(
            pools[classLane]!,
            classLane,
            playerHandle,
            sp.x,
            sp.y,
            sp.z,
            sp.rotY,
            0,
            ground[GROUND_Y]!,
          )
        )
          stats.drawn += 1;
        else stats.dropped += 1;
      }
    },
  };
}
