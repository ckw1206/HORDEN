import { describe, expect, it } from "vitest";
import { REGISTRY } from "@/sim/systems/registry";
import { SoAStore, STORE_STORAGE_SIDE, type StoreName } from "@/sim/ecs";
import { TargetStore, TransformStore, createM2ComponentStores } from "@/sim/combat";
import { idx } from "@/core/ecs";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/**
 * `AGENTS.md` §4 (`13` §6.1 rule 1) and §3 ("a rule with no check is dropped
 * silently") — **the store defect class, enumerated once by mechanism.**
 *
 * **Why this file exists rather than a fifth instance fix.** M7 ran seven review
 * rounds. Each fix for one instance of this class introduced the next, and the
 * claim "no live instance of the class remains" was false three times
 * (`M7.5-KICKOFF.md` §0). The class is not one bug; it is one *shape* that has
 * worn six costumes, each invisible to the check that existed at the time:
 *
 * | # | Costume | Why the check of the day missed it |
 * |---|---|---|
 * | 1 | a write that silently lands nowhere | `get()` returns a copy, so mutating it writes a throwaway |
 * | 2 | a write that cannot create its row | `forEachRow` visits occupied slots only, so a `set` inside it is update-only |
 * | 3 | a read that allocates | `get()` builds a fresh `{}` per call, on the hot path |
 * | 4 | a read that allocates **inside a write method** | the write looks non-allocating; its internal read is not |
 * | 5 | a declared-but-absent store | `stateHash` skipped a missing store silently |
 * | 6 | a silent failure indistinguishable from a legal state | a typo'd field reads as "no target", and no-target is legal |
 *
 * **The gap this file closes, which is subtler than "the guard cannot fail".**
 * Both predecessors (`targeting-no-alloc.test.ts`, `target-store-no-alloc.test.ts`)
 * have a **non-vacuity control that calls the instrumented primitive directly, in
 * its own `it()`, on a fresh object.** That proves the *instrument* can observe an
 * allocation. It does **not** prove the *zero-assertion test* would observe one
 * **originating from the production path** — a strictly weaker claim, and only the
 * weaker one was ever tested. That is the round-7 F2 gap, and it is why a revert
 * could stay GREEN while claiming to cover the shape.
 *
 * So every control here **shares one run with the assertion it protects**: the
 * same instrument, the same production entry point, the same `it()`, and — the
 * part an earlier revision of *this* file got wrong — the control **plants** an
 * allocation rather than merely observing one. A control that only observes is
 * decorative: with `afterFirst` already in the assertion, a second observation
 * adds nothing, and deleting the control entirely would pass identically.
 *
 * **Two attachment-point errors an earlier revision of this file shipped, both
 * caught in review, both recorded because they are this class's own disease:**
 *
 * 1. **The instrument was on the wrong object.** Costume 3 spied on the inner
 *    `SoAStore.get`, but `writeTarget` calls `has`/`field`/`setTarget` on the
 *    **wrapper** — and `TargetStore.field` delegates to `inner.getField`, never to
 *    `inner.get`. Measured on the production sequence:
 *    `{"get":0,"getField":2,"has":3,"setField":2,"set":0}`. A counter on a method
 *    production never calls proves nothing about production. The spy is now on the
 *    wrapper (`spyOnProductionSurface`).
 * 2. **The control planted nothing.** It ran a second resolve and observed it,
 *    which is not a control. It now drives an allocating call through the same
 *    wrapper and asserts the counter moves.
 *
 * ---
 *
 * **SCOPE — what this file does NOT see. Read this before citing it as clean.**
 *
 * - **It does not see the `Enemy` or `Health` stores.** `TargetingSystem`'s
 *   candidate predicates (`matchesFilter`, `healthOf`) call `get()` on those once
 *   per candidate per tick. They are M2's (`85b3820`), predate this work, and are
 *   a **named carry, not a fix here** (`M7-rereview-read-half.md` §7.2). Costume 3's
 *   instance is genuinely live on that path and this guard is silent about it.
 * - **It does not see `src/sim/systems/**`.** `targeting-system.ts` carries the
 *   carry above and is W1's file; this guard observes it from outside, through the
 *   public store API, and does not edit it.
 * - **It does not see the `Projectile` and `StatusEffects` stores**, which are
 *   `"owed"` in `STORE_STATUS` — built, published, but exposing no `{slots(),get()}`
 *   pair, so the fold cannot read them. Costume 5 is silent about them **by
 *   declaration**, and that declaration is checked in
 *   `tests/determinism/store-construction.test.ts`, not here.
 * - **It does not prove speed.** It counts allocations at instrumented boundaries,
 *   which is a proxy. A zero here means "no row object crossed these boundaries",
 *   not "this tick is fast".
 * - **It does not see allocations inside a callee that never touches an instrumented
 *   store.** A hidden `{}` built and discarded within one function is invisible.
 */
describe("store defect class — enumerated by mechanism, not by instance", () => {
  /**
   * The instrument: count every allocating entry point a caller can reach on a
   * store, at the *store object* boundary rather than at one method.
   *
   * `get` is the allocating read (`SoAStore.get` builds a fresh `{}`); `set` is the
   * allocating write (it takes a row object). `field`/`setField` are the
   * non-allocating pair and are deliberately NOT counted — they are the fix.
   */
  function instrumentStore<T extends object>(
    store: T,
  ): { getCalls: () => number; setCalls: () => number; rowsSeen: () => number } {
    let getCalls = 0;
    let setCalls = 0;
    const seen = new Set<object>();
    const holder = store as { get?: unknown; set?: unknown };
    if (typeof holder.get === "function") {
      const original = (holder.get as (i: number) => unknown).bind(store);
      holder.get = (i: number) => {
        getCalls += 1;
        return original(i);
      };
    }
    if (typeof holder.set === "function") {
      const originalSet = (holder.set as (i: number, r: object) => void).bind(store);
      holder.set = (i: number, r: object) => {
        setCalls += 1;
        seen.add(r);
        originalSet(i, r);
      };
    }
    return {
      getCalls: () => getCalls,
      setCalls: () => setCalls,
      rowsSeen: () => seen.size,
    };
  }

  /** The inner `SoAStore` a wrapper store holds, instrumented at the primitive. */
  function instrumentInner(inner: SoAStore<string>): ReturnType<typeof instrumentStore> {
    return instrumentStore(inner as unknown as object);
  }

  /**
   * The instrument that matters for costume 3: a spy on the **wrapper** the
   * production caller actually reaches, counting the three methods `writeTarget`
   * calls on it.
   *
   * **Why the wrapper and not the inner `SoAStore` — this was a live defect in an
   * earlier revision of this file.** `writeTarget` (`targeting-system.ts:206`)
   * resolves `sim.world.stores.byName.get("Target")` and calls `target.has`,
   * `target.field` and `target.setTarget` on the **wrapper**. `TargetStore.field`
   * delegates to `this.store.getField(index, name)` (`target-store.ts:101-103`) —
   * it does **not** call `inner.get`. Measured on the production sequence:
   *
   * ```
   * PRODUCTION-PATH inner calls: {"get":0,"getField":2,"has":3,"setField":2,"set":0}
   * ```
   *
   * So an instrument on `inner.get` measures a method the production read path
   * **never calls**; a RED there is produced by the test's own `target.get(0)`
   * probe, not by the production path. That is the round-6/7 vice one level down —
   * a guard proving itself on the primitive instead of on the caller. Counting the
   * wrapper's call surface is what makes the assertion a statement about
   * `writeTarget`.
   *
   * `describe` names the method, so a failure says *which* call appeared.
   */
  function spyOnProductionSurface(target: TargetStore): {
    calls: () => { has: number; field: number; setTarget: number; get: number };
    total: () => number;
  } {
    const counts = { has: 0, field: 0, setTarget: 0, get: 0 };
    const patch = (name: keyof typeof counts): void => {
      const holder = target as unknown as Record<string, unknown>;
      const original = (holder[name] as (...a: unknown[]) => unknown).bind(target);
      holder[name] = (...args: unknown[]) => {
        counts[name] += 1;
        return original(...args);
      };
    };
    for (const name of ["has", "field", "setTarget", "get"] as const) patch(name);
    return {
      calls: () => ({ ...counts }),
      total: () => counts.has + counts.field + counts.setTarget + counts.get,
    };
  }

  /**
   * A live sim with one reachable enemy and one queued targeting request — the
   * real production path, not a hand-called method.
   */
  function armedSim(): { h: SimHarness; target: TargetStore } {
    const h = makeSim({
      content: createFixtureSpec().creature("emberling", { id: "emberling" }).build(),
      runSeed: 0x7a17_e7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
    const target = new TargetStore();
    (h.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Target", target);
    const near = h.sim.world.handles.alloc();
    const t = new SoAStore(["x", "z", "y", "rotY"]);
    t.set(idx(near), { x: 1, z: 0, y: 0, rotY: 0 });
    (h.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Transform", t);
    const enemy = new SoAStore(["faction"]);
    enemy.set(idx(near), { faction: 0 });
    (h.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Enemy", enemy);
    return { h, target };
  }

  /** Queue one targeting request for the live enemy, and run the real registry row. */
  function resolveOneRequest(h: SimHarness): void {
    h.sim.targetRequests.push({
      requesterIndex: 0,
      origin: { x: 0, y: 0, z: 0 },
      rangeM: 100,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    });
    REGISTRY.run(h.sim, h.sim.world.input, "RUN_ACTIVE");
  }

  // ---------------------------------------------------------------------------
  // COSTUME 3 — a read that allocates (`writeTarget`'s read half).
  // ---------------------------------------------------------------------------

  it("costume 3: the production call site allocates nothing — control PLANTS an allocation in the SAME run", () => {
    const { h, target } = armedSim();
    // The instrument is on the WRAPPER — the object `writeTarget` resolves out of
    // `byName` and calls. See `spyOnProductionSurface` for why the inner `SoAStore`
    // is the wrong attachment point.
    const spy = spyOnProductionSurface(target);

    // FIRST the write, so the row EXISTS and the production read half is genuinely
    // reachable. On an unoccupied slot `writeTarget` short-circuits
    // (`occupied ? read : undefined`), so a "read-half revert" measured against an
    // empty slot never executes its allocation at all. This ordering is the round-7
    // F2 correction and it stays.
    resolveOneRequest(h);
    resolveOneRequest(h);

    // THE ZERO, measured on the production call surface with rows present.
    //
    // **The metric is `get` — the allocating whole-row read — not a call count.**
    // An earlier revision of this test asserted a *delta in `field` calls* across
    // two resolves and read `{afterFirst: 2, delta: 5}`. That was measuring request
    // volume, not allocation: `REGISTRY.run` drains the queued request *plus* the
    // requests other systems enqueue, so the count grows 2 → 7 → 12 across
    // successive runs and a "delta" of 5 says nothing about allocation. The
    // costume is about a read that ALLOCATES, so the counted event must be the
    // allocating read.
    expect(spy.calls().get).toBe(0);

    // THE CONTROL — it PLANTS, it does not merely observe. This is costume 4's
    // model applied here: a known allocating call driven through the SAME wrapper
    // the production path reaches, in the SAME run, after the zero was captured,
    // and asserted to move the counter. Without planting, the assertion above is
    // falsifiable only by its own subject and the control is decorative.
    target.get(0); // the allocating whole-row read `writeTarget` must never call
    expect(spy.calls().get).toBe(1);

    // ...and the resolve was REAL, not a no-op that trivially allocates nothing.
    expect(target.field(0, "targetHandle")).toBeGreaterThan(0);
    expect(spy.calls().setTarget).toBeGreaterThan(0); // the write half reached it
  });

  // ---------------------------------------------------------------------------
  // COSTUME 2 — a write that cannot create its row (the N1 blocker).
  // ---------------------------------------------------------------------------

  it("costume 2: a write CREATES its row on an unoccupied slot (not update-only)", () => {
    // The N1 mechanism: `forEachRow` visits occupied slots only, so a `set` trapped
    // inside its callback can never create the row it is writing. The store stayed
    // permanently empty and every resolved target was discarded.
    const target = new TargetStore();
    expect(target.has(9)).toBe(false);
    expect(target.get(9)).toBeUndefined();

    // Through the production write path, on a slot with no row.
    target.setTarget(9, 7, 1);

    // The row must now EXIST — the assertion that fails if the write is routed
    // back through an occupied-slot-only sweep.
    expect(target.has(9)).toBe(true);
    expect(target.get(9)).toEqual({ targetHandle: 7, lockedAt: 1 });
  });

  // **STATED COUPLING — costume 2's revert also reddens costume 3.** Reverting
  // `TargetStore.setTarget` to update-only means no row is ever CREATED, so
  // costume 3's two resolves run against a store with no row: its `occupied` is
  // `false`, its read half short-circuits, and the field counter stays zero for a
  // reason that has nothing to do with the read half. The failure is therefore not
  // independent evidence about costume 3. It is recorded here rather than left for
  // a reader to discover from a two-test failure, because this file's own standard
  // is that silence must not be ambiguous (`AGENTS.md` §6).

  // ---------------------------------------------------------------------------
  // COSTUME 4 — a read that allocates inside a WRITE method.
  // ---------------------------------------------------------------------------

  it("costume 4: moveTo/setFacing allocate nothing, proven on the inner primitive", () => {
    const t = new TransformStore();
    const inner = (t as unknown as { store: SoAStore<string> }).store;
    const counters = instrumentInner(inner);

    // Rows exist, so the previous-row carry these methods used to do is REACHABLE.
    // Measuring against an empty store would repeat round 7's error: the allocating
    // revert short-circuits on `has(index) === false` and never runs.
    for (let i = 0; i < 10; i += 1) {
      t.set(i, {
        x: 0,
        y: 0,
        z: 0,
        rotY: 0,
        facingX: 1,
        facingZ: 0,
        prevX: 0,
        prevZ: 0,
        prevRotY: 0,
      } as never);
    }

    for (let i = 0; i < 10; i += 1) {
      t.moveTo(i, i, i);
      t.setFacing(i, 1, 0);
    }

    // THE ZERO, measured on the production methods with rows present. Captured
    // BEFORE the control so the two cannot cancel each other out — an earlier
    // version of this test interleaved them and the arithmetic silently absorbed
    // the very allocation it was meant to catch. That was this file's own costume
    // of the defect it protects: an assertion that passes on the buggy tree.
    const productionGets = counters.getCalls();
    expect(productionGets).toBe(0);

    // THE CONTROL, same run, same instrument, in the same `it()`: the allocating
    // form of exactly what these two methods do — read the previous row, carry it
    // forward, write it back. It must move the counter, or the zero above proves
    // nothing about the production path.
    const beforeControl = counters.getCalls();
    for (let i = 0; i < 10; i += 1) {
      const prev = inner.get(i);
      inner.set(i, prev as never);
    }
    expect(counters.getCalls() - beforeControl).toBe(10);

    // ...and the writes really landed, so the zero is not the zero of a no-op.
    expect(t.get(3)!.x).toBe(3);
    expect(t.get(3)!.facingX).toBe(1);
  });

  // ---------------------------------------------------------------------------
  // COSTUME 5 — a declared-but-absent store.
  // ---------------------------------------------------------------------------

  it("costume 5: every store STORE_STORAGE_SIDE declares is either built or declared owed", () => {
    // The mechanism, which is why this costume is invisible: `stateHash` skips a
    // missing store. It surfaces only when something tries to WRITE it. So the
    // check is over the declaration itself — every name in the storage-side table
    // must correspond to a built store, or its absence must be a *declared* gap.
    const built = createM2ComponentStores();
    const names = Object.keys(STORE_STORAGE_SIDE) as StoreName[];

    // The measured fact, stated so it cannot rot silently.
    expect(names.length).toBe(21);

    const absent: StoreName[] = names.filter((n) => !built.has(n));
    const builtNames = [...built.keys()].sort();

    // **THE IDENTITY PIN COMES FIRST, and that ordering is the fix.** An earlier
    // version asserted the sizes (9 built / 12 absent) before this list, so a
    // dropped store failed on the size check and **this pin never executed** — the
    // assertion that names *which* store went missing was dead code in exactly the
    // scenario it existed for. The list is the load-bearing assertion; the sizes
    // below are derived from it as a cross-check.
    expect(builtNames).toEqual([
      "Boss",
      "Enemy",
      "Health",
      "Player",
      "Projectile",
      "StatusEffects",
      "Summon",
      "Target",
      "Transform",
    ]);

    // Derived cross-check, not the primary assertion. Every number is read off
    // `createM2ComponentStores()` and `STORE_STORAGE_SIDE` at runtime, so it is a
    // check rather than a restatement of a table.
    expect(built.size).toBe(builtNames.length);
    expect(built.size).toBe(9);
    expect(absent.length).toBe(12);

    // Five of the class's six named instances are now BUILT — `Boss`, `Enemy`,
    // `Player`, `Transform`, `Target`. Naming them individually is the point: a
    // refactor that dropped one from `createM2ComponentStores` would keep the sizes
    // above correct only if it added another, and this pins the identity too.
    for (const name of ["Boss", "Enemy", "Player", "Transform", "Target"] as StoreName[]) {
      expect(built.has(name)).toBe(true);
    }

    // The sixth named instance, `Velocity`, is still ABSENT — and that is asserted
    // rather than left implied, so this test states the one live remainder of the
    // costume-5 shape instead of reading as a clean bill for all six.
    //
    // SCOPE: this asserts the *inventory* of the declaration, not the fold's
    // behaviour on a missing store. The loud-failure half (`stateHash` throws for a
    // `"built"` store that is missing, skips an `"owed"` one deliberately) lives in
    // `tests/determinism/store-construction.test.ts`, which is NOT this file and is
    // not run here.
  });

  // ---------------------------------------------------------------------------
  // COSTUME 6 — a silent failure indistinguishable from a legal state.
  // ---------------------------------------------------------------------------

  it("costume 6: a mistyped field THROWS on both accessors, on occupied AND empty slots", () => {
    // The mechanism: a typo'd `"targetHandle"` reads as "no target", and "no target"
    // is a legal state, so nothing downstream can tell the mistake from the truth.
    // The only defence is that the mistake is loud on every slot occupancy.
    const store = new SoAStore(["a"] as const);
    const read = store as unknown as { getField(i: number, f: string): number | undefined };
    const write = store as unknown as { setField(i: number, f: string, v: number): void };

    // Empty slot — the cell where the ordering bug hid. BOTH must throw.
    expect(() => read.getField(0, "nope")).toThrow(/not a declared field/);
    expect(() => write.setField(0, "nope", 1)).toThrow(/not a declared field/);

    // Occupied slot — both must still throw.
    write.setField(0, "a", 1);
    expect(() => read.getField(0, "nope")).toThrow(/not a declared field/);
    expect(() => write.setField(0, "nope", 2)).toThrow(/not a declared field/);

    // THE OTHER DIRECTION (`AGENTS.md` §6: a one-directional test cannot find a
    // rule that rejects LEGAL input). A DECLARED field stays honest.
    expect(read.getField(0, "a")).toBe(1);
    expect(read.getField(1, "a")).toBeUndefined();
  });

  // ---------------------------------------------------------------------------
  // COSTUME 1 — a write that silently lands nowhere.
  // ---------------------------------------------------------------------------

  it("costume 1: get() returns a COPY, so mutating it cannot persist — the class's root shape", () => {
    // The frozen-enemy defect (`5fc6147`). `SoAStore.get` builds a fresh object, so
    // `row["x"] = …` on its result writes into a throwaway and the write lands
    // nowhere while every downstream read still looks correct.
    const store = new SoAStore(["x"] as const);
    store.set(0, { x: 1 });

    const row = store.get(0)!;
    row.x = 99;

    // The mutation is discarded — this is the MECHANISM, asserted rather than
    // documented, because the whole class depends on it being true.
    expect(store.get(0)!.x).toBe(1);

    // ...and the sanctioned non-allocating write DOES persist, so a caller has a
    // correct alternative rather than a documented trap.
    store.setField(0, "x", 99);
    expect(store.get(0)!.x).toBe(99);
  });
});
