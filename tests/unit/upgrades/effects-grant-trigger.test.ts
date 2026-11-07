/**
 * `R-10.14`/`04` §7.3 — every effect an offered upgrade carries does something.
 * Each case applies the real upgrade through the real application seam and drives
 * the real `DamageSystem`/`HealthSystem`, then checks the observable the card
 * promises (`R-6.2`, `R-6.4`, `R-7.2`, `R-7.3`, `R-7.10`, `R-8`, `R-9.11`).
 */
import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { attrArea } from "@/content/upgrades";
import { idx, type EntityHandle } from "@/core/ecs";
import { createDamageInstance, NO_TICK } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import { runDamagePctPool, startRunLoadout } from "@/sim/progression";
import { applyLevelUpSelection } from "@/sim/systems/level-up-system";
import { DamageSystem } from "@/sim/systems/damage-system";
import { healthStoreFor, stepHealth } from "@/sim/systems/health-system";
import { statusStoreFor } from "@/sim/systems/status-effect-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

interface Stores {
  place(index: number, p: { x: number; z: number }, rotY: number): void;
  set(index: number, row: Record<string, number>): void;
}

function arena() {
  const { sim } = makeSim({
    content: createFixtureSpec(),
    runSeed: 11,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  startRunLoadout(sim.world, cinderBolt);
  const player = playerHandleOf(sim.world)!;
  const playerRecord = healthStoreFor(sim.world).recordFor(player);
  playerRecord.maxHealth = 100;
  playerRecord.health = 50;
  playerRecord.invulnerableUntilTick = NO_TICK;
  const enemy = sim.world.handles.alloc();
  const enemyRecord = healthStoreFor(sim.world).recordFor(enemy);
  enemyRecord.maxHealth = 1e6;
  enemyRecord.health = 1e6;
  (sim.world.stores.byName.get("Transform") as Stores).place(idx(enemy), { x: 5, z: 5 }, 0);
  (sim.world.stores.byName.get("Enemy") as Stores).set(idx(enemy), {
    archetypeId: 0,
    faction: 0,
    spawnAnchorIdx: 0,
    tier: 0,
  });
  return { sim, player, playerRecord, enemy, enemyRecord };
}

type Arena = ReturnType<typeof arena>;

function take(a: Arena, upgradeDefId: string, times = 1): void {
  for (let i = 0; i < times; i += 1) {
    applyLevelUpSelection(a.sim, a.sim.world.progression, { kind: "apply", upgradeDefId });
  }
}

/** Resolve one hit of `baseDamage` from `from` onto `to` through `DamageSystem`. */
function hit(a: Arena, from: EntityHandle, to: EntityHandle, baseDamage: number): void {
  const inst = createDamageInstance();
  inst.sourceHandle = from;
  inst.targetHandle = to;
  inst.abilityId = null;
  inst.element = "Physical";
  inst.tick = a.sim.world.tick;
  inst.baseDamage = baseDamage;
  inst.critEligible = false;
  a.sim.world.queues.damage.enqueue(inst);
  DamageSystem.run(a.sim, a.sim.world.input);
}

describe("R-9.11 fallback_heal", () => {
  it("R-9.11/R-7.10: selecting Field Ration heals the player by its authored amount", () => {
    const a = arena();
    take(a, "fallback_heal");
    expect(a.playerRecord.health).toBe(70);
  });

  it("R-7.10: the heal is scaled by healingEffectiveness and clamped to maxHealth", () => {
    const a = arena();
    const run = a.sim.world.progression;
    run.modifiers.push({
      id: run.nextModifierId,
      sourceKind: "runUpgrade",
      sourceId: "test",
      stat: "healingEffectiveness",
      op: "pctAdd",
      value: 0.5,
    });
    run.nextModifierId += 1;
    a.playerRecord.health = 90;
    take(a, "fallback_heal");
    expect(a.playerRecord.health).toBe(100);
  });
});

describe("Stone Skin", () => {
  it("R-6.4: damage reduction lowers the damage the player takes", () => {
    const control = arena();
    hit(control, control.enemy, control.player, 20);
    const taken = 50 - control.playerRecord.health;

    const a = arena();
    take(a, "stone_skin", 5);
    hit(a, a.enemy, a.player, 20);
    const reduced = 50 - a.playerRecord.health;
    expect(taken).toBeCloseTo(20, 10);
    expect(reduced).toBeCloseTo(20 * (1 - 0.2), 10);
  });

  it("R-7.2/R-7.10: regen heals the player each tick through healPlayer", () => {
    const a = arena();
    take(a, "stone_skin", 2);
    stepHealth(a.sim, 1);
    expect(a.playerRecord.health).toBeCloseTo(51, 10);
  });

  it("R-7.2: regen does not exceed maxHealth and does not heal without the upgrade", () => {
    const a = arena();
    stepHealth(a.sim, 1);
    expect(a.playerRecord.health).toBe(50);
    take(a, "stone_skin", 8);
    a.playerRecord.health = 99.5;
    stepHealth(a.sim, 1);
    expect(a.playerRecord.health).toBe(100);
  });
});

describe("Flame Core", () => {
  it("R-6.2: elementPct adds to the pool of Fire abilities only", () => {
    const a = arena();
    const run = a.sim.world.progression;
    expect(runDamagePctPool(run, 0, "Fire")).toBe(1);
    take(a, "flame_core");
    expect(runDamagePctPool(run, 0, "Fire")).toBeCloseTo(1.08, 10);
    expect(runDamagePctPool(run, 0, "Water")).toBe(1);
    expect(runDamagePctPool(run, 0)).toBe(1);
  });

  it("R-8: its on-hit trigger sets foes alight through the status gate; without it nothing burns", () => {
    const control = arena();
    for (let i = 0; i < 60; i += 1) hit(control, control.player, control.enemy, 5);
    expect(statusStoreFor(control.sim.world).peek(control.enemy)?.countOf("Burn") ?? 0).toBe(0);

    const a = arena();
    take(a, "flame_core");
    for (let i = 0; i < 60; i += 1) hit(a, a.player, a.enemy, 5);
    expect(statusStoreFor(a.sim.world).peek(a.enemy)?.countOf("Burn") ?? 0).toBeGreaterThan(0);
  });

  it("R-8: a hit the player takes does not fire its on-hit trigger", () => {
    const a = arena();
    take(a, "flame_core");
    for (let i = 0; i < 60; i += 1) hit(a, a.enemy, a.player, 0.001);
    expect(statusStoreFor(a.sim.world).peek(a.player)?.countOf("Burn") ?? 0).toBe(0);
  });
});

describe("Broodroot", () => {
  it("R-7.3: taking a hit raises a shield of the authored amount; without the upgrade none", () => {
    const control = arena();
    hit(control, control.enemy, control.player, 5);
    expect(control.playerRecord.shield).toBe(0);

    const a = arena();
    take(a, "broodroot");
    hit(a, a.enemy, a.player, 5);
    expect(a.playerRecord.shield).toBe(4);
  });

  it("R-7.3: repeated hits cannot stack the shield past the authored ceiling", () => {
    const a = arena();
    take(a, "broodroot", 2);
    for (let i = 0; i < 6; i += 1) hit(a, a.enemy, a.player, 0.001);
    expect(a.playerRecord.shield).toBeLessThanOrEqual(8);
    expect(a.playerRecord.shield).toBeGreaterThan(0);
  });

  it("R-7.3: the shield drains away over its authored duration", () => {
    const a = arena();
    take(a, "broodroot");
    hit(a, a.enemy, a.player, 0.001);
    const full = a.playerRecord.shield;
    stepHealth(a.sim, 1);
    expect(a.playerRecord.shield).toBeCloseTo(full - 4 / 3, 10);
    stepHealth(a.sim, 3);
    expect(a.playerRecord.shield).toBe(0);
  });

  it("R-7.3: the shield absorbs the next hit before health", () => {
    const a = arena();
    take(a, "broodroot");
    hit(a, a.enemy, a.player, 0.001);
    const before = a.playerRecord.health;
    hit(a, a.enemy, a.player, 3.5);
    expect(a.playerRecord.health).toBe(before);
  });
});

describe("Focused Craft (up_passive_area)", () => {
  it("R-6.2: its card promises only what it does, a damage-pool bonus", () => {
    expect(attrArea.description.toLowerCase()).not.toContain("area");
    expect(attrArea.effects).toEqual([
      { kind: "statModifier", stat: "abilityPct", mode: "pct", value: 0.06 },
    ]);
    const a = arena();
    take(a, "up_passive_area");
    expect(runDamagePctPool(a.sim.world.progression)).toBeCloseTo(1.06, 10);
  });
});
