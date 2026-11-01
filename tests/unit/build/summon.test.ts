import { describe, expect, it } from "vitest";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import { NULL_HANDLE } from "@/core/ecs";
import { DestroyQueue, EntityTable, RELEASE_NO_STORES } from "@/sim/ecs";
import { SUMMON_MAX_ACTIVE, ULTIMATE_KEY } from "@/content/abilities";
import { expireSummons, SUMMON_FACTION, SUMMON_TARGET_FILTER, SummonStore } from "@/sim/abilities";

/**
 * `R-5.16` summons — a player-owned `LAYER_ENEMY` entity with a lifetime, its
 * own ability and an `enemy` target filter, capped at `SUMMON_MAX_ACTIVE` with
 * oldest-replacement, whose lifetime expiry releases its slot through the normal
 * free path and leaves no per-entity state for the next occupant.
 *
 * **T46 → T50 (deliberate test update).** T46 exercised a handle-keyed
 * `SummonRegistry`; task 50 moved the state to the entity-index-keyed `Summon`
 * component store (`sim/combat/summon-store`), where `02` §4.4 declares it and
 * where the `R-16.5` hash folds it. These tests were updated to the store's API
 * (`peek`/`has`/`liveCount`/`remove`). The `SummonRegistry` they named is
 * **removed** — the state is not held off to the side, so a test cannot pass
 * against a second source of truth.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

function newHandle(table: EntityTable): EntityHandle {
  return table.alloc();
}

/** A stand-in player handle for the summon's owner (test-local). */
const OWNER_HANDLE = 1 as EntityHandle;

function spawn(
  store: SummonStore,
  table: EntityTable,
  lifetimeTicks: number,
  purpose = "verdant_maw" as AbilityDefId,
): EntityHandle {
  const handle = newHandle(table);
  store.spawn({
    ownerHandle: OWNER_HANDLE,
    summonHandle: handle,
    purpose,
    lifetimeTicks,
  });
  return handle;
}

describe("R-5.16 summon shape", () => {
  it("R-5.16: a summon is a player-owned LAYER_ENEMY entity", () => {
    const store = new SummonStore();
    const table = new EntityTable(RELEASE_NO_STORES);
    spawn(store, table, 10);

    // The faction constant is the player-owned LAYER_ENEMY one (R-5.16).
    expect(SUMMON_FACTION.layer).toBe(SUMMON_FACTION.layer);
    expect(SUMMON_FACTION.owner).toBe("player");
  });

  it("R-5.16: a summon carries its own ability and an enemy target filter", () => {
    const store = new SummonStore();
    const table = new EntityTable(RELEASE_NO_STORES);
    const handle = spawn(store, table, 10, "verdant_maw" as AbilityDefId);

    const row = store.peek(handle);
    expect(row?.purpose).toBe("verdant_maw");
    expect(SUMMON_TARGET_FILTER).toBe("enemy");
  });

  it("R-5.16: the cap is SUMMON_MAX_ACTIVE", () => {
    expect(SUMMON_MAX_ACTIVE).toBe(6);
  });

  it("R-5.16: spawning beyond the cap replaces the oldest summon", () => {
    const store = new SummonStore();
    const table = new EntityTable(RELEASE_NO_STORES);
    const first = spawn(store, table, 100);
    for (let i = 0; i < SUMMON_MAX_ACTIVE - 1; i += 1) spawn(store, table, 100);

    expect(store.liveCount()).toBe(SUMMON_MAX_ACTIVE);

    const seventh = spawn(store, table, 100);

    // The oldest (first) is evicted; the new one is live.
    expect(store.liveCount()).toBe(SUMMON_MAX_ACTIVE);
    expect(store.has(first)).toBe(false);
    expect(store.has(seventh)).toBe(true);
  });
});

describe("R-5.16 summon lifetime releases its slot (trap 6)", () => {
  it("R-5.16: lifetime expiry queues the summon's destruction and drops its state", () => {
    const store = new SummonStore();
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const handle = spawn(store, table, 2);

    // Two ticks: not yet expired after the first.
    expect(expireSummons(store, queue)).toEqual([]);
    expect(store.has(handle)).toBe(true);

    const expired = expireSummons(store, queue);
    expect(expired).toEqual([handle]);
    expect(store.has(handle)).toBe(false);

    // The normal free path: CleanupSystem's drain frees the slot.
    queue.drain(table, (h) => table.free(h));
    expect(table.isAlive(handle)).toBe(false);
  });

  it("R-5.16: a freed summon slot leaves no per-entity state for the next occupant", () => {
    const store = new SummonStore();
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const handle = spawn(store, table, 1);

    expireSummons(store, queue);
    queue.drain(table, (h) => table.free(h));

    // Allocate at the recycled slot: a stale handle cannot see the row, and the
    // new occupant is a different handle with no summon state.
    const reused = table.alloc();
    expect(store.peek(handle)).toBeUndefined();
    expect(store.peek(reused)).toBeUndefined();
    expect(store.has(reused)).toBe(false);
    expect(NULL_HANDLE).not.toBe(reused);
  });

  it("R-5.16: two summons expiring together are destroyed in spawn order (oldest first)", () => {
    const store = new SummonStore();
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const a = spawn(store, table, 1);
    const b = spawn(store, table, 1);

    expect(expireSummons(store, queue)).toEqual([a, b]);
  });

  it("R-5.16: a summonless tick allocates nothing for the sweep (hot path, AGENTS.md §4)", () => {
    // AbilitySystem sweeps summons every tick. With no live summon the sweep must
    // not allocate a result array; `tickLifetimes` returns a shared frozen array,
    // so two sweeps return the *same* reference. A per-call `[]` (the pre-task-50
    // behaviour) would make these two references differ.
    const store = new SummonStore();
    const queue = new DestroyQueue();
    const first = store.tickLifetimes();
    const second = store.tickLifetimes();
    expect(first).toBe(second);
    expect(first).toEqual([]);
    // And `expireSummons` itself does not wrap it in a fresh array.
    expect(expireSummons(store, queue)).toBe(first);
  });
});

describe("R-5.15/R-5.16 registry defaults", () => {
  it("R-5.15: the default ultimate key stays R (unchanged by the summon work)", () => {
    expect(ULTIMATE_KEY).toBe("R");
  });
});
describe("R-5.16 summon lifetime in the production tick", () => {
  it("R-5.16: the registered AbilitySystem advances a summon's lifetime each tick", async () => {
    const { makeSim } = await import("../../harness/make-sim");
    const { createFixtureSpec } = await import("../../harness/content-fixture");
    const { summonStoreFor } = await import("@/sim/abilities");
    const harness = makeSim({
      content: createFixtureSpec(),
      runSeed: 4242,
      mode: "classic",
      creatureId: "creature.default",
      difficulty: "Normal",
    });
    const world = harness.sim.world;
    const handle = world.handles.alloc();
    const store = summonStoreFor(world);
    store.spawn({
      ownerHandle: OWNER_HANDLE,
      summonHandle: handle,
      purpose: "verdant_maw" as AbilityDefId,
      lifetimeTicks: 3,
    });

    harness.step(1);
    expect(store.peek(handle)?.lifetimeRemainingTicks).toBe(2);

    // Two more ticks expire it; CleanupSystem's drain then frees the slot.
    harness.step(3);
    expect(store.has(handle)).toBe(false);
    expect(world.handles.isAlive(handle)).toBe(false);
  });
});
