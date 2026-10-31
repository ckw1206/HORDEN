/**
 * Pool round-trip and hot-path allocation tests for the projectile store and
 * zone pool (task 25 requirement 6 and 7; `14` §9, `AGENTS.md` §4).
 *
 * **Round-trip non-vacuity (`14` §5, `15` §5).** Requirement 6 demands that
 * deleting each pool's `release` body makes its round-trip test fail — two runs,
 * the second red. The tests below are written so that is literally true: the
 * round-trip asserts the live count falls and a released slot is reused, both of
 * which require `release` to return the slot to the free-list. The two runs and
 * the mutated source are pasted in the task report.
 *
 * **No hot-path allocation.** Demonstrated by **stable object identity** across
 * ticks (as T23 did for the spatial hash): the same record and the same `Vec3`
 * instance are handed back each tick, so the update path mutates in place rather
 * than allocating.
 */
import { describe, expect, it } from "vitest";
import {
  ProjectilePool,
  ProjectileStore,
  ZonePool,
  stepProjectile,
  type Projectile,
  type ProjectileStepContext,
} from "@/sim/combat";
import type { EntityHandle } from "@/core/ids";

function spec(i: number) {
  return {
    ownerHandle: i as EntityHandle,
    ownerFaction: "player" as const,
    behaviorKind: "straight" as const,
    position: { x: i, y: 0, z: 0 },
    velocity: { x: 1, y: 0, z: 0 },
    lifetimeTicks: 100,
    pierceRemaining: 0,
    homingTarget: null,
    ballistic: false,
    damage: { baseDamage: 1, element: "Fire" as const, critEligible: true, bypassShield: false },
  };
}

const noopContext: ProjectileStepContext = {
  capsuleCentreOf: () => null,
  unitsInProbe: [],
  worldHit: false,
  applyDamage: () => undefined,
};

describe("projectile pool round-trip (14 §9)", () => {
  it("14 §9: acquire → release → re-acquire returns the same slot and returns the pool to its start count", () => {
    const pool = new ProjectilePool(8);
    const start = pool.liveCount;

    const a = pool.acquire();
    expect(a).not.toBeNull();
    expect(pool.liveCount).toBe(start + 1);

    // Mutate the slot so a non-reset reuse would be visible.
    (a as Projectile).velocity.x = 123;
    pool.release(a as Projectile);
    // Requires the release body: if release is a no-op, liveCount stays put and
    // this fails.
    expect(pool.liveCount).toBe(start);

    const b = pool.acquire();
    expect(b).toBe(a); // the same slot is reused
    // Reset-on-acquire cleared the mutation.
    expect((b as Projectile).velocity.x).toBe(0);
  });

  it("14 §9: exhausting the pool yields null; releasing restores capacity", () => {
    const pool = new ProjectilePool(3);
    const held: Projectile[] = [];
    for (let i = 0; i < 3; i += 1) held.push(pool.acquire() as Projectile);
    expect(pool.acquire()).toBeNull();
    expect(pool.liveCount).toBe(3);
    pool.release(held[0]!);
    expect(pool.liveCount).toBe(2);
    expect(pool.acquire()).not.toBeNull();
  });
});

describe("projectile store round-trip (14 §9, task 31)", () => {
  it("14 §9: spawn → despawn → spawn returns the pool to its start count and reuses the same slot", () => {
    const store = new ProjectileStore(8);
    const start = store.liveCount;

    const first = store.spawn(spec(1)) as Projectile;
    expect(first).not.toBeNull();
    expect(store.liveCount).toBe(start + 1);

    // Dirty working fields `spawn` does not write, so a non-reset reuse is
    // visible (13 §5.2).
    first.ageTicks = 55;
    first.hitHandles.push(9 as EntityHandle);

    store.despawn(first);
    // Requires `despawn` to release the slot: delete its `pool.release` line and
    // the live count stays at `start + 1`, so this fails.
    expect(store.liveCount).toBe(start);

    const second = store.spawn(spec(2)) as Projectile;
    expect(second).not.toBeNull();
    // The same slot is reused — the free-list hands the released index back.
    expect(second).toBe(first);
    // Reset-on-acquire cleared the previous occupant's fields.
    expect(second.ageTicks).toBe(0);
    expect(second.hitHandles.length).toBe(0);
    expect(store.liveCount).toBe(start + 1);
  });

  it("14 §9: a store at capacity drops after despawn still releases (reusable capacity)", () => {
    const store = new ProjectileStore(2);
    const a = store.spawn(spec(1)) as Projectile;
    store.spawn(spec(2));
    expect(store.spawn(spec(3))).toBeNull(); // at capacity: dropped
    expect(store.droppedSpawnCount).toBe(1);

    store.despawn(a);
    // Requires `despawn`'s release: without it the store can never recover a slot.
    expect(store.spawn(spec(4))).not.toBeNull();
  });
});

describe("zone pool round-trip (14 §9)", () => {
  it("14 §9: acquire → release → re-acquire returns the same zone slot and clears members", () => {
    const pool = new ZonePool(4);
    const start = pool.liveCount;

    const z = pool.acquire();
    expect(z).not.toBeNull();
    expect(pool.liveCount).toBe(start + 1);

    z!.members.push(9 as EntityHandle);
    pool.release(z!);
    // Requires the release body.
    expect(pool.liveCount).toBe(start);

    const again = pool.acquire();
    expect(again).toBe(z);
    expect(again!.members.length).toBe(0); // reset-on-acquire cleared it
  });

  it("R-18.17: zone pool exhaustion drops and counts the spawn", () => {
    const pool = new ZonePool(2);
    expect(pool.acquire()).not.toBeNull();
    expect(pool.acquire()).not.toBeNull();
    expect(pool.acquire()).toBeNull();
    expect(pool.droppedSpawnCount).toBe(1);
  });
});

describe("no hot-path allocation (AGENTS.md §4)", () => {
  it("AGENTS.md §4: stepping a projectile mutates the same record and Vec3 in place across ticks", () => {
    const store = new ProjectileStore(4);
    const p = store.spawn(spec(1)) as Projectile;
    const recordIdentity = p;
    const positionIdentity = p.position;
    const velocityIdentity = p.velocity;

    // Step many ticks; neither the record nor its Vec3s may be replaced.
    for (let i = 0; i < 30; i += 1) stepProjectile(p, noopContext);

    // Same object identities throughout — no per-tick allocation on the path.
    expect(p).toBe(recordIdentity);
    expect(p.position).toBe(positionIdentity);
    expect(p.velocity).toBe(velocityIdentity);
    // And the store hands back the same slot it holds.
    let seen: Projectile | null = null;
    store.forEachLive((live) => {
      seen = live;
    });
    expect(seen).toBe(recordIdentity);
  });

  it("AGENTS.md §4: the store's live walk visits slots ascending by index, deterministically", () => {
    const store = new ProjectileStore(4);
    store.spawn(spec(10));
    store.spawn(spec(20));
    store.spawn(spec(30));
    const order: number[] = [];
    store.forEachLive((p) => order.push(p.ownerHandle));
    // Ascending slot index == ascending ownerHandle here, because slots are
    // handed out low-to-high by the free-list (13 §5.4).
    expect(order).toEqual([10, 20, 30]);
  });
});
