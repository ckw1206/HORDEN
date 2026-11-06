/**
 * `R-8.3` — Shock's on-apply arc: *"arc to nearest enemy within
 * `SHOCK_ARC_RANGE_M` for `SHOCK_ARC_DAMAGE_FRACTION` × sourcePostMitDamage,
 * Lightning"*.
 *
 * Two levels: `selectShockArcTarget` against a real `R-2.10` grid (nearest,
 * self-exclusion, `R-2.11` lowest-index tie, `R-5.7` epsilon, eligibility,
 * buffer reuse), and the production path, a `voltaic_arc` hit drained by
 * `DamageSystem`, whose Shock application queues the arc.
 */
import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ids";
import {
  ENEMY_FACTION_HOSTILE,
  RANGE_EPSILON_M,
  SHOCK_ARC_DAMAGE_FRACTION,
  SHOCK_ARC_RANGE_M,
  createDamageInstance,
  selectShockArcTarget,
} from "@/sim/combat";
import { SpatialHashGrid, createCandidateBuffer } from "@/sim/spatial";
import { rebuildSpatialHash } from "@/sim/systems/collision-system";
import { DamageSystem } from "@/sim/systems/damage-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const h = (n: number) => n as EntityHandle;
const all = () => true;

function grid(points: ReadonlyArray<[number, number, number]>): SpatialHashGrid {
  const g = new SpatialHashGrid();
  for (const [handle, x, z] of points) g.insert(h(handle), x, z);
  return g;
}

describe("R-8.3 selectShockArcTarget", () => {
  it("R-8.3: picks the nearest other entity in range, never the shocked one", () => {
    const g = grid([
      [1, 0, 0], // the shocked entity
      [2, 3, 0],
      [3, 1, 1],
      [4, 0, 2.5],
    ]);
    const buf = createCandidateBuffer();
    expect(selectShockArcTarget(g, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), all)).toBe(h(3));
  });

  it("R-8.3 / R-2.11: an exact distance tie goes to the lowest entity index", () => {
    // Inserted high index first, so insertion order would pick 9.
    const g = grid([
      [1, 0, 0],
      [9, 2, 0],
      [5, -2, 0],
      [7, 0, 2],
    ]);
    const buf = createCandidateBuffer();
    expect(selectShockArcTarget(g, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), all)).toBe(h(5));
  });

  it("R-8.3 / R-5.7: range is SHOCK_ARC_RANGE_M plus RANGE_EPSILON_M, and nothing past it", () => {
    const edge = SHOCK_ARC_RANGE_M + RANGE_EPSILON_M;
    const inside = grid([
      [1, 0, 0],
      [2, edge, 0],
    ]);
    const outside = grid([
      [1, 0, 0],
      [2, edge + 0.01, 0],
    ]);
    const buf = createCandidateBuffer();
    expect(selectShockArcTarget(inside, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), all)).toBe(h(2));
    expect(selectShockArcTarget(outside, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), all)).toBeNull();
  });

  it("R-8.3: an ineligible nearer entity is skipped for the next eligible one", () => {
    const g = grid([
      [1, 0, 0],
      [2, 1, 0],
      [3, 2, 0],
    ]);
    const buf = createCandidateBuffer();
    expect(selectShockArcTarget(g, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), (x) => x !== h(2))).toBe(
      h(3),
    );
  });

  it("R-8.3: with no other entity in range there is no arc", () => {
    const g = grid([[1, 0, 0]]);
    const buf = createCandidateBuffer();
    expect(selectShockArcTarget(g, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), all)).toBeNull();
  });

  it("R-8.3: the caller's buffer is reused, not replaced, across calls", () => {
    const g = grid([
      [1, 0, 0],
      [2, 1, 0],
    ]);
    const buf = createCandidateBuffer();
    const entries = buf.entries;
    selectShockArcTarget(g, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), all);
    selectShockArcTarget(g, buf, 0, 0, SHOCK_ARC_RANGE_M, h(1), all);
    expect(buf.entries).toBe(entries);
  });
});

interface Stores {
  place(index: number, p: { x: number; z: number }, rotY: number): void;
  set(index: number, row: Record<string, number>): void;
}

/** A world with enemies placed at `positions`; index 0 of the list is the one hit. */
function arcWorld(runSeed: number, positions: ReadonlyArray<[number, number, number]>) {
  const { sim } = makeSim({
    content: createFixtureSpec(),
    runSeed,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  const transform = sim.world.stores.byName.get("Transform") as Stores;
  const enemy = sim.world.stores.byName.get("Enemy") as Stores;
  const handles: EntityHandle[] = [];
  for (const [x, z, faction] of positions) {
    const handle = sim.world.handles.alloc();
    const record = healthStoreFor(sim.world).recordFor(handle);
    record.maxHealth = 1000;
    record.health = 1000;
    transform.place(handle as unknown as number, { x, z }, 0);
    enemy.set(handle as unknown as number, {
      archetypeId: 0,
      faction,
      spawnAnchorIdx: 0,
      tier: 0,
    });
    handles.push(handle);
  }
  return { sim, handles };
}

function voltaicHit(target: EntityHandle, base: number) {
  const inst = createDamageInstance();
  inst.sourceHandle = h(1);
  inst.targetHandle = target;
  inst.abilityId = "voltaic_arc" as NonNullable<typeof inst.abilityId>;
  inst.element = "Lightning";
  inst.baseDamage = base;
  inst.pctPool = 1;
  inst.critEligible = false;
  return inst;
}

/**
 * Drain one voltaic hit on `handles[0]` through the real `DamageSystem`, over
 * seeds until `voltaic_arc`'s Shock roll lands (its chance is below 1).
 */
function shockedRun(positions: ReadonlyArray<[number, number, number]>) {
  for (let seed = 1; seed <= 64; seed += 1) {
    const run = arcWorld(seed, positions);
    const { sim, handles } = run;
    rebuildSpatialHash(sim);
    sim.world.queues.damage.enqueue(voltaicHit(handles[0]!, 20));
    DamageSystem.run(sim, sim.world.input);
    if (statusStoreFor(sim.world).peek(handles[0]!)?.countOf("Shock") === 1) return run;
  }
  throw new Error("no seed in 1..64 applied Shock");
}

describe("R-8.3 Shock arc through DamageSystem", () => {
  it("R-8.3: a Shock application queues one Lightning arc on the nearest hostile enemy", () => {
    // [x, z, faction]: the hit target, a far hostile, a near player-aligned
    // entity (not an enemy), and the nearest hostile.
    const { sim, handles } = shockedRun([
      [0, 0, ENEMY_FACTION_HOSTILE],
      [3.5, 0, ENEMY_FACTION_HOSTILE],
      [0.5, 0, 1],
      [0, 2, ENEMY_FACTION_HOSTILE],
    ]);
    const queue = sim.world.queues.damage;
    expect(queue.length).toBe(1);

    const seen: Array<{ target: EntityHandle; base: number; element: string }> = [];
    queue.drain((inst) =>
      seen.push({ target: inst.targetHandle, base: inst.baseDamage, element: inst.element }),
    );
    expect(seen).toEqual([
      { target: handles[3], base: SHOCK_ARC_DAMAGE_FRACTION * 20, element: "Lightning" },
    ]);
  });

  it("R-8.3 / R-18.6: the arc resolves on the next tick against the arc target's health", () => {
    const { sim, handles } = shockedRun([
      [0, 0, ENEMY_FACTION_HOSTILE],
      [2, 0, ENEMY_FACTION_HOSTILE],
    ]);
    const neighbour = healthStoreFor(sim.world).peek(handles[1]!)!;
    expect(neighbour.health).toBe(1000);

    DamageSystem.run(sim, sim.world.input);

    expect(neighbour.health).toBeCloseTo(1000 - SHOCK_ARC_DAMAGE_FRACTION * 20, 12);
  });

  it("R-8.3: no hostile enemy in range means no arc is queued", () => {
    const { sim } = shockedRun([
      [0, 0, ENEMY_FACTION_HOSTILE],
      [SHOCK_ARC_RANGE_M + 1, 0, ENEMY_FACTION_HOSTILE],
      [1, 0, 1],
    ]);
    expect(sim.world.queues.damage.length).toBe(0);
  });
});
