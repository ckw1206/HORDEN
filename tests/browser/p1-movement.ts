/**
 * The P1 gate's enemy-movement reader, as a pure function so its own logic is unit-tested
 * (`tests/unit/app/p1-gate-movement.test.ts`). The browser spec feeds it what the renderer
 * uploaded to the GPU (`15-roadmap.md` §12 P1, `14` §15.4 vacuity controls).
 *
 * The renderer keeps one instanced mesh, and so one matrix buffer, per mesh-kind (`09` §3.1), so
 * a buffer's identity is its kind: positions are only ever compared inside one buffer, and an
 * enemy of one kind can never stand in for an enemy of another. Within a buffer a row's slot is
 * not an identity (rows are packed, so a death shifts every later row), so a row is matched to
 * the nearest unclaimed earlier row, one to one. A row left unmatched is a spawn, and a spawn is
 * never movement, however close to an older enemy it appears.
 */

export interface Point {
  readonly x: number;
  readonly z: number;
}

/** The live enemy positions in one mesh-kind's matrix buffer, at one read. */
export interface EnemyBuffer {
  /** Stable for the buffer's lifetime: the order in which the probe first saw it. */
  readonly id: number;
  readonly points: readonly Point[];
}

/** One read of what the renderer last uploaded. */
export interface Readings {
  readonly player: Point | null;
  readonly enemyBuffers: readonly EnemyBuffer[];
  /** How many matrix uploads the probe has seen; proves the renderer is drawing. */
  readonly uploads: number;
}

/** Furthest an enemy can plausibly travel between two reads, metres. A farther match is a different enemy. */
export const MAX_STEP_M = 3;

/** Least displacement counted as movement, metres. */
export const MIN_STEP_M = 0.02;

/** Enemies of one kind that must have moved for the gate to call it enemy movement. */
export const MIN_MOVERS = 2;

const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);

/** Every live enemy position across the buffers, for counting and for the paused control. */
export function enemyCount(readings: Readings): number {
  let count = 0;
  for (const buffer of readings.enemyBuffers) count += buffer.points.length;
  return count;
}

/**
 * How many enemies of one kind moved between two reads: matched (one to one, nearest first,
 * within {@link MAX_STEP_M}), displaced by more than {@link MIN_STEP_M}, and displaced towards
 * where the player stood at the first read (enemies chase; a spawn lands at an arbitrary
 * offset). The result is the best single buffer, never a sum over kinds.
 */
export function moversWithinOneKind(before: Readings, after: Readings): number {
  const target = before.player;
  let best = 0;
  for (const next of after.enemyBuffers) {
    const earlier = before.enemyBuffers.find((buffer) => buffer.id === next.id);
    if (earlier === undefined) continue;

    const pairs: Array<{ from: number; to: number; d: number }> = [];
    for (let from = 0; from < earlier.points.length; from += 1) {
      for (let to = 0; to < next.points.length; to += 1) {
        const d = distance(earlier.points[from]!, next.points[to]!);
        if (d <= MAX_STEP_M) pairs.push({ from, to, d });
      }
    }
    pairs.sort((a, b) => a.d - b.d || a.from - b.from || a.to - b.to);

    const claimedFrom = new Set<number>();
    const claimedTo = new Set<number>();
    let movers = 0;
    for (const pair of pairs) {
      if (claimedFrom.has(pair.from) || claimedTo.has(pair.to)) continue;
      claimedFrom.add(pair.from);
      claimedTo.add(pair.to);
      if (pair.d <= MIN_STEP_M) continue;
      const a = earlier.points[pair.from]!;
      const b = next.points[pair.to]!;
      const towardPlayer =
        target === null || (b.x - a.x) * (target.x - a.x) + (b.z - a.z) * (target.z - a.z) > 0;
      if (towardPlayer) movers += 1;
    }
    best = Math.max(best, movers);
  }
  return best;
}
