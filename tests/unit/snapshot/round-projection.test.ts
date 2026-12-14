/**
 * `UiProjection.round` and `choice.source` (`02` §9.2, R-19.1, R-19.7, R-19.10),
 * published from `world.round`. The round state is set directly: the oracle is the
 * state this test wrote, never the projection under test.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { campaignTape } from "../../harness/driving-tape";
import { createUiProjection, publishUiProjection, publishUiProjectionIfDue } from "@/sim";
import type { GameEvent } from "@/core/events";
import { TICKS_PER_SECOND } from "@/core/time";

function run(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 1, // D-694: seed 2 no longer opens a level-up within 4000 ticks
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
}

/** Step until a level-up screen is open (`LevelUpOffered`). */
function stepToOpenOffer(h: SimHarness): void {
  const tape = campaignTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    h.sim,
  );
  for (let i = 0; i < 4000; i += 1) {
    h.step(1, tape);
    if (h.drainEvents().some((e): e is GameEvent<"LevelUpOffered"> => e.kind === "LevelUpOffered"))
      return;
  }
  throw new Error("no level-up opened within 4000 ticks");
}

describe("UiProjection.round is published from world.round (R-19.1, R-19.7)", () => {
  it("is absent before the first round, then carries the index and the active event", () => {
    const h = run();
    const round = h.sim.world.round;
    const out = createUiProjection();

    publishUiProjection(h.sim, out);
    expect(out.round, "round is present before any round started").toBeUndefined();

    round.roundIndex = 3;
    publishUiProjection(h.sim, out);
    expect(out.round).toEqual({ index: 3 });

    round.eventId = "blessing_aura";
    round.eventTicksRemaining = 20 * TICKS_PER_SECOND;
    publishUiProjection(h.sim, out);
    expect(out.round).toEqual({
      index: 3,
      event: { id: "blessing_aura", remainingS: 20, durationS: 20 },
    });

    round.eventTicksRemaining = 5 * TICKS_PER_SECOND;
    publishUiProjection(h.sim, out);
    expect(out.round!.event).toEqual({ id: "blessing_aura", remainingS: 5, durationS: 20 });

    round.eventId = null;
    round.eventTicksRemaining = 0;
    publishUiProjection(h.sim, out);
    expect(out.round).toEqual({ index: 3 });
    expect(out.round!.event).toBeUndefined();
  });

  it("reuses its blocks and never writes the world it reads", () => {
    const h = run();
    const round = h.sim.world.round;
    round.roundIndex = 2;
    round.eventId = "demon_surge";
    round.eventTicksRemaining = 600;
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    const block = out.round;
    const event = out.round!.event;
    const before = h.hash();
    publishUiProjection(h.sim, out);
    expect(out.round).toBe(block);
    expect(out.round!.event).toBe(event);
    expect(h.hash()).toBe(before);
    expect(round.roundIndex).toBe(2);
    expect(round.eventTicksRemaining).toBe(600);
  });

  it("makes a new round or an event starting a transition edge of the throttled publish", () => {
    const h = run();
    const round = h.sim.world.round;
    const out = createUiProjection();
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(publishUiProjectionIfDue(h.sim, out), "nothing changed").toBe(false);

    round.roundIndex = 1;
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(out.round?.index).toBe(1);
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(false);

    round.eventId = "star_fall";
    round.eventTicksRemaining = 600;
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(out.round?.event?.id).toBe("star_fall");
  });
});

describe("UiProjection.choice.source (R-19.10)", () => {
  it("is level for an XP level-up and round when a pending round choice drives the offer", () => {
    const h = run();
    stepToOpenOffer(h);
    const world = h.sim.world;
    const out = createUiProjection();

    publishUiProjection(h.sim, out);
    expect(out.choice, "no choice open").toBeDefined();
    expect(out.choice!.source).toBe("level");
    expect(out.choice!.roundIndex).toBeUndefined();

    // The source is the one the open offer was retained with (R-19.10), so a round-end
    // offer is a different `openOfferSource`, not a queue count.
    world.round.roundIndex = 4;
    world.progression.openOfferSource = "round";
    publishUiProjection(h.sim, out);
    expect(out.choice!.source).toBe("round");
    expect(out.choice!.roundIndex).toBe(4);
    expect(out.choice!.level).toBe(world.progression.level);

    // A pending round choice that has not opened does not relabel an open level-up.
    world.progression.openOfferSource = "level";
    world.round.pendingRoundChoice = true;
    publishUiProjection(h.sim, out);
    expect(out.choice!.source).toBe("level");
    expect(out.choice!.roundIndex).toBeUndefined();

    world.round.pendingRoundChoice = false;
    publishUiProjection(h.sim, out);
    expect(out.choice!.source).toBe("level");
  });

  it("makes the source changing a transition edge of the throttled publish", () => {
    const h = run();
    stepToOpenOffer(h);
    const world = h.sim.world;
    const out = createUiProjection();
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(out.choice!.source).toBe("level");
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(false);

    world.progression.openOfferSource = "round";
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(out.choice!.source).toBe("round");
  });
});
