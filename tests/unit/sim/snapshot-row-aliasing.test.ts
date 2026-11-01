import { describe, expect, it } from "vitest";
import { publishRenderSnapshot, renderSnapshotState } from "@/sim/snapshot";
import { createPerfCounterChannel } from "@/core/perf";

/**
 * `AGENTS.md` §1 + §6: the producer must **copy** each row it reads, never retain
 * the store's scratch object.
 *
 * `SoAStore.forEachRow` hands the *same* object to every callback and documents
 * "do not retain it past the callback" (`sim/ecs/stores`). A publisher that
 * stores that reference gives every published row the **last** row's values, so
 * the whole snapshot collapses onto one point. The store contract is correct;
 * the consumer must conform to it.
 *
 * **Why these tests did not exist before.** Every pre-existing snapshot test
 * supplies a stub that hands the callback a *fresh* object per row, so the
 * aliasing was invisible to all of them. The stubs below reproduce the real
 * store's reuse contract, which is the whole point: these tests fail on a
 * publisher that retains the row, and pass on one that copies it.
 *
 * **Vacuity (`AGENTS.md` §6).** Each test below fails when `collectRows` is
 * reverted to `scout.rows[count] = row`. The reverted-variant output is pasted in
 * the task report.
 */

interface AliasedRow {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

/**
 * A Transform store that reproduces `SoAStore.forEachRow`'s aliasing contract:
 * **one** scratch object, rewritten and re-handed for every row. A publisher
 * that retains it is broken exactly as it is against the real store.
 */
function aliasingTransformStore(rows: Map<number, AliasedRow>) {
  const scratch: AliasedRow = { x: 0, y: 0, z: 0, rotY: 0 };
  return {
    forEachRow(fn: (index: number, row: AliasedRow) => void): void {
      for (const index of [...rows.keys()].sort((a, b) => a - b)) {
        const r = rows.get(index)!;
        scratch.x = r.x;
        scratch.y = r.y;
        scratch.z = r.z;
        scratch.rotY = r.rotY;
        fn(index, scratch);
      }
    },
    get(index: number): AliasedRow | undefined {
      const r = rows.get(index);
      return r === undefined ? undefined : { x: r.x, y: r.y, z: r.z, rotY: r.rotY };
    },
  };
}

/** The tint lane per `R-11.16` archetype, as the dev harness assigns it. */
const TINT_BY_ARCHETYPE = [1, 2, 3, 4, 5] as const;

function renderRefStore(rows: Map<number, { meshKind: number; tint: number }>) {
  return {
    get(index: number): { meshKind: number; tint: number } | undefined {
      return rows.get(index);
    },
  };
}

function simWith(stores: Map<string, unknown>, tick = 1) {
  const perf = createPerfCounterChannel();
  return {
    world: { tick, stores: { byName: stores }, handles: {} },
    perf: perf.sink,
    store: perf.store,
  };
}

/** Read the x/z lanes of every published row, in publish order. */
function positionsOf(entities: Float32Array): Array<{ x: number; z: number }> {
  const out: Array<{ x: number; z: number }> = [];
  for (let i = 0; i * 7 < entities.length; i += 1) {
    out.push({ x: entities[i * 7 + 1]!, z: entities[i * 7 + 3]! });
  }
  return out;
}

describe("sim/snapshot — the producer copies the reused store row (AGENTS.md §1, §6)", () => {
  it("gives each published row its OWN position, not the last row's (fails on retention)", () => {
    // Five entities at five distinct positions. On the aliasing store a retaining
    // publisher publishes 5 copies of the LAST position.
    const rows = new Map<number, AliasedRow>();
    const expected: Array<{ x: number; z: number }> = [];
    for (let i = 0; i < 5; i += 1) {
      const x = i * 10;
      const z = i * 100;
      rows.set(i + 1, { x, y: 0, z, rotY: 0 });
      expected.push({ x, z });
    }
    const stores = new Map<string, unknown>([["Transform", aliasingTransformStore(rows)]]);
    const snapshot = publishRenderSnapshot(simWith(stores) as never, 0);

    const actual = positionsOf(snapshot.entities);
    expect(actual.length).toBe(5);
    // The falsifying direction: distinct per-slot positions, in ascending index
    // order (R-2.11). A retaining publisher collapses these to [40,400] ×5.
    expect(actual).toEqual(expected);
    expect(new Set(actual.map((p) => `${p.x},${p.z}`)).size).toBe(5);
  });

  it("publishes N distinct positions for N entities and preserves the row count", () => {
    const N = 64;
    const rows = new Map<number, AliasedRow>();
    for (let i = 0; i < N; i += 1) rows.set(i + 1, { x: i * 1.5, y: 0, z: -i * 2.25, rotY: i });
    const stores = new Map<string, unknown>([["Transform", aliasingTransformStore(rows)]]);
    const snapshot = publishRenderSnapshot(simWith(stores) as never, 0);

    // The row count is preserved exactly, and each row carries its own position.
    expect(snapshot.entities.length).toBe(N * 7);
    const actual = positionsOf(snapshot.entities);
    expect(actual.length).toBe(N);
    expect(new Set(actual.map((p) => `${p.x},${p.z}`)).size).toBe(N);
    // `toBeCloseTo` (not `toEqual`) for the zero lanes: `-0` and `0` are the same
    // position but not `Object.is`-equal, which `toEqual` distinguishes.
    expect(actual[0]!.x).toBeCloseTo(0, 5);
    expect(actual[0]!.z).toBeCloseTo(0, 5);
    expect(actual[N - 1]!.x).toBeCloseTo((N - 1) * 1.5, 5);
    expect(actual[N - 1]!.z).toBeCloseTo(-(N - 1) * 2.25, 5);
  });

  it("carries all five R-11.16 archetype tint lanes distinctly at their own positions", () => {
    // R-11.16 names five archetypes (basic/fast/tank/ranged/explosive). The
    // harness tints each one differently so a capture can distinguish them; a
    // collapsed publisher stacks all five quads on one point and renders a single
    // lane, which is exactly the M4 evidence defect.
    const rows = new Map<number, AliasedRow>();
    const refs = new Map<number, { meshKind: number; tint: number }>();
    TINT_BY_ARCHETYPE.forEach((tint, i) => {
      const index = i + 1;
      rows.set(index, { x: 100 + i * 50, y: 0, z: i * 50, rotY: 0 });
      refs.set(index, { meshKind: 1, tint });
    });
    const stores = new Map<string, unknown>([
      ["Transform", aliasingTransformStore(rows)],
      ["RenderReference", renderRefStore(refs)],
    ]);
    const snapshot = publishRenderSnapshot(simWith(stores) as never, 0);

    const lanes = TINT_BY_ARCHETYPE.map((_t, i) => ({
      tint: snapshot.entities[i * 7 + 6]!,
      x: snapshot.entities[i * 7 + 1]!,
      z: snapshot.entities[i * 7 + 3]!,
    }));
    // Five distinct tints, each at its OWN position — five lanes, not one.
    expect(lanes.map((l) => l.tint)).toEqual([...TINT_BY_ARCHETYPE]);
    expect(new Set(lanes.map((l) => l.x)).size).toBe(5);
    expect(lanes.map((l) => `${l.x},${l.z}`)).toEqual([
      "100,0",
      "150,50",
      "200,100",
      "250,150",
      "300,200",
    ]);
  });

  it("keeps positions correct across successive publishes of a moving population", () => {
    // The row objects are rewritten between publishes. A publisher that retains
    // the scratch row would show the *previous* frame's last position on every
    // row; copying must track both the positions and their per-row identity.
    const rows = new Map<number, AliasedRow>();
    for (let i = 0; i < 4; i += 1) rows.set(i + 1, { x: i, y: 0, z: 0, rotY: 0 });
    const transform = aliasingTransformStore(rows);
    const stores = new Map<string, unknown>([["Transform", transform]]);
    const sim = simWith(stores);

    const first = publishRenderSnapshot(sim as never, 0);
    expect(positionsOf(first.entities).map((p) => p.x)).toEqual([0, 1, 2, 3]);

    for (let i = 0; i < 4; i += 1) rows.set(i + 1, { x: i + 100, y: 0, z: 0, rotY: 0 });
    const second = publishRenderSnapshot(sim as never, 0);
    expect(positionsOf(second.entities).map((p) => p.x)).toEqual([100, 101, 102, 103]);
  });

  it("allocates nothing per frame once warmed up, and reports a capacity grow", () => {
    // The existing convention (`snapshot-conformance.test.ts`): publish twice to
    // warm both buffers, then publish many times and assert no capacity grow. The
    // per-slot row copies must be preallocated, not rebuilt per frame.
    const rows = new Map<number, AliasedRow>();
    for (let i = 0; i < 32; i += 1) rows.set(i + 1, { x: i, y: 0, z: i, rotY: 0 });
    const transform = aliasingTransformStore(rows);
    const stores = new Map<string, unknown>([["Transform", transform]]);
    const sim = simWith(stores);

    publishRenderSnapshot(sim as never, 0);
    publishRenderSnapshot(sim as never, 0);
    const state = renderSnapshotState(sim as never);
    const views = state.buffers.map((b) => b.entitiesView);

    for (let i = 0; i < 500; i += 1) publishRenderSnapshot(sim as never, 0);

    expect(state.growthEvents).toBe(0);
    for (let i = 0; i < state.buffers.length; i += 1) {
      expect(state.buffers[i]!.entitiesView).toBe(views[i]);
    }

    // And a batch past capacity is reported, not hidden — the same grow path that
    // sizes `indices` sizes the per-slot rows.
    const capacity = state.capacity;
    for (let i = 0; i < capacity + 1; i += 1) {
      rows.set(1000 + i, { x: i, y: 0, z: 0, rotY: 0 });
    }
    const grown = publishRenderSnapshot(sim as never, 0);
    expect(state.growthEvents).toBe(1);
    expect(grown.entities.length).toBe(rows.size * 7);
    // The grown scout still copies correctly: the first and last rows differ.
    const xs = positionsOf(grown.entities).map((p) => p.x);
    expect(xs[0]).toBe(0);
    expect(xs[xs.length - 1]).toBe(capacity);
    expect(new Set(xs).size).toBeGreaterThan(1);
  });
});
