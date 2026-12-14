/**
 * Challenge rewards on whole bot runs (R-1.21, R-15.4, R-14.10, R-23.31).
 *
 * A seeded Classic Normal bot run is played with no challenge, then again with the run's
 * challenge record set to Gauntlet's reward fields and neutral combat fields (enemy damage and
 * spawn rate 1), so the two runs play the same ticks and differ only in what they pay. Each
 * Essence award is multiplied with no floor (R-1.21), so every ledger slot is exactly twice the
 * plain run's, and each gold drop pays its whole part with the fraction carried, which at 2 ×
 * carries nothing. An award multiplied twice would pay four times.
 * A victory adds one Mending Sigil to the loot ledger, a loss adds none, and nothing is banked
 * after `RunEnded`. A real Gauntlet run keeps R-15.4: the result's Essence equals the
 * ledger's sum.
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import {
  GAUNTLET_REWARD_MULT,
  GAUNTLET_VICTORY_SIGILS,
  resolveChallenge,
  validateChallengeCatalog,
  type ResolvedChallenge,
} from "@/content/challenges";
import type { EventSink } from "@/core/contracts";
import type { GameEvent } from "@/core/events";
import { stepSimulation } from "@/sim";
import { createRewardLedger, grantKillRewards, type KillRewardClaim } from "@/sim/combat/drops";
import { createLootState, dropKillLoot, type LootWorld } from "@/sim/loot";
import {
  ESSENCE_SOURCES,
  PLAYER_LEVEL_CAP,
  awardXp,
  bankEssence,
  createEssenceLedger,
  createRunProgression,
  essenceFor,
  essenceLedgerTotal,
  settleRunEssence,
  type RunResult,
} from "@/sim/progression";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";
import { midBuildFor } from "../../harness/mid-build";
import { PlayBot, driveRun } from "../../harness/play-bot";

/** The lowest seed of 1 to 24 the Classic Normal bot wins without a build on this build (`DECISIONS.md` D-569). */
const WIN_SEED = 15;
/**
 * A seed the Classic Normal bot wins as Maren with the mid build (`tests/harness/mid-build.ts`):
 * the lowest of its 15 victories of seeds 1 to 60 after D-694's flow field moved the runs, and
 * the lowest again (seed 2) after D-711's level-up cards for the pool skills
 * (`DECISIONS.md` D-569, D-598, D-694, D-711).
 */
const MID_WIN_SEED = 2;
/** A seed the Classic Normal bot loses (`DECISIONS.md` D-582). */
const LOSS_SEED = 2;
const MAX_TICKS = 100_000;

interface Played {
  readonly tick: number;
  readonly result: RunResult;
  readonly ledger: readonly number[];
  readonly essenceEarned: number;
  /** The amounts of the run's `EssenceBanked` awards. */
  readonly awards: readonly number[];
  /** `EssenceBanked`, `LootDropped` and `GoldMerged` events emitted after `RunEnded`. */
  readonly afterRunEnded: readonly string[];
}

/** Gauntlet's reward fields over neutral combat fields. */
function rewardOnly(): ResolvedChallenge {
  const g = resolveChallenge("gauntlet");
  return Object.freeze({ ...g, enemyDamageMult: 1, spawnRateMult: 1 });
}

function play(
  seed: number,
  opts: { challengeId?: string; record?: ResolvedChallenge; midBuild?: boolean } = {},
): Played {
  const awards: number[] = [];
  const afterRunEnded: string[] = [];
  let runEnded = false;
  const events: EventSink = {
    emit(e): void {
      if (e.kind === "RunEnded") runEnded = true;
      else if (
        runEnded &&
        (e.kind === "EssenceBanked" || e.kind === "LootDropped" || e.kind === "GoldMerged")
      ) {
        afterRunEnded.push(e.kind);
      }
      if (e.kind === "EssenceBanked") awards.push((e as unknown as { amount: number }).amount);
    },
  };
  const content = loadRunContent();
  const sim = createRunSim(
    {
      runSeed: seed,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
      ...(opts.challengeId === undefined ? {} : { challengeId: opts.challengeId }),
    },
    content,
    events,
    opts.midBuild === true ? midBuildFor("emberling") : {},
  );
  const w = sim.world;
  if (opts.record !== undefined) {
    (w.progression as { challenge: ResolvedChallenge }).challenge = opts.record;
  }
  const bot = new PlayBot(sim, content, "normal");
  driveRun(sim, bot, (frame) => stepSimulation(sim, 1, frame), { maxTicks: MAX_TICKS });
  const result = sim.terminationScratch.result as RunResult | null;
  expect(result, `seed ${seed} must end within ${MAX_TICKS} ticks`).not.toBeNull();
  return {
    tick: w.tick,
    result: result!,
    ledger: [...w.progression.essenceLedger],
    essenceEarned: w.progression.essenceEarned,
    awards,
    afterRunEnded,
  };
}

describe("R-1.21: challenge rewards", () => {
  it("R-1.21: pins GAUNTLET_REWARD_MULT and GAUNTLET_VICTORY_SIGILS; the others pay 1.5 and 0", () => {
    expect(GAUNTLET_REWARD_MULT).toBe(2);
    expect(GAUNTLET_VICTORY_SIGILS).toBe(1);
    const g = resolveChallenge("gauntlet");
    expect([g.rewardMult, g.victorySigils]).toEqual([2, 1]);
    expect(g.vector.slice(6)).toEqual([2, 1]);
    expect(resolveChallenge("brutal").rewardMult).toBe(1.5);
    expect(resolveChallenge("swarm").rewardMult).toBe(1.5);
    expect(resolveChallenge("swarm").victorySigils).toBe(0);
    for (const id of ["iron_diet", "carnival"]) {
      expect([resolveChallenge(id).rewardMult, resolveChallenge(id).victorySigils]).toEqual([1, 0]);
    }
    expect([
      resolveChallenge(undefined).rewardMult,
      resolveChallenge(undefined).victorySigils,
    ]).toEqual([1, 0]);
  });

  it("R-1.21: load-time validation rejects a bad rewardMult or victorySigils and accepts good ones", () => {
    const mod = {
      file: "content/challenges/m.ts",
      def: {
        id: "m",
        displayName: "M",
        description: "d",
        nameZhHant: "m",
        descriptionZhHant: "d",
        effects: { healingMult: 0 },
      },
    };
    const ch = (id: string, extra: { rewardMult?: number; victorySigils?: number }) => ({
      file: `content/challenges/${id}.ts`,
      def: {
        id,
        displayName: id,
        description: "d",
        nameZhHant: id,
        descriptionZhHant: "d",
        modifiers: ["m"],
        ...extra,
      },
    });
    const issues = validateChallengeCatalog(
      [mod],
      [ch("a", { rewardMult: 0 }), ch("b", { victorySigils: 0.5 }), ch("c", { victorySigils: -1 })],
    );
    expect(issues.map((i) => [i.file, i.field, i.ruleId])).toEqual([
      ["content/challenges/a.ts", "rewardMult", "R-1.21"],
      ["content/challenges/b.ts", "victorySigils", "R-1.21"],
      ["content/challenges/c.ts", "victorySigils", "R-1.21"],
    ]);
    expect(validateChallengeCatalog([mod], [ch("d", { rewardMult: 2, victorySigils: 1 })])).toEqual(
      [],
    );
  });

  it("R-1.21: bankEssence multiplies each award once with no floor, and banks nothing after settle", () => {
    const bank = {
      essenceEarned: 0,
      essenceLedger: createEssenceLedger(),
      essenceSettled: false,
      challenge: { rewardMult: 1.5 },
    };
    // 1.5 × 3 + 1.5 × 1 = 4.5 + 1.5 = 6; a per-award floor would pay 4 + 1 = 5.
    bankEssence(bank, "regionClear", 3);
    expect(bank.essenceEarned).toBe(4.5);
    bankEssence(bank, "regionClear", 1);
    expect(essenceFor(bank, "regionClear")).toBe(6);
    expect(bank.essenceEarned).toBe(6);
    settleRunEssence(bank, { mode: "classic", outcome: "victory", regionsCleared: 1, score: 0 });
    const settled = bank.essenceEarned;
    bankEssence(bank, "skip", 10);
    expect(bank.essenceEarned).toBe(settled);
    expect(essenceLedgerTotal(bank.essenceLedger)).toBe(settled);
  });

  it(
    "R-1.21/R-15.4: a Gauntlet-paid victory banks each award at 2 ×, once, plus one Mending Sigil, and nothing after RunEnded",
    { timeout: 300_000 },
    () => {
      const plain = play(MID_WIN_SEED, { midBuild: true });
      expect(plain.result.outcome, `seed ${MID_WIN_SEED} must win`).toBe("victory");
      const paid = play(MID_WIN_SEED, { record: rewardOnly(), midBuild: true });
      // The same run: the reward fields change no tick of play.
      expect(paid.tick).toBe(plain.tick);
      expect(paid.result.outcome).toBe("victory");
      expect(paid.result.totalKills).toBe(plain.result.totalKills);

      // Each award is doubled with no floor, so each slot and the total are exactly 2 ×.
      expect(plain.awards.length).toBeGreaterThan(0);
      expect(plain.awards.every((a) => Number.isInteger(a))).toBe(true);
      expect(plain.ledger.every((v) => Number.isInteger(v))).toBe(true);
      expect(paid.ledger).toEqual(plain.ledger.map((v) => v * GAUNTLET_REWARD_MULT));
      expect(paid.essenceEarned).toBe(plain.essenceEarned * GAUNTLET_REWARD_MULT);
      expect(paid.result.essenceEarned).toBe(paid.essenceEarned);
      expect(plain.ledger[ESSENCE_SOURCES.indexOf("kill")]).toBeGreaterThan(0);
      expect(plain.ledger[ESSENCE_SOURCES.indexOf("runComplete")]).toBeGreaterThan(0);

      // Gold: every drop is a whole number, so 2 × it carries no fraction and the total is 2 ×.
      expect(plain.result.loot.gold).toBeGreaterThan(0);
      expect(paid.result.loot.gold).toBe(plain.result.loot.gold * GAUNTLET_REWARD_MULT);

      // The victory sigil is in the result's loot ledger.
      expect(paid.result.loot.mendingSigils).toBe(
        plain.result.loot.mendingSigils + GAUNTLET_VICTORY_SIGILS,
      );

      expect(plain.afterRunEnded).toEqual([]);
      expect(paid.afterRunEnded).toEqual([]);
    },
  );

  it("R-1.21: a Gauntlet-paid loss adds no Mending Sigil", { timeout: 300_000 }, () => {
    const plain = play(LOSS_SEED);
    expect(plain.result.outcome, `seed ${LOSS_SEED} must lose`).toBe("failure");
    const paid = play(LOSS_SEED, { record: rewardOnly() });
    expect(paid.tick).toBe(plain.tick);
    expect(paid.result.outcome).toBe("failure");
    expect(paid.result.loot.mendingSigils).toBe(plain.result.loot.mendingSigils);
    expect(paid.essenceEarned).toBe(plain.essenceEarned * GAUNTLET_REWARD_MULT);
    expect(paid.afterRunEnded).toEqual([]);
  });

  it(
    "R-15.4: a real Gauntlet run's result Essence equals the ledger's sum",
    // About 36 s on darwin arm64: the faster spawns make a longer, busier run.
    { timeout: 300_000 },
    () => {
      const g = play(WIN_SEED, { challengeId: "gauntlet" });
      expect(g.result.essenceEarned).toBe(essenceLedgerTotal(g.ledger));
      expect(g.essenceEarned).toBe(essenceLedgerTotal(g.ledger));
      expect(g.afterRunEnded).toEqual([]);
    },
  );
});

describe("R-1.21: each multiply site, alone", () => {
  /** A non-elite kill claim worth `essenceValue`, banked unconditionally (no draw). */
  function killClaim(essenceValue: number): KillRewardClaim {
    return {
      tier: "basic",
      xpOrbCount: 0,
      essenceValue,
      essenceDropChance: 1,
      isElite: false,
      lootTableId: undefined,
      x: 0,
      z: 0,
    };
  }
  const noRng = {
    nextFloat(): number {
      throw new Error("no draw expected");
    },
  };

  it("R-1.21: grantKillRewards at 1.5 pays 1.5 for 1 Essence and 4.5 for 3, unfloored", () => {
    const run = { essenceEarned: 0, challenge: { rewardMult: 1.5 } };
    const paid: number[] = [];
    for (const value of [1, 3]) {
      const before = run.essenceEarned;
      grantKillRewards(killClaim(value), run, 0, createRewardLedger(), noRng, () => undefined);
      paid.push(run.essenceEarned - before);
    }
    // No multiply pays 1 and 3; a floor pays 1 and 4; a double multiply pays 2.25 and 6.75.
    expect(paid).toEqual([1.5, 4.5]);
  });

  /** A loot world whose every gold-chance draw passes, so each basic kill drops 1 gold. */
  function goldWorld(rewardMult: number): {
    world: { -readonly [K in keyof LootWorld]: LootWorld[K] };
    events: GameEvent[];
    emit: EventSink;
  } {
    const events: GameEvent[] = [];
    const draw = { nextFloat: (): number => 0 };
    return {
      world: {
        tick: 1,
        loot: createLootState(),
        rng: { STREAM_GEAR: draw, STREAM_FIND: draw },
        playerClass: { classId: "archer" },
        difficultySetting: "normal",
        round: { roundIndex: 1 },
        progression: {
          playerX: 0,
          playerZ: 0,
          orbs: [],
          challenge: { rewardMult },
          goldRewardRemainder: 0,
        },
      },
      events,
      emit: { emit: (e) => void events.push(e as unknown as GameEvent) },
    };
  }

  it("R-1.21: dropGold at 1.5 pays four 1-gold drops as 1, 2, 1, 2 with the fraction carried", () => {
    const { world, emit } = goldWorld(1.5);
    // Far apart, so no drop merges into another (R-23.19) and each pickup holds its own pay.
    for (let i = 0; i < 4; i += 1) dropKillLoot(world, emit, "basic", false, i * 100, 0);
    const amounts = world.loot.pickups.map((p) => p.amount);
    // No multiply pays 1, 1, 1, 1; no carry pays 1, 1, 1, 1; no floor pays 1.5 each.
    expect(amounts).toEqual([1, 2, 1, 2]);
    expect(amounts.reduce((a, b) => a + b, 0)).toBe(6);
    expect(world.progression.goldRewardRemainder).toBe(0);
  });

  it("R-1.21: dropGold at 1 pays each drop as given and never writes the carry", () => {
    const { world, emit } = goldWorld(1);
    // Seeded above 1 on purpose: with whole drops and a carry below 1 the multiply path pays the same,
    // so only this seed pays 2 and rewrites the carry if the `mult !== 1` guard goes.
    world.progression.goldRewardRemainder = 1.5;
    for (let i = 0; i < 2; i += 1) dropKillLoot(world, emit, "basic", false, i * 100, 0);
    expect(world.loot.pickups.map((p) => p.amount)).toEqual([1, 1]);
    expect(world.progression.goldRewardRemainder).toBe(1.5);
  });

  it("R-1.21/R-9.6: at the level cap a challenge run's xpCap Essence is the plain run's × rewardMult", () => {
    const capped = (id: string | undefined) => {
      const run = createRunProgression(resolveChallenge(id));
      run.level = PLAYER_LEVEL_CAP;
      for (let i = 0; i < 100; i += 1) awardXp(run, 4);
      return essenceFor(run, "xpCap");
    };
    const plain = capped(undefined);
    expect(plain).toBeCloseTo(40, 9);
    // A per-award floor banks 0 here; the multiply is unfloored, so each pays exactly × mult.
    const brutal = capped("brutal");
    expect(brutal).toBeGreaterThanOrEqual(plain);
    expect(brutal).toBeCloseTo(plain * 1.5, 9);
    // Doubling is exact in binary, so Gauntlet's total is exactly twice the plain total.
    expect(capped("gauntlet")).toBe(plain * GAUNTLET_REWARD_MULT);
  });
});

describe("R-1.21: Survival", () => {
  it("R-1.21/R-15.6: the survivalScore Essence is multiplied by rewardMult", () => {
    const settled = (rewardMult: number) => {
      const bank = {
        essenceEarned: 0,
        essenceLedger: createEssenceLedger(),
        essenceSettled: false,
        challenge: { rewardMult },
      };
      settleRunEssence(bank, {
        mode: "survival",
        outcome: "failure",
        regionsCleared: 0,
        score: 1050,
      });
      return essenceFor(bank, "survivalScore");
    };
    // floor(1050 / 100) = 10, then × rewardMult.
    expect([settled(1), settled(1.5), settled(GAUNTLET_REWARD_MULT)]).toEqual([10, 15, 20]);
  });

  it(
    "R-1.21: a Gauntlet Survival run ends with no victory Mending Sigil",
    { timeout: 300_000 },
    () => {
      const h = makeSim({
        content: createFixtureSpec().build(),
        runSeed: 0x5a2b_1a1c,
        mode: "survival",
        creatureId: "emberling",
        difficulty: "Normal",
        answerLevelUps: true,
        challengeId: "gauntlet",
      });
      expect(h.sim.world.progression.challenge.victorySigils).toBe(GAUNTLET_VICTORY_SIGILS);
      const idle = {
        at: (seq: number) => ({
          move: { x: 0, y: 0 },
          aimYaw: 0,
          aimPitch: 0,
          buttons: 0,
          pressed: 0,
          seq,
        }),
      };
      let ticks = 0;
      while (h.sim.world.run.phase !== "RUN_RESULTS" && ticks < 20_000) {
        h.step(1, idle);
        ticks += 1;
      }
      const result = h.sim.terminationScratch.result as RunResult | null;
      expect(result, "the idle Survival run must die within 20000 ticks").not.toBeNull();
      expect(result!.mode).toBe("survival");
      expect(result!.loot.mendingSigils).toBe(0);
      expect(h.sim.world.loot.ledger.mendingSigils).toBe(0);
    },
  );
});
