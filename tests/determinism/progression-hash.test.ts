/**
 * `tests/determinism/progression-hash` — the `R-16.5` step 4 clause ("the player
 * level and XP"), made load-bearing for the M3 determinism gate (`14-testing.md`
 * §6). A negative-direction test.
 *
 * **What it guards.** `RunProgression` is a `World` member and `stateHash(world)`
 * reads it, so **there is no argument a caller can forget**: a run that levels up
 * 49 times moves the replay hash.
 *
 * **Why this is the test that would have caught it.** The hash must differ
 * between two runs that reach different progression states, driven through the
 * *run's own* award path — not by passing a literal to the hash. Before the fix
 * the world carried no progression row, so this test could not even name the
 * run's progression through the world; the constant was all a caller had.
 *
 * Determinism (`14` §3): explicit seed, fixed clock, the real `R-16.1` stream
 * factory; nothing reads a wall clock or an unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { awardXp } from "@/sim/progression";
import { stateHash } from "@/sim/hash";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";

const NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function capturingSink(): EventSink {
  return {
    emit<K extends EventKind>(_event: GameEvent<K>): void {
      void _event;
    },
  };
}

function deps(runSeed = 0x5eed0048): SimDeps {
  return {
    rng: { create: (runSeed: number): RngStreams => createRngStreams(runSeed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: capturingSink(),
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed,
      metaStats: {},
    },
  };
}

/** A sim stepped through a real run, with its progression driven by the run. */
function runSim(runSeed = 0x5eed0048): Sim {
  const sim = createSim(deps(runSeed));
  stepSimulation(sim, 5, NEUTRAL_INPUT);
  return sim;
}

describe("determinism gate — the R-16.5 step 4 progression fold (M3 gate condition 4)", () => {
  it("two runs that reach different progression states hash differently", () => {
    // Same seed, same inputs, same tick — the ONLY difference is progression.
    const levelled = runSim();
    const control = runSim();

    // Drive the run's REAL progression through its own award path (R-9.7): the
    // XP is banked, thresholds are crossed, `level` rises. No literal is passed
    // to the hash — the world is the only input.
    awardXp(levelled.world.progression, 10_000);

    expect(levelled.world.progression.level).toBeGreaterThan(1);
    expect(stateHash(levelled.world)).not.toBe(stateHash(control.world));
  });

  it("level alone moves the hash (R-16.5 step 4)", () => {
    const a = runSim();
    const b = runSim();
    // Identical worlds; raise only the level field of one run's progression.
    a.world.progression.level += 1;
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });

  it("XP alone moves the hash (R-16.5 step 4)", () => {
    const a = runSim();
    const b = runSim();
    a.world.progression.xpTotal += 5;
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });

  it("the applied-count map moves the hash (04 §1672, R-10.11)", () => {
    const a = runSim();
    const b = runSim();
    a.world.progression.appliedCounts.push({ id: "fix_upgrade", count: 1 });
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });

  it("carried player velocity moves the hash, and is the only difference between the runs (R-16.5, 02 §7.4.1 Velocity row)", () => {
    // The divergence this closes: two worlds with equal hashes but different
    // carried velocity integrate to different positions on the next tick.
    const a = runSim();
    const b = runSim();
    stepSimulation(a, 10, NEUTRAL_INPUT);
    stepSimulation(b, 10, NEUTRAL_INPUT);
    expect(stateHash(a.world)).toBe(stateHash(b.world));

    b.world.progression.playerVelX = 5;
    expect(stateHash(a.world), "playerVelX is folded").not.toBe(stateHash(b.world));

    b.world.progression.playerVelX = 0;
    expect(stateHash(a.world), "restoring the velocity restores the hash").toBe(stateHash(b.world));
    b.world.progression.playerVelZ = -3;
    expect(stateHash(a.world), "playerVelZ is folded").not.toBe(stateHash(b.world));

    // The consequence the hash must predict: the carried velocity changes the
    // next tick's position, so equal-hash worlds cannot disagree afterwards.
    stepSimulation(a, 1, NEUTRAL_INPUT);
    stepSimulation(b, 1, NEUTRAL_INPUT);
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });

  it("the positive direction still holds: same seed + tape → same hash (R-16.5)", () => {
    const a = runSim();
    const b = runSim();
    expect(stateHash(a.world)).toBe(stateHash(b.world));
  });

  it("stepping the run with the real progression system keeps the hash stable", () => {
    // The fold must stay a pure function of sim state: stepping two identically
    // seeded runs to the same tick hashes identically, progression included.
    const a = runSim();
    const b = runSim();
    stepSimulation(a, 30, NEUTRAL_INPUT);
    stepSimulation(b, 30, NEUTRAL_INPUT);
    expect(stateHash(a.world)).toBe(stateHash(b.world));
  });
});
