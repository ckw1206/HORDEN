/**
 * `settle.ts` — the D1/D3/D4/D5 fold + `lastSettledRunId` + the lane-D event
 * value, and the §11.1 anti-double-commit guard. Every assertion cites the
 * doc line it holds the change to; both directions are asserted wherever the
 * behaviour is a guard (duplicate must no-op AND near-duplicate must commit).
 */

import { describe, expect, it } from "vitest";
import { MAP_DEF } from "@/content/maps/verdant_wilds";
import { LANE_D_EVENTS } from "@/core/events";
import { applySettle, LANE_D_NO_TICK } from "@/services/save/settle";
import { clone, deepFreeze, makeProfile, makeResult } from "./fixtures";

describe("applySettle — the first settle, field by field", () => {
  const profile = makeProfile({
    balance: 100,
    ownedCreatureIds: ["emberling"],
    statistics: {
      totalRuns: 3,
      totalKills: 50,
      bossesDefeated: 1,
      stagesCompleted: 0,
      creaturesUnlocked: 1,
      totalPlaytimeS: 600.25,
      bestSurvivalTimeS: 90.5,
      bestRunScore: 400,
      totalEssenceEarned: 120,
    },
  });
  const before = clone(profile);
  const result = deepFreeze(
    makeResult({
      runSeed: 1234,
      outcome: "victory",
      essenceEarned: 40,
      unlocksEarned: ["thornback"],
      totalKills: 25,
      bossesDefeated: 1,
      runTimeS: 120.5,
      survivalSeconds: 120.5,
      score: 500,
    }),
  );
  const outcome = applySettle(profile, result);

  it("D1: essenceBalance += result.essenceEarned (05 §8.2 step 3; R-15.4 01)", () => {
    expect(outcome.doc.currency.essenceBalance).toBe(140);
  });

  it("D3: unlocksEarned merged, sorted, unique (05 §8.2 step 4; 12-save.md)", () => {
    expect(outcome.doc.unlocks.ownedCreatureIds).toEqual(["emberling", "thornback"]);
  });

  it("D4 counters add: totalRuns every outcome 05, totalKills 05, bosses 05", () => {
    expect(outcome.doc.statistics.totalRuns).toBe(4);
    expect(outcome.doc.statistics.totalKills).toBe(75);
    expect(outcome.doc.statistics.bossesDefeated).toBe(2);
  });

  it("D4: creaturesUnlocked DERIVED from merged D3 (05 §11.4; 12-save.md §5.4)", () => {
    expect(outcome.doc.statistics.creaturesUnlocked).toBe(2);
  });

  it("D4: playtime/essence add, maxima take max (05 §11.2)", () => {
    expect(outcome.doc.statistics.totalPlaytimeS).toBe(720.75);
    expect(outcome.doc.statistics.bestSurvivalTimeS).toBe(120.5);
    expect(outcome.doc.statistics.bestRunScore).toBe(500);
    expect(outcome.doc.statistics.totalEssenceEarned).toBe(160);
  });

  it("D4 stagesCompleted stays derived from the D5 set this payload leaves empty (12 §5.4)", () => {
    // A Survival `victory` is not a Classic one: `R-1.11`'s victory clause (a)
    // is a Classic-mode rule, so this payload writes no D5 entry — and the
    // §5.4 load invariant repairs the counter FROM the set, "never the
    // reverse", which is the derivation spelling this fold keeps.
    expect(outcome.doc.progress).toEqual(before.progress);
    expect(outcome.doc.statistics.stagesCompleted).toBe(0);
  });

  it("unwritten domain unchanged: D7 reserved empty (12 §2.7); no retired D2 is written (R-15.15)", () => {
    expect(outcome.doc).not.toHaveProperty("metaUpgrades");
    expect(outcome.doc.achievements).toEqual({});
  });

  it("lastSettledRunId = runSeed, the settle key (12-save.md §11.1; 05)", () => {
    expect(outcome.doc.lastSettledRunId).toBe(1234);
  });

  it("event value: exactly {kind, tick(sentinel), runId, essenceAdded, newBalance} (05; core/events:170; 02 §8.2)", () => {
    expect(outcome.event).toEqual({
      kind: "RunResultCommitted",
      tick: LANE_D_NO_TICK,
      runId: 1234,
      essenceAdded: 40,
      newBalance: 140,
    });
    expect(Object.keys(outcome.event ?? {}).sort()).toEqual([
      "essenceAdded",
      "kind",
      "newBalance",
      "runId",
      "tick",
    ]);
    expect(LANE_D_EVENTS).toContain("RunResultCommitted");
  });

  it("purity: the input profile is byte-for-byte unchanged (payload deep-frozen — no throw)", () => {
    expect(profile).toEqual(before);
  });
});

describe("applySettle — D5 at a Classic victory (12 §2.5; R-1.11(a))", () => {
  it("a Classic victory writes exactly one completed entry; the counter follows the set", () => {
    const profile = makeProfile({ balance: 100 });
    const before = clone(profile);

    const outcome = applySettle(
      profile,
      makeResult({ runSeed: 6001, mode: "classic", outcome: "victory" }),
    );
    const stages = outcome.doc.progress.stages;
    const entry = stages[MAP_DEF.id];

    expect(outcome.doc.lastSettledRunId).toBe(6001); // the fold ran
    expect(Object.keys(stages)).toEqual([MAP_DEF.id]); // exactly one entry
    expect(entry).toEqual({ completed: true });
    // §2.5 keeps `firstCompletedAt` optional and §6.3 gives this pure fold no
    // clock: the key is absent from the record, not present-and-undefined.
    expect(entry !== undefined && "firstCompletedAt" in entry).toBe(false);
    // §5.4 / §2.4: the counter is derived FROM the settled set.
    expect(outcome.doc.statistics.stagesCompleted).toBe(1);
    // Purity: the input keeps its empty D5.
    expect(profile).toEqual(before);
  });

  it("a second Classic victory keeps the completed entry's first values (12 §2.5)", () => {
    const first = { completed: true, firstCompletedAt: 1_700_000_000_000 };
    const profile = makeProfile({ stages: { [MAP_DEF.id]: first } });

    const outcome = applySettle(
      profile,
      makeResult({ runSeed: 6002, mode: "classic", outcome: "victory" }),
    );

    expect(outcome.doc.lastSettledRunId).toBe(6002); // the fold ran again
    expect(outcome.doc.progress.stages).toEqual({ [MAP_DEF.id]: first });
    expect(outcome.doc.statistics.stagesCompleted).toBe(1);
  });

  it("a Classic death or abandoned settle writes no D5 entry (clause (a) is the only writer)", () => {
    for (const outcomeWord of ["failure", "abandoned"] as const) {
      const outcome = applySettle(
        makeProfile(),
        makeResult({ runSeed: 6003, mode: "classic", outcome: outcomeWord }),
      );
      expect(outcome.doc.lastSettledRunId).toBe(6003); // the fold ran
      expect(outcome.doc.progress.stages).toEqual({});
      expect(outcome.doc.statistics.stagesCompleted).toBe(0);
    }
  });
});

describe("applySettle — the §11.1 duplicate guard, both directions", () => {
  it("duplicate settle is a NO-OP that emits nothing (12-save.md)", () => {
    const profile = makeProfile({ balance: 100, lastSettledRunId: 1234 });
    const before = clone(profile);
    const outcome = applySettle(profile, makeResult({ runSeed: 1234, essenceEarned: 999 }));
    expect(outcome.doc).toBe(profile); // untouched — not even copied
    expect(outcome.event).toBeNull(); // "a no-op settle emits nothing"
    expect(profile).toEqual(before);
  });

  it("near-duplicate — one id off — MUST commit (the guard is keyed on runSeed alone)", () => {
    const profile = makeProfile({ balance: 100, lastSettledRunId: 1234 });
    const outcome = applySettle(profile, makeResult({ runSeed: 1235, essenceEarned: 999 }));
    expect(outcome.event).not.toBeNull();
    expect(outcome.doc.currency.essenceBalance).toBe(1099);
    expect(outcome.doc.lastSettledRunId).toBe(1235);
  });

  it("the zero sentinel on a fresh profile never false-positives (12; seeds non-zero 12)", () => {
    const outcome = applySettle(makeProfile({ balance: 0 }), makeResult({ runSeed: 7 }));
    expect(outcome.event).not.toBeNull();
    expect(outcome.doc.lastSettledRunId).toBe(7);
  });

  it("re-settling an OLDER seed after a newer commit is still guarded only by the stored id", () => {
    const first = applySettle(makeProfile(), makeResult({ runSeed: 2000 }));
    const second = applySettle(first.doc, makeResult({ runSeed: 3000 }));
    expect(second.doc.lastSettledRunId).toBe(3000);
    // 12 §11.1 guards the idempotency of THE stored run, not history order:
    // seed 2000 ≠ stored 3000 ⇒ it commits (belt-and-braces key, 05).
    const replay = applySettle(second.doc, makeResult({ runSeed: 2000 }));
    expect(replay.event).not.toBeNull();
    expect(replay.doc.lastSettledRunId).toBe(2000);
  });
});

describe("applySettle — the zero-essence fresh run commits and emits", () => {
  it("a fresh runSeed with essenceEarned 0 folds counters and emits essenceAdded: 0 (guard is id-only, 12; every outcome counts, 05)", () => {
    const profile = makeProfile({ balance: 10 });
    const outcome = applySettle(
      profile,
      makeResult({ runSeed: 555, essenceEarned: 0, totalKills: 3 }),
    );
    expect(outcome.doc.currency.essenceBalance).toBe(10); // unchanged delta
    expect(outcome.doc.statistics.totalRuns).toBe(1); // the run still counted
    expect(outcome.doc.statistics.totalKills).toBe(3);
    expect(outcome.doc.lastSettledRunId).toBe(555);
    expect(outcome.event).not.toBeNull();
    expect(outcome.event?.essenceAdded).toBe(0);
    expect(outcome.event?.newBalance).toBe(10);
  });
});

describe("applySettle — essence arithmetic across settles", () => {
  it("two distinct settles accumulate; the second stored id replays the second run", () => {
    const first = applySettle(
      makeProfile({ balance: 10 }),
      makeResult({ runSeed: 11, essenceEarned: 40 }),
    );
    const second = applySettle(first.doc, makeResult({ runSeed: 22, essenceEarned: 60 }));
    expect(second.doc.currency.essenceBalance).toBe(110);
    expect(second.doc.statistics.totalEssenceEarned).toBe(100);
    expect(second.doc.lastSettledRunId).toBe(22);
    const replay = applySettle(second.doc, makeResult({ runSeed: 22, essenceEarned: 60 }));
    expect(replay.doc).toBe(second.doc); // the SAME doc — no second credit
    expect(replay.event).toBeNull();
  });
});

describe("applySettle — not-tallied payloads never decrement (gap: 05 §11.2 predates the sentinel)", () => {
  it("KILLS_NOT_TALLIED (-1) in totalKills/bossesDefeated contributes nothing (run-result.ts; skip policy; D4 int ≥ 0 12)", () => {
    const profile = makeProfile({ statistics: { totalKills: 9, bossesDefeated: 2 } });
    const outcome = applySettle(
      profile,
      makeResult({ runSeed: 900, totalKills: -1, bossesDefeated: -1 }),
    );
    expect(outcome.doc.statistics.totalKills).toBe(9);
    expect(outcome.doc.statistics.bossesDefeated).toBe(2);
    // The non-tally fields still fold — the run itself counted (05).
    expect(outcome.doc.statistics.totalRuns).toBe(1);
    expect(outcome.doc.statistics.totalEssenceEarned).toBe(40);
  });
});

describe("applySettle — no aliasing between input and output", () => {
  it("mutating the OUTPUT's carried domains cannot reach the input", () => {
    const profile = makeProfile({ balance: 1 });
    const before = clone(profile);
    const outcome = applySettle(profile, makeResult({ runSeed: 4242 }));
    outcome.doc.achievements = { x: true } as typeof outcome.doc.achievements;
    outcome.doc.progress.stages.some_stage = { completed: true };
    expect(profile).toEqual(before);
  });

  it("a Classic victory keeps the entry it completed out of the input (the settled map is a copy)", () => {
    const prior = { completed: true, firstCompletedAt: 1_600_000_000_000 };
    const profile = makeProfile({ stages: { [MAP_DEF.id]: prior } });
    const before = clone(profile);

    const outcome = applySettle(
      profile,
      makeResult({ runSeed: 6004, mode: "classic", outcome: "victory" }),
    );
    const entry = outcome.doc.progress.stages[MAP_DEF.id];
    if (entry !== undefined) entry.completed = false;

    expect(profile).toEqual(before);
  });
});
