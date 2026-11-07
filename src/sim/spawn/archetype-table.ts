/**
 * `sim/spawn/archetype-table` — `R-11.16`'s weighted archetype draw.
 *
 * **This module is the CONSUMER of the weight data, not its owner.** The table
 * itself lives in `content/balance/spawn-weights.ts`, which `10` §8's R12
 * registry row names the owner (`10` §8), with this
 * module named as its consumer. Nothing here contains a weight *value*: the
 * numbers are read from their owner by {@link drawArchetype}. An earlier draft of
 * this work hard-coded the table in `sim/` and was wrong even though every value
 * in it was correct — that is the `AGENTS.md` §3 layer rule, and it is why this
 * module imports rather than declares.
 *
 * **The draw is deterministic and allocation-free.** One `Rng` draw scaled into
 * the column's total, then a walk over the archetypes in **ascending id order**
 * (`R-16.4`) — never over a `Map`, never over object-key order, and never with a
 * `sort`. The walk order comes from `SPAWN_WEIGHT_ARCHETYPE_IDS`, which is an
 * explicitly ordered array precisely so this is a data guarantee rather than a
 * hope (`AGENTS.md` §4).
 */

import type { EnemyDefId } from "@/core/ids";
import type { RegionWeightKey } from "@/content/keys";
import { SPAWN_WEIGHT_ARCHETYPE_IDS, spawnWeightFor, spawnWeightTotal } from "@/content/balance";
import type { Rng } from "@/core/rng";
import { NULL_ARCHETYPE_ID } from "./null-archetype";

/**
 * A caller-owned scratch record the draw writes its result into.
 *
 * Returned by mutation rather than as a fresh object because the draw runs on the
 * director's per-tick hot path, where no allocation is permitted (`AGENTS.md`
 * §4). The director allocates one of these when it builds its state and reuses it
 * for the life of the run.
 */
export interface ArchetypeDraw {
  /** The drawn archetype, or {@link NULL_ARCHETYPE_ID} when nothing was eligible. */
  archetypeId: EnemyDefId;
  /** The drawn archetype's `R-11.2` spawn cost, in budget points; `0` when none. */
  spawnCost: number;
  /** `true` when the draw found no eligible archetype. */
  empty: boolean;
}

/**
 * Eligibility for one archetype, per `06` §7.2 step 1.
 *
 * Both gates are `R-11.16`'s:
 * - **`unlockAtRunTimeS`** — the archetype is only spawnable once
 *   `runTimeS >= unlockAtRunTimeS` (all `0` in the MVP).
 * - **Affordability** — `spawnCost <= accumulator`, checked against the
 *   accumulator *after* this tick's accrual.
 *
 * A caller supplies `spawnCost` because cost comes from the record
 * (`EnemySpawnData.spawnCost`, itself `R-11.2`'s row) and this module does not
 * own the enemy catalogue. A negative or `NaN` cost is treated as unaffordable
 * rather than passed through: `R-11.16` gates on `spawnCost <= accumulator`, and
 * a malformed cost must not become a free spawn.
 */
export interface ArchetypeCandidate {
  /** The archetype's identity, read in ascending id order (`R-16.4`). */
  readonly id: EnemyDefId;
  /** The archetype's `R-11.2` budget cost. */
  readonly spawnCost: number;
  /** `R-11.16`'s run-time unlock gate in seconds; `0` in the MVP. */
  readonly unlockAtRunTimeS: number;
  /** `R-11.23`'s unlock round; omitted means `1`, spawnable from the first round. */
  readonly unlockRound?: number;
  /** `false` keeps the archetype out of the draw (`R-19.7`); omitted means `true`. */
  readonly directorEligible?: boolean;
}

/**
 * Draws one archetype from the region's weight column (`R-11.16`), honouring both
 * gates of `06` §7.2 step 1.
 *
 * The algorithm, which is `06` §7.2 step 1 verbatim:
 * 1. Sum the weights of the archetypes that pass **both** gates — unlocked by
 *    `runTimeS` and affordable by `accumulator`.
 * 2. If the eligible total is `0`, report `empty` and draw nothing. **No `Rng`
 *    draw is consumed in this case**, so a tick that cannot spawn does not
 *    advance the stream — which is what keeps a replay's stream position a
 *    function of the run and not of tick-by-tick affordability noise.
 * 3. Otherwise take one uniform draw and walk the ascending-id order
 *    accumulating weights until the running total exceeds the target,
 *    selecting that archetype.
 *
 * Writing into `out` rather than returning: no allocation on the hot path.
 *
 * @param out the caller-owned scratch record to fill.
 * @param candidates the catalogue in **ascending id order**; the caller owns the
 *   ordering guarantee, and a test asserts it.
 * @param column the region weight column (`R-11.16` row).
 * @param runTimeS elapsed run seconds, for the `unlockAtRunTimeS` gate.
 * @param accumulator the current budget, for the affordability gate.
 * @param rng the spawn stream (`STREAM_SIM`); the director's own consumer class.
 * @param roundIndex the current round (`R-19.1`) for `R-11.23`'s unlock gate;
 *   omitted means round 1.
 */
export function drawArchetype(
  out: ArchetypeDraw,
  candidates: readonly ArchetypeCandidate[],
  column: RegionWeightKey,
  runTimeS: number,
  accumulator: number,
  rng: Rng,
  roundIndex: number = 1,
): void {
  // Pass 1: total the eligible weights. `R-16.4` — this walk is over the
  // ascending-id candidate array the caller supplies, never over a Map.
  let total = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i] as ArchetypeCandidate;
    if (!isEligible(candidate, runTimeS, accumulator, roundIndex)) continue;
    total += spawnWeightFor(column, candidate.id);
  }

  if (total <= 0) {
    out.archetypeId = NULL_ARCHETYPE_ID;
    out.spawnCost = 0;
    out.empty = true;
    return;
  }

  // One draw, scaled into the eligible total. `nextFloat()` is `[0, 1)`.
  let target = rng.nextFloat() * total;

  // Pass 2: walk ascending id, subtracting weights until the target falls
  // inside one archetype's band. Integral weights mean the comparison decides
  // the pick, so no transcendental's low bits ever select an archetype
  // (`R-16.6`).
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i] as ArchetypeCandidate;
    if (!isEligible(candidate, runTimeS, accumulator, roundIndex)) continue;
    const weight = spawnWeightFor(column, candidate.id);
    if (weight <= 0) continue;
    target -= weight;
    if (target < 0) {
      out.archetypeId = candidate.id;
      out.spawnCost = candidate.spawnCost;
      out.empty = false;
      return;
    }
  }

  // Unreachable for a well-formed table: the weights summed to `total` above and
  // `target < total`, so some band must have absorbed it. Falling back to the
  // last eligible candidate keeps the function total and deterministic rather
  // than throwing on the tick path.
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const candidate = candidates[i] as ArchetypeCandidate;
    if (!isEligible(candidate, runTimeS, accumulator, roundIndex)) continue;
    if (spawnWeightFor(column, candidate.id) <= 0) continue;
    out.archetypeId = candidate.id;
    out.spawnCost = candidate.spawnCost;
    out.empty = false;
    return;
  }

  out.archetypeId = NULL_ARCHETYPE_ID;
  out.spawnCost = 0;
  out.empty = true;
}

/**
 * `06` §7.2 step 1's two gates, as one predicate.
 *
 * `spawnCost <= accumulator` is `R-11.16`'s affordability gate. A non-finite or
 * negative cost fails it, so a malformed record cannot spawn for free.
 */
export function isEligible(
  candidate: ArchetypeCandidate,
  runTimeS: number,
  accumulator: number,
  roundIndex: number = 1,
): boolean {
  if (candidate.directorEligible === false) return false;
  if (!(runTimeS >= candidate.unlockAtRunTimeS)) return false;
  if (!(roundIndex >= (candidate.unlockRound ?? 1))) return false;
  if (!(candidate.spawnCost >= 0)) return false;
  return candidate.spawnCost <= accumulator;
}

/**
 * The number of `Rng` draws {@link drawArchetype} consumes for a given tick.
 *
 * `1` when at least one archetype is eligible and has a positive weight, `0`
 * otherwise. Exposed so a test can assert the stream-position property directly:
 * an unaffordable tick must not advance the spawn stream.
 */
export function drawsConsumed(
  candidates: readonly ArchetypeCandidate[],
  column: RegionWeightKey,
  runTimeS: number,
  accumulator: number,
  roundIndex: number = 1,
): number {
  let total = 0;
  for (let i = 0; i < candidates.length; i += 1) {
    const candidate = candidates[i] as ArchetypeCandidate;
    if (!isEligible(candidate, runTimeS, accumulator, roundIndex)) continue;
    total += spawnWeightFor(column, candidate.id);
  }
  return total > 0 ? 1 : 0;
}

/**
 * The archetype id used when a draw yields nothing.
 *
 * Exported as a value from `./null-archetype` rather than spelled as a literal
 * here, so "no archetype" has one declaration site across the spawn modules.
 */
export { NULL_ARCHETYPE_ID } from "./null-archetype";

/**
 * The declared total for a column, re-exported so a test can assert the owner's
 * table from the consumer's side without importing the owner directly — a
 * convenience, not a second declaration.
 */
export { spawnWeightTotal, SPAWN_WEIGHT_ARCHETYPE_IDS };
