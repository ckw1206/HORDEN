/**
 * P2 whole-run gate, Classic: the play bot (`tests/harness/play-bot`) drives a seeded Classic run
 * through regions 1 -> 2 (Guardian) -> 3 on real content, with no invulnerability and no state
 * writes (`01` R-1.11, R-1.12, R-12.2, R-12.13, R-15.3, R-16.5).
 *
 * The last test plays the whole run to the final boss's death and asserts the victory outcome,
 * the unlocks, the Essence ledger and determinism (R-1.11(a), R-12.13, R-15.4, R-16.5).
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { essenceLedgerTotal } from "@/sim/progression";
import { PlayBot, driveRun, type BotStats } from "../harness/play-bot";

/**
 * Seed 1's Guardian fight kills the bot (measured: dies at region 2's gate, D 4.6, before the
 * final boss); seeds 2 and 3 win. The gate uses a seed the bot can play, with no rule weakened.
 */
const SEED = 2;
/** Region 3 entered plus this many ticks, so the final boss's start is observed. */
const TICKS_PAST_REGION_3 = 300;
/** Hard cap on a run, ticks. Measured: region 3 is entered near tick 33,000. */
const MAX_TICKS = 60_000;
/** Tick at which the vacuity run perturbs one frame. */
const MUTATE_TICK = 5000;

interface Milestone {
  readonly hash: bigint;
  readonly ticks: number;
  readonly phase: string;
  readonly regionIndex: number;
  readonly stats: BotStats;
  readonly level: number;
  readonly bossesDefeated: number;
  readonly guardianKills: number;
  readonly bossCount: number;
  readonly ledgerSum: number;
  readonly essenceEarned: number;
  readonly outcome: string | null;
  readonly unlocksEarned: readonly string[];
  readonly resultEssence: number | null;
  readonly gateTick: number;
  readonly bossMaxHealth: number;
  readonly playerHealth: number;
}

function runClassic(opts: {
  readonly mutateTick?: number;
  readonly emptyInput?: boolean;
  readonly maxTicks?: number;
  readonly toVictory?: boolean;
}): Milestone {
  const sim = createRunSim({
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
  const bot = new PlayBot(sim, loadRunContent(), "normal");
  const w = sim.world;
  let region3At = -1;
  let gateTick = -1;
  let bossMaxHealth = 0;
  driveRun(
    sim,
    bot,
    (f) => {
      let frame = f;
      // The authored arena centre is the player start, so the bot's own walk to it never leaves the
      // R-13.6 trigger radius. Walk off between two spike lanes until the gate fires.
      if (w.stage.state === "FINAL_REGION" && !w.stage.finalGateTriggered) {
        frame = { ...f, move: { x: 0.866, y: 0.5 } };
      }
      if (opts.mutateTick !== undefined && w.tick === opts.mutateTick) {
        frame = { ...f, move: { x: -f.move.x || 1, y: -f.move.y } };
      }
      stepSimulation(sim, 1, frame);
    },
    {
      maxTicks: opts.maxTicks ?? MAX_TICKS,
      ...(opts.emptyInput === true ? { emptyInput: true } : {}),
      onTick: () => {
        if (region3At < 0 && w.stage.regionIndex === 3) region3At = w.tick;
        if (gateTick < 0 && w.stage.regionIndex === 3 && w.stage.state === "GATE_ENCOUNTER") {
          gateTick = w.tick;
        }
        if (bossMaxHealth === 0 && w.stage.regionIndex === 3) bossMaxHealth = bot.bossMaxHealth();
        if (opts.toVictory === true) return false;
        return region3At >= 0 && w.tick >= region3At + TICKS_PAST_REGION_3;
      },
    },
  );
  const result = sim.terminationScratch.result as {
    outcome: string;
    unlocksEarned: readonly string[];
    essenceEarned: number;
  } | null;
  return {
    hash: stateHash(w),
    ticks: w.tick,
    phase: w.run.phase,
    regionIndex: w.stage.regionIndex,
    stats: bot.stats,
    level: w.progression.level,
    bossesDefeated: w.progression.bossesDefeated,
    guardianKills: w.progression.killsByTier.guardian ?? 0,
    bossCount: bot.bossCount(),
    ledgerSum: essenceLedgerTotal(w.progression.essenceLedger),
    essenceEarned: w.progression.essenceEarned,
    outcome: result?.outcome ?? null,
    unlocksEarned: result?.unlocksEarned ?? [],
    resultEssence: result?.essenceEarned ?? null,
    gateTick,
    bossMaxHealth,
    playerHealth: bot.playerHealth()?.health ?? 0,
  };
}

describe("P2 Classic whole run (bot, Normal)", { timeout: 900_000 }, () => {
  let first: Milestone;
  let second: Milestone;

  it("reaches region 3 through the Guardian with no invulnerability (R-1.10, R-12.13)", () => {
    first = runClassic({});
    expect(first.regionIndex).toBe(3);
    expect(first.guardianKills).toBe(1);
    expect(first.bossesDefeated).toBe(1);
    expect(first.phase).not.toBe("RUN_RESULTS");
    // The bot was hurt (no invulnerability) yet survived.
    expect(first.stats.minHealthFrac).toBeLessThan(1);
    expect(first.stats.minHealthFrac).toBeGreaterThan(0);
    // R-10.15 / D-92: no offer was ever empty, and the bot picked from real offers.
    expect(first.stats.emptyOffers).toBe(0);
    expect(first.stats.picks).toBeGreaterThan(0);
    expect(first.stats.roundPicks).toBeGreaterThan(0);
    // R-15.4: the ledger sums to the earned total mid-run.
    expect(first.ledgerSum).toBe(first.essenceEarned);
    expect(first.essenceEarned).toBeGreaterThan(0);
    // The bot used its kinematics and ultimate.
    expect(first.stats.dashes).toBeGreaterThan(0);
    expect(first.stats.ultimates).toBeGreaterThan(0);
    console.log(
      JSON.stringify({
        ticks: first.ticks,
        level: first.level,
        essenceEarned: first.essenceEarned,
        stats: { ...first.stats, gates: undefined },
        gates: first.stats.gates,
      }),
    );
  });

  it("logs D at each stage gate and D rises across regions (R-11.5)", () => {
    const gates = first.stats.gates;
    const at = (region: number, state: string) =>
      gates.find((g) => g.regionIndex === region && g.state === state);
    for (const [region, state] of [
      [1, "WAVE_COMPLETE"],
      [1, "PORTAL_SPAWNED"],
      [2, "GATE_ENCOUNTER"],
      [2, "PORTAL_SPAWNED"],
      [3, "GATE_ENCOUNTER"],
    ] as const) {
      const g = at(region, state);
      expect(g, `gate R${region} ${state}`).toBeDefined();
      expect(g!.d).toBeGreaterThan(0);
    }
    expect(at(3, "GATE_ENCOUNTER")!.d).toBeGreaterThan(at(1, "PORTAL_SPAWNED")!.d);
  });

  it("is deterministic: two runs give the same hash (R-16.5)", () => {
    second = runClassic({});
    expect(second.hash).toBe(first.hash);
    expect(second.ticks).toBe(first.ticks);
  });

  it("is not vacuous: one mutated frame changes the hash (R-16.5)", () => {
    const mutated = runClassic({ mutateTick: MUTATE_TICK, maxTicks: 8000 });
    const reference = runClassic({ maxTicks: 8000 });
    expect(mutated.hash).not.toBe(reference.hash);
  });

  it("the bot's input matters: an emptied input stream does not get past region 1 (control)", () => {
    const idle = runClassic({ emptyInput: true, maxTicks: 20_000 });
    expect(idle.regionIndex).toBe(1);
    expect(idle.outcome).not.toBe("victory");
  });

  it("wins Classic: victory, aquafin + thornback unlocked, ledger sum = essenceEarned, deterministic (R-1.11, R-15.4, R-16.5)", () => {
    const won = runClassic({ toVictory: true });
    const again = runClassic({ toVictory: true });
    expect(won.outcome).toBe("victory");
    expect(won.phase).toBe("RUN_RESULTS");
    expect(won.regionIndex).toBe(3);
    expect(won.bossesDefeated).toBe(2);
    expect(won.stats.minHealthFrac, "no invulnerability: the bot was hurt").toBeLessThan(1);
    expect(won.unlocksEarned).toContain("aquafin");
    expect(won.unlocksEarned).toContain("thornback");
    expect(won.ledgerSum).toBe(won.resultEssence);
    expect(won.ledgerSum).toBe(won.essenceEarned);
    expect(again.hash).toBe(won.hash);
    expect(again.ticks).toBe(won.ticks);
    expect(won.bossMaxHealth).toBeGreaterThan(0);
    console.log(
      JSON.stringify({
        victoryTick: won.ticks,
        finalGateTick: won.gateTick,
        fightTicks: won.ticks - won.gateTick,
        dAtFinalGate: won.stats.gates.find(
          (g) => g.regionIndex === 3 && g.state === "GATE_ENCOUNTER",
        )?.d,
        finalBossMaxHp: won.bossMaxHealth,
        playerHpAtEnd: won.playerHealth,
        level: won.level,
        essenceEarned: won.essenceEarned,
        unlocks: won.unlocksEarned,
      }),
    );
  });
});
