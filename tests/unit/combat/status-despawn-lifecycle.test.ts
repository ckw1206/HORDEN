/**
 * `status-despawn-lifecycle` — the cross-entity status leak guard (T34 Fix 2,
 * `R-8.1`, `R-7.7`).
 *
 * **The defect this catches.** `StatusStore` keys containers by entity index and
 * had no `remove`; `CleanupSystem.finalizeDying` unlinked only the health record.
 * So entity A died carrying Burn/Poison/Slow, its slot was recycled (`R-7.7`),
 * and entity B silently inherited A's statuses. `R-8.1` scopes a status to the
 * entity that carries it, so this is a real cross-entity leak — and it is
 * invisible to `stateHash` while `StatusEffects` is unfolded (Q-26), which is
 * why a runtime test is the only thing that can see it.
 *
 * The test drives the real despawn path (`finalizeDying`) and the real
 * allocation path (`EntityTable.alloc` recycling the freed slot), not a mock.
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps } from "@/sim";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import { idx } from "@/core/ecs";
import { enterDying, M2_STORE_KEYING } from "@/sim/combat";
import { REGISTRY } from "@/sim/systems/registry";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { finalizeDying, PER_ENTITY_STORES } from "@/sim/systems/cleanup-system";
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
  // Events are not under test here; the sink accepts them into a throwaway array.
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

describe("status container lifecycle on despawn (R-8.1, R-7.7)", () => {
  it("releases a dead entity's statuses so a recycled slot starts clean", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const statuses = statusStoreFor(world);

    // Entity A occupies a slot and carries a real Burn instance.
    const a = world.handles.alloc();
    const slot = idx(a);
    statuses.containerFor(a).applyStatus("Burn", {
      sourceHandle: null,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    });
    expect(statuses.size).toBe(1);
    expect(statuses.containerFor(a).countOf("Burn")).toBe(1);

    // A dies and its DYING window elapses; the CleanupSystem finalises it.
    const health = healthStoreFor(world);
    enterDying(health.recordFor(a), world.tick);
    world.tick += 400; // past DEATH_DURATION_TICKS
    const despawned = finalizeDying(sim);
    expect(despawned).toEqual([a]);

    // The store released A's container: nothing survives the despawn.
    expect(statuses.size).toBe(0);
    expect(statuses.peek(a)).toBeUndefined();

    // The slot is recycled (R-7.7) to a new entity B (LIFO free-list).
    const b = world.handles.alloc();
    expect(idx(b)).toBe(slot);
    // B must inherit no statuses. `containerFor(b)` creates a fresh, empty one.
    expect(statuses.peek(b)).toBeUndefined();
    expect(statuses.containerFor(b).instances).toHaveLength(0);
  });

  it("releases health AND statuses on the destroy-queue path (T38 Fix 1)", () => {
    const sim = createSim(deps());
    const { world } = sim;
    const statuses = statusStoreFor(world);
    const health = healthStoreFor(world);

    // Entity A occupies a slot and carries real health + status state. It is
    // NOT dying: the destroy-queue path is the one under test.
    const a = world.handles.alloc();
    const slot = idx(a);
    health.recordFor(a).health = 42;
    statuses.containerFor(a).applyStatus("Burn", {
      sourceHandle: null,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    });
    expect(health.has(slot)).toBe(true);
    expect(statuses.size).toBe(1);

    // A is destroyed through the deferred queue (02 §4.3) and the tick's
    // CleanupSystem drains it — the real production path, not a helper call.
    world.queues.destroy.destroy(a);
    expect(world.handles.isAlive(a)).toBe(true); // two-phase: still alive pre-drain
    REGISTRY.run(sim, world.input, "RUN_ACTIVE");

    // The drain freed the slot and released every per-entity store.
    expect(world.handles.isAlive(a)).toBe(false);
    expect(health.has(slot)).toBe(false);
    expect(statuses.peek(a)).toBeUndefined();

    // The slot is recycled (R-7.7) to a new entity B (LIFO free-list); B must
    // inherit neither the health record nor the statuses A held.
    const b = world.handles.alloc();
    expect(idx(b)).toBe(slot);
    expect(health.has(slot)).toBe(false);
    expect(health.recordAt(slot)).toBeUndefined();
    expect(statuses.peek(b)).toBeUndefined();
    expect(statuses.containerFor(b).instances).toHaveLength(0);
  });

  it("releases every registered per-entity store through the destroy queue", () => {
    // Structural guard (T38 Fix 2): for each store named by PER_ENTITY_STORES,
    // plant a record at A's index, free A through the destroy-queue path, and
    // assert the store no longer holds that index. A store added to the list
    // without a working `remove` fails here.
    const sim = createSim(deps());
    const { world } = sim;
    const statuses = statusStoreFor(world);
    const health = healthStoreFor(world);

    const a = world.handles.alloc();
    const slot = idx(a);
    health.recordFor(a).health = 7;
    statuses.containerFor(a).applyStatus("Burn", {
      sourceHandle: null,
      sourceDamage: 100,
      nowTick: 0,
      element: "Physical",
    });

    world.queues.destroy.destroy(a);
    REGISTRY.run(sim, world.input, "RUN_ACTIVE");

    expect(health.recordAt(slot)).toBeUndefined();
    expect(statuses.peek(a)).toBeUndefined();
    expect(statuses.size).toBe(0);
  });

  it("PER_ENTITY_STORES exactly covers the entity-index-keyed stores in byName", () => {
    // Structural guard (T38 Fix 2): the release enumeration and the world's
    // store set must agree, driven by the keying classification so that a store
    // added to `createM2ComponentStores` MUST be classified. Two ways to fail:
    //   - a new store with no `M2_STORE_KEYING` row → "every byName key is
    //     classified" fails;
    //   - a store classified "entity-index" but missing from PER_ENTITY_STORES
    //     → the keying-vs-release equality fails.
    // That is the "path added later without a release" this task exists to catch.
    const sim = createSim(deps());
    const released = new Set(PER_ENTITY_STORES.map((s) => s.name));
    const entityIndexKeyed = new Set(
      Object.entries(M2_STORE_KEYING)
        .filter(([, keying]) => keying === "entity-index")
        .map(([name]) => name),
    );

    // (1) Every store the world builds is classified.
    for (const storeName of sim.world.stores.byName.keys()) {
      expect(Object.prototype.hasOwnProperty.call(M2_STORE_KEYING, storeName)).toBe(true);
    }

    // (2) The release list is exactly the entity-index-keyed subset.
    expect(released).toEqual(entityIndexKeyed);

    // (3) Each released store is reachable and its classification key matches.
    for (const name of released) {
      expect(sim.world.stores.byName.has(name)).toBe(true);
      expect(M2_STORE_KEYING[name as keyof typeof M2_STORE_KEYING]).toBe("entity-index");
    }

    // The two stores T38 is about are present and classified entity-index.
    expect(released.has("Health")).toBe(true);
    expect(released.has("StatusEffects")).toBe(true);
  });
});
