/**
 * `core/perf/perf-counters` — the write-only `PerfCounters` struct and the sink
 * that sim code writes through (`13-performance.md` §11.1, §11.4; `02` §2.2's
 * profiler seam).
 *
 * **Ownership.** `13` §11.4 fixes the owner: sim systems increment plain counters
 * in a `PerfCounters` struct *"owned by `L0 core`, readable by the overlay"*. It
 * is declared here, at L0, because two layers meet on it — `sim` (L2) writes it
 * and the overlay (L5/L4) reads it — and `AGENTS.md` §3 puts a type shared across
 * a layer boundary at or below the lowest layer that produces it.
 *
 * **The direction is one-way and binding (`13` §11.4), enforced by the type AND
 * at runtime.** Sim systems increment; nothing in `sim` may read a counter,
 * branch on frame time, or let measured cost change behaviour (`R-16.3`). A text
 * scan kept losing that argument — destructuring, a computed key, a spread,
 * passing the whole object, an alias and a helper read all evaded it (T34 Fix 3)
 * — and so did a nominal type, because a cast is erased at runtime. A helper in
 * `src/core/**` that took a `PerfCounterSink` and cast it to the counters could
 * read a live value (T37, measured). So the read is closed at **runtime**: the
 * value `Sim.perf` names is a bare {@link PerfCounterSink} facade — four
 * `void` setters and **no counter field, no `snapshot`, no store reference** —
 * built by {@link createPerfCounterChannel}. Casting it to `PerfCounters`,
 * `PerfCountersStore` or `any` yields `undefined` for a counter, `undefined` for
 * `snapshot`, and the setter functions for `Object.values`; a cast cannot
 * conjure data that is not on the object. The counters live in the channel's
 * {@link PerfCountersStore} — a `#`-private field the sink does not reference —
 * which only the read side (the overlay) holds. The residual text-scan in
 * `tests/architecture/perf-write-only` remains as a backstop for later
 * regressions, not as the guarantee.
 *
 * **No gate.** `13` §11.1's table reports counters that `13` §12 explicitly says
 * are **diagnostics, not gates**; this struct carries only the fields M2 measures
 * and none of them is turned into a threshold here (`AGENTS.md` §5: a gate that
 * cannot fail is a defect). A gate over any of them belongs to the milestone that
 * owns the budget they live inside.
 *
 * **M7.5 Job 3 removed `hotPathAllocs` (`AGENTS.md` §5).** It was declared here,
 * initialised to `0`, carried a `setHotPathAllocs` setter — and **no code in the
 * tree ever called that setter**, so the field was structurally always zero. A
 * number that is always `0` because nothing writes it is worse than no number:
 * it reads as evidence that the hot path was measured and found clean, when in
 * fact nothing measured it. `13` §6.3's real gate
 * (`tests/perf/allocation-guard.test.ts`, named by `14` §680) was never built.
 * Every hot-path allocation actually found in this project — `writeTarget` F1,
 * `TransformStore.moveTo`, `stage-system.ts`'s `playerPositionFor` — was found
 * and closed **at the primitive**, by a real instrument
 * (`target-store-no-alloc.test.ts`, `hot-path-allocation.test.ts`), never
 * through this counter. Those instruments remain; the counter is gone.
 *
 * **Determinism (`AGENTS.md` §4).** The fields are plain integers on a fixed-key
 * object built by a literal — no `Map`, no key-order dependence, no wall clock.
 * A count is derived from sim state (live records, drop counters), so two runs of
 * the same seed produce identical counters.
 */

/**
 * The counters M2's systems increment, named from `13` §11.1's table. Every field
 * is a non-negative integer. The set is deliberately the subset `13` §11.1 names
 * that M2 can actually produce — *"Active entities"*, *"Active projectiles"* and
 * the *"Overflow counters"* (`13` §3, §5.3). Frame-time and draw-call metrics are
 * `M6`'s render-side metrics and are **not** declared here, because a sim struct
 * that carried a metric the sim cannot write would be a field with nothing behind
 * it (`AGENTS.md` §5). `sim.hotPathAllocs` was removed by M7.5 Job 3 for exactly
 * that reason — see the file header.
 *
 * This is the **data** shape. `sim` never names it; it writes through
 * {@link PerfCounterSink} and the overlay reads a frozen copy.
 */
export interface PerfCounters {
  /** Live entity records this tick (`13` §11.1 "Active entities"). */
  activeEntities: number;
  /** Live projectiles this tick (`13` §11.1 "Active projectiles"). */
  activeProjectiles: number;
  /** `R-11.14`/`R-18.4`: projectile spawns dropped at the cap (`13` §3). */
  projectileDroppedSpawns: number;
  /** `13` §5.3: pool growth events — must be `0` (gate A10). */
  poolGrowthEvents: number;
}

/**
 * The **write-only** surface `Sim` exposes to sim code (`13` §11.4, `R-16.3`).
 * Every method returns `void`, so no expression over a sink yields a counter
 * value — a read cannot be written, let alone branched on. There is deliberately
 * no field, no getter and no `snapshot` here.
 */
export interface PerfCounterSink {
  /** `13` §11.1: set the live-entity count for this published frame. */
  setActiveEntities(value: number): void;
  /** `13` §11.1: set the live-projectile count. */
  setActiveProjectiles(value: number): void;
  /** `R-11.14`/`R-18.4`: set the count of spawns dropped at the cap. */
  setProjectileDroppedSpawns(value: number): void;
  /** `13` §5.3: set the pool-growth-event count (gate A10). */
  setPoolGrowthEvents(value: number): void;
}

/** The counter field names, in declaration order, for a reader that iterates them. */
export const PERF_COUNTER_KEYS = [
  "activeEntities",
  "activeProjectiles",
  "projectileDroppedSpawns",
  "poolGrowthEvents",
] as const satisfies readonly (keyof PerfCounters)[];

/**
 * The **read-capable** counter store: it owns the raw {@link PerfCounters} in a
 * `#`-private field and exposes {@link snapshot} as its one read. It is *not*
 * the value `Sim.perf` names — sim holds the bare sink facade from
 * {@link createPerfCounterChannel} instead — so a sim module never holds a
 * `snapshot`. `13` §11.4: the read side copies rather than retaining the live
 * object.
 */
export class PerfCountersStore implements PerfCounterSink {
  /**
   * The raw counters. A **true `#`-private field** (not a TypeScript `private`,
   * which is erased): at runtime it is not an own property of the store, so even
   * a cast — `(store as any).counters` — yields `undefined`. A `private` field
   * would be a normal property named `counters` at runtime and would hand a
   * caster the live object (measured 2026-10-31).
   */
  #counters: PerfCounters = {
    activeEntities: 0,
    activeProjectiles: 0,
    projectileDroppedSpawns: 0,
    poolGrowthEvents: 0,
  };

  setActiveEntities(value: number): void {
    this.#counters.activeEntities = value;
  }
  setActiveProjectiles(value: number): void {
    this.#counters.activeProjectiles = value;
  }
  setProjectileDroppedSpawns(value: number): void {
    this.#counters.projectileDroppedSpawns = value;
  }
  setPoolGrowthEvents(value: number): void {
    this.#counters.poolGrowthEvents = value;
  }

  /**
   * The read side: a frozen copy for the overlay or a test (`13` §11.4). Copying
   * is what keeps a reader from retaining the live sim object and from observing
   * a later mutation. Off the sink surface on purpose — and this store is **not**
   * the value `Sim.perf` names (see {@link createPerfCounterChannel}).
   */
  snapshot(): Readonly<PerfCounters> {
    return Object.freeze({
      activeEntities: this.#counters.activeEntities,
      activeProjectiles: this.#counters.activeProjectiles,
      projectileDroppedSpawns: this.#counters.projectileDroppedSpawns,
      poolGrowthEvents: this.#counters.poolGrowthEvents,
    });
  }
}

/**
 * The two ends of the profiler channel: the **write-only sink** handed to sim,
 * and the **read-capable store** held by the read side (the overlay or a test).
 *
 * This split is what closes the cast class at runtime. `Sim.perf` is
 * {@link sink} — a plain object carrying exactly the four `void` setters and
 * **no counter value and no read method**. A cast is erased at runtime, so
 * `(sim.perf as unknown as PerfCounters).activeEntities`,
 * `(sim.perf as any).counters`, `(sim.perf as any).snapshot` and
 * `Object.values(sim.perf)` all yield `undefined` or the setter functions — never
 * a counter. The counters live in {@link store}, which no sim-reachable value
 * references.
 */
export interface PerfCounterChannel {
  /** The write-only surface sim code holds (`R-16.3`): four `void` setters, no data. */
  readonly sink: PerfCounterSink;
  /** The read side. Must not be placed on `Sim` or any sim-reachable object. */
  readonly store: PerfCountersStore;
}

/**
 * Build an independent profiler channel (`13` §11.4). `sink.setX(v)` writes
 * through to `store`; `store.snapshot()` is the only read, and a sim module never
 * holds `store`. The sink is a plain object — **not** an instance of
 * {@link PerfCountersStore} — so casting the sink to the store type yields
 * `undefined` for `snapshot` too.
 */
export function createPerfCounterChannel(): PerfCounterChannel {
  const store = new PerfCountersStore();
  // A bare sink facade: only the four setters, each delegating to `store`. No
  // counter field, no `snapshot`, no reference to `store` as a property.
  const sink: PerfCounterSink = {
    setActiveEntities(value: number): void {
      store.setActiveEntities(value);
    },
    setActiveProjectiles(value: number): void {
      store.setActiveProjectiles(value);
    },
    setProjectileDroppedSpawns(value: number): void {
      store.setProjectileDroppedSpawns(value);
    },
    setPoolGrowthEvents(value: number): void {
      store.setPoolGrowthEvents(value);
    },
  };
  return { sink, store };
}

/** Build a write-only counter store with every counter at zero. */
export function createPerfCountersStore(): PerfCountersStore {
  return new PerfCountersStore();
}

/** Build a raw `PerfCounters` with every counter at zero (the data shape). */
export function createPerfCounters(): PerfCounters {
  return {
    activeEntities: 0,
    activeProjectiles: 0,
    projectileDroppedSpawns: 0,
    poolGrowthEvents: 0,
  };
}

/**
 * Take a frozen copy of the counters for a reader (a test or the overlay). The
 * copy is what keeps a read side from retaining a live sim object and from
 * observing a later mutation (`13` §11.4: the read side never holds the sim).
 */
export function snapshotPerfCounters(counters: Readonly<PerfCounters>): Readonly<PerfCounters> {
  return Object.freeze({
    activeEntities: counters.activeEntities,
    activeProjectiles: counters.activeProjectiles,
    projectileDroppedSpawns: counters.projectileDroppedSpawns,
    poolGrowthEvents: counters.poolGrowthEvents,
  });
}
