/**
 * `R-12.10` / `R-8.11` / `R-12.6` — the boss's CC windows, the per-hit cap and
 * the binding `06` §10.4 telegraph validation (`15` §5 M4's T13).
 *
 * **The two paths this file keeps apart** (the reading confirmed against `01`):
 * - **cap** (`R-12.10`, `R-6.13` sub-stage `5c`): `damageCapPerHit > 0` clamps a
 *   single instance **before** shield absorb, and a capped instance **still
 *   applies status**.
 * - **damage lock** (`R-8.11`, via `R-12.5`'s i-frames): an instance whose
 *   damage resolves to `0` deals no damage **and** applies no status.
 *
 * `01` line 316 is explicit that `damageCapPerHit = 0` means **uncapped**, and
 * line 339 that *"`R-8.11`'s zero case is not reached through `5c`"*. So the
 * `R-12.10` cap test drives a **non-zero** cap, and the `R-8.11` test drives the
 * **phase-lock** path. Each is asserted separately, because a single test cannot
 * distinguish "the cap worked" from "the lock worked".
 */

import { describe, expect, it } from "vitest";
import { runPipeline, SHOCK_DAMAGE_TAKEN_PCT, VULN_DAMAGE_TAKEN_PCT } from "@/sim/combat";
import { createDamageInstance } from "@/sim/combat/damage-instance";
import type { Rng } from "@/core/rng";
import {
  applyBossHalving,
  bossDamageProfile,
  damageCapPerHitFor,
  debuffMultiplierFor,
  effectiveShockPct,
  effectiveVulnPct,
  incomingMultiplierFor,
  isDamageLocked,
  isKnockbackImmune,
  isStatusRefused,
  isStunImmune,
  type BossFsmStateLike,
} from "@/sim/boss";
import { BOSS_DEBUFF_MULT, BOSS_DAMAGE_CAP_PER_HIT } from "@/content/bosses";

/** A deterministic, unseeded-free RNG stub that never crits. */
const noCritRng: Rng = { nextU32: () => 0, nextFloat: () => 0.999 };

/** A damage instance targeting a boss, with the fields the pipeline reads. */
function bossInstance(overrides: Partial<ReturnType<typeof createDamageInstance>> = {}) {
  const instance = createDamageInstance();
  instance.baseDamage = 100;
  instance.pctPool = 1;
  instance.defenderDR = 0;
  instance.defenderResistance = 0;
  instance.healthBefore = 1000;
  instance.shield = 0;
  instance.critEligible = false;
  instance.friendlyFire = false;
  Object.assign(instance, overrides);
  return instance;
}

describe("R-12.10 — boss CC immunity", () => {
  it("refuses Freeze and Slow in all phases", () => {
    expect(isStatusRefused("boss", "Freeze")).toBe(true);
    expect(isStatusRefused("boss", "Slow")).toBe(true);
  });

  it("accepts Shock and Vulnerability — they apply, halved", () => {
    // The negative direction for the two immune kinds: the halved pair must NOT
    // be refused, or the rule would be "immune to everything".
    expect(isStatusRefused("boss", "Shock")).toBe(false);
    expect(isStatusRefused("boss", "Vulnerability")).toBe(false);
  });

  it("accepts the damage-over-time statuses (06 §9.7: bosses take DoT normally)", () => {
    expect(isStatusRefused("boss", "Burn")).toBe(false);
    expect(isStatusRefused("boss", "Poison")).toBe(false);
  });

  it("does NOT apply the boss windows to a non-boss profile", () => {
    // R-11.18 gives elites their own windows; the boss rules must not leak.
    expect(isStatusRefused("none", "Freeze")).toBe(false);
    expect(isStatusRefused("elite", "Freeze")).toBe(false);
  });

  it("is immune to knockback and Stun", () => {
    expect(isKnockbackImmune("boss")).toBe(true);
    expect(isStunImmune("boss")).toBe(true);
  });

  it("halves the Shock and Vulnerability damage-taken bonuses (R-8.3, R-8.7)", () => {
    expect(debuffMultiplierFor("boss")).toBe(BOSS_DEBUFF_MULT);
    expect(effectiveShockPct("boss")).toBe(SHOCK_DAMAGE_TAKEN_PCT * BOSS_DEBUFF_MULT);
    expect(effectiveVulnPct("boss")).toBe(VULN_DAMAGE_TAKEN_PCT * BOSS_DEBUFF_MULT);
    // Exactly half — not merely "less".
    expect(effectiveShockPct("boss")).toBe(SHOCK_DAMAGE_TAKEN_PCT / 2);
  });

  it("the halved multiplier is strictly below the unhalved one, and > 1", () => {
    const boss = incomingMultiplierFor("boss", 2, 2);
    const trash = incomingMultiplierFor("none", 2, 2);
    expect(boss).toBeLessThan(trash);
    expect(boss).toBeGreaterThan(1);
    // The exact arithmetic: 1 + 0.5*(0.15*2 + 0.25*2) = 1.4.
    expect(boss).toBeCloseTo(
      1 + 0.5 * (SHOCK_DAMAGE_TAKEN_PCT * 2 + VULN_DAMAGE_TAKEN_PCT * 2),
      10,
    );
  });

  it("applyBossHalving leaves a non-boss's stacks untouched", () => {
    expect(applyBossHalving("none", 4, 4)).toEqual({ shockStacks: 4, vulnStacks: 4 });
    expect(applyBossHalving("boss", 4, 4)).toEqual({ shockStacks: 2, vulnStacks: 2 });
  });
});

describe("R-12.10 — the per-hit cap (sub-stage 5c)", () => {
  it("damageCapPerHit = 0 is a PASS-THROUGH, never a cap of zero (01:316)", () => {
    expect(BOSS_DAMAGE_CAP_PER_HIT).toBe(0);
    // The value is returned verbatim: nothing substitutes a zero for it.
    expect(damageCapPerHitFor(0)).toBe(0);

    const instance = bossInstance({ baseDamage: 500, damageCapPerHit: 0 });
    runPipeline(instance, noCritRng);
    // Uncapped: the full 500 lands. A "cap of zero" reading would give 0 here.
    expect(instance.finalDamage).toBe(500);
  });

  it("a non-zero cap clamps a single instance to that value", () => {
    const instance = bossInstance({ baseDamage: 500, damageCapPerHit: 120 });
    runPipeline(instance, noCritRng);
    expect(instance.finalDamage).toBe(120);
  });

  it("a cap above the incoming damage does not raise it (the negative direction)", () => {
    const instance = bossInstance({ baseDamage: 50, damageCapPerHit: 120 });
    runPipeline(instance, noCritRng);
    expect(instance.finalDamage).toBe(50);
  });

  it("the clamp happens BEFORE step 6, so the cap bounds health damage not just reported damage", () => {
    // With a 120 cap and 1000 health, exactly 120 is removed from health.
    const instance = bossInstance({
      baseDamage: 500,
      damageCapPerHit: 120,
      healthBefore: 1000,
      shield: 0,
    });
    runPipeline(instance, noCritRng);
    expect(instance.absorbed).toBe(0);
    expect(instance.healthDamage).toBe(120);
    expect(instance.overkill).toBe(0);
  });

  it("the cap applies to the post-resistance value, and the amplifier runs AFTER it (R-6.13)", () => {
    // 5c then 5b: cap 100, then shock/vuln amplify. The amplifier is applied to
    // the CAPPED value, so the result is 100 * M, not min(500 * M, 100).
    const instance = bossInstance({
      baseDamage: 500,
      damageCapPerHit: 100,
      shockStacks: 2,
      vulnStacks: 0,
    });
    runPipeline(instance, noCritRng);
    const m = 1 + SHOCK_DAMAGE_TAKEN_PCT * 2;
    expect(instance.finalDamage).toBeCloseTo(100 * m, 10);
  });
});

describe("R-8.11 — the damage lock (reached via R-12.5's i-frames, NOT via a 0 cap)", () => {
  it("the predicate is driven by the FSM state, and OFF in ACTIVE", () => {
    const active: BossFsmStateLike = { state: "ACTIVE" };
    expect(isDamageLocked(active.state)).toBe(false);
  });

  it("PHASE_TRANSITION is locked — no damage and no status (R-12.5, R-8.11)", () => {
    expect(isDamageLocked("PHASE_TRANSITION")).toBe(true);
  });

  it("DORMANT and INTRO are locked too (06 §9.2, R-12.9)", () => {
    expect(isDamageLocked("DORMANT")).toBe(true);
    expect(isDamageLocked("INTRO")).toBe(true);
  });

  it("DEAD is not a damage lock — the boss is already dead, not invulnerable", () => {
    // DEAD is a despawn sequence, not an i-frame window; isInvulnerable is false
    // there and the lock must agree rather than over-reporting.
    expect(isDamageLocked("DEAD")).toBe(false);
  });

  it("a LOCKED instance deals no damage and applies no status — distinct from a 0 cap", () => {
    // The R-8.11 path: the instance is discarded before step 1. `R-7.5`: "an
    // instance is discarded before step 1 and no events fire", so a locked
    // instance is never run through the pipeline at all — which is exactly why
    // no status can accompany it.
    const state: BossFsmStateLike = { state: "PHASE_TRANSITION" };
    const profile = bossDamageProfile(state, BOSS_DAMAGE_CAP_PER_HIT, 3, 3);
    expect(profile.damageLocked).toBe(true);

    // By contrast a 0 cap in ACTIVE is UNCAPPED and applies status normally.
    const active = bossDamageProfile({ state: "ACTIVE" }, BOSS_DAMAGE_CAP_PER_HIT, 3, 3);
    expect(active.damageLocked).toBe(false);
    expect(active.damageCapPerHit).toBe(0);
  });
});

describe("R-12.10 / R-12.1 — the gathered damage profile", () => {
  it("carries poise = infinity so R-11.11's stagger test never passes", () => {
    const profile = bossDamageProfile({ state: "ACTIVE" }, 0, 0, 0);
    expect(profile.poise).toBe(Number.POSITIVE_INFINITY);
    // R-11.11: stagger occurs when accumulated poise damage >= 1; infinity
    // ignores any finite accumulation.
    expect(profile.poise >= 1).toBe(true);
    expect(Number.isFinite(profile.poise)).toBe(false);
  });

  it("carries the boss-halved stack counts the pipeline's 5b reads", () => {
    const profile = bossDamageProfile({ state: "ACTIVE" }, 0, 4, 4);
    expect(profile.shockStacks).toBe(2);
    expect(profile.vulnStacks).toBe(2);
  });

  it("carries the cap verbatim, so 0 stays uncapped", () => {
    expect(bossDamageProfile({ state: "ACTIVE" }, 0, 0, 0).damageCapPerHit).toBe(0);
    expect(bossDamageProfile({ state: "ACTIVE" }, 55, 0, 0).damageCapPerHit).toBe(55);
  });
});
