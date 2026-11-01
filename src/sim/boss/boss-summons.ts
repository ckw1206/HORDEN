/**
 * `sim/boss/boss-summons` — the boss summon budget (`06` §9.5, `R-12.12`; L2,
 * `15` §5 M4's T13).
 *
 * **`R-12.12`, verbatim.** *"A boss may summon adds up to `BOSS_SUMMON_CAP = 12`
 * living adds; summons are capped by the global enemy cap (R-11.14). Summoned
 * adds award normal XP/Essence."*
 *
 * **Two ceilings, and they are different ceilings.** The boss's own `BOSS_SUMMON_CAP`
 * bounds *this encounter's* adds; `R-11.14`'s `MAX_ENEMIES_ALIVE` bounds *the
 * world*. A summon request must clear **both**, and the smaller headroom wins.
 * Conflating them is the mistake this module exists to prevent: a boss that
 * respects only its own cap can push the world past `MAX_ENEMIES_ALIVE`, and a
 * boss that respects only the world cap can flood an empty arena.
 *
 * **Caps are read from their owner, never re-declared** (`AGENTS.md` §1, §4).
 * `BOSS_SUMMON_CAP` comes from `content/bosses/constants` (cited to `R-12.12`);
 * `MAX_ENEMIES_ALIVE` comes from `content/balance/caps` (cited to `R-11.14`).
 * Neither number is written here.
 *
 * **`R-12.12`'s third sentence is a rewards rule, not a spawn rule** — *"Summoned
 * adds award normal XP/Essence"* is honoured by construction: a summon is an
 * ordinary enemy entity, so the `R-5.14`/`R-9.1` reward step that already handles
 * enemy death handles it, with no boss-specific carve-out. This module therefore
 * adds no rewards code, and says so rather than leaving the reader to wonder
 * whether it was forgotten.
 */

import { BOSS_SUMMON_CAP } from "@/content/bosses";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";

/** One summon request the boss raises (`R-12.12`). */
export interface SummonRequest {
  /** How many adds the caller asked for. */
  readonly requested: number;
  /** The archetype to spawn, or `null` to draw from the region weight column. */
  readonly enemyDefId: string | null;
}

/** The outcome of resolving a summon request against both caps. */
export interface SummonResolution {
  /** How many adds may actually be spawned. May be 0. */
  readonly granted: number;
  /**
   * Whether the boss's own `R-12.12` cap was the binding constraint. For a
   * diagnostic and a test — it is what distinguishes "the boss is full" from
   * "the world is full".
   */
  readonly limitedByBossCap: boolean;
  /** Whether `R-11.14`'s world cap was the binding constraint. */
  readonly limitedByWorldCap: boolean;
}

/**
 * `R-12.12` / `R-11.14` — the living-add headroom this encounter has.
 *
 * `bossHeadroom = BOSS_SUMMON_CAP - livingBossAdds`, floored at 0.
 * `worldHeadroom = MAX_ENEMIES_ALIVE - aliveEnemies`, floored at 0.
 * The grant is the smaller, floored at 0 again.
 *
 * A negative headroom is not an exception: `livingBossAdds > cap` is reachable if
 * the cap were ever lowered mid-run or a cap were raised by another path, and the
 * honest answer to "how many may I add" is then zero, never a negative count that
 * a caller's loop would read as "unbounded".
 */
export function summonHeadroom(livingBossAdds: number, aliveEnemies: number): number {
  const bossHeadroom = BOSS_SUMMON_CAP - livingBossAdds;
  const worldHeadroom = MAX_ENEMIES_ALIVE - aliveEnemies;
  const smaller = bossHeadroom < worldHeadroom ? bossHeadroom : worldHeadroom;
  return smaller > 0 ? smaller : 0;
}

/**
 * `R-12.12` — resolve a summon request against both caps.
 *
 * The returned `granted` is what the caller may spawn **this tick**; it is never
 * more than the request, never more than the boss's headroom, and never more than
 * the world's. The two `limitedBy*` flags let a test (and a diagnostic) name
 * *which* ceiling bound the request, because the two are different defects.
 */
export function resolveSummon(
  request: SummonRequest,
  livingBossAdds: number,
  aliveEnemies: number,
): SummonResolution {
  if (request.requested <= 0) {
    return { granted: 0, limitedByBossCap: false, limitedByWorldCap: false };
  }

  const bossHeadroom = BOSS_SUMMON_CAP - livingBossAdds;
  const worldHeadroom = MAX_ENEMIES_ALIVE - aliveEnemies;
  const smaller = bossHeadroom < worldHeadroom ? bossHeadroom : worldHeadroom;
  const headroom = smaller > 0 ? smaller : 0;

  const granted = request.requested < headroom ? request.requested : headroom;

  return {
    granted,
    // Report a cap as binding only when it actually cost the caller adds.
    limitedByBossCap: granted < request.requested && bossHeadroom <= worldHeadroom,
    limitedByWorldCap: granted < request.requested && worldHeadroom < bossHeadroom,
  };
}

/**
 * `R-12.12` — whether a phase's declared summon budget is legal.
 *
 * *"per-phase budgets are declared in `summonBudgetPerPhase` and never exceed the
 * cap"* (`06` §9.5). The load-time validator (`content/bosses/validate`) enforces
 * this over the authored catalogue; this predicate exists so the same rule is
 * checkable from `sim` without re-reading the validator, and so a test can assert
 * the arithmetic rather than the message.
 */
export function isBudgetWithinCap(budget: number): boolean {
  return budget <= BOSS_SUMMON_CAP;
}

/**
 * `R-12.12` — clamp a phase's budget to the cap. Used when a phase's
 * `summonBurstOnEnter` is resolved at runtime: the validator has already rejected
 * an over-cap authored value, so this is defence in depth for a budget that
 * arrives from a path the validator did not see (a runtime override).
 */
export function clampBudgetToCap(budget: number): number {
  if (budget > BOSS_SUMMON_CAP) return BOSS_SUMMON_CAP;
  return budget > 0 ? budget : 0;
}
