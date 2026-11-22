/**
 * A fractional run Essence total never wipes the balance (R-15.4, `DECISIONS.md` D-586).
 * The in-run total may be fractional (R-9.6 converts capped XP at a fractional rate); the
 * settle adds `settledEssence(essenceEarned)` (R-15.4), and the load repair floors a fractional whole-currency
 * field instead of defaulting it to 0 (`12-save.md` §7.3).
 */

import { beforeEach, describe, expect, it } from "vitest";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import type { InputFrame } from "@/core/input";
import { stepSimulation } from "@/sim";
import { PLAYER_LEVEL_CAP, awardXp, buildRunResult, ensureProgression } from "@/sim/progression";
import { SETTLE_EPSILON, settledEssence } from "@/services/save";
import { applySettle } from "@/services/save/settle";
import { readRecord, SAVE_LOCAL_KEY } from "@/services/save/storage";
import {
  validateCurrencyDoc,
  validateStatisticsDoc,
  type SaveValidationOutcome,
} from "@/services/save/validate";
import { defaultProfile } from "@/services/save/defaults";
import {
  drainWriteQueue,
  freshIndexedDb,
  goldenText,
  makeProfile,
  makeResult,
  plant,
  quietService,
} from "../service/env";

function repairsOf<T>(outcome: SaveValidationOutcome<T>): [string, string, unknown][] {
  if (outcome.status !== "repaired") throw new Error(`expected repaired, got ${outcome.status}`);
  return outcome.repairs.map((r) => [r.path, r.action, r.to]);
}

function valueOf<T>(outcome: SaveValidationOutcome<T>): T {
  if (outcome.status === "reject") throw new Error(outcome.reason);
  return outcome.value;
}

describe("applySettle adds floor(essenceEarned) (R-15.4, D-586)", () => {
  it("R-15.4: 10.7 earned on a balance of 5 gives 15, and totalEssenceEarned +10", () => {
    const profile = makeProfile({ balance: 5, statistics: { totalEssenceEarned: 20 } });
    const outcome = applySettle(profile, makeResult({ runSeed: 7001, essenceEarned: 10.7 }));
    expect(outcome.doc.currency.essenceBalance).toBe(15);
    expect(outcome.doc.statistics.totalEssenceEarned).toBe(30);
    expect(outcome.event?.essenceAdded).toBe(10);
    expect(outcome.event?.newBalance).toBe(15);
  });

  it("R-15.4: an integer total settles exactly as before", () => {
    const profile = makeProfile({ balance: 5, statistics: { totalEssenceEarned: 20 } });
    const outcome = applySettle(profile, makeResult({ runSeed: 7002, essenceEarned: 11 }));
    expect(outcome.doc.currency.essenceBalance).toBe(16);
    expect(outcome.doc.statistics.totalEssenceEarned).toBe(31);
    expect(outcome.event?.essenceAdded).toBe(11);
  });
});

describe("settledEssence absorbs float drift and keeps true fractions (R-15.4 SETTLE_EPSILON, D-586)", () => {
  it("R-15.4: ten 1-XP awards at PLAYER_LEVEL_CAP settle as exactly 1 Essence", () => {
    const sim = createRunSim({ ...P1_RUN_SETUP, runSeed: 0x5a2 });
    const run = ensureProgression(sim.world);
    run.level = PLAYER_LEVEL_CAP;
    for (let i = 0; i < 10; i += 1) awardXp(run, 1); // R-9.6: ten awards of 0.1 Essence
    sim.world.run.outcome = "lost";
    const result = buildRunResult({ world: sim.world });
    expect(result.essenceEarned).toBeLessThan(1); // the IEEE sum is 0.9999999999999999
    const profile = makeProfile({ balance: 5, statistics: { totalEssenceEarned: 20 } });
    const outcome = applySettle(profile, result);
    expect(outcome.doc.currency.essenceBalance).toBe(6);
    expect(outcome.doc.statistics.totalEssenceEarned).toBe(21);
  });

  it("R-15.4/R-1.21: a Brutal run's drifted capped-XP Essence settles as the whole number", () => {
    const sim = createRunSim({ ...P1_RUN_SETUP, runSeed: 0x5a3, challengeId: "brutal" });
    const run = ensureProgression(sim.world);
    run.level = PLAYER_LEVEL_CAP;
    for (let i = 0; i < 20; i += 1) awardXp(run, 1); // R-9.6 × R-1.21: twenty awards of 0.1 × 1.5
    sim.world.run.outcome = "lost";
    const result = buildRunResult({ world: sim.world });
    expect(result.essenceEarned).toBeLessThan(3); // the IEEE sum is 2.999999999999999
    expect(result.essenceEarned).toBeGreaterThan(2.99);
    const profile = makeProfile({ balance: 5, statistics: { totalEssenceEarned: 20 } });
    const outcome = applySettle(profile, result);
    expect(outcome.doc.currency.essenceBalance).toBe(8);
    expect(outcome.doc.statistics.totalEssenceEarned).toBe(23);
  });

  it("R-15.4: a true fraction is dropped, never rounded up", () => {
    expect(settledEssence(0.95)).toBe(0);
    expect(settledEssence(742.5)).toBe(742);
    expect(settledEssence(1 - 2 * SETTLE_EPSILON)).toBe(0);
    expect(settledEssence(3)).toBe(3);
  });
});

describe("the load repair floors a fractional whole-currency field (12-save.md §7.3, D-586)", () => {
  it("12-save.md §7.3: essenceBalance 742.5 → 742 with fraction-floored", () => {
    const outcome = validateCurrencyDoc({ essenceBalance: 742.5, goldBalance: 0 });
    expect(repairsOf(outcome)).toStrictEqual([
      ["currency.essenceBalance", "fraction-floored", 742],
    ]);
    expect(valueOf(outcome).essenceBalance).toBe(742);
  });

  it("12-save.md §7.3: goldBalance 3.9 → 3 with fraction-floored", () => {
    const outcome = validateCurrencyDoc({ essenceBalance: 0, goldBalance: 3.9 });
    expect(repairsOf(outcome)).toStrictEqual([["currency.goldBalance", "fraction-floored", 3]]);
  });

  it("12-save.md §7.4: negative, NaN and non-number essence still default as before", () => {
    const cases: [unknown, string][] = [
      [-3, "out-of-range-clamped"],
      [NaN, "non-finite-replaced"],
      ["x", "out-of-grammar-defaulted"],
    ];
    for (const [bad, action] of cases) {
      const outcome = validateCurrencyDoc({ essenceBalance: bad, goldBalance: 0 });
      expect(repairsOf(outcome)).toStrictEqual([["currency.essenceBalance", action, 0]]);
    }
  });

  it("12-save.md §7.3: totalEssenceEarned 10.5 → 10; a non-currency counter 2.5 still defaults", () => {
    const stats = { ...defaultProfile().statistics, totalEssenceEarned: 10.5, totalRuns: 2.5 };
    const repairs = repairsOf(validateStatisticsDoc(stats));
    expect(repairs).toContainEqual(["statistics.totalEssenceEarned", "fraction-floored", 10]);
    expect(repairs).toContainEqual(["statistics.totalRuns", "out-of-grammar-defaulted", 0]);
  });
});

describe("end to end: a capped-XP run settles, saves and reloads without losing Essence (R-9.6, R-15.4)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-15.4: the balance after the reload is the balance before plus floor(earned), not 0", async () => {
    const sim = createRunSim({ ...P1_RUN_SETUP, runSeed: 0x5a1 });
    const frame: InputFrame = {
      move: { x: 0, y: 0 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq: 0,
    };
    for (let t = 0; t < 30; t += 1) stepSimulation(sim, 1, { ...frame, seq: t });
    const run = ensureProgression(sim.world);
    run.level = PLAYER_LEVEL_CAP;
    awardXp(run, 17); // R-9.6: 17 × XP_ORB_VALUE_TO_ESSENCE, a fractional Essence
    sim.world.run.outcome = "lost";
    const result = buildRunResult({ world: sim.world });
    expect(Number.isInteger(result.essenceEarned)).toBe(false);
    expect(result.essenceEarned).toBeGreaterThan(1);

    await plant("profile", SAVE_LOCAL_KEY, goldenText());
    const service = quietService();
    await service.load();
    const before = service.peekProfile()!.currency.essenceBalance;
    const totalBefore = service.peekProfile()!.statistics.totalEssenceEarned;
    expect(before).toBeGreaterThan(0);
    await service.settleRun(result);
    await drainWriteQueue();

    // The settle half: the stored record already holds whole Essence, before any load repair.
    const expected = before + Math.floor(result.essenceEarned);
    const stored = JSON.parse((await readRecord("profile", SAVE_LOCAL_KEY))!) as {
      payload: { currency: { essenceBalance: number }; statistics: { totalEssenceEarned: number } };
    };
    expect(Number.isInteger(stored.payload.currency.essenceBalance)).toBe(true);
    expect(stored.payload.currency.essenceBalance).toBe(expected);
    expect(stored.payload.statistics.totalEssenceEarned).toBe(
      totalBefore + Math.floor(result.essenceEarned),
    );

    const reloaded = quietService();
    const reload = await reloaded.load();
    expect(reload.load.class).toBe("loaded"); // no repair ran on the reload
    const after = reloaded.peekProfile()!.currency.essenceBalance;
    expect(after).toBe(expected);
    expect(after).not.toBe(0);
  });
});
