import { describe, expect, it } from "vitest";
import { SoAStore } from "@/sim/ecs";
import { TargetStore } from "@/sim/combat";

/**
 * `AGENTS.md` §4 / `13` §6.1 rule 1 — **no allocation on a hot path.**
 *
 * `writeTarget` runs inside the fixed-timestep update, once per resolving targeting
 * request per tick. It must write the `Target` row without building a row object.
 *
 * **Why this test exists rather than a comment.** The M7 re-review measured the fix
 * commit allocating **1.00 fresh object per resolving request per tick** — it had
 * separated the read from an unconditional `set(index, { … })`, which fixed the N1
 * blocker but reintroduced exactly the per-request allocation the original code was
 * written to avoid (`finding 93-3`). A docstring above it still claimed "no
 * per-request allocation", and **nothing failed**: `sim.hotPathAllocs` is hardcoded
 * `+= 0` and the stress scene never runs the targeting path, so the rule had no
 * check and was dropped silently — the failure mode §3 names.
 *
 * This closes that gap at the primitive, where both `writeTarget` and any future
 * caller are covered.
 */
describe("Target hot-path writes allocate nothing (§4, 13 §6.1 rule 1)", () => {
  /** Counts distinct objects handed to `set`, and `set` calls, on a store. */
  function instrument(store: SoAStore<"targetHandle" | "lockedAt">): {
    setCalls: () => number;
    distinct: () => number;
  } {
    let setCalls = 0;
    const seen = new Set<object>();
    const original = store.set.bind(store);
    (store as unknown as { set: unknown }).set = (index: number, row: object) => {
      setCalls += 1;
      seen.add(row);
      original(index, row as never);
    };
    return { setCalls: () => setCalls, distinct: () => seen.size };
  }

  it("setTarget writes N rows with ZERO row objects allocated", () => {
    const target = new TargetStore();
    const inner = (target as unknown as { store: SoAStore<"targetHandle" | "lockedAt"> }).store;
    const counter = instrument(inner);

    for (let i = 0; i < 10; i += 1) target.setTarget(0, 42, i);

    // The point of the test: not one row literal.
    expect(counter.setCalls()).toBe(0);
    expect(counter.distinct()).toBe(0);
    // ...and it is a real write, not a no-op that trivially allocates nothing.
    expect(target.get(0)).toEqual({ targetHandle: 42, lockedAt: 9 });
  });

  it("the counter above can detect an allocation (non-vacuous control)", () => {
    const target = new TargetStore();
    const inner = (target as unknown as { store: SoAStore<"targetHandle" | "lockedAt"> }).store;
    const counter = instrument(inner);

    // The allocating form the fix commit actually shipped. If `instrument` could
    // not see this, the test above would prove nothing.
    for (let i = 0; i < 10; i += 1) inner.set(0, { targetHandle: 42, lockedAt: i });

    expect(counter.setCalls()).toBe(10);
    expect(counter.distinct()).toBe(10);
  });

  it("setTarget CREATES a row for an unoccupied slot, not just updates one", () => {
    // The N1 blocker: an update-only write leaves the store permanently empty.
    const target = new TargetStore();
    expect(target.get(3)).toBeUndefined();
    target.setTarget(3, 7, 1);
    expect(target.get(3)).toEqual({ targetHandle: 7, lockedAt: 1 });
  });

  it("setField refuses an undeclared field rather than dropping the write silently", () => {
    const store = new SoAStore(["a"] as const);
    expect(() =>
      (store as unknown as { setField(i: number, f: string, v: number): void }).setField(
        0,
        "nope",
        1,
      ),
    ).toThrow(/not a declared field/);
  });
});
