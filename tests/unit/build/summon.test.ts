import { describe, expect, it } from "vitest";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import { NULL_HANDLE } from "@/core/ecs";
import { DestroyQueue, EntityTable, RELEASE_NO_STORES } from "@/sim/ecs";
import { SUMMON_MAX_ACTIVE, ULTIMATE_KEY } from "@/content/abilities";
import { expireSummons, SUMMON_FACTION, SummonRegistry } from "@/sim/abilities";

/**
 * `R-5.16` summons — a player-owned `LAYER_ENEMY` entity with a lifetime, its
 * own ability and an `enemy` target filter, capped at `SUMMON_MAX_ACTIVE` with
 * oldest-replacement, whose lifetime expiry releases its slot through the normal
 * free path and leaves no per-entity state for the next occupant.
 *
 * The registry is handle-keyed and generation-safe (the `TriggerBus.byOwner`
 * precedent), so a recycled slot's new occupant cannot read the summon's row.
 * That property is the one trap 6 requires, and it is tested with a real
 * `EntityTable` + `DestroyQueue`, not a mock.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

function newHandle(table: EntityTable): EntityHandle {
  return table.alloc();
}

/** A stand-in player handle for the summon's owner (test-local). */
const OWNER_HANDLE = 1 as EntityHandle;

function spawn(
  reg: SummonRegistry,
  table: EntityTable,
  lifetimeTicks: number,
  abilityDefId = "verdant_maw" as AbilityDefId,
): EntityHandle {
  const handle = newHandle(table);
  reg.spawn({
    ownerHandle: OWNER_HANDLE,
    summonHandle: handle,
    abilityDefId,
    targetFilter: "enemy",
    lifetimeTicks,
  });
  return handle;
}

describe("R-5.16 summon shape", () => {
  it("R-5.16: a summon is a player-owned LAYER_ENEMY entity", () => {
    const reg = new SummonRegistry();
    const table = new EntityTable(RELEASE_NO_STORES);
    const handle = spawn(reg, table, 10);

    const state = reg.get(handle);
    expect(state?.faction.layer).toBe(SUMMON_FACTION.layer);
    expect(state?.faction.owner).toBe("player");
  });

  it("R-5.16: a summon carries its own ability and an enemy target filter", () => {
    const reg = new SummonRegistry();
    const table = new EntityTable(RELEASE_NO_STORES);
    const handle = spawn(reg, table, 10, "verdant_maw" as AbilityDefId);

    const state = reg.get(handle);
    expect(state?.abilityDefId).toBe("verdant_maw");
    expect(state?.targetFilter).toBe("enemy");
  });

  it("R-5.16: the cap is SUMMON_MAX_ACTIVE", () => {
    expect(SUMMON_MAX_ACTIVE).toBe(6);
  });

  it("R-5.16: spawning beyond the cap replaces the oldest summon", () => {
    const reg = new SummonRegistry();
    const table = new EntityTable(RELEASE_NO_STORES);
    const first = spawn(reg, table, 100);
    for (let i = 0; i < SUMMON_MAX_ACTIVE - 1; i += 1) spawn(reg, table, 100);

    expect(reg.liveCount()).toBe(SUMMON_MAX_ACTIVE);

    const seventh = spawn(reg, table, 100);

    // The oldest (first) is evicted; the new one is live.
    expect(reg.liveCount()).toBe(SUMMON_MAX_ACTIVE);
    expect(reg.has(first)).toBe(false);
    expect(reg.has(seventh)).toBe(true);
  });
});

describe("R-5.16 summon lifetime releases its slot (trap 6)", () => {
  it("R-5.16: lifetime expiry queues the summon's destruction and drops its state", () => {
    const reg = new SummonRegistry();
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const handle = spawn(reg, table, 2);

    // Two ticks: not yet expired after the first.
    expect(expireSummons(reg, queue)).toEqual([]);
    expect(reg.has(handle)).toBe(true);

    const expired = expireSummons(reg, queue);
    expect(expired).toEqual([handle]);
    expect(reg.has(handle)).toBe(false);

    // The normal free path: CleanupSystem's drain frees the slot.
    queue.drain(table, (h) => table.free(h));
    expect(table.isAlive(handle)).toBe(false);
  });

  it("R-5.16: a freed summon slot leaves no per-entity state for the next occupant", () => {
    const reg = new SummonRegistry();
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const handle = spawn(reg, table, 1);

    expireSummons(reg, queue);
    queue.drain(table, (h) => table.free(h));

    // Allocate at the recycled slot: a stale handle cannot see the row, and the
    // new occupant is a different handle with no summon state.
    const reused = table.alloc();
    expect(reg.get(handle)).toBeUndefined();
    expect(reg.get(reused)).toBeUndefined();
    expect(reg.has(reused)).toBe(false);
    expect(NULL_HANDLE).not.toBe(reused);
  });

  it("R-5.16: two summons expiring together are destroyed in spawn order (oldest first)", () => {
    const reg = new SummonRegistry();
    const table = new EntityTable(RELEASE_NO_STORES);
    const queue = new DestroyQueue();
    const a = spawn(reg, table, 1);
    const b = spawn(reg, table, 1);

    expect(expireSummons(reg, queue)).toEqual([a, b]);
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
    const { summonRegistryFor } = await import("@/sim/abilities");
    const harness = makeSim({
      content: createFixtureSpec(),
      runSeed: 4242,
      mode: "classic",
      creatureId: "creature.default",
      difficulty: "Normal",
    });
    const world = harness.sim.world;
    const handle = world.handles.alloc();
    const registry = summonRegistryFor(world);
    registry.spawn({
      ownerHandle: OWNER_HANDLE,
      summonHandle: handle,
      abilityDefId: "verdant_maw" as AbilityDefId,
      targetFilter: "enemy",
      lifetimeTicks: 3,
    });

    harness.step(1);
    expect(registry.get(handle)?.lifetimeRemainingTicks).toBe(2);

    // Two more ticks expire it; CleanupSystem's drain then frees the slot.
    harness.step(3);
    expect(registry.has(handle)).toBe(false);
    expect(world.handles.isAlive(handle)).toBe(false);
  });
});
