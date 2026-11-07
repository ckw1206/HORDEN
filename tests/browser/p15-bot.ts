/**
 * The P1.5 gate's driver: which movement keys keep the player away from the demons.
 *
 * With no input the player dies within seconds of the first round (the round burst spawns
 * demons at once), and a fixed key pattern dies before the 30 s round clears. The gate needs a
 * run that reaches the round-end choice, so it plays the way a person would: it runs away from
 * the demons. It reads only what the renderer was told to draw (`./p15-probe`) and presses only
 * the keys a player has. A pure function so its own logic is unit-tested
 * (`tests/unit/app/p15-gate-bot.test.ts`).
 */

import type { Page } from "@playwright/test";
import type { Point } from "./p15-probe";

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
 * Axes from two calibration moves: the player's displacement while `KeyW` was held and while
 * `KeyD` was held. `KeyS` and `KeyA` are their opposites. Throws if a move did not move the
 * player, because a bot steering on a wrong map would be worse than no bot.
 */
export function axesFromCalibration(w: Point, d: Point): KeyAxes {
  const unit = (p: Point, name: string): Point => {
    const length = Math.hypot(p.x, p.z);
    if (length < 0.05) throw new Error(`calibration: holding ${name} did not move the player`);
    return { x: p.x / length, z: p.z / length };
  };
  const uw = unit(w, "KeyW");
  const ud = unit(d, "KeyD");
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

/** What a gate reads from the page: the player and the demons, as drawn. */
export type ReadPositions = () => Promise<{ player: Point | null; enemies: Point[] }>;

/** Hold `KeyW` then `KeyD` for a moment each and measure where the camera makes them go. */
export async function calibrateAxes(page: Page, read: ReadPositions): Promise<KeyAxes> {
  const displacement = async (key: MoveKey): Promise<Point> => {
    const before = (await read()).player!;
    await page.keyboard.down(key);
    await page.waitForTimeout(400);
    await page.keyboard.up(key);
    await page.waitForTimeout(100);
    const after = (await read()).player!;
    return { x: after.x - before.x, z: after.z - before.z };
  };
  const w = await displacement("KeyW");
  const d = await displacement("KeyD");
  return axesFromCalibration(w, d);
}

/** How often the keys are re-chosen, ms. */
export const STEER_MS = 120;

/**
 * How {@link fleeUntil} answered the run's choice overlays, counted from the buttons the bot
 * clicks on the offer screen: a gate reconciles these figures against the run's Essence ledger
 * on the results screen (`R-15.4`), where a pick and a skip differ by the skip-sourced row
 * (`R-9.10`).
 */
export interface DriveTally {
  /** Level-up offers answered by clicking a card — the upgrade applies (`R-9.10`). */
  levelPicked: number;
  /** Level-up offers answered by Skip — each banks skip Essence (`R-9.10`). */
  levelSkipped: number;
  /** Round-end offers answered by Skip — each banks skip Essence (`R-9.10`, `R-19.10`). */
  roundSkipped: number;
}

/** What {@link fleeUntil} needs. */
export interface FleeOptions {
  readonly axes: KeyAxes;
  readonly read: ReadPositions;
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
   * How to answer a level-up offer: Skip (the default), or click its first card, which applies
   * the upgrade and returns the phase to `RUN_ACTIVE` (`R-9.10`, `R-1.14`). A skip banks the
   * skip-sourced Essence into the run's ledger, which the results screen lists; a pick banks
   * none there (`R-9.10`). Round-end offers are answered by Skip either way (`R-19.10`).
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
   * Kite instead of only fleeing ({@link kiteVector}): with nothing inside the threat radius
   * the player stages on the `KeyS` side of the nearest demon and walks toward it, which wakes
   * the pack (an idle demon notices the player only within the detection radius, so a bot that
   * always runs away never wakes one), and the flee push then draws the awake pack along in
   * front of the player.
   */
  readonly kite?: boolean;
  /**
   * Override {@link THREAT_RADIUS_M} for the drive. A drive that must earn XP wants the awake
   * pack kept inside the player's auto-ability reach — the default radius lets a full-speed
   * flee hold the pack along the reach edge, where the auto-fire pays out almost nothing.
   */
  readonly threatRadiusM?: number;
}

/**
 * Run away from the demons until `options.done` holds. Throws if the player dies first or the
 * budget runs out, so a gate never waits on a run that cannot reach its goal.
 */
export async function fleeUntil(page: Page, options: FleeOptions): Promise<void> {
  const started = Date.now();
  const held = new Set<MoveKey>();
  const overlay = page.getByTestId("level-up-overlay");
  const release = async (): Promise<void> => {
    for (const key of held) await page.keyboard.up(key);
    held.clear();
  };
  let doneSince: number | null = null;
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
      if (
        options.skipOverlays !== false &&
        (await overlay.count()) > 0 &&
        (options.skipOverlays === "any" || (await overlay.getAttribute("data-source")) === "level")
      ) {
        await release();
        const source = await overlay.getAttribute("data-source");
        const pickLevel = options.answerLevelWith === "pick" && source === "level";
        const target = pickLevel ? "level-up-card-0" : "level-up-skip";
        await page.getByTestId(target).click();
        if (options.tally !== undefined) {
          if (source !== "level") options.tally.roundSkipped += 1;
          else if (target === "level-up-card-0") options.tally.levelPicked += 1;
          else options.tally.levelSkipped += 1;
        }
      }
      const { player, enemies } = await options.read();
      const radius = options.threatRadiusM ?? THREAT_RADIUS_M;
      const want = new Set(
        player === null
          ? []
          : keysFor(
              options.kite === true
                ? kiteVector(player, enemies, options.halfExtentM, options.axes, radius)
                : fleeVector(player, enemies, options.halfExtentM, radius),
              options.axes,
            ),
      );
      for (const key of held) {
        if (!want.has(key)) {
          await page.keyboard.up(key);
          held.delete(key);
        }
      }
      for (const key of want) {
        if (!held.has(key)) {
          await page.keyboard.down(key);
          held.add(key);
        }
      }
      await page.waitForTimeout(STEER_MS);
    }
  } finally {
    await release();
  }
  throw new Error(`${options.what}: not observed within ${options.budgetMs} ms of play`);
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
