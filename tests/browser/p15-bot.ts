/**
 * The browser gates' driver: which movement keys steer the player through a run.
 *
 * With no input the player dies within seconds of the first round (the round burst spawns
 * demons at once), and a fixed key pattern dies before the 30 s round clears. The gates need
 * runs that reach their goals — a choice screen, a boss bar, the stress load — so the bot plays
 * the way a person would, by a policy: away from the demons (flee), waking and leading them
 * (kite), fighting them at the auto-fire's reach (engage), marching so the chase trails into
 * the camera (push), or fleeing when threatened and otherwise gathering orbs and pressing the
 * attack (fend). It reads only what the renderer was told to draw (`./p15-probe`) and
 * presses only the keys a player has — the reading, the policy and the key presses run inside
 * the page on the frame cadence, so steering never waits behind the draw thread, while the
 * driver side answers choice overlays, polls the loop's state and ends the drive. A pure
 * function so its own logic is unit-tested (`tests/unit/app/p15-gate-bot.test.ts`).
 */

import type { Page } from "@playwright/test";
import { ABILITY_DEFS } from "@/content/abilities";
import { UPGRADE_DEFS } from "@/content/upgrades";
import { TICKS_PER_SECOND } from "@/core/time";
import { MAX_SUB_STEPS } from "@/services/clock";
import { DEFAULT_MAP_ID, mapById, requireRegion } from "@/content/maps";
import { deliveryKindIsImplemented } from "@/sim/abilities";
import { solidsFor } from "@/sim/world";
import { CATEGORY_RANK } from "../harness/play-bot";
import { probePositions, type Point } from "./p15-probe";

export { CATEGORY_RANK };

/** The movement keys. */
export type MoveKey = "KeyW" | "KeyA" | "KeyS" | "KeyD";

/** The ground-plane direction (a unit vector) each key moves the player, measured once. */
export type KeyAxes = Readonly<Record<MoveKey, Point>>;

/** Demons farther than this do not push the player, metres. */
export const THREAT_RADIUS_M = 14;

/** Inside this fraction of the arena half extent the walls exert nothing. */
export const WALL_FREE_FRACTION = 0.6;

/** A key joins the pressed set when it carries at least this share of the flee direction. */
const KEY_SHARE = 0.38;

/**
 * The most the two calibrated axes may lean off a right angle, as the sine of the lean: the
 * camera's forward and right are perpendicular, so a larger lean is a measurement that caught
 * one key's slide in the other key's move.
 */
export const CALIBRATION_SKEW_MAX = Math.sin((15 * Math.PI) / 180);

/**
 * Axes from two calibration moves: the player's displacement while `KeyW` was held and while
 * `KeyD` was held. `KeyS` and `KeyA` are their opposites. Throws if a move did not move the
 * player, or if the two moves lean more than {@link CALIBRATION_SKEW_MAX} off a right angle,
 * because a bot steering on a wrong map would be worse than no bot.
 */
export function axesFromCalibration(w: Point, d: Point): KeyAxes {
  const unit = (p: Point, name: string): Point => {
    const length = Math.hypot(p.x, p.z);
    if (length < 0.05) throw new Error(`calibration: holding ${name} did not move the player`);
    return { x: p.x / length, z: p.z / length };
  };
  const uw = unit(w, "KeyW");
  const ud = unit(d, "KeyD");
  const skew = Math.abs(uw.x * ud.x + uw.z * ud.z);
  if (skew > CALIBRATION_SKEW_MAX) {
    throw new Error(
      `calibration: the KeyW and KeyD moves are not at a right angle (cosine ${skew.toFixed(2)})`,
    );
  }
  return {
    KeyW: uw,
    KeyS: { x: -uw.x, z: -uw.z },
    KeyD: ud,
    KeyA: { x: -ud.x, z: -ud.z },
  };
}

/**
 * The direction to move: away from every demon within `threatRadiusM` (default
 * {@link THREAT_RADIUS_M}), each weighted by the inverse square of its distance, plus a pull
 * toward the arena centre once the player is past {@link WALL_FREE_FRACTION} of `halfExtentM`.
 * `null` when nothing pushes.
 */
export function fleeVector(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  threatRadiusM: number = THREAT_RADIUS_M,
): Point | null {
  let x = 0;
  let z = 0;
  for (const enemy of enemies) {
    const dx = player.x - enemy.x;
    const dz = player.z - enemy.z;
    const d2 = Math.max(dx * dx + dz * dz, 0.25);
    if (d2 > threatRadiusM * threatRadiusM) continue;
    x += dx / d2;
    z += dz / d2;
  }
  const reach = Math.max(Math.abs(player.x), Math.abs(player.z));
  const free = halfExtentM * WALL_FREE_FRACTION;
  if (reach > free) {
    // Strong enough to beat a crowd's push at the wall.
    const pull = (reach - free) / (halfExtentM - free);
    const length = Math.hypot(player.x, player.z);
    x -= (player.x / length) * pull * 2;
    z -= (player.z / length) * pull * 2;
  }
  return Math.hypot(x, z) < 1e-6 ? null : { x, z };
}

/** How far on the `KeyS` side of a demon {@link kiteVector} stages before it approaches, metres. */
export const KITE_STAGING_M = 18;

/** A demon within this much of the player's `KeyW` line counts as aligned for the approach, metres. */
export const KITE_ALIGNED_M = 4;

/**
 * {@link fleeVector}, except that when nothing pushes the player works toward waking the pack
 * from its `KeyS` side, so the pack that then chases it is ahead of the player (the way the
 * camera looks, `KeyW`). With the nearest demon ahead and within {@link KITE_ALIGNED_M} of the
 * player's `KeyW` line the direction is toward it; otherwise it is toward the point
 * {@link KITE_STAGING_M} on that demon's `KeyS` side, clamped inside the arena. `null` with no
 * demon at all. The flee push takes over inside {@link THREAT_RADIUS_M}.
 */
export function kiteVector(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  axes: KeyAxes,
  threatRadiusM: number = THREAT_RADIUS_M,
): Point | null {
  const flee = fleeVector(player, enemies, halfExtentM, threatRadiusM);
  if (flee !== null) return flee;
  let nearest: Point | null = null;
  let nearestD2 = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const dx = enemy.x - player.x;
    const dz = enemy.z - player.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < nearestD2) {
      nearestD2 = d2;
      nearest = enemy;
    }
  }
  if (nearest === null) return null;
  const dx = nearest.x - player.x;
  const dz = nearest.z - player.z;
  const ahead = dx * axes.KeyW.x + dz * axes.KeyW.z;
  const side = dx * axes.KeyD.x + dz * axes.KeyD.z;
  if (ahead > 0 && Math.abs(side) <= KITE_ALIGNED_M) return { x: dx, z: dz };
  const limit = halfExtentM * 0.9;
  const clamp = (v: number): number => Math.max(-limit, Math.min(limit, v));
  const stageX = clamp(nearest.x + axes.KeyS.x * KITE_STAGING_M);
  const stageZ = clamp(nearest.z + axes.KeyS.z * KITE_STAGING_M);
  return { x: stageX - player.x, z: stageZ - player.z };
}

/** Orbs within this distance are collected when nothing threatens, metres. */
export const ORB_SEEK_M = 9;

/**
 * The drive that plays the run the way a person does: {@link fleeVector} while a demon
 * threatens; when none does, the nearest orb within {@link ORB_SEEK_M} — collecting it banks
 * the XP that levels the player (`R-9.5`) and the globe that heals (`R-7.2`); with no orb in
 * reach, the nearest demon, so the auto-fire keeps working the pack and spawning outpaces
 * itself instead of the pack growing behind a fleeing player. `null` with nothing to reach.
 */
export function fendVector(
  player: Point,
  enemies: readonly Point[],
  orbs: readonly Point[],
  halfExtentM: number,
  threatRadiusM: number = THREAT_RADIUS_M,
): Point | null {
  const flee = fleeVector(player, enemies, halfExtentM, threatRadiusM);
  if (flee !== null) return flee;
  let orb: Point | null = null;
  let orbD = Number.POSITIVE_INFINITY;
  for (const o of orbs) {
    const d = Math.hypot(o.x - player.x, o.z - player.z);
    if (d < orbD) {
      orbD = d;
      orb = o;
    }
  }
  if (orb !== null && orbD <= ORB_SEEK_M && orbD > 0.3) {
    return { x: orb.x - player.x, z: orb.z - player.z };
  }
  let nearest: Point | null = null;
  let nearestD = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
    if (d < nearestD) {
      nearestD = d;
      nearest = enemy;
    }
  }
  if (nearest === null) return null;
  return { x: nearest.x - player.x, z: nearest.z - player.z };
}

/** A drive that gathers only in a real lull: nothing chasing inside this radius, metres. */
export const EVADE_SAFE_M = 12;

/**
 * The drive for a run whose goal is the crowd, not the kill count: {@link fleeVector}
 * whenever anything chases, and the nearest orb within {@link ORB_SEEK_M} in a lull —
 * nothing closer than {@link safeRadiusM}. Collecting in the lull banks the XP that levels
 * the player (`R-9.5`), so the bar grows through upgrades instead of standing still at base
 * health while a fleeing pack piles up behind. Idle when safe with no orb in reach: the
 * spawner brings the next pack.
 */
export function evadeVector(
  player: Point,
  enemies: readonly Point[],
  orbs: readonly Point[],
  halfExtentM: number,
  threatRadiusM: number,
  safeRadiusM: number = EVADE_SAFE_M,
): Point | null {
  let nearestD = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
    if (d < nearestD) nearestD = d;
  }
  if (nearestD >= safeRadiusM) {
    let orb: Point | null = null;
    let orbD = Number.POSITIVE_INFINITY;
    for (const o of orbs) {
      const d = Math.hypot(o.x - player.x, o.z - player.z);
      if (d < orbD) {
        orbD = d;
        orb = o;
      }
    }
    if (orb !== null && orbD <= ORB_SEEK_M && orbD > 0.3) {
      return { x: orb.x - player.x, z: orb.z - player.z };
    }
  }
  return fleeVector(player, enemies, halfExtentM, threatRadiusM);
}

/** A demon nearer than this makes {@link engageVector} back off, metres. */
export const ENGAGE_MIN_M = 4;

/**
 * The direction for fighting rather than escaping: walk toward the nearest demon within
 * `threatRadiusM`, backing off like {@link fleeVector} inside {@link ENGAGE_MIN_M}. Held just
 * outside the back-off radius the pack sits inside the auto-abilities' reach, so kills and XP
 * keep landing (`R-9.3`) and the crowd pays for its own spawns: the live count rests at the
 * equilibrium the auto-fire can hold down, which keeps the frame loop near real time. `null`
 * with no demon in reach and no wall to leave.
 */
export function engageVector(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  threatRadiusM: number = THREAT_RADIUS_M,
): Point | null {
  const back = fleeVector(player, enemies, halfExtentM, ENGAGE_MIN_M);
  if (back !== null) return back;
  let nearest: Point | null = null;
  let nearestD2 = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const dx = enemy.x - player.x;
    const dz = enemy.z - player.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < nearestD2) {
      nearestD2 = d2;
      nearest = enemy;
    }
  }
  const wall = fleeVector(player, [], halfExtentM, 0);
  if (nearest === null || nearestD2 > threatRadiusM * threatRadiusM) return wall;
  const dx = nearest.x - player.x;
  const dz = nearest.z - player.z;
  const length = Math.hypot(dx, dz);
  const x = dx / length + (wall?.x ?? 0);
  const z = dz / length + (wall?.z ?? 0);
  return Math.hypot(x, z) < 1e-6 ? null : { x, z };
}

/** A demon nearer than this makes {@link pushVector} back off instead of marching, metres. */
export const PUSH_BACK_OFF_M = 4;

/**
 * The direction for keeping the pursuing pack in the picture: march along `KeyS` (down-screen),
 * so the pack chases through the player's last positions and trails into the frame's front band
 * instead of being dragged away from it. A demon inside {@link PUSH_BACK_OFF_M} takes the flee
 * push instead, which restores the distance while the march resumes. A crowd farther than the
 * back-off radius never steers the march — fleeing from it would point the player away from the
 * very demons that fill the picture. The wall pull still applies, so the march turns along the
 * `KeyS` edge rather than into the corner.
 */
export function pushVector(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  axes: KeyAxes,
  threatRadiusM: number = THREAT_RADIUS_M,
): Point | null {
  let nearestD2 = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const dx = enemy.x - player.x;
    const dz = enemy.z - player.z;
    if (dx * dx + dz * dz < nearestD2) nearestD2 = dx * dx + dz * dz;
  }
  if (nearestD2 < PUSH_BACK_OFF_M * PUSH_BACK_OFF_M) {
    return fleeVector(player, enemies, halfExtentM, threatRadiusM);
  }
  const wall = fleeVector(player, [], halfExtentM, 0);
  const x = axes.KeyS.x + (wall?.x ?? 0);
  const z = axes.KeyS.z + (wall?.z ?? 0);
  return Math.hypot(x, z) < 1e-6 ? null : { x, z };
}

/** A blocking box of the arena on the ground plane, metres: a platform, an obstacle or a big prop. */
export interface GroundBox {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * The blocking boxes of the region a run on the default map starts in (`07` §2.1), as the sim
 * collides with them: its platforms, its obstacles and the big props generated onto it. What
 * {@link FleeOptions.solids} takes for a gate that plays there.
 */
export function startRegionBoxes(): GroundBox[] {
  const map = mapById(DEFAULT_MAP_ID);
  if (map === undefined) throw new Error(`no map "${DEFAULT_MAP_ID}" to read the boxes of`);
  return solidsFor(requireRegion(map.startRegionId)).boxes.map((box) => ({
    minX: box.minX,
    maxX: box.maxX,
    minZ: box.minZ,
    maxZ: box.maxZ,
  }));
}

/** How many evenly spaced headings {@link gapHeading} weighs. */
export const GAP_HEADINGS = 16;

/** The turn from one of {@link gapHeading}'s headings to the next, radians. */
export const GAP_TURN_RAD = (2 * Math.PI) / GAP_HEADINGS;

/** How far along a heading {@link gapHeading} looks for the demons beside it, metres. */
export const GAP_RUN_M = 8;

/** How many evenly spaced points of a run {@link gapHeading} weighs the demons at. */
export const GAP_SAMPLES = 4;

/** A heading whose first metres of this length enter a box or leave the arena is not taken. */
export const GAP_PROBE_M = 3;

/**
 * What {@link gapHeading} charges a run that meets a box between {@link GAP_PROBE_M} and
 * {@link GAP_RUN_M}, in its danger unit (a demon at d metres weighs 1 / d²), at the nearest
 * such box: as much as a demon about 1.4 m from the run. Measured on the Survival sim grid,
 * every lap death without it fell in the pocket between the start region's north ramp and the
 * platform it climbs to; it also covers any other corner the map makes.
 */
export const GAP_DEAD_END_COST = 0.5;

/** The margin {@link gapHeading} keeps from a box's face and from the arena wall, metres. */
export const GAP_CLEAR_M = 0.8;

/**
 * The heading that runs through the widest gap: of {@link GAP_HEADINGS} evenly spaced headings,
 * the one with the least danger, where each demon within `reachM` adds the inverse square of its
 * distance from the run along that heading, averaged over {@link GAP_SAMPLES} points up to
 * {@link GAP_RUN_M} out — so a run that passes a demon costs most, and a run that leaves one
 * behind costs less than one that only steps aside. A sum of repulsions ({@link fleeVector})
 * points away from the nearest cluster even when that leads into the next one; this weighs
 * where each run actually passes. A heading whose first {@link GAP_PROBE_M}
 * enter a box of `solids` or leave the arena is left out, so the run is never pressed into a
 * wall it cannot see, and one that meets a box farther on costs {@link GAP_DEAD_END_COST}.
 * `prefer` (any length) pulls the choice toward a direction the drive wants with weight
 * `preferWeight`, in the danger's own unit: a demon at distance d weighs 1 / d².
 * Ties keep the earlier heading. `null` when every heading is blocked.
 */
export function gapHeading(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  solids: readonly GroundBox[],
  reachM: number,
  prefer: Point | null = null,
  preferWeight = 0,
): Point | null {
  const preferLength = prefer === null ? 0 : Math.hypot(prefer.x, prefer.z);
  const limit = halfExtentM - GAP_CLEAR_M;
  let best: Point | null = null;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let k = 0; k < GAP_HEADINGS; k += 1) {
    const angle = GAP_TURN_RAD * k;
    const hx = Math.cos(angle);
    const hz = Math.sin(angle);
    let blocked = false;
    for (let step = 1; step <= 2 && !blocked; step += 1) {
      const px = player.x + hx * GAP_PROBE_M * 0.5 * step;
      const pz = player.z + hz * GAP_PROBE_M * 0.5 * step;
      if (Math.abs(px) > limit || Math.abs(pz) > limit) blocked = true;
      for (const box of solids) {
        if (
          px > box.minX - GAP_CLEAR_M &&
          px < box.maxX + GAP_CLEAR_M &&
          pz > box.minZ - GAP_CLEAR_M &&
          pz < box.maxZ + GAP_CLEAR_M
        ) {
          blocked = true;
        }
      }
    }
    if (blocked) continue;
    let score = 0;
    // A run that meets a box before GAP_RUN_M leads into a pocket the pack can close: it costs
    // GAP_DEAD_END_COST at the first metre past the probe, less the farther the box stands.
    for (let along = GAP_PROBE_M + 1; along <= GAP_RUN_M; along += 1) {
      const px = player.x + hx * along;
      const pz = player.z + hz * along;
      let hit = false;
      for (const box of solids) {
        if (
          px > box.minX - GAP_CLEAR_M &&
          px < box.maxX + GAP_CLEAR_M &&
          pz > box.minZ - GAP_CLEAR_M &&
          pz < box.maxZ + GAP_CLEAR_M
        ) {
          hit = true;
        }
      }
      if (hit) {
        score += (GAP_DEAD_END_COST * (GAP_RUN_M - along + 1)) / (GAP_RUN_M - GAP_PROBE_M);
        break;
      }
    }
    for (const enemy of enemies) {
      const dx = enemy.x - player.x;
      const dz = enemy.z - player.z;
      if (dx * dx + dz * dz > reachM * reachM) continue;
      for (let step = 1; step <= GAP_SAMPLES; step += 1) {
        const along = (GAP_RUN_M * step) / GAP_SAMPLES;
        const ox = dx - hx * along;
        const oz = dz - hz * along;
        score += 1 / (GAP_SAMPLES * Math.max(ox * ox + oz * oz, 0.25));
      }
    }
    // A run that ends past the wall-free core is charged as it nears the wall, so an escape
    // does not carry the player to the arena's edge and leave it nowhere to go next.
    const free = halfExtentM * WALL_FREE_FRACTION;
    const endReach = Math.max(
      Math.abs(player.x + hx * GAP_RUN_M),
      Math.abs(player.z + hz * GAP_RUN_M),
    );
    if (endReach > free) score += (endReach - free) / (halfExtentM - free);
    if (preferLength > 1e-6) {
      score -= (preferWeight * (hx * prefer!.x + hz * prefer!.z)) / preferLength;
    }
    if (score < bestScore) {
      bestScore = score;
      best = { x: hx, z: hz };
    }
  }
  return best;
}

/** The ring a gather drive kites on while the pack is still thin, metres from the arena centre. */
export const GATHER_WIDE_RING_M = 24;

/** The ring a gather drive bunches the pack inside, metres from the arena centre. */
export const GATHER_TIGHT_RING_M = 8;

/** How far a gather drive weighs the demons beside its run on the wide and the tight ring, metres. */
export const GATHER_WIDE_REACH_M = 12;
export const GATHER_TIGHT_REACH_M = 8;

/**
 * How hard the ring pulls a gather drive's heading against the demons beside it, in
 * {@link gapHeading}'s unit: the wide ring holds its line until a demon is about two metres
 * from the run, the tight ring gives way sooner, because the pack it circles is at its elbow.
 */
export const GATHER_WIDE_PULL = 0.2;
export const GATHER_TIGHT_PULL = 0.1;

/**
 * How many live demons beyond the count a picture waits for start the bunching: on the tight
 * ring about three of four live demons stand in the frame at once, the rest still closing.
 */
export const GATHER_SPARE = 10;

/** How far the live count may fall back before a bunching drive returns to the wide ring. */
export const GATHER_RELEASE = 8;

/**
 * Whether a gather drive bunches the pack (true) or still kites on the wide ring (false):
 * bunching starts with `packMin` demons alive and holds until fewer than `packMin` less
 * {@link GATHER_RELEASE} are, so a kill or two at the threshold does not flip the ring.
 */
export function gatherState(wasBunching: boolean, live: number, packMin: number): boolean {
  return wasBunching ? live >= packMin - GATHER_RELEASE : live >= packMin;
}

/**
 * The heading that runs a ring of `radiusM` around the arena centre, counterclockwise, through
 * the gaps: {@link gapHeading} pulled along the ring's tangent, with a pull back onto the ring
 * that grows with the distance from it. Demons chase the player, so a pack chasing a ring ends
 * up inside it: every demon cuts the corner, the slow ones most, so the ring bunches the pack
 * where the player never has to run.
 */
export function ringVector(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  solids: readonly GroundBox[],
  radiusM: number,
  reachM: number,
  pull: number,
): Point | null {
  const distance = Math.hypot(player.x, player.z);
  const outX = distance < 1e-3 ? 1 : player.x / distance;
  const outZ = distance < 1e-3 ? 0 : player.z / distance;
  const back = Math.max(-3, Math.min(1, ((radiusM - distance) / radiusM) * 1.5));
  const along = { x: -outZ + outX * back, z: outX + outZ * back };
  return gapHeading(player, enemies, halfExtentM, solids, reachM, along, pull);
}

/**
 * The direction for a drive whose goal is a crowd in the picture (gather, then face). While
 * the pack is thin the player kites on the wide ring ({@link GATHER_WIDE_RING_M}): survival
 * first, the pack trailing and growing behind. Once `bunching` ({@link gatherState}) the
 * player runs the tight ring ({@link GATHER_TIGHT_RING_M}) around the pack it has drawn to the
 * centre; each lap turns it through the ring's `KeyS` arc, where the whole bunch stands
 * between the player and the far side — in front of the camera — and a capture armed on the
 * framed count takes its picture there.
 */
export function gatherVector(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  solids: readonly GroundBox[],
  bunching: boolean,
): Point | null {
  return bunching
    ? ringVector(
        player,
        enemies,
        halfExtentM,
        solids,
        GATHER_TIGHT_RING_M,
        GATHER_TIGHT_REACH_M,
        GATHER_TIGHT_PULL,
      )
    : ringVector(
        player,
        enemies,
        halfExtentM,
        solids,
        GATHER_WIDE_RING_M,
        GATHER_WIDE_REACH_M,
        GATHER_WIDE_PULL,
      );
}

/** The ring a lap drive runs, metres from the arena centre. */
export const LAP_RING_M = 28;

/** How far a lap drive weighs the demons beside its run, metres. */
export const LAP_REACH_M = 12;

/** How hard the ring, or an orb, pulls a lap drive's heading, in {@link gapHeading}'s unit. */
export const LAP_PULL = 0.2;

/** A lap drive leaves its ring for an orb only with every demon farther than this, metres. */
export const LAP_ORB_GUARD_M = 6;

/**
 * The direction for a drive that must outlast a growing pack and level against it: lap the
 * arena on a wide ring ({@link ringVector} at {@link LAP_RING_M}). The pack strings out behind
 * a run it cannot catch, the auto-fire works the head of it, and the orbs the kills drop lie on
 * the ring for the next lap: the nearest orb within {@link ORB_SEEK_M} pulls the heading in the
 * ring's place while no demon is inside {@link LAP_ORB_GUARD_M} — banked orbs are the levels
 * (`R-9.5`) and the globes that heal (`R-7.2`). Either pull gives way to the gaps between the
 * demons ({@link gapHeading}), so the run never closes on the pack to fight it. A lap drive
 * keeps lapping when the bar runs low: the break-off to heal ({@link retreatVector}) stops on
 * the spot to gather a globe or flees toward a wall, and either lets the trailing pack close.
 */
export function lapVector(
  player: Point,
  enemies: readonly Point[],
  orbs: readonly Point[],
  halfExtentM: number,
  solids: readonly GroundBox[],
): Point | null {
  let nearestD = Number.POSITIVE_INFINITY;
  for (const enemy of enemies) {
    const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
    if (d < nearestD) nearestD = d;
  }
  if (nearestD > LAP_ORB_GUARD_M) {
    let orb: Point | null = null;
    let orbD = Number.POSITIVE_INFINITY;
    for (const o of orbs) {
      const d = Math.hypot(o.x - player.x, o.z - player.z);
      if (d < orbD) {
        orbD = d;
        orb = o;
      }
    }
    if (orb !== null && orbD <= ORB_SEEK_M && orbD > 0.3) {
      const toOrb = { x: orb.x - player.x, z: orb.z - player.z };
      return gapHeading(player, enemies, halfExtentM, solids, LAP_REACH_M, toOrb, LAP_PULL);
    }
  }
  return ringVector(player, enemies, halfExtentM, solids, LAP_RING_M, LAP_REACH_M, LAP_PULL);
}

/** Below this fraction of maximum health a drive breaks off to heal; see {@link retreatState}. */
export const RETREAT_HP_FRAC = 0.4;

/** The fraction of maximum health that ends a break-off; see {@link retreatState}. */
export const RETURN_HP_FRAC = 0.75;

/** How far a broken-off drive runs from the demons, metres — wider than the threat radius. */
export const RETREAT_THREAT_M = 24;

/**
 * The nearest demon a broken-off drive tolerates before it walks the fight out instead of
 * stepping to a globe, metres. Outside this ring the run is faster than its pursuers, so the
 * stride to an orb costs no contact hits (`R-7.2`).
 */
export const RETREAT_GATHER_GUARD_M = 8;

/**
 * The radius at which a broken-off drive starts to run around its nearest pursuer, metres.
 * Inside it the flee bearing turns off the away-axis by a fixed side that grows as the demon
 * closes; at or above it the break-off steers on the plain {@link fleeVector} (`R-7.2`).
 */
export const RETREAT_ORBIT_M = 3;

/**
 * The tangent of the widest bearing the escape takes off the away-axis, reached at contact:
 * the run slips around the pursuer it cannot out-distance instead of trading hits head-on
 * (`R-7.2`). The side of the turn is fixed — no clock, no randomness, no tied-case flip.
 */
export const RETREAT_ORBIT_TAN = 1;

/**
 * The retreat hysteresis: the run leaves the fight below {@link RETREAT_HP_FRAC} of maximum
 * health and rejoins it only at {@link RETURN_HP_FRAC}. Contact damage against a swarm out-runs
 * the regen (`R-7.2`), so only distance from every threat lets the bar rebuild; the two
 * thresholds keep the state from chattering between fight and flight.
 */
export function retreatState(wasRetreating: boolean, hpFrac: number): boolean {
  return wasRetreating ? hpFrac < RETURN_HP_FRAC : hpFrac < RETREAT_HP_FRAC;
}

/**
 * The direction for a broken-off drive: the nearest globe within {@link ORB_SEEK_M} while the
 * pack keeps {@link RETREAT_GATHER_GUARD_M} of distance — the globes on the ground are what
 * rebuild the bar (`R-7.2`), and a break-off that never gathers starves itself of the healing
 * it exists to reach — otherwise the {@link fleeVector} push from a wider demon ring, its
 * bearing turned counterclockwise around the nearest pursuer inside {@link RETREAT_ORBIT_M}:
 * a surrounding pack can cancel the repulsions to nothing, and a bearing off the away-axis is
 * what slips the pocket instead of walking into it (`R-7.2`).
 */
export function retreatVector(
  player: Point,
  enemies: readonly Point[],
  halfExtentM: number,
  orbs: readonly Point[] = [],
  threatRadiusM: number = RETREAT_THREAT_M,
): Point | null {
  let nearestD = Number.POSITIVE_INFINITY;
  let nearest: Point | null = null;
  for (const enemy of enemies) {
    const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
    if (d < nearestD) {
      nearestD = d;
      nearest = enemy;
    }
  }
  if (nearestD > RETREAT_GATHER_GUARD_M) {
    let orb: Point | null = null;
    let orbD = Number.POSITIVE_INFINITY;
    for (const o of orbs) {
      const d = Math.hypot(o.x - player.x, o.z - player.z);
      if (d < orbD) {
        orbD = d;
        orb = o;
      }
    }
    if (orb !== null && orbD <= ORB_SEEK_M && orbD > 0.3) {
      return { x: orb.x - player.x, z: orb.z - player.z };
    }
  }
  const flee = fleeVector(player, enemies, halfExtentM, threatRadiusM);
  // `nearest === null` exactly when no enemy was scanned, which also leaves `nearestD` past
  // every radius, so the first clause alone already answers both disengaged cases.
  if (nearestD >= RETREAT_ORBIT_M || nearest === null) return flee;
  // Encirclement can cancel the repulsions to nothing; then even the away-axis is a choice,
  // and a bearing off it is what slips the pocket instead of walking into it (R-7.2).
  const base = flee ?? { x: player.x - nearest.x, z: player.z - nearest.z };
  const bl = Math.hypot(base.x, base.z);
  if (bl < 1e-6) return null;
  const w = 1 - nearestD / RETREAT_ORBIT_M;
  const ox = base.x / bl - w * RETREAT_ORBIT_TAN * (base.z / bl);
  const oz = base.z / bl + w * RETREAT_ORBIT_TAN * (base.x / bl);
  return { x: ox, z: oz };
}

/** The keys to hold for a flee direction: every key carrying at least {@link KEY_SHARE} of it. */
export function keysFor(direction: Point | null, axes: KeyAxes): MoveKey[] {
  if (direction === null) return [];
  const length = Math.hypot(direction.x, direction.z);
  const keys: MoveKey[] = [];
  for (const key of ["KeyW", "KeyA", "KeyS", "KeyD"] as const) {
    const axis = axes[key];
    const share = (axis.x * direction.x + axis.z * direction.z) / length;
    if (share >= KEY_SHARE) keys.push(key);
  }
  return keys;
}

/**
 * What a gate reads from the page: the player and the demons, as drawn; `orbs` when the probe
 * captures the orb buffer too — the XP orbs and heal globes, as drawn.
 */
export type ReadPositions = () => Promise<{
  player: Point | null;
  enemies: Point[];
  orbs?: readonly Point[];
}>;

/** How far a calibration key must carry the player before its direction is read, metres. */
const CALIBRATION_MOVE_M = 0.5;

/** How long a calibration key is held for {@link CALIBRATION_MOVE_M} before it gives up, ms. */
const CALIBRATION_WAIT_MS = 30_000;

/**
 * Hold `KeyW` then `KeyD` and measure where the camera makes them go. Each key stays down until
 * the drawn player has moved {@link CALIBRATION_MOVE_M}: a fixed hold can pass on a slow host
 * before the run has stepped a single tick. After the release the player is read only once it
 * stands still across two distinct drawn frames ({@link drawnPlayer}): two reads of one frame
 * agree while the player still slides to a stop (`R-3.2`), and that slide would be counted
 * into the next key's move.
 */
export async function calibrateAxes(page: Page, read: ReadPositions): Promise<KeyAxes> {
  const displacement = async (key: MoveKey): Promise<Point> => {
    const before = (await read()).player!;
    let at = before;
    await page.keyboard.down(key);
    const deadline = Date.now() + CALIBRATION_WAIT_MS;
    while (
      Math.hypot(at.x - before.x, at.z - before.z) < CALIBRATION_MOVE_M &&
      Date.now() < deadline
    ) {
      await page.waitForTimeout(STEER_MS);
      at = (await read()).player ?? at;
    }
    await page.keyboard.up(key);
    let last = await drawnPlayer(page);
    for (let settled = false; !settled;) {
      if (Date.now() >= deadline) {
        throw new Error(`calibration: the player did not stop after ${key} was released`);
      }
      await page.waitForTimeout(100);
      const next = await drawnPlayer(page);
      if (next === null || last === null || next.frame === last.frame) {
        last = next ?? last;
        continue;
      }
      settled = next.x === last.x && next.z === last.z;
      last = next;
    }
    return { x: last!.x - before.x, z: last!.z - before.z };
  };
  const w = await displacement("KeyW");
  const d = await displacement("KeyD");
  return axesFromCalibration(w, d);
}

/**
 * Where the player was last drawn, with the probe's count of the animation frame that uploaded
 * it: two readings with one count are one drawn frame. Null while no player is drawn.
 */
function drawnPlayer(page: Page): Promise<{ x: number; z: number; frame: number } | null> {
  return page.evaluate(() => {
    const probe = (
      window as unknown as {
        __p15Probe: { buffers: Array<{ floats: number; data: Float32Array | null; raf: number }> };
      }
    ).__p15Probe;
    for (const buffer of probe.buffers) {
      const data = buffer.data;
      if (buffer.floats !== 16 || data === null || data[15] !== 1) continue;
      return { x: data[12]!, z: data[14]!, frame: buffer.raf };
    }
    return null;
  });
}

/**
 * How often the drive polls the in-page steer loop and answers overlays, ms. The steering
 * itself runs in the page on the frame cadence, not on this clock.
 */
export const STEER_MS = 40;

/** A demon this close is in contact range, metres — the swarm measure for the burst buttons. */
export const CLOSE_M = 2.5;

/**
 * The most run time one drawn frame can carry, ms: a frame steps at most `MAX_SUB_STEPS` ticks
 * (`R-14.2`) of `1 / TICKS_PER_SECOND` s each (`R-1.1`). The steer loop adds each frame's
 * length, capped at this, into its own run clock, so the drive's pacing below is counted in
 * time of the run: on a host that draws slowly the run falls behind the wall clock, and a
 * pause counted on the wall would let the bot jump and dash many times as often per second of
 * play as it does on a fast one.
 */
export const RUN_MS_PER_FRAME_MAX = (MAX_SUB_STEPS * 1000) / TICKS_PER_SECOND;

/**
 * The slowest the run advances against the wall clock on a host the browser gates must hold
 * on, run seconds per wall second: measured on the CI runner, software WebGL, dense scene
 * (about a hundred demons drawn).
 */
export const SLOWEST_RUN_RATE = 0.5;

/** The margin a test ceiling keeps over drives played at {@link SLOWEST_RUN_RATE}. */
export const RUN_RATE_MARGIN = 1.5;

/**
 * The wall time, ms, a test ceiling allows for drives that play `runSeconds` of the run: that
 * play at {@link SLOWEST_RUN_RATE}, times {@link RUN_RATE_MARGIN}.
 */
export function wallMsForRunSeconds(runSeconds: number): number {
  return (runSeconds / SLOWEST_RUN_RATE) * RUN_RATE_MARGIN * 1000;
}

/** Minimum ms of the run between two dash presses, so each press spends one charge (R-3.9). */
export const DASH_COOLDOWN_MS = 400;

/** Minimum ms of the run between two jump presses. */
export const JUMP_COOLDOWN_MS = 2_000;

/** Hold on a burst key long enough for the fixed step to sample it as a clean press. */
const BUTTON_HOLD_MS = 50;

/** One card of an open offer, as its DOM row exposes it. */
export interface OfferedCard {
  readonly kind: string | null;
  readonly upgradeId: string | null;
}

/**
 * Whether the sim can fire the ability a New-ability card grants: a delivery kind with no
 * behaviour in the sim throws when fired and stops the frame loop, so such a card is never
 * picked.
 */
export function newAbilityIsFireable(upgradeId: string | null): boolean {
  if (upgradeId === null) return false;
  const upgrade = UPGRADE_DEFS.find((def) => def.id === upgradeId);
  const grant = upgrade?.effects.find((effect) => effect.kind === "grantAbility");
  if (grant === undefined || grant.kind !== "grantAbility") return false;
  const ability = ABILITY_DEFS.find((def) => def.id === grant.abilityId);
  return ability !== undefined && deliveryKindIsImplemented(ability.deliveryKind);
}

/**
 * Upgrades that grow the bar instead of the damage behind it. A run under stress banks
 * survival by taking these when the bar is low: `up_attr_max_health` grows maximum health
 * (`R-7.1`), `stone_skin` adds the per-second regen (`R-7.2`) — the only in-run
 * healing a fleeing drive can rely on, since globes drop only from elites (`R-9.3`).
 */
export const SUSTAIN_UPGRADE_IDS: readonly string[] = ["up_attr_max_health", "stone_skin"];

/** At or below this fraction of the bar, a sustain card in the offer outranks the rank map. */
export const SUSTAIN_HP_FRAC = 0.6;

/**
 * Which offered card to take, by index: the lowest {@link CATEGORY_RANK}; a category the map
 * does not name ranks below every named one, and ties keep the earlier card. A New-ability
 * card the sim cannot fire is not a candidate. An offer with no candidate has no pick.
 * With the bar at or below {@link SUSTAIN_HP_FRAC}, a card in {@link SUSTAIN_UPGRADE_IDS}
 * outranks the whole map — damage does not stop the run, the bar does.
 */
export function pickCardIndex(
  cards: readonly OfferedCard[],
  isFireable: (upgradeId: string | null) => boolean = newAbilityIsFireable,
  hpFrac: number | null = null,
): number | null {
  if (hpFrac !== null && hpFrac <= SUSTAIN_HP_FRAC) {
    for (let index = 0; index < cards.length; index += 1) {
      const upgradeId = cards[index]!.upgradeId;
      if (upgradeId !== null && SUSTAIN_UPGRADE_IDS.includes(upgradeId)) return index;
    }
  }
  let best = -1;
  let bestRank = Infinity;
  for (let index = 0; index < cards.length; index += 1) {
    const card = cards[index]!;
    if (card.kind === "NewAbility" && !isFireable(card.upgradeId)) continue;
    const rank = card.kind === null ? 50 : (CATEGORY_RANK[card.kind] ?? 50);
    if (rank < bestRank) {
      bestRank = rank;
      best = index;
    }
  }
  return best < 0 ? null : best;
}

/**
 * Which burst buttons to press this poll: dash when contact swarms — two or more demons inside
 * {@link CLOSE_M}, or one while the break-off retreat pulls away and a pursuer is still
 * closing — and jump whenever one demon is in contact range and dash was not the answer. The
 * cooldowns gate re-pressing; a press with no charge left is a no-op in the sim, so the bot
 * never needs to read the charge count.
 */
export function burstButtons(input: {
  readonly closeCount: number;
  readonly nearestM: number | null;
  readonly retreating: boolean;
  readonly hurt: boolean;
  readonly sinceDashMs: number;
  readonly sinceJumpMs: number;
}): { dash: boolean; jump: boolean } {
  const swarmed =
    input.closeCount >= 2 ||
    (input.closeCount >= 1 && input.hurt) ||
    (input.retreating && input.nearestM !== null && input.nearestM < CLOSE_M + 2);
  const dash = swarmed && input.sinceDashMs >= DASH_COOLDOWN_MS;
  const jump = !dash && input.closeCount >= 1 && input.sinceJumpMs >= JUMP_COOLDOWN_MS;
  return { dash, jump };
}

/**
 * How {@link fleeUntil} answered the run's choice overlays, counted from the buttons the bot
 * clicks on the offer screen: a gate reconciles these figures against the run's Essence ledger
 * on the results screen (`R-15.4`), where a pick and a skip differ by the skip-sourced row
 * (`R-9.10`).
 */
export interface DriveTally {
  /** Level-up offers answered by clicking a card — the upgrade applies (`R-9.8`). */
  levelPicked: number;
  /** Level-up offers answered by Skip — each banks skip Essence (`R-9.10`). */
  levelSkipped: number;
  /** Round-end offers answered by Skip — each banks skip Essence (`R-9.10`, `R-19.10`). */
  roundSkipped: number;
}

/** How long an answered offer may stay on screen before the answer counts as lost, in ms. */
const OFFER_CLOSE_MS = 30_000;

/**
 * The choice offer on screen, in one page-side read that never waits: its source, its heading
 * (a level-up heading carries the level, so two offers queued behind one another differ even
 * when they deal the same cards) and its cards' upgrade ids — or null while none is open.
 */
export function openOffer(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const overlay = document.querySelector('[data-testid="level-up-overlay"]');
    if (overlay === null) return null;
    const title = overlay.querySelector('[data-testid="level-up-title"]')?.textContent ?? "";
    const ids = Array.from(overlay.querySelectorAll('[data-testid^="level-up-card-"]'), (card) =>
      card.getAttribute("data-upgrade-id"),
    );
    return `${overlay.getAttribute("data-source")}|${title}|${ids.join(",")}`;
  });
}

/**
 * Wait until the offer read as `open` ({@link openOffer}) is no longer the one on screen. An
 * answer takes a frame or more to close its offer, so a reader that looks again at once meets
 * the same offer and answers it twice; every answer waits here before the next read.
 */
export async function offerGone(page: Page, open: string, what: string): Promise<void> {
  const deadline = Date.now() + OFFER_CLOSE_MS;
  while ((await openOffer(page)) === open) {
    if (Date.now() > deadline) {
      throw new Error(`${what}: the answered offer was still open after ${OFFER_CLOSE_MS} ms`);
    }
    await page.waitForTimeout(STEER_MS);
  }
}

/** How {@link fleeUntil} steers while it plays the run. */
export type BotPolicy = "flee" | "kite" | "engage" | "push" | "fend" | "evade" | "gather" | "lap";

/** What {@link fleeUntil} needs. */
export interface FleeOptions {
  readonly axes: KeyAxes;
  /**
   * Float widths of the probe buffers the in-page steer loop reads: the demon channel and,
   * when the scene carries one, the orb channel — the same buffers {@link probePositions}
   * parses in the page.
   */
  readonly probe: { readonly enemies: number; readonly orbs?: number };
  /** Checked every step; the drive ends when it holds. */
  readonly done: () => Promise<boolean>;
  readonly budgetMs: number;
  /** Names the wait in the error when it fails. */
  readonly what: string;
  readonly halfExtentM: number;
  /**
   * Answer a choice overlay with Skip so it never freezes the run: only XP level-ups, or any
   * overlay (round-end choices included). A wait whose goal is the round-end choice skips
   * `"level"` only, so the goal cannot be skipped between two checks.
   */
  readonly skipOverlays: false | "level" | "any";
  /**
   * How to answer a level-up offer: Skip (the default), or click the best-ranked card of the
   * offer by {@link CATEGORY_RANK} — categories read from the cards' `data-kind`, New-ability
   * cards the sim cannot fire excluded; with the bar at or below {@link SUSTAIN_HP_FRAC}, a
   * card in {@link SUSTAIN_UPGRADE_IDS} first — which applies the upgrade and returns the
   * phase to `RUN_ACTIVE` (`R-9.8`, `R-1.14`); with no pickable card the offer is skipped. A
   * skip banks the skip-sourced Essence into the run's ledger, which the results screen
   * lists; a pick banks none there (`R-9.10`). Round-end offers are answered by Skip either
   * way (`R-19.10`).
   */
  readonly answerLevelWith?: "skip" | "pick";
  /**
   * Count the overlay answers into this tally as the drive clicks them, so a gate can compare
   * the drive against the run's Essence ledger afterwards (`R-15.4`). Absent: no counting, and
   * the clicks are unchanged.
   */
  readonly tally?: DriveTally;
  /**
   * End the drive only once `done` has held continuously for this many ms (default 0: the
   * first `done` ends it). A level-up raises the level the instant the XP threshold crosses
   * (`R-9.5`, `R-9.8`) but its offer screen opens only after the grace ticks elapse
   * (`R-9.8`), so a `done` that also watches the open offer can read true moments before that
   * screen appears; holding `done` keeps the bot on the drive to answer it.
   */
  readonly stableDoneMs?: number;
  /**
   * How to drive the run while playing: `flee` (default) only {@link fleeVector}s; `kite`
   * ({@link kiteVector}) stages on the `KeyS` side of the nearest demon and walks toward it,
   * which wakes the pack (an idle demon notices the player only within the detection radius);
   * `engage` ({@link engageVector}) fights the pack at the auto-fire's reach; `push`
   * ({@link pushVector}) marches down-screen so the pursuing pack trails into the camera's
   * front band; `fend` ({@link fendVector}) flees while threatened, else collects a nearby
   * orb, else closes on the nearest demon — the drive that keeps XP flowing; `evade`
   * ({@link evadeVector}) flees while anything chases and collects only in a lull — the
   * drive for a goal counted in live demons rather than kills, which still banks XP; `gather`
   * ({@link gatherVector}) kites on a wide ring until the pack is `captureAtFramed` plus
   * {@link GATHER_SPARE} strong, then bunches it inside a tight ring whose `KeyS` arc puts it
   * in front of the camera — the drive for a crowd picture; `lap` ({@link lapVector}) laps
   * the arena on a wide ring, gathering orbs in reach, ahead of a pack it never turns to
   * fight — the drive that outlasts a growing horde.
   */
  readonly policy?: BotPolicy;
  /**
   * The arena's blocking boxes, for the policies that pick their heading with
   * {@link gapHeading} (`gather`): the renderer's demon buffers do not carry the map, and a
   * run pressed into a rock it cannot see is a run the pack catches. Absent: no box is known.
   */
  readonly solids?: readonly GroundBox[];
  /**
   * Override {@link THREAT_RADIUS_M} for the drive. A drive that must earn XP wants the awake
   * pack kept inside the player's auto-ability reach — the default radius lets a full-speed
   * flee hold the pack along the reach edge, where the auto-fire pays out almost nothing.
   */
  readonly threatRadiusM?: number;
  /**
   * Arm the page-side health read: the loop reads the HUD health bar every frame in the page;
   * while the bar is below {@link RETREAT_HP_FRAC} the drive breaks off and steers with
   * {@link retreatVector} whatever `policy` was asked for but `lap` ({@link lapVector}), rejoining the policy at or above
   * {@link RETURN_HP_FRAC} (`R-7.2`). Absent: the drive never reads the bar and never breaks
   * off. No callback is passed; the page owns the read.
   */
  readonly watchHp?: boolean;
  /**
   * Arm the page-side capture: on the first frame that frames at least this many demons
   * ({@link framedDemons}) the loop keeps that frame's picture, read back with
   * {@link frameCapture}. The count and the picture come from one drawn frame, so a host that
   * is slow to answer the driver cannot count one moment and picture another.
   */
  readonly captureAtFramed?: number;
}

/** What the page-side capture ({@link FleeOptions.captureAtFramed}) holds. */
export interface FrameCapture {
  /** The most demons any frame of the drive has framed so far. */
  readonly peakFramed: number;
  /** Demons framed on the captured frame, or null while no frame has reached the count. */
  readonly framed: number | null;
  /** Demons drawn anywhere on the captured frame; 0 until captured. */
  readonly drawn: number;
  /**
   * Live demon instances the renderer's own matrix buffers held on the captured frame, as the
   * probe counted them when they were uploaded ({@link rendererLiveDemons}); 0 until captured.
   * Counted apart from the bot's reading of the same buffers, so the two can be held against
   * each other ({@link captureCrossCheck}).
   */
  readonly live: number;
  /** The captured frame as base64 PNG bytes; null until captured, or when not asked for. */
  readonly png: string | null;
}

/**
 * The drive's page-side capture, or null when the page carries none. The picture is megabytes
 * of text, so a poll leaves it behind (`withPng` false) and the one read that saves it asks.
 */
export function frameCapture(page: Page, withPng: boolean): Promise<FrameCapture | null> {
  return page.evaluate((wantPng) => {
    const held = (window as unknown as { __hordenBotCapture?: FrameCapture }).__hordenBotCapture;
    if (held === undefined) return null;
    return {
      peakFramed: held.peakFramed,
      framed: held.framed,
      drawn: held.drawn,
      live: held.live,
      png: wantPng ? held.png : null,
    };
  }, withPng);
}

/**
 * Play the run — steering by `options.policy`, breaking off to heal when the `watchHp` option
 * arms the page-side bar read and the bar runs low — until `options.done` holds. The steering itself runs inside the page
 * ({@link startInPageBot} installs {@link installSteerLoop}); this loop answers choice
 * overlays, polls the run's state, and ends the drive. Throws if the player dies first or the
 * budget runs out, so a gate never waits on a run that cannot reach its goal.
 */
export async function fleeUntil(page: Page, options: FleeOptions): Promise<void> {
  const started = Date.now();
  await startInPageBot(page, {
    axes: options.axes,
    policy: options.policy ?? "flee",
    halfExtentM: options.halfExtentM,
    threatRadiusM: options.threatRadiusM ?? THREAT_RADIUS_M,
    watchHp: options.watchHp === true,
    probe: options.probe,
    solids: options.solids ?? [],
    ...(options.captureAtFramed === undefined ? {} : { captureAtFramed: options.captureAtFramed }),
  });
  let doneSince: number | null = null;
  let nullPolls = 0;
  try {
    while (Date.now() - started < options.budgetMs) {
      const now = Date.now();
      if (await options.done()) {
        if (doneSince === null) doneSince = now;
        if (now - doneSince >= (options.stableDoneMs ?? 0)) return;
      } else {
        doneSince = null;
      }
      if ((await page.getByTestId("results-screen").count()) > 0) {
        throw new Error(`${options.what}: the player died first`);
      }
      const state = await pollState(page);
      if (state === null) {
        nullPolls += 1;
        if (nullPolls >= 8) {
          throw new Error(`${options.what}: the player read went empty (the run ended, R-7.8)`);
        }
      } else {
        nullPolls = 0;
        if (state.diedHp !== null) {
          throw new Error(
            `${options.what}: the player died mid-drive at hp ${state.diedHp} (R-7.8)`,
          );
        }
        if (state.emptyRead) {
          throw new Error(`${options.what}: the player read went empty (the run ended, R-7.8)`);
        }
        if (state.error !== null) {
          throw new Error(`${options.what}: the in-page steer loop failed: ${state.error}`);
        }
      }
      const pollHp = state?.hpFrac ?? null;
      const open = options.skipOverlays === false ? null : await openOffer(page);
      const source = open === null ? null : open.slice(0, open.indexOf("|"));
      if (open !== null && (options.skipOverlays === "any" || source === "level")) {
        const pickLevel = options.answerLevelWith === "pick" && source === "level";
        let clickedCard = false;
        if (pickLevel) {
          const cards = page.locator('[data-testid^="level-up-card-"]');
          const offer: OfferedCard[] = await cards.evaluateAll((elements) =>
            elements.map((element) => ({
              kind: element.getAttribute("data-kind"),
              upgradeId: element.getAttribute("data-upgrade-id"),
            })),
          );
          const pick = pickCardIndex(offer, newAbilityIsFireable, pollHp);
          if (pick !== null) {
            await cards.nth(pick).click();
            clickedCard = true;
          }
        }
        if (!clickedCard) await page.getByTestId("level-up-skip").click();
        if (options.tally !== undefined) {
          if (source !== "level") options.tally.roundSkipped += 1;
          else if (clickedCard) options.tally.levelPicked += 1;
          else options.tally.levelSkipped += 1;
        }
        // The next poll must not read this offer again while its screen is still closing: it
        // would find no card to pick and click Skip on an offer already answered.
        await offerGone(page, open, options.what);
      }
      await page.waitForTimeout(STEER_MS);
    }
  } finally {
    await stopInPageBot(page);
  }
  throw new Error(`${options.what}: not observed within ${options.budgetMs} ms of play`);
}

/**
 * Whether the held keys have moved the player less than {@link STUCK_MIN_M} over at least
 * {@link STUCK_WINDOW_MS}, trimming `history` (oldest first, newest last) as it goes. One
 * sample at least a window old is always kept: at a low frame rate every sample inside the
 * window is younger than the window, and a trim that kept only those would never see a pinned
 * player.
 */
export function isPinned(history: { t: number; x: number; z: number }[], now: number): boolean {
  while (history.length > 2 && now - history[1]!.t >= STUCK_WINDOW_MS) history.shift();
  if (history.length < 2) return false;
  const first = history[0]!;
  const last = history[history.length - 1]!;
  return (
    now - first.t >= STUCK_WINDOW_MS * 0.9 &&
    Math.hypot(last.x - first.x, last.z - first.z) < STUCK_MIN_M
  );
}

/** What the in-page steer loop exposes to the driver side: plain data the driver polls. */
export interface InPageState {
  /** Latest health-bar reading as a fraction of maximum, or null while no bar is drawn. */
  hpFrac: number | null;
  /** Set once the bar reads empty: the health figure the run died at (`R-7.8`). */
  diedHp: number | null;
  /** Set once the drawn frame has carried no player for {@link EMPTY_READ_MS} (`R-7.8`). */
  emptyRead: boolean;
  /** Set when a frame throws: the loop stops and reports rather than stall silently. */
  error: string | null;
  /** Whether the break-off to heal (`R-7.2`) holds right now. */
  retreating: boolean;
  /** Set when the loop stopped: results screen, death, empty read, or a stop call. */
  stopped: boolean;
  /** Frames the loop has run — proof the loop is alive. */
  frames: number;
}

/** What {@link installSteerLoop} runs with: plain serializable data only. */
export interface SteerCfg {
  readonly axes: KeyAxes;
  readonly policy: BotPolicy;
  readonly halfExtentM: number;
  readonly threatRadiusM: number;
  /** Read the health bar and run the break-off to heal (`R-7.2`). */
  readonly watchHp: boolean;
  /** Float widths of the probe buffers to read, as in {@link FleeOptions.probe}. */
  readonly probe: { readonly enemies: number; readonly orbs?: number };
  /** As {@link FleeOptions.solids}; empty when the drive knows no box. */
  readonly solids: readonly GroundBox[];
  /** As {@link FleeOptions.captureAtFramed}; absent when the drive captures nothing. */
  readonly captureAtFramed?: number;
}

/**
 * The drive is pinned when the same held keys have moved the player less than this far, metres,
 * over {@link STUCK_WINDOW_MS}. A tenth of one tick's travel at base speed (`R-3.1` speed over
 * one `R-1.1` tick): the sim slows against wall time at depth, but a key it lets through for even
 * one tick of the window moves the player farther than this, while a world solid that pins the
 * player leaves it in place. A wall-time distance would read a slowed but free player as pinned.
 */
const STUCK_MIN_M = 0.01;

/** The span, ms of wall time, over which a held direction must fail to move the player. */
export const STUCK_WINDOW_MS = 400;

/** How long the slide along the obstacle lasts, ms of the run. */
const STUCK_SLIDE_MS = 700;

/** A drawn frame without a player for this long is a run that ended (`R-7.8`). */
const EMPTY_READ_MS = 1_000;

/**
 * Run the whole drive inside the page: each animation frame it reads the probe buffers,
 * applies the policy — the break-off to heal (`R-7.2`) overriding it while the bar is low —
 * and presses or releases movement keys with synthetic key events that bubble from the canvas
 * to the element the input service listens on, so steering runs at frame cadence with no
 * round trip. It pauses key presses while a choice overlay is mounted (the driver side answers
 * it) and stops itself on the results screen, on a bar reading empty, and when the drawn frame
 * stops carrying a player (`R-7.8`). It reports through `window.__hordenBot` as plain data.
 * Every identifier its body reaches besides `cfg` is a page global or one of this module's
 * policy functions, so {@link buildSteerSource} can serialize it together with them: the page
 * then runs this code itself, not a second copy of it.
 */
function installSteerLoop(cfg: SteerCfg): void {
  const host = window as unknown as {
    __hordenBot?: InPageState;
    __hordenBotStop?: () => void;
    __hordenBotCapture?: {
      peakFramed: number;
      framed: number | null;
      drawn: number;
      live: number;
      png: string | null;
    };
  };
  host.__hordenBotStop?.();
  const capture = {
    peakFramed: 0,
    framed: null as number | null,
    drawn: 0,
    live: 0,
    png: null as string | null,
  };
  if (cfg.captureAtFramed === undefined) delete host.__hordenBotCapture;
  else host.__hordenBotCapture = capture;
  const state: InPageState = {
    hpFrac: null,
    diedHp: null,
    emptyRead: false,
    error: null,
    retreating: false,
    stopped: false,
    frames: 0,
  };
  host.__hordenBot = state;
  const held = new Set<string>();
  const send = (type: "keydown" | "keyup", code: string): void => {
    const target = document.querySelector("canvas") ?? document.body;
    target.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true, cancelable: true }));
  };
  const releaseAll = (): void => {
    for (const key of Array.from(held)) send("keyup", key);
    held.clear();
  };
  const tap = (code: string): void => {
    send("keydown", code);
    setTimeout(() => send("keyup", code), BUTTON_HOLD_MS);
  };
  host.__hordenBotStop = (): void => {
    state.stopped = true;
    releaseAll();
  };
  // The run clock the pacing reads: see RUN_MS_PER_FRAME_MAX.
  let runMs = 0;
  let lastFrameAt = Date.now();
  let lastDash = -DASH_COOLDOWN_MS;
  let lastJump = -JUMP_COOLDOWN_MS;
  const history: { t: number; x: number; z: number; keys: string }[] = [];
  let slideUntil = 0;
  let slideSign = 1;
  let prevHp: number | null = null;
  let nullSince: number | null = null;
  let bunching = false;
  const step = (): void => {
    state.frames += 1;
    if (document.querySelector('[data-testid="results-screen"]') !== null) {
      state.stopped = true;
      releaseAll();
      return;
    }
    const pos = probePositions({ floats: cfg.probe.enemies, orbs: cfg.probe.orbs ?? null });
    if (document.querySelector('[data-testid="level-up-overlay"]') !== null) {
      releaseAll();
      return;
    }
    const now = Date.now();
    // A frame under an open choice returned above: the run stood still, so it adds nothing.
    runMs += Math.min(now - lastFrameAt, RUN_MS_PER_FRAME_MAX);
    lastFrameAt = now;
    if (pos.player === null) {
      if (nullSince === null) nullSince = now;
      if (now - nullSince >= EMPTY_READ_MS) {
        state.emptyRead = true;
        state.stopped = true;
        releaseAll();
      }
      return;
    }
    nullSince = null;
    const player = pos.player;
    if (cfg.captureAtFramed !== undefined && capture.png === null) {
      // This callback runs after the game's own in the same animation frame, so the canvas
      // still holds the frame the probe buffers describe: the count and the picture agree.
      const shown = shownDemons(cfg.probe.enemies);
      const framed = framedDemons(player, shown, cfg.axes);
      capture.peakFramed = Math.max(capture.peakFramed, framed);
      const canvas = document.querySelector("canvas");
      if (framed >= cfg.captureAtFramed && canvas !== null) {
        capture.framed = framed;
        capture.drawn = shown.length;
        capture.live = rendererLiveDemons(cfg.probe.enemies);
        capture.png = canvas.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
      }
    }
    bunching = gatherState(bunching, pos.enemies.length, (cfg.captureAtFramed ?? 0) + GATHER_SPARE);
    let direction =
      cfg.policy === "gather"
        ? gatherVector(player, pos.enemies, cfg.halfExtentM, cfg.solids, bunching)
        : cfg.policy === "lap"
          ? lapVector(player, pos.enemies, pos.orbs ?? [], cfg.halfExtentM, cfg.solids)
          : cfg.policy === "kite"
            ? kiteVector(player, pos.enemies, cfg.halfExtentM, cfg.axes, cfg.threatRadiusM)
            : cfg.policy === "engage"
              ? engageVector(player, pos.enemies, cfg.halfExtentM, cfg.threatRadiusM)
              : cfg.policy === "push"
                ? pushVector(player, pos.enemies, cfg.halfExtentM, cfg.axes, cfg.threatRadiusM)
                : cfg.policy === "fend"
                  ? fendVector(
                      player,
                      pos.enemies,
                      pos.orbs ?? [],
                      cfg.halfExtentM,
                      cfg.threatRadiusM,
                    )
                  : cfg.policy === "evade"
                    ? evadeVector(
                        player,
                        pos.enemies,
                        pos.orbs ?? [],
                        cfg.halfExtentM,
                        cfg.threatRadiusM,
                      )
                    : fleeVector(player, pos.enemies, cfg.halfExtentM, cfg.threatRadiusM);
    let hpFrac: number | null = null;
    if (cfg.watchHp) {
      const bar = document.querySelector('[data-testid="hud-health"] [aria-valuenow]');
      const raw = bar === null ? null : bar.getAttribute("aria-valuenow");
      const pct = raw === null ? Number.NaN : Number.parseFloat(raw);
      hpFrac = Number.isFinite(pct) ? pct / 100 : null;
      state.hpFrac = hpFrac;
      if (hpFrac !== null && hpFrac <= 0) {
        state.diedHp = hpFrac;
        state.stopped = true;
        releaseAll();
        return;
      }
      if (hpFrac !== null) {
        state.retreating = retreatState(state.retreating, hpFrac);
        if (state.retreating && cfg.policy !== "lap") {
          direction = retreatVector(player, pos.enemies, cfg.halfExtentM, pos.orbs);
        }
      }
    }
    const hurt = hpFrac !== null && prevHp !== null && hpFrac < prevHp;
    if (hpFrac !== null) prevHp = hpFrac;
    let closeCount = 0;
    let nearestM: number | null = null;
    for (const enemy of pos.enemies) {
      const d = Math.hypot(enemy.x - player.x, enemy.z - player.z);
      if (nearestM === null || d < nearestM) nearestM = d;
      if (d < CLOSE_M) closeCount += 1;
    }
    // A world solid (the map's authored blocks and walls) stops the player while the drive keeps
    // pressing into it, and the pack closes in on a pinned player. When the same held keys have
    // moved the player less than STUCK_MIN_M over STUCK_WINDOW_MS, slide along the obstacle for
    // STUCK_SLIDE_MS: turn the bearing a quarter turn to the side that points away from the
    // pack's centre (a fixed side when the pack is symmetric). A change of keys restarts the
    // window, so a bearing that swings back and forth is not read as pinned.
    const keys = keysFor(direction, cfg.axes).join(",");
    if (history.length > 0 && history[history.length - 1]!.keys !== keys) history.length = 0;
    history.push({ t: now, x: player.x, z: player.z, keys });
    const pinned = isPinned(history, now);
    if (direction !== null && slideUntil <= runMs && pinned) {
      let cx = 0;
      let cz = 0;
      for (const e of pos.enemies) {
        cx += e.x - player.x;
        cz += e.z - player.z;
      }
      const dl = Math.hypot(direction.x, direction.z);
      const px = -direction.z / dl;
      const pz = direction.x / dl;
      slideSign = cx * px + cz * pz > 0 ? -1 : 1;
      slideUntil = runMs + STUCK_SLIDE_MS;
      history.length = 0;
    }
    if (direction !== null && slideUntil > runMs) {
      const dl = Math.hypot(direction.x, direction.z);
      direction = { x: (-direction.z / dl) * slideSign, z: (direction.x / dl) * slideSign };
    }
    const want: string[] = keysFor(direction, cfg.axes);
    for (const key of Array.from(held)) {
      if (!want.includes(key)) {
        send("keyup", key);
        held.delete(key);
      }
    }
    for (const key of want) {
      if (!held.has(key)) {
        send("keydown", key);
        held.add(key);
      }
    }
    const burst = burstButtons({
      closeCount,
      nearestM,
      retreating: state.retreating,
      hurt,
      sinceDashMs: runMs - lastDash,
      sinceJumpMs: runMs - lastJump,
    });
    if (burst.dash) {
      tap("ShiftLeft");
      lastDash = runMs;
    }
    if (burst.jump) {
      tap("Space");
      lastJump = runMs;
    }
  };
  const tick = (): void => {
    if (state.stopped) return;
    requestAnimationFrame(tick);
    try {
      step();
    } catch (error) {
      state.error = error instanceof Error ? error.message : String(error);
      state.stopped = true;
      releaseAll();
    }
  };
  requestAnimationFrame(tick);
}

/**
 * The steer bundle as source text: the policies, the constants they read, and
 * {@link installSteerLoop}, serialized from this module's own functions and values — the page
 * runs this code, not a copy of it. `cfg` is the body's only free parameter; every other free
 * identifier resolves to a page global where the bundle is constructed.
 */
export function buildSteerSource(): string {
  const values: Readonly<Record<string, number>> = {
    THREAT_RADIUS_M,
    WALL_FREE_FRACTION,
    KEY_SHARE,
    KITE_STAGING_M,
    KITE_ALIGNED_M,
    ORB_SEEK_M,
    EVADE_SAFE_M,
    ENGAGE_MIN_M,
    PUSH_BACK_OFF_M,
    RETREAT_HP_FRAC,
    RETURN_HP_FRAC,
    RETREAT_THREAT_M,
    RETREAT_GATHER_GUARD_M,
    RETREAT_ORBIT_M,
    RETREAT_ORBIT_TAN,
    CLOSE_M,
    DASH_COOLDOWN_MS,
    JUMP_COOLDOWN_MS,
    BUTTON_HOLD_MS,
    EMPTY_READ_MS,
    STUCK_MIN_M,
    STUCK_WINDOW_MS,
    STUCK_SLIDE_MS,
    RUN_MS_PER_FRAME_MAX,
    FRAMED_AHEAD_MIN_M,
    FRAMED_AHEAD_MAX_M,
    GAP_HEADINGS,
    GAP_DEAD_END_COST,
    GAP_TURN_RAD,
    GAP_RUN_M,
    GAP_SAMPLES,
    GAP_PROBE_M,
    GAP_CLEAR_M,
    GATHER_WIDE_RING_M,
    GATHER_TIGHT_RING_M,
    GATHER_WIDE_REACH_M,
    GATHER_TIGHT_REACH_M,
    GATHER_WIDE_PULL,
    GATHER_TIGHT_PULL,
    GATHER_SPARE,
    GATHER_RELEASE,
    LAP_RING_M,
    LAP_REACH_M,
    LAP_PULL,
    LAP_ORB_GUARD_M,
  };
  const consts = Object.entries(values)
    .map(([name, value]) => `const ${name} = ${String(value)};`)
    .join("\n");
  const fns: readonly { readonly name: string; toString(): string }[] = [
    fleeVector,
    kiteVector,
    fendVector,
    evadeVector,
    engageVector,
    pushVector,
    gapHeading,
    gatherState,
    ringVector,
    gatherVector,
    lapVector,
    retreatState,
    retreatVector,
    isPinned,
    keysFor,
    burstButtons,
    probePositions,
    shownDemons,
    rendererLiveDemons,
    framedDemons,
    installSteerLoop,
  ];
  let body = fns.map((fn) => `const ${fn.name} = ${fn.toString()};`).join("\n\n");
  // A transpiled module references imported functions through a module-object prefix
  // (`module.probePositions`), and that prefix does not exist where the bundle is
  // constructed. The bundle declares every function by its bare name, so the references
  // are rewritten to match: the page then resolves each one against the bundle's own consts.
  const prefixed = new RegExp(
    `[A-Za-z_$][\\w$]*\\.(${fns.map((fn) => fn.name).join("|")})\\b`,
    "g",
  );
  body = body.replace(prefixed, "$1");
  return `${consts}\n\n${body}\n\ninstallSteerLoop(cfg);`;
}

/**
 * Install the steer loop in the page: the bundle arrives as source text and is constructed
 * there, where `window` and `document` are the page's own.
 */
async function startInPageBot(page: Page, cfg: SteerCfg): Promise<void> {
  await page.evaluate(
    (bundle: { src: string; cfg: SteerCfg }) => {
      const buildSteer = new Function("cfg", bundle.src) as (cfg: SteerCfg) => void;
      buildSteer(bundle.cfg);
    },
    { src: buildSteerSource(), cfg },
  );
}

/** The steer loop's current state, or null when the page no longer carries one. */
async function pollState(page: Page): Promise<InPageState | null> {
  return page.evaluate(
    () => (window as unknown as { __hordenBot?: InPageState }).__hordenBot ?? null,
  );
}

/** Stop the steer loop and release its keys. */
async function stopInPageBot(page: Page): Promise<void> {
  await page.evaluate(() => {
    const host = window as unknown as { __hordenBotStop?: () => void };
    host.__hordenBotStop?.();
  });
}

/** How far ahead of the player the camera sees, metres (the scene fades out past this). */
export const VIEW_DEPTH_M = 40;

/**
 * How many of `enemies` the camera shows, estimated from the calibrated axes: `KeyW` is the
 * direction the camera looks, `KeyD` its right. The view is a wedge ahead of the player, a few
 * metres wide at the feet and widening with depth. An estimate for choosing when to capture a
 * screenshot, never an assertion about what is drawn.
 */
export function inView(player: Point, enemies: readonly Point[], axes: KeyAxes): number {
  const f = axes.KeyW;
  const r = axes.KeyD;
  let seen = 0;
  for (const enemy of enemies) {
    const dx = enemy.x - player.x;
    const dz = enemy.z - player.z;
    const ahead = dx * f.x + dz * f.z;
    const side = dx * r.x + dz * r.z;
    if (ahead > -1 && ahead < VIEW_DEPTH_M && Math.abs(side) < 0.5 * ahead + 6) seen += 1;
  }
  return seen;
}

/**
 * The demons the frame just drawn shows, read from the probe's demon buffers (`floats` wide):
 * the live rows of the buffers uploaded on the newest frame any buffer was uploaded on, less
 * the rows drawn at zero size. The renderer keeps a lane's rows at zero size while the lane's
 * model is still loading (`09` §11.9) — the row carries the demon's position and draws
 * nothing — and a lane with no live row is not uploaded, so its last upload outlives its
 * demons. Steering reads every row, because a demon that is not drawn yet still bites; a
 * picture's count reads these.
 */
export function shownDemons(floats: number): Point[] {
  const s = (
    window as unknown as {
      __p15Probe: {
        buffers: Array<{ floats: number; data: Float32Array | null; raf: number }>;
      };
    }
  ).__p15Probe;
  let newest = -1;
  for (const buffer of s.buffers) {
    if (buffer.data !== null && buffer.raf > newest) newest = buffer.raf;
  }
  const shown: { x: number; z: number }[] = [];
  for (const buffer of s.buffers) {
    const data = buffer.data;
    if (data === null || buffer.floats !== floats || buffer.raf !== newest) continue;
    for (let base = 0; base + 16 <= data.length; base += 16) {
      if (data[base + 15] !== 1) continue;
      if (data[base] === 0 && data[base + 1] === 0 && data[base + 2] === 0) continue;
      shown.push({ x: data[base + 12]!, z: data[base + 14]! });
    }
  }
  return shown;
}

/**
 * The live demon instances the renderer last uploaded, as the probe's upload wrapper counted
 * them (`floats`-wide buffers uploaded within the last three animation frames, the window
 * `readProbe` reads). The wrapper counts rows as they reach the GPU; it does not go through
 * the bot's own parse of the buffers ({@link shownDemons}).
 */
export function rendererLiveDemons(floats: number): number {
  const s = (
    window as unknown as {
      __p15Probe: { buffers: Array<{ floats: number; live: number; raf: number }>; raf: number };
    }
  ).__p15Probe;
  let live = 0;
  for (const buffer of s.buffers) {
    if (buffer.floats === floats && s.raf - buffer.raf <= 3) live += buffer.live;
  }
  return live;
}

/**
 * Why a page-side capture's counts disagree with the renderer, or null when they agree: every
 * demon the bot framed on the captured frame must be among the live instances the renderer's
 * buffers held then ({@link FrameCapture.live}). A capture that framed more demons than the
 * renderer had read positions the renderer did not draw.
 */
export function captureCrossCheck(capture: FrameCapture): string | null {
  if (capture.framed === null) return "nothing was captured";
  if (capture.live < capture.framed) {
    return `the bot framed ${capture.framed} demons, the renderer's buffers held ${capture.live} live`;
  }
  return null;
}

/** Demons nearer than this ahead of the player are too close to the camera to frame, metres. */
export const FRAMED_AHEAD_MIN_M = 2;

/** Demons farther than this ahead of the player are too small to read in the picture, metres. */
export const FRAMED_AHEAD_MAX_M = 16;

/**
 * How many of `enemies` are surely in the picture: ahead of the player between
 * {@link FRAMED_AHEAD_MIN_M} and {@link FRAMED_AHEAD_MAX_M}, and within half the camera's
 * horizontal reach. The rig puts the camera 7 m behind the player, so the half-width at `ahead`
 * metres is about `ahead + 7`; this wedge keeps half of that, so it never counts a demon the
 * frame cuts off. Used to time the models capture, so its picture shows a demon.
 */
export function framedDemons(player: Point, enemies: readonly Point[], axes: KeyAxes): number {
  const f = axes.KeyW;
  const r = axes.KeyD;
  let seen = 0;
  for (const enemy of enemies) {
    const dx = enemy.x - player.x;
    const dz = enemy.z - player.z;
    const ahead = dx * f.x + dz * f.z;
    const side = dx * r.x + dz * r.z;
    if (
      ahead >= FRAMED_AHEAD_MIN_M &&
      ahead <= FRAMED_AHEAD_MAX_M &&
      Math.abs(side) <= 0.5 * (ahead + 7)
    ) {
      seen += 1;
    }
  }
  return seen;
}

/** The most a demon travels between two readings and still counts as the same demon, metres. */
export const SAME_DEMON_MAX_M = 3;

/** The least a demon must travel between two readings to count as having moved, metres. */
export const MOVED_MIN_M = 0.05;

/**
 * Whether some demon moved between two readings. A demon in `after` is matched to the nearest
 * one in `before`; it moved if that nearest is more than {@link MOVED_MIN_M} and no more than
 * {@link SAME_DEMON_MAX_M} away, so a new spawn (nothing near it before) and a demon standing
 * still both read as not moved.
 */
export function someDemonMoved(before: readonly Point[], after: readonly Point[]): boolean {
  for (const now of after) {
    let nearest = Number.POSITIVE_INFINITY;
    for (const then of before)
      nearest = Math.min(nearest, Math.hypot(now.x - then.x, now.z - then.z));
    if (nearest > MOVED_MIN_M && nearest <= SAME_DEMON_MAX_M) return true;
  }
  return false;
}
