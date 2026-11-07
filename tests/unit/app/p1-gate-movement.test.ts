/**
 * The P1 browser gate's enemy-movement reader (`tests/browser/p1-movement.ts`), checked both
 * ways: it must report real chasing movement and must not report anything else (`14` §15.4).
 */
import { describe, expect, it } from "vitest";
import {
  MAX_STEP_M,
  MIN_MOVERS,
  MIN_STEP_M,
  enemyCount,
  moversWithinOneKind,
  type EnemyBuffer,
  type Point,
  type Readings,
} from "../../browser/p1-movement";

const PLAYER: Point = { x: 0, z: 0 };

function reading(buffers: Array<[number, Point[]]>, player: Point | null = PLAYER): Readings {
  const enemyBuffers: EnemyBuffer[] = buffers.map(([id, points]) => ({ id, points }));
  return { player, enemyBuffers, uploads: 1 };
}

/** `n` enemies standing on a ring 20 m from the player, in one buffer. */
function ring(n: number, radius = 20): Point[] {
  return Array.from({ length: n }, (_, i) => {
    const angle = (i / n) * Math.PI * 2;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
  });
}

/** The same enemies, each stepped `step` metres straight at the player. */
function chase(points: Point[], step: number): Point[] {
  return points.map((p) => {
    const d = Math.hypot(p.x, p.z);
    return { x: p.x - (p.x / d) * step, z: p.z - (p.z / d) * step };
  });
}

describe("moversWithinOneKind (P1 gate reader)", () => {
  it("counts enemies that chase the player", () => {
    const before = ring(5);
    expect(moversWithinOneKind(reading([[0, before]]), reading([[0, chase(before, 0.5)]]))).toBe(5);
  });

  it("counts nothing for a frozen run: identical reads, and sub-threshold jitter", () => {
    const before = ring(5);
    expect(moversWithinOneKind(reading([[0, before]]), reading([[0, before]]))).toBe(0);
    const jitter = chase(before, MIN_STEP_M / 2);
    expect(moversWithinOneKind(reading([[0, before]]), reading([[0, jitter]]))).toBe(0);
  });

  it("does not count a spawn that appears within 3 m of an older, stationary enemy", () => {
    const old: Point = { x: 20, z: 0 };
    const spawn: Point = { x: 20 + MAX_STEP_M - 0.5, z: 0 };
    const before = reading([[0, [old]]]);
    const after = reading([[0, [old, spawn]]]);
    expect(moversWithinOneKind(before, after)).toBe(0);
  });

  it("a spawn near a chaser's old position, away from the player, is not counted either", () => {
    // The nearest-first match pairs the old enemy with the spawn (0.3 m, moving away from the
    // player), which is rejected; the real chaser is left unmatched. The reader under-counts a
    // chaser here and never over-counts; MIN_MOVERS keeps one such coincidence from deciding.
    const a: Point = { x: 20, z: 0 };
    const chased: Point = { x: 19, z: 0 };
    const spawn: Point = { x: 20.3, z: 0 };
    expect(moversWithinOneKind(reading([[0, [a]]]), reading([[0, [chased, spawn]]]))).toBe(0);
  });

  it("does not count movement away from the player", () => {
    const before = ring(4);
    const away = chase(before, -0.5);
    expect(moversWithinOneKind(reading([[0, before]]), reading([[0, away]]))).toBe(0);
  });

  it("does not count a jump past the step bound (a respawn elsewhere)", () => {
    const before = ring(3);
    const after = chase(before, MAX_STEP_M + 1);
    expect(moversWithinOneKind(reading([[0, before]]), reading([[0, after]]))).toBe(0);
  });

  it("keeps kinds apart: movement in one buffer cannot be explained by another buffer's enemies", () => {
    const basics = ring(4);
    const elites = ring(4, 30);
    const before = reading([
      [0, basics],
      [1, elites],
    ]);
    // Each kind moves on its own: the result is the best single kind, not the sum.
    const bothMove = reading([
      [0, chase(basics, 0.5)],
      [1, chase(elites, 0.5)],
    ]);
    expect(moversWithinOneKind(before, bothMove)).toBe(4);
    // Enemy positions from buffer 1 appearing in buffer 0's slot do not match buffer 0's earlier enemies.
    const swapped = reading([
      [0, chase(elites, 0.5)],
      [1, elites],
    ]);
    expect(moversWithinOneKind(before, swapped)).toBe(0);
    // A buffer first seen only in the second read has nothing to compare with.
    expect(moversWithinOneKind(reading([[0, basics]]), reading([[2, chase(basics, 0.5)]]))).toBe(0);
  });

  it("the gate threshold needs more than one mover", () => {
    const before = ring(1);
    const one = moversWithinOneKind(reading([[0, before]]), reading([[0, chase(before, 0.5)]]));
    expect(one).toBe(1);
    expect(one).toBeLessThan(MIN_MOVERS);
  });
});

describe("enemyCount", () => {
  it("sums live rows across kinds", () => {
    expect(
      enemyCount(
        reading([
          [0, ring(3)],
          [1, ring(2)],
        ]),
      ),
    ).toBe(5);
    expect(enemyCount(reading([]))).toBe(0);
  });
});
