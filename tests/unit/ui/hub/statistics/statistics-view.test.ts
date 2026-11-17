/**
 * The Statistics view-model (`08` §4.4, `R-15.1`): exactly nine rows, one per
 * `StatisticsReadModel` key, and `hh:mm:ss` for the two times. Each expectation is a literal
 * value, so an implementation that drops a row or mis-formats a time fails.
 */
import { describe, expect, it } from "vitest";
import type { StatisticsReadModel } from "@/core/contracts";
import { buildStatisticsRows, formatDurationHms } from "@/ui/hub/statistics";

const FRESH: StatisticsReadModel = {
  totalRuns: 0,
  totalKills: 0,
  bossesDefeated: 0,
  stagesCompleted: 0,
  creaturesUnlocked: 0,
  totalPlaytimeS: 0,
  bestSurvivalTimeS: 0,
  bestRunScore: 0,
  totalEssenceEarned: 0,
};

const SAMPLE: StatisticsReadModel = {
  totalRuns: 12,
  totalKills: 1480,
  bossesDefeated: 3,
  stagesCompleted: 7,
  creaturesUnlocked: 2,
  totalPlaytimeS: 3725,
  bestSurvivalTimeS: 61,
  bestRunScore: 9120,
  totalEssenceEarned: 642,
};

describe("08 §4.4 the Statistics view-model shows exactly the nine R-15.1 rows", () => {
  it("builds nine rows, one per StatisticsReadModel key, in table order", () => {
    const rows = buildStatisticsRows(SAMPLE);
    expect(rows.map((row) => row.key)).toEqual([
      "totalRuns",
      "totalKills",
      "bossesDefeated",
      "stagesCompleted",
      "creaturesUnlocked",
      "totalPlaytimeS",
      "bestSurvivalTimeS",
      "bestRunScore",
      "totalEssenceEarned",
    ]);
    expect(rows).toHaveLength(Object.keys(FRESH).length);
  });

  it("uses the 08 §4.4 labels verbatim", () => {
    expect(buildStatisticsRows(SAMPLE).map((row) => row.label)).toEqual([
      "Total runs",
      "Total kills",
      "Bosses defeated",
      "Stages completed",
      "Creatures unlocked",
      "Total playtime",
      "Best survival time",
      "Best run score",
      "Total Essence earned",
    ]);
  });

  it("shows integer counters as integers, grouped by the locale, and never rounds them", () => {
    const values = Object.fromEntries(
      buildStatisticsRows(SAMPLE).map((row) => [row.key, row.value]),
    );
    expect(values["totalRuns"]).toBe("12");
    expect(values["totalKills"]).toBe("1,480");
    expect(values["bestRunScore"]).toBe("9,120");
    expect(values["totalEssenceEarned"]).toBe("642");
    expect(values["creaturesUnlocked"]).toBe("2 / 3");
  });

  it("takes N of n / N from the creature total it is given", () => {
    const rows = buildStatisticsRows(SAMPLE, "en-US", 12);
    expect(rows.find((row) => row.key === "creaturesUnlocked")?.value).toBe("2 / 12");
  });

  it("shows zeros on a fresh profile, with 00:00:00 for the two times", () => {
    const values = Object.fromEntries(
      buildStatisticsRows(FRESH).map((row) => [row.key, row.value]),
    );
    expect(values).toEqual({
      totalRuns: "0",
      totalKills: "0",
      bossesDefeated: "0",
      stagesCompleted: "0",
      creaturesUnlocked: "0 / 3",
      totalPlaytimeS: "00:00:00",
      bestSurvivalTimeS: "00:00:00",
      bestRunScore: "0",
      totalEssenceEarned: "0",
    });
  });
});

describe("08 §4.4 time values format as hh:mm:ss", () => {
  it("formats under one hour with zero-padded minutes and seconds", () => {
    expect(formatDurationHms(61)).toBe("00:01:01");
    expect(formatDurationHms(59)).toBe("00:00:59");
  });

  it("formats past one hour, carrying minutes and seconds correctly", () => {
    expect(formatDurationHms(3725)).toBe("01:02:05");
    expect(formatDurationHms(3600)).toBe("01:00:00");
    expect(formatDurationHms(7199)).toBe("01:59:59");
  });

  it("keeps counting hours past 23 and past 99", () => {
    expect(formatDurationHms(25 * 3600)).toBe("25:00:00");
    expect(formatDurationHms(100 * 3600 + 1)).toBe("100:00:01");
  });

  it("drops a fraction of a second", () => {
    expect(formatDurationHms(61.9)).toBe("00:01:01");
  });

  it("renders the playtime and best survival rows through the same format", () => {
    const values = Object.fromEntries(
      buildStatisticsRows(SAMPLE).map((row) => [row.key, row.value]),
    );
    expect(values["totalPlaytimeS"]).toBe("01:02:05");
    expect(values["bestSurvivalTimeS"]).toBe("00:01:01");
  });
});
