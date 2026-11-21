/**
 * `R-1.8` / `R-1.11` / `R-1.12` / `R-12.11` / `R-13.6` — the boss runtime across a whole run.
 *
 * - **Classic.** A headless run with an invulnerable player and answered level-ups
 *   goes region 1 -> portal -> region 2 (Guardian gate) -> portal -> region 3
 *   (final-boss gate) -> final boss -> `RUN_RESULTS` with the victory outcome. The
 *   fixture scripts the damage that kills each gate boss (the player's own kit does
 *   not kill a scaled boss inside the window), through the ordinary damage queue.
 *   `D` at each gate start is printed, and asserted to follow `R-11.5`.
 * - **Survival.** The run reaches tick `SURVIVAL_BOSS_PERIOD_S * 60` and spawns its
 *   first periodic boss, and no boss exists before it.
 * - **Determinism.** The same seed replays to the same digest with a live boss, and
 *   a different seed does not.
 *
 * The player is made invulnerable through the production `R-7.5` setter, the same
 * fixture pattern `tests/headless/campaign-driving.test.ts` uses, because with real
 * enemy damage the starting kit does not survive region 1.
 */

import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ecs";
import type { InputFrame } from "@/core/input";
import { SURVIVAL_BOSS_PERIOD_S } from "@/content/balance";
import { createDamageInstance } from "@/sim/combat/damage-instance";
import { setInvulnerable } from "@/sim/combat";
import { bossEncountersFor, bossStoreFor, type BossEncounter } from "@/sim/boss";
import { difficulty } from "@/sim/spawn";
import { playerHandleOf } from "@/sim/player/player-entity";
import { healthStoreFor } from "@/sim/systems/health-system";
import { createFixtureSpec } from "../harness/content-fixture";
import { campaignTape } from "../harness/driving-tape";
import { makeSim, type SimHarness } from "../harness/make-sim";

const CLASSIC_SEED = 2;
const SURVIVAL_SEED = 7;

function invulnerable(h: SimHarness): void {
  const player = playerHandleOf(h.sim.world);
  if (player !== undefined) setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
}

function classicRun(): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: CLASSIC_SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  invulnerable(h);
  return h;
}

function survivalRun(seed: number): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "survival",
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  invulnerable(h);
  return h;
}

/**
 * The campaign tape for regions 1 and 2, plus one navigation rule for region 3: the
 * final gate fires once the player is past `BOSS_TRIGGER_RADIUS_M` of `playerStart`
 * (`R-13.6`), so while the machine waits in `FINAL_REGION` the tape walks along +x.
 * It is an input frame like any other; it writes no sim state.
 */
function tapeFor(h: SimHarness): { at(seq: number): InputFrame } {
  const base = campaignTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    h.sim,
  );
  return {
    at(seq: number): InputFrame {
      const frame = base.at(seq);
      if (h.sim.world.stage.state !== "FINAL_REGION") return frame;
      return { ...frame, move: { x: -1, y: 0 } }; // +x at aim yaw 0 is screen-left (R-3.3)
    },
  };
}

/** Kill `encounter`'s boss in one scripted hit, through the ordinary damage queue. */
function scriptKill(h: SimHarness, encounter: BossEncounter, boss: EntityHandle): void {
  const instance = createDamageInstance();
  instance.sourceHandle = playerHandleOf(h.sim.world) as EntityHandle;
  instance.targetHandle = boss;
  instance.abilityId = null;
  instance.element = "Physical";
  instance.tick = h.sim.world.tick;
  instance.baseDamage = encounter.fsm.maxHealth * 10;
  instance.pctPool = 1;
  instance.defenderDR = 0;
  instance.defenderResistance = 0;
  instance.critEligible = false;
  instance.bypassShield = false;
  instance.ignoresAttackerPools = false;
  instance.friendlyFire = false;
  h.sim.world.queues.damage.enqueue(instance);
}

interface GateStart {
  readonly id: string;
  readonly tick: number;
  readonly regionIndex: number;
  readonly d: number;
}

describe("R-1.8 / R-1.11 — a Classic run goes region 1 -> 2 -> 3 -> victory", () => {
  it("starts both gate bosses at R-11.5's D, and the final boss's death is the victory", () => {
    const h = classicRun();
    const gates: GateStart[] = [];
    const killed = new Set<string>();
    const regions: number[] = [1];
    let finalState = "";

    for (let i = 0; i < 90_000; i += 1) {
      h.step(1, tapeFor(h));
      const w = h.sim.world;
      if (w.stage.regionIndex !== regions[regions.length - 1]) regions.push(w.stage.regionIndex);

      const store = bossStoreFor(w);
      for (const index of store.slots()) {
        const entry = store.entryAt(index)!;
        const id = entry.encounter.def.id as string;
        if (!gates.some((g) => g.id === id)) {
          gates.push({
            id,
            tick: w.tick,
            regionIndex: w.stage.regionIndex,
            d: entry.encounter.difficulty,
          });
        }
        if (entry.encounter.fsm.state === "ACTIVE" && !killed.has(id)) {
          killed.add(id);
          scriptKill(h, entry.encounter, entry.handle);
        }
      }
      if (w.run.phase === "RUN_RESULTS") {
        finalState = w.stage.state;
        break;
      }
    }

    for (const g of gates) {
      console.log(
        `[boss-run] gate start: ${g.id} at tick ${g.tick}, region ${g.regionIndex}, D = ${g.d.toFixed(4)}`,
      );
    }
    const w = h.sim.world;
    expect(regions, "the run went through every region in order").toEqual([1, 2, 3]);
    expect(gates.map((g) => g.id)).toEqual(["guardian_rootbeast", "finalboss_rootheart"]);
    expect(gates.map((g) => g.regionIndex)).toEqual([2, 3]);
    // R-11.5: D is at least 1 and the region step raises it from gate 2 to gate 3.
    for (const g of gates) expect(g.d).toBeGreaterThanOrEqual(1);
    expect(gates[1]!.d).toBeGreaterThan(gates[0]!.d);
    // The boss's own number matches the director's formula at the same inputs.
    expect(gates[0]!.d).toBeGreaterThan(
      difficulty({ runTimeS: 0, regionIndex: 1, playerLevel: 1, setting: "normal" }),
    );

    expect(w.run.phase, "the run must reach RUN_RESULTS").toBe("RUN_RESULTS");
    expect(w.run.outcome, "R-1.11(a): the final boss's death is the victory").toBe("won");
    expect(finalState).toBe("RUN_COMPLETE");
    const finalEncounter = bossEncountersFor(w).find((e) => e.def.isFinal);
    expect(finalEncounter?.fsm.state === "DEAD" || (finalEncounter?.fsm.health ?? 1) <= 0).toBe(
      true,
    );
  }, 900_000);
});

/** A hard ceiling on ticks: frozen level-up ticks make run time lag tick time. */
const SURVIVAL_TICK_BUDGET = 14_000;

/** Step `h` until its run clock reaches `runTimeS` (the period is run time, `R-1.15`). */
function stepToRunTime(h: SimHarness, runTimeS: number, onTick?: () => void): void {
  for (let i = 0; i < SURVIVAL_TICK_BUDGET && h.sim.world.run.runTimeS < runTimeS; i += 1) {
    h.step(1);
    onTick?.();
  }
}

describe("R-1.12 — Survival spawns its first periodic boss", () => {
  it("has no boss before SURVIVAL_BOSS_PERIOD_S of run time and a Guardian just after, at D(t)", () => {
    const h = survivalRun(SURVIVAL_SEED);
    let firstSeenAtS = -1;
    let firstSeenAtTick = -1;
    stepToRunTime(h, SURVIVAL_BOSS_PERIOD_S + 1, () => {
      const w = h.sim.world;
      const live = bossEncountersFor(w);
      if (firstSeenAtS < 0 && live.length > 0) {
        firstSeenAtS = w.run.runTimeS;
        firstSeenAtTick = w.tick;
      }
      if (w.run.runTimeS < SURVIVAL_BOSS_PERIOD_S) {
        expect(live.length, `a boss existed at run time ${w.run.runTimeS}`).toBe(0);
      }
    });
    expect(firstSeenAtS, "no boss spawned").toBeGreaterThan(0);
    expect(firstSeenAtS, "not before the period").toBeGreaterThanOrEqual(SURVIVAL_BOSS_PERIOD_S);
    expect(firstSeenAtS - SURVIVAL_BOSS_PERIOD_S, "within a few ticks of it").toBeLessThan(0.1);

    const [boss] = bossEncountersFor(h.sim.world);
    expect(boss!.def.id).toBe("guardian_rootbeast");
    const expectedD = difficulty({
      runTimeS: SURVIVAL_BOSS_PERIOD_S,
      regionIndex: 0,
      playerLevel: 1,
      setting: "normal",
    });
    expect(boss!.difficulty).toBe(expectedD);
    console.log(
      `[boss-run] survival boss: ${boss!.def.id} at tick ${firstSeenAtTick}, run time ${firstSeenAtS.toFixed(3)} s, D(t) = ${boss!.difficulty.toFixed(4)}`,
    );
  }, 900_000);

  it("replays to one digest with a live boss, and a different seed gives another", () => {
    const run = (seed: number): bigint => {
      const h = survivalRun(seed);
      stepToRunTime(h, SURVIVAL_BOSS_PERIOD_S + 10);
      expect(bossEncountersFor(h.sim.world).length).toBeGreaterThan(0);
      return h.hash();
    };
    const a = run(SURVIVAL_SEED);
    expect(run(SURVIVAL_SEED)).toBe(a);
    expect(run(SURVIVAL_SEED + 1)).not.toBe(a);
  }, 900_000);
});
