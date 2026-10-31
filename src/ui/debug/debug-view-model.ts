/**
 * `ui/debug/debug-view-model` — the plain-data view-model the dev overlay reads
 * (`15-roadmap.md` §3.2, §5 M1 T9). L5.
 *
 * **Why this is a view-model and not a sim read.** `15` §3.2's hard constraint:
 * the overlay "must **not** be a back door into `sim`". It reads the same
 * *kind* of surface every other UI surface reads — a plain data shape published
 * to the UI — never a live sim object (`AGENTS.md` §3). This module therefore
 * declares the shape and the pure helpers over it; it imports **no** `sim`
 * module (`IR-5`), so the architecture tests stay green by construction.
 *
 * **Who produces it.** `src/app/dev/**` (L6) owns the producer: it holds the
 * `Sim`, drives `stepSimulation`, and packs the fields below. L6 may import
 * every layer, so the producer can read what the overlay may not.
 *
 * **What it must not become.** `15` Deferred item 9 is an open decision about
 * what the overlay may show of enemy/spawn internals; M1 must not pre-empt it
 * by publishing a wide debug channel. Every field below is an M1 deliverable
 * (`15` §3.2's list) obtainable from what M1 already produces — nothing more.
 */

/** One named RNG stream and its current 64-bit state, as a hex string (`01` R-16.1). */
export interface DebugStreamState {
  /** The stream name (`STREAM_SIM`, …), the `core/rng` declaration site's value. */
  readonly name: string;
  /** The stream's 64-bit state, rendered as an unsigned hex string (no draw performed). */
  readonly state: string;
}

/** One system's measured cost against its `13` budget row. */
export interface DebugSystemTiming {
  /** The system's stable id (`SystemDef.id`). */
  readonly name: string;
  /** Measured cost of the system's last tick, in milliseconds. */
  readonly ms: number;
  /** The budget the cost is compared against, in milliseconds (`13` §2.1/§3). */
  readonly budgetMs: number;
}

/** An entity count against its cap (`13` §3). A cap of `0` means "no cap declared". */
export interface DebugEntityCount {
  /** The entity kind (`enemies`, `projectiles`, …). */
  readonly kind: string;
  /** Live count at the current tick. */
  readonly count: number;
  /** The declared cap from `13` §3, or `0` when no cap applies. */
  readonly cap: number;
}

/** A pool's utilisation (`13` §5.1: `liveCount / capacity`). */
export interface DebugPoolCount {
  /** The pool kind (`enemy`, `projectile`, …). */
  readonly kind: string;
  /** Live objects in the pool. */
  readonly live: number;
  /** The pool's fixed capacity (`13` §5.5). */
  readonly capacity: number;
}

/**
 * One entry of the `R-16.5` hash domain, in the exact order `stateHash` folds it
 * (`sim/hash/state-hash`). The hash itself is opaque; this trace is what makes a
 * divergence *nameable*, which is what `15` §3.2's hash-diff view needs.
 *
 * `path` is a stable, dotted address (`tick`, `store.Transform[3].pos`,
 * `rng.STREAM_COMBAT`, …). `system` names the system the path is attributed to
 * (`15` §3.2: "the right field **and system**"); it is `"—"` for a path with no
 * owning system (the tick counter, the content seed).
 */
export interface DebugHashedField {
  /** Dotted path within the hash domain, e.g. `store.Transform[3].pos`. */
  readonly path: string;
  /** The path's value, rendered as a string (hex for a bigint, decimal otherwise). */
  readonly value: string;
  /** The system the path is attributed to, or `"—"` when none owns it. */
  readonly system: string;
}

/** The first field that differs between two traces (`15` §3.2's hash-diff view). */
export interface DebugHashDiff {
  /** The dotted path of the first divergence. */
  readonly path: string;
  /** The system attributed to that path. */
  readonly system: string;
  /** The field's value in the first (baseline) trace. */
  readonly a: string;
  /** The field's value in the second (corrupted) trace. */
  readonly b: string;
}

/**
 * The dev overlay's published view-model. Every field is an M1 deliverable
 * (`15` §3.2); the overlay renders and the producer fills them.
 */
export interface DebugViewModel {
  /** Monotonic tick counter (`R-1.1`). */
  readonly tick: number;
  /** The `R-16.5` state hash at the current tick, as a hex string. */
  readonly stateHash: string;
  /** The five named stream states (`01` R-16.1), in index order. */
  readonly streamStates: readonly DebugStreamState[];
  /** Per-system timing against `13` §3. */
  readonly systems: readonly DebugSystemTiming[];
  /** Entity counts against caps (`13` §3). */
  readonly entities: readonly DebugEntityCount[];
  /** Pool utilisation (`13` §5.1/§5.5). */
  readonly pools: readonly DebugPoolCount[];
  /** The `R-16.5` hash domain as an ordered trace, for the diff view. */
  readonly hashedFields: readonly DebugHashedField[];
  /** The first divergence against a baseline trace, or `null` when none is shown. */
  readonly diff: DebugHashDiff | null;
}

/**
 * The overlay's controls (`15` §5 M1: step / pause / advance-tick, fixture load
 * by name). The overlay **observes and drives**; it never mutates sim state.
 * `stepSimulation` is the only way the tick advances (`15` §3.2: debug stepping
 * "is a *driver* of `stepSimulation`, … not a mutation of sim state").
 */
export interface DebugHost {
  /** Advance the sim by `n` whole ticks; returns the refreshed view-model. */
  step(n: number): DebugViewModel;
  /** Stop the automatic stepping loop; returns the current view-model. */
  pause(): DebugViewModel;
  /** Resume the automatic stepping loop; returns the current view-model. */
  resume(): DebugViewModel;
  /** Load the named headless fixture and return its initial view-model. */
  loadFixture(name: string): DebugViewModel;
  /** The view-model at the current tick, without advancing. */
  current(): DebugViewModel;
}

/**
 * Find the first field that differs between two ordered `R-16.5` traces. Pure.
 *
 * The comparison walks the **baseline** order and, for each path, compares the
 * value at the same index in `b`. A trace that diverges by length (one trace
 * has more entries) reports the first path `b` is missing. A pair of identical
 * traces returns `null` — and the caller must treat `null` as "no divergence",
 * never as an error, so a diff that always returned `null` is caught by the
 * test that corrupts a field (`15` §5 M1: the diff must not be a constant).
 */
export function firstDivergence(
  a: readonly DebugHashedField[],
  b: readonly DebugHashedField[],
): DebugHashDiff | null {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const fa = a[i]!;
    const fb = b[i]!;
    // Compare by path as well as value: a reordered trace is itself a divergence
    // and must name the path that moved, not silently pair two different fields.
    if (fa.path !== fb.path || fa.value !== fb.value) {
      return { path: fa.path, system: fa.system, a: fa.value, b: fb.value };
    }
  }
  if (a.length !== b.length) {
    const longer = a.length > b.length ? a : b;
    const extra = longer[len]!;
    return {
      path: extra.path,
      system: extra.system,
      a: a.length > b.length ? extra.value : "—",
      b: b.length > a.length ? extra.value : "—",
    };
  }
  return null;
}

/** Render a 64-bit unsigned state as an unsigned hex string (`node:bigint` basis). */
export function hex64(state: bigint): string {
  return `0x${(state & 0xffffffffffffffffn).toString(16).padStart(16, "0")}`;
}
