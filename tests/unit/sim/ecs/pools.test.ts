import { describe, expect, it } from "vitest";
import { Pool, PoolRegistry, POOL_CAPACITIES } from "@/sim/ecs/pools";

// `13` §5.1 — every pool implements the one generic contract. `13` §5.2 — a
// pooled object is reset to a fully-known default when it is acquired, not when
// it is released, so a missing `reset()` line cannot leak a previous life's
// field into a new one. `14` §9's round-trip test is the assertion that catches
// exactly that defect.

/** A minimal pooled record with several "working fields" to dirty. */
interface TestRecord {
  id: number;
  target: number;
  velocityX: number;
  velocityY: number;
  hitSet: boolean;
}

/** A pristine record, field for field. */
function pristine(): TestRecord {
  return { id: 0, target: -1, velocityX: 0, velocityY: 0, hitSet: false };
}

/** The per-component reset `02` §13 assigns (`sim/ecs/pools` `reset()`; R-7.7). */
function resetTestRecord(record: TestRecord): void {
  record.id = 0;
  record.target = -1;
  record.velocityX = 0;
  record.velocityY = 0;
  record.hitSet = false;
}

function makePool(capacity: number): Pool<TestRecord> {
  return new Pool<TestRecord>({
    capacity,
    create: () => pristine(),
    reset: (record) => resetTestRecord(record),
  });
}

describe("sim/ecs/pools Pool<T> — the 13 §5.1 contract", () => {
  it("preallocates `capacity` slots and acquires none of them", () => {
    const pool = makePool(8);
    expect(pool.capacity).toBe(8);
    expect(pool.liveCount).toBe(0);
  });

  it("returns null when exhausted rather than growing (13 §5.3, R-18.17)", () => {
    const pool = makePool(3);
    const items = [pool.acquire(), pool.acquire(), pool.acquire()];
    expect(items.every((i) => i !== null)).toBe(true);
    // A fourth acquire is the caller's overflow case — the pool itself never
    // grows and never silently drops.
    expect(pool.acquire()).toBeNull();
    expect(pool.capacity).toBe(3);
    expect(pool.liveCount).toBe(3);
  });

  it("restores the pool length and leaves zero live objects after releasing all (pool-invariant, 15 §5 M1 Part 2)", () => {
    const pool = makePool(320);
    const live: Array<TestRecord> = [];
    for (let i = 0; i < 320; i++) {
      const item = pool.acquire();
      expect(item).not.toBeNull();
      live.push(item!);
    }
    expect(pool.liveCount).toBe(320);
    expect(pool.acquire()).toBeNull();

    for (const item of live) pool.release(item);
    expect(pool.liveCount).toBe(0);
    // Pool length is restored: every slot is acquirable again.
    for (let i = 0; i < 320; i++) {
      expect(pool.acquire()).not.toBeNull();
    }
  });

  it("reset-on-acquire: acquire → dirty → release → re-acquire ⇒ field-for-field pristine (13 §5.2, 14 §9)", () => {
    const pool = makePool(1);
    const first = pool.acquire()!;
    // Dirty every working field arbitrarily.
    first.id = 991;
    first.target = 42;
    first.velocityX = -13.5;
    first.velocityY = 7.25;
    first.hitSet = true;
    pool.release(first);

    // Re-acquire the same slot without any explicit reset by the caller: the
    // pool must have reset it on acquire.
    const second = pool.acquire()!;
    expect(second).toEqual(pristine());
  });

  it("iterates live objects in ascending acquisition order and skips released slots (R-2.11)", () => {
    const pool = makePool(4);
    const a = pool.acquire()!;
    const b = pool.acquire()!;
    const c = pool.acquire()!;
    a.id = 10;
    b.id = 20;
    c.id = 30;
    pool.release(b);

    const seen: number[] = [];
    pool.forEachLive((item) => seen.push(item.id));
    expect(seen).toEqual([10, 30]);
  });

  it("reuses the same slot objects across cycles — acquire/release allocate nothing (AGENTS.md §4; 13 §6.1)", () => {
    const pool = makePool(16);
    // Every acquire/release cycle must hand back one of the 16 preallocated
    // slot objects, never a fresh object. With a single slot held at a time the
    // LIFO free-list returns the same slot every cycle, so the identity set
    // stays at exactly one membership: if `acquire` allocated, the set would
    // grow with each cycle.
    const seen = new Set<TestRecord>();
    for (let i = 0; i < 5_000; i++) {
      const item = pool.acquire()!;
      seen.add(item);
      item.id = i;
      pool.release(item);
    }
    expect(seen.size).toBe(1);

    // A coarse heap smoke check backs the same claim: 200k cycles allocating
    // even one small object each would move the heap by megabytes, whereas the
    // pool's fixed slots move it by ~nothing.
    const before = process.memoryUsage().heapUsed;
    for (let i = 0; i < 200_000; i++) {
      const item = pool.acquire()!;
      item.id = i;
      pool.release(item);
    }
    const after = process.memoryUsage().heapUsed;
    expect(after - before).toBeLessThan(1_000_000);
  });

  it("ignores a double release so one slot is never handed to two callers", () => {
    const pool = makePool(1);
    const item = pool.acquire()!;
    pool.release(item);
    pool.release(item); // a second release must be a no-op
    expect(pool.liveCount).toBe(0);
    expect(pool.acquire()).toBe(item);
    // The free-list holds exactly one index: the pool is exhausted again.
    expect(pool.acquire()).toBeNull();
  });
});

describe("sim/ecs/pools PoolRegistry", () => {
  it("owns named pools and exposes their kinds without a key-order dependence", () => {
    const registry = new PoolRegistry();
    registry.register("enemy", makePool(POOL_CAPACITIES.enemy));
    registry.register("projectile", makePool(POOL_CAPACITIES.projectile));
    expect(registry.kinds).toEqual(["enemy", "projectile"]);
    expect(registry.get("enemy")?.capacity).toBe(POOL_CAPACITIES.enemy);
    expect(registry.get("missing")).toBeUndefined();
  });

  it("keeps per-pool state independent", () => {
    const registry = new PoolRegistry();
    registry.register("enemy", makePool(2));
    registry.register("projectile", makePool(2));
    const e = registry.get("enemy")!.acquire()!;
    registry.get("enemy")!.release(e);
    expect(registry.get("enemy")!.liveCount).toBe(0);
    expect(registry.get("projectile")!.liveCount).toBe(0);
  });

  it("kinds returns a frozen copy, so a consumer cannot mutate registry state", () => {
    const registry = new PoolRegistry();
    registry.register("enemy", makePool(2));

    const kinds = registry.kinds;
    // Frozen, like the sibling registry (sim/systems/registry freezes `defs`).
    expect(Object.isFrozen(kinds)).toBe(true);
    // A write attempt must not reach the registry's internal list. Without the
    // frozen copy, `push` mutates the live array and the registry's kinds grow.
    expect(() => (kinds as string[]).push("injected")).toThrow();
    expect(registry.kinds).toEqual(["enemy"]);

    // A copy, not the live array: registering later is visible, and a stale
    // snapshot does not alias the registry.
    registry.register("projectile", makePool(2));
    expect(registry.kinds).toEqual(["enemy", "projectile"]);
    expect(kinds).toEqual(["enemy"]);
  });
});

describe("sim/ecs/pools Pool<T>.release — identity index (13 §6.1)", () => {
  // release() maps an item back to its slot through a construction-time index
  // rather than a linear scan. These assertions hold the index correct where a
  // broken index would diverge from the scan it replaced.
  it("releases each slot by identity across a large pool and re-acquires them all", () => {
    const pool = makePool(POOL_CAPACITIES.enemy);
    const live: Array<TestRecord> = [];
    for (let i = 0; i < POOL_CAPACITIES.enemy; i++) live.push(pool.acquire()!);
    expect(pool.liveCount).toBe(POOL_CAPACITIES.enemy);

    // Release in an order unrelated to acquisition so a positional shortcut
    // would be caught: interleave from both ends.
    for (let i = 0; i < live.length; i += 2) pool.release(live[i]!);
    for (let i = 1; i < live.length; i += 2) pool.release(live[i]!);

    expect(pool.liveCount).toBe(0);
    for (let i = 0; i < POOL_CAPACITIES.enemy; i++) expect(pool.acquire()).not.toBeNull();
  });

  it("ignores an item that is not one of the pool's slots", () => {
    const pool = makePool(2);
    const item = pool.acquire()!;
    // A foreign object has no slot index; releasing it must not corrupt the
    // free-list or the live count.
    pool.release(pristine() as TestRecord);
    expect(pool.liveCount).toBe(1);
    pool.release(item);
    expect(pool.liveCount).toBe(0);
    expect(pool.acquire()).toBe(item);
    expect(pool.acquire()).not.toBeNull();
    expect(pool.acquire()).toBeNull();
  });
});

describe("sim/ecs/pools POOL_CAPACITIES — each capacity traces to 13 §5.5", () => {
  // 13 §5.5's table, transcribed with its owning pool and the row it backs
  // (13 §3). A capacity with no owner would be a defect, so each is asserted
  // rather than merely declared.
  it("records the fixed capacities from 13 §5.5", () => {
    expect(POOL_CAPACITIES.enemy).toBe(320); // 13 §5.5 row "Enemy"
    expect(POOL_CAPACITIES.projectile).toBe(900); // 13 §5.5 row "Projectile"
    expect(POOL_CAPACITIES.zone).toBe(64); // 13 §5.5 row "Zone"
    expect(POOL_CAPACITIES.orb).toBe(768); // 13 §5.5 row "Orb (+ heal globes)"
    expect(POOL_CAPACITIES.particle).toBe(8192); // 13 §5.5 row "Particle"
    expect(POOL_CAPACITIES.damageNumber).toBe(128); // 13 §5.5 row "Damage number"
    expect(POOL_CAPACITIES.damageInstance).toBe(2048); // 13 §5.5 row "Damage instance"
  });
});
