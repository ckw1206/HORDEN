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
 * **The direction is one-way and binding (`13` §11.4), enforced by the type.**
 * Sim systems increment; nothing in `sim` may read a counter, branch on frame
 * time, or let measured cost change behaviour (`R-16.3`). A text scan kept
 * losing that argument — destructuring, a computed key, a spread, passing the
 * whole object, an alias and a helper read all evaded it (T34 Fix 3). So the
 * read is made **impossible by construction**: the value `Sim` exposes is a
 * {@link PerfCounterSink} — a set of `void`-returning methods and **no readable
 * field and no getter**. `sim.perf.activeEntities` (or `["activeEntities"]`, or
 * a destructured/ aliased/spread copy) is a **compile error**, not a scan hit.
 * The raw {@link PerfCounters} is reachable only through
 * {@link PerfCountersStore.snapshot}, whose `PerfCountersStore` type is not the
 * one `Sim` names, so sim code cannot reach a counter value without an explicit
 * `as` cast — the one residual, closed by the backstop scan in
 * `tests/architecture/perf-write-only`.
 *
 * **No gate.** `13` §11.1's table reports counters that `13` §12 explicitly says
 * are **diagnostics, not gates**; this struct carries only the fields M2 measures
 * and none of them is turned into a threshold here (`AGENTS.md` §5: a gate that
 * cannot fail is a defect). A gate over any of them belongs to the milestone that
 * owns the budget they live inside.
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
 * the *"Overflow counters"* (`13` §3, §5.3, §6.3: drops per cap, `pool.grow`,
 * `sim.hotPathAllocs`). Frame-time and draw-call metrics are `M6`'s render-side
 * metrics and are **not** declared here, because a sim struct that carried a
 * metric the sim cannot write would be a field with nothing behind it
 * (`AGENTS.md` §5).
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
  /** `13` §6.3: hot-path allocations — must be `0` (gate A9). */
  hotPathAllocs: number;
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
  /** `13` §6.3: set the hot-path allocation count (gate A9). */
  setHotPathAllocs(value: number): void;
}

/** The counter field names, in declaration order, for a reader that iterates them. */
export const PERF_COUNTER_KEYS = [
  "activeEntities",
  "activeProjectiles",
  "projectileDroppedSpawns",
  "poolGrowthEvents",
  "hotPathAllocs",
] as const satisfies readonly (keyof PerfCounters)[];

/**
 * The write-only counter store. It owns the raw {@link PerfCounters} and IS the
 * {@link PerfCounterSink} sim code writes through; {@link snapshot} is the one
 * read, and its type is this class — not the sink — so sim code cannot reach it
 * through `sim.perf`. `13` §11.4: the read side copies rather than retaining the
 * live object.
 */
export class PerfCountersStore implements PerfCounterSink {
  /** The raw counters. Private: not reachable through the sink surface. */
  private readonly counters: PerfCounters = {
    activeEntities: 0,
    activeProjectiles: 0,
    projectileDroppedSpawns: 0,
    poolGrowthEvents: 0,
    hotPathAllocs: 0,
  };

  setActiveEntities(value: number): void {
    this.counters.activeEntities = value;
  }
  setActiveProjectiles(value: number): void {
    this.counters.activeProjectiles = value;
  }
  setProjectileDroppedSpawns(value: number): void {
    this.counters.projectileDroppedSpawns = value;
  }
  setPoolGrowthEvents(value: number): void {
    this.counters.poolGrowthEvents = value;
  }
  setHotPathAllocs(value: number): void {
    this.counters.hotPathAllocs = value;
  }

  /**
   * The read side: a frozen copy for the overlay or a test (`13` §11.4). Copying
   * is what keeps a reader from retaining the live sim object and from observing
   * a later mutation. Off the sink surface on purpose.
   */
  snapshot(): Readonly<PerfCounters> {
    return Object.freeze({
      activeEntities: this.counters.activeEntities,
      activeProjectiles: this.counters.activeProjectiles,
      projectileDroppedSpawns: this.counters.projectileDroppedSpawns,
      poolGrowthEvents: this.counters.poolGrowthEvents,
      hotPathAllocs: this.counters.hotPathAllocs,
    });
  }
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
    hotPathAllocs: 0,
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
    hotPathAllocs: counters.hotPathAllocs,
  });
}
