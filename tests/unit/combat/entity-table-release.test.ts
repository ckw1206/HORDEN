/**
 * `entity-table-release` — the T40 guard that a slot free **is** a store
 * release, whichever way the slot is freed (`R-7.7`, `R-8.1`).
 *
 * **The defect this catches.** `EntityTable.free` was a public standalone free:
 * `sim.world.handles.free(handle)` freed the slot and released **nothing**, so
 * the next occupant inherited the dead entity's health record and statuses
 * (T34/T38/T39's leak, third instance). T40 fuses the release into `free` — the
 * world's table is constructed with `storeReleaseForWorld`, so any free releases.
 *
 * **This drives the path a running game uses**: the world's real table and its
 * real stores, through `createSim`, not a hand-built `EntityTable`. The direct
 * `world.handles.free(handle)` call below is the exact form the coordinator
 * reproduced against `dev` (`AssertionError: expected 1 to be +0`); the reverted
 * release (a table bound to `RELEASE_NO_STORES`) makes both cases fail.
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps } from "@/sim";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { idx, type EntityHandle } from "@/core/ecs";
import { healthStoreFor } from "@/sim/systems/health-system";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { releaseEntity } from "@/sim/systems/cleanup-system";
import {
  STREAM_CHOICE,
  STREAM_COMBAT,
  STREAM_COSMETIC,
  STREAM_LOOT,
  STREAM_SIM,
  type Rng,
  type RngFactory,
  type RngStreamName,
  type RngStreams,
} from "@/core/rng";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

function stream(seed: number): Rng {
  let state = seed >>> 0;
  return {
    nextU32(): number {
      state ^= state << 13;
      state ^= state >>> 17;
      state ^= state << 5;
      return state >>> 0;
    },
    nextFloat(): number {
      return this.nextU32() / 2 ** 32;
    },
  };
}

function rngFactory(): RngFactory {
  return {
    create(runSeed: number): RngStreams {
      const names: readonly RngStreamName[] = [
        STREAM_SIM,
        STREAM_COMBAT,
        STREAM_LOOT,
        STREAM_CHOICE,
        STREAM_COSMETIC,
      ];
      const streams = {} as Record<RngStreamName, Rng>;
      names.forEach((name, i) => {
        streams[name] = stream(runSeed + i + 1);
      });
      return streams as RngStreams;
    },
  };
}

function deps(): SimDeps {
  const events: GameEvent[] = [];
  const sink: EventSink = {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      events.push(event as GameEvent);
    },
  };
  return {
    rng: rngFactory(),
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: 12345,
      metaStats: {},
    },
  };
}

/** Give `handle` a real health record and a real status, the state a leak carries. */
function dirtyEntity(sim: ReturnType<typeof createSim>, handle: EntityHandle): void {
  healthStoreFor(sim.world).recordFor(handle).health = 42;
  statusStoreFor(sim.world).containerFor(handle).applyStatus("Burn", {
    sourceHandle: null,
    sourceDamage: 100,
    nowTick: 0,
    element: "Physical",
  });
}

describe("a slot free releases its per-entity stores, however it is freed (R-7.7, R-8.1)", () => {
  it("a direct world.handles.free releases health and statuses (T40)", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const health = healthStoreFor(world);
    const statuses = statusStoreFor(world);

    const a = world.handles.alloc();
    const slot = idx(a);
    dirtyEntity(sim, a);
    expect(health.has(slot)).toBe(true);
    expect(statuses.size).toBe(1);

    // The previously-leaking form: a direct free on the world's table.
    expect(world.handles.free(a)).toBe(true);

    // The release ran as part of the free: nothing survives.
    expect(health.has(slot)).toBe(false);
    expect(statuses.size).toBe(0);

    // The slot is recycled (R-7.7); the next occupant must see no stale state.
    const b = world.handles.alloc();
    expect(idx(b)).toBe(slot);
    expect(health.has(slot)).toBe(false);
    expect(health.recordAt(slot)).toBeUndefined();
    expect(statuses.peek(b)).toBeUndefined();
    expect(statuses.containerFor(b).instances).toHaveLength(0);
  });

  it("the production release point frees and releases every store (T40)", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const health = healthStoreFor(world);
    const statuses = statusStoreFor(world);

    const a = world.handles.alloc();
    const slot = idx(a);
    dirtyEntity(sim, a);

    // The single release point both production paths route through.
    expect(releaseEntity(sim, a)).toBe(true);

    expect(world.handles.isAlive(a)).toBe(false);
    expect(health.has(slot)).toBe(false);
    expect(statuses.size).toBe(0);
  });
});
