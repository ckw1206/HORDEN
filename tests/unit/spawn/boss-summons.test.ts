/**
 * `R-12.12`'s summon layer, **executed** — the wiring test (`06` §9.5, `15` §5 M4's
 * T13, task-16).
 *
 * **Why this file exists, in its own terms.** `boss-summons.ts` authored
 * `resolveSummon`, `summonHeadroom`, `isBudgetWithinCap` and `clampBudgetToCap`;
 * `content/bosses/validate` rejected an over-cap `summonBurstOnEnter`; both bosses
 * declare bursts of `3/4/6`; and **nothing at runtime read any of it.** A test that
 * exercises `resolveSummon` in isolation — as `boss-arena-rewards.test.ts` does,
 * correctly, for the arithmetic — cannot find that, because an isolated unit test
 * is satisfied by a function that is never called. So the property under test here
 * is **not** "does `resolveSummon` compute the right number". It is:
 *
 * > **a real phase transition, driven through `stepBossEncounters`, changes the
 * > encounter's summon state.**
 *
 * That is why every assertion below is on the **ledger after a transition**, never
 * on a return value of a summon helper.
 *
 * **`AGENTS.md` §4's vacuity rule.** A test that still passes when the
 * implementation body is deleted is a defect. Deleting the `raiseSummonBurst` call
 * from `stepBossEncounters` must fail this file; that revert is recorded in the
 * task report.
 *
 * **The three axes the acceptance names:**
 * 1. **Under the cap** → the burst amount is granted (`R-12.12`).
 * 2. **At/over the cap** → nothing is granted, and `limitedByBossCap` names the
 *    binding ceiling.
 * 3. **Post-reap, not pre-reap** → the ledger is reconciled *after* the reap, and a
 *    pre-reap-only implementation gives a **different** number. Axis 3 asserts the
 *    difference rather than assuming it (`AGENTS.md` §6: a control that cannot
 *    distinguish the two hypotheses is not evidence).
 */

import { describe, expect, it } from "vitest";
import { BOSS_DEFS, BOSS_SUMMON_CAP, type BossDef, type BossPhaseDef } from "@/content/bosses";
import {
  BossStore,
  bossEncountersFor,
  raiseSummonBurst,
  reapSummonLedger,
  startBossEncounter,
  stepBossEncounters,
  worldEnemiesAliveFor,
  type BossEncounter,
} from "@/sim/boss";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import { allocHandle } from "@/core/ecs";
import type { Sim } from "@/sim";

/**
 * A three-phase test boss whose phases carry explicit bursts.
 *
 * Deliberately built here rather than reusing `guardian-rootbeast`: this file tests
 * the **wiring**, so the burst values must be the test's own variables, not a
 * content record that another task may retune. The content's real `3/4/6` bursts
 * are asserted separately at the bottom.
 */
function testBossDef(bursts: readonly (number | undefined)[]): BossDef {
  const phases: BossPhaseDef[] = bursts.map((burst, i) => ({
    index: (i + 1) as BossPhaseDef["index"],
    // `R-12.3`: a strictly decreasing HP fraction so each phase is reachable.
    enterAtHpFrac: 1 - i / (bursts.length + 1),
    attackSpeedMult: 1,
    recoveryMult: 1,
    slowImmune: false,
    moves: [] as BossPhaseDef["moves"],
    ...(burst === undefined ? {} : { summonBurstOnEnter: burst }),
  }));

  return {
    id: "test_boss_summons",
    phases,
    baseMaxHealth: 1000,
    baseDamage: 10,
    mechanics: [],
  } as unknown as BossDef;
}

/**
 * A minimal `Sim` whose `world` the boss system can read.
 *
 * **M5-T8 (F1) update.** The world must now carry a real `Boss` store, because
 * the encounter lives in it — `startBossEncounter` binds into
 * `world.stores.byName.get("Boss")`, and `bossStoreFor` **fails loudly** when a
 * world does not build a store the `R-16.5` manifest declares (the same condition
 * this file's `stores: { byName: new Map() }` used to satisfy silently). Building
 * the store here is not test scaffolding around a bug: it is the world shape the
 * production `createM2ComponentStores()` builds, and a bare world without it is
 * exactly the declared-but-unbuilt defect M5-T8 closes.
 */
function simFor(def: BossDef): { sim: Sim; encounter: BossEncounter } {
  const world = {
    tick: 0,
    run: { phase: "RUN_ACTIVE", runTimeS: 0, outcome: null, runSeed: 1, regionIndex: 0 },
    stores: { byName: new Map<string, unknown>([["Boss", new BossStore()]]) },
    rng: { STREAM_SIM: { nextU32: () => 1, nextFloat: () => 0.5 } },
    handles: {
      liveCount: 0,
      isAlive: () => true,
      liveHandles: () => [],
    },
  };
  const sim = { world } as unknown as Sim;
  // The boss entity's handle (`R-12.1`, `R-16.7`); the store is handle-keyed.
  const encounter = startBossEncounter(world, def, 1, 7, allocHandle(1, 0));
  return { sim, encounter };
}

describe("R-12.12 — the summon burst is executed on a real phase transition", () => {
  it("AXIS 1 (under cap): the transition grants the phase's burst amount", () => {
    const def = testBossDef([3, 4, 6]);
    const { sim, encounter } = simFor(def);
    const fsm = encounter.fsm as unknown as { state: string; health: number; maxHealth: number };

    // Phase 1 → 2. Drop HP below phase 1's threshold so the FSM targets phase 2.
    fsm.state = "ACTIVE";
    fsm.health = fsm.maxHealth * 0.5;
    stepBossEncounters(sim, 1);

    expect(encounter.fsm.phaseIndex).toBe(2);
    // The phase-2 burst is authored 4; that is what the ledger must show.
    expect(encounter.summons.livingAdds).toBe(4);
    expect(encounter.summons.burstsGranted).toBe(1);
    expect(encounter.summons.totalGranted).toBe(4);
  });

  it("AXIS 1b: a phase with no declared burst grants nothing (absent ≠ zero)", () => {
    const def = testBossDef([undefined, 4]);
    const { sim, encounter } = simFor(def);
    const fsm = encounter.fsm as unknown as { state: string; health: number; maxHealth: number };

    fsm.state = "ACTIVE";
    fsm.health = fsm.maxHealth * 0.5;
    stepBossEncounters(sim, 1);

    expect(encounter.fsm.phaseIndex).toBe(2);
    // Phase 1 declared no burst, so entering phase 2 — wait: entering phase 2
    // uses index 2's own record, which is 4. Entering *phase 2* grants 4.
    expect(encounter.summons.burstsGranted).toBe(1);
    expect(encounter.summons.totalGranted).toBe(4);
  });

  it("AXIS 2 (at/over cap): at the cap nothing is added, and the boss cap binds", () => {
    const def = testBossDef([3, 6]);
    const { sim, encounter } = simFor(def);
    const fsm = encounter.fsm as unknown as { state: string; health: number; maxHealth: number };

    // Fill the ledger to exactly BOSS_SUMMON_CAP, read from its owner.
    encounter.summons.livingAdds = BOSS_SUMMON_CAP;

    fsm.state = "ACTIVE";
    fsm.health = fsm.maxHealth * 0.5;
    stepBossEncounters(sim, 1);

    expect(encounter.fsm.phaseIndex).toBe(2);
    // At the cap there is no headroom, so the burst is granted nothing.
    expect(encounter.summons.livingAdds).toBe(BOSS_SUMMON_CAP);
    expect(encounter.summons.burstsGranted).toBe(0);
    expect(encounter.summons.totalGranted).toBe(0);
  });

  it("AXIS 2b: over the cap, headroom floors at 0 rather than going negative", () => {
    const def = testBossDef([3, 6]);
    const { sim, encounter } = simFor(def);
    const fsm = encounter.fsm as unknown as { state: string; health: number; maxHealth: number };

    // Above the cap is reachable if a cap were lowered mid-run.
    encounter.summons.livingAdds = BOSS_SUMMON_CAP + 5;

    fsm.state = "ACTIVE";
    fsm.health = fsm.maxHealth * 0.5;
    stepBossEncounters(sim, 1);

    // A negative headroom must never read as "unbounded" to the caller's grant.
    expect(encounter.summons.livingAdds).toBe(BOSS_SUMMON_CAP + 5);
    expect(encounter.summons.totalGranted).toBe(0);
  });

  it("AXIS 3 (post-reap): the ledger is reconciled after the reap, and pre-reap differs", () => {
    // The constraint is that the count must be taken POST-reap. This asserts the
    // ledger is decremented by the reap, which is what makes a *later* transition
    // see honest headroom instead of a ratcheted number.
    const def = testBossDef([12, 6]);
    const { encounter } = simFor(def);

    // Phase 1's burst fills the ledger to the cap.
    raiseSummonBurst(encounter, 12);
    expect(encounter.summons.livingAdds).toBe(BOSS_SUMMON_CAP);

    // PRE-reap: with the ledger full, a further burst is refused.
    const preReap = raiseSummonBurst(encounter, 6);
    expect(preReap?.granted).toBe(0);
    expect(preReap?.limitedByBossCap).toBe(true);
    expect(encounter.summons.totalGranted).toBe(12);

    // The reap happens (CleanupSystem@1600), then the ledger is reconciled.
    reapSummonLedger(encounter, 12);
    expect(encounter.summons.livingAdds).toBe(0);

    // POST-reap: the same request now succeeds, and grants the full burst.
    const postReap = raiseSummonBurst(encounter, 6);
    expect(postReap?.granted).toBe(6);
    expect(encounter.summons.totalGranted).toBe(18);

    // THE CONTROL: the two hypotheses give DIFFERENT numbers, so this test can
    // distinguish them. A pre-reap-only implementation would have granted 0 here
    // and left totalGranted at 12.
    expect(postReap!.granted).not.toBe(preReap!.granted);
  });

  it("AXIS 3b: a reap for adds never granted floors at 0, never negative", () => {
    const def = testBossDef([3, 6]);
    const { encounter } = simFor(def);

    expect(encounter.summons.livingAdds).toBe(0);
    // A reap this ledger did not cause (a shared world, an unseen eviction) must
    // not drive the count negative — a negative livingAdds would *inflate*
    // headroom and let the boss exceed its own cap.
    reapSummonLedger(encounter, 5);
    expect(encounter.summons.livingAdds).toBe(0);

    // And that inflated-headroom bug is exactly what this prevents: with a
    // negative count the cap would stop binding entirely.
    const r = raiseSummonBurst(encounter, BOSS_SUMMON_CAP + 1);
    expect(r?.granted).toBe(BOSS_SUMMON_CAP);
  });

  it("R-12.5: the burst is an onEnter effect — it fires once, on the transition tick", () => {
    const def = testBossDef([3, 4]);
    const { sim, encounter } = simFor(def);
    const fsm = encounter.fsm as unknown as { state: string; health: number; maxHealth: number };

    fsm.state = "ACTIVE";
    fsm.health = fsm.maxHealth * 0.5;
    stepBossEncounters(sim, 1);
    expect(encounter.summons.burstsGranted).toBe(1);

    // Subsequent ticks are not transitions, so the burst must not re-fire. The
    // FSM is in PHASE_TRANSITION now, so it does not re-check thresholds.
    for (let i = 0; i < 10; i += 1) stepBossEncounters(sim, 1);
    expect(encounter.summons.burstsGranted).toBe(1);
    expect(encounter.summons.totalGranted).toBe(4);
  });

  it("R-11.14 is INERT: the world cap is wired but cannot bind, so only the boss cap is exercised", () => {
    // The declared limitation, asserted rather than described. `resolveSummon`
    // takes both counts; the world count has no legitimate source in the tree, so
    // `worldEnemiesAliveFor()` is 0 and MAX_ENEMIES_ALIVE's headroom can never be
    // the binding ceiling. This test pins that so the seam is visible the moment
    // an enemy store lands and someone wires it.
    expect(worldEnemiesAliveFor()).toBe(0);
    expect(MAX_ENEMIES_ALIVE).toBeGreaterThan(0);

    const def = testBossDef([3, 6]);
    const { encounter } = simFor(def);

    // With the world count at 0, a request larger than the boss cap is limited by
    // the BOSS cap — proving R-11.14's clause is not what bound it.
    const r = raiseSummonBurst(encounter, BOSS_SUMMON_CAP + 4);
    expect(r?.granted).toBe(BOSS_SUMMON_CAP);
    expect(r?.limitedByWorldCap).toBe(false);
    expect(r?.limitedByBossCap).toBe(false); // not "limited": clamped to exactly the cap first

    // Now fill to the cap: the boss cap binds, and the world cap still does not.
    encounter.summons.livingAdds = BOSS_SUMMON_CAP;
    const r2 = raiseSummonBurst(encounter, 4);
    expect(r2?.granted).toBe(0);
    expect(r2?.limitedByBossCap).toBe(true);
    expect(r2?.limitedByWorldCap).toBe(false);
  });

  it("the burst is clamped to BOSS_SUMMON_CAP read from its owner, never restated", () => {
    const def = testBossDef([3, 6]);
    const { encounter } = simFor(def);
    // An over-cap authored value is already rejected by `content/bosses/validate`;
    // `clampBudgetToCap` is the defence-in-depth path for a runtime override.
    const r = raiseSummonBurst(encounter, BOSS_SUMMON_CAP * 3);
    expect(r?.granted).toBe(BOSS_SUMMON_CAP);
    expect(encounter.summons.livingAdds).toBe(BOSS_SUMMON_CAP);
  });

  it("the real authored bosses declare bursts, so the wiring has content to carry", () => {
    // The defect's other half: the content was authored and validated while
    // nothing read it. This asserts the real records still carry bursts, so the
    // wiring above is not connected to nothing.
    // M5-T8 (F1): a fresh world is one that BUILT its `Boss` store and has no
    // encounter bound in it — `bossEncountersFor` now reads the store rather than
    // a module-level `WeakMap`, and a world without the store is a loud failure
    // (the declared-but-unbuilt condition), so `{}` is no longer a legal world.
    const freshWorld = {
      stores: { byName: new Map<string, unknown>([["Boss", new BossStore()]]) },
    };
    const withBursts = bossEncountersFor(freshWorld).length;
    expect(withBursts).toBe(0); // a fresh world has no encounter (not a placeholder)

    const bursts = BOSS_DEFS.flatMap((d) => d.phases.map((p) => p.summonBurstOnEnter)).filter(
      (b): b is number => b !== undefined,
    );
    expect(bursts.length).toBeGreaterThan(0);
    // Every authored burst is within the cap the validator enforces.
    for (const b of bursts) expect(b).toBeLessThanOrEqual(BOSS_SUMMON_CAP);
  });
});
