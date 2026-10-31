import { describe, expect, it } from "vitest";
import { publishRenderSnapshot, renderSnapshotState } from "@/sim/snapshot";
import { createPerfCountersStore } from "@/core/perf";
import { allocHandle, gen, idx, NULL_HANDLE } from "@/core/ecs";
import type { RenderSnapshot } from "@/core/contracts";

/**
 * `02` §9.1 conformance: the two guarantees an independent review found missing
 * from the `RenderSnapshot` producer — a **lossless `R-16.7` handle** and the
 * **double buffer** — plus `camera?: never`. Each test here protects a rule, not
 * a line (`AGENTS.md` §4): delete the mechanism and it must fail (non-vacuity is
 * pasted in the task report).
 *
 * A stub `sim` supplies exactly the fields the producer reads, as the sibling
 * `snapshot.test.ts` does; the `handles` stub models the real `EntityTable`
 * surface the producer needs (`handleAt`), so the generation path is exercised.
 */

interface StubRow {
  x: number;
  y: number;
  z: number;
  rotY: number;
}

/** A Transform store whose one row can be re-pointed between publishes. */
function transformStore(rows: Map<number, StubRow>) {
  return {
    forEachRow(fn: (index: number, row: StubRow) => void): void {
      for (const index of [...rows.keys()].sort((a, b) => a - b)) fn(index, rows.get(index)!);
    },
    get(index: number): StubRow | undefined {
      return rows.get(index);
    },
    /** Test-only: change a row's position between publishes. */
    set(index: number, row: StubRow): void {
      rows.set(index, row);
    },
    delete(index: number): void {
      rows.delete(index);
    },
  };
}

/** A handle table stub: `handleAt` returns the generation-aware packed handle. */
function handlesStub(generations: Map<number, number>) {
  return {
    handleAt(index: number): number {
      if (index === 0) return NULL_HANDLE;
      const generation = generations.get(index);
      if (generation === undefined) return NULL_HANDLE;
      return allocHandle(index, generation);
    },
    liveHandles: () => [] as number[],
    isAlive: () => true,
  };
}

/** Build a `sim` shim carrying exactly the fields the producer reads. */
function simStub(stores: Map<string, unknown>, handles: unknown, tick = 0) {
  return {
    world: { tick, stores: { byName: stores }, handles },
    perf: createPerfCountersStore(),
  };
}

describe("02 §9.1 — the packed handle is lossless (R-16.7, Defect 1)", () => {
  it("distinguishes the same slot index in two different generations", () => {
    const generations = new Map<number, number>([[7, 3]]);
    const rows = new Map<number, StubRow>([[7, { x: 1, y: 0, z: 1, rotY: 0 }]]);
    const transform = transformStore(rows);
    const stores = new Map<string, unknown>([["Transform", transform]]);
    const sim = simStub(stores, handlesStub(generations));

    // Generation 3 in slot 7.
    const first = publishRenderSnapshot(sim as never, 0);
    const firstHandle = first.entityHandles[0]!;
    expect(idx(firstHandle as never)).toBe(7);
    expect(gen(firstHandle as never)).toBe(3);

    // The slot is recycled: same index, bumped generation, moved position.
    generations.set(7, 4);
    transform.set(7, { x: 5, y: 0, z: 5, rotY: 0 });
    const second = publishRenderSnapshot(sim as never, 0);
    const secondHandle = second.entityHandles[0]!;

    // The two lives are distinguishable **from the snapshot alone**.
    expect(secondHandle).not.toBe(firstHandle);
    expect(idx(secondHandle as never)).toBe(7);
    expect(gen(secondHandle as never)).toBe(4);

    // Lane 0 alone cannot tell them apart — this is why the float lane was the
    // defect. Both rows pack index 7 in `entities` lane 0.
    expect(first.entities[0]).toBe(7);
    expect(second.entities[0]).toBe(7);
  });

  it("is exact for a large generation that a float32 lane would quantise", () => {
    // 2**32 + 7 is the handle for index 7, generation 1; a float32 has only 24
    // bits of exact mantissa, so it would round this. Float64 carries it exactly.
    const generations = new Map<number, number>([[7, 1]]);
    const stores = new Map<string, unknown>([
      ["Transform", transformStore(new Map<number, StubRow>([[7, { x: 0, y: 0, z: 0, rotY: 0 }]]))],
    ]);
    const sim = simStub(stores, handlesStub(generations));
    const handle = publishRenderSnapshot(sim as never, 0).entityHandles[0]!;
    expect(handle).toBe(2 ** 32 + 7);
    expect(handle).not.toBe(new Float32Array([2 ** 32 + 7])[0]);
  });
});

describe("02 §9.1 — the double buffer (Defect 2)", () => {
  it("a reader holding the previous snapshot never sees a partial batch", () => {
    const rows = new Map<number, StubRow>([[7, { x: 1, y: 0, z: 1, rotY: 0 }]]);
    const transform = transformStore(rows);
    const stores = new Map<string, unknown>([["Transform", transform]]);
    const generations = new Map<number, number>([[7, 0]]);
    const sim = simStub(stores, handlesStub(generations));

    // The reader captures the frame it is drawing this tick.
    const readerFrame = publishRenderSnapshot(sim as never, 0);
    expect(readerFrame.entities[1]).toBe(1);

    // The world changes mid-batch and the next batch publishes the new state.
    transform.set(7, { x: 9, y: 0, z: 9, rotY: 0 });
    const nextFrame = publishRenderSnapshot(sim as never, 0.5);

    // The reader's frame still shows the pre-batch world, whole and unmixed.
    expect(readerFrame.entities[1]).toBe(1);
    expect(readerFrame.entities[3]).toBe(1);
    expect(readerFrame.alpha).toBe(0);
    // The new frame carries the completed batch.
    expect(nextFrame.entities[1]).toBe(9);
    expect(nextFrame.entities[3]).toBe(9);
    expect(nextFrame.alpha).toBe(0.5);
  });

  it("reuses both buffers, so the third publish returns the first's arrays", () => {
    const stores = new Map<string, unknown>([
      ["Transform", transformStore(new Map<number, StubRow>([[7, { x: 1, y: 0, z: 1, rotY: 0 }]]))],
    ]);
    const sim = simStub(stores, handlesStub(new Map([[7, 0]])));

    publishRenderSnapshot(sim as never, 0);
    const second = publishRenderSnapshot(sim as never, 0);
    const third = publishRenderSnapshot(sim as never, 0);

    expect(second.entities.buffer).not.toBe(third.entities.buffer);
    // Same two ArrayBuffers, alternating — allocated once and reused (§9.1).
    const state = renderSnapshotState(sim as never);
    const buffers = state.buffers.map((b) => b.entities.buffer);
    expect(buffers).toContain(second.entities.buffer);
    expect(buffers).toContain(third.entities.buffer);
    expect(new Set(buffers).size).toBe(2);
  });
});

describe("02 §9.1 — no allocation on the publisher path (AGENTS.md §4, Defect 3)", () => {
  it("allocates nothing across many publishes of a fixed-size batch", () => {
    const rows = new Map<number, StubRow>([
      [7, { x: 1, y: 0, z: 1, rotY: 0 }],
      [9, { x: 2, y: 0, z: 2, rotY: 0 }],
    ]);
    const stores = new Map<string, unknown>([["Transform", transformStore(rows)]]);
    const sim = simStub(stores, handlesStub(new Map([[7, 0]])));

    // Publish twice so both buffers have seen the batch and cached their views.
    publishRenderSnapshot(sim as never, 0);
    publishRenderSnapshot(sim as never, 0);
    const state = renderSnapshotState(sim as never);
    const firstViews = state.buffers.map((b) => b.entitiesView);

    for (let i = 0; i < 500; i += 1) publishRenderSnapshot(sim as never, 0);

    // No capacity grow, so no array was reallocated on any of the 500 frames.
    expect(state.growthEvents).toBe(0);
    // The exact-count views are cached, not rebuilt each frame: a stable
    // population allocates nothing on the publisher path (AGENTS.md §4).
    for (let i = 0; i < state.buffers.length; i += 1) {
      expect(state.buffers[i]!.entitiesView).toBe(firstViews[i]);
    }
  });

  it("reuses each buffer's player object (no per-frame player allocation)", () => {
    // The previous test could not see a per-frame `new player` object: it only
    // checked the typed-array views. This asserts object identity, so a regression
    // to `snapshot.player = { … }` — one allocation per frame on the render path —
    // fails here (AGENTS.md §4, Defect 3).
    const stores = new Map<string, unknown>([
      ["Transform", transformStore(new Map<number, StubRow>([[7, { x: 1, y: 0, z: 1, rotY: 0 }]]))],
    ]);
    const sim = simStub(stores, handlesStub(new Map([[7, 0]])));

    const first = publishRenderSnapshot(sim as never, 0);
    const second = publishRenderSnapshot(sim as never, 0);
    // Double-buffered: there are exactly two player objects, one per buffer. Every
    // later publish must return one of these two, never a fresh object.
    const players = new Set<object>([first.player, second.player]);
    expect(players.size).toBe(2);
    for (let i = 0; i < 100; i += 1) {
      const next = publishRenderSnapshot(sim as never, 0);
      expect(players.has(next.player), "a fresh player object was allocated").toBe(true);
      // And the fields are still refreshed, not frozen at construction.
      expect(next.player.grounded).toBe(true);
    }
  });

  it("reports a capacity grow, and keeps identity, when a batch exceeds capacity", () => {
    const stores = new Map<string, unknown>([
      ["Transform", transformStore(new Map<number, StubRow>([[7, { x: 1, y: 0, z: 1, rotY: 0 }]]))],
    ]);
    const generations = new Map<number, number>([[7, 0]]);
    const sim = simStub(stores, handlesStub(generations));
    const transform = stores.get("Transform") as ReturnType<typeof transformStore>;

    publishRenderSnapshot(sim as never, 0);
    const state = renderSnapshotState(sim as never);
    const capacityBefore = state.capacity;
    expect(state.growthEvents).toBe(0);

    // Add rows past the default capacity; the grow is reported, not hidden.
    const added = capacityBefore + 1;
    for (let i = 0; i < added; i += 1) {
      transform.set(100 + i, { x: i, y: 0, z: 0, rotY: 0 });
    }
    const grown = publishRenderSnapshot(sim as never, 0);
    expect(state.growthEvents).toBe(1);
    expect(state.capacity).toBeGreaterThan(capacityBefore);
    expect(grown.entityHandles.length).toBe(1 + added);
  });
});

describe("02 §9.1 — camera?: never (Defect 2)", () => {
  it("never publishes a camera field", () => {
    const stores = new Map<string, unknown>();
    const sim = simStub(stores, handlesStub(new Map()));
    const snapshot: RenderSnapshot = publishRenderSnapshot(sim as never, 0);
    expect("camera" in snapshot).toBe(false);
    expect(snapshot.camera).toBeUndefined();
  });
});
