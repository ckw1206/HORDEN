/**
 * `stats.ts` — the nine-counter fold, per 05 §11.2 (`05-progression-meta.md:
 * 774-782`): counters ADD, maxima MAX, and the two derived counters read the
 * durable domains instead of accumulating (05 §11.4 `:804`; `12-save.md:115`
 * "recomputed … never accumulated independently"; `:125`/`:550` "repairs the
 * counter from the set, never the reverse"). Float fields are float-exact
 * (`12-save.md:110-111`). Discriminating pairs: the SAME small second run must
 * move every counter and move NO maximum downward — one assertion set, both
 * directions.
 */

import { describe, expect, it } from "vitest";
import { countCompletedStages, foldStatistics } from "@/services/save/stats";
import { defaultProfile } from "@/services/save/defaults";
import { clone, makeProfile, makeResult } from "./fixtures";

const baseStats = () => defaultProfile().statistics;

describe("foldStatistics — every counter ADDS (05 §11.2 :774-:782)", () => {
  it("counters accumulate field by field", () => {
    const current = {
      ...baseStats(),
      totalRuns: 2,
      totalKills: 5,
      bossesDefeated: 1,
      totalPlaytimeS: 10,
      totalEssenceEarned: 7,
    };
    const folded = foldStatistics(
      current,
      makeResult({ totalKills: 4, bossesDefeated: 1, runTimeS: 3, essenceEarned: 2 }),
      ["emberling"],
      {},
    );
    expect(folded.totalRuns).toBe(3); // +1 every settle, every outcome (05:774; abandoned counts, 05:369)
    expect(folded.totalKills).toBe(9); // 05:775
    expect(folded.bossesDefeated).toBe(2); // 05:776
    expect(folded.totalPlaytimeS).toBe(13); // 05:779
    expect(folded.totalEssenceEarned).toBe(9); // 05:782
  });

  it("a WORSE run still adds to every counter (counter direction, forced)", () => {
    const current = {
      ...baseStats(),
      totalRuns: 5,
      totalKills: 100,
      totalPlaytimeS: 50,
      totalEssenceEarned: 50,
    };
    const folded = foldStatistics(
      current,
      makeResult({ totalKills: 1, runTimeS: 0.5, essenceEarned: 1 }),
      ["emberling"],
      {},
    );
    expect(folded.totalRuns).toBe(6);
    expect(folded.totalKills).toBe(101);
    expect(folded.totalPlaytimeS).toBe(50.5);
    expect(folded.totalEssenceEarned).toBe(51);
  });
});

describe("foldStatistics — the maxima NEVER regress (05 §11.2 :780-:781)", () => {
  it("a worse run keeps the stored best (max direction, forced)", () => {
    const current = { ...baseStats(), bestSurvivalTimeS: 500, bestRunScore: 9999 };
    const folded = foldStatistics(
      current,
      makeResult({ survivalSeconds: 10, score: 5 }),
      ["emberling"],
      {},
    );
    expect(folded.bestSurvivalTimeS).toBe(500);
    expect(folded.bestRunScore).toBe(9999);
  });

  it("a better run takes the new best", () => {
    const current = { ...baseStats(), bestSurvivalTimeS: 500, bestRunScore: 9999 };
    const folded = foldStatistics(
      current,
      makeResult({ survivalSeconds: 500.5, score: 10_000 }),
      ["emberling"],
      {},
    );
    expect(folded.bestSurvivalTimeS).toBe(500.5);
    expect(folded.bestRunScore).toBe(10_000);
  });

  it("a Classic score of 0 cannot lower a stored best (R-1.13 via 05 :781)", () => {
    const current = { ...baseStats(), bestRunScore: 300 };
    const folded = foldStatistics(current, makeResult({ score: 0 }), ["emberling"], {});
    expect(folded.bestRunScore).toBe(300);
  });
});

describe("foldStatistics — float fields are float-exact (12-save.md:110-111)", () => {
  it("fractional seconds add without rounding or coercion", () => {
    const current = { ...baseStats(), totalPlaytimeS: 0.5, bestSurvivalTimeS: 0.25 };
    const folded = foldStatistics(
      current,
      makeResult({ runTimeS: 0.25, survivalSeconds: 0.75 }),
      ["emberling"],
      {},
    );
    expect(folded.totalPlaytimeS).toBe(0.75); // 0.5 + 0.25 — exact IEEE, no rounding step
    expect(folded.bestSurvivalTimeS).toBe(0.75);
  });
});

describe("foldStatistics — derived counters read the durable domains (never accumulate)", () => {
  it("creaturesUnlocked = |merged D3|, overriding an independently-drifted value (05 §11.4 :804; 12:97/:109/:115/:549 — resolves Q-5.H)", () => {
    const drifted = { ...baseStats(), creaturesUnlocked: 99 };
    const folded = foldStatistics(
      drifted,
      makeResult({ unlocksEarned: ["a", "b"] }),
      ["a", "b", "emberling"],
      {},
    );
    expect(folded.creaturesUnlocked).toBe(3); // the SET size — not 99 + 2
  });

  it("stagesCompleted = the D5 completed-count, whatever the incoming counter said (12:125/:550)", () => {
    const drifted = { ...baseStats(), stagesCompleted: 7 };
    const stages = {
      stage_done: { completed: true },
      stage_pending: { completed: false },
    };
    expect(countCompletedStages(stages)).toBe(1); // the 12-save.md:125 definition itself
    expect(countCompletedStages({})).toBe(0); // the MVP default
    expect(foldStatistics(drifted, makeResult(), ["emberling"], stages).stagesCompleted).toBe(1);
  });

  it("with the D5 entry present, victory and failure settle to the same derived count — the count comes from the SET (12:550 'never the reverse')", () => {
    const stages = { stage_done: { completed: true } };
    const win = foldStatistics(
      baseStats(),
      makeResult({ outcome: "victory" }),
      ["emberling"],
      stages,
    );
    const loss = foldStatistics(
      baseStats(),
      makeResult({ outcome: "failure" }),
      ["emberling"],
      stages,
    );
    expect(win.stagesCompleted).toBe(1);
    expect(loss.stagesCompleted).toBe(1);
  });
});

describe("foldStatistics — the not-tallied sentinel contributes nothing (recorded gap; run-result.ts:359-363/:383)", () => {
  it("KILLS_NOT_TALLIED never decrements a durable counter (12:106-107 int ≥ 0)", () => {
    const current = { ...baseStats(), totalKills: 4, bossesDefeated: 3 };
    const folded = foldStatistics(
      current,
      makeResult({ totalKills: -1, bossesDefeated: -1 }),
      ["emberling"],
      {},
    );
    expect(folded.totalKills).toBe(4);
    expect(folded.bossesDefeated).toBe(3);
    expect(folded.totalRuns).toBe(1); // the run itself still counts (05:774)
  });
});

describe("foldStatistics — purity", () => {
  it("inputs are unchanged; the result is a fresh object", () => {
    const profile = makeProfile({ balance: 3, statistics: { totalRuns: 1 } });
    const result = makeResult({ runSeed: 77 });
    const profileBefore = clone(profile);
    const resultBefore = clone(result);
    const folded = foldStatistics(
      profile.statistics,
      result,
      profile.unlocks.ownedCreatureIds,
      profile.progress.stages,
    );
    expect(profile).toEqual(profileBefore);
    expect(result).toEqual(resultBefore);
    expect(folded).not.toBe(profile.statistics);
    expect(folded.totalRuns).toBe(2);
  });
});
