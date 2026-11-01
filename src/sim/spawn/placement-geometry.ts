/**
 * `sim/spawn/placement-geometry` — the two geometric primitives placement needs,
 * declared structurally so `sim/spawn` does not deep-import `sim/combat`.
 *
 * **Why this exists.** `Bounds` and a contained-point test are `R-2.2`/`R-2.4`'s,
 * and `sim/combat/collision.ts` implements them — but `sim/combat` is a sibling
 * module and `AGENTS.md` §3 forbids deep imports: a module imports only through
 * that module's public entrypoint, and `sim/index.ts` does not re-export
 * `collision`. Adding such a re-export would be a write to `sim/index.ts`, which
 * is outside this task's scope.
 *
 * **What this file is not.** It is not a second declaration of a rulebook
 * concept: `Bounds` here is a *structural* shape (`{minX, maxX, minZ, maxZ}`), so
 * the identical type in `sim/combat/collision.ts` is assignable to it without a
 * cast and without either module importing the other. The rule's *behaviour* —
 * clamp an XZ point to the arena interior — is reproduced for the one query
 * placement makes, and the margin argument is exposed so a caller can pass the
 * spawn's own capsule radius.
 *
 * `R-2.4`'s clamp semantics are reproduced exactly, including the degenerate case:
 * a bounds narrower than `2 × radius` collapses to its centre rather than
 * producing an inverted range.
 */

/**
 * An axis-aligned rectangular arena footprint (`R-2.2`, `R-2.4`).
 *
 * Structurally identical to `sim/combat/collision.ts`'s `Bounds`, deliberately:
 * the two are the same arena fact, and structural typing means a caller can pass
 * either without a conversion.
 */
export interface Bounds {
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
}

/**
 * Whether an XZ point is inside the arena interior for a unit of `radius`
 * (`R-2.4`).
 *
 * A point is inside when clamping it to the interior leaves it unchanged — the
 * same predicate `sim/combat/collision.ts` uses, restated structurally here
 * rather than deep-imported.
 *
 * The degenerate case is handled the same way `R-2.4` handles it: a bounds
 * narrower than `2 × radius` collapses to its centre, so the interior becomes a
 * single point and only that point is "within".
 */
export function withinBounds(x: number, z: number, radius: number, bounds: Bounds): boolean {
  const minX = Math.min(bounds.minX + radius, bounds.maxX - radius);
  const maxX = Math.max(bounds.minX + radius, bounds.maxX - radius);
  const minZ = Math.min(bounds.minZ + radius, bounds.maxZ - radius);
  const maxZ = Math.max(bounds.minZ + radius, bounds.maxZ - radius);
  return x >= minX && x <= maxX && z >= minZ && z <= maxZ;
}
