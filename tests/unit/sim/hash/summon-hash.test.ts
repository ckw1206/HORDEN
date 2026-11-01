/**
 * `tests/unit/sim/hash/summon-hash` — the `R-16.5` negation test task 50 requires:
 * **mutating a live summon's state must move the digest**, through the summon's
 * *production* home (`world.stores.byName.get("Summon")`), not a fabricated
 * store installed through the test seam.
 *
 * **Why this test and not the existing coverage check.** `hashed-coverage.test.ts`
 * proves the fold reads a `Summon` row, but it builds that row with `installStore`,
 * which publishes a store the production world never builds. So it passed for
 * three milestones while summon state lived in a handle-keyed `WeakMap` registry
 * the hash could not see — the third instance of the M3 side-channel defect. This
 * file closes that gap: it drives the **same store instance** the ability system
 * and the fold share (`02` line 745: the systems and the hash read one instance),
 * so if the state is moved off `world.stores.byName` again, or the store is
 * dropped from `HASH_STORE_ORDER`/`createM2ComponentStores`, this goes red.
 *
 * Every `it("…")` names its rule ID, whole-token (`15` §5 M3).
 */

import { describe, expect, it } from "vitest";
import { createSim, type SimDeps, type World } from "@/sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { createFixedClock } from "../../../harness/clock-fixture";
import { createRngStreams, type RngFactory, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { AbilityDefId, EntityHandle } from "@/core/ids";
import { SummonStore } from "@/sim/combat";
import { stateHash } from "@/sim/hash";

function capturingSink(): EventSink {
  return {
    emit<K extends EventKind>(_event: GameEvent<K>): void {
      void _event;
    },
  };
}

function rngFactory(): RngFactory {
  return { create: (runSeed: number): RngStreams => createRngStreams(runSeed) };
}

function deps(runSeed = 4242): SimDeps {
  return {
    rng: rngFactory(),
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

function freshWorld(runSeed = 4242): World {
  return createSim(deps(runSeed)).world;
}

/** The production `Summon` store, read exactly as the systems and fold read it. */
function summonStore(world: World): SummonStore {
  const store = world.stores.byName.get("Summon");
  if (!(store instanceof SummonStore)) {
    throw new Error("world.stores.byName has no Summon store — the fold cannot see summons");
  }
  return store;
}

/** Spawn one summon through the production store; returns its handle. */
function spawnSummon(
  store: SummonStore,
  world: World,
  purpose: AbilityDefId,
  lifetimeTicks = 60,
): EntityHandle {
  const handle = world.handles.alloc();
  store.spawn({
    ownerHandle: 1 as EntityHandle,
    summonHandle: handle,
    purpose,
    lifetimeTicks,
  });
  return handle;
}

describe("R-16.5: summon state the design marks =hashed is folded (task 50)", () => {
  it("R-16.5: the production world builds the Summon store into stores.byName", () => {
    // The precondition every other test depends on: summon state is *there*, not
    // in a side channel. Pre-task-50 this assertion failed — there was no store.
    const world = freshWorld();
    expect(world.stores.byName.get("Summon")).toBeInstanceOf(SummonStore);
  });

  it("R-16.5: mutating a summon's ownerHandle changes the hash", () => {
    const base = freshWorld();
    const baseStore = summonStore(base);
    const handle = spawnSummon(baseStore, base, "verdant_maw" as AbilityDefId);
    const h0 = stateHash(base);

    // Same tick, same everything else — only the summon's owner differs.
    const mutated = freshWorld();
    const mutatedStore = summonStore(mutated);
    spawnSummon(mutatedStore, mutated, "verdant_maw" as AbilityDefId);
    const row = mutatedStore.peek(handle)!;
    // `peek` returns the live row; ownerHandle is what `02` §7.4.1 hashes.
    (row as { ownerHandle: EntityHandle }).ownerHandle = 2 as EntityHandle;
    const h1 = stateHash(mutated);

    expect(h1, "Summon.ownerHandle is =hashed but does not change the hash").not.toBe(h0);
  });

  it("R-16.5: mutating a summon's purpose changes the hash", () => {
    const h0World = freshWorld();
    const h0Store = summonStore(h0World);
    spawnSummon(h0Store, h0World, "verdant_maw" as AbilityDefId);
    const h0 = stateHash(h0World);

    const h1World = freshWorld();
    const h1Store = summonStore(h1World);
    spawnSummon(h1Store, h1World, "other_purpose" as AbilityDefId);
    const h1 = stateHash(h1World);

    expect(h1, "Summon.purpose is =hashed but does not change the hash").not.toBe(h0);
  });

  it("R-16.5: removing the summon from the store returns the hash to its summonless value", () => {
    // The store's `remove` is the release path; after it the digest must equal a
    // world that never had a summon — proving the row's presence, not some other
    // tick state, is what moved the digest.
    const never = freshWorld();
    const neverHash = stateHash(never);

    const withSummon = freshWorld();
    const store = summonStore(withSummon);
    const handle = spawnSummon(store, withSummon, "verdant_maw" as AbilityDefId);
    expect(stateHash(withSummon)).not.toBe(neverHash);

    store.remove(handle);
    expect(stateHash(withSummon)).toBe(neverHash);
  });

  it("R-5.16: freeing a summon's slot releases its store row through EntityTable.free", () => {
    // The store is entity-index-keyed, so a freed slot is recycled to the next
    // occupant at the same index. `EntityTable.free` runs the PER_ENTITY_STORES
    // release (M2 T40); the Summon row must be gone before the slot is reused, or
    // the next occupant inherits the dead summon's ownerHandle/purpose.
    const world = freshWorld();
    const store = summonStore(world);
    const handle = spawnSummon(store, world, "verdant_maw" as AbilityDefId);
    expect(store.has(handle)).toBe(true);

    world.handles.free(handle);
    expect(store.has(handle)).toBe(false);

    // The slot is recycled; the new occupant sees no summon state.
    const reused = world.handles.alloc();
    expect(store.peek(reused)).toBeUndefined();
  });
});
