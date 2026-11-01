/**
 * `tests/determinism/abilities-hash` — the `04` §1672 clause ("the slot arrays")
 * made load-bearing for the M3 determinism gate (`14-testing.md` §6;
 * `15-roadmap.md` §3.1 gate condition 4). This is task 49's negative-direction
 * test, the same shape task 48 used one layer up for the applied-count map.
 *
 * **The defect this file closes (measured).** The run's ability layout lived in a
 * per-world `WeakMap` (`slotsByWorld`, `sim/abilities/ability-system`) that the
 * `R-16.5` hash could not see. So a run could **gain an ability, level it to 5,
 * evolve it — and the replay hash would not move**. The M3 gate requires "the
 * build replayed to the same hash", and the build's ability state was not in the
 * hash. The fix moves the layout onto `world.slots` and folds the slot arrays
 * (`04` §1672), so no side-channel can carry ability state the hash misses.
 *
 * **Why this is the test that would have caught it.** Each case mutates the
 * run's *real* ability layout through the run's own objects and path
 * (`startRunLoadout`, then `applyLevel`/`markEvolved`/`assignActiveSlot`), and
 * asserts the digest moves. Before the fix the world carried no layout, so the
 * hash could not see any of it.
 *
 * Determinism (`14` §3): explicit seed, fixed clock, the real `R-16.1` stream
 * factory; nothing reads a wall clock or an unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { stateHash } from "@/sim/hash";
import { createAbilityInstance, assignActiveSlot } from "@/sim/abilities";
import { startRunLoadout } from "@/sim/progression";
import { cinderBolt, pyreCataclysm } from "@/content/abilities";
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

function deps(runSeed = 0x5eed0049): SimDeps {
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

/** A sim whose run has a real starting loadout (`R-5.2`). */
function runSim(runSeed = 0x5eed0049): Sim {
  const sim = createSim(deps(runSeed));
  startRunLoadout(sim.world, cinderBolt, pyreCataclysm);
  return sim;
}

describe("determinism gate — the 04 §1672 slot-array fold (M3 gate condition 4)", () => {
  it("the positive direction holds: same seed + tape → same hash (R-16.5)", () => {
    const a = runSim();
    const b = runSim();
    stepSimulation(a, 30, NEUTRAL_INPUT);
    stepSimulation(b, 30, NEUTRAL_INPUT);
    expect(stateHash(a.world)).toBe(stateHash(b.world));
  });

  it("an ability added to a slot moves the hash (04 §1672)", () => {
    const a = runSim();
    const b = runSim();
    const added = createAbilityInstance(pyreCataclysm, 1, 1);
    expect(assignActiveSlot(a.world.slots!, added)).toBe(1);
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });

  it("an ability's level moving moves the hash (04 §1672)", () => {
    const a = runSim();
    const b = runSim();
    const instance = a.world.slots!.active[0]!;
    expect(instance.level).toBe(1);
    instance.applyLevel(5);
    expect(instance.level).toBe(5);
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });

  it("evolving an ability moves the hash (04 §1672)", () => {
    const a = runSim();
    const b = runSim();
    const instance = a.world.slots!.active[0]!;
    expect(instance.evolved).toBe(false);
    instance.markEvolved(instance.levelMax + 1);
    expect(instance.evolved).toBe(true);
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });

  it("a world with no loadout hashes differently from one with a loadout (04 §1672)", () => {
    // The null layout is a real state (run start has not run); it must fold, not
    // vanish, or a run that builds a loadout and one that never does would hash
    // identically.
    const withLoadout = runSim();
    const without = createSim(deps());
    expect(withLoadout.world.slots).not.toBeNull();
    expect(without.world.slots).toBeNull();
    expect(stateHash(withLoadout.world)).not.toBe(stateHash(without.world));
  });

  it("stepping the run keeps the ability-layout fold stable between two runs", () => {
    const a = runSim();
    const b = runSim();
    stepSimulation(a, 60, NEUTRAL_INPUT);
    stepSimulation(b, 60, NEUTRAL_INPUT);
    expect(stateHash(a.world)).toBe(stateHash(b.world));
  });
});
