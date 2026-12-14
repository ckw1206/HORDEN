/**
 * Ashen Highlands gate (`07b` §8, `R-26.1`, `R-26.5`): the play bot drives a seeded Classic run on
 * `map_ashen_highlands` through region 1 into region 2, where the gate runs `guardian_rootbeast`
 * unchanged (`R-1.8`), and on into region 3, where `finalboss_rootheart` starts (`R-13.6`). No
 * invulnerability and no state writes. The same seed replays to the same ticks (`R-16.5`).
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { PlayBot, driveRun } from "../harness/play-bot";

/**
 * Measured on Normal on linux/amd64: the lowest seed that passes under D-583's procedure
 * (seeds scanned ascending from 1; seed 1 stops before region 3), reaches both gate encounters with
 * the spawn director running in every region (R-13.5, D-569). Re-scanned after the 0.8 s walk-in
 * portal (R-1.9) and the tick-delayed ultimate impacts (R-5.19) changed the bot's runs; seeds 2, 6,
 * 9 and 11 of 1 to 12 then reached region 3. Re-scanned after Thunderfall joined the Mage's pool
 * and Shock became paralysis (D-661, D-662): seed 5 was the lowest of 1 to 8 that reached region 3. D-651's Ember Mote and Flame Nova changes moved it: seed 1 then reached both gates. Re-scanned after the spawn ring began following the player (SPAWN_BASE_RATE 0.45): seeds 1 and 2 stop short, seed 3 is the lowest that reaches both. Re-scanned after D-694's flow
 * field: seeds 1 to 6 stop short, seed 7 is the lowest that reaches both. Re-scanned after a
 * melee swing began missing a target that left its reach (R-11.10) and Thunder Stomp was
 * shortened: seeds 1 to 10 stop short, seed 11 is the lowest that reaches both. Re-scanned after D-711's level-up cards for the pool skills: seeds 1 to 6 stop short, seed 7 is the lowest that reaches both.
 */
const SEED = 7;
const MAX_TICKS = 100_000;

function playToFinalBoss(seed: number) {
  const sim = createRunSim(
    {
      runSeed: seed,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
      mapId: "map_ashen_highlands",
    },
    loadRunContent(),
    { emit: () => undefined },
  );
  const bot = new PlayBot(sim, loadRunContent(), "normal");
  const w = sim.world;
  const regionsSeen: string[] = [];
  let guardianTick = -1;
  let finalTick = -1;
  driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), {
    maxTicks: MAX_TICKS,
    onTick: () => {
      if (regionsSeen[regionsSeen.length - 1] !== w.stage.regionId)
        regionsSeen.push(w.stage.regionId);
      const atGate = w.stage.state === "GATE_ENCOUNTER" && bot.bossCount() > 0;
      if (guardianTick < 0 && w.stage.regionIndex === 2 && atGate) guardianTick = w.tick;
      if (w.stage.regionIndex === 3 && atGate) {
        finalTick = w.tick;
        return true;
      }
      return false;
    },
  });
  return { regionsSeen, guardianTick, finalTick };
}

describe("Ashen Highlands: a seeded Classic run reaches its Guardian and its final boss", () => {
  it("R-26.1/R-26.5: regions 1, 2, 3 in order; the gate bosses start in regions 2 and 3", () => {
    const a = playToFinalBoss(SEED);
    expect(a.regionsSeen).toEqual([
      "region_ashen_foothills",
      "region_ashen_caldera",
      "region_cinder_throne",
    ]);
    expect(a.guardianTick).toBeGreaterThan(0);
    expect(a.finalTick).toBeGreaterThan(a.guardianTick);
    // R-16.5: the same seed replays to the same ticks.
    expect(playToFinalBoss(SEED)).toEqual(a);
  }, 120_000);
});
