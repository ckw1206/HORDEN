/**
 * The level-up offer the sim retains and the UI projection publishes (R-9.8,
 * R-9.9, `02` §9.2): `UiProjection.choice.candidates` is the candidate set the
 * generator returned — the one the `LevelUpOffered` event carried — and a
 * candidate chosen from it is accepted by `deliverLevelUpSelection`.
 *
 * Basis: seed 1 under `campaignTape` opens its first level-up screen near tick
 * 1334 (measured in `ui-projection.test.ts`); this test locates it by watching
 * state, so a different tick would still pass.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { campaignTape } from "../../../harness/driving-tape";
import { createUiProjection, publishUiProjection, publishUiProjectionIfDue } from "@/sim";
import { deliverLevelUpSelection } from "@/sim/progression";
import type { ChoiceCandidate, GameEvent } from "@/core/events";
import type { InputFrame } from "@/core/input";
import type { UpgradeDefId } from "@/core/ids";

const SEED = 1;

function run(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
}

function tapeFor(h: SimHarness): { at(seq: number): InputFrame } {
  return campaignTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    h.sim,
  );
}

/** Step until a `LevelUpOffered` event is seen; returns its candidates. */
function stepToOffer(h: SimHarness): readonly ChoiceCandidate[] {
  const tape = tapeFor(h);
  for (let i = 0; i < 4000; i += 1) {
    h.step(1, tape);
    const offered = h
      .drainEvents()
      .find((e): e is GameEvent<"LevelUpOffered"> => e.kind === "LevelUpOffered");
    if (offered !== undefined) return offered.candidates;
  }
  throw new Error("no level-up opened within 4000 ticks");
}

describe("level-up offer retention (R-9.9)", () => {
  it("publishes the candidates the LevelUpOffered event carried, with no allocation per publish", () => {
    const h = run();
    const candidates = stepToOffer(h);
    expect(candidates.length, "the offer is empty").toBeGreaterThan(0);

    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    expect(out.choice).toBeDefined();
    expect(out.choice!.candidates).toEqual(candidates);

    // The projection holds copies, never the sim's own objects or the event's.
    const run0 = h.sim.world.progression;
    expect(run0.openOffer).toEqual(candidates);
    for (let i = 0; i < candidates.length; i += 1) {
      expect(out.choice!.candidates[i]).not.toBe(run0.openOffer[i]);
      expect(out.choice!.candidates[i]).not.toBe(candidates[i]);
    }

    // A republish reuses the list and every candidate object in it.
    const list = out.choice!.candidates;
    const first = list.slice();
    publishUiProjection(h.sim, out);
    publishUiProjection(h.sim, out);
    expect(out.choice!.candidates).toBe(list);
    for (let i = 0; i < first.length; i += 1) expect(list[i]).toBe(first[i]);
    expect(list).toEqual(candidates);
  });

  it("accepts a published candidate: it is applied, the offer closes and the run resumes", () => {
    const h = run();
    const events: GameEvent[] = [];
    const candidates = stepToOffer(h);
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    const pick = out.choice!.candidates[candidates.length - 1]!;
    const run0 = h.sim.world.progression;
    const before = run0.appliedCounts.length;

    deliverLevelUpSelection(
      run0,
      { kind: "apply", upgradeDefId: pick.upgradeDefId },
      h.sim.world.slots,
    );
    expect(run0.levelUpState, "the selection was not accepted").toBe("LU_APPLY");
    expect(run0.openOffer, "the offer stayed open after a selection").toEqual([]);
    publishUiProjection(h.sim, out);
    expect(out.choice).toBeUndefined();

    const tape = tapeFor(h);
    for (let i = 0; i < 20; i += 1) {
      h.step(1, tape);
      events.push(...h.drainEvents());
    }
    const applied = events.filter(
      (e): e is GameEvent<"UpgradeApplied"> => e.kind === "UpgradeApplied",
    );
    expect(applied.map((e) => e.upgradeDefId)).toContain(pick.upgradeDefId as UpgradeDefId);
    expect(run0.appliedCounts.length).toBeGreaterThanOrEqual(before);
    expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
    expect(run0.openOffer).toEqual([]);
  });

  it("clears the offer on a skip", () => {
    const h = run();
    stepToOffer(h);
    const prog = h.sim.world.progression;
    expect(prog.openOffer.length).toBeGreaterThan(0);
    deliverLevelUpSelection(prog, { kind: "skip" });
    expect(prog.openOffer).toEqual([]);
  });

  it("treats a different offer at the same level and phase as a throttle edge", () => {
    // A queued multi-level shows its second offer at the level the first had: the
    // level and the phase are unchanged, so only the candidates can tell the
    // throttle (02 §9.2) that the screen changed.
    const h = run();
    stepToOffer(h);
    const prog = h.sim.world.progression;
    const out = createUiProjection();
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(publishUiProjectionIfDue(h.sim, out), "an unchanged offer republished").toBe(false);

    prog.openOffer[0] = { ...prog.openOffer[0]!, upgradeDefId: "another_offer" as UpgradeDefId };
    expect(publishUiProjectionIfDue(h.sim, out)).toBe(true);
    expect(out.choice!.candidates[0]!.upgradeDefId).toBe("another_offer");
  });
});

describe("level-up discard clears the open offer (R-9.13, R-9.9)", () => {
  it("R-9.13: the run reaching RUN_RESULTS during LU_PRESENT drops the queue and clears the retained offer", () => {
    const h = run();
    stepToOffer(h);
    const progression = h.sim.world.progression;
    // Non-vacuous: the screen is open and the offer is retained before the end.
    expect(progression.levelUpState).toBe("LU_PRESENT");
    expect(progression.openOffer.length).toBeGreaterThan(0);

    // The run ends while the screen is open. `LEVEL_UP → RUN_RESULTS` is not an
    // `R-1.14` edge, so the phase is written directly: this reproduces the state
    // `LevelUpSystem`'s `RUN_RESULTS` mask entry exists to handle.
    h.sim.world.run.phase = "RUN_RESULTS";
    h.step(1);

    expect(progression.openOffer, "the retained offer outlived the discarded level-up").toEqual([]);
    expect(progression.levelUpState).toBe("LU_IDLE");
    expect(progression.pendingLevelCount).toBe(0);
    expect(progression.pendingLevelUpSelection).toBeNull();

    // The UI projection carries no stale offer either.
    const out = createUiProjection();
    publishUiProjection(h.sim, out);
    expect(out.choice === undefined || out.choice.candidates.length === 0).toBe(true);
  });
});
