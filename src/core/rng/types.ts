/**
 * `core/rng/types` — the `Rng` contract M0 froze, a leaf module.
 *
 * The interface is declared here exactly once and re-exported by the barrel, so
 * both the barrel and the `./streams` implementation can import it without an
 * `index → streams → index` cycle (the architecture test's IR-8 is a cycle
 * check over all edges, including type-only ones). It is the same `Rng` M0
 * declared — not a second, divergent one (task brief requirement 6).
 */

/** One independent PRNG instance with its own state (R-16.1). */
export interface Rng {
  /** Draw the next unsigned 32-bit value. */
  nextU32(): number;
  /** Draw a float in `[0, 1)`. */
  nextFloat(): number;
}

/** Alias for a single named stream; `core/rng`'s "RngStream" export. */
export type RngStream = Rng;
