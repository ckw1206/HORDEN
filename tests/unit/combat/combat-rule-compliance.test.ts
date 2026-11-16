/**
 * `tests/unit/combat/combat-rule-compliance` — combat rules a live run applies
 * through the registered systems: `R-6.5` elemental resistance, `R-8.3` Slow and the
 * `R-3.12` knockback immunity window.
 */

import { describe, expect, it } from "vitest";

import { ENEMY_DEFS } from "@/content/enemies";
import type { Element } from "@/core/content-enums";
import { idx } from "@/core/ecs";
import type { InputFrame } from "@/core/input";
import { applyKnockback } from "@/sim/abilities";
import {
  createDamageInstance,
  enemyArmorDR,
  releaseEntityStores,
  type VelocityStore,
} from "@/sim/combat";
import { SLOW_DEFAULT_MAGNITUDE } from "@/sim/combat/status-effects/slow";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { drainSpawnRequests, Promotion } from "@/sim/spawn";
import { DamageSystem } from "@/sim/systems/damage-system";
import { healthStoreFor } from "@/sim/systems/health-system";

import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc0b7a7,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** Realise one plain `archetype` enemy at `x`; return its handle. */
function spawnEnemy(h: SimHarness, archetype: string, x: number) {
  const requests = h.sim.spawnScratch.requests;
  requests.count = 1;
  requests.archetypeIds[0] = archetype as never;
  requests.xs[0] = x;
  requests.ys[0] = 0;
  requests.zs[0] = 0;
  requests.costs[0] = 1;
  requests.promotions[0] = Promotion.None;
  requests.usedAnchor[0] = false;
  requests.ds[0] = 1;
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  const before = new Set(enemies.slots());
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  const slot = [...enemies.slots()].find((s) => !before.has(s))!;
  return h.sim.world.handles.handleAt(slot);
}

/** Health lost by `handle` to one unmodified `base` hit of `element`. */
function hitLoss(
  h: SimHarness,
  handle: ReturnType<SimHarness["sim"]["world"]["handles"]["handleAt"]>,
  base: number,
  element: Element,
): number {
  const record = healthStoreFor(h.sim.world).recordFor(handle);
  // A deep pool, so no hit is clipped by the health left (R-6.9 overkill).
  record.maxHealth = 1000;
  record.health = 1000;
  const before = record.health;
  const hit = createDamageInstance();
  hit.sourceHandle = null;
  hit.targetHandle = handle;
  hit.abilityId = null;
  hit.element = element;
  hit.baseDamage = base;
  hit.pctPool = 1;
  hit.critEligible = false;
  hit.ignoresAttackerPools = true;
  h.sim.world.queues.damage.enqueue(hit);
  DamageSystem.run(h.sim, IDLE);
  return before - record.health;
}

describe("R-6.5: elemental resistance reaches the damage pipeline", () => {
  it("scales a hit by (1 - resist) for the instance's element, both directions", () => {
    const h = liveSim();
    const bloom = ENEMY_DEFS.find((d) => d.id === "explosive_bloom")!.stats;
    const handle = spawnEnemy(h, "explosive_bloom", 12);
    const code = (
      h.sim.world.stores.byName.get("Enemy") as { archetypeCodeAt(i: number): number | undefined }
    ).archetypeCodeAt(idx(handle))!;
    const dr = enemyArmorDR(code);
    expect(bloom.resistances.Fire).toBeGreaterThan(0);
    expect(bloom.resistances.Water).toBeLessThan(0);

    expect(hitLoss(h, handle, 10, "Fire")).toBeCloseTo(
      10 * (1 - dr) * (1 - bloom.resistances.Fire),
      9,
    );
    expect(hitLoss(h, handle, 10, "Water")).toBeCloseTo(
      10 * (1 - dr) * (1 - bloom.resistances.Water),
      9,
    );
    expect(hitLoss(h, handle, 10, "Physical")).toBeCloseTo(
      10 * (1 - dr) * (1 - bloom.resistances.Physical),
      9,
    );
  });
});

describe("R-8.3: Slow scales an enemy's movement speed by (1 - slowMagnitude)", () => {
  /** Distance a crawler spawned 10 m from the player covers in `ticks`, slowed or not. */
  function travelled(slowed: boolean, ticks: number): number {
    const h = liveSim();
    const handle = spawnEnemy(h, "basic_crawler", 10);
    if (slowed) {
      statusStoreFor(h.sim.world).containerFor(handle).applyStatus("Slow", {
        sourceHandle: null,
        sourceDamage: 0,
        nowTick: h.sim.world.tick,
        element: "Water",
        magnitude: SLOW_DEFAULT_MAGNITUDE,
      });
    }
    const transform = h.sim.world.stores.byName.get("Transform") as {
      get(i: number): Record<string, number> | undefined;
    };
    const x0 = transform.get(idx(handle))!["x"]!;
    h.step(ticks);
    return Math.abs(transform.get(idx(handle))!["x"]! - x0);
  }

  it("a slowed crawler covers about (1 - SLOW_DEFAULT_MAGNITUDE) of an unslowed one's distance", () => {
    const free = travelled(false, 90);
    const slow = travelled(true, 90);
    expect(free).toBeGreaterThan(0.5);
    const ratio = slow / free;
    expect(ratio).toBeGreaterThan(1 - SLOW_DEFAULT_MAGNITUDE - 0.08);
    expect(ratio).toBeLessThan(1 - SLOW_DEFAULT_MAGNITUDE + 0.08);
  });
});

describe("R-3.12: a knocked-back unit ignores further knockback for KNOCKBACK_IMMUNITY_S", () => {
  it("drops a second shove inside the window and accepts one after it", () => {
    const h = liveSim();
    const handle = spawnEnemy(h, "basic_crawler", 12);
    const velocity = h.sim.world.stores.byName.get("Velocity") as VelocityStore;
    const index = idx(handle);
    const vx = () => velocity.vxOf(index);

    applyKnockback(h.sim, handle, 1, 0, 6, null);
    const afterFirst = vx();
    expect(afterFirst).toBeGreaterThan(0);

    // Same tick, then one tick later: both are inside the 0.5 s window.
    applyKnockback(h.sim, handle, 1, 0, 6, null);
    expect(vx()).toBe(afterFirst);
    h.step(1);
    const mid = vx();
    applyKnockback(h.sim, handle, 1, 0, 6, null);
    expect(vx()).toBe(mid);

    // Past the window (0.5 s is 30 ticks at 60 Hz; 40 is safely beyond).
    h.step(40);
    const late = vx();
    applyKnockback(h.sim, handle, 1, 0, 6, null);
    expect(vx() - late).toBeCloseTo(6, 9);
  });

  it("a freed slot does not inherit the window (R-3.12, R-7.7)", () => {
    const h = liveSim();
    const handle = spawnEnemy(h, "basic_crawler", 12);
    applyKnockback(h.sim, handle, 1, 0, 6, null);
    const store = h.sim.world.stores.byName.get("KnockbackState") as {
      get(i: number): unknown;
    };
    expect(store.get(idx(handle))).toBeDefined();
    releaseEntityStores(h.sim.world, handle);
    expect(store.get(idx(handle))).toBeUndefined();
  });
});
