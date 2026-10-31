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
import { enterDying } from "@/sim/combat";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { finalizeDying } from "@/sim/systems/cleanup-system";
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
});
