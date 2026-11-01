import { describe, expect, it } from "vitest";
import { gen, idx } from "@/core/ecs";
import { EntityTable, RELEASE_NO_STORES } from "@/sim/ecs";

// 02 §4.1/§4.2, charter §2.2, R-16.7: per-world monotonic allocation recycled
// through a free-list; a stale handle is rejected by comparing generations.
describe("sim/ecs EntityTable", () => {
  it("allocates monotonically from index 1, reserving 0 for NULL_HANDLE", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    expect(idx(t.alloc())).toBe(1);
    expect(idx(t.alloc())).toBe(2);
    expect(idx(t.alloc())).toBe(3);
  });

  it("packs the generation the slot currently holds", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    expect(gen(t.alloc())).toBe(0);
  });

  it("reports a freshly allocated handle as alive", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    const h = t.alloc();
    expect(t.isAlive(h)).toBe(true);
  });

  it("rejects NULL_HANDLE — index 0 is never a live slot", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    expect(t.isAlive(0 as ReturnType<typeof t.alloc>)).toBe(false);
  });

  it("frees a slot and reuses its index with a bumped generation", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    const first = t.alloc();
    t.free(first);
    const second = t.alloc();
    expect(idx(second)).toBe(idx(first));
    expect(gen(second)).toBe(gen(first) + 1);
  });

  it("marks a freed handle dead", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    const h = t.alloc();
    t.free(h);
    expect(t.isAlive(h)).toBe(false);
  });

  it("rejects a stale handle after free and reuse — the generation check", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    const stale = t.alloc();
    t.free(stale);
    const live = t.alloc();
    // Same index, different generation: the old handle must not address the slot.
    expect(idx(stale)).toBe(idx(live));
    expect(t.isAlive(stale)).toBe(false);
    expect(t.isAlive(live)).toBe(true);
  });

  it("does not grow the free list unboundedly across alloc/destroy cycles", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    for (let i = 0; i < 500; i++) {
      const h = t.alloc();
      t.free(h);
    }
    expect(t.freeListLength).toBe(1);
    expect(t.liveCount).toBe(0);
    // Only index 0 (reserved) plus index 1 are ever carved out.
    expect(t.slotCapacity).toBe(2);
  });

  it("reuses freed slots before carving new indices (free-list pops first)", () => {
    const t = new EntityTable(RELEASE_NO_STORES);
    const a = t.alloc();
    const b = t.alloc();
    t.free(a);
    t.free(b);
    // LIFO pop: the last freed index is reused first (02 §4.2 "pop head").
    expect(idx(t.alloc())).toBe(idx(b));
    expect(idx(t.alloc())).toBe(idx(a));
    expect(t.slotCapacity).toBe(3);
  });
});
