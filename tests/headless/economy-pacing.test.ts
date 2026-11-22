/**
 * P3 L-J: Essence economy pacing, observed from seeded whole runs of the play bot
 * (`tests/harness/play-bot`) on real content (`01` R-15.3-R-15.6, R-15.10, R-15.12, R-9.1).
 *
 * Hard assertions are the ledger invariants on every outcome. Pace is an observation: the
 * distribution and the pacing verdict are written to `artifacts/playtest/P3-economy.json` and
 * printed, and are not asserted (a bot measures pace, not feel), except R-22.22's tree band and
 * R-23.21's runs-to-max band, read over at least `ECONOMY_MIN_VICTORIES` victories (R-23.34).
 *
 * The pacing target (`DECISIONS.md` D-307): a class's first tree point (R-22.14) is affordable
 * after one median failed Normal region-1 run.
 */

import { mkdirSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import {
  ECONOMY_MIN_VICTORIES,
  GOLD_ROUND_BASE,
  GOLD_ROUND_STEP,
  GOLD_RUNS_TO_MAX_MAX,
  GOLD_RUNS_TO_MAX_MIN,
} from "@/content/gear";
import { SKILL_TREE_DEFS, TREE_RUNS_TO_CAP_MAX, TREE_RUNS_TO_CAP_MIN } from "@/content/skill-trees";
import { stepSimulation } from "@/sim";
import { ESSENCE_SOURCES, essenceFor, type EssenceSource, type RunResult } from "@/sim/progression";
import { endRunManually } from "@/sim/systems/run-termination-system";
import { midBuildFor } from "../harness/mid-build";
import { PlayBot, driveRun } from "../harness/play-bot";
import { cheapestNextFillCost, lowestFoundFill } from "../harness/tree-fill";
import { expectedUpgradeGold } from "../harness/upgrade-gold";

const SEEDS = Number(process.env.ECONOMY_SEEDS ?? 10);
/**
 * Seeds 1 to this of the full Classic bot run with the mid build (`tests/harness/mid-build.ts`),
 * whose victories R-22.22 and R-23.21 measure (D-582, D-569): sized so the victories number at
 * least `ECONOMY_MIN_VICTORIES` (R-23.34) at the mid build's win rate and their median is stable.
 * The other scenarios keep {@link SEEDS} and play without a build.
 */
const FULL_SEEDS = Number(process.env.ECONOMY_FULL_SEEDS ?? 80);
const CLASSIC_FULL_CAP_TICKS = 50_000;
const IDLE_CAP_TICKS = 20_000;
const SURVIVAL_CAP_TICKS = 24_000;
/** The early-quit variant stops the bot here: well inside region 1, before its wave rounds finish. */
const EARLY_STOP_TICKS = 3_000;
/** Ticks allowed for the termination step to latch a manual end. */
const ABANDON_SETTLE_TICKS = 200;
/**
 * R-22.14's price of a class's first point, `TREE_COST_BASE` at `n = 0`, kept as the literal
 * expectation. The pacing target anchors on it, so the anchor test holds every class's cheapest
 * first point, as the allocation path prices it, to this literal before any run spends a tick.
 */
const FIRST_POINT_PRICE = 30;
/** Each class's cheapest first point, replayed through `checkAllocate` — the check the allocation path charges with. */
const PRICES: Readonly<Record<string, number>> = Object.fromEntries(
  SKILL_TREE_DEFS.map((def) => [def.classId, cheapestNextFillCost(def, 1)]),
);
const CHEAPEST_PRICE = Math.min(...Object.values(PRICES));
/** `R-23.21` — the expected gold to raise one Ultimate from +0 to its maximum under `R-23.24`'s odds. */
const ULTIMATE_MAX_GOLD = expectedUpgradeGold("ultimate");

type Scenario =
  | "classic-r1-bot"
  | "classic-early-bot"
  | "classic-idle"
  | "classic-full-bot"
  | "survival-bot"
  | "survival-idle";

interface Sample {
  readonly scenario: Scenario;
  readonly seed: number;
  readonly outcome: string;
  /** How the run ended: the player died, won, or the bot's stop point or cap was reached. */
  readonly endedBy: "death" | "victory" | "stopped";
  readonly ticks: number;
  readonly regionAtEnd: number;
  readonly essence: number;
  /** `R-23.14` — gold the run collected, from the frozen run loot ledger. */
  readonly gold: number;
  /** `R-23.14` — items the run collected. */
  readonly items: number;
  readonly bySource: RunResult["essenceBySource"];
  readonly regionsCleared: number;
  readonly score: number;
  /** Essence banked before the manual end was requested, when the run was abandoned. */
  readonly bankedBeforeAbandon: number | null;
  /** The per-source ledger at that same instant, for attributing what settled after it. */
  readonly bankedLedger: Readonly<Record<EssenceSource, number>> | null;
}

function bySourceTotal(s: RunResult["essenceBySource"]): number {
  return (
    s.kill +
    s.elite +
    s.boss +
    s.regionClear +
    s.skip +
    s.xpCap +
    s.runComplete +
    s.survivalScore +
    s.roundEvent
  );
}

function runOne(scenario: Scenario, seed: number): Sample {
  const survival = scenario.startsWith("survival");
  const idle = scenario.endsWith("idle");
  const sim = createRunSim(
    {
      runSeed: seed,
      mode: survival ? "survival" : "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    },
    undefined,
    undefined,
    scenario === "classic-full-bot" ? midBuildFor("emberling") : {},
  );
  const bot = new PlayBot(sim, loadRunContent(), "normal");
  const w = sim.world;
  const stopAtRegion1End = scenario === "classic-r1-bot";
  let cap = IDLE_CAP_TICKS;
  if (survival) cap = SURVIVAL_CAP_TICKS;
  else if (scenario === "classic-full-bot" || stopAtRegion1End) cap = CLASSIC_FULL_CAP_TICKS;
  const out = driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), {
    maxTicks: cap,
    ...(idle ? { emptyInput: true } : {}),
    onTick: () =>
      (stopAtRegion1End && w.stage.regionIndex >= 2) ||
      (scenario === "classic-early-bot" && w.tick >= EARLY_STOP_TICKS),
  });
  let bankedBeforeAbandon: number | null = null;
  let bankedLedger: Record<EssenceSource, number> | null = null;
  let endedBy: Sample["endedBy"] = "death";
  if (!out.ended) {
    bankedBeforeAbandon = w.progression.essenceEarned;
    bankedLedger = {
      kill: essenceFor(w.progression, "kill"),
      elite: essenceFor(w.progression, "elite"),
      boss: essenceFor(w.progression, "boss"),
      regionClear: essenceFor(w.progression, "regionClear"),
      skip: essenceFor(w.progression, "skip"),
      xpCap: essenceFor(w.progression, "xpCap"),
      runComplete: essenceFor(w.progression, "runComplete"),
      survivalScore: essenceFor(w.progression, "survivalScore"),
      roundEvent: essenceFor(w.progression, "roundEvent"),
    };
    endRunManually(sim.terminationScratch);
    for (let i = 0; i < ABANDON_SETTLE_TICKS && !sim.terminationScratch.ended; i += 1) {
      stepSimulation(sim, 1, bot.frame(w.tick));
      // A region clear queues a forced level-up (R-1.10); termination is frozen while it is
      // open (R-14.3), so it is answered here exactly as `driveRun` answers one.
      bot.answerChoice();
    }
    endedBy = "stopped";
  }
  const result = sim.terminationScratch.result as RunResult | null;
  expect(result, `${scenario} seed ${seed}: no result latched`).not.toBeNull();
  if (result!.outcome === "victory") endedBy = "victory";
  return {
    scenario,
    seed,
    outcome: result!.outcome,
    endedBy,
    ticks: w.tick,
    regionAtEnd: w.stage.regionIndex,
    essence: result!.essenceEarned,
    gold: result!.loot.gold,
    items: result!.loot.items.length,
    bySource: result!.essenceBySource,
    regionsCleared: result!.regionsCleared,
    score: result!.score,
    bankedBeforeAbandon,
    bankedLedger,
  };
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo);
}

function distribution(samples: readonly Sample[]) {
  const e = samples.map((s) => s.essence).sort((a, b) => a - b);
  const median = quantile(e, 0.5);
  const p10 = quantile(e, 0.1);
  let runsUntilBankReaches: number | null = null;
  let sum = 0;
  for (let i = 0; i < samples.length && runsUntilBankReaches === null; i += 1) {
    sum += samples[i]!.essence;
    if (sum >= CHEAPEST_PRICE) runsUntilBankReaches = i + 1;
  }
  return {
    n: e.length,
    min: e[0] ?? 0,
    p10,
    median,
    p90: quantile(e, 0.9),
    max: e[e.length - 1] ?? 0,
    mean: e.length === 0 ? 0 : e.reduce((a, b) => a + b, 0) / e.length,
    /** `R-23.21` — the gold per run, for the runs-to-max check. */
    goldMedian: quantile(
      samples.map((s) => s.gold).sort((a, b) => a - b),
      0.5,
    ),
    goldP90: quantile(
      samples.map((s) => s.gold).sort((a, b) => a - b),
      0.9,
    ),
    itemsMedian: quantile(
      samples.map((s) => s.items).sort((a, b) => a - b),
      0.5,
    ),
    deaths: samples.filter((s) => s.endedBy === "death").length,
    victories: samples.filter((s) => s.endedBy === "victory").length,
    medianTicks: quantile(
      samples.map((s) => s.ticks).sort((a, b) => a - b),
      0.5,
    ),
    /** Runs at the median (and at p10) amount needed to afford the first tree point (R-22.14). */
    runsToFirstPurchaseAtMedian: median > 0 ? Math.ceil(CHEAPEST_PRICE / median) : null,
    runsToFirstPurchaseAtP10: p10 > 0 ? Math.ceil(CHEAPEST_PRICE / p10) : null,
    /** Runs in seed order until the running bank first reaches the cheapest price. */
    runsUntilBankReaches,
  };
}

// Each test's timeout: about 3 times the 553.8 s the CI unit job measured for the whole file
// (533.8 s of it in the first test, which plays every run), scaled by this file's darwin arm64
// duration against the measured build's (265.8 s against 190 s, both beside other bot files, a
// ratio of 1.40; the full runs are now 80 mid-build runs): 553.8 × 1.40 × 3 ≈ 2,326 s.
describe("P3 economy pacing (bot, Normal)", { timeout: 2_326_000 }, () => {
  const seeds = Array.from({ length: SEEDS }, (_, i) => i + 1);
  const fullSeeds = Array.from({ length: FULL_SEEDS }, (_, i) => i + 1);
  const samples: Record<Scenario, Sample[]> = {
    "classic-r1-bot": [],
    "classic-early-bot": [],
    "classic-idle": [],
    "classic-full-bot": [],
    "survival-bot": [],
    "survival-idle": [],
  };

  it("R-22.14 anchor (D-307): every class's first tree point costs this report's literal", () => {
    // The pacing target reads through `checkAllocate`; this assertion fails when the pricing
    // changes, before a single run tick is spent.
    expect(Object.keys(PRICES).sort()).toEqual(["archer", "mage", "warrior"]);
    for (const price of Object.values(PRICES)) expect(price).toBe(FIRST_POINT_PRICE);
    expect(CHEAPEST_PRICE).toBe(FIRST_POINT_PRICE);
  });

  it("R-15.4: every outcome's ledger sums to essenceEarned, over every scenario and seed", () => {
    for (const scenario of Object.keys(samples) as Scenario[]) {
      for (const seed of scenario === "classic-full-bot" ? fullSeeds : seeds) {
        const s = runOne(scenario, seed);
        samples[scenario].push(s);
        expect(bySourceTotal(s.bySource), `${scenario}#${seed} Σ essenceBySource`).toBe(s.essence);
      }
    }
    expect(samples["classic-r1-bot"]).toHaveLength(SEEDS);
  });

  it("R-15.10: an abandoned run keeps its banked Essence and forfeits only the completion bonus", () => {
    const stopped = [
      ...samples["classic-r1-bot"],
      ...samples["classic-early-bot"],
      ...samples["classic-full-bot"],
      ...samples["survival-bot"],
      ...samples["classic-idle"],
      ...samples["survival-idle"],
    ].filter((s) => s.bankedBeforeAbandon !== null);
    expect(stopped.length).toBeGreaterThan(0);
    for (const s of stopped) {
      expect(s.bySource.runComplete, `${s.scenario}#${s.seed} completion bonus`).toBe(0);
      // R-15.10: the bank never shrinks. From the stop request until the manual
      // end latches the run keeps simulating, and what combat banks in that tail
      // stays banked ("kills already banked stay"), in either mode.
      const after = (src: EssenceSource) => s.bySource[src] - s.bankedLedger![src];
      for (const src of ESSENCE_SOURCES) {
        expect(
          after(src),
          `${s.scenario}#${s.seed}: ${src} Essence after the stop request`,
        ).toBeGreaterThanOrEqual(0);
      }
      if (s.scenario.startsWith("classic")) {
        // Everything earned since the stop request is in-run combat banks: nothing
        // may appear in the region-clear or completion slots (R-15.10).
        expect(after("regionClear"), `${s.scenario}#${s.seed} region clear`).toBe(0);
        expect(s.essence - s.bankedBeforeAbandon!, `${s.scenario}#${s.seed}`).toBe(
          after("kill") +
            after("elite") +
            after("boss") +
            after("skip") +
            after("xpCap") +
            after("roundEvent"),
        );
      } else {
        // Survival banks the scoreboard Essence at run end only (R-15.6), so it is
        // empty at the stop request; its value at settle is asserted equal to
        // `floor(score / 100)` in the R-15.12/R-15.6 test over these same samples.
        expect(s.bankedLedger!.survivalScore, `${s.scenario}#${s.seed}`).toBe(0);
        // Everything earned since the stop request is the scoreboard settlement
        // plus in-run combat banks — nothing may appear in the region-clear or
        // completion slots (R-15.12, R-15.10).
        expect(s.essence - s.bankedBeforeAbandon!, `${s.scenario}#${s.seed}`).toBe(
          s.bySource.survivalScore +
            after("kill") +
            after("elite") +
            after("boss") +
            after("skip") +
            after("xpCap") +
            after("roundEvent"),
        );
      }
    }
  });

  it("R-15.12/R-15.6: Survival pays no region or completion Essence, and floor(score / 100) at the end", () => {
    for (const s of [...samples["survival-bot"], ...samples["survival-idle"]]) {
      expect(s.bySource.regionClear, `${s.scenario}#${s.seed}`).toBe(0);
      expect(s.bySource.runComplete, `${s.scenario}#${s.seed}`).toBe(0);
      expect(s.regionsCleared).toBe(0);
      expect(s.bySource.survivalScore, `${s.scenario}#${s.seed}`).toBe(Math.floor(s.score / 100));
    }
  });

  it("R-15.3/R-1.10: Classic pays region-clear and completion Essence only where earned", () => {
    for (const s of samples["classic-r1-bot"]) {
      expect(s.bySource.survivalScore).toBe(0);
      expect(s.bySource.runComplete).toBe(0);
      if (s.regionAtEnd >= 2)
        expect(s.bySource.regionClear, `#${s.seed}`).toBeGreaterThanOrEqual(20);
    }
    for (const s of samples["classic-full-bot"]) {
      expect(s.bySource.survivalScore).toBe(0);
      if (s.endedBy === "victory") expect(s.bySource.runComplete).toBe(50 * s.regionsCleared);
      else expect(s.bySource.runComplete).toBe(0);
    }
  });

  it("R-23.14/R-23.18: every run's ledger gold is a whole number, and a cleared round paid its gold", () => {
    for (const scenario of Object.keys(samples) as Scenario[]) {
      for (const s of samples[scenario]) {
        expect(Number.isInteger(s.gold), `${scenario}#${s.seed} gold`).toBe(true);
        expect(s.gold).toBeGreaterThanOrEqual(0);
      }
    }
    for (const s of samples["classic-r1-bot"]) {
      if (s.regionAtEnd >= 2) {
        expect(
          s.gold,
          `#${s.seed}: a cleared round pays GOLD_ROUND_BASE + GOLD_ROUND_STEP`,
        ).toBeGreaterThanOrEqual(GOLD_ROUND_BASE + GOLD_ROUND_STEP);
      }
    }
  });

  it("control: an emptied input stream banks less than the bot (the bot's input matters)", () => {
    const med = (xs: Sample[]) => distribution(xs).median;
    expect(med(samples["classic-idle"])).toBeLessThan(med(samples["classic-r1-bot"]));
    expect(med(samples["survival-idle"])).toBeLessThan(med(samples["survival-bot"]));
  });

  it("is deterministic: one seed repeated gives the same Essence split", () => {
    const again = runOne("classic-r1-bot", 1);
    expect(again.bySource).toEqual(samples["classic-r1-bot"][0]!.bySource);
    expect(again.ticks).toBe(samples["classic-r1-bot"][0]!.ticks);
  });

  it("reports the distribution and the pacing verdict, and holds R-22.22's and R-23.21's bands over at least R-23.34's victories", () => {
    const dist = Object.fromEntries(
      (Object.keys(samples) as Scenario[]).map((k) => [k, distribution(samples[k])]),
    );
    const failedR1 = distribution(samples["classic-r1-bot"]);
    const idleFail = distribution(samples["classic-idle"]);
    const earlyFail = distribution(samples["classic-early-bot"]);
    const verdict = {
      target:
        "a class's first tree point (R-22.14) is affordable after one median failed Normal region-1 run",
      cheapestPrice: CHEAPEST_PRICE,
      prices: PRICES,
      botRegion1EndOrDeathMedian: failedR1.median,
      botRegion1EndOrDeathHolds: failedR1.median >= CHEAPEST_PRICE,
      botEarlyQuitMedian: earlyFail.median,
      botEarlyQuitHolds: earlyFail.median >= CHEAPEST_PRICE,
      botEarlyQuitMin: earlyFail.min,
      idleToDeathMedian: idleFail.median,
      idleToDeathMin: idleFail.min,
      idleToDeathHolds: idleFail.median >= CHEAPEST_PRICE,
    };
    // R-23.21 and R-22.22 measure Normal Classic victories (full clears) only, D-582: the
    // medians below are over the victorious full bot runs, not every attempt.
    const fullRuns = samples["classic-full-bot"];
    const full = distribution(fullRuns.filter((s) => s.endedBy === "victory"));
    const gold = {
      target:
        "maxing one Ultimate costs GOLD_RUNS_TO_MAX_MIN..GOLD_RUNS_TO_MAX_MAX Classic runs of gold",
      ultimateMaxGold: ULTIMATE_MAX_GOLD,
      classicFullGoldMedian: full.goldMedian,
      classicFullGoldP90: full.goldP90,
      classicFullAttempts: fullRuns.length,
      classicFullVictories: full.n,
      runsToMaxAtMedian: full.goldMedian > 0 ? ULTIMATE_MAX_GOLD / full.goldMedian : null,
      runsToMaxInBand:
        full.goldMedian > 0 &&
        ULTIMATE_MAX_GOLD / full.goldMedian >= GOLD_RUNS_TO_MAX_MIN &&
        ULTIMATE_MAX_GOLD / full.goldMedian <= GOLD_RUNS_TO_MAX_MAX,
    };
    // R-22.22: the lowest-cost fill the search finds (`tests/harness/tree-fill.ts`) of each
    // class's tree against the victorious full bot runs' median Essence; asserted below.
    const tree = {
      target:
        "filling one class's tree costs TREE_RUNS_TO_CAP_MIN..TREE_RUNS_TO_CAP_MAX full clears of Essence",
      classicFullEssenceMedian: full.median,
      byClass: SKILL_TREE_DEFS.map((def) => {
        const capCost = lowestFoundFill(def).cost;
        const runsToCap = full.median > 0 ? capCost / full.median : null;
        return {
          classId: def.classId,
          capCost,
          runsToCap,
          inBand:
            runsToCap !== null &&
            runsToCap >= TREE_RUNS_TO_CAP_MIN &&
            runsToCap <= TREE_RUNS_TO_CAP_MAX,
        };
      }),
    };
    const report = {
      generatedBy: "tests/headless/economy-pacing.test.ts",
      seeds: SEEDS,
      fullSeeds: FULL_SEEDS,
      fullBuild: "mid",
      difficulty: "Normal",
      caps: {
        classicFull: CLASSIC_FULL_CAP_TICKS,
        idle: IDLE_CAP_TICKS,
        survival: SURVIVAL_CAP_TICKS,
      },
      distribution: dist,
      verdict,
      gold,
      tree,
      samples,
    };
    mkdirSync("artifacts/playtest", { recursive: true });
    writeFileSync("artifacts/playtest/P3-economy.json", `${JSON.stringify(report, null, 2)}\n`);
    console.log(JSON.stringify({ distribution: dist, verdict, gold, tree }, null, 2));
    expect(samples["classic-r1-bot"].length).toBeGreaterThan(0);
    // R-23.34: the bands below are read over enough victories to measure, or not at all.
    expect(full.n, "R-23.34 victorious full Classic runs").toBeGreaterThanOrEqual(
      ECONOMY_MIN_VICTORIES,
    );
    // R-22.22 is asserted: each class's measure sits in the band.
    for (const c of tree.byClass) {
      expect(c.runsToCap, `${c.classId}: R-22.22 runs to cap`).not.toBeNull();
      expect(c.inBand, `${c.classId}: ${c.runsToCap} runs to cap, R-22.22 band`).toBe(true);
    }
    // R-23.21 is asserted: the expected Ultimate gold over the measured median sits in the band.
    expect(gold.runsToMaxAtMedian, "R-23.21 runs to max").not.toBeNull();
    expect(
      gold.runsToMaxInBand,
      `${gold.runsToMaxAtMedian} runs to max one Ultimate, R-23.21 band`,
    ).toBe(true);
  });
});
