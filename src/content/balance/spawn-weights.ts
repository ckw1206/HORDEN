/**
 * `content/balance/spawn-weights` — the **single declaration site** for
 * `R-11.16`'s archetype spawn-weight table (L1).
 *
 * **Why this file exists, and why it is here rather than in `sim/`.** `10` §8's
 * R12 registry row names this path as the **owner** of the R-11.16 weight data
 * and `sim/spawn/archetype-table.ts` as its **consumer**; `10:395` and `10:1277`
 * agree, and `10` §3.2's L1 table lists `content/balance` as the module that owns
 * *"XP curve table, spawn weight tables, difficulty constants"*. A weight is
 * balance data, so it belongs to `content`; `sim` reads it downward. An earlier
 * draft of this work carried the table inside `sim/spawn/` and was **wrong even
 * though every value in it was correct** — the `AGENTS.md` §3 layer rule, not
 * arithmetic, is what that draft violated.
 *
 * **One owner, one consumer.** The numbers below are the only copy of R-11.16's
 * table in `src/`. The five archetype records deliberately omit
 * `EnemySpawnData.spawnWeight` (see `content/enemies/types.ts`'s note on that
 * field) so that this file is the sole authority, and the director reads columns
 * from here for every archetype regardless of what a record carries.
 *
 * **Fetch policy.** A column is a keyed `Map` get, never an iteration-order
 * scan. Selection order is the consumer's concern and is fixed by `R-16.4`
 * (ascending archetype id) in `sim/spawn/archetype-table.ts` — this module holds
 * values and their addresses, not the draw.
 */

import type { EnemyDefId } from "@/core/ids";
import type { RegionWeightKey } from "@/content/keys";

/**
 * One `R-11.16` row: the weights for the five MVP archetypes in a single column.
 *
 * The five fields are the rulebook's own table columns (`basic`, `fast`, `tank`,
 * `ranged`, `explosive`), named for the archetype each addresses. The table's
 * rows are region columns, so a row here is exactly the set of weights the
 * director draws from while the run is in that column.
 */
export interface SpawnWeightRow {
  /** `R-11.16` column `basic` → `basic_crawler`. */
  readonly basic: number;
  /** `R-11.16` column `fast` → `fast_skitter`. */
  readonly fast: number;
  /** `R-11.16` column `tank` → `tank_bulwark`. */
  readonly tank: number;
  /** `R-11.16` column `ranged` → `ranged_spitter`. */
  readonly ranged: number;
  /** `R-11.16` column `explosive` → `explosive_bloom`. */
  readonly explosive: number;
}

/**
 * `R-11.16`'s four rows, keyed by the column address `content/keys` owns.
 *
 * The M4 roster is exactly five archetypes (`R-11.1`): the elites are **not**
 * rows here, because `06` §6.1 marks `elite_alpha` `promotionOnly` and the elite
 * wave's guaranteed spawn is a separate path (`R-1.7`, `R-11.18`) — an elite is
 * never drawn from this table.
 */
export const SPAWN_WEIGHTS: ReadonlyMap<RegionWeightKey, SpawnWeightRow> = new Map<
  RegionWeightKey,
  SpawnWeightRow
>([
  // `R-11.16` row `regionIndex 1`.
  ["region1", { basic: 40, fast: 25, tank: 15, ranged: 15, explosive: 5 }],
  // `R-11.16` row `regionIndex 2`.
  ["region2", { basic: 30, fast: 25, tank: 20, ranged: 15, explosive: 10 }],
  // `R-11.16` row `regionIndex 3 (final)`.
  ["region3", { basic: 25, fast: 25, tank: 25, ranged: 15, explosive: 10 }],
  // `R-11.16` row `Survival`.
  ["survival", { basic: 35, fast: 25, tank: 15, ranged: 15, explosive: 10 }],
]);

/**
 * The archetype ids the weight table addresses, in **ascending id order**
 * (`R-16.4`).
 *
 * This is the walk order the director's weighted draw must use. It is declared
 * as an explicit, hand-ordered array rather than derived by iterating
 * `SPAWN_WEIGHTS` or a record: `R-16.4` requires the walk to be in ascending id
 * order, and neither `Map` insertion order nor plain-object key order may be
 * relied on for a gameplay-affecting result (`AGENTS.md` §4). The order is
 * asserted by test, so a careless edit to this array fails a test rather than a
 * review.
 *
 * Only the five basic archetypes appear: these are the only ids with a column in
 * `R-11.16`'s table.
 */
export const SPAWN_WEIGHT_ARCHETYPE_IDS: readonly EnemyDefId[] = [
  "basic_crawler" as EnemyDefId,
  "explosive_bloom" as EnemyDefId,
  "fast_skitter" as EnemyDefId,
  "ranged_spitter" as EnemyDefId,
  "tank_bulwark" as EnemyDefId,
];

/**
 * Reads one archetype's weight in one column.
 *
 * Returns `0` for an archetype the table does not address — an id absent from
 * `R-11.16`'s table has no weight, and a weight of zero means "never drawn",
 * which is the correct reading for an elite or a boss reaching this table. This
 * is a pure total function, so the director's hot path needs no null check.
 *
 * @param column the region column (`R-11.16` row), from `SpawnDirectorState`.
 * @param archetypeId the archetype to weigh; read in ascending id order by the
 *   consumer, per `R-16.4`.
 */
export function spawnWeightFor(column: RegionWeightKey, archetypeId: EnemyDefId): number {
  const row = SPAWN_WEIGHTS.get(column);
  if (row === undefined) return 0;
  switch (archetypeId) {
    case "basic_crawler":
      return row.basic;
    case "fast_skitter":
      return row.fast;
    case "tank_bulwark":
      return row.tank;
    case "ranged_spitter":
      return row.ranged;
    case "explosive_bloom":
      return row.explosive;
    default:
      return 0;
  }
}

/**
 * The sum of a column's weights, over the ids `R-11.16` addresses.
 *
 * The director needs this total to scale its uniform draw into the table. It is
 * computed by walking {@link SPAWN_WEIGHT_ARCHETYPE_IDS} — ascending id, per
 * `R-16.4` — and never by iterating the `Map`, so the result is independent of
 * insertion order.
 */
export function spawnWeightTotal(column: RegionWeightKey): number {
  const row = SPAWN_WEIGHTS.get(column);
  if (row === undefined) return 0;
  return row.basic + row.fast + row.tank + row.ranged + row.explosive;
}
