import { describe, expect, it } from "vitest";
import { REGISTRY } from "@/sim/systems/registry";
import { SoAStore } from "@/sim/ecs";
import { TargetStore } from "@/sim/combat";
import { idx } from "@/core/ecs";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * `AGENTS.md` §4 / `13` §6.1 rule 1 — **`writeTarget` must allocate nothing.**
 *
 * **Why this test replaces a guard that could not fail.** The earlier version
 * asserted on `TargetStore.setTarget` in isolation. A round-6 counterfactual
 * reverted `writeTarget` to its allocating form and the guard **stayed GREEN** —
 * because `writeTarget` still called `target.get(index)`, which builds a fresh row,
 * and no assertion touched the call site. It was §6's vacuity, live: a test passing
 * on both the fixed and the buggy implementation.
 *
 * So this test drives the **real production path** — a live sim, a queued targeting
 * request, the registry running `TargetingSystem` — and counts object allocations
 * made by the store. The instrument wraps the store's own `get`/`set`, so it sees
 * exactly what the call site does through the public API.
 */
describe("writeTarget allocates nothing on the hot path (§4, 13 §6.1 rule 1)", () => {
  /** Instruments every allocating entry point of a store, returning counters. */
  function instrument(target: TargetStore): { getCalls: () => number; setCalls: () => number } {
    const inner = (target as unknown as { store: SoAStore<"targetHandle" | "lockedAt"> }).store;
    let getCalls = 0;
    let setCalls = 0;
    const originalGet = inner.get.bind(inner);
    const originalSet = inner.set.bind(inner);
    (inner as unknown as { get: unknown }).get = (i: number) => {
      getCalls += 1;
      return originalGet(i);
    };
    (inner as unknown as { set: unknown }).set = (i: number, r: object) => {
      setCalls += 1;
      originalSet(i, r as never);
    };
    return { getCalls: () => getCalls, setCalls: () => setCalls };
  }

  /** A sim with a live enemy and one queued targeting request per tick. */
  function armedSim(): {
    h: SimHarness;
    target: TargetStore;
    counters: ReturnType<typeof instrument>;
  } {
    const h = makeSim({
      content: createFixtureSpec().creature("emberling", { id: "emberling" }).build(),
      runSeed: 0x7a17_e7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    const target = new TargetStore();
    (h.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Target", target);
    // A reachable enemy, so the request actually resolves to a handle.
    const near = h.sim.world.handles.alloc();
    const t = new SoAStore(["x", "z", "y", "rotY"]);
    t.set(idx(near), { x: 1, z: 0, y: 0, rotY: 0 });
    (h.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Transform", t);
    const enemy = new SoAStore(["faction"]);
    enemy.set(idx(near), { faction: 0 });
    (h.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Enemy", enemy);
    h.sim.targetRequests.push({
      requesterIndex: 0,
      origin: { x: 0, y: 0, z: 0 },
      rangeM: 100,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    });
    return { h, target, counters: instrument(target) };
  }

  it("writeTarget makes ZERO allocations on the TARGET store", () => {
    const { h, target, counters } = armedSim();
    REGISTRY.run(h.sim, h.sim.world.input, "RUN_ACTIVE");

    // The point: no `get` on the Target store (which builds a row) and no `set`
    // (which takes one). Both halves of `writeTarget` are covered.
    //
    // SCOPE, stated so this is not read as a clean bill for the whole path: the
    // instrument sees only the `Target` store. `TargetingSystem`'s candidate
    // predicates (`matchesFilter`, `healthOf`) also call `get()` on the `Enemy` and
    // `Health` stores, once per candidate per tick — those are M2's (`85b3820`),
    // predate this work, and are NOT covered here. They are reported as a named
    // carry rather than silently fixed inside a `Target`-store commit.
    expect(counters.getCalls()).toBe(0);
    expect(counters.setCalls()).toBe(0);
    // ...and it is a real resolve, not a no-op that trivially allocates nothing.
    expect(target.get(0)!.targetHandle).toBeGreaterThan(0);
  });

  // **What this guard does and does not cover — measured, because the round-7
  // review reported a read-half gap and the boundary matters.**
  //
  // COVERED: calling the store's public `get()` from `writeTarget` — the realistic
  // revert — is caught. Verified: reverting to `target.get(index)` gives
  // `expected 1 to be +0`, RED, then GREEN on restore.
  //
  // NOT COVERED: a revert that reaches a *different* store object than the one
  // instrumented here (e.g. swapping in a raw `SoAStore` via a cast). That is not
  // expressible in production code and no production path does it, so the residual
  // gap is theoretical rather than live — but it is stated rather than left implied,
  // because "the guard cannot fail" was this milestone's most expensive lesson.
  it("the counters detect the allocation (non-vacuous control)", () => {
    const { target, counters } = armedSim();
    // The shape that was live at `742bb0f`: `get` for the watermark, `set` for the
    // write. If the instrument cannot see this, the test above proves nothing.
    const before = target.get(0)?.lockedAt;
    void before;
    expect(counters.getCalls()).toBe(1);
    expect(counters.setCalls()).toBe(0);
  });

  // §6's "test both directions", applied to the accessor pair the fix introduced.
  // The first version of `getField` checked occupancy BEFORE the field name, so a
  // typo'd field returned `undefined` on an unoccupied slot while `setField` threw
  // on the same mistake. The silent half is the dangerous one on this store: a
  // mistyped "targetHandle" reads as "no target", and "no target" is a legal state,
  // so nothing downstream can tell the mistake from the truth.
  it("getField and setField are symmetric: BOTH throw on an undeclared field", () => {
    const store = new SoAStore(["a"] as const);
    const read = store as unknown as { getField(i: number, f: string): number | undefined };
    const write = store as unknown as { setField(i: number, f: string, v: number): void };

    // Unoccupied slot — the case where the ordering bug hid.
    expect(() => read.getField(0, "nope")).toThrow(/not a declared field/);
    expect(() => write.setField(0, "nope", 1)).toThrow(/not a declared field/);

    // Occupied slot — both must still throw.
    write.setField(0, "a", 1);
    expect(() => read.getField(0, "nope")).toThrow(/not a declared field/);
    expect(() => write.setField(0, "nope", 2)).toThrow(/not a declared field/);

    // ...while a DECLARED field stays honest: absent is `undefined`, not a throw.
    expect(read.getField(1, "a")).toBeUndefined();
    expect(read.getField(0, "a")).toBe(1);
  });

  it("lockedAt still restarts on a target change and holds when unchanged (R-4.4)", () => {
    const { h, target } = armedSim();
    REGISTRY.run(h.sim, h.sim.world.input, "RUN_ACTIVE");
    const first = target.get(0)!;
    expect(first.targetHandle).toBeGreaterThan(0);

    // Same target again: the watermark must hold, not be rewritten to the new tick.
    h.sim.world.tick += 5;
    h.sim.targetRequests.push({
      requesterIndex: 0,
      origin: { x: 0, y: 0, z: 0 },
      rangeM: 100,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    });
    REGISTRY.run(h.sim, h.sim.world.input, "RUN_ACTIVE");
    expect(target.get(0)!.lockedAt).toBe(first.lockedAt);
  });
});
