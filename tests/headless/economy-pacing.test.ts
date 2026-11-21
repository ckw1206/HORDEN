/**
 * P3 L-J: Essence economy pacing, observed from seeded whole runs of the play bot
 * (`tests/harness/play-bot`) on real content (`01` R-15.3-R-15.6, R-15.10, R-15.12, R-9.1).
 *
 * Hard assertions are the ledger invariants on every outcome. Pace is an observation: the
 * distribution and the pacing verdict are written to `artifacts/playtest/P3-economy.json` and
 * printed, and are not asserted (a bot measures pace, not feel).
 *
 * The pacing target (`DECISIONS.md` D-307): the cheapest permanent upgrade (R-15.5, level 0) is
 * affordable after one median failed Normal region-1 run.
 */

import { mkdirSync, writeFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { priceOf } from "@/services/save";
import {
  GEAR_UPGRADE_MAX,
  GOLD_ROUND_BASE,
  GOLD_ROUND_STEP,
  GOLD_RUNS_TO_MAX_MAX,
  GOLD_RUNS_TO_MAX_MIN,
  upgradeCost,
} from "@/content/gear";
import {
  checkAllocate,
  SKILL_TREE_DEFS,
  TREE_POINTS_MAX,
  TREE_RUNS_TO_CAP_MAX,
  TREE_RUNS_TO_CAP_MIN,
  type SkillTreeDef,
} from "@/content/skill-trees";
import { stepSimulation } from "@/sim";
import { ESSENCE_SOURCES, essenceFor, type EssenceSource, type RunResult } from "@/sim/progression";
import { endRunManually } from "@/sim/systems/run-termination-system";
import { PlayBot, driveRun } from "../harness/play-bot";

const SEEDS = Number(process.env.ECONOMY_SEEDS ?? 10);
const CLASSIC_FULL_CAP_TICKS = 50_000;
const IDLE_CAP_TICKS = 20_000;
const SURVIVAL_CAP_TICKS = 24_000;
/** The early-quit variant stops the bot here: well inside region 1, before its wave rounds finish. */
const EARLY_STOP_TICKS = 3_000;
/** Ticks allowed for the termination step to latch a manual end. */
const ABANDON_SETTLE_TICKS = 200;
/**
 * R-15.5's level-0 price column, kept as the literal expectations: `base × (0 + 1)`.
 * The pacing target anchors on the cheapest of them, so the anchor test holds the
 * derived ladder prices to this column before any run spends a tick.
 */
const LEVEL_0_PRICES: Readonly<Record<string, number>> = {
  vitality: 50,
  power: 50,
  agility: 50,
  precision: 60,
  recovery: 40,
};
/** The same level-0 prices, read from `priceOf` — the pricing function the purchase path charges with. */
const PRICES: Readonly<Record<string, number>> = {
  vitality: priceOf("vitality", 0),
  power: priceOf("power", 0),
  agility: priceOf("agility", 0),
  precision: priceOf("precision", 0),
  recovery: priceOf("recovery", 0),
};
const CHEAPEST_PRICE = Math.min(...Object.values(PRICES));
/** `20-equipment.md` §6 — the gold to raise one Ultimate from +0 to its maximum, from `R-23.6`. */
const ULTIMATE_MAX_GOLD = Array.from(
  { length: GEAR_UPGRADE_MAX.ultimate },
  (_, level) => upgradeCost("ultimate", level)!.gold,
).reduce((a, b) => a + b, 0);

/**
 * `R-22.22` — the Essence of the cheapest legal order of `TREE_POINTS_MAX` points in `tree`:
 * each next point is the cheapest one `checkAllocate` allows, ties by record order.
 */
function cheapestCapCost(tree: SkillTreeDef): number {
  const held: Record<string, number> = {};
  let total = 0;
  for (let point = 0; point < TREE_POINTS_MAX; point += 1) {
    let bestId: string | null = null;
    let bestCost = Number.POSITIVE_INFINITY;
    for (const node of tree.nodes) {
      const check = checkAllocate(tree, held, node.id, Number.POSITIVE_INFINITY);
      if (check.ok && check.cost < bestCost) {
        bestId = node.id;
        bestCost = check.cost;
      }
    }
    if (bestId === null) throw new Error(`${tree.classId}: no point to buy at ${point}`);
    held[bestId] = (held[bestId] ?? 0) + 1;
    total += bestCost;
  }
  return total;
}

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
  const sim = createRunSim({
    runSeed: seed,
    mode: survival ? "survival" : "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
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
    /** Runs at the median (and at p10) amount needed to afford the cheapest price (R-15.5). */
    runsToFirstPurchaseAtMedian: median > 0 ? Math.ceil(CHEAPEST_PRICE / median) : null,
    runsToFirstPurchaseAtP10: p10 > 0 ? Math.ceil(CHEAPEST_PRICE / p10) : null,
    /** Runs in seed order until the running bank first reaches the cheapest price. */
    runsUntilBankReaches,
  };
}

describe("P3 economy pacing (bot, Normal)", { timeout: 3_600_000 }, () => {
  const seeds = Array.from({ length: SEEDS }, (_, i) => i + 1);
  const samples: Record<Scenario, Sample[]> = {
    "classic-r1-bot": [],
    "classic-early-bot": [],
    "classic-idle": [],
    "classic-full-bot": [],
    "survival-bot": [],
    "survival-idle": [],
  };

  it("R-15.5 anchor: the purchase path's level-0 prices equal this report's expectations", () => {
    // The pacing target reads through `priceOf`; this assertion fails when the pricing
    // function changes, before a single run tick is spent.
    expect(PRICES).toEqual(LEVEL_0_PRICES);
  });

  it("R-15.4: every outcome's ledger sums to essenceEarned, over every scenario and seed", () => {
    for (const scenario of Object.keys(samples) as Scenario[]) {
      for (const seed of seeds) {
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

  it("reports the distribution and the pacing verdict (observation, not asserted)", () => {
    const dist = Object.fromEntries(
      (Object.keys(samples) as Scenario[]).map((k) => [k, distribution(samples[k])]),
    );
    const failedR1 = distribution(samples["classic-r1-bot"]);
    const idleFail = distribution(samples["classic-idle"]);
    const earlyFail = distribution(samples["classic-early-bot"]);
    const verdict = {
      target:
        "the cheapest R-15.5 upgrade is affordable after one median failed Normal region-1 run",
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
    // R-23.21 / R-23.23: the measured gold of the full bot runs against the model's
    // 9,900-gold Ultimate (20-equipment.md §6). An observation, not asserted.
    const full = distribution(samples["classic-full-bot"]);
    const gold = {
      target:
        "maxing one Ultimate costs GOLD_RUNS_TO_MAX_MIN..GOLD_RUNS_TO_MAX_MAX Classic runs of gold",
      ultimateMaxGold: ULTIMATE_MAX_GOLD,
      classicFullGoldMedian: full.goldMedian,
      classicFullGoldP90: full.goldP90,
      classicFullVictories: full.victories,
      runsToMaxAtMedian: full.goldMedian > 0 ? ULTIMATE_MAX_GOLD / full.goldMedian : null,
      runsToMaxInBand:
        full.goldMedian > 0 &&
        ULTIMATE_MAX_GOLD / full.goldMedian >= GOLD_RUNS_TO_MAX_MIN &&
        ULTIMATE_MAX_GOLD / full.goldMedian <= GOLD_RUNS_TO_MAX_MAX,
    };
    // R-22.22: the cheapest fill of each class's tree against the full bot runs' Essence.
    const tree = {
      target:
        "filling one class's tree costs TREE_RUNS_TO_CAP_MIN..TREE_RUNS_TO_CAP_MAX full clears of Essence",
      classicFullEssenceMedian: full.median,
      byClass: SKILL_TREE_DEFS.map((def) => {
        const capCost = cheapestCapCost(def);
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
  });
});
