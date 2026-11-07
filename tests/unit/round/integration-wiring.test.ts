/**
 * Round-loop wiring: the places the round system meets the rest of the sim
 * (R-11.24 burst, R-11.5 region index, R-19.7 blessing buffs, the UI projection's
 * round readers, and the single declaration site of the imp's constants).
 */

import { describe, expect, it } from "vitest";
import * as balance from "@/content/balance";
import {
  ROUND_BURST_BASE_POINTS,
  ROUND_BURST_STEP_POINTS,
  WAVE_DURATION_S,
} from "@/content/balance";
import * as eventConstants from "@/content/events/constants";
import { blessingAura, ROUND_EVENT_DEFS, treasureImp } from "@/content/events";
import type { HealthStore } from "@/sim/combat";
import { createUiProjection, publishUiProjection } from "@/sim";
import { runDamagePctPool } from "@/sim/progression";
import { createRoundScratch } from "@/sim/round";
import { driveRound, fromRoundOne, roundRun } from "./round-harness";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

describe("single declaration site (AGENTS.md §1)", () => {
  it("TREASURE_IMP_ESSENCE is declared in content/balance and not again in content/events", () => {
    expect(balance.TREASURE_IMP_ESSENCE).toBe(25);
    expect(Object.keys(eventConstants)).not.toContain("TREASURE_IMP_ESSENCE");
    expect(treasureImp.effect.params["essence"]).toBe(balance.TREASURE_IMP_ESSENCE);
  });
});

describe("R-11.24 round burst at round start", () => {
  it("R-11.24: each round start adds BASE + STEP x (round - 1) points to the accumulator", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    world.budget.budget = 0;
    const scratch = createRoundScratch();
    driveRound(run, [], 1, scratch);
    expect(world.round.roundIndex).toBe(1);
    expect(world.budget.budget).toBe(ROUND_BURST_BASE_POINTS);

    world.run.runTimeS = WAVE_DURATION_S;
    driveRound(run, [], 1, scratch);
    expect(world.round.roundIndex).toBe(2);
    expect(world.budget.budget).toBe(
      ROUND_BURST_BASE_POINTS + ROUND_BURST_BASE_POINTS + ROUND_BURST_STEP_POINTS,
    );
  });
});

describe("R-11.5 region index reaches the director", () => {
  it("R-11.5: a Classic run starts the director in region 1 and Survival in region 0", () => {
    expect(roundRun("classic").sim.world.budget.regionIndex).toBe(1);
    expect(roundRun("survival").sim.world.budget.regionIndex).toBe(0);
  });

  it("R-11.5: the portal transition writes the new region index to the director", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xc1a5_51c0,
      mode: "classic",
      creatureId: "fix_creature",
      difficulty: "Normal",
    });
    const { world } = h.sim;
    expect(world.budget.regionIndex).toBe(1);
    // Hold the player on region 1's portal anchor with the portal live, as the portal
    // charge test does, and let the stage system complete the transition.
    world.stage.state = "PORTAL_SPAWNED";
    world.stage.portalLive = true;
    world.progression.playerX = 25;
    world.progression.playerZ = -25;
    for (let i = 0; i < 400 && world.stage.regionIndex < 2; i += 1) h.step(1);
    expect(world.stage.regionIndex).toBe(2);
    expect(world.budget.regionIndex).toBe(2);
  });
});

describe("R-19.7 Dawn Blessing buffs have readers", () => {
  it("R-6.2: the event's damagePct is one more entry of the player damage pool", () => {
    const run = roundRun("survival");
    const base = runDamagePctPool(run.sim.world.progression);
    expect(runDamagePctPool(run.sim.world.progression, 0.25)).toBeCloseTo(base + 0.25, 12);
  });

  it("R-6.2/R-19.7: a player projectile's damage pool carries buffDamagePct", () => {
    /** The `pctPool` of the first player-sourced damage instance of a run with `buff` set. */
    function firstPool(buff: number): number {
      const run = makeSim({
        content: createFixtureSpec().build(),
        runSeed: 0xc1a5_51c0,
        mode: "classic",
        creatureId: "emberling",
        difficulty: "Normal",
        answerLevelUps: true,
      });
      const { world } = run.sim;
      const player = world.handles.handleAt(1);
      const queue = world.queues.damage;
      const enqueue = queue.enqueue.bind(queue);
      let pool: number | null = null;
      queue.enqueue = (instance): void => {
        if (pool === null && instance.sourceHandle === player) pool = instance.pctPool;
        enqueue(instance);
      };
      const tape = {
        at: (seq: number) => ({
          move: { x: 1, y: 0 },
          aimYaw: 0,
          aimPitch: 0,
          buttons: 0,
          pressed: 0,
          seq,
        }),
      };
      for (let i = 0; i < 6000 && pool === null; i += 1) {
        world.round.buffDamagePct = buff; // overrides any event-set value, so only the pool entry differs
        run.step(1, tape);
      }
      if (pool === null) throw new Error("no player damage in 6000 ticks");
      return pool;
    }
    const plain = firstPool(0);
    expect(firstPool(0.25)).toBeCloseTo(plain + 0.25, 12);
  });

  it("R-19.7: regen heals the player 2 HP per second while the event is active and stops at its end", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const health = world.stores.byName.get("Health") as HealthStore;
    const player = world.handles.handleAt(1);
    const record = health.recordFor(player);
    record.health = 10;
    const defs = [fromRoundOne(blessingAura)];
    const scratch = createRoundScratch();

    driveRound(run, defs, 1, scratch); // start: the buff is set, nothing heals yet
    expect(record.health).toBe(10);
    driveRound(run, defs, 60, scratch);
    expect(record.health).toBeCloseTo(12, 6); // 2 HP/s over 60 ticks

    driveRound(run, defs, 2000, scratch); // the event ends well inside this window
    expect(world.round.eventId).toBeNull();
    const after = record.health;
    driveRound(run, defs, 120, scratch);
    expect(record.health).toBe(after);
  });
});

describe("UI projection round readers (R-19.9, R-19.10, R-19.7)", () => {
  function openOffer(source: "level" | "round", pendingRoundChoice: boolean) {
    const run = roundRun("survival");
    const { world } = run.sim;
    world.progression.levelUpState = "LU_PRESENT";
    world.progression.openOfferSource = source;
    world.round.pendingRoundChoice = pendingRoundChoice;
    world.round.roundIndex = 2;
    world.run.phase = "LEVEL_UP";
    const hud = createUiProjection();
    publishUiProjection(run.sim, hud);
    return hud;
  }

  it("R-19.9: choice.source is the offer's retained source, not inferred from pendingRoundChoice", () => {
    expect(openOffer("round", false).choice?.source).toBe("round");
    expect(openOffer("level", true).choice?.source).toBe("level");
  });

  it("R-19.7: round.event.durationS is the event record's durationS, whatever tick it is first seen on", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    world.round.roundIndex = 2;
    world.round.eventId = "treasure_imp";
    world.round.eventTicksRemaining = 7; // first observed mid-event
    const hud = createUiProjection();
    publishUiProjection(run.sim, hud);
    const def = ROUND_EVENT_DEFS.find((d) => d.id === "treasure_imp")!;
    expect(hud.round?.event?.durationS).toBe(def.durationS);
    expect(hud.round?.event?.remainingS).toBeCloseTo(7 / 60, 9);
  });
});
