/**
 * `tests/determinism/hash-round-fold` — `R-16.5` folds the round state (`R-19.3`, `02`
 * §7.4 step 3c) and the `STREAM_EVENT` state (`R-16.1` index 5, `R-19.4`), and folds
 * nothing for `STREAM_COSMETIC`.
 *
 * Each direction is tested against a world that differs in exactly one thing:
 * - every `RoundState` leaf, mutated alone, moves the hash (delete a path from the fold
 *   and its row here fails);
 * - a draw on `STREAM_EVENT` moves the hash, a draw on `STREAM_COSMETIC` does not;
 * - the fold sits at step 3 beside the stage machine, after it;
 * - a tape replayed twice gives the same hash at every tick, and the hash moves from
 *   tick to tick (the control that the equality is not vacuous);
 * - a new world starts with the inert round state, and the round loop (`R-19.1`) moves
 *   `world.round` off that default within the first ticks while two runs of one tape
 *   keep it identical.
 *
 * Determinism (`14` §3): fixed seed, fixed clock, the real stream factory; no wall clock.
 */

import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim, type SimDeps, type World } from "@/sim";
import {
  stateHash,
  ROUND_STATE_PLACEMENT,
  WORLD_FIELD_FOLD_ORDER,
  WORLD_FIELD_PLACEMENT,
} from "@/sim/hash";
import { createRoundState, type RoundState } from "@/sim/round/types";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EntityHandle } from "@/core/ids";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";
import { buildGoldenFixture, replayTape } from "./replay-harness";

const NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

const SINK: EventSink = { emit: () => {} };

function freshSim(runSeed = 0x5eed0150): Sim {
  const deps: SimDeps = {
    rng: { create: (seed: number): RngStreams => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: SINK,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed,
      metaStats: {},
    },
  };
  return createSim(deps);
}

/** One mutation per `RoundState` leaf, each to a value other than the inert default. */
const ROUND_MUTATIONS: Readonly<Record<keyof RoundState, (round: RoundState) => void>> = {
  roundIndex: (r) => {
    r.roundIndex = 3;
  },
  eventId: (r) => {
    r.eventId = "demon_surge";
  },
  eventTicksRemaining: (r) => {
    r.eventTicksRemaining = 600;
  },
  eventImpHandle: (r) => {
    r.eventImpHandle = 9 as EntityHandle;
  },
  eventNextStarTick: (r) => {
    r.eventNextStarTick = 120;
  },
  eventTelegraphHandle: (r) => {
    r.eventTelegraphHandle = 11 as EntityHandle;
  },
  previousEventId: (r) => {
    r.previousEventId = "blessing_aura";
  },
  pendingRoundChoice: (r) => {
    r.pendingRoundChoice = true;
  },
  eventSpawnMult: (r) => {
    r.eventSpawnMult = 1.6;
  },
  eventXpMult: (r) => {
    r.eventXpMult = 2;
  },
  buffDamagePct: (r) => {
    r.buffDamagePct = 0.25;
  },
  buffRegenPerS: (r) => {
    r.buffRegenPerS = 2;
  },
};

const ROUND_FIELDS = Object.keys(ROUND_MUTATIONS) as (keyof RoundState)[];

describe("R-16.5 / R-19.3: world.round is folded", () => {
  it("a new world starts with the inert round state", () => {
    expect(freshSim().world.round).toEqual(createRoundState());
  });

  it.each(ROUND_FIELDS)("mutating world.round.%s changes the hash", (field) => {
    const world = freshSim().world;
    const before = stateHash(world);
    ROUND_MUTATIONS[field](world.round);
    expect(stateHash(world), `${field} does not reach the R-16.5 hash`).not.toBe(before);
  });

  it("the mutation table names exactly the fields RoundState has", () => {
    expect([...ROUND_FIELDS].sort()).toEqual(Object.keys(createRoundState()).sort());
    expect([...ROUND_FIELDS].sort()).toEqual(Object.keys(ROUND_STATE_PLACEMENT).sort());
  });

  it("two mutated fields give two different hashes (the fold distinguishes fields, not just 'something changed')", () => {
    const a = freshSim().world;
    const b = freshSim().world;
    a.round.roundIndex = 2;
    b.round.eventTicksRemaining = 2;
    expect(stateHash(a)).not.toBe(stateHash(b));
  });

  it("folds at step 3, after the stage machine and before the stores (02 §7.4 step 3c)", () => {
    const placement = WORLD_FIELD_PLACEMENT.round;
    expect(placement.hashed && placement.step).toBe("step3-run");
    const order = WORLD_FIELD_FOLD_ORDER as readonly string[];
    expect(order.indexOf("round")).toBe(order.indexOf("stage") + 1);
  });
});

describe("R-16.1 / R-16.5 / R-19.4: STREAM_EVENT is folded, STREAM_COSMETIC is not", () => {
  it("a draw on STREAM_EVENT changes the hash", () => {
    const world: World = freshSim().world;
    const before = stateHash(world);
    (world.rng as RngStreams).STREAM_EVENT.nextU32();
    expect(stateHash(world)).not.toBe(before);
  });

  it("setting the STREAM_EVENT state directly changes the hash", () => {
    const world = freshSim().world;
    const rng = world.rng as ReturnType<typeof createRngStreams>;
    const before = stateHash(world);
    rng.setState("STREAM_EVENT", rng.peekState("STREAM_EVENT") + 1n);
    expect(stateHash(world)).not.toBe(before);
  });

  it("a draw on STREAM_COSMETIC leaves the hash unchanged", () => {
    const world = freshSim().world;
    const before = stateHash(world);
    (world.rng as RngStreams).STREAM_COSMETIC.nextU32();
    expect(stateHash(world)).toBe(before);
  });
});

describe("R-19.3: the round state is stable across a replayed tape", () => {
  const TICKS = 8;

  it("replaying the golden tape twice gives the same hash at every tick", () => {
    const fixture = buildGoldenFixture();
    for (let k = 1; k <= TICKS; k++) {
      expect(replayTape(fixture, { maxTicks: k }).hash, `tick ${k}`).toBe(
        replayTape(fixture, { maxTicks: k }).hash,
      );
    }
  });

  it("the hash does move from tick to tick (the equality above is not a constant)", () => {
    const fixture = buildGoldenFixture();
    const hashes = new Set<bigint>();
    for (let k = 1; k <= TICKS; k++) hashes.add(replayTape(fixture, { maxTicks: k }).hash);
    expect(hashes.size).toBeGreaterThan(1);
  });

  it("R-19.1: the round loop owns world.round: it leaves the inert default and replays identically", () => {
    const a = freshSim();
    const b = freshSim();
    for (let i = 0; i < 120; i++) {
      stepSimulation(a, 1, NEUTRAL_INPUT);
      stepSimulation(b, 1, NEUTRAL_INPUT);
    }
    expect(a.world.round).not.toEqual(createRoundState());
    expect(a.world.round).toEqual(b.world.round);
  });
});
