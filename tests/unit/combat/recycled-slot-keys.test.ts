/**
 * Slot-keyed component reads on recycled slots (`R-16.7`, `R-2.11`).
 *
 * An `EntityHandle` packs `generation` above the slot index; the `Enemy`,
 * `Transform` and `Health` stores are keyed by the slot index alone (`R-2.11`).
 * A reader that passes the packed handle as the store key reads the right row
 * only at generation 0, so every case here first recycles slots (alloc, then
 * free) so the entities under test carry generation >= 1, and asserts that
 * precondition before the behaviour.
 *
 * Covered paths: the `R-8.3` Shock arc through `DamageSystem` (including its
 * `R-7.6` liveness/DYING eligibility), the `R-5.6` targeting predicates and
 * `TargetingSystem`, the `R-5.8` homing steer through `ProjectileSystem`, and the
 * `R-2.11` candidate order of a grid holding mixed generations.
 */
import { describe, expect, it } from "vitest";
import { gen, idx, type EntityHandle } from "@/core/ecs";
import { ENEMY_FACTION_HOSTILE, createDamageInstance, SHOCK_ARC_RANGE_M } from "@/sim/combat";
import { createSpawnTemplate } from "@/sim/combat/projectile-store";
import { SpatialHashGrid, createCandidateBuffer } from "@/sim/spatial";
import { rebuildSpatialHash } from "@/sim/systems/collision-system";
import { DamageSystem } from "@/sim/systems/damage-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { ProjectileSystem, projectileStoreFor } from "@/sim/systems/projectile-system";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { TargetingSystem, buildTargetingWorld } from "@/sim/systems/targeting-system";
import { TargetStore } from "@/sim/combat";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import type { Sim } from "@/sim/bootstrap";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

interface Stores {
  place(index: number, p: { x: number; z: number }, rotY: number): void;
  set(index: number, row: Record<string, number>): void;
}

/** How many slots are allocated and freed before the entities under test. */
const RECYCLED = 6;

/**
 * A sim whose entities at `positions` (`[x, z, faction, health]`) sit on
 * recycled slots when `recycle` is set, with rows written at `idx(handle)` as
 * the spawn drain writes them.
 */
function world(
  runSeed: number,
  positions: ReadonlyArray<readonly [number, number, number, number?]>,
  recycle: boolean,
) {
  const { sim } = makeSim({
    content: createFixtureSpec(),
    runSeed,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  if (recycle) {
    const churn: EntityHandle[] = [];
    for (let i = 0; i < RECYCLED; i += 1) churn.push(sim.world.handles.alloc());
    for (let i = 0; i < churn.length; i += 1) sim.world.handles.free(churn[i]!);
  }
  const transform = sim.world.stores.byName.get("Transform") as Stores;
  const enemy = sim.world.stores.byName.get("Enemy") as Stores;
  const handles: EntityHandle[] = [];
  for (const [x, z, faction, health] of positions) {
    const handle = sim.world.handles.alloc();
    const record = healthStoreFor(sim.world).recordFor(handle);
    record.maxHealth = 1000;
    record.health = health ?? 1000;
    transform.place(idx(handle), { x, z }, 0);
    enemy.set(idx(handle), { archetypeId: 0, faction, spawnAnchorIdx: 0, tier: 0 });
    handles.push(handle);
  }
  for (const handle of handles) expect(gen(handle) >= 1).toBe(recycle);
  return { sim, handles };
}

function voltaicHit(target: EntityHandle, base: number) {
  const inst = createDamageInstance();
  inst.sourceHandle = 1 as EntityHandle;
  inst.targetHandle = target;
  inst.abilityId = "voltaic_arc" as NonNullable<typeof inst.abilityId>;
  inst.element = "Lightning";
  inst.baseDamage = base;
  inst.pctPool = 1;
  inst.critEligible = false;
  return inst;
}

/**
 * Drain one voltaic hit on `handles[0]` through the real `DamageSystem` over
 * seeds until Shock lands; `beforeDrain` runs after the grid is built.
 */
function shocked(
  positions: ReadonlyArray<readonly [number, number, number, number?]>,
  recycle: boolean,
  beforeDrain: (sim: Sim, handles: EntityHandle[]) => void = () => {},
) {
  for (let seed = 1; seed <= 64; seed += 1) {
    const run = world(seed, positions, recycle);
    rebuildSpatialHash(run.sim);
    beforeDrain(run.sim, run.handles);
    run.sim.world.queues.damage.enqueue(voltaicHit(run.handles[0]!, 20));
    DamageSystem.run(run.sim, run.sim.world.input);
    if (statusStoreFor(run.sim.world).peek(run.handles[0]!)?.countOf("Shock") === 1) return run;
  }
  throw new Error("no seed in 1..64 applied Shock");
}

function arcTargets(sim: Sim): EntityHandle[] {
  const out: EntityHandle[] = [];
  sim.world.queues.damage.drain((inst) => out.push(inst.targetHandle));
  return out;
}

const PAIR = [
  [0, 0, ENEMY_FACTION_HOSTILE],
  [2, 0, ENEMY_FACTION_HOSTILE],
] as const;

describe("R-8.3 / R-16.7 Shock arc on recycled slots", () => {
  it("R-8.3: generation-0 control queues one arc on the neighbour", () => {
    const { sim, handles } = shocked(PAIR, false);
    expect(arcTargets(sim)).toEqual([handles[1]]);
  });

  it("R-8.3 / R-16.7: on recycled slots the arc still queues on the neighbour's live handle", () => {
    const { sim, handles } = shocked(PAIR, true);
    expect(arcTargets(sim)).toEqual([handles[1]]);
  });
});

describe("R-8.3 / R-7.6 / R-5.6 arc eligibility: alive and not DYING", () => {
  // [x, z, faction]: the shocked target, the nearest neighbour, the next one.
  const TRIO = [
    [0, 0, ENEMY_FACTION_HOSTILE],
    [1, 0, ENEMY_FACTION_HOSTILE],
    [3, 0, ENEMY_FACTION_HOSTILE],
  ] as const;

  it("R-7.6: a nearest neighbour in its DYING window is skipped for the next eligible one", () => {
    const { sim, handles } = shocked(TRIO, true, (s, hs) => {
      // Entered DYING after the tick's grid was built, as a lethal hit earlier
      // in the same drain leaves it.
      healthStoreFor(s.world).peek(hs[1]!)!.dyingUntilTick = s.world.tick + 10;
    });
    expect(arcTargets(sim)).toEqual([handles[2]]);
  });

  it("R-16.7: a nearest neighbour freed after the grid was built is skipped, even when its slot is reoccupied", () => {
    const { sim, handles } = shocked(TRIO, true, (s, hs) => {
      // Free the nearest neighbour, then reoccupy its slot with a hostile
      // elsewhere: the grid still holds the stale handle, and the slot's rows
      // now answer for a different, live entity.
      s.world.handles.free(hs[1]!);
      const next = s.world.handles.alloc();
      expect(idx(next)).toBe(idx(hs[1]!));
      (s.world.stores.byName.get("Enemy") as Stores).set(idx(next), {
        archetypeId: 0,
        faction: ENEMY_FACTION_HOSTILE,
        spawnAnchorIdx: 0,
        tier: 0,
      });
      (s.world.stores.byName.get("Transform") as Stores).place(
        idx(next),
        { x: SHOCK_ARC_RANGE_M * 10, z: 0 },
        0,
      );
      healthStoreFor(s.world).recordFor(next).health = 1000;
    });
    expect(arcTargets(sim)).toEqual([handles[2]]);
  });
});

describe("R-5.6 / R-16.7 targeting on recycled slots", () => {
  it("R-5.6: the faction filter and health read find a recycled slot's rows", () => {
    const { sim, handles } = world(
      1,
      [
        [0, 0, ENEMY_FACTION_HOSTILE, 640],
        [1, 0, 1, 320],
      ],
      true,
    );
    const tw = buildTargetingWorld(sim, createCandidateBuffer());
    expect(tw.matchesFilter(handles[0]!, "enemy")).toBe(true);
    expect(tw.matchesFilter(handles[0]!, "player")).toBe(false);
    expect(tw.matchesFilter(handles[1]!, "enemy")).toBe(false);
    expect(tw.matchesFilter(handles[1]!, "player")).toBe(true);
    expect(tw.healthOf(handles[0]!)).toBe(640);
    expect(tw.healthOf(handles[1]!)).toBe(320);
  });

  it("R-5.6: TargetingSystem resolves a hostile on a recycled slot to its live handle", () => {
    const { sim, handles } = world(1, [[4, 0, ENEMY_FACTION_HOSTILE]], true);
    const target = new TargetStore();
    (sim.world.stores as { byName: Map<string, unknown> }).byName.set("Target", target);
    sim.targetRequests.push({
      requesterIndex: 0,
      origin: { x: 0, y: 0, z: 0 },
      rangeM: 100,
      targetFilter: "enemy",
      requireLineOfSight: false,
      strategy: "nearest",
    });
    TargetingSystem.run(sim, sim.world.input);
    expect(target.field(0, "targetHandle")).toBe(handles[0]);
  });
});

describe("R-5.8 / R-16.7 homing on a recycled slot", () => {
  it("R-5.8: a homing projectile steers toward a target on a recycled slot", () => {
    const { sim, handles } = world(1, [[0, 5, ENEMY_FACTION_HOSTILE]], true);
    const template = createSpawnTemplate();
    template.ownerHandle = 1 as EntityHandle;
    template.ownerFaction = "player";
    template.behaviorKind = "homing";
    template.position = { x: 0, y: 0, z: -5 };
    template.velocity = { x: 10, y: 0, z: 0 };
    template.lifetimeTicks = 100;
    template.homingTarget = handles[0]!;
    const projectile = projectileStoreFor(sim.world).spawn(template)!;
    ProjectileSystem.run(sim, sim.world.input);
    expect(projectile.homingTarget).toBe(handles[0]);
    expect(projectile.velocity.z).toBeGreaterThan(0);
  });
});

describe("R-2.10 / R-16.7 grid rebuilds hold live handles", () => {
  const rebuilders = [
    ["CollisionSystem's rebuild", (sim: Sim) => rebuildSpatialHash(sim)],
    ["EnemyAISystem's rebuild", (sim: Sim) => EnemyAISystem.run(sim, sim.world.input)],
  ] as const;
  for (const [name, rebuild] of rebuilders) {
    it(`R-16.7: ${name} inserts a recycled slot's live packed handle`, () => {
      const { sim, handles } = world(1, [[0, 0, ENEMY_FACTION_HOSTILE]], true);
      rebuild(sim);
      const buf = createCandidateBuffer();
      sim.world.spatialHash.queryRadius(0, 0, 1, buf);
      expect(buf.length).toBe(1);
      expect(buf.entries[0]!.handle).toBe(handles[0]);
      expect(sim.world.handles.isAlive(buf.entries[0]!.handle)).toBe(true);
    });
  }
});

describe("R-2.11 candidate order across generations", () => {
  it("R-2.11: queryRadius returns candidates ascending by slot index, not packed handle", () => {
    const g = new SpatialHashGrid();
    const recycledLow = (2 + 2 ** 32) as EntityHandle; // slot 2, generation 1
    const freshHigh = 5 as EntityHandle; // slot 5, generation 0
    g.insert(freshHigh, 1, 0);
    g.insert(recycledLow, -1, 0);
    const buf = createCandidateBuffer();
    g.queryRadius(0, 0, 4, buf);
    expect([buf.entries[0]!.handle, buf.entries[1]!.handle]).toEqual([recycledLow, freshHigh]);
  });
});
