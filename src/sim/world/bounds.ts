/**
 * `sim/world/bounds` — the arena boundary clamp of `R-2.4` (10-modules.md §3.2's
 * `sim/world/bounds` row). Public export: `clampToBounds`.
 *
 * **The rule (`R-2.4`, quoted by ID).** The arena edge is a hard wall
 * `ARENA_WALL_HEIGHT_M` tall. No unit may leave `bounds`; positions are clamped to
 * `[minX+r, maxX-r] × [minZ+r, maxZ-r]` where `r` is the unit's collision radius.
 * `y` is untouched — the boundary is a vertical wall, not a ceiling.
 *
 * **Why this module exists when `sim/combat/collision.ts` already implements the
 * same clamp (read this before "de-duplicating" it).** `10-modules.md` §3.2 sites
 * the `clampToBounds` export at **`sim/world/bounds`** — that row is the
 * authoritative module/path/export table and this file is what conforms to it.
 * `sim/combat/collision.ts` (M2/T23) predates this table row and carries a
 * same-named function. The two are **behaviourally identical by construction**
 * (same margin formula, same degenerate collapse, same `y`-untouched contract) and
 * are kept so deliberately, for the reason `06`/`10` give for the `sim/spawn`
 * precedent already in this repo: `AGENTS.md` §3 forbids a module reaching a
 * sibling's leaf file, and `sim/world` must not import `sim/combat`'s internals.
 * Consolidating on one declaration is a change to `sim/combat/**` (a file outside
 * this task's write scope) plus a `sim/index.ts` re-export — both owned elsewhere.
 * **The duplication is therefore reported, not silently resolved:** see this
 * task's report to the coordinator, which raises it as an open seam for the
 * milestone owner rather than editing a sibling module's file.
 *
 * **Determinism (`AGENTS.md` §4).** Comparisons, `Math.min`/`Math.max` and
 * `clamp` only — no randomness, no wall-clock, no `Array.sort`, no transcendental.
 * Allocates nothing.
 */

import { clamp, type Vec3 } from "@/core/math";

/**
 * `R-2.4`'s wall height in metres — the boundary is a hard wall this tall.
 *
 * **Re-exported, not re-declared (`AGENTS.md` §1).** The declaration site is
 * `@/content/hazards`. This module previously declared its own copy with the
 * comment *"the rulebook owns the value; this is its declaration in this
 * module"* — but "the rulebook owns it" is what makes a **second** site wrong,
 * not what licenses one, and `sim` (L2) imports downward from `content` (L1) so
 * there was never a reason to copy. Re-exported so a consumer holding a region's
 * bounds also has the wall height it is bounded by.
 */
export { ARENA_WALL_HEIGHT_M } from "@/content/hazards";

/**
 * An axis-aligned rectangular arena footprint (`R-2.2`, `R-2.4`).
 *
 * Structurally identical to the same-named interfaces in `sim/combat/collision.ts`
 * and `sim/spawn/placement-geometry.ts`, deliberately: it is one arena fact, and
 * structural typing lets a caller pass any of the three without a conversion.
 */
export interface Bounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/** The clamped XZ position, plus the unchanged `y`. */
export interface ClampedPosition {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

/**
 * Clamp a position to the arena interior for a unit of `radius` (`R-2.4`).
 *
 * The interior is `[minX+r, maxX-r] × [minZ+r, maxZ-r]`. A bounds narrower than
 * `2 × radius` collapses to its centre, so a degenerate arena yields a single
 * point rather than an inverted range where `min > max`.
 *
 * `y` is returned unchanged: `R-2.4` bounds the XZ rectangle only, and the wall is
 * a vertical plane whose height is `ARENA_WALL_HEIGHT_M` — vertical motion is
 * gravity's and the ground query's business (`R-2.5`), not this clamp's.
 *
 * Allocates nothing: the returned record is the caller's, built from its inputs.
 */
export function clampToBounds(position: Vec3, radius: number, bounds: Bounds): ClampedPosition {
  const minX = Math.min(bounds.minX + radius, bounds.maxX - radius);
  const maxX = Math.max(bounds.minX + radius, bounds.maxX - radius);
  const minZ = Math.min(bounds.minZ + radius, bounds.maxZ - radius);
  const maxZ = Math.max(bounds.minZ + radius, bounds.maxZ - radius);
  return {
    x: clamp(position.x, minX, maxX),
    y: position.y,
    z: clamp(position.z, minZ, maxZ),
  };
}
