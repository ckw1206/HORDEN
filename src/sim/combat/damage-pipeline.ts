/**
 * `sim/combat/damage-pipeline` — `R-6.1`'s numbered stages plus `R-6.13`'s three
 * named sub-stages, in the rulebook's fixed order
 * (`10-modules.md` §3.1's `sim/combat`).
 *
 * `R-6.13`, verbatim: *"The order is fixed: step 5 (defender resistance) → `5f`
 * (floor) → `5c` (per-hit cap) → `5b` (amplifier) → step 6 (shield absorb)."*
 * This module implements that order and does not derive or reorder it. The three
 * sub-stages are not new pipeline steps and renumber nothing (`03` §3): steps
 * `0`–`9` are `R-6.1`'s, and `5f`/`5c`/`5b` sit inside the window between steps
 * 5 and 6.
 *
 * | Sub-stage | Arithmetic (`R-6.13`) |
 * |---|---|
 * | `5f` floor | `D5f = max(D5, MIN_DAMAGE)` (`R-6.7`) |
 * | `5c` per-hit cap | `D5c = D5f` if `damageCapPerHit = 0`, else `min(D5f, damageCapPerHit)` (`R-12.10`) |
 * | `5b` amplifier | `D5b = D5c × M`, `M = 1 + SHOCK_DAMAGE_TAKEN_PCT × shockStacks + VULN_DAMAGE_TAKEN_PCT × vulnStacks` (`R-8.7`) |
 *
 * **`5b`'s output is `finalDamage`** (`R-6.1`: set at the last sub-stage, never
 * rewritten). Steps 6–9 consume it: step 6 splits it into `absorbed` and
 * `healthDamage` (`R-7.3`), step 7 records overkill against `healthDamage`
 * (`R-6.9`), step 8 publishes `finalDamage` as `DamageDealt.amount` (`R-6.12`).
 *
 * **`damageCapPerHit = 0` means uncapped** (`R-12.10`, `R-6.13`): `5c` is a
 * pass-through and is **not** a cap of zero. `5c` has no zero-clamp branch; an
 * instance arriving with `D5f = 0` stays `0` under both the cap and the
 * amplifier.
 *
 * Determinism (`AGENTS.md` §4, `R-6.10`). The result is a pure function of
 * `(rngStreamStates, attackerStats, defenderStats, instanceFlags)`. The crit roll
 * is the only RNG draw and happens **only** when `critEligible` is true (`R-6.3`)
 * — an ineligible instance consumes no draw. The function allocates nothing on
 * the hot path: it mutates the caller's instance in place and returns it.
 */

import type { EventSink } from "@/core/contracts";
import type { Rng } from "@/core/rng";
import type { DamageInstance } from "./damage-instance";
import { CRIT_CHANCE_CAP, CRIT_MULT_CAP, DR_CAP, RESIST_CAP, RESIST_FLOOR } from "./stats";

/**
 * `R-6.7` — `MIN_DAMAGE = 1.0`. The floor's constant, cited not restated.
 */
export const MIN_DAMAGE = 1.0;

/**
 * `R-8.7` / `R-8.3` — the additive incoming-damage bonuses the amplifier sums.
 * Both are `+X% damage taken` terms; there is no weakening variant, so
 * `M ≥ 1` for every reachable stack count.
 */
export const SHOCK_DAMAGE_TAKEN_PCT = 0.15;
/** `R-8.7` / `R-8.3` — Vulnerability's per-stack bonus. */
export const VULN_DAMAGE_TAKEN_PCT = 0.25;

function clamp(value: number, min: number, max: number): number {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * `R-8.7`'s incoming multiplier. Exported so a test can assert the amplifier's
 * value directly and so a later stage (or a status effect) reads one definition.
 */
export function incomingMultiplier(shockStacks: number, vulnStacks: number): number {
  return 1 + SHOCK_DAMAGE_TAKEN_PCT * shockStacks + VULN_DAMAGE_TAKEN_PCT * vulnStacks;
}

/**
 * `R-21.5` — the evasion stage, for an instance whose defender is the player, after the
 * `R-7.5` discard and before step 1. An enemy attack or projectile (an instance with an
 * attacker, not a status or hazard tick) rolls once against `evadeChance` from
 * `STREAM_COMBAT`; on success the instance is discarded as an invulnerable one is and the
 * function returns `true`. No draw is made while `evadeChance` is `0`, so a run with no
 * evasion keeps its stream sequence. Allocates nothing.
 */
export function rollEvasion(
  instance: DamageInstance,
  evadeChance: number,
  combatRng: { nextFloat(): number },
): boolean {
  if (evadeChance <= 0) return false;
  if (instance.sourceHandle === null || instance.ignoresAttackerPools || instance.friendlyFire) {
    return false;
  }
  if (combatRng.nextFloat() >= evadeChance) return false;
  instance.applied = true;
  instance.finalDamage = 0;
  return true;
}

/**
 * Run one instance through `R-6.1`'s stages `0`–`9` with `R-6.13`'s sub-stages
 * in place, **mutating `instance` in place and returning it**. Allocates nothing.
 *
 * `combatRng` is the `STREAM_COMBAT` stream, drawn from only when the instance
 * is crit-eligible (`R-6.3`). `events`, when supplied, receives the step-8
 * `DamageDealt` publication (`R-6.12`).
 *
 * `enemyDamageMult` is the run's challenge multiplier (`R-1.20`) when the defender is the
 * player, and `1` otherwise. It joins `5b` as one more factor on an instance with an attacker
 * (an enemy, a boss, or a hazard an enemy owns); an instance with no attacker (a status tick,
 * a round event) keeps `M` alone. A friendly instance never reaches `5b` (`R-6.11`).
 */
export function runPipeline(
  instance: DamageInstance,
  combatRng: Rng,
  events?: Pick<EventSink, "emit">,
  enemyDamageMult = 1,
): DamageInstance {
  // --- stage 0: resolve (already populated by the constructor) ---
  // R-6.11: a friendly/self instance is not eligible to deal damage. It is
  // rejected outright — no stages run, no event publishes, and finalDamage stays
  // 0 (R-6.7's floor applies only to an instance "eligible to deal damage at
  // all").
  if (instance.friendlyFire) {
    instance.finalDamage = 0;
    instance.working = 0;
    instance.absorbed = 0;
    instance.healthDamage = 0;
    instance.overkill = 0;
    instance.applied = true;
    return instance;
  }

  let working = instance.baseDamage;

  // --- stages 1–3 are skipped for hazard ticks (R-2.6) ---
  if (!instance.ignoresAttackerPools) {
    // stage 1: additive (attacker) — D1 = baseDamage + Σ flatAdds
    working = working + instance.flatAdds;
    // stage 2: multiplicative (one pool, evaluated once) — D2 = D1 × Π(1 + pctAdd)
    working = working * instance.pctPool;
    // stage 3: crit roll — exactly once, only when eligible (R-6.3)
    if (instance.critEligible) {
      const roll = combatRng.nextFloat();
      const chance = clamp(instance.critChance, 0, CRIT_CHANCE_CAP);
      if (roll < chance) {
        instance.wasCrit = true;
        working = working * clamp(instance.critMultiplier, 1.0, CRIT_MULT_CAP);
      }
    }
  }

  // --- stage 4: defender damage reduction — D4 = D3 × (1 − DR) (R-6.4) ---
  const dr = clamp(instance.defenderDR, 0, DR_CAP);
  working = working * (1 - dr);

  // --- stage 5: defender resistance — D5 = D4 × (1 − resist) (R-6.5) ---
  const resist = clamp(instance.defenderResistance, RESIST_FLOOR, RESIST_CAP);
  working = working * (1 - resist);

  // ===== R-6.13's window: 5f → 5c → 5b, in this order =====

  // 5f: floor — D5f = max(D5, MIN_DAMAGE) (R-6.7)
  const d5f = Math.max(working, MIN_DAMAGE);

  // 5c: per-hit cap — 0 means UNCAPPED (R-12.10), else min(D5f, cap)
  const d5c = instance.damageCapPerHit === 0 ? d5f : Math.min(d5f, instance.damageCapPerHit);

  // 5b: amplifier — D5b = D5c × M, and D5b IS finalDamage, set once (R-6.1, R-8.7);
  // an attacker's hit on the player also takes the challenge factor (R-1.20).
  const m = incomingMultiplier(instance.shockStacks, instance.vulnStacks);
  const challenge = instance.sourceHandle === null ? 1 : enemyDamageMult;
  instance.finalDamage = d5c * m * challenge;
  instance.working = instance.finalDamage;

  // ===== end of R-6.13's window =====

  // --- stage 6: shield absorb (R-7.3) ---
  if (instance.bypassShield) {
    // Damage-over-time bypasses shields and hits health directly (R-7.3).
    instance.absorbed = 0;
    instance.healthDamage = instance.finalDamage;
  } else {
    const absorbed = Math.min(instance.shield, instance.finalDamage);
    instance.absorbed = absorbed;
    instance.healthDamage = instance.finalDamage - absorbed;
  }

  // --- stage 7: apply — overkill is recorded against healthDamage (R-6.9) ---
  instance.overkill = Math.max(0, instance.healthDamage - instance.healthBefore);

  // --- stage 8: events — publish finalDamage as DamageDealt.amount (R-6.12) ---
  if (events !== undefined && instance.sourceHandle !== null && instance.abilityId !== null) {
    events.emit({
      kind: "DamageDealt",
      tick: instance.tick,
      sourceHandle: instance.sourceHandle,
      targetHandle: instance.targetHandle,
      amount: instance.finalDamage,
      overkill: instance.overkill,
      element: instance.element,
      wasCrit: instance.wasCrit,
      abilityId: instance.abilityId,
    });
  }

  // --- stage 9: death is the caller's (health subsystem's) concern; the
  // pipeline's output is finalDamage plus the split it produced. ---
  instance.applied = true;
  return instance;
}
