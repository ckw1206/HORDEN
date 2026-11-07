/**
 * `R-6.1`–`R-6.3` — a player projectile's damage instance carries the player's
 * flat adds, the one multiplicative pool and the clamped crit stats from the run's
 * modifiers; crit is rolled once per instance from `STREAM_COMBAT` and never on a
 * DoT tick. Every case drives the real `ProjectileSystem` and `DamageSystem`, and
 * applies Attribute upgrades through the real application seam.
 */
import { describe, expect, it } from "vitest";
import { cinderBolt } from "@/content/abilities";
import { attrArea, attrCrit, attrDamage } from "@/content/upgrades";
import { idx, type EntityHandle } from "@/core/ecs";
import { STREAM_COMBAT, createRngStreams } from "@/core/rng";
import { createDamageInstance, runPipeline, type DamageInstance, type StatKey } from "@/sim/combat";
import { createSpawnTemplate } from "@/sim/combat/projectile-store";
import { startRunLoadout } from "@/sim/progression";
import { applyLevelUpSelection } from "@/sim/systems/level-up-system";
import { rebuildSpatialHash } from "@/sim/systems/collision-system";
import { DamageSystem } from "@/sim/systems/damage-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { ProjectileSystem, projectileStoreFor } from "@/sim/systems/projectile-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

const ENEMY_HEALTH = 100000;
const BASE_DAMAGE = 10;

interface Stores {
  place(index: number, p: { x: number; z: number }, rotY: number): void;
  set(index: number, row: Record<string, number>): void;
}

/** A sim with one hostile enemy at the origin and the starting loadout. */
function arena(seed = 5) {
  const { sim } = makeSim({
    content: createFixtureSpec(),
    runSeed: seed,
    mode: "classic",
    creatureId: "creature.default",
    difficulty: "Normal",
  });
  startRunLoadout(sim.world, cinderBolt);
  const enemy = sim.world.handles.alloc();
  const record = healthStoreFor(sim.world).recordFor(enemy);
  record.maxHealth = ENEMY_HEALTH;
  record.health = ENEMY_HEALTH;
  (sim.world.stores.byName.get("Transform") as Stores).place(idx(enemy), { x: 0, z: 0 }, 0);
  (sim.world.stores.byName.get("Enemy") as Stores).set(idx(enemy), {
    archetypeId: 0,
    faction: 0,
    spawnAnchorIdx: 0,
    tier: 0,
  });
  return { sim, enemy, record };
}

type Arena = ReturnType<typeof arena>;

function take(a: Arena, upgradeDefId: string, times = 1): void {
  for (let i = 0; i < times; i += 1) {
    applyLevelUpSelection(a.sim, a.sim.world.progression, { kind: "apply", upgradeDefId });
  }
}

function push(a: Arena, stat: StatKey, op: "flat" | "pctAdd", value: number): void {
  const run = a.sim.world.progression;
  run.modifiers.push({
    id: run.nextModifierId,
    sourceKind: "runUpgrade",
    sourceId: "test",
    stat,
    op,
    value,
  });
  run.nextModifierId += 1;
}

/** Fire one crit-eligible player projectile through the enemy and return the instance it enqueued. */
function fire(a: Arena, owner: "player" | "enemy" = "player"): DamageInstance[] {
  const template = createSpawnTemplate();
  template.ownerHandle = 1 as EntityHandle;
  template.ownerFaction = owner;
  template.behaviorKind = "straight";
  template.position = { x: 0, y: 0, z: 0 };
  template.velocity = { x: 0, y: 0, z: 0 };
  template.lifetimeTicks = 10;
  template.damage = {
    baseDamage: BASE_DAMAGE,
    element: "Physical",
    critEligible: true,
    bypassShield: false,
  };
  projectileStoreFor(a.sim.world).spawn(template);
  rebuildSpatialHash(a.sim);
  ProjectileSystem.run(a.sim, a.sim.world.input);
  const out: DamageInstance[] = [];
  a.sim.world.queues.damage.drain((inst) => out.push(inst));
  return out;
}

/** HP the enemy loses when one player projectile resolves through `DamageSystem`. */
function damageDealt(a: Arena): number {
  const instances = fire(a);
  expect(instances).toHaveLength(1);
  for (const inst of instances) a.sim.world.queues.damage.enqueue(inst);
  DamageSystem.run(a.sim, a.sim.world.input);
  return ENEMY_HEALTH - a.record.health;
}

describe("R-6.2 the damage pool a player instance carries", () => {
  it("R-6.2: with no attribute taken the instance carries the neutral values", () => {
    const [inst] = fire(arena());
    expect(inst!.pctPool).toBe(1);
    expect(inst!.flatAdds).toBe(0);
    expect(inst!.critChance).toBe(0);
    expect(inst!.critMultiplier).toBe(1);
  });

  it("R-6.2: taking up_attr_damage once puts exactly 1 + 0.06 in the pool and raises damage by 6%", () => {
    const base = damageDealt(arena());
    const a = arena();
    take(a, attrDamage.id);
    const [inst] = fire(a);
    expect(inst!.pctPool).toBe(1 + 0.06);
    expect(damageDealt(arena_with(attrDamage.id, 1))).toBeCloseTo(base * 1.06, 9);
  });

  it("R-6.2: three levels sum additively into one pool (1 + 3 × 0.06), not 1.06³", () => {
    const base = damageDealt(arena());
    const dealt = damageDealt(arena_with(attrDamage.id, 3));
    expect(dealt).toBeCloseTo(base * (1 + 0.06 * 3), 9);
    expect(dealt).not.toBeCloseTo(base * 1.06 ** 3, 6);
  });

  it("R-6.2: the area attribute (abilityPct) shares the one pool with damagePct", () => {
    const a = arena();
    take(a, attrDamage.id);
    take(a, attrArea.id);
    expect(fire(a)[0]!.pctPool).toBe(1 + (0.06 + 0.06));
  });

  it("R-6.1: flat adds are summed into the instance and added before the pool", () => {
    const base = damageDealt(arena());
    const a = arena();
    push(a, "damageFlat", "flat", 4);
    push(a, "damagePct", "pctAdd", 0.5);
    const dealt = damageDealt(a);
    // (BASE + 4) × 1.5 against BASE × 1: both defender terms are identical.
    expect(dealt).toBeCloseTo((base * ((BASE_DAMAGE + 4) * 1.5)) / BASE_DAMAGE, 9);
  });

  it("R-6.2: an enemy-owned projectile does not carry the player's stats", () => {
    const a = arena();
    take(a, attrDamage.id, 3);
    push(a, "critChance", "flat", 0.5);
    const instances = fire(a, "enemy");
    for (const inst of instances) {
      expect(inst.pctPool).toBe(1);
      expect(inst.critChance).toBe(0);
    }
  });
});

describe("R-6.3 crit from the run's stat sheet", () => {
  it("R-6.3: taking up_attr_crit twice puts 0.03 + 0.03 in the instance's critChance", () => {
    const a = arena();
    take(a, attrCrit.id, 2);
    expect(fire(a)[0]!.critChance).toBe(0.03 + 0.03);
  });

  it("R-6.3: critChance is clamped to CRIT_CHANCE_CAP and critMultiplier to [1, CRIT_MULT_CAP]", () => {
    const a = arena();
    push(a, "critChance", "flat", 5);
    push(a, "critMultiplier", "flat", 50);
    const [inst] = fire(a);
    expect(inst!.critChance).toBe(1);
    expect(inst!.critMultiplier).toBe(10);
  });

  it("R-6.3: a guaranteed crit multiplies damage by critMultiplier", () => {
    const base = damageDealt(arena());
    const a = arena();
    push(a, "critChance", "flat", 1);
    push(a, "critMultiplier", "flat", 1);
    expect(damageDealt(a)).toBeCloseTo(base * 2, 9);
  });

  it("R-6.3: crit is rolled once per instance, so STREAM_COMBAT advances by one draw with or without crit stats", () => {
    const drawsAfterHit = (modify: (a: Arena) => void): number => {
      const a = arena(9);
      modify(a);
      // Count the draws the combat stream serves while one hit resolves.
      const rng = a.sim.world.rng.STREAM_COMBAT as { nextFloat(): number };
      const original = rng.nextFloat.bind(rng);
      let draws = 0;
      rng.nextFloat = () => {
        draws += 1;
        return original();
      };
      damageDealt(a);
      return draws;
    };
    expect(drawsAfterHit(() => {})).toBe(1);
    expect(
      drawsAfterHit((a) => {
        take(a, attrDamage.id, 2);
        take(a, attrCrit.id, 2);
      }),
    ).toBe(1);
  });

  it("R-6.3: a DoT tick (critEligible false) never crits and draws nothing, even at critChance 1", () => {
    const streams = createRngStreams(3);
    const inst = createDamageInstance();
    inst.baseDamage = 10;
    inst.critChance = 1;
    inst.critMultiplier = 5;
    inst.critEligible = false;
    inst.bypassShield = true;
    inst.healthBefore = 100;
    const before = streams.peekState(STREAM_COMBAT);
    runPipeline(inst, streams.STREAM_COMBAT);
    expect(inst.wasCrit).toBe(false);
    expect(inst.finalDamage).toBe(10);
    expect(streams.peekState(STREAM_COMBAT)).toBe(before);
  });
});

/** An arena with `times` levels of `upgradeDefId` already applied. */
function arena_with(upgradeDefId: string, times: number): Arena {
  const a = arena();
  take(a, upgradeDefId, times);
  return a;
}
