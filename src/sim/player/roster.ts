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
