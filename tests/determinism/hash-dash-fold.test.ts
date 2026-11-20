/**
 * `tests/determinism/hash-dash-fold` — `R-16.5` folds the player's kinematic state (`R-3.8`,
 * `R-3.9`, `R-3.16`; `02` §4.4's `Player` row and the run row's vertical velocity and ground
 * flag).
 *
 * Each direction is tested against a world that differs in exactly one thing:
 * - every `Player` row field, mutated alone, moves the hash (drop a field from the fold and
 *   its row here fails);
 * - `playerVelY` and `playerGrounded`, mutated alone, move the hash;
 * - a new world holds the inert defaults, and a tape replayed twice gives the same hash at
 *   every tick while the hash still moves from tick to tick (the control that the equality is
 *   not a constant).
 *
 * Determinism (`14` §3): fixed seed, fixed clock, the real stream factory; no wall clock.
 */

import { describe, expect, it } from "vitest";
import { createSim, type Sim, type SimDeps } from "@/sim";
import { stateHash, HASHED_FIELDS } from "@/sim/hash";
import { PLAYER_STORE_FIELDS, type PlayerRow, type PlayerStore } from "@/sim/combat";
import { PLAYER_INITIAL_ROW } from "@/sim/player";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EventSink } from "@/core/contracts";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";
import { buildGoldenFixture, replayTape } from "./replay-harness";

const SINK: EventSink = { emit: () => {} };

function freshSim(runSeed = 0x5eed0200): Sim {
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

/** The player's slot and `Player` row in `sim`'s world. */
function playerRow(sim: Sim): { store: PlayerStore; index: number; row: PlayerRow } {
  const store = sim.world.stores.byName.get("Player") as PlayerStore;
  let found: { index: number; row: PlayerRow } | undefined;
  store.forEachRow((index, row) => {
    if (found === undefined) found = { index, row: { ...row } };
  });
  if (found === undefined) throw new Error("the world has no Player row");
  return { store, ...found };
}

/** One value per `Player` field, each different from the inert default of `0`. */
const PLAYER_MUTATIONS: Readonly<Record<keyof PlayerRow, number>> = {
  controllerState: 1,
  dashTicksLeft: 6,
  dashDirX: 1,
  dashDirZ: -1,
  dashCharges: 2,
  dashRechargeTicks: 90,
  coyoteTicks: 4,
  jumpBufferTicks: 5,
  stunTicksLeft: 36,
  stunImmunityTicksLeft: 90,
};

const PLAYER_FIELDS = Object.keys(PLAYER_MUTATIONS) as (keyof PlayerRow)[];

describe("R-16.5: the Player row, with its dash, coyote and buffer columns, is folded", () => {
  it("a new world's Player row is the inert row", () => {
    const { row } = playerRow(freshSim());
    expect(row).toEqual(PLAYER_INITIAL_ROW);
  });

  it.each(PLAYER_FIELDS)("mutating Player.%s alone changes the hash", (field) => {
    const sim = freshSim();
    const before = stateHash(sim.world);
    const { store, index, row } = playerRow(sim);
    store.set(index, { ...row, [field]: PLAYER_MUTATIONS[field] });
    expect(stateHash(sim.world), `Player.${field} does not reach the R-16.5 hash`).not.toBe(before);
  });

  it("the mutation table names exactly the fields the store and the manifest name", () => {
    expect([...PLAYER_FIELDS].sort()).toEqual([...PLAYER_STORE_FIELDS].sort());
    expect([...PLAYER_FIELDS].sort()).toEqual([...HASHED_FIELDS.Player].sort());
    expect([...PLAYER_FIELDS].sort()).toEqual(Object.keys(PLAYER_INITIAL_ROW).sort());
  });

  it("two different mutated fields give two different hashes", () => {
    const a = freshSim();
    const b = freshSim();
    const ra = playerRow(a);
    const rb = playerRow(b);
    ra.store.set(ra.index, { ...ra.row, dashTicksLeft: 3 });
    rb.store.set(rb.index, { ...rb.row, dashCharges: 3 });
    expect(stateHash(a.world)).not.toBe(stateHash(b.world));
  });
});

describe("R-16.5: the run row vertical velocity and ground flag are folded", () => {
  it("a new world holds the inert values", () => {
    const run = freshSim().world.progression;
    expect(run.playerVelY).toBe(0);
    expect(run.playerGrounded).toBe(true);
  });

  it("mutating playerVelY alone changes the hash", () => {
    const world = freshSim().world;
    const before = stateHash(world);
    world.progression.playerVelY = 4;
    expect(stateHash(world)).not.toBe(before);
  });

  it("mutating playerGrounded alone changes the hash", () => {
    const world = freshSim().world;
    const before = stateHash(world);
    world.progression.playerGrounded = false;
    expect(stateHash(world)).not.toBe(before);
  });
});

describe("R-16.5: the inert kinematic state is stable across a replayed tape", () => {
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
});
