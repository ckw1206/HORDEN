/**
 * `tests/determinism/round-events` — the round loop under the determinism gate
 * (R-19.4, R-19.5, R-16.2, R-16.4, R-16.5).
 *
 * - The same `(runSeed, tape)` gives the same event sequence, the same per-wave hashes
 *   and the same stream states twice; a different seed gives a different sequence
 *   (the control that the equality is not vacuous).
 * - A mutated `STREAM_EVENT` draw changes the hash, while the unmutated pair agrees.
 * - Stream isolation: with no event registered the loop draws nothing from `STREAM_EVENT`,
 *   and its only effects are the round count and the R-11.24 burst, so a run with no
 *   `RoundSystem` plus those two equals it; with the production registry the event itself
 *   is the only extra, and `STREAM_EVENT` has moved.
 *
 * Fixed seeds, the manual clock, the real stream factory; no wall clock.
 */

import { describe, expect, it } from "vitest";
import { ROUND_EVENT_DEFS } from "@/content/events";
import type { RoundEventDef, RoundEventId } from "@/content/keys";
import type { GameEvent } from "@/core/events";
import { createRngStreams, STREAM_EVENT, type RngStreamSet } from "@/core/rng";
import type { InputFrame } from "@/core/input";
import { stateHash } from "@/sim/hash";
import { drawRoundEvent } from "@/sim/round";
import { applyRoundBurst } from "@/sim/spawn";
import { REGISTRY, createSystemRegistry } from "@/sim/systems/registry";
import { createRoundSystem } from "@/sim/systems/round-system";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

const SEED = 0x15d37;

/** A fixed, non-trivial input tape: the player walks back and forth. */
const TAPE = {
  at(seq: number): InputFrame {
    return {
      move: { x: seq % 240 < 120 ? 1 : -1, y: seq % 360 < 180 ? 0 : 1 },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq,
    };
  },
};

function run(mode: "classic" | "survival", seed = SEED): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: seed,
    mode,
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

function streamsOf(h: SimHarness): RngStreamSet {
  return h.sim.world.rng as RngStreamSet;
}

/** Streams 0-3 (sim, combat, loot, choice), as 64-bit states. */
function gameplayStates(h: SimHarness): bigint[] {
  const s = streamsOf(h);
  return ["STREAM_SIM", "STREAM_COMBAT", "STREAM_LOOT", "STREAM_CHOICE"].map((n) =>
    s.peekState(n as never),
  );
}

interface Trace {
  readonly events: string[];
  readonly hashes: bigint[];
  readonly eventState: bigint;
}

/** Run a Survival world through `rounds` rounds on the tape, recording events and hashes. */
function trace(seed: number, rounds: number, mutate?: (h: SimHarness) => void): Trace {
  const h = run("survival", seed);
  mutate?.(h);
  const hashes: bigint[] = [];
  const events: string[] = [];
  for (let r = 0; r < rounds; r += 1) {
    h.step(1800, TAPE);
    hashes.push(h.hash());
    for (const e of h.drainEvents()) {
      if (e.kind === "RoundEventStarted") {
        const started = e as unknown as GameEvent<"RoundEventStarted">;
        events.push(`${started.roundIndex}:${started.eventId}`);
      }
    }
  }
  return { events, hashes, eventState: streamsOf(h).peekState(STREAM_EVENT) };
}

describe("R-19.5 / R-19.4 the event sequence is a function of (runSeed, tape)", () => {
  it("R-19.5: the same seed and tape give the same event sequence, wave hashes and STREAM_EVENT state twice", () => {
    const a = trace(SEED, 1);
    const b = trace(SEED, 1);
    expect(a.events.length).toBe(2);
    expect(a.events).toEqual(b.events);
    expect(a.hashes).toEqual(b.hashes);
    expect(a.eventState).toBe(b.eventState);
    expect(a.events[0]).toBe("1:blessing_aura");
  });

  it("R-19.5: the control: different seeds give different event sequences over the later rounds", () => {
    const sequences = new Set<string>();
    for (let seed = 1; seed <= 12; seed += 1) {
      const rng = createRngStreams(seed)[STREAM_EVENT];
      let previous: RoundEventId | null = null;
      const ids: string[] = [];
      for (let round = 1; round <= 6; round += 1) {
        const def = drawRoundEvent(ROUND_EVENT_DEFS, round, "survival", previous, rng);
        previous = def === null ? null : def.id;
        ids.push(def === null ? "none" : def.id);
      }
      sequences.add(ids.join(","));
    }
    expect(sequences.size).toBeGreaterThan(3);
  });

  it("R-19.5: no event repeats in two consecutive rounds across seeds", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      const rng = createRngStreams(seed)[STREAM_EVENT];
      let previous: RoundEventId | null = null;
      for (let round = 1; round <= 12; round += 1) {
        const def: RoundEventDef = drawRoundEvent(
          ROUND_EVENT_DEFS,
          round,
          "survival",
          previous,
          rng,
        )!;
        if (round > 1) expect(def.id).not.toBe(previous);
        previous = def.id;
      }
    }
  });
});

describe("R-16.5 a mutated STREAM_EVENT draw changes the hash", () => {
  it("R-16.5: an extra draw before round 1 changes the event state and the later hashes, the unmutated pair agrees", () => {
    const base = trace(SEED, 1);
    const same = trace(SEED, 1);
    const mutated = trace(SEED, 1, (h) => {
      streamsOf(h).STREAM_EVENT.nextFloat();
    });
    expect(same.hashes).toEqual(base.hashes);
    expect(mutated.eventState).not.toBe(base.eventState);
    expect(mutated.hashes[0]).not.toBe(base.hashes[0]);
  });
});

describe("R-19.4 / R-16.2 stream isolation", () => {
  /** Step `ticks` ticks through a registry built from the production one, `RoundSystem` swapped. */
  function stepWith(
    h: SimHarness,
    ticks: number,
    round: ReturnType<typeof createRoundSystem> | null,
  ) {
    const defs = REGISTRY.defs
      .filter((d) => d.id !== "RoundSystem")
      .concat(round === null ? [] : [round]);
    const registry = createSystemRegistry(defs);
    const { world } = h.sim;
    for (let i = 0; i < ticks; i += 1) {
      world.tick += 1;
      const frame = TAPE.at(world.tick);
      world.input = frame;
      registry.run(h.sim, frame, world.run.phase);
    }
  }

  const N = 1500;

  it("R-19.4: with no event registered the round loop is the round count and the R-11.24 burst, and draws nothing from STREAM_EVENT", () => {
    // The round loop is not inert without events: round 1 starts on the first tick and
    // adds R-11.24's burst to the spawn accumulator, which the ordinary director spends
    // (so STREAM_SIM moves). Applying exactly those two effects by hand to a run with no
    // RoundSystem must therefore reproduce the loop-with-no-event world, hash and streams;
    // anything else the loop did would break the equality.
    const baseline = run("classic");
    const emptied = run("classic");
    stepWith(baseline, 1, null);
    applyRoundBurst(baseline.sim.world.budget, 1);
    baseline.sim.world.round.roundIndex = 1;
    stepWith(baseline, N - 1, null);
    stepWith(emptied, N, createRoundSystem([]));
    expect(gameplayStates(emptied)).toEqual(gameplayStates(baseline));
    expect(streamsOf(emptied).peekState(STREAM_EVENT)).toBe(
      streamsOf(baseline).peekState(STREAM_EVENT),
    );
    expect(emptied.sim.world.round).toEqual(baseline.sim.world.round);
    expect(emptied.hash()).toBe(baseline.hash());

    // The controls: without the burst the runs differ, so the equality above is not
    // vacuous, and the loop alone (no event, no burst) does not leave the world as it was.
    const unburst = run("classic");
    stepWith(unburst, 1, null);
    unburst.sim.world.round.roundIndex = 1;
    stepWith(unburst, N - 1, null);
    expect(gameplayStates(unburst)).not.toEqual(gameplayStates(emptied));
    expect(unburst.hash()).not.toBe(emptied.hash());
  });

  it("R-19.4: with the production registry streams 0-3 equal the no-event loop's through round 1 and only STREAM_EVENT moved", () => {
    // The reference is the loop with no event registered (the same round count and
    // R-11.24 burst), so what differs is the event the production registry draws.
    const reference = run("classic");
    const full = run("classic");
    stepWith(reference, N, createRoundSystem([]));
    stepWith(full, N, createRoundSystem(ROUND_EVENT_DEFS));
    expect(full.sim.world.round.eventId === null || full.sim.world.round.roundIndex === 1).toBe(
      true,
    );
    expect(gameplayStates(full)).toEqual(gameplayStates(reference));
    expect(streamsOf(full).peekState(STREAM_EVENT)).not.toBe(
      streamsOf(reference).peekState(STREAM_EVENT),
    );
    // The control: the hash differs, because world.round and STREAM_EVENT are folded.
    expect(full.hash()).not.toBe(reference.hash());
    expect(stateHash(full.sim.world)).toBe(full.hash());
  });
});
