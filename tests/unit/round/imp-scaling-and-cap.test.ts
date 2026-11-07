/**
 * The Gilded Imp's scaling and its start gate (R-19.7, R-19.5, R-11.5, R-11.6, R-11.14).
 *
 * - R-19.7: the imp is "scaled by D like any non-boss (R-11.6)", so its spawn request
 *   carries the same `D` the director would use, not 1.
 * - R-19.5: an event that cannot take effect (the imp with no room to spawn) is redrawn
 *   once from `STREAM_EVENT`, then no event runs, so no banner is shown for nothing.
 */

import { afterAll, describe, expect, it } from "vitest";
import { blessingAura, treasureImp } from "@/content/events";
import { ENEMY_DEFS, type EnemyDef } from "@/content/enemies";
import { createRoundScratch } from "@/sim/round";
import { DIFFICULTY_SETTING_DEFAULT, difficulty, roundWaveOf } from "@/sim/spawn";
import { driveRound, fromRoundOne, ofKind, roundRun } from "./round-harness";

const stubsBefore = ENEMY_DEFS.length;
afterAll(() => {
  (ENEMY_DEFS as EnemyDef[]).length = stubsBefore;
});

describe("R-19.7 the imp is scaled by D (R-11.5, R-11.6)", () => {
  it("stamps the spawn request with the current D, which grows with the run clock", () => {
    const stamped: number[] = [];
    for (const runTimeS of [0, 240]) {
      const run = roundRun("survival");
      const { world } = run.sim;
      world.run.runTimeS = runTimeS;
      driveRound(run, [fromRoundOne(treasureImp)], 1, createRoundScratch());
      const requests = run.sim.spawnScratch.requests;
      expect(requests.count).toBe(1);
      const expected = difficulty({
        runTimeS,
        regionIndex: world.budget.regionIndex,
        playerLevel: world.progression.level,
        setting: DIFFICULTY_SETTING_DEFAULT,
        roundWave: roundWaveOf(world.budget.mode, world.stage.state, world.stage.waveIndex),
      });
      expect(requests.ds[0]).toBe(expected);
      stamped.push(requests.ds[0] as number);
    }
    expect(stamped[0]).toBeGreaterThanOrEqual(1);
    expect(stamped[1]).toBeGreaterThan(stamped[0] as number);
  });
});

describe("R-19.5 an event that cannot take effect is redrawn, then skipped", () => {
  /** Fill the spawn request buffer, so the imp has no room (the same refusal as R-11.14's cap). */
  function fillRequests(run: ReturnType<typeof roundRun>): void {
    const requests = run.sim.spawnScratch.requests;
    requests.count = requests.archetypeIds.length;
  }

  it("with only the imp eligible and no room, no event starts and no banner is emitted", () => {
    const run = roundRun("survival");
    fillRequests(run);
    const events = driveRound(run, [fromRoundOne(treasureImp)], 1, createRoundScratch());
    expect(run.sim.world.round.eventId).toBeNull();
    expect(ofKind(events, "RoundEventStarted")).toHaveLength(0);
  });

  it("with another event eligible and no room, the redraw never lands on the imp", () => {
    const defs = [fromRoundOne(blessingAura), fromRoundOne(treasureImp)];
    let sawImpWithRoom = false;
    for (let seed = 1; seed <= 24; seed += 1) {
      const full = roundRun("survival", seed);
      fillRequests(full);
      driveRound(full, defs, 1, createRoundScratch());
      expect(full.sim.world.round.eventId).toBe(blessingAura.id);

      const open = roundRun("survival", seed);
      driveRound(open, defs, 1, createRoundScratch());
      if (open.sim.world.round.eventId === treasureImp.id) sawImpWithRoom = true;
    }
    // The control moves: with room the imp is drawn for some seed.
    expect(sawImpWithRoom).toBe(true);
  });

  it("the redraw is deterministic: the same seed gives the same event", () => {
    const defs = [fromRoundOne(blessingAura), fromRoundOne(treasureImp)];
    const pick = (): string | null => {
      const run = roundRun("survival", 7);
      fillRequests(run);
      driveRound(run, defs, 1, createRoundScratch());
      return run.sim.world.round.eventId;
    };
    expect(pick()).toBe(pick());
  });
});
