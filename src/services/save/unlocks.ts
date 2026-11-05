/**
 * `services/save/unlocks.ts` — the D3 unlock merge of `12-save.md` §2.3
 * (`12-save.md:91-97`) and `05-progression-meta.md` §10: the one pure function
 * the settle uses to fold `RunResult.unlocksEarned`
 * (`05-progression-meta.md:395`, `src/sim/progression/run-result.ts:284`) into
 * the durable set. The settle calls it at `05` §8.2 step 4
 * (`05-progression-meta.md:568`). Zero I/O, zero clock (R-16.3 spirit — the
 * module stamps nothing; `Date.now` appears nowhere).
 *
 * **The invariant is the doc's own** (§2.3, `12-save.md:95`): the stored array
 * is "`string[]` (sorted, unique)". This module keeps it canonical on every
 * merge, exactly as the §5.4 load repair does (validate.ts,
 * `12-save.md:551-552`: "sort + dedupe", "starter is never revocable"), and as
 * the migration step's unlock pass does (`migrations/step-1_0_to_1_1.ts`).
 * Sorting with the default `Array.prototype.sort` is the UTF-16 code-unit
 * order — locale- and insertion-order-independent, so the merge result is a
 * function of the input SET alone (the AGENTS §4 caution targets sim gameplay
 * results; this sort is the invariant `12-save.md:95` mandates). Dedupe after
 * sorting compares neighbours only — no `Set`/`Map` iteration order anywhere.
 *
 * **One-way, never revoked** (R-15.7, `01-core-rules.md:812-818`: "Unlocks are
 * one-way booleans, persisted, and never revocable"): the merge only ever ADDS.
 * An id present in `owned` is present in the output, unconditionally.
 *
 * **The starter invariant.** `emberling` is the starter grant — R-15.7's
 * requirement table (`01-core-rules.md:815`, "`emberling` | none (starter)"),
 * 05 §10.6 (`05-progression-meta.md:730`, "`emberling` | `starter` | profile
 * creation"), `12-save.md:95` (the default IS `["emberling"]`) — and the
 * §5.4 invariant adds it back when a stored doc lost it (`12-save.md:551`).
 * The merge therefore guarantees its presence the same way, so a merge can
 * never be the step that drops it. NOTE (single source since task-15): this
 * declaration is the ONLY code-level spelling of the id — `validate.ts:92`
 * imports it (that module's §5.4 repair pass consumes the binding) and
 * `defaults.ts` spells the starter array as `[STARTER_CREATURE_ID]`; the
 * unification landed in task-15, proved by a rename that reddened all suites.
 *
 * Idempotence is structural: the merge is `sort(dedupe(owned ∪ earned ∪
 * {starter}))`, so `merge(merge(o, e), e) = merge(o, e)` and
 * `merge(o, []) = canonical(o)` — both asserted in
 * `tests/save/meta/unlocks.test.ts`.
 */

/**
 * The starter creature of R-15.7 / 05 §10.6 — see the module header for the
 * three-line citation set; the single-source note lives there too.
 */
export const STARTER_CREATURE_ID = "emberling";

/**
 * Merge `earned` (this run's `RunResult.unlocksEarned`, applied at
 * `05` §8.2 step 4, `05-progression-meta.md:568`) into `owned` (the durable
 * `UnlocksDoc.ownedCreatureIds`, `12-save.md:95`), returning the canonical
 * stored spelling: sorted (UTF-16 code-unit order, `12-save.md:95`), unique
 * (§5.4 `:552`), starter present (§5.4 `:551`, R-15.7 `:815`).
 *
 * Pure and total: inputs are never mutated (a fresh array is built), the empty
 * case yields exactly `["emberling"]` (the starter guarantee), and re-merging
 * the output with the same `earned` is a no-op (idempotence).
 */
export function mergeUnlocks(owned: readonly string[], earned: readonly string[]): string[] {
  const pool: string[] = [];
  for (const id of owned) pool.push(id);
  for (const id of earned) pool.push(id);
  // §5.4 `:551` — "starter is never revocable | add it" (`12-save.md:551`):
  // the merge adds the starter when absent, mirroring the load repair, so no
  // merge result can ever lose it (R-15.7 one-way, `01-core-rules.md:818`).
  if (!pool.includes(STARTER_CREATURE_ID)) {
    pool.push(STARTER_CREATURE_ID);
  }
  // Default sort = UTF-16 code-unit order (deterministic; see module header).
  pool.sort();
  // Sorted input ⇒ dedupe by neighbour equality; no Set, no insertion order.
  const merged: string[] = [];
  for (const id of pool) {
    if (merged.length === 0 || merged[merged.length - 1] !== id) {
      merged.push(id);
    }
  }
  return merged;
}
