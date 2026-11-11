/**
 * Movement-derived instance facing (`R-2.12`, `09` §11.3, `R-14.7`): an enemy mesh turns
 * toward the movement the snapshot publishes between two ticks, holds its last facing
 * while a tick publishes no movement, and blends the turn across `alpha` the way position
 * blends. Boss lanes are excluded — their facing comes from the published yaw column,
 * which the boss aim path owns (`R-12.14`) — and the player keeps its latched aim yaw.
 */
import { describe, expect, it } from "vitest";
import {
  MATRIX_FLOATS,
  MESH_KIND,
  createSnapshotBridge,
  headingFromDelta,
  type InstancePool,
} from "@/render/scene";
import { makeSnapshot, translationOf, type RowSpec } from "./snapshot-fixture";

const BASIC = MESH_KIND.ENEMY_BASIC;
const BOSS = MESH_KIND.BOSS;
const PLAYER = MESH_KIND.PLAYER;

/** A bridge that draws every row from the full-model pool, so these tests read one pool per lane. */
function nearBridge(): ReturnType<typeof createSnapshotBridge> {
  return createSnapshotBridge(undefined, null, {
    distanceM: Number.POSITIVE_INFINITY,
    nearCap: Number.POSITIVE_INFINITY,
  });
}

function basicRow(index: number, x: number, z = 0, extra: Partial<RowSpec> = {}): RowSpec {
  return { index, x, z, meshKind: BASIC, ...extra };
}

/**
 * The yaw read back from a drawn instance matrix: local +Z lands on `(m[8], m[10])` as
 * `(sin yaw, cos yaw)` (`09` §11.3), so the inverse recovers the yaw the mesh was drawn with.
 */
function yawOf(pool: InstancePool, slot: number): number {
  const o = slot * MATRIX_FLOATS;
  return Math.atan2(pool.matrices[o + 8]!, pool.matrices[o + 10]!);
}

describe("headingFromDelta — R-2.12, 09 §11.3 (+Z forward), R-14.7", () => {
  it("faces the movement direction with +Z at zero and positive yaw toward +X", () => {
    expect(headingFromDelta(1, 0, 9)).toBeCloseTo(Math.PI / 2, 12);
    expect(headingFromDelta(0, 1, 9)).toBeCloseTo(0, 12);
    expect(headingFromDelta(-1, 0, 9)).toBeCloseTo(-Math.PI / 2, 12);
    expect(headingFromDelta(0, -1, 9)).toBeCloseTo(Math.PI, 12);
    expect(headingFromDelta(3, 4, 9)).toBeCloseTo(Math.atan2(3, 4), 12);
  });

  it("holds the previous heading for a movement that is exactly zero", () => {
    expect(headingFromDelta(0, 0, 1.25)).toBe(1.25);
    expect(headingFromDelta(-0, 0, 2.5)).toBe(2.5);
    expect(headingFromDelta(0, -0, -3)).toBe(-3);
  });

  it("does not hold a movement that merely starts at an exact-zero component", () => {
    expect(headingFromDelta(0, 1e-9, 5)).toBeCloseTo(0, 9);
    expect(headingFromDelta(1e-9, 0, 5)).toBeCloseTo(Math.PI / 2, 9);
  });
});

describe("bridge derived facing — R-2.12 (published movement drives the mesh)", () => {
  it("turns a creature toward the movement published by the new tick", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(2, 0)], { tick: 1, alpha: 1 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(0, 6);

    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 2, alpha: 1 }));
    expect(bridge.stats.drawn).toBe(2);
    expect(translationOf(bridge.pools[BASIC]!, 0)[0]).toBeCloseTo(1, 5);
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(Math.PI / 2, 6);
  });

  it("blends the turn across alpha like position does", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(2, 0)], { tick: 1, alpha: 1 }));
    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 2, alpha: 0.5 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(Math.PI / 4, 6);

    // A second frame of the same tick only advances alpha: the heading state stays put.
    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 2, alpha: 0.5 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(Math.PI / 4, 6);
    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 2, alpha: 1 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(Math.PI / 2, 6);
  });

  it("keeps the last facing while a tick publishes no movement instead of snapping", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(2, 0)], { tick: 1, alpha: 1 }));
    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 2, alpha: 1 }));

    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 3, alpha: 0.5 }));
    const mid = yawOf(bridge.pools[BASIC]!, 0);
    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 3, alpha: 1 }));
    const full = yawOf(bridge.pools[BASIC]!, 0);

    // The published yaw column is zero for these rows; a snap to it would read ~0.
    expect(Math.abs(mid)).toBeGreaterThan(1);
    expect(full).toBeCloseTo(Math.PI / 2, 6);
    expect(Math.abs(full)).toBeGreaterThan(1);
  });

  it("turns again when the movement changes direction, including a reversal", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(2, 0, 0)], { tick: 1, alpha: 1 }));
    bridge.update(makeSnapshot([basicRow(2, 1, 0)], { tick: 2, alpha: 1 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(Math.PI / 2, 6);

    bridge.update(makeSnapshot([basicRow(2, 1, 1)], { tick: 3, alpha: 1 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(0, 6);

    bridge.update(makeSnapshot([basicRow(2, 1, 0)], { tick: 4, alpha: 1 }));
    expect(Math.abs(yawOf(bridge.pools[BASIC]!, 0))).toBeCloseTo(Math.PI, 6);
  });

  it("gives each creature its own heading in the same tick", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(2, 0, 0), basicRow(4, 10, 0)], { tick: 1, alpha: 1 }));
    bridge.update(makeSnapshot([basicRow(2, 1, 0), basicRow(4, 10, -1)], { tick: 2, alpha: 1 }));
    expect(bridge.stats.drawn).toBe(3);
    const pool = bridge.pools[BASIC]!;
    // Rows draw in ascending slot order: the +X mover took slot 0, the -Z mover slot 1.
    expect(translationOf(pool, 0)[0]).toBeCloseTo(1, 5);
    expect(translationOf(pool, 1)[2]).toBeCloseTo(-1, 5);
    expect(yawOf(pool, 0)).toBeCloseTo(Math.PI / 2, 6);
    expect(Math.abs(yawOf(pool, 1))).toBeCloseTo(Math.PI, 6);
  });

  it("faces a newly drawn row at its published yaw until a movement delta exists", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(2, 0)], { tick: 1, alpha: 1 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(0, 6);
    bridge.update(makeSnapshot([basicRow(3, 4, 4)], { tick: 2, alpha: 1 }));
    // The row only in the snapshot pops in at its own transform, not a derived heading.
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(0, 6);
  });

  it("blends a turn across ±π along the shortest arc at the heading blend (R-2.12, 09 §4.2)", () => {
    // Two published moves whose headings sit just inside ∓3 rad: atan2(sin θ, cos θ) = θ
    // (09 §11.3), so the held headings land near −3.0 then +3.0 and the turn crosses ±π.
    const bridge = nearBridge();
    const x1 = Math.sin(-3);
    const z1 = Math.cos(-3);
    const x2 = x1 + Math.sin(3);
    const z2 = z1 + Math.cos(3);
    bridge.update(makeSnapshot([basicRow(2, 0, 0)], { tick: 1, alpha: 1 }));
    bridge.update(makeSnapshot([basicRow(2, x1, z1)], { tick: 2, alpha: 1 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(-3, 6);

    bridge.update(makeSnapshot([basicRow(2, x2, z2)], { tick: 3, alpha: 0.5 }));
    const yaw = yawOf(bridge.pools[BASIC]!, 0);
    // prev ≈ −3.0, held ≈ +3.0, alpha 0.5: the shortest arc crosses ±π, so the drawn yaw
    // sits at |π|. A plain non-wrapping blend would read ~0.
    expect(Math.abs(yaw)).toBeGreaterThan(3.0);
    expect(Math.abs(yaw)).toBeCloseTo(Math.PI, 6);
  });

  it("seeds a new row from its published yaw column, not zero, on the run's first tick (D-445)", () => {
    const bridge = nearBridge();
    // Tick 0 with a published yaw of 0.6 and no movement yet: a heading stamp that aliased
    // tick 0 would skip the seed, and a zero seed would draw 0. Neither value is 0.6.
    bridge.update(makeSnapshot([basicRow(2, 4, -2, { rotY: 0.6 })], { tick: 0, alpha: 0.5 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(0.6, 6);

    // Still no movement next tick: the mesh keeps drawing the published yaw, whole.
    bridge.update(makeSnapshot([basicRow(2, 4, -2, { rotY: 0.6 })], { tick: 1, alpha: 0.5 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(0.6, 6);
  });
});

describe("bridge facing exclusions — R-12.14 (boss), R-14.7 (player aim)", () => {
  it("draws a boss row at its published yaw column while it moves", () => {
    const bridge = nearBridge();
    const bossRow = (x: number, z: number): RowSpec => ({
      index: 6,
      x,
      z,
      rotY: 0.7,
      meshKind: BOSS,
    });
    bridge.update(makeSnapshot([basicRow(2, 0, 0), bossRow(0, 0)], { tick: 1, alpha: 1 }));
    bridge.update(makeSnapshot([basicRow(2, 1, 0), bossRow(5, 3)], { tick: 2, alpha: 1 }));

    // The creature in the same snapshot follows its movement; the boss keeps its column.
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(Math.PI / 2, 6);
    expect(yawOf(bridge.pools[BOSS]!, 0)).toBeCloseTo(0.7, 6);
  });

  it("draws the player row at its latched aim yaw while it moves", () => {
    const bridge = nearBridge();
    const playerRow = (x: number): RowSpec => ({
      index: 9999,
      x,
      z: 0,
      rotY: 0.4,
      meshKind: PLAYER,
    });
    bridge.update(
      makeSnapshot([playerRow(0)], { tick: 1, alpha: 1, player: { index: 9999, rotY: 0.4 } }),
    );
    bridge.update(
      makeSnapshot([playerRow(4)], { tick: 2, alpha: 1, player: { index: 9999, rotY: 0.4 } }),
    );
    expect(translationOf(bridge.pools[PLAYER]!, 0)[0]).toBeCloseTo(4, 5);
    expect(yawOf(bridge.pools[PLAYER]!, 0)).toBeCloseTo(0.4, 6);
  });
});

describe("bridge.reset — a new run starts every mesh at the published yaw", () => {
  it("forgets a derived heading held across the reset", () => {
    const bridge = nearBridge();
    bridge.update(makeSnapshot([basicRow(2, 0)], { tick: 1, alpha: 1 }));
    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 2, alpha: 1 }));
    expect(yawOf(bridge.pools[BASIC]!, 0)).toBeCloseTo(Math.PI / 2, 6);

    bridge.reset();
    bridge.update(makeSnapshot([basicRow(2, 1)], { tick: 3, alpha: 1 }));
    expect(Math.abs(yawOf(bridge.pools[BASIC]!, 0))).toBeLessThan(0.05);
  });
});
