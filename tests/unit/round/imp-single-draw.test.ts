// R-19.5: a round start makes exactly one draw, and the preceding event is removed.
// An event that cannot take effect (the imp with no room) is taken out of the draw set
// before the draw instead of being redrawn after it.
import { expect, it } from "vitest";
import { blessingAura, treasureImp } from "@/content/events";
import { createRoundScratch } from "@/sim/round";
import { driveRound, fromRoundOne, roundRun } from "./round-harness";

function setup(previous: string | null, defs: Parameters<typeof driveRound>[1]) {
  const run = roundRun("survival", 7);
  const w = run.sim.world;
  const requests = run.sim.spawnScratch.requests;
  requests.count = requests.archetypeIds.length; // no room: the imp's canStart is false
  w.round.previousEventId = previous as never;
  const s = w.rng.STREAM_EVENT as { nextFloat(): number };
  const orig = s.nextFloat.bind(s);
  let draws = 0;
  s.nextFloat = () => {
    draws += 1;
    return orig();
  };
  driveRound(run, defs, 1, createRoundScratch());
  return { draws, eventId: w.round.eventId };
}

it("R-19.5: previous event and a blocked imp leave nothing to draw: no draw, no event", () => {
  expect(setup(blessingAura.id, [fromRoundOne(blessingAura), fromRoundOne(treasureImp)])).toEqual({
    draws: 0,
    eventId: null,
  });
});

it("R-19.5: with another eligible event, one draw picks it, never the imp or the previous event", () => {
  const other = { ...fromRoundOne(blessingAura), id: "zz_other" } as never;
  for (let i = 0; i < 5; i += 1) {
    const r = setup(blessingAura.id, [
      fromRoundOne(blessingAura),
      other,
      fromRoundOne(treasureImp),
    ]);
    expect(r).toEqual({ draws: 1, eventId: "zz_other" });
  }
});
