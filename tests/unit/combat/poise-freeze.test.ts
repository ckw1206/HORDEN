/**
 * `R-11.11` poise gates hit-stagger, and `R-8.6`/`R-11.18` give an elite its own
 * Freeze-Immunity window. Both are record fields (`poise`, `freezeImmunityS`) that
 * nothing read on the enemy path; these tests drive the real drain and the real
 * `DamageSystem` / `StatusContainer`, so removing either wire fails them.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";

const IDLE_FRAME: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};
import { FREEZE_IMMUNITY_ELITE_S } from "@/content/balance";
import { ENEMY_DEFS } from "@/content/enemies";
import { secondsToTicks } from "@/core/time";
import { aiRecordFor } from "@/sim/ai/enemy-movement-system";
import { HIT_STAGGER_TICKS, STAGGER_MIN_HIT_FRAC } from "@/sim/ai/enemy-damage-reaction";
import {
  createDamageInstance,
  enemyPoise,
  FREEZE_IMMUNITY_TICKS,
  StatusContainer,
  type HealthStore,
  type StatusStore,
} from "@/sim/combat";
import { drainSpawnRequests, Promotion } from "@/sim/spawn";
import { DamageSystem } from "@/sim/systems/damage-system";
import { StatusEffectSystem } from "@/sim/systems/status-effect-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x9015e,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

function realise(h: SimHarness, id: string, promotion: number): number {
  const requests = h.sim.spawnScratch.requests;
  requests.count = 1;
  requests.archetypeIds[0] = id as never;
  requests.xs[0] = 12;
  requests.ys[0] = 0;
  requests.zs[0] = 0;
  requests.costs[0] = 1;
  requests.promotions[0] = promotion;
  requests.usedAnchor[0] = false;
  requests.ds[0] = 1;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  return [...enemies.slots()][0]!;
}

/** A hit well above `STAGGER_MIN_HIT_FRAC` of max health, but not lethal. */
const BIG_HIT_FRAC = 0.4;

function maxHealthOf(h: SimHarness, slot: number): number {
  const health = h.sim.world.stores.byName.get("Health") as HealthStore;
  return health.get(slot)!.maxHealth;
}

/** Queue one non-lethal ability hit (`abilityId` set) on `slot` and resolve it. */
function hit(
  h: SimHarness,
  slot: number,
  abilityId: string | null,
  baseDamage: number = BIG_HIT_FRAC,
): void {
  const inst = createDamageInstance();
  inst.sourceHandle = null;
  inst.targetHandle = h.sim.world.handles.handleAt(slot);
  inst.abilityId = abilityId as never;
  inst.baseDamage = baseDamage * maxHealthOf(h, slot);
  inst.pctPool = 1;
  inst.critEligible = false;
  inst.ignoresAttackerPools = true;
  h.sim.world.queues.damage.enqueue(inst);
  DamageSystem.run(h.sim, IDLE_FRAME);
}

function staggerOf(h: SimHarness, slot: number): number {
  return aiRecordFor(h.sim.world, h.sim.world.handles.handleAt(slot))!.staggerTicksLeft;
}

describe("R-11.11 — poise gates hit-stagger on the enemy path", () => {
  it("poise 0 (basic_crawler): an ability hit staggers for HIT_STAGGER_TICKS", () => {
    const h = liveSim();
    const slot = realise(h, "basic_crawler", Promotion.None);
    expect(ENEMY_DEFS.find((d) => (d.id as string) === "basic_crawler")!.stats.poise).toBe(0);
    expect(staggerOf(h, slot)).toBe(0);
    hit(h, slot, "test_ability");
    expect(staggerOf(h, slot)).toBe(HIT_STAGGER_TICKS);
  });

  it("poise 1 (an elite, R-11.18): the same hit does not stagger", () => {
    const h = liveSim();
    const slot = realise(h, "elite_alpha", Promotion.Alpha);
    const store = h.sim.world.stores.byName.get("Enemy") as {
      archetypeCodeAt(i: number): number | undefined;
    };
    expect(enemyPoise(store.archetypeCodeAt(slot)!)).toBe(1);
    hit(h, slot, "test_ability");
    expect(staggerOf(h, slot)).toBe(0);
  });

  it("poise 1 (tank_bulwark): the same hit does not stagger", () => {
    const h = liveSim();
    const slot = realise(h, "tank_bulwark", Promotion.None);
    hit(h, slot, "test_ability");
    expect(staggerOf(h, slot)).toBe(0);
  });

  it("a hit below STAGGER_MIN_HIT_FRAC of max health does not stagger; one at or above does", () => {
    const h = liveSim();
    const slot = realise(h, "basic_crawler", Promotion.None);
    hit(h, slot, "test_ability", STAGGER_MIN_HIT_FRAC - 0.05);
    expect(staggerOf(h, slot)).toBe(0);
    hit(h, slot, "test_ability", STAGGER_MIN_HIT_FRAC + 0.05);
    expect(staggerOf(h, slot)).toBe(HIT_STAGGER_TICKS);
  });

  it("a status tick (no ability) is not a melee or large hit and does not stagger", () => {
    const h = liveSim();
    const slot = realise(h, "basic_crawler", Promotion.None);
    hit(h, slot, null);
    expect(staggerOf(h, slot)).toBe(0);
  });
});

/**
 * Apply Freeze to `slot`'s container and run the real `StatusEffectSystem` until it
 * expires, returning the container and the expiry tick. The system supplies the
 * owner's archetype code, so the window is whatever `R-8.6`/`R-11.18` derive.
 */
function freezeThroughExpiry(
  h: SimHarness,
  slot: number,
): { container: StatusContainer; expiry: number } {
  const store = h.sim.world.stores.byName.get("StatusEffects") as StatusStore;
  const container = store.containerFor(h.sim.world.handles.handleAt(slot));
  container.applyStatus("Freeze", {
    sourceHandle: null,
    sourceDamage: 1,
    nowTick: 0,
    element: "Water",
  });
  let tick = 0;
  while (container.countOf("Freeze") > 0) {
    tick += 1;
    h.sim.world.tick = tick;
    StatusEffectSystem.run(h.sim, IDLE_FRAME);
  }
  return { container, expiry: tick };
}

function refreeze(container: StatusContainer, nowTick: number): void {
  container.applyStatus("Freeze", {
    sourceHandle: null,
    sourceDamage: 1,
    nowTick,
    element: "Water",
  });
}

describe("R-8.6/R-11.18 — an elite's Freeze-Immunity window is FREEZE_IMMUNITY_ELITE_S", () => {
  it("a plain enemy is immune for FREEZE_IMMUNITY_S after the Freeze expires", () => {
    const h = liveSim();
    const slot = realise(h, "basic_crawler", Promotion.None);
    const { container, expiry } = freezeThroughExpiry(h, slot);
    expect(container.isFreezeImmune(expiry + FREEZE_IMMUNITY_TICKS - 1)).toBe(true);
    expect(container.isFreezeImmune(expiry + FREEZE_IMMUNITY_TICKS)).toBe(false);
    refreeze(container, expiry + FREEZE_IMMUNITY_TICKS);
    expect(container.countOf("Freeze")).toBe(1);
  });

  it("an elite stays immune for the longer elite window, and a Freeze then becomes Slow", () => {
    const h = liveSim();
    const slot = realise(h, "elite_alpha", Promotion.Alpha);
    const eliteTicks = secondsToTicks(FREEZE_IMMUNITY_ELITE_S);
    expect(eliteTicks).toBeGreaterThan(FREEZE_IMMUNITY_TICKS);

    const { container, expiry } = freezeThroughExpiry(h, slot);
    // Inside the elite window but past a plain enemy's: still immune.
    expect(container.isFreezeImmune(expiry + FREEZE_IMMUNITY_TICKS)).toBe(true);
    expect(container.isFreezeImmune(expiry + eliteTicks - 1)).toBe(true);
    expect(container.isFreezeImmune(expiry + eliteTicks)).toBe(false);

    refreeze(container, expiry + FREEZE_IMMUNITY_TICKS);
    expect(container.countOf("Freeze")).toBe(0);
    expect(container.countOf("Slow")).toBe(1);
    // After its own window an elite freezes again.
    refreeze(container, expiry + eliteTicks);
    expect(container.countOf("Freeze")).toBe(1);
  });

  it("a bare container (no enemy code) keeps the R-8.6 default", () => {
    const container = new StatusContainer();
    container.grantFreezeImmunity(10);
    expect(container.isFreezeImmune(10 + FREEZE_IMMUNITY_TICKS - 1)).toBe(true);
    expect(container.isFreezeImmune(10 + FREEZE_IMMUNITY_TICKS)).toBe(false);
  });
});
