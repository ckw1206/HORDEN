/**
 * `R-11.3` elite modifiers (`06` §6.2): one is drawn per elite from `STREAM_SIM`,
 * deterministically, and its effect applies through the generic applier.
 *
 * The draw runs in the real drain over the real seeded stream; the effects are
 * read off the real `DamageSystem`, movement record and attack interval, so
 * deleting the draw, the registry, or any one effect fails a test below.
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
import { ENEMY_ATTACK_INTERVAL_FLOOR_S } from "@/content/balance";
import { ENEMY_DEFS } from "@/content/enemies";
import {
  ELITE_DEFS,
  ELITE_MODIFIER_DEFS,
  eliteModifierIndexOf,
  modFrenzied,
  modVolatile,
  modWarded,
  modifierParam,
} from "@/content/enemies/elites";
import { idx } from "@/core/ecs";
import { createRngStreams } from "@/core/rng";
import { aiRecordFor } from "@/sim/ai/enemy-movement-system";
import {
  createDamageInstance,
  eliteModifierForArchetypeCode,
  enemyArmorDR,
  enemyAttackIntervalS,
  eliteIndexOfCode,
  baseArchetypeCode,
  eliteModifierIndexOfCode,
  encodeArchetypeCode,
  NO_MODIFIER,
  NOT_ELITE,
} from "@/sim/combat";
import { drainSpawnRequests, drawEliteModifier, Promotion } from "@/sim/spawn";
import { DamageSystem } from "@/sim/systems/damage-system";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const SEED = 0xe11_7e;

function liveSim(seed = SEED): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** Realise `count` elites in one drain; return the slots in ascending order. */
function drainElites(h: SimHarness, id: string, promotion: number, count: number): number[] {
  const requests = h.sim.spawnScratch.requests;
  requests.count = count;
  for (let i = 0; i < count; i += 1) {
    requests.archetypeIds[i] = id as never;
    requests.xs[i] = 12 + i;
    requests.ys[i] = 0;
    requests.zs[i] = 0;
    requests.costs[i] = 1;
    requests.promotions[i] = promotion;
    requests.usedAnchor[i] = false;
    requests.ds[i] = 1;
  }
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(count);
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  return [...enemies.slots()];
}

function codeOf(h: SimHarness, slot: number): number {
  const store = h.sim.world.stores.byName.get("Enemy") as {
    archetypeCodeAt(i: number): number | undefined;
  };
  return store.archetypeCodeAt(slot)!;
}

function modifierIdsOf(h: SimHarness, slots: readonly number[]): string[] {
  return slots.map((slot) => eliteModifierForArchetypeCode(codeOf(h, slot))?.id as string);
}

describe("R-11.3 — the modifier registry (06 §6.2)", () => {
  it("ships the three modifiers with numbers, ascending by id; every pool id resolves", () => {
    expect(ELITE_MODIFIER_DEFS.map((m) => m.id as string)).toEqual([
      "mod_frenzied",
      "mod_volatile",
      "mod_warded",
    ]);
    for (const elite of ELITE_DEFS) {
      expect(elite.modifierPool.length).toBeGreaterThan(0);
      for (const id of elite.modifierPool)
        expect(eliteModifierIndexOf(id)).toBeGreaterThanOrEqual(0);
    }
  });

  it("carries 06 §6.2's numbers as data", () => {
    expect(modifierParam(modWarded, "armorDRAdd")).toBe(0.25);
    expect(modifierParam(modFrenzied, "moveSpeedPct")).toBe(0.3);
    expect(modifierParam(modFrenzied, "attackIntervalPct")).toBe(-0.15);
    expect(modifierParam(modVolatile, "radiusM")).toBe(3.5);
    expect(modifierParam(modVolatile, "damageFrac")).toBe(0.5);
    expect(modVolatile.params["element"]).toBe("Fire");
  });
});

describe("R-11.3 — exactly one modifier is drawn per elite from STREAM_SIM, deterministically", () => {
  it("an elite realises with one modifier from its pool, and the base/elite decode is unchanged", () => {
    const h = liveSim();
    const [slot] = drainElites(h, "elite_alpha", Promotion.Alpha, 1);
    const code = codeOf(h, slot!);
    const alpha = ELITE_DEFS.find((e) => (e.id as string) === "elite_alpha")!;
    expect(ELITE_DEFS[eliteIndexOfCode(code)]).toBe(alpha);
    expect(ENEMY_DEFS[baseArchetypeCode(code)]!.id as string).toBe(alpha.baseArchetypeId as string);
    const modifier = eliteModifierForArchetypeCode(code);
    expect(modifier).toBeDefined();
    expect(alpha.modifierPool).toContain(modifier!.id);
  });

  it("the draw is the stream's next float indexed into the ascending pool, one float per elite", () => {
    const h = liveSim();
    const probe = createRngStreams(SEED).STREAM_SIM;
    const first = probe.nextFloat();
    const second = probe.nextFloat();
    const [slot] = drainElites(h, "elite_alpha", Promotion.Alpha, 1);
    const pool = [...ELITE_MODIFIER_DEFS]; // ascending, all three in the alpha pool
    expect(eliteModifierForArchetypeCode(codeOf(h, slot!))!.id).toBe(
      pool[Math.floor(first * pool.length)]!.id,
    );
    // Exactly one draw consumed: the world's stream is now at the probe's second float.
    expect(h.sim.world.rng.STREAM_SIM.nextFloat()).toBe(second);
  });

  it("two worlds on one seed draw the same modifiers; different seeds differ; all three occur", () => {
    const run = (seed: number) => {
      const h = liveSim(seed);
      return modifierIdsOf(h, drainElites(h, "elite_alpha", Promotion.Alpha, 24));
    };
    const a = run(SEED);
    expect(run(SEED)).toEqual(a);
    expect(run(SEED + 1)).not.toEqual(a);
    expect(new Set(a).size).toBe(ELITE_MODIFIER_DEFS.length);
  });

  it("a plain enemy draws nothing and carries no modifier", () => {
    const h = liveSim();
    const probe = createRngStreams(SEED).STREAM_SIM.nextFloat();
    const [slot] = drainElites(h, "basic_crawler", Promotion.None, 1);
    expect(eliteModifierForArchetypeCode(codeOf(h, slot!))).toBeUndefined();
    expect(h.sim.world.rng.STREAM_SIM.nextFloat()).toBe(probe);
  });

  it("drawEliteModifier names no draw for a missing elite and never indexes past the pool", () => {
    expect(drawEliteModifier(99, { nextFloat: () => 0.5 })).toBe(-1);
    const last = ELITE_MODIFIER_DEFS.length - 1;
    expect(drawEliteModifier(0, { nextFloat: () => 0.999999 })).toBe(last);
    expect(drawEliteModifier(0, { nextFloat: () => 0 })).toBe(0);
  });
});

/** The slot of the first elite whose drawn modifier is `id`, realising until one appears. */
function eliteWith(id: string): { h: SimHarness; slot: number } {
  for (let seed = 1; seed < 200; seed += 1) {
    const h = liveSim(seed);
    const [slot] = drainElites(h, "elite_alpha", Promotion.Alpha, 1);
    if (modifierIdsOf(h, [slot!])[0] === id) return { h, slot: slot! };
  }
  throw new Error(`no seed draws ${id}`);
}

describe("R-11.3 — mod_warded adds flat damage reduction (R-6.4)", () => {
  it("raises the elite's defenderDR by armorDRAdd, and a hit loses exactly that share", () => {
    const { h, slot } = eliteWith("mod_warded");
    const code = codeOf(h, slot);
    const plainAlpha = ENEMY_DEFS[baseArchetypeCode(code)]!.stats.armorDR;
    expect(enemyArmorDR(code)).toBeCloseTo(plainAlpha + 0.25, 12);

    const handle = h.sim.world.handles.handleAt(slot);
    const record = healthStoreFor(h.sim.world).recordFor(handle);
    const before = record.health;
    const hit = createDamageInstance();
    hit.sourceHandle = null;
    hit.targetHandle = handle;
    hit.abilityId = null;
    hit.baseDamage = 20;
    hit.pctPool = 1;
    hit.critEligible = false;
    hit.ignoresAttackerPools = true;
    h.sim.world.queues.damage.enqueue(hit);
    DamageSystem.run(h.sim, IDLE_FRAME);
    expect(before - record.health).toBeCloseTo(20 * (1 - (plainAlpha + 0.25)), 9);
  });
});

describe("R-11.3 — mod_frenzied raises speed and shortens the attack interval (R-11.6 floor holds)", () => {
  it("move speed is base x (1 + moveSpeedPct)", () => {
    const { h, slot } = eliteWith("mod_frenzied");
    const code = codeOf(h, slot);
    const base = ENEMY_DEFS[baseArchetypeCode(code)]!.stats.moveSpeed;
    const record = aiRecordFor(h.sim.world, h.sim.world.handles.handleAt(slot))!;
    expect(record.moveSpeed).toBeCloseTo(base * 1.3, 12);
  });

  it("the interval is base x (1 + attackIntervalPct), never below the floor", () => {
    const { h, slot } = eliteWith("mod_frenzied");
    const code = codeOf(h, slot);
    expect(enemyAttackIntervalS(code, 2)).toBeCloseTo(1.7, 12);
    expect(enemyAttackIntervalS(code, 0.36)).toBe(ENEMY_ATTACK_INTERVAL_FLOOR_S);
    expect(enemyAttackIntervalS(code, 0)).toBe(0);
  });

  it("a modifier with no interval param leaves the interval alone", () => {
    const { h, slot } = eliteWith("mod_warded");
    expect(enemyAttackIntervalS(codeOf(h, slot), 2)).toBe(2);
  });
});

describe("R-11.3 — mod_volatile bursts on death", () => {
  function killAt(playerDistance: number) {
    const { h, slot } = eliteWith("mod_volatile");
    const world = h.sim.world;
    const player = playerHandleOf(world)!;
    const transforms = world.stores.byName.get("Transform") as {
      place(i: number, p: { x: number; z: number }, rot: number): void;
      get(i: number): Record<string, number> | undefined;
    };
    const self = transforms.get(slot)!;
    transforms.place(
      idx(player),
      { x: (self["x"] as number) + playerDistance, z: self["z"] as number },
      0,
    );
    const handle = world.handles.handleAt(slot);
    const hit = createDamageInstance();
    hit.sourceHandle = null;
    hit.targetHandle = handle;
    hit.abilityId = null;
    hit.baseDamage = 1e6;
    hit.pctPool = 1;
    hit.critEligible = false;
    hit.ignoresAttackerPools = true;
    world.queues.damage.enqueue(hit);
    DamageSystem.run(h.sim, IDLE_FRAME);
    const queued: { target: unknown; base: number; element: string; source: unknown }[] = [];
    world.queues.damage.drain((inst) =>
      queued.push({
        target: inst.targetHandle,
        base: inst.baseDamage,
        element: inst.element,
        source: inst.sourceHandle,
      }),
    );
    const damage = aiRecordFor(world, handle)!.damage!;
    return { queued, player, handle, damage };
  }

  it("a player inside radiusM takes damageFrac of the elite's damage as Fire", () => {
    const { queued, player, handle, damage } = killAt(2);
    expect(queued.length).toBe(1);
    expect(queued[0]!.target).toBe(player);
    expect(queued[0]!.source).toBe(handle);
    expect(queued[0]!.element).toBe("Fire");
    expect(queued[0]!.base).toBeCloseTo(damage * 0.5, 9);
  });

  it("a player outside radiusM takes nothing (the other direction)", () => {
    expect(killAt(3.6).queued.length).toBe(0);
  });
});

describe("R-11.3 — the archetypeId code round-trips base, elite and modifier (02 section 4.4 note)", () => {
  it("every base x elite x modifier combination decodes to itself", () => {
    for (let base = 0; base < ENEMY_DEFS.length; base += 1) {
      for (let elite = 0; elite < ELITE_DEFS.length; elite += 1) {
        for (let modifier = -1; modifier < ELITE_MODIFIER_DEFS.length; modifier += 1) {
          const code = encodeArchetypeCode(base, elite, modifier);
          expect(baseArchetypeCode(code)).toBe(base);
          expect(eliteIndexOfCode(code)).toBe(elite);
          expect(eliteModifierIndexOfCode(code)).toBe(modifier);
        }
      }
      expect(eliteIndexOfCode(base)).toBe(NOT_ELITE);
      expect(eliteModifierIndexOfCode(base)).toBe(NO_MODIFIER);
    }
  });

  it("a value outside the encoding's range is never read as an elite or a modifier", () => {
    for (const code of [9999, -1, 1.5, Number.NaN]) {
      expect(eliteIndexOfCode(code)).toBe(NOT_ELITE);
      expect(eliteModifierIndexOfCode(code)).toBe(NO_MODIFIER);
    }
  });
});
