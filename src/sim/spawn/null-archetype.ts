/**
 * `sim/spawn/null-archetype` — the one declaration site for "no archetype
 * selected" in the spawn modules.
 *
 * The draw (`./archetype-table`) reports an empty result when nothing is
 * eligible, and the director branches on it. Spelling that sentinel as a literal
 * at both use sites would be two declaration sites for one concept, and — more
 * importantly — a `string` cast into `EnemyDefId` at each site is exactly how a
 * typo becomes a silently-different sentinel on one path. It is declared once,
 * here, and imported (`AGENTS.md` §1).
 *
 * The value is deliberately **not** a legal `R-11.1` archetype id: it can never
 * collide with a real record, so a bug that let a sentinel reach a spawn call
 * would fail to resolve an `EnemyDef` rather than spawn the wrong enemy.
 */

import type { EnemyDefId } from "@/core/ids";

/**
 * The sentinel `EnemyDefId` meaning "the draw selected nothing".
 *
 * Compare with `===` against this value; never against a string literal.
 */
export const NULL_ARCHETYPE_ID = "" as EnemyDefId;

/**
 * Whether an archetype id is the {@link NULL_ARCHETYPE_ID} sentinel.
 *
 * A predicate rather than a bare comparison so the intent reads at the call site
 * and so the emptiness test has one home if the sentinel ever changes.
 */
export function isNullArchetype(id: EnemyDefId): boolean {
  return id === NULL_ARCHETYPE_ID;
}
