/**
 * Co-op roster (D-672, stage 1): a solo run keeps its hash; extra players are hashed, placed
 * deterministically and found by the nearest-player rule.
 */
import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { stateHash } from "@/sim/hash";
import { PLAYER_LIMIT, nearestPlayer, playerCount, readPlayerPosition } from "@/sim/player";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { InputFrame } from "@/core/input";

const NEUTRAL: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function make(playerCount?: number): Sim {
  const deps: SimDeps = {
    rng: { create: (seed: number): RngStreams => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: {
      emit<K extends EventKind>(_e: GameEvent<K>): void {
        void _e;
      },
    },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: 0x5eed0048,
      ...(playerCount === undefined ? {} : { playerCount }),
    },
  };
  const sim = createSim(deps);
  stepSimulation(sim, 5, NEUTRAL);
  return sim;
}

describe("player roster", () => {
  it("a solo run hashes the same with or without an explicit playerCount of 1", () => {
    const a = make();
    const b = make(1);
    expect(playerCount(a.world.progression)).toBe(1);
    expect(a.world.progression.coPlayers).toEqual([]);
    expect(stateHash(a.world)).toBe(stateHash(b.world));
  });

  it("more players are hashed, and the same setup hashes the same", () => {
    const solo = make(1);
    const duo = make(2);
    expect(playerCount(duo.world.progression)).toBe(2);
    expect(stateHash(duo.world)).not.toBe(stateHash(solo.world));
    expect(stateHash(make(2).world)).toBe(stateHash(duo.world));
    duo.world.progression.coPlayers[0]!.x += 1;
    expect(stateHash(duo.world)).not.toBe(stateHash(make(2).world));
  });

  it("rejects a player count outside 1..PLAYER_LIMIT", () => {
    expect(() => make(0)).toThrow(RangeError);
    expect(() => make(PLAYER_LIMIT + 1)).toThrow(RangeError);
  });

  it("stands co-op players apart at stage entry and reads their positions", () => {
    const sim = make(3);
    const run = sim.world.progression;
    const p0 = { x: 0, y: 0, z: 0 };
    const p2 = { x: 0, y: 0, z: 0 };
    expect(readPlayerPosition(run, 0, p0)).toBe(true);
    expect(readPlayerPosition(run, 2, p2)).toBe(true);
    expect(readPlayerPosition(run, 3, p2)).toBe(false);
    expect(p2.x - p0.x).toBeCloseTo(3);
  });

  it("nearestPlayer picks the closest and breaks ties to the lowest index", () => {
    const run = {
      playerX: 0,
      playerY: 0,
      playerZ: 0,
      coPlayers: [
        { x: 10, y: 0, z: 0 },
        { x: -10, y: 0, z: 0 },
      ],
    };
    expect(nearestPlayer(run, 9, 0)).toBe(1);
    expect(nearestPlayer(run, 1, 0)).toBe(0);
    expect(nearestPlayer(run, 0, 7)).toBe(0);
    expect(nearestPlayer({ ...run, coPlayers: [{ x: 0, y: 0, z: 0 }] }, 3, 3)).toBe(0);
  });
});
