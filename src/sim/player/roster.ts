/**
 * `sim/player/roster` — the player roster for co-op (D-672, `03-coop-backend.md`).
 *
 * Player 0 keeps living in the `world.progression.playerX/Y/Z` mirror, so a solo run is
 * bit-identical to before co-op. Players `1..N-1` live in `progression.coPlayers`, which is
 * empty for a solo run and folded into the state hash only when non-empty. Every "the player"
 * read that must become per-player goes through these accessors, one subsystem per stage.
 *
 * Determinism (`AGENTS.md` §4): index order only; {@link nearestPlayer} breaks ties to the
 * lowest index, so no float or iteration-order accident decides a target.
 */

/** A co-op player's body. Structurally `RunProgression`'s `CoPlayerPosition`, declared here to keep `sim/player` free of a `sim/progression` edge. */
export interface CoPlayerPosition {
  playerX: number;
  playerY: number;
  playerZ: number;
  playerVelX: number;
  playerVelY: number;
  playerVelZ: number;
  playerGrounded: boolean;
  handle: number;
}

/** Players per run (`03`: 2 to 4 in co-op). */
export const PLAYER_LIMIT = 4;

/** Metres between co-op players' start positions, along +x from the stage start. */
export const CO_PLAYER_START_SPACING_M = 1.5;

interface RosterRun {
  coDown?: number[];
  playerX: number;
  playerY: number;
  playerZ: number;
  coPlayers: CoPlayerPosition[];
}

/** `players 1..count-1`, all at the origin until a stage entry places them. */
export function createCoPlayers(playerCount: number): CoPlayerPosition[] {
  if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > PLAYER_LIMIT) {
    throw new RangeError(`sim: playerCount must be an integer in 1..${PLAYER_LIMIT}`);
  }
  const out: CoPlayerPosition[] = [];
  for (let i = 1; i < playerCount; i += 1)
    out.push({
      playerX: 0,
      playerY: 0,
      playerZ: 0,
      playerVelX: 0,
      playerVelY: 0,
      playerVelZ: 0,
      playerGrounded: true,
      handle: 0,
    });
  return out;
}

/** Stage entry: stand players `1..N-1` beside the start, `CO_PLAYER_START_SPACING_M` apart. */
export function placeCoPlayers(
  run: RosterRun,
  start: { readonly x: number; readonly y: number; readonly z: number },
): void {
  for (let i = 0; i < run.coPlayers.length; i += 1) {
    const p = run.coPlayers[i]!;
    p.playerX = start.x + (i + 1) * CO_PLAYER_START_SPACING_M;
    p.playerY = start.y;
    p.playerZ = start.z;
    p.playerVelX = 0;
    p.playerVelY = 0;
    p.playerVelZ = 0;
    p.playerGrounded = true;
  }
}

export function playerCount(run: Pick<RosterRun, "coPlayers">): number {
  return 1 + run.coPlayers.length;
}

/** Write player `index`'s position into `out` (no allocation). Returns false for a bad index. */
export function readPlayerPosition(
  run: RosterRun,
  index: number,
  out: { x: number; y: number; z: number },
): boolean {
  if (index === 0) {
    out.x = run.playerX;
    out.y = run.playerY;
    out.z = run.playerZ;
    return true;
  }
  const p = run.coPlayers[index - 1];
  if (p === undefined) return false;
  out.x = p.playerX;
  out.y = p.playerY;
  out.z = p.playerZ;
  return true;
}

/** The index of the player closest to `(x, z)` in the horizontal plane; ties go to the lowest index. */
export function nearestPlayer(run: RosterRun, x: number, z: number): number {
  let best = 0;
  let bestD = sq(run.playerX - x) + sq(run.playerZ - z);
  for (let i = 0; i < run.coPlayers.length; i += 1) {
    const p = run.coPlayers[i]!;
    const d = sq(p.playerX - x) + sq(p.playerZ - z);
    if (d < bestD) {
      best = i + 1;
      bestD = d;
    }
  }
  return best;
}

function sq(v: number): number {
  return v * v;
}

/** One player as the boss and ability code see it: its index, entity handle and position. */
export interface PlayerView {
  index: number;
  handle: number;
  x: number;
  y: number;
  z: number;
}

/** Reusable views for {@link collectLivingPlayers}; never read across calls. */
export const LIVING_PLAYER_SCRATCH: PlayerView[] = [];
for (let i = 0; i < PLAYER_LIMIT; i += 1) {
  LIVING_PLAYER_SCRATCH.push({ index: i, handle: 0, x: 0, y: 0, z: 0 });
}

interface LivingWorld {
  readonly progression: RosterRun;
  readonly stores: { readonly byName: { get(name: string): unknown } };
}

/**
 * The players still up, in index order, written into {@link LIVING_PLAYER_SCRATCH}; returns the
 * count. A solo run always reports its one player (its death ends the run, so nothing reads this
 * after), which keeps every solo path exactly as before.
 */
export function collectLivingPlayers(world: LivingWorld, firstHandle: number): number {
  const run = world.progression;
  const health = world.stores.byName.get("Health") as
    { peek(h: number): { readonly health: number } | undefined } | undefined;
  let n = 0;
  const total = 1 + run.coPlayers.length;
  for (let k = 0; k < total; k += 1) {
    const handle = k === 0 ? firstHandle : run.coPlayers[k - 1]!.handle;
    if (total > 1) {
      const record = health?.peek(handle);
      if (record === undefined || record.health <= 0) continue;
      if (isPlayerDown(run, k)) continue;
    }
    const view = LIVING_PLAYER_SCRATCH[n]!;
    view.index = k;
    view.handle = handle;
    if (k === 0) {
      view.x = run.playerX;
      view.y = run.playerY;
      view.z = run.playerZ;
    } else {
      const p = run.coPlayers[k - 1]!;
      view.x = p.playerX;
      view.y = p.playerY;
      view.z = p.playerZ;
    }
    n += 1;
  }
  return n;
}

/** Whether player `index` is downed and waiting for a revive (co-op only). */
export function isPlayerDown(run: { readonly coDown?: readonly number[] }, index: number): boolean {
  const state = run.coDown?.[index];
  return state !== undefined && state >= 0;
}

/**
 * The number of co-op players beyond the first. Tolerates a hand-built progression stub that
 * predates the field (a bare test world), which reads as a solo run.
 */
export function coPlayerCount(run: object): number {
  return (run as { coPlayers?: readonly unknown[] }).coPlayers?.length ?? 0;
}
