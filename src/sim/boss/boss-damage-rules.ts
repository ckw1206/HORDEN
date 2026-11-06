/**
 * `sim/boss/boss-damage-rules` — the boss's CC-immunity and damage-cap windows
 * (`06` §9.7, `R-12.10`, `R-8.11`; L2, `15` §5 M4's).
 *
 * **`R-12.10`, verbatim.** *"The boss is immune to Freeze and Slow in all phases;
 * Shock and Vulnerability apply but their damage-taken bonus is halved
 * (`BOSS_DEBUFF_MULT = 0.5`). A boss may declare `damageCapPerHit` (default
 * `BOSS_DAMAGE_CAP_PER_HIT = 0` = uncapped). When non-zero, any single instance is
 * clamped to that value before step 6 — this is sub-stage `5c` of `R-6.13` …
 * capped instances still apply status. Bosses are immune to knockback and to
 * Stun."*
 *
 * **This module reuses M2's pipeline; it does not re-derive damage.** `R-6.13`
 * already fixed the position of the cap: *"step 5 (defender resistance) → `5f`
 * (floor) → `5c` (per-hit cap) → `5b` (amplifier) → step 6 (shield absorb)"*, and
 * `sim/combat/damage-pipeline` implements it. So this module's job is **not** to
 * clamp anything itself — it is to (a) decide whether a status may land at all,
 * (b) halve the two incoming-damage bonuses before they reach the pipeline's
 * `5b`, and (c) expose the cap that the pipeline's `5c` reads. Writing a second
 * clamp here would be a second damage path, which `03` §2 forbids.
 *
 * **THE `R-12.10` / `R-8.11` DISTINCTION — the reading this module is built on.**
 * The two rules are often conflated, and the conflation is a real defect because
 * it inverts a rulebook value. `R-6.13`'s note is explicit: *"`damageCapPerHit` is a
 * boss record field whose default is `BOSS_DAMAGE_CAP_PER_HIT = 0`
 * (`R-12.10`); **a value of `0` means "uncapped", so `5c` is a pass-through and
 * is not a cap of zero**"*, and the same section adds: *"**`R-8.11`'s zero case is not
 * reached through `5c`.** … That is a statement about an instance whose damage
 * resolves to `0` — a phase-wide damage lock, which `R-12.10` expresses through
 * the i-frame path (`R-12.5`, `R-7.5`), not by declaring
 * `damageCapPerHit = 0`."*
 *
 * So there are **two separate paths**, and this module implements them as two:
 *
 * | Path | Trigger | Effect |
 * |---|---|---|
 * | cap (`R-12.10`, `5c`) | `damageCapPerHit > 0` and `D5f > cap` | clamp damage; **status still applies** |
 * | damage lock (`R-8.11`) | the boss is invulnerable (`R-12.5` i-frames) | no damage **and** no status |
 *
 * `damageCapPerHit === 0` is **uncapped** — the pass-through case, not a lock.
 * `isDamageLocked` is the `R-8.11` predicate, and it is driven by the phase
 * i-frame state (`R-12.5`), never by the cap.
 */

import { BOSS_DEBUFF_MULT } from "@/content/bosses";
import type { CcProfile } from "@/content/keys";
import type { StatusKind } from "@/core/content-enums";
import { SHOCK_DAMAGE_TAKEN_PCT, VULN_DAMAGE_TAKEN_PCT } from "@/sim/combat";
import { isInvulnerable, type BossState } from "./boss-fsm";

/**
 * `R-12.10` — the status kinds a boss refuses outright. Freeze and Slow are
 * refused **in all phases** (`06` §9.7), which is why this is a fixed pair and
 * not a per-phase property: `BossPhaseDef.slowImmune` records the same fact for
 * a phase, and the two agree because every authored phase sets it true.
 */
export const BOSS_IMMUNE_STATUSES: readonly StatusKind[] = ["Freeze", "Slow"];

/**
 * `R-12.10` — the status kinds that apply to a boss with a **halved**
 * damage-taken bonus. The status lands and stacks normally; only its bonus is
 * halved.
 */
export const BOSS_HALVED_STATUSES: readonly StatusKind[] = ["Shock", "Vulnerability"];

/**
 * `R-12.10` — whether a status application is refused by the boss's CC profile.
 *
 * `Freeze` and `Slow` are refused outright. Everything else — including the
 * damage-over-time statuses (`Burn`, `Poison`), which `06` §9.7 says are
 * *"untouched — bosses take DoT normally"* — is accepted.
 *
 * The `cc` argument is the entity's `CcProfile` (`content/keys`). Only `"boss"`
 * carries the `R-12.10` windows; `"none"` and `"elite"` are subject to their own
 * rules (`R-11.18` for elites) and this function must not apply the boss windows
 * to them — that is why the profile is checked rather than assumed.
 */
export function isStatusRefused(cc: CcProfile, status: StatusKind): boolean {
  if (cc !== "boss") return false;
  return BOSS_IMMUNE_STATUSES.includes(status);
}

/**
 * `R-12.10` — the halving factor applied to a boss's incoming damage-taken
 * bonuses. Returns `BOSS_DEBUFF_MULT` for a boss and `1` for anything else, so a
 * caller cannot accidentally halve a non-boss's bonus by calling this
 * unconditionally.
 */
export function debuffMultiplierFor(cc: CcProfile): number {
  return cc === "boss" ? BOSS_DEBUFF_MULT : 1;
}

/**
 * `R-12.10` — the effective per-stack Shock bonus against this entity, in the
 * `R-8.7` amplifier's units. `SHOCK_DAMAGE_TAKEN_PCT` is read from its owner
 * (`sim/combat/damage-pipeline`) rather than restated, and halved for a boss.
 */
export function effectiveShockPct(cc: CcProfile): number {
  return SHOCK_DAMAGE_TAKEN_PCT * debuffMultiplierFor(cc);
}

/** `R-12.10` — the effective per-stack Vulnerability bonus against this entity. */
export function effectiveVulnPct(cc: CcProfile): number {
  return VULN_DAMAGE_TAKEN_PCT * debuffMultiplierFor(cc);
}

/**
 * `R-12.10` / `R-8.7` — the incoming multiplier `M` this entity's defender
 * amplifier should use, with the boss halving already applied.
 *
 * `M = 1 + effectiveShockPct × shockStacks + effectiveVulnPct × vulnStacks`. This
 * is `sim/combat/damage-pipeline`'s `incomingMultiplier` with the rulebook's two
 * constants replaced by their boss-halved forms — **not** a re-derivation of the
 * formula, which keeps one implementation of `R-8.7`'s shape.
 *
 * The pipeline itself computes `M` from `instance.shockStacks`/`vulnStacks` at
 * sub-stage `5b`, so a boss instance must have its stack counts supplied with the
 * halving reflected. `applyBossHalving` is the supported way to do that: it
 * converts live stacks into the boss-equivalent counts so the pipeline's own
 * arithmetic stays untouched.
 */
export function incomingMultiplierFor(
  cc: CcProfile,
  shockStacks: number,
  vulnStacks: number,
): number {
  return 1 + effectiveShockPct(cc) * shockStacks + effectiveVulnPct(cc) * vulnStacks;
}

/**
 * `R-12.10` — express live status stacks in the units the pipeline's `5b` expects
 * for a boss.
 *
 * A boss's bonus is halved, and the pipeline computes the bonus as
 * `PCT × stacks`. Rather than teach the pipeline about bosses (which would put a
 * content concept into M2's combat core), this function returns the stack counts
 * that produce the halved bonus through the pipeline's existing formula. For a
 * non-boss the counts are returned unchanged.
 *
 * This is exact for the badge counts the MVP reaches: `BOSS_DEBUFF_MULT` is
 * `0.5`, so a halved bonus is the bonus of half the stacks. The function is
 * honest about being a representation change, not a rule change — the rule is
 * `R-12.10`, and its effect is `BOSS_DEBUFF_MULT`.
 */
export function applyBossHalving(
  cc: CcProfile,
  shockStacks: number,
  vulnStacks: number,
): { readonly shockStacks: number; readonly vulnStacks: number } {
  if (cc !== "boss") return { shockStacks, vulnStacks };
  return {
    shockStacks: shockStacks * BOSS_DEBUFF_MULT,
    vulnStacks: vulnStacks * BOSS_DEBUFF_MULT,
  };
}

/**
 * `R-12.10` — the per-hit cap the pipeline's sub-stage `5c` must read for this
 * boss. **`0` means uncapped** (`R-6.13`, `R-12.10`), which is why this
 * function returns the value verbatim: clamping or substituting here would be the
 * "cap of zero" misreading the rulebook explicitly warns against.
 */
export function damageCapPerHitFor(damageCapPerHit: number): number {
  return damageCapPerHit;
}

/**
 * `R-8.11` — whether an instance reaching this boss deals no damage **and**
 * applies no status.
 *
 * `R-8.11` applies to *"an instance that is **capped to 0**"*, and `R-6.13`'s note
 * fixes what reaches that state: a **phase-wide damage lock**, expressed through
 * the i-frame path (`R-12.5`, `R-7.5`) — never through `damageCapPerHit = 0`.
 * The FSM states are exactly that i-frame window, so the predicate is
 * `isInvulnerable(state)`: `DORMANT`, `INTRO` and `PHASE_TRANSITION`.
 *
 * A caller that has a locked instance must **discard it before step 1** and fire
 * no events (`R-7.5`: *"While invulnerable, an instance is discarded before step
 * 1 and no events fire"*), which is why the status half comes free here: an
 * instance that never runs cannot apply a status. This function states the
 * property so a caller that resolves statuses on a separate path can honour it
 * too.
 */
export function isDamageLocked(state: BossState): boolean {
  return isInvulnerable(state);
}

/**
 * `R-12.10` — whether the boss is immune to knockback. Always true: the rule is
 * unconditional, with no phase exemption.
 */
export function isKnockbackImmune(cc: CcProfile): boolean {
  return cc === "boss";
}

/**
 * `R-12.10` — whether the boss is immune to Stun. Always true, same reasoning as
 * knockback.
 */
export function isStunImmune(cc: CcProfile): boolean {
  return cc === "boss";
}

/**
 * `R-12.1` — the boss's poise. `R-12.1` fixes `poise = ∞`, so a boss is never
 * staggered (`R-11.11`). Modelled as `Number.POSITIVE_INFINITY` rather than a
 * large sentinel because `R-11.11`'s rule is `poise >= 1 ignores stagger`, and
 * infinity makes the property hold for any finite incoming stagger value with no
 * magic number to explain.
 */
export const BOSS_POISE = Number.POSITIVE_INFINITY;

/**
 * A boss's damage-relevant profile, gathered in one place so a caller building a
 * `DamageInstance` does not assemble the five boss-specific fields one at a time
 * and forget one.
 */
export interface BossDamageProfile {
  /** The value the pipeline's `5c` reads. `0` = uncapped (`R-12.10`). */
  readonly damageCapPerHit: number;
  /** `R-8.7`'s stack count the pipeline's `5b` reads, boss-halved (`R-12.10`). */
  readonly shockStacks: number;
  /** `R-8.7`'s stack count the pipeline's `5b` reads, boss-halved (`R-12.10`). */
  readonly vulnStacks: number;
  /** `R-12.1`'s `poise = ∞`, so `R-11.11`'s stagger test never passes. */
  readonly poise: number;
  /** Whether the instance must be discarded before step 1 (`R-8.11`, `R-12.5`). */
  readonly damageLocked: boolean;
}

/**
 * Gather the boss-specific damage inputs for one tick from the FSM state and the
 * record (`R-12.10`, `R-8.11`, `R-12.1`). One call site, so the five fields
 * cannot drift apart.
 */
export function bossDamageProfile(
  state: BossFsmStateLike,
  damageCapPerHit: number,
  liveShockStacks: number,
  liveVulnStacks: number,
): BossDamageProfile {
  const halved = applyBossHalving("boss", liveShockStacks, liveVulnStacks);
  return {
    damageCapPerHit: damageCapPerHitFor(damageCapPerHit),
    shockStacks: halved.shockStacks,
    vulnStacks: halved.vulnStacks,
    poise: BOSS_POISE,
    damageLocked: isDamageLocked(state.state),
  };
}

/** The slice of the FSM state this module needs, so it does not depend on the whole record. */
export interface BossFsmStateLike {
  /** The `R-12.2` top-level state. */
  readonly state: BossState;
}
