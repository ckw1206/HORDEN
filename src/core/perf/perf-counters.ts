/**
 * `core/perf/perf-counters` — the write-only `PerfCounters` struct
 * (`13-performance.md` §11.1, §11.4; `02` §2.2's profiler seam).
 *
 * **Ownership.** `13` §11.4 fixes the owner: sim systems increment plain counters
 * in a `PerfCounters` struct *"owned by `L0 core`, readable by the overlay"*. It
 * is declared here, at L0, because two layers meet on it — `sim` (L2) writes it
 * and the overlay (L5/L4) reads it — and `AGENTS.md` §3 puts a type shared across
 * a layer boundary at or below the lowest layer that produces it.
 *
 * **The direction is one-way and binding (`13` §11.4).** Sim systems increment;
 * nothing in `sim` may read a counter, branch on frame time, or let measured cost
 * change behaviour (`R-16.3`). This module therefore offers only a constructor
 * and a frozen copy — no observer, no callback, no getter that could tempt a sim
 * system to read `activeEntities` mid-tick. That mirrors `tests/harness`'s
 * `snapshotPerfCounters` read side, which the overlay uses.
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

/** The counter field names, in declaration order, for a reader that iterates them. */
export const PERF_COUNTER_KEYS = [
  "activeEntities",
  "activeProjectiles",
  "projectileDroppedSpawns",
  "poolGrowthEvents",
  "hotPathAllocs",
] as const satisfies readonly (keyof PerfCounters)[];

/**
 * Build a `PerfCounters` with every counter at zero. Literal-initialised so the
 * object has a fixed key set and no iteration-order hazard (`AGENTS.md` §4).
 */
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
