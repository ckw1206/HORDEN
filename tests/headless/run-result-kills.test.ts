/**
 * `tests/headless/run-result-kills` — a seeded run's terminal `RunResult` carries
 * the run's real kill tally (`R-9.1`) rather than the `KILLS_NOT_TALLIED`
 * sentinel, and the tally is per run (`R-9.1`, `R-12.13`, `05` §6).
 *
 * The expected counts are recomputed from the sim's own `EntityDied` stream, with
 * each death classified by its `Enemy` row on the death tick (the same read
 * `kill-xp-rewards.test.ts` makes), so the check cannot pass by both sides
 * reading one counter.
 */

import { describe, expect, it } from "vitest";

import { ENEMY_DEFS } from "@/content/enemies";
import type { EnemyTier } from "@/core/content-enums";
import type { GameEvent } from "@/core/events";
import { idx } from "@/core/ecs";
import { baseArchetypeCode, eliteDefForArchetypeCode } from "@/sim/combat";
import type { EnemyStore } from "@/sim/combat/enemy-store";
import { KILLS_NOT_TALLIED, type RunResult } from "@/sim/progression";
import { endRunManually } from "@/sim/systems/run-termination-system";

import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

/** The seed `kill-xp-rewards.test.ts` measures: the player lives past the window. */
const SEED = 0x0f0f_0f0f;
const WATCH_TICKS = 6000;
/** Ticks allowed for the abandon latch to resolve into `RUN_RESULTS`. */
const END_GRACE_TICKS = 5;

function harness(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    // Level-ups are skipped so the run stays in `RUN_ACTIVE`, the phase the
    // termination step watches (`R-1.14`).
    answerLevelUps: true,
  });
}

/** Drive `ticks` ticks, counting enemy `EntityDied` events by tier. */
function driveCounting(h: SimHarness, ticks: number, tally: Map<EnemyTier, number>): number {
  const enemies = h.sim.world.stores.byName.get("Enemy") as EnemyStore;
  let deaths = 0;
  for (let t = 0; t < ticks; t += 1) {
    h.step(1);
    for (const e of h.drainEvents()) {
      if (e.kind !== "EntityDied") continue;
      const row = enemies.get(idx((e as GameEvent<"EntityDied">).handle));
      if (row === undefined) continue;
      // An elite's column is a composite code: the base record decodes the archetype and
      // the elite record names the tier the kill counts under (R-9.1, R-11.20).
      const def = ENEMY_DEFS[baseArchetypeCode(row.archetypeId)];
      if (def === undefined) continue;
      const elite = eliteDefForArchetypeCode(row.archetypeId);
      const tier = elite === undefined ? def.tier : elite.tier;
      deaths += 1;
      tally.set(tier, (tally.get(tier) ?? 0) + 1);
    }
    if (h.sim.world.run.phase === "RUN_RESULTS") break;
  }
  return deaths;
}

function endedResult(
  h: SimHarness,
  tally: Map<EnemyTier, number>,
): { result: RunResult; deaths: number } {
  endRunManually(h.sim.terminationScratch);
  const deaths = driveCounting(h, END_GRACE_TICKS, tally);
  expect(h.sim.world.run.phase, "the abandon latch did not end the run").toBe("RUN_RESULTS");
  const result = h.sim.terminationScratch.result as RunResult | null;
  if (result === null) throw new Error("no RunResult payload was built on the ending tick");
  return { result, deaths };
}

describe("R-9.1 / 05 §6: RunResult carries the run's real kill tally", () => {
  it("R-9.1: totalKills equals the enemy EntityDied count and is never the not-tallied sentinel", () => {
    const h = harness();
    const tally = new Map<EnemyTier, number>();
    const before = driveCounting(h, WATCH_TICKS, tally);
    expect(before, "the run killed no enemy; the check would be vacuous").toBeGreaterThan(0);

    const { result, deaths } = endedResult(h, tally);
    const total = before + deaths;

    expect(result.totalKills).not.toBe(KILLS_NOT_TALLIED);
    expect(result.totalKills).toBeGreaterThanOrEqual(0);
    expect(result.totalKills).toBe(total);
    // The by-tier breakdown matches the stream tier by tier, all nine keys present.
    for (const tier of Object.keys(result.killsByTier) as EnemyTier[]) {
      expect(result.killsByTier[tier], `killsByTier[${tier}]`).toBe(tally.get(tier) ?? 0);
    }
    expect(Object.keys(result.killsByTier)).toHaveLength(9);
    // No boss in this window, but the count is a real zero, not the sentinel.
    expect(result.bossesDefeated).toBe(0);
  });

  it("R-9.1: the tally is per run — a second run in one process starts from zero", () => {
    const first = harness();
    driveCounting(first, WATCH_TICKS, new Map());
    expect(first.sim.world.progression.killsByTier.basic).toBeGreaterThanOrEqual(0);

    const second = harness();
    for (const tier of Object.keys(second.sim.world.progression.killsByTier) as EnemyTier[]) {
      expect(second.sim.world.progression.killsByTier[tier]).toBe(0);
    }
    expect(second.sim.world.progression.bossesDefeated).toBe(0);
  });
});
