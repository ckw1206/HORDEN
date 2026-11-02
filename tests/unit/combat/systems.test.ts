/**
 * Registered targeting/collision system tests (task 23; `02` §5.3 rows 6 and 9).
 * Registration tests cite `02` §5.3; behaviour tests name the `R-*` they assert.
 */
import { describe, expect, it } from "vitest";
import { REGISTRY } from "@/sim/systems/registry";
import { SoAStore } from "@/sim/ecs";
import { TargetStore } from "@/sim/combat";
import { idx } from "@/core/ecs";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

function simFor(): SimHarness {
  return makeSim({
    content: createFixtureSpec(),
    runSeed: 7,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
}

/** Install a `Transform` store with the XZ fields the grid rebuild reads. */
function installTransform(
  harness: SimHarness,
  rows: readonly { i: number; x: number; z: number }[],
): void {
  const store = new SoAStore(["x", "z"]);
  for (const r of rows) store.set(r.i, { x: r.x, z: r.z });
  (harness.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Transform", store);
}

describe("TargetingSystem / CollisionSystem registration (02 §5.3)", () => {
  it("02 §5.3: TargetingSystem is registered at order 600 with a RUN_ACTIVE phaseMask", () => {
    const def = REGISTRY.defs.find((d) => d.id === "TargetingSystem");
    expect(def).toBeDefined();
    expect(def!.order).toBe(600);
    expect(def!.phaseMask).not.toBe(0);
  });

  it("02 §5.3: CollisionSystem is registered at order 900, before DamageSystem", () => {
    const collision = REGISTRY.defs.find((d) => d.id === "CollisionSystem");
    const damage = REGISTRY.defs.find((d) => d.id === "DamageSystem");
    expect(collision).toBeDefined();
    expect(collision!.order).toBe(900);
    expect(damage).toBeDefined();
    expect(collision!.order).toBeLessThan(damage!.order);
  });

  it("02 §5.2: the registry's orders are unique after the new entries", () => {
    const orders = REGISTRY.defs.map((d) => d.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("R-5.8: ProjectileSystem is registered at order 800, after abilities and before CollisionSystem", () => {
    // 02 §5.3 numbers ProjectileSystem 8: after abilities (7) so the tick's new
    // projectiles exist, before collision (9) so the grid sees their new position.
    const projectile = REGISTRY.defs.find((d) => d.id === "ProjectileSystem");
    const collision = REGISTRY.defs.find((d) => d.id === "CollisionSystem");
    expect(projectile).toBeDefined();
    expect(projectile!.order).toBe(800);
    expect(projectile!.phaseMask).not.toBe(0);
    expect(projectile!.order).toBeLessThan(collision!.order);
  });
});

describe("system behaviour (R-2.10, R-5.6)", () => {
  it("R-2.10: CollisionSystem rebuilds the world's grid from the Transform store", () => {
    const harness = simFor();
    installTransform(harness, [
      { i: 1, x: 0, z: 0 },
      { i: 2, x: 40, z: 40 }, // a different cell band entirely
    ]);
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");

    const query = harness.sim.world.spatialHash.queryRadius(0, 0, 4, {
      entries: [],
      length: 0,
    });
    const ids = query.entries.slice(0, query.length).map((e) => idx(e.handle));
    expect(ids).toEqual([1]); // 40 m away is not in the queried cells
  });

  it("R-2.10: CollisionSystem does not run outside RUN_ACTIVE (its phaseMask gates it)", () => {
    const harness = simFor();
    installTransform(harness, [{ i: 1, x: 0, z: 0 }]);
    REGISTRY.run(harness.sim, harness.sim.world.input, "PAUSED");
    const query = harness.sim.world.spatialHash.queryRadius(0, 0, 4, { entries: [], length: 0 });
    expect(query.length).toBe(0);
  });

  it("R-5.6: TargetingSystem resolves a queued request into the Target store and drains the queue", () => {
    const harness = simFor();
    // Allocate two live handles so `isAlive` passes for both candidates.
    const near = harness.sim.world.handles.alloc();
    const far = harness.sim.world.handles.alloc();
    installTransform(harness, [
      { i: idx(near), x: 1, z: 0 },
      { i: idx(far), x: 5, z: 0 },
    ]);
    const enemy = new SoAStore(["faction"]);
    enemy.set(idx(near), { faction: 0 });
    enemy.set(idx(far), { faction: 0 });
    (harness.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Enemy", enemy);
    // The `Target` store is installed EMPTY, and deliberately not pre-seeded.
    //
    // The previous version did `target.set(0, { targetHandle: 0 })` right here — it
    // hand-created the very row the assertion then read, so this test passed while
    // production created no row at all and discarded every resolved target. That is
    // `AGENTS.md` §4's "still passes when the implementation body is deleted" defect
    // (M7 re-review N1). Installing the store empty is what makes the test able to
    // fail: `writeTarget` must now CREATE the row, not merely update one.
    // The PRODUCTION store, not a bare `SoAStore`: a second implementation of the
    // same row is a second owner of it (`AGENTS.md` §1), and it would let this test
    // keep passing against a store production does not use.
    const target = new TargetStore();
    (harness.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Target", target);

    harness.sim.targetRequests.push({
      requesterIndex: 0,
      origin: { x: 0, y: 0, z: 0 },
      rangeM: 100,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    });

    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");

    expect(harness.sim.targetRequests.length).toBe(0); // drained
    expect(target.get(0)!.targetHandle).toBe(idx(near)); // nearest of the two
  });

  it("R-5.6: two requests in one tick each resolve against their own origin (finding 93-3 reuse guard)", () => {
    // The system now reuses ONE mutable query object across requests instead of
    // allocating a fresh literal per request (`AGENTS.md` §4). This guards the
    // refactor: a reused query that failed to copy each request's origin/range
    // would hand the second requester the first's answer. Requester 0 sits at
    // the origin and must pick `left`; requester 1 sits at x=10 and must pick
    // `right` — the two answers differ, so a leaked query is caught.
    const harness = simFor();
    const left = harness.sim.world.handles.alloc();
    const right = harness.sim.world.handles.alloc();
    installTransform(harness, [
      { i: idx(left), x: 1, z: 0 },
      { i: idx(right), x: 11, z: 0 },
    ]);
    const enemy = new SoAStore(["faction"]);
    enemy.set(idx(left), { faction: 0 });
    enemy.set(idx(right), { faction: 0 });
    (harness.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Enemy", enemy);
    // Installed EMPTY and the production type, for the same reason as the test
    // above: the previous version hand-created both rows (`target.set(0/1, …)`),
    // so it asserted against state it had written itself rather than against what
    // `writeTarget` produced (`AGENTS.md` §4).
    const target = new TargetStore();
    (harness.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Target", target);

    harness.sim.targetRequests.push({
      requesterIndex: 0,
      origin: { x: 0, y: 0, z: 0 },
      rangeM: 100,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    });
    harness.sim.targetRequests.push({
      requesterIndex: 1,
      origin: { x: 10, y: 0, z: 0 },
      rangeM: 100,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    });

    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");

    expect(target.get(0)!.targetHandle).toBe(idx(left));
    expect(target.get(1)!.targetHandle).toBe(idx(right));
  });
});
