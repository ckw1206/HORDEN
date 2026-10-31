/**
 * `tests/determinism/replay` — the M1 replay gate (`14-testing.md` §6, stage 3;
 * `15-roadmap.md` §5 M1 T8; `02` §10.3).
 *
 * The gate: load one tape, replay it twice, and assert the `R-16.5` state hash
 * is **identical** across the two runs. That is the whole determinism bar
 * (`AGENTS.md` §4: "any value that differs between two runs of the same seed is
 * a defect").
 *
 * **The vacuity control.** Every assertion above is satisfied by a `hash()` that
 * returns a constant, so this file also runs a **third** replay whose tick is
 * mutated and asserts a **different** hash — without it the gate passes on a
 * constant (`14` §6, "the hash-mutation test"; the brief's requirement 4). A
 * fourth check proves the harness actually drives ticks: a run that skips
 * `stepSimulation` must NOT hash like a run that replays.
 *
 * Determinism of the test itself (`14` §3's two binding rules): the tape is a
 * committed fixture read from disk, the content registry is the fixed-version
 * stub, and nothing here reads a wall clock or an unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildContentRegistry } from "@/content/registry";
import {
  loadReplayFixture,
  replayTape,
  GOLDEN_RUN_SEED,
  NEUTRAL_INPUT,
  type ReplayFixture,
} from "./replay-harness";

/** The committed golden tape. The first committed tape is the format lock. */
const GOLDEN_TAPE = new URL("../fixtures/replays/golden.bin", import.meta.url);

describe("determinism/replay gate (02 §10.3, R-16.5)", () => {
  it("loads the committed golden tape and reports its header", () => {
    const fixture = loadReplayFixture(readFixtureBytes(GOLDEN_TAPE));
    expect(fixture.header.runSeed).toBe(GOLDEN_RUN_SEED);
    expect(fixture.header.contentVersion).toBe("fixture-v0");
    expect(fixture.tape.frames.length).toBeGreaterThan(0);
  });

  it("replaying the tape reproduces its recorded expectedHash exactly (02 §10.3, R-16.5)", () => {
    const fixture = loadReplayFixture(readFixtureBytes(GOLDEN_TAPE));
    const replay = replayTape(fixture);
    expect(replay.hash).toBe(fixture.header.expectedHash);
  });

  it("run A and run B: two replays of one tape hash identically (R-16.5, R-14.8)", () => {
    const fixture = loadReplayFixture(readFixtureBytes(GOLDEN_TAPE));

    const runA = replayTape(fixture);
    const runB = replayTape(fixture);

    expect(runB.hash).toBe(runA.hash);
    expect(runB.ticks).toBe(runA.ticks);
    expect(runA.ticks).toBe(fixture.tape.frames.length);
  });

  it("the vacuity control: a mutated tick produces a DIFFERENT hash (14 §6)", () => {
    const fixture = loadReplayFixture(readFixtureBytes(GOLDEN_TAPE));

    const runA = replayTape(fixture);
    // The third run steps one extra tick past the tape's end, so the tick
    // counter — R-16.5 step 1 — differs. If the hash were a constant, this
    // would (wrongly) equal runA and the gate would pass vacuously.
    const mutated = replayTape(fixture, { extraTicks: 1 });

    expect(mutated.hash).not.toBe(runA.hash);
    expect(mutated.ticks).toBe(runA.ticks + 1);
  });

  it("a tape with an extra input frame diverges — inputs are actually consumed", () => {
    const fixture = loadReplayFixture(readFixtureBytes(GOLDEN_TAPE));

    const runA = replayTape(fixture);
    const longer: ReplayFixture = {
      ...fixture,
      tape: {
        frames: [...fixture.tape.frames, { ...NEUTRAL_INPUT, seq: fixture.tape.frames.length }],
        at: (seq: number) => fixture.tape.at(seq),
      },
    };
    const runB = replayTape(longer);

    // The extra frame drives one more tick through the sim, so the replay
    // diverges. A harness that ignored the tape's frame count would not.
    expect(runB.hash).not.toBe(runA.hash);
    expect(runB.ticks).toBe(runA.ticks + 1);
  });

  it("a harness that never calls stepSimulation cannot hash like a real replay", () => {
    const fixture = loadReplayFixture(readFixtureBytes(GOLDEN_TAPE));

    const runA = replayTape(fixture);
    // Replay zero ticks: the sim is built but never stepped. This must differ
    // from the real replay — it is the control that proves `stepSimulation` is
    // actually driven, not that the harness merely constructs a sim.
    const neverStepped = replayTape(fixture, { maxTicks: 0 });

    expect(neverStepped.hash).not.toBe(runA.hash);
    expect(neverStepped.ticks).toBe(0);
  });

  it("refuses to replay a tape against content with a different version (R-16.8)", () => {
    const fixture = loadReplayFixture(readFixtureBytes(GOLDEN_TAPE));
    // A registry whose version differs from the tape's: the hash seed would
    // change, so this must fail loudly rather than replay to a hash that
    // silently means a different content set (`02` §10.3).
    const otherContent = buildContentRegistry({
      contentVersion: "fixture-v1",
      stores: {},
    });
    expect(() => replayTape(fixture, { content: otherContent })).toThrow(/fixture-v1/);
  });
});

/** Read a committed fixture from disk. No clock, no unseeded randomness. */
function readFixtureBytes(url: URL): Uint8Array {
  return new Uint8Array(readFileSync(fileURLToPath(url)));
}
