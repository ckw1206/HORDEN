/**
 * `render/world/star-fall-watch` — when a Star Fall star appears and when it lands (`R-19.7`,
 * `09` §9.3). L4, headless.
 *
 * The sim publishes a live star as a `starfall` row of the snapshot's ground telegraphs and emits
 * no event at its impact, so the falling-star mesh and the impact sound read both moments off the
 * snapshot: a row with a new start tick is a star that has started to fall, and a row that is gone
 * on or after the tick before its end tick (the moment the decal bursts) is a star that has landed.
 * A row gone earlier was cancelled with its event and lands nowhere. Stepping the same snapshot
 * twice reports nothing new; a tick going backwards (a new run) forgets every star.
 */

const STAR_FALL_KEY = "starfall";
/** Live stars tracked at once (one falls per interval; a few spare for odd parameters). */
const STARS_MAX = 4;
const ROW_FLOATS = 5;

/** The snapshot fields the watch reads. */
export interface StarFallFrame {
  readonly tick: number;
  readonly telegraphs?: Float32Array;
  readonly telegraphCount?: number;
  readonly telegraphKeys?: readonly string[];
}

/** One star: where it lands, its radius and its ticks. */
export interface StarFallPoint {
  x: number;
  z: number;
  radiusM: number;
  startTick: number;
  endTick: number;
}

export interface StarFallWatch {
  /** Stars that started to fall since the last step, `[0, fellCount)`. */
  readonly fell: readonly StarFallPoint[];
  readonly fellCount: number;
  /** Stars that landed since the last step, `[0, landedCount)`. */
  readonly landed: readonly StarFallPoint[];
  readonly landedCount: number;
  step(frame: StarFallFrame): void;
}

const point = (): StarFallPoint => ({ x: 0, z: 0, radiusM: 0, startTick: 0, endTick: 0 });
const copy = (to: StarFallPoint, from: StarFallPoint): void => {
  to.x = from.x;
  to.z = from.z;
  to.radiusM = from.radiusM;
  to.startTick = from.startTick;
  to.endTick = from.endTick;
};

export function createStarFallWatch(): StarFallWatch {
  const live = Array.from({ length: STARS_MAX }, point);
  const seen = new Uint8Array(STARS_MAX);
  const fell = Array.from({ length: STARS_MAX }, point);
  const landed = Array.from({ length: STARS_MAX }, point);
  let liveCount = 0;
  let fellCount = 0;
  let landedCount = 0;
  let lastTick = -1;

  return {
    fell,
    landed,
    get fellCount(): number {
      return fellCount;
    },
    get landedCount(): number {
      return landedCount;
    },
    step(frame): void {
      fellCount = 0;
      landedCount = 0;
      if (frame.tick < lastTick) liveCount = 0;
      lastTick = frame.tick;
      seen.fill(0);
      const rows = frame.telegraphs;
      const keys = frame.telegraphKeys;
      const count =
        rows === undefined || keys === undefined
          ? 0
          : Math.min(frame.telegraphCount ?? 0, Math.floor(rows.length / ROW_FLOATS));
      for (let r = 0; r < count; r += 1) {
        if (keys![r] !== STAR_FALL_KEY) continue;
        const at = r * ROW_FLOATS;
        const startTick = rows![at + 3]!;
        let i = 0;
        while (i < liveCount && live[i]!.startTick !== startTick) i += 1;
        if (i === liveCount) {
          if (liveCount === STARS_MAX) continue;
          liveCount += 1;
          const star = live[i]!;
          star.x = rows![at]!;
          star.z = rows![at + 1]!;
          star.radiusM = rows![at + 2]!;
          star.startTick = startTick;
          star.endTick = rows![at + 4]!;
          copy(fell[fellCount]!, star);
          fellCount += 1;
        }
        seen[i] = 1;
      }
      // Compact the live list; a star no longer published has landed or was cancelled.
      let keep = 0;
      for (let i = 0; i < liveCount; i += 1) {
        const star = live[i]!;
        if (seen[i] === 0) {
          if (frame.tick >= star.endTick - 1) {
            copy(landed[landedCount]!, star);
            landedCount += 1;
          }
          continue;
        }
        if (keep !== i) copy(live[keep]!, star);
        keep += 1;
      }
      liveCount = keep;
    },
  };
}
