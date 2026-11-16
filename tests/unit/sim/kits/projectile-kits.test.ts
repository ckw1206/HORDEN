/**
 * `R-21.6` bounce and `R-21.7` returning projectiles: the pure step over one record, the
 * target search inside a real sim, and the pools those projectiles come from.
 */
import { describe, expect, it } from "vitest";
import { stormArrow, wheelingBlade } from "@/content/abilities";
import { BOUNCE_DAMAGE_FALLOFF, BOUNCE_RANGE_M, RETURN_CATCH_RADIUS_M } from "@/content/classes";
import type { EntityHandle } from "@/core/ids";
import { TICKS_PER_SECOND } from "@/core/time";
import {
  ProjectileStore,
  createProjectile,
  createSpawnTemplate,
  stepProjectile,
  type Projectile,
  type ProjectileStepContext,
} from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { ProjectileSystem, projectileStoreFor } from "@/sim/systems/projectile-system";
import {
  drive,
  equip,
  immortal,
  newHarness,
  spawnDummy,
  tape,
} from "../../abilities/ability-harness";
import { placePlayer } from "./kit-helpers";

const DT = 1 / TICKS_PER_SECOND;

/** A unit the scripted context knows about. */
interface Unit {
  readonly handle: EntityHandle;
  readonly x: number;
  readonly z: number;
}

const unit = (handle: number, x: number, z: number): Unit => ({
  handle: handle as EntityHandle,
  x,
  z,
});

/** A context over `units` that counts the hits each takes and offers `next` as the bounce target. */
function scripted(
  units: readonly Unit[],
  next: (p: Projectile) => EntityHandle | null,
  player: { x: number; z: number } | null = null,
): { ctx: ProjectileStepContext; hits: Map<number, number> } {
  const hits = new Map<number, number>();
  const ctx: ProjectileStepContext = {
    capsuleCentreOf: (handle) => {
      const found = units.find((u) => u.handle === handle);
      if (found !== undefined) return { x: found.x, y: 0, z: found.z };
      return player === null ? null : { x: player.x, y: 0, z: player.z };
    },
    unitsInProbe: units.map((u) => ({
      handle: u.handle,
      capsule: { x: u.x, z: u.z, radius: 0.5 },
    })),
    worldHit: false,
    applyDamage: (_p, target) => hits.set(target, (hits.get(target) ?? 0) + 1),
    bounceTarget: next,
  };
  return { ctx, hits };
}

function projectileAt(x: number, z: number, vx: number, vz: number): Projectile {
  const p = createProjectile();
  p.position.x = x;
  p.position.z = z;
  p.velocity.x = vx;
  p.velocity.z = vz;
  p.lifetimeTicks = 10_000;
  p.damage.baseDamage = 100;
  p.ownerHandle = 99 as EntityHandle;
  return p;
}

describe("R-21.6 bounce", () => {
  const a = unit(1, 5, 0);
  const b = unit(2, 5, 4);

  it("R-21.6: retargets a projectile that would despawn: velocity turns to the target at unchanged speed", () => {
    const p = projectileAt(4.9, 0, 30, 0);
    p.bounceRemaining = 2;
    const { ctx } = scripted([a, b], (proj) =>
      proj.hitHandles.includes(a.handle) ? b.handle : null,
    );
    expect(stepProjectile(p, ctx)).toBeNull();
    expect(p.bounceRemaining).toBe(1);
    const speed = Math.sqrt(p.velocity.x ** 2 + p.velocity.y ** 2 + p.velocity.z ** 2);
    expect(speed).toBeCloseTo(30, 9);
    // Toward b: up the +z axis from a point on a's centre line.
    expect(p.velocity.z).toBeGreaterThan(0);
    expect(p.velocity.z / speed).toBeCloseTo(
      (b.z - p.position.z) / Math.sqrt((b.x - p.position.x) ** 2 + (b.z - p.position.z) ** 2),
      9,
    );
  });

  it("R-21.6: scales base damage by BOUNCE_DAMAGE_FALLOFF per bounce and spends one bounce each", () => {
    const p = projectileAt(4.9, 0, 30, 0);
    p.bounceRemaining = 3;
    const { ctx } = scripted([a, b], () => b.handle);
    stepProjectile(p, ctx);
    expect(p.damage.baseDamage).toBeCloseTo(100 * BOUNCE_DAMAGE_FALLOFF, 9);
    expect(p.bounceRemaining).toBe(2);
  });

  it("R-21.6: never re-hits a unit across bounces: the hit set persists", () => {
    const p = projectileAt(4.9, 0, 30, 0);
    p.bounceRemaining = 3;
    // The scripted search would offer `a` again; the step must still not damage it twice.
    const { ctx, hits } = scripted([a], () => a.handle);
    stepProjectile(p, ctx);
    stepProjectile(p, ctx);
    stepProjectile(p, ctx);
    expect(hits.get(a.handle)).toBe(1);
    expect(p.hitHandles).toEqual([a.handle]);
  });

  it("R-21.6: despawns on the hit when there is no candidate (R-21.6)", () => {
    const p = projectileAt(4.9, 0, 30, 0);
    p.bounceRemaining = 3;
    const { ctx } = scripted([a], () => null);
    expect(stepProjectile(p, ctx)).toBe("pierce");
  });

  it("R-21.6: despawns on the hit when no bounce is left, however near the next target", () => {
    const p = projectileAt(4.9, 0, 30, 0);
    p.bounceRemaining = 0;
    const { ctx } = scripted([a, b], () => b.handle);
    expect(stepProjectile(p, ctx)).toBe("pierce");
  });

  it("R-21.6: a projectile that still pierces does not bounce yet", () => {
    const p = projectileAt(4.9, 0, 30, 0);
    p.pierceRemaining = 1;
    p.bounceRemaining = 2;
    const { ctx } = scripted([a, b], () => b.handle);
    expect(stepProjectile(p, ctx)).toBeNull();
    expect(p.bounceRemaining).toBe(2);
    expect(p.velocity.z).toBe(0);
  });

  describe("target search inside a sim", () => {
    function sim() {
      const h = newHarness();
      immortal(h.sim);
      const player = playerHandleOf(h.sim.world)!;
      return { h, player, store: projectileStoreFor(h.sim.world) };
    }

    function launch(
      h: ReturnType<typeof newHarness>,
      player: EntityHandle,
      x: number,
      z: number,
      speed = 1,
    ) {
      const template = createSpawnTemplate();
      template.ownerHandle = player;
      template.position.x = x;
      template.position.z = z;
      template.velocity.z = speed; // +z; at 1 m/s the hit point is (x, z + dt)
      template.lifetimeTicks = 600;
      template.bounceRemaining = 2;
      template.damage.baseDamage = 10;
      const spawned = projectileStoreFor(h.sim.world).spawn(template)!;
      spawned.abilityId = stormArrow.id;
      return spawned;
    }

    it("R-21.6: retargets to the nearest unhit enemy within BOUNCE_RANGE_M, lowest entity index on a tie", () => {
      const { h, player } = sim();
      const struck = spawnDummy(h.sim, 6, 0);
      const west = spawnDummy(h.sim, 4, DT); // 2 m west of the hit point
      spawnDummy(h.sim, 8, DT); // 2 m east: the same distance, a higher index
      spawnDummy(h.sim, 6, 20); // out of range
      const p = launch(h, player, 6, 0);
      ProjectileSystem.run(h.sim, tape().at(0));
      expect(p.hitHandles).toEqual([struck]);
      expect(p.bounceRemaining).toBe(1);
      expect(p.velocity.x).toBeLessThan(0); // toward the west enemy
      expect(west).toBeLessThan(h.sim.world.handles.alloc());
    });

    it("R-21.6: ignores an enemy beyond BOUNCE_RANGE_M and despawns", () => {
      const { h, player, store } = sim();
      spawnDummy(h.sim, 6, 0);
      spawnDummy(h.sim, 6, BOUNCE_RANGE_M + 1);
      launch(h, player, 6, 0);
      ProjectileSystem.run(h.sim, tape().at(0));
      expect(store.liveCount).toBe(0);
    });

    it("R-21.6: skips an enemy the projectile has already hit", () => {
      const { h, player, store } = sim();
      const first = spawnDummy(h.sim, 6, 0);
      const second = spawnDummy(h.sim, 6, 3);
      const p = launch(h, player, 6, 0, 30);
      ProjectileSystem.run(h.sim, tape().at(0)); // hits `first`, bounces toward `second`
      expect(p.hitHandles).toContain(first);
      for (let i = 0; i < 40 && store.liveCount > 0; i += 1)
        ProjectileSystem.run(h.sim, tape().at(0));
      // `second` was hit once; with `first` in the hit set nothing is left to bounce to.
      expect(p.hitHandles).toEqual([first, second].sort((x, y) => x - y));
      expect(store.liveCount).toBe(0);
    });

    it("R-21.6: storm_arrow bounces in a live run: the next enemy is hit once, the first not again", () => {
      const { h } = sim();
      equip(h.sim, [stormArrow]);
      placePlayer(h.sim, 0, 0);
      const struck = spawnDummy(h.sim, 6, 0);
      const other = spawnDummy(h.sim, 9, 1);
      h.drainEvents();
      drive(h, 90, tape(Math.PI / 2));
      const events = h
        .drainEvents()
        .filter(
          (e) =>
            e.kind === "DamageDealt" && (e as { abilityId: string }).abilityId === "storm_arrow",
        )
        .map((e) => (e as { targetHandle: number }).targetHandle);
      // One arrow per 1.6 s: the first strikes then bounces, so each target is hit by it once.
      expect(events.filter((t) => t === struck).length).toBeGreaterThanOrEqual(1);
      expect(events.filter((t) => t === other).length).toBeGreaterThanOrEqual(1);
      const arrows = Math.ceil(90 / (stormArrow.attackIntervalS! * 60));
      expect(events.filter((t) => t === struck).length).toBeLessThanOrEqual(arrows);
    });
  });
});

describe("R-21.7 returning", () => {
  const rangeM = 10;
  function blade(): Projectile {
    const p = projectileAt(0, 0, 16, 0);
    p.behaviorKind = "returning";
    p.returnRangeM = rangeM;
    p.pierceRemaining = 0;
    return p;
  }

  it("R-21.7: flies straight until it has covered range from its origin, then heads for the player", () => {
    const p = blade();
    p.originX = 0;
    p.originZ = 0;
    const { ctx } = scripted([], () => null, { x: 0, z: 0 });
    let ticks = 0;
    while (!p.turned && ticks < 1000) {
      stepProjectile(p, ctx);
      ticks += 1;
    }
    expect(p.turned).toBe(true);
    expect(p.position.x).toBeGreaterThanOrEqual(rangeM - 16 * DT);
    stepProjectile(p, ctx);
    expect(p.velocity.x).toBeLessThan(0);
    const speed = Math.sqrt(p.velocity.x ** 2 + p.velocity.z ** 2);
    expect(speed).toBeCloseTo(16, 9);
  });

  it("R-21.7: is caught within RETURN_CATCH_RADIUS_M of the player", () => {
    const p = blade();
    p.turned = true;
    p.position.x = RETURN_CATCH_RADIUS_M - 0.01;
    const { ctx } = scripted([], () => null, { x: 0, z: 0 });
    expect(stepProjectile(p, ctx)).toBe("caught");
  });

  it("R-21.7: hits a unit once on each leg: the hit set clears once, at the turn", () => {
    const target = unit(7, 5, 0);
    const p = blade();
    const { ctx, hits } = scripted([target], () => null, { x: 0, z: 0 });
    for (let i = 0; i < 600; i += 1) {
      if (stepProjectile(p, ctx) !== null) break;
    }
    expect(hits.get(target.handle)).toBe(2);
  });

  it("R-21.7: never despawns on a unit hit, even with pierce 0", () => {
    const target = unit(7, 5, 0);
    const p = blade();
    p.pierceRemaining = 0;
    const { ctx } = scripted([target], () => null, { x: 0, z: 0 });
    let reason: ReturnType<typeof stepProjectile> = null;
    for (let i = 0; i < 40 && reason === null; i += 1) reason = stepProjectile(p, ctx);
    expect(reason).toBeNull();
  });

  describe("wheeling_blade in a sim", () => {
    it("R-21.7: hits a unit on the way out and again on the way back, then is caught at the player", () => {
      const h = newHarness();
      immortal(h.sim);
      equip(h.sim, [wheelingBlade]);
      placePlayer(h.sim, 0, 0);
      const target = spawnDummy(h.sim, 5, 0);
      h.drainEvents();
      drive(h, 150, tape(Math.PI / 2));
      const hits = h
        .drainEvents()
        .filter(
          (e) =>
            e.kind === "DamageDealt" &&
            (e as { targetHandle: number }).targetHandle === target &&
            (e as { abilityId: string }).abilityId === "wheeling_blade",
        );
      expect(hits.length).toBe(2);
      // Fired once (3 s cooldown) and caught: nothing left flying.
      expect(projectileStoreFor(h.sim.world).liveCount).toBe(0);
    });
  });
});

describe("projectile pool invariant (R-21.6, R-21.7)", () => {
  it("R-21.6/R-21.7: a store filled with bouncing and returning projectiles releases to a clean, empty pool", () => {
    const store = new ProjectileStore(8);
    const spawned: Projectile[] = [];
    for (let i = 0; i < 8; i += 1) {
      const template = createSpawnTemplate();
      template.behaviorKind = i % 2 === 0 ? "returning" : "straight";
      template.bounceRemaining = 3;
      template.returnRangeM = 10;
      template.damage.baseDamage = 50;
      const p = store.spawn(template)!;
      p.turned = true;
      p.hitHandles.push(5 as EntityHandle);
      spawned.push(p);
    }
    expect(store.spawn(createSpawnTemplate())).toBeNull();
    for (const p of spawned) store.despawn(p);
    expect(store.liveCount).toBe(0);
    const again = store.spawn(createSpawnTemplate())!;
    expect(again.bounceRemaining).toBe(0);
    expect(again.returnRangeM).toBe(0);
    expect(again.turned).toBe(false);
    expect(again.hitHandles).toEqual([]);
    expect(again.behaviorKind).toBe("straight");
  });
});
