/**
 * Damage-pipeline tests. Every test name contains the `R-*` it
 * asserts (`15` §5: a test that cites no rule ID is not a rule test).
 *
 * The census of `R-6.*` IDs here is what the rule-coverage checker counts; the
 * discriminating rows 4 and 5 of `R-6.13` are the proof that the adopted order
 * (`5f`→`5c`→`5b`) differs from the rejected one (`5f`→`5b`→`5c`).
 */
import { describe, expect, it } from "vitest";
import type { EventSink } from "@/core/contracts";
import type { EventKind, GameEvent } from "@/core/events";
import { createRngStreams } from "@/core/rng";
import {
  DamageInstancePool,
  MIN_DAMAGE,
  SHOCK_DAMAGE_TAKEN_PCT,
  VULN_DAMAGE_TAKEN_PCT,
  incomingMultiplier,
  resetDamageInstance,
  runPipeline,
  type DamageInstance,
} from "@/sim/combat";

/** A combat RNG stream with a known seed (R-16.1). */
function combatRng(seed = 7) {
  return createRngStreams(seed).STREAM_COMBAT;
}

/**
 * Build an instance whose step-5 output (`D5`) is exactly `d5`, by disabling
 * attacker pools and zeroing DR/resistance: `D5 = baseDamage`.
 */
function instanceWithD5(d5: number): DamageInstance {
  const inst = {} as DamageInstance;
  resetDamageInstance(inst);
  inst.ignoresAttackerPools = true;
  inst.baseDamage = d5;
  inst.element = "Physical";
  inst.critEligible = false;
  return inst;
}

function setStacks(inst: DamageInstance, shock: number, vuln: number): void {
  inst.shockStacks = shock;
  inst.vulnStacks = vuln;
}

/** A capturing `EventSink` (the sim's injected event seam, `02` §8.1). */
function captureSink(): { events: GameEvent[]; sink: EventSink } {
  const events: GameEvent[] = [];
  return {
    events,
    sink: {
      emit<K extends EventKind>(event: GameEvent<K>): void {
        events.push(event);
      },
    },
  };
}

describe("damage pipeline — R-6.13's fixed sub-stage order", () => {
  it("R-6.13: rows 1-5 — adopted order A = M × min(cap, max(MIN_DAMAGE, D5)) computes each worked value", () => {
    // The five rows of R-6.13's own table. Rows 1-3 are the control (both
    // orders agree); rows 4-5 are the discriminator.
    const rows: Array<{ d5: number; cap: number; shock: number; vuln: number; adopted: number }> = [
      { d5: 0.005, cap: 0.25, shock: 0, vuln: 0, adopted: 0.25 }, // M = 1.0
      { d5: 0.005, cap: 0, shock: 3, vuln: 3, adopted: 2.2 }, // M = 2.2, uncapped
      { d5: 0.005, cap: 10.0, shock: 3, vuln: 3, adopted: 2.2 }, // M = 2.2, cap never binds
      { d5: 0.005, cap: 1.0, shock: 3, vuln: 3, adopted: 2.2 }, // DISCRIMINATOR (rejected: 1.0)
      { d5: 5.0, cap: 2.0, shock: 3, vuln: 3, adopted: 4.4 }, // DISCRIMINATOR (rejected: 2.0)
    ];
    for (const row of rows) {
      const inst = instanceWithD5(row.d5);
      inst.damageCapPerHit = row.cap;
      setStacks(inst, row.shock, row.vuln);
      runPipeline(inst, combatRng());
      expect(inst.finalDamage, `D5=${row.d5} cap=${row.cap}`).toBeCloseTo(row.adopted, 12);
    }
  });

  it("R-6.13: rows 4 and 5 DISCRIMINATE the order — the rejected order (5f→5b→5c) gives a different value", () => {
    // Recompute the rejected order B = min(cap, M × max(MIN_DAMAGE, D5)) for the
    // two discriminating rows and assert it differs from the adopted result the
    // pipeline actually produced. A test that passed under both orders proves
    // nothing (AGENTS.md §6: test both directions).
    const rows = [
      { d5: 0.005, cap: 1.0, shock: 3, vuln: 3, adopted: 2.2, rejected: 1.0 },
      { d5: 5.0, cap: 2.0, shock: 3, vuln: 3, adopted: 4.4, rejected: 2.0 },
    ];
    for (const row of rows) {
      const inst = instanceWithD5(row.d5);
      inst.damageCapPerHit = row.cap;
      setStacks(inst, row.shock, row.vuln);
      runPipeline(inst, combatRng());

      const m = 1 + SHOCK_DAMAGE_TAKEN_PCT * row.shock + VULN_DAMAGE_TAKEN_PCT * row.vuln;
      const f = Math.max(MIN_DAMAGE, row.d5);
      const rejected = Math.min(row.cap, m * f);

      expect(inst.finalDamage).toBeCloseTo(row.adopted, 12);
      expect(rejected).toBeCloseTo(row.rejected, 12);
      expect(inst.finalDamage).not.toBeCloseTo(rejected, 12); // they MUST differ
    }
  });

  it("R-6.13: rows 1-3 are the control — adopted and rejected orders agree, so they cannot discriminate", () => {
    // The three non-discriminating rows: both orders give the same value. This
    // is the control that proves a suite built only on these rows would be
    // vacuous for the ordering claim.
    const rows = [
      { d5: 0.005, cap: 0.25, shock: 0, vuln: 0 },
      { d5: 0.005, cap: 0, shock: 3, vuln: 3 },
      { d5: 0.005, cap: 10.0, shock: 3, vuln: 3 },
    ];
    for (const row of rows) {
      const m = 1 + SHOCK_DAMAGE_TAKEN_PCT * row.shock + VULN_DAMAGE_TAKEN_PCT * row.vuln;
      const f = Math.max(MIN_DAMAGE, row.d5);
      const adopted = row.cap === 0 ? m * f : m * Math.min(row.cap, f);
      const rejected = row.cap === 0 ? m * f : Math.min(row.cap, m * f);
      expect(adopted, `D5=${row.d5} cap=${row.cap}`).toBeCloseTo(rejected, 12);
    }
  });

  it("R-6.13: damageCapPerHit = 0 means UNCAPPED (pass-through), not a cap of zero", () => {
    const inst = instanceWithD5(100.0);
    inst.damageCapPerHit = 0;
    runPipeline(inst, combatRng());
    // A cap of zero would yield 0; uncapped yields 100.
    expect(inst.finalDamage).toBeCloseTo(100.0, 12);
  });

  it("R-6.13: the amplifier runs after the cap — a binding cap is applied to the floored value, then amplified", () => {
    // D5 = 5, cap = 2 -> D5c = 2; M = 1.15 (1 Shock) -> finalDamage = 2.3.
    const inst = instanceWithD5(5.0);
    inst.damageCapPerHit = 2.0;
    setStacks(inst, 1, 0);
    runPipeline(inst, combatRng());
    expect(inst.finalDamage).toBeCloseTo(2.0 * (1 + SHOCK_DAMAGE_TAKEN_PCT), 12);
  });

  it("R-6.7: the floor raises a below-MIN_DAMAGE step-5 value to MIN_DAMAGE", () => {
    const inst = instanceWithD5(0.005);
    runPipeline(inst, combatRng());
    expect(inst.finalDamage).toBeCloseTo(MIN_DAMAGE, 12);
  });

  it("R-6.7: a fully-resisted zero is still floored to MIN_DAMAGE", () => {
    const inst = instanceWithD5(0.0);
    runPipeline(inst, combatRng());
    expect(inst.finalDamage).toBeCloseTo(MIN_DAMAGE, 12);
  });

  it("R-6.7: shields and hazard ticks are subject to the same floor", () => {
    // A hazard tick enters at stage 4 with the raw baseDamage.
    const inst = instanceWithD5(0.25);
    inst.ignoresAttackerPools = true;
    inst.shield = 100;
    runPipeline(inst, combatRng());
    expect(inst.finalDamage).toBeCloseTo(MIN_DAMAGE, 12);
  });

  it("R-6.1: finalDamage is set at 5b and never rewritten by steps 6-9 (shield absorb leaves it intact)", () => {
    const inst = instanceWithD5(100.0);
    inst.shield = 30;
    inst.healthBefore = 50;
    runPipeline(inst, combatRng());
    // finalDamage is the pre-shield magnitude (100), not the post-shield 70.
    expect(inst.finalDamage).toBeCloseTo(100.0, 12);
    expect(inst.healthDamage).toBeCloseTo(70.0, 12);
  });

  it("R-6.1: the pipeline output satisfies finalDamage >= MIN_DAMAGE", () => {
    for (const d5 of [0, 0.001, 0.5, 1.0, 999]) {
      const inst = instanceWithD5(d5);
      runPipeline(inst, combatRng());
      expect(inst.finalDamage).toBeGreaterThanOrEqual(MIN_DAMAGE);
    }
  });

  it("R-6.2: stages 1-2 apply the flat adds then the ONE multiplicative pool", () => {
    const inst = instanceWithD5(0); // will be overwritten below
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 25;
    inst.flatAdds = 5;
    inst.pctPool = 1.3 * 1.2 * 1.15; // the pool is pre-evaluated once
    inst.critEligible = false;
    inst.defenderDR = 0;
    inst.defenderResistance = 0;
    runPipeline(inst, combatRng());
    // (25 + 5) × 1.3 × 1.2 × 1.15 = 53.82
    expect(inst.finalDamage).toBeCloseTo(53.82, 12);
  });

  it("R-6.3: crit rolls once from STREAM_COMBAT and multiplies when the roll is under critChance", () => {
    const inst = instanceWithD5(0);
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 100;
    inst.pctPool = 1;
    inst.critEligible = true;
    inst.critChance = 1.0; // a guaranteed crit
    inst.critMultiplier = 2.0;
    const set = createRngStreams(123);
    const start = set.peekState("STREAM_COMBAT");
    runPipeline(inst, set.STREAM_COMBAT);
    expect(inst.wasCrit).toBe(true);
    expect(inst.finalDamage).toBeCloseTo(200.0, 12);
    // The crit consumed exactly one draw: the stream advanced exactly one step.
    const afterOne = createRngStreams(123);
    afterOne.STREAM_COMBAT.nextFloat();
    expect(set.peekState("STREAM_COMBAT")).toBe(afterOne.peekState("STREAM_COMBAT"));
    expect(set.peekState("STREAM_COMBAT")).not.toBe(start);
  });

  it("R-6.3: an ineligible instance consumes NO draw and never crits", () => {
    const inst = instanceWithD5(0);
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 100;
    inst.pctPool = 1;
    inst.critEligible = false; // hazard / DoT ticks
    inst.critChance = 1.0;
    inst.critMultiplier = 2.0;
    const set = createRngStreams(123);
    const before = set.peekState("STREAM_COMBAT");
    runPipeline(inst, set.STREAM_COMBAT);
    expect(inst.wasCrit).toBe(false);
    expect(inst.finalDamage).toBeCloseTo(100.0, 12);
    expect(set.peekState("STREAM_COMBAT")).toBe(before); // no draw consumed
  });

  it("R-6.3: critChance is clamped to [0, CRIT_CHANCE_CAP] and critMultiplier to [1.0, CRIT_MULT_CAP]", () => {
    // chance > cap still clamps to 1.0 (always crits); multiplier 100 clamps to 10.
    const inst = instanceWithD5(0);
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 1;
    inst.pctPool = 1;
    inst.critEligible = true;
    inst.critChance = 5.0;
    inst.critMultiplier = 100.0;
    runPipeline(inst, combatRng(1));
    expect(inst.wasCrit).toBe(true);
    expect(inst.finalDamage).toBeCloseTo(10.0, 12);
  });

  it("R-6.4: defenderDR is clamped to [0, DR_CAP = 0.80]", () => {
    const inst = instanceWithD5(0);
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 100;
    inst.pctPool = 1;
    inst.defenderDR = 5.0; // above cap
    runPipeline(inst, combatRng());
    // 100 × (1 − 0.80) = 20
    expect(inst.finalDamage).toBeCloseTo(20.0, 12);
  });

  it("R-6.5: resistance is clamped to [RESIST_FLOOR = -1.0, RESIST_CAP = 0.90]", () => {
    const amplified = instanceWithD5(0);
    amplified.ignoresAttackerPools = false;
    amplified.baseDamage = 100;
    amplified.pctPool = 1;
    amplified.defenderResistance = -5.0; // below floor
    runPipeline(amplified, combatRng());
    // 100 × (1 − (−1.0)) = 200 (weakness doubles)
    expect(amplified.finalDamage).toBeCloseTo(200.0, 12);

    const capped = instanceWithD5(0);
    capped.ignoresAttackerPools = false;
    capped.baseDamage = 100;
    capped.pctPool = 1;
    capped.defenderResistance = 5.0; // above cap
    runPipeline(capped, combatRng());
    // 100 × (1 − 0.90) = 10
    expect(capped.finalDamage).toBeCloseTo(10.0, 12);
  });

  it("R-6.6: an instance carries exactly one element and resistance applies only to it", () => {
    const inst = instanceWithD5(0);
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 100;
    inst.pctPool = 1;
    inst.element = "Fire";
    inst.defenderResistance = 0.5; // the pipeline reads the single element's resistance
    runPipeline(inst, combatRng());
    expect(inst.finalDamage).toBeCloseTo(50.0, 12);
  });

  it("R-6.8: damage is carried as float64 and never rounded mid-pipeline", () => {
    const inst = instanceWithD5(0);
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 0.005;
    inst.pctPool = 1;
    inst.defenderDR = 0.8;
    inst.defenderResistance = 0.9;
    runPipeline(inst, combatRng());
    // D5 = 0.005 × 0.2 × 0.1 = 0.0001 -> floored to 1.0; no rounding to int.
    expect(inst.finalDamage).toBeCloseTo(1.0, 12);
  });

  it("R-6.9: overkill is max(0, healthDamage - healthBefore), using the post-shield healthDamage", () => {
    const inst = instanceWithD5(177.606);
    inst.shield = 50;
    inst.healthBefore = 100;
    runPipeline(inst, combatRng());
    // healthDamage = 177.606 − 50 = 127.606; overkill = 127.606 − 100 = 27.606
    expect(inst.healthDamage).toBeCloseTo(127.606, 6);
    expect(inst.overkill).toBeCloseTo(27.606, 6);
  });

  it("R-6.9: overkill is zero when the damage does not exceed health", () => {
    const inst = instanceWithD5(10.0);
    inst.shield = 0;
    inst.healthBefore = 100;
    runPipeline(inst, combatRng());
    expect(inst.overkill).toBe(0);
  });

  it("R-6.10: finalDamage is fully determined by (rng, attackerStats, defenderStats, instanceFlags) — two runs agree", () => {
    const build = () => {
      const inst = instanceWithD5(0);
      inst.ignoresAttackerPools = false;
      inst.baseDamage = 25;
      inst.flatAdds = 5;
      inst.pctPool = 1.3 * 1.2 * 1.15;
      inst.critEligible = true;
      inst.critChance = 0.5;
      inst.critMultiplier = 2.0;
      inst.defenderDR = 0.2;
      inst.defenderResistance = -0.25;
      inst.shockStacks = 1;
      inst.vulnStacks = 2;
      return inst;
    };
    // Same seed -> same crit roll -> same finalDamage. (The roll itself is
    // deterministic; the property asserted is that no other input enters.)
    const a = build();
    runPipeline(a, createRngStreams(42).STREAM_COMBAT);
    const b = build();
    runPipeline(b, createRngStreams(42).STREAM_COMBAT);
    expect(a.finalDamage).toBe(b.finalDamage);
    expect(a.wasCrit).toBe(b.wasCrit);
  });

  it("R-6.10: an ineligible instance's finalDamage is independent of the stream state (no draw)", () => {
    const build = () => {
      const inst = instanceWithD5(10.0);
      inst.shockStacks = 2;
      return inst;
    };
    const a = build();
    runPipeline(a, createRngStreams(1).STREAM_COMBAT);
    const b = build();
    runPipeline(b, createRngStreams(999).STREAM_COMBAT);
    expect(a.finalDamage).toBe(b.finalDamage);
  });

  it("R-6.12: emits DamageDealt with amount = finalDamage and overkill from the apply stage", () => {
    const { events, sink } = captureSink();
    const inst = instanceWithD5(0);
    inst.sourceHandle = 1 as DamageInstance["targetHandle"];
    inst.targetHandle = 2 as DamageInstance["targetHandle"];
    inst.abilityId = "fire-bolt" as NonNullable<DamageInstance["abilityId"]>;
    inst.element = "Fire";
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 100;
    inst.pctPool = 1;
    inst.shield = 20;
    inst.healthBefore = 50;
    inst.tick = 7;
    runPipeline(inst, combatRng(), sink);

    expect(events).toHaveLength(1);
    const event = events[0]!;
    expect(event.kind).toBe("DamageDealt");
    if (event.kind !== "DamageDealt") throw new Error("unreachable");
    const dealt = event as GameEvent<"DamageDealt">;
    expect(dealt.amount).toBeCloseTo(100.0, 12); // finalDamage, not post-shield
    expect(dealt.overkill).toBeCloseTo(30.0, 12); // 80 − 50
    expect(dealt.element).toBe("Fire");
    expect(dealt.tick).toBe(7);
  });

  it("R-6.12: a sourced hit with a null abilityId (an enemy hit) emits one DamageDealt with a null abilityId", () => {
    const { events, sink } = captureSink();
    const inst = instanceWithD5(0);
    inst.sourceHandle = 1 as DamageInstance["targetHandle"];
    inst.targetHandle = 2 as DamageInstance["targetHandle"];
    inst.abilityId = null;
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 40;
    inst.pctPool = 1;
    runPipeline(inst, combatRng(), sink);

    expect(events).toHaveLength(1);
    const event = events[0]!;
    if (event.kind !== "DamageDealt") throw new Error("unreachable");
    const dealt = event as GameEvent<"DamageDealt">;
    expect(dealt.abilityId).toBeNull();
    expect(dealt.amount).toBe(inst.finalDamage);
    expect(inst.finalDamage).toBeGreaterThan(0);
  });

  it("R-6.12: a hazard tick (no sourceHandle) emits no DamageDealt", () => {
    const { events, sink } = captureSink();
    const inst = instanceWithD5(50.0); // ignoresAttackerPools, null source
    runPipeline(inst, combatRng(), sink);
    expect(events).toHaveLength(0);
  });

  it("R-8.7: the amplifier M = 1 + SHOCK_DAMAGE_TAKEN_PCT×shock + VULN_DAMAGE_TAKEN_PCT×vuln", () => {
    // 0.15 and 0.25 are R-8.3/R-8.7's per-stack bonuses.
    expect(incomingMultiplier(0, 0)).toBeCloseTo(1.0, 12);
    expect(incomingMultiplier(1, 0)).toBeCloseTo(1.15, 12);
    expect(incomingMultiplier(0, 2)).toBeCloseTo(1.5, 12);
    expect(incomingMultiplier(3, 3)).toBeCloseTo(2.2, 12); // the stack-cap maximum
  });

  it("R-8.7: the amplifier is applied to the capped, floored value as a distinct stage between steps 5 and 6", () => {
    const inst = instanceWithD5(10.0);
    inst.damageCapPerHit = 4.0; // cap binds to 4
    setStacks(inst, 1, 1); // M = 1.4
    runPipeline(inst, combatRng());
    expect(inst.finalDamage).toBeCloseTo(4.0 * 1.4, 12);
  });

  it("R-6.11: a friendly/self instance deals no damage and emits no DamageDealt", () => {
    const { events, sink } = captureSink();
    const inst = instanceWithD5(0);
    inst.ignoresAttackerPools = false;
    inst.baseDamage = 100;
    inst.pctPool = 1;
    inst.sourceHandle = 1 as DamageInstance["targetHandle"];
    inst.targetHandle = 1 as DamageInstance["targetHandle"]; // self
    inst.abilityId = "self-hit" as NonNullable<DamageInstance["abilityId"]>;
    inst.friendlyFire = true; // the relations layer marked source & target friendly
    runPipeline(inst, combatRng(), sink);
    expect(inst.finalDamage).toBe(0);
    expect(inst.healthDamage).toBe(0);
    expect(events).toHaveLength(0);
  });

  it("R-6.11: a hostile instance is NOT rejected — the guard only fires for friendlyFire", () => {
    const inst = instanceWithD5(100.0);
    inst.friendlyFire = false;
    runPipeline(inst, combatRng());
    expect(inst.finalDamage).toBeCloseTo(100.0, 12);
  });

  it("R-6.13: 5c has no zero-clamp branch — a cap of 0 is uncapped and 0 × M = 0 arithmetically", () => {
    // R-8.11's zero-damage case is reached through the i-frame path (R-12.5,
    // R-7.5), NOT by declaring damageCapPerHit = 0 (which means uncapped). Through
    // the public path the floor raises D5f to MIN_DAMAGE, so the pass-through is
    // asserted here plus the arithmetic identity the rule states.
    const uncapped = instanceWithD5(100.0);
    uncapped.damageCapPerHit = 0;
    setStacks(uncapped, 3, 3); // M = 2.2
    runPipeline(uncapped, combatRng());
    expect(uncapped.finalDamage).toBeCloseTo(100.0 * incomingMultiplier(3, 3), 12);

    // The identity: a value that is 0 stays 0 through the amplifier.
    expect(0 * incomingMultiplier(3, 3)).toBe(0);
  });
});

describe("DamageInstancePool — reset-on-acquire (13 §5.2)", () => {
  it("R-6.1: the pool round-trips — acquire, dirty, release, re-acquire yields a fully reset instance", () => {
    const pool = new DamageInstancePool(4);
    const first = pool.acquire();
    expect(first).not.toBeNull();
    // Dirty every working field a stage could write.
    first!.finalDamage = 999;
    first!.working = 999;
    first!.wasCrit = true;
    first!.absorbed = 5;
    first!.healthDamage = 5;
    first!.overkill = 5;
    first!.applied = true;
    first!.baseDamage = 42;
    pool.release(first!);

    const second = pool.acquire();
    expect(second).not.toBeNull();
    expect(second!.finalDamage).toBe(0);
    expect(second!.working).toBe(0);
    expect(second!.wasCrit).toBe(false);
    expect(second!.absorbed).toBe(0);
    expect(second!.healthDamage).toBe(0);
    expect(second!.overkill).toBe(0);
    expect(second!.applied).toBe(false);
    expect(second!.baseDamage).toBe(0);
  });

  it("R-6.1: exhausting the pool returns null rather than dropping an instance", () => {
    const pool = new DamageInstancePool(1);
    expect(pool.acquire()).not.toBeNull();
    expect(pool.acquire()).toBeNull();
  });

  it("AGENTS.md §4 pool invariant: allocate all, release all, assert live count returns to zero", () => {
    // The non-vacuous invariant `AGENTS.md` §4 requires. The round-trip test
    // above passes even if `release` is neutered (it only checks the reused
    // slot is reset, and a neutered release hands back a *different* reset
    // slot). This test asserts the pool's own bookkeeping: every acquired slot
    // is accounted live, and releasing them all returns the count to its start
    // (0) with no slot lost.
    const capacity = 5;
    const pool = new DamageInstancePool(capacity);
    expect(pool.liveCount).toBe(0);

    const held: DamageInstance[] = [];
    for (let i = 0; i < capacity; i += 1) {
      const instance = pool.acquire();
      expect(instance).not.toBeNull();
      held.push(instance as DamageInstance);
    }
    expect(pool.liveCount).toBe(capacity); // every allocation is live
    expect(pool.acquire()).toBeNull(); // exhausted

    for (const instance of held) pool.release(instance);
    // Requires `release` to return the slot to the free-list — neuter its body
    // and `liveCount` stays at `capacity`, so this fails.
    expect(pool.liveCount).toBe(0);
    // And the released capacity is genuinely reusable: the same number comes back.
    const reacquired: DamageInstance[] = [];
    for (let i = 0; i < capacity; i += 1) reacquired.push(pool.acquire() as DamageInstance);
    expect(pool.liveCount).toBe(capacity);
    // Distinct slots, not one slot handed out repeatedly.
    expect(new Set(reacquired).size).toBe(capacity);
  });
});
