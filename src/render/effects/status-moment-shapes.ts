/**
 * `render/effects/status-moment-shapes` — the layers of the one-shot status moments (`R-30.11`):
 * the shatter as a Freeze ends and the puff on a Poison tick. L4, headless.
 */

import { FLIP, FLIP_FRAMES, FULL_CIRCLE, L, type Layer } from "./layer";

/** Ice breaking off a body: shards thrown out and falling, a glint and a frost ring. */
const SHATTER: readonly Layer[] = [
  L({
    prim: "crystal",
    parts: 8,
    spread: FULL_CIRCLE,
    r0: 0.2,
    r1: 0.9,
    y0: 0.8,
    rise: 0.4,
    gravity: 14,
    size0: 0.13,
    size1: 0.07,
    aspect: 2.4,
    pitch: 0.9,
    accentEvery: 2,
    fadePow: 0.6,
  }),
  L({
    prim: "sprite",
    sprite: FLIP.glint,
    frames: FLIP_FRAMES,
    fps: 30,
    y0: 1,
    size0: 0.9,
    size1: 0.5,
    tint: "accent",
    alpha: 0.9,
  }),
  L({ prim: "ring", r0: 0.2, r1: 0.9, y0: 0.05, alpha: 0.6, fadePow: 1.2 }),
];

/** A Poison tick: a small green puff and a few bubbles lifting off. */
const POISON_TICK: readonly Layer[] = [
  L({
    prim: "sprite",
    sprite: FLIP.smoke,
    frames: FLIP_FRAMES,
    fps: 32,
    y0: 1,
    rise: 0.3,
    size0: 0.35,
    size1: 0.6,
    alpha: 0.7,
  }),
  L({
    prim: "orb",
    parts: 4,
    spread: FULL_CIRCLE,
    r0: 0.1,
    r1: 0.35,
    y0: 0.9,
    rise: 0.6,
    size0: 0.07,
    size1: 0.03,
    accentEvery: 2,
  }),
];

/** Shape-table entries, spread into `shapes`' table. */
export const STATUS_MOMENT_SHAPES = {
  status_shatter: { body: SHATTER, hit: SHATTER },
  status_poison_tick: { body: POISON_TICK, hit: POISON_TICK },
} as const;
