/**
 * An enemy killed on the same tick as the final boss is in the run result (`01` R-15.4,
 * R-14.10, R-1.11, R-9.3).
 *
 * A seeded bot run is played to victory once to find the victory tick, then replayed with one
 * extra lethal hit, from the player, on a live non-boss enemy that resolves on that tick, as an
 * area hit that catches an add with the boss would. The result's Essence and kill count must
 * equal the ledger's: what the run banked is what the run reports and settles (R-15.4), no loot
 * is left on the ground (R-23.12, R-23.14), and nothing is banked or dropped after the run result
 * is built (R-14.10).
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import type { EventSink } from "@/core/contracts";
import { idx, type EntityHandle } from "@/core/ecs";
import { stepSimulation } from "@/sim";
import { createDamageInstance } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { essenceLedgerTotal, type RunResult } from "@/sim/progression";
import { midBuildFor } from "../harness/mid-build";
import { PlayBot, driveRun } from "../harness/play-bot";

/**
 * A seed the Classic Normal bot wins as Maren with the mid build
 * (`tests/harness/mid-build.ts`) and a live non-boss enemy on the victory tick whose added kill
 * drops loot, so the test fails both without the settle and with the settle after the loot
 * collection (`DECISIONS.md` D-583).
 */
/**
 * Seeds tried in order; the first one the bot wins whose extra kill drops loot on the victory tick
 * is checked. The pinned seed moves whenever a card or balance change shifts the run, so the test
 * scans a short list instead of re-pinning one seed each time.
 */
// The mid-build victories of seeds 1 to 60 after D-694.
const SEEDS = [6, 12, 14, 16, 22, 30, 34, 36, 38, 39, 40, 42, 50, 52, 53];
const MAX_TICKS = 100_000;

interface Played {
  readonly tick: number;
  readonly result: RunResult | null;
  readonly ledger: number;
  readonly kills: number;
  /** Kill Essence banked on the victory tick. */
  readonly killEssenceOnEndTick: number;
  readonly victim: EntityHandle | null;
  /** Loot pickups still on the ground once the run has ended. */
  readonly pickupsLeft: number;
  /**
   * Loot drops on the victory tick before `RunEnded`: a new pickup (`LootDropped`) or gold merged
   * into a gold pickup already on the ground (`GoldMerged`, R-23.19).
   */
  readonly lootOnEndTick: number;
  /** Kinds of the `EssenceBanked` and `LootDropped` events emitted after `RunEnded`. */
  readonly afterRunEnded: string[];
}

function play(seed: number, extraKillAt: number | null): Played {
  const banked: { tick: number; reason: string; amount: number }[] = [];
  const afterRunEnded: string[] = [];
  const lootDropTicks: number[] = [];
  let runEnded = false;
  const events: EventSink = {
    emit(e): void {
      if (e.kind === "EssenceBanked") banked.push(e as unknown as (typeof banked)[number]);
      if ((e.kind === "LootDropped" || e.kind === "GoldMerged") && !runEnded) {
        lootDropTicks.push(e.tick);
      }
      if (e.kind === "RunEnded") runEnded = true;
      else if (
        runEnded &&
        (e.kind === "EssenceBanked" || e.kind === "LootDropped" || e.kind === "GoldMerged")
      ) {
        afterRunEnded.push(e.kind);
      }
    },
  };
  const content = loadRunContent();
  const sim = createRunSim(
    { runSeed: seed, mode: "classic", creatureId: "emberling", difficulty: "Normal" },
    content,
    events,
    midBuildFor("emberling"),
  );
  const w = sim.world;
  const bot = new PlayBot(sim, content, "normal");
  const enemies = w.stores.byName.get("Enemy") as { has(index: number): boolean };
  const bosses = w.stores.byName.get("Boss") as { has(index: number): boolean };
  const health = w.stores.byName.get("Health") as {
    forEachAscending(fn: (h: EntityHandle, r: { health: number }) => void): void;
  };
  let victim: EntityHandle | null = null;
  driveRun(
    sim,
    bot,
    (frame) => {
      if (extraKillAt !== null && w.tick === extraKillAt - 1) {
        health.forEachAscending((h, r) => {
          if (victim === null && r.health > 0 && enemies.has(idx(h)) && !bosses.has(idx(h))) {
            victim = h;
          }
        });
        if (victim !== null) {
          const hit = createDamageInstance();
          hit.sourceHandle = playerHandleOf(w) ?? null;
          hit.targetHandle = victim;
          hit.abilityId = "fire-bolt" as NonNullable<typeof hit.abilityId>;
          hit.element = "Fire";
          hit.ignoresAttackerPools = false;
          hit.baseDamage = 1e9;
          hit.pctPool = 1;
          hit.tick = extraKillAt;
          w.queues.damage.enqueue(hit);
        }
      }
      stepSimulation(sim, 1, frame);
    },
    { maxTicks: MAX_TICKS },
  );
  const run = w.progression;
  let kills = 0;
  for (const n of Object.values(run.killsByTier)) kills += n ?? 0;
  let killEssenceOnEndTick = 0;
  for (const b of banked) {
    if (b.tick === w.tick && (b.reason === "kill" || b.reason === "elite")) {
      killEssenceOnEndTick += b.amount;
    }
  }
  return {
    tick: w.tick,
    result: sim.terminationScratch.result as RunResult | null,
    ledger: essenceLedgerTotal(run.essenceLedger),
    kills,
    killEssenceOnEndTick,
    victim,
    lootOnEndTick: lootDropTicks.filter((t) => t === w.tick).length,
    pickupsLeft: w.loot.pickups.length,
    afterRunEnded,
  };
}

describe("a kill on the victory tick (R-15.4, R-14.10)", () => {
  it(
    "is in the result's Essence and kill count, and the result equals the ledger (R-15.4, R-14.10, R-9.3)",
    // Two whole bot runs, about 5.6 s each on darwin arm64 with other bot files running.
    { timeout: 300_000 },
    () => {
      let found: { first: Played; replay: Played } | null = null;
      for (const seed of SEEDS) {
        const first = play(seed, null);
        if (first.result?.outcome !== "victory") continue;
        const replay = play(seed, first.tick);
        // The replay is the same run plus one kill on the victory tick, not a different run.
        if (replay.victim === null || replay.tick !== first.tick) continue;
        if (replay.result?.outcome !== "victory") continue;
        // The added kill must drop loot on the victory tick (its gold merges into a pickup on the
        // ground), so the loot checks below have a drop to settle and collect (D-583).
        if (replay.lootOnEndTick <= first.lootOnEndTick) continue;
        found = { first, replay };
        break;
      }
      expect(found, "a seed the bot wins with loot on the victory tick").not.toBeNull();
      const { first, replay } = found!;
      expect(replay.killEssenceOnEndTick).toBeGreaterThan(first.killEssenceOnEndTick);
      expect(replay.ledger).toBeGreaterThan(first.ledger);
      expect(replay.result!.essenceEarned).toBe(replay.ledger);
      expect(replay.result!.totalKills).toBe(replay.kills);
      // R-23.12, R-23.14: the kill's loot is collected into the ledger, not left on the ground,
      // and nothing is banked or dropped once the result is built (R-15.4, R-14.10).
      expect(replay.pickupsLeft).toBe(0);
      expect(replay.afterRunEnded).toEqual([]);
    },
  );
});
