/**
 * `render/effects/attached` — the bodies of projectile skills, drawn at the projectile's own
 * position every frame (`01` R-32.2, `22` §4). L4, headless: a fixed-capacity struct of arrays the
 * snapshot bridge fills as it emits each projectile row and the effect layout reads, so a
 * skill's travel layers ride the real projectile instead of flying from the cast origin to
 * where the target was. Nothing allocates after construction (`AGENTS.md` §4).
 */

/** The projectile bodies of one frame. */
export interface AttachedBodies {
  readonly capacity: number;
  /** Bodies written this frame. */
  count: number;
  /** The set slot (`vfxSetIndex`) of each body. */
  readonly setIdx: Int16Array;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  readonly yaw: Float32Array;
  /** Drop every body (a frame starts empty). */
  clear(): void;
  /** Append a body; returns `false` when full. */
  add(setIdx: number, x: number, y: number, z: number, yaw: number): boolean;
}

export function createAttachedBodies(capacity: number): AttachedBodies {
  const bodies: AttachedBodies = {
    capacity,
    count: 0,
    setIdx: new Int16Array(capacity),
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    z: new Float32Array(capacity),
    yaw: new Float32Array(capacity),
    clear(): void {
      bodies.count = 0;
    },
    add(setIdx, x, y, z, yaw): boolean {
      const i = bodies.count;
      if (i >= capacity) return false;
      bodies.setIdx[i] = setIdx;
      bodies.x[i] = x;
      bodies.y[i] = y;
      bodies.z[i] = z;
      bodies.yaw[i] = yaw;
      bodies.count = i + 1;
      return true;
    },
  };
  return bodies;
}
