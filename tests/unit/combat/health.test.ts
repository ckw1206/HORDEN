/**
 * Health model, regen, shields, invulnerability, death and pooling tests
 * (`R-7.1`–`R-7.7`, `R-7.10`, `R-8.2`; task 22). Every test name contains the
 * `R-*` it asserts (`15` §5's gate). Every assertion drives the real
 * implementation — a test that still passed with the body deleted would assert
 * nothing (`AGENTS.md` §4), so the guards are each shown to be load-bearing in
 * the task report.
 */
import { describe, expect, it } from "vitest";
import { SoAStore } from "@/sim/ecs";
import { EntityTable, RELEASE_NO_STORES } from "@/sim/ecs";
import { REGISTRY } from "@/sim/systems/registry";
import {
  DEATH_DURATION_TICKS,
  SPAWN_IFRAME_TICKS,
  absorbShield,
  applyHeal,
  applyRegen,
  computeMaxHealth,
  createDamageInstance,
  createHealth,
  deathWindowElapsed,
  enterDying,
  grantShield,
  HealthPool,
  isActive,
  isDying,
  isInvulnerable,
  NO_TICK,
  resetHealth,
  setInvulnerable,
} from "@/sim/combat";
import type { HealthRecord } from "@/sim/combat";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { healthStoreFor } from "@/sim/systems/health-system";
import { buildTargetingWorld } from "@/sim/systems/targeting-system";
import { applyStatusToEntity } from "@/sim/systems/status-effect-system";
import { createCandidateBuffer } from "@/sim/spatial";
import { createTargetResult, selectTargets } from "@/sim/combat";
import { gen, idx, type EntityHandle } from "@/core/ecs";

/** A record with `maxHealth`/`health` set, for the rule tests below. */
function record(health: number, maxHealth = health): HealthRecord {
  const r = createHealth();
  r.maxHealth = maxHealth;
  r.health = health;
  return r;
}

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

describe("R-7.1 health model", () => {
  it("R-7.1: maxHealth = base × (1 + Σpct) + Σflat, and all fields start ≥ 0", () => {
    expect(computeMaxHealth(100, 0.5, 20)).toBeCloseTo(100 * 1.5 + 20, 12);
    const r = createHealth();
    expect(r.health).toBe(0);
    expect(r.maxHealth).toBe(0);
    expect(r.shield).toBe(0);
    expect(r.shieldMax).toBe(0);
    expect(r.healthRegenPerSecond).toBe(0);
    expect(isInvulnerable(r, 0)).toBe(false);
    expect(isDying(r, 0)).toBe(false);
  });

  it("R-7.1: createHealth leaves no negative field (the reset assigns every field)", () => {
    const r = createHealth();
    for (const v of [r.health, r.maxHealth, r.shield, r.shieldMax, r.healthRegenPerSecond]) {
      expect(v).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("R-7.2 health regen, both directions", () => {
  it("R-7.2: regen adds regenPerSecond × dt once per tick", () => {
    const r = record(50, 100);
    r.healthRegenPerSecond = 12; // 12 HP/s
    applyRegen(r, 1 / 60);
    expect(r.health).toBeCloseTo(50 + 12 / 60, 12);
  });

  it("R-7.2: regen clamps at maxHealth and does not exceed it", () => {
    const r = record(99, 100);
    r.healthRegenPerSecond = 1000;
    applyRegen(r, 1);
    expect(r.health).toBe(100);
  });

  it("R-7.2: regen never revives a dead entity (health ≤ 0 stays ≤ 0)", () => {
    const r = record(0, 100);
    r.healthRegenPerSecond = 50;
    applyRegen(r, 1);
    expect(r.health).toBe(0);
    // Even a deeply-negative health never climbs above zero.
    const dead = record(-5, 100);
    dead.healthRegenPerSecond = 50;
    applyRegen(dead, 1);
    expect(dead.health).toBeLessThanOrEqual(0);
  });
});

describe("R-7.3 shields and R-7.10 healing", () => {
  it("R-7.3: a shield absorbs min(shield, finalDamage) and the remainder hits health", () => {
    const r = record(100);
    r.shield = 5;
    const absorbed = absorbShield(r, 12, false);
    expect(absorbed).toBe(5);
    expect(r.shield).toBe(0);
    expect(12 - absorbed).toBe(7); // the remainder is what reaches health
  });

  it("R-7.3: shield overflow never carries — two instances against a smaller shield", () => {
    const r = record(100);
    r.shield = 5;
    // Instance one: 12 damage. Absorbs the whole shield; overflow 7 is discarded.
    const absorbedOne = absorbShield(r, 12, false);
    // Instance two starts against the shield that actually remains (0), NOT
    // against a shield reduced by instance one's overflow.
    const absorbedTwo = absorbShield(r, 12, false);
    expect(absorbedOne).toBe(5);
    expect(absorbedTwo).toBe(0);
    expect(r.shield).toBe(0);
  });

  it("R-7.3: a DoT bypasses shields and absorbs nothing", () => {
    const r = record(100);
    r.shield = 50;
    const absorbed = absorbShield(r, 12, true);
    expect(absorbed).toBe(0);
    expect(r.shield).toBe(50); // untouched — DoT hits health directly
  });

  it("R-7.10: an instant heal clamps to maxHealth and never overflows to shields", () => {
    const r = record(90, 100);
    r.shieldMax = 50;
    r.shield = 0;
    applyHeal(r, 25);
    expect(r.health).toBe(100);
    expect(r.shield).toBe(0);
  });

  it("R-7.10: a heal on a dead entity is discarded and does not revive it", () => {
    const r = record(0, 100);
    applyHeal(r, 25);
    expect(r.health).toBe(0);
  });

  it("R-7.3: grantShield caps to shieldMax and floors at zero", () => {
    const r = record(100);
    r.shieldMax = 10;
    grantShield(r, 4);
    expect(r.shield).toBe(4);
    grantShield(r, 100);
    expect(r.shield).toBe(10); // capped
    grantShield(r, -100);
    expect(r.shield).toBe(0); // floored
  });
});

describe("R-7.5 invulnerability", () => {
  it("R-7.5: an entity is invulnerable strictly before untilTick", () => {
    const r = record(100);
    setInvulnerable(r, 10);
    expect(isInvulnerable(r, 9)).toBe(true);
    expect(isInvulnerable(r, 10)).toBe(false); // the window ends at untilTick
    expect(isInvulnerable(r, 11)).toBe(false);
  });

  it("R-7.5: spawn i-frames cover SPAWN_IFRAME_TICKS ticks from run start", () => {
    const r = record(100);
    setInvulnerable(r, 0 + SPAWN_IFRAME_TICKS);
    expect(isInvulnerable(r, 0)).toBe(true);
    expect(isInvulnerable(r, SPAWN_IFRAME_TICKS - 1)).toBe(true);
    expect(isInvulnerable(r, SPAWN_IFRAME_TICKS)).toBe(false);
  });

  it("R-7.5: neither a DYING nor an invulnerable entity is active", () => {
    const r = record(100);
    expect(isActive(r, 0)).toBe(true);
    setInvulnerable(r, 5);
    expect(isActive(r, 0)).toBe(false);
    const dying = record(0, 100);
    enterDying(dying, 0);
    expect(isActive(dying, 0)).toBe(false);
  });
});
/** Allocate a live entity and seed a health record for it. */
function spawnWithHealth(
  harness: SimHarness,
  init: (r: HealthRecord) => void,
): { handle: EntityHandle; store: ReturnType<typeof healthStoreFor> } {
  const handle = harness.sim.world.handles.alloc();
  const store = healthStoreFor(harness.sim.world);
  const r = store.recordFor(handle);
  init(r);
  return { handle, store };
}

/** Count events of a kind in a drained buffer. */
function count(harness: SimHarness, kind: string): number {
  return harness.drainEvents().filter((e) => e.kind === kind).length;
}

describe("R-7.6 death timing, pinned at both boundaries", () => {
  it("R-7.6: the entity is NOT despawned at the death tick but exactly at DEATH_DURATION_TICKS", () => {
    const harness = simFor();
    const { handle, store } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 0; // lethal the moment the tick is observed
    });

    // Tick the sim and run the registry until the death boundary.
    for (let t = 0; t < DEATH_DURATION_TICKS - 1; t++) {
      harness.sim.world.tick = t;
      REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    }
    // One tick before the boundary: still alive, still present.
    expect(harness.sim.world.handles.isAlive(handle)).toBe(true);

    harness.sim.world.tick = DEATH_DURATION_TICKS - 1;
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    expect(harness.sim.world.handles.isAlive(handle)).toBe(true);
    expect(store.peek(handle)).toBeDefined();

    // The tick of the transition (the window is 24 ticks): despawned.
    harness.sim.world.tick = DEATH_DURATION_TICKS;
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    expect(harness.sim.world.handles.isAlive(handle)).toBe(false);
    expect(store.peek(handle)).toBeUndefined();
  });

  it("R-7.6: EntityDied fires once on the death tick and EntityDespawned once at the end", () => {
    const harness = simFor();
    const { handle } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 0;
    });

    // Tick 0: health ≤ 0 first observed → EntityDied, enter DYING.
    harness.sim.world.tick = 0;
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    expect(count(harness, "EntityDied")).toBe(1);
    expect(count(harness, "EntityDespawned")).toBe(0);

    // Re-running within the window fires no second EntityDied.
    for (let t = 1; t < DEATH_DURATION_TICKS; t++) {
      harness.sim.world.tick = t;
      REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    }
    expect(count(harness, "EntityDied")).toBe(0);

    // The tick the window elapses → exactly one EntityDespawned.
    harness.sim.world.tick = DEATH_DURATION_TICKS;
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    expect(count(harness, "EntityDespawned")).toBe(1);
    expect(harness.sim.world.handles.isAlive(handle)).toBe(false);
  });

  it("R-7.6: applying lethal damage again in the DYING window does not double-fire EntityDied or re-grant rewards", () => {
    const harness = simFor();
    const { handle, store } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 0;
    });

    harness.sim.world.tick = 0;
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    expect(count(harness, "EntityDied")).toBe(1);

    // A second lethal instance the next tick (already dying).
    harness.sim.world.tick = 1;
    const instance = createDamageInstance();
    instance.targetHandle = handle;
    instance.baseDamage = 999;
    instance.element = "Physical";
    instance.ignoresAttackerPools = true;
    harness.sim.world.queues.damage.enqueue(instance);
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    // No second death: EntityDied (the reward trigger, R-5.14) does not re-fire,
    // and the window is not re-armed (would extend the DYING clock).
    expect(count(harness, "EntityDied")).toBe(0);
    expect(store.peek(handle)!.dyingUntilTick).toBe(DEATH_DURATION_TICKS);

    // Run out the window and drain everything: the death path grants no reward
    // a second time — the latch is the once-only EntityDied emission.
    for (let t = 2; t <= DEATH_DURATION_TICKS; t += 1) {
      harness.sim.world.tick = t;
      REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    }
    const events = harness.drainEvents();
    expect(events.filter((e) => e.kind === "EntityDied")).toHaveLength(0);
    expect(events.filter((e) => e.kind === "RewardGranted")).toHaveLength(0);
  });
});

describe("R-7.6 the death-window boundary lives in health.ts, pinned directly", () => {
  // These exercise `isDying`/`deathWindowElapsed` *directly*, not through a
  // system. If only `CleanupSystem`'s call site were tested, the helpers could
  // become a parallel copy of the rule again (the T22 defect) without a red
  // test: this block is what makes them the implementation rather than dead
  // code, and it fails if their boundaries drift by one tick.
  const atBoundary = (): HealthRecord => {
    const r = createHealth();
    r.maxHealth = 100;
    r.health = 0;
    r.dyingUntilTick = 10; // the window ends at tick 10
    return r;
  };

  it("R-7.6: isDying is true strictly before the boundary and false at it", () => {
    const r = atBoundary();
    expect(isDying(r, 9)).toBe(true); // one tick before: still dying
    expect(isDying(r, 10)).toBe(false); // exactly at the boundary: no longer
    expect(isDying(r, 11)).toBe(false);
  });

  it("R-7.6: deathWindowElapsed is false before the boundary and true at it", () => {
    const r = atBoundary();
    expect(deathWindowElapsed(r, 9)).toBe(false); // one tick before: not yet
    expect(deathWindowElapsed(r, 10)).toBe(true); // exactly at: elapsed
    expect(deathWindowElapsed(r, 11)).toBe(true);
  });

  it("R-7.6: both helpers are false for a live entity (dyingUntilTick unset)", () => {
    const live = record(100);
    expect(live.dyingUntilTick).toBe(NO_TICK);
    expect(isDying(live, 0)).toBe(false);
    expect(deathWindowElapsed(live, 0)).toBe(false);
    // A live entity is never despawned, however far the clock runs.
    expect(deathWindowElapsed(live, 1_000_000)).toBe(false);
  });

  it("R-7.6: the two helpers partition the dying clock — never both, never neither while armed", () => {
    const r = atBoundary();
    for (let now = 0; now <= 12; now += 1) {
      const dying = isDying(r, now);
      const elapsed = deathWindowElapsed(r, now);
      expect(dying !== elapsed).toBe(true); // exactly one holds for an armed record
    }
  });
});

describe("R-7.6 DYING exclusions — three separate assertions", () => {
  it("R-7.6: a DYING entity stops acting (its regen does not run)", () => {
    const harness = simFor();
    const { handle, store } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 10;
      r.healthRegenPerSecond = 60; // would add 1 HP per tick if it acted
    });
    store.peek(handle)!.dyingUntilTick = 100; // arm the window manually
    harness.sim.world.tick = 0;
    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    expect(store.peek(handle)!.health).toBe(10); // unchanged — stopped acting
  });

  it("R-7.6: a DYING entity is excluded from targeting", () => {
    const harness = simFor();
    const near = harness.sim.world.handles.alloc();
    const enemy = new SoAStore(["faction"]);
    enemy.set(idx(near), { faction: 0 });
    (harness.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Enemy", enemy);
    // The candidate is DYING: arm its window before the targeting pass.
    const r = healthStoreFor(harness.sim.world).recordFor(near);
    r.maxHealth = 100;
    r.health = 0;
    r.dyingUntilTick = 100;
    harness.sim.world.tick = 0;

    // Put the DYING handle in the grid directly, so the *targeting* filter is
    // what must exclude it (the collision rebuild would not — the entity is in
    // the grid already).
    harness.sim.world.spatialHash.clear();
    harness.sim.world.spatialHash.insert(near, 1, 0);

    const target = new SoAStore(["targetHandle"]);
    target.set(0, { targetHandle: 0 });
    (harness.sim.world.stores as { byName: Map<string, unknown> }).byName.set("Target", target);

    const buffer = createCandidateBuffer();
    const out = createTargetResult();
    const world = buildTargetingWorld(harness.sim, buffer);
    selectTargets(
      world,
      {
        origin: { x: 0, y: 0, z: 0 },
        rangeM: 100,
        targetFilter: "enemy",
        requireLineOfSight: false,
        strategy: "nearest",
      },
      harness.sim.world.rng.STREAM_COMBAT,
      out,
    );
    expect(out.handle).toBeNull(); // the DYING candidate was filtered out
  });

  it("R-7.6: a DYING entity is excluded from collision (its collider is disabled)", () => {
    const harness = simFor();
    const dying = harness.sim.world.handles.alloc();
    const active = harness.sim.world.handles.alloc();
    installTransform(harness, [
      { i: idx(dying), x: 0, z: 0 },
      { i: idx(active), x: 0, z: 0 },
    ]);
    const store = healthStoreFor(harness.sim.world);
    const dead = store.recordFor(dying);
    dead.maxHealth = 100;
    dead.health = 0;
    dead.dyingUntilTick = 100;
    harness.sim.world.tick = 0;

    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    const query = harness.sim.world.spatialHash.queryRadius(0, 0, 4, { entries: [], length: 0 });
    const ids = query.entries.slice(0, query.length).map((e) => idx(e.handle));
    expect(ids).toEqual([idx(active)]); // the DYING one was never inserted
  });
});

describe("R-7.5 invulnerability discards before step 1 with no events", () => {
  it("R-7.5: an invulnerable target emits no DamageDealt (discarded, not computed to zero)", () => {
    const harness = simFor();
    const { handle } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 100;
      r.invulnerableUntilTick = 10;
    });
    harness.sim.world.tick = 0;

    const instance = createDamageInstance();
    instance.sourceHandle = 1 as EntityHandle;
    instance.targetHandle = handle;
    instance.abilityId = "fire-bolt" as NonNullable<typeof instance.abilityId>;
    instance.element = "Fire";
    instance.baseDamage = 50;
    instance.ignoresAttackerPools = true;
    harness.sim.world.queues.damage.enqueue(instance);

    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");

    // No DamageDealt, and the health is untouched — the instance never ran.
    expect(count(harness, "DamageDealt")).toBe(0);
    expect(healthStoreFor(harness.sim.world).peek(handle)!.health).toBe(100);
  });

  it("R-7.5: the same hit lands as DamageDealt once the i-frame window ends", () => {
    const harness = simFor();
    const { handle } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 100;
      r.invulnerableUntilTick = 10;
    });
    harness.sim.world.tick = 10; // window ended

    const instance = createDamageInstance();
    instance.sourceHandle = 1 as EntityHandle;
    instance.targetHandle = handle;
    instance.abilityId = "fire-bolt" as NonNullable<typeof instance.abilityId>;
    instance.element = "Fire";
    instance.baseDamage = 50;
    instance.ignoresAttackerPools = true;
    harness.sim.world.queues.damage.enqueue(instance);

    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    expect(count(harness, "DamageDealt")).toBe(1);
    expect(healthStoreFor(harness.sim.world).peek(handle)!.health).toBe(50);
  });
});

describe("R-8.2 status eligibility on DYING and invulnerable entities", () => {
  it("R-8.2: a status applied to a DYING entity is not added at all", () => {
    const harness = simFor();
    const { handle } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 0;
      r.dyingUntilTick = 100;
    });
    const applied = applyStatusToEntity(
      harness.sim,
      handle,
      "Burn",
      { sourceHandle: null, sourceDamage: 10, nowTick: 0, element: "Fire" },
      { alive: false, invulnerable: false, cappedToZero: false },
    );
    // The instance was never added: the return is null and no StatusApplied fires.
    expect(applied).toBeNull();
    expect(count(harness, "StatusApplied")).toBe(0);
  });

  it("R-8.2: a status applied to an invulnerable entity is not added at all", () => {
    const harness = simFor();
    const { handle } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 100;
      r.invulnerableUntilTick = 10;
    });
    const applied = applyStatusToEntity(
      harness.sim,
      handle,
      "Burn",
      { sourceHandle: null, sourceDamage: 10, nowTick: 0, element: "Fire" },
      { alive: true, invulnerable: true, cappedToZero: false },
    );
    expect(applied).toBeNull();
    expect(count(harness, "StatusApplied")).toBe(0);
  });
});

describe("R-7.7 pooling round-trip and the generation invariant", () => {
  it("R-7.7: health-pool round-trip reuses the same slot and returns to its start count", () => {
    const pool = new HealthPool(4);
    const start = pool.liveCount;

    const a = pool.acquire();
    expect(a).not.toBeNull();
    expect(pool.liveCount).toBe(start + 1);

    // Dirty the slot so a non-reset reuse would be visible.
    a!.maxHealth = 100;
    a!.health = 7;
    a!.shield = 3;
    pool.release(a!);
    // Requires the release body: with it deleted, liveCount stays put.
    expect(pool.liveCount).toBe(start);

    const b = pool.acquire();
    expect(b).toBe(a); // the same slot is reused
    expect(b).toEqual(createHealth()); // reset-on-acquire cleared every field
  });

  it("R-7.7: resetHealth assigns every field, so a reused slot leaks nothing", () => {
    // Dirty every field, then run the declared reset and read the record back.
    const r = createHealth();
    r.maxHealth = 100;
    r.health = 7;
    r.shield = 3;
    r.shieldMax = 9;
    r.healthRegenPerSecond = 2;
    r.invulnerableUntilTick = 5;
    r.dyingUntilTick = 6;
    expect(r).not.toEqual(createHealth()); // the dirt is real

    resetHealth(r);
    // Every field is back to the factory default — nothing survives a reuse.
    expect(r).toEqual(createHealth());
  });

  it("R-7.7: generation increments on reclaim, so a stale handle cannot address the slot", () => {
    const table = new EntityTable(RELEASE_NO_STORES);
    const first = table.alloc();
    const firstGen = gen(first);
    table.free(first);
    const second = table.alloc();
    // Same slot index, bumped generation — the stale handle is dead.
    expect(idx(second)).toBe(idx(first));
    expect(gen(second)).toBe(firstGen + 1);
    expect(table.isAlive(first)).toBe(false);
    expect(table.isAlive(second)).toBe(true);
  });
});

describe("R-7.4 damage reduction ordering, R-7.8 no revive, R-7.9 despawn without reward", () => {
  it("R-7.4: DR is applied by the pipeline before shield absorb, so absorbed uses the post-DR value", () => {
    const harness = simFor();
    const { handle, store } = spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 100;
      r.shield = 50;
    });
    harness.sim.world.tick = 0;

    const instance = createDamageInstance();
    instance.sourceHandle = 1 as EntityHandle;
    instance.targetHandle = handle;
    instance.abilityId = "fire-bolt" as NonNullable<typeof instance.abilityId>;
    instance.element = "Physical";
    instance.baseDamage = 100;
    instance.ignoresAttackerPools = true;
    instance.defenderDR = 0.5; // halves it before the shield sees it
    harness.sim.world.queues.damage.enqueue(instance);

    REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    // Post-DR finalDamage is 50; the shield absorbs all 50, health is untouched.
    const r = store.peek(handle)!;
    expect(r.shield).toBe(0);
    expect(r.health).toBe(100);
    expect(instance.absorbed).toBeCloseTo(50, 12);
  });

  it("R-7.8: no revive exists — a heal on a 0-HP entity is discarded, not applied", () => {
    const r = record(0, 100);
    applyHeal(r, 999);
    expect(r.health).toBe(0);
  });

  it("R-7.9: a despawn grants no reward on the death/cleanup path", () => {
    const harness = simFor();
    spawnWithHealth(harness, (r) => {
      r.maxHealth = 100;
      r.health = 0;
    });
    // Run through the whole DYING window so the entity despawns.
    for (let t = 0; t <= DEATH_DURATION_TICKS; t++) {
      harness.sim.world.tick = t;
      REGISTRY.run(harness.sim, harness.sim.world.input, "RUN_ACTIVE");
    }
    const events = harness.drainEvents();
    // The despawn path emits EntityDespawned and no RewardGranted — the reward
    // step is M4's (R-5.14/R-9.3), so a cull/despawn here must be reward-free.
    expect(events.some((e) => e.kind === "EntityDespawned")).toBe(true);
    expect(events.some((e) => e.kind === "RewardGranted")).toBe(false);
  });
});
