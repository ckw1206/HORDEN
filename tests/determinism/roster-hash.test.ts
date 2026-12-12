/**
 * Co-op roster (D-672, stage 1): a solo run keeps its hash; extra players are hashed, placed
 * deterministically and found by the nearest-player rule.
 */
import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { stateHash } from "@/sim/hash";
import {
  PLAYER_LIMIT,
  nearestPlayer,
  playerCount,
  readPlayerPosition,
  type CoPlayerPosition,
} from "@/sim/player";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EnemyDefId } from "@/core/ids";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";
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

const at = (x: number): CoPlayerPosition => ({
  playerX: x,
  playerY: 0,
  playerZ: 0,
  playerVelX: 0,
  playerVelY: 0,
  playerVelZ: 0,
  playerGrounded: true,
  handle: 0,
});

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
    duo.world.progression.coPlayers[0]!.playerX += 1;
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
      coPlayers: [at(10), at(-10)],
    };
    expect(nearestPlayer(run, 9, 0)).toBe(1);
    expect(nearestPlayer(run, 1, 0)).toBe(0);
    expect(nearestPlayer(run, 0, 7)).toBe(0);
    expect(nearestPlayer({ ...run, coPlayers: [at(0)] }, 3, 3)).toBe(0);
  });

  it("steps each co-op player on its own input, deterministically", () => {
    const walk: InputFrame = { ...NEUTRAL, move: { x: 0, y: 1 } };
    const run = (): Sim => {
      const sim = make(2);
      for (let i = 0; i < 30; i += 1) stepSimulation(sim, 1, NEUTRAL, [walk]);
      return sim;
    };
    const a = run();
    const b = run();
    const idle = make(2);
    for (let i = 0; i < 30; i += 1) stepSimulation(idle, 1, NEUTRAL);
    const co = a.world.progression.coPlayers[0]!;
    const rest = idle.world.progression.coPlayers[0]!;
    expect(Math.hypot(co.playerX - rest.playerX, co.playerZ - rest.playerZ)).toBeGreaterThan(1);
    // Player 0 had no input in either run, so it did not move in either.
    expect(a.world.progression.playerX).toBe(idle.world.progression.playerX);
    expect(a.world.progression.playerZ).toBe(idle.world.progression.playerZ);
    expect(stateHash(a.world)).toBe(stateHash(b.world));
    expect(stateHash(a.world)).not.toBe(stateHash(idle.world));
  });

  it("gives every player its own Player and Health entity", () => {
    const sim = make(3);
    const handles = sim.world.progression.coPlayers.map((p) => p.handle);
    expect(handles.every((h) => h > 0)).toBe(true);
    expect(new Set(handles).size).toBe(2);
  });

  it("a co-op player collects the orb nearest to it, and XP is shared", () => {
    const sim = make(2);
    const run = sim.world.progression;
    const co = run.coPlayers[0]!;
    co.playerX = 60;
    co.playerZ = 60;
    const orb = run.orbPool.pool.acquire()!;
    orb.value = 5;
    orb.healAmount = 0;
    orb.magnetState = "idle";
    orb.x = co.playerX + 0.1;
    orb.y = 0;
    orb.z = co.playerZ;
    run.orbs.push(orb);
    const before = run.xpTotal;
    stepSimulation(sim, 1, NEUTRAL);
    expect(run.orbs.length).toBe(0);
    expect(run.xpTotal + (run.level - 1) * 1e6).toBeGreaterThan(before);
  });

  it("every living player casts the team build from its own position", () => {
    const fired: { owner: number; x: number }[] = [];
    const sim = createSim({
      rng: { create: (seed: number): RngStreams => createRngStreams(seed) },
      clock: createFixedClock(),
      content: createFixtureSpec().build(),
      events: {
        emit<K extends EventKind>(e: GameEvent<K>): void {
          const ev = e as unknown as { kind: string; ownerHandle: number; origin: { x: number } };
          if (ev.kind === "AbilityFired") fired.push({ owner: ev.ownerHandle, x: ev.origin.x });
        },
      },
      config: {
        mode: "classic",
        difficulty: "Normal",
        creatureId: "emberling",
        runSeed: 0x5eed0048,
        playerCount: 2,
      },
    });
    const co = sim.world.progression.coPlayers[0]!;
    co.playerX = 60;
    co.playerZ = 60;
    const requests = createSpawnRequestBuffer();
    requests.archetypeIds[0] = "basic_crawler" as EnemyDefId;
    requests.xs[0] = 62;
    requests.zs[0] = 60;
    requests.ds[0] = 1;
    requests.count = 1;
    drainSpawnRequests(sim.world, requests, sim.spawnDrainScratch);
    for (let i = 0; i < 90; i += 1) stepSimulation(sim, 1, NEUTRAL);
    const byCo = fired.filter((f) => f.owner === co.handle);
    expect(byCo.length).toBeGreaterThan(0);
    expect(byCo.every((f) => f.x === 60)).toBe(true);
  });
});
