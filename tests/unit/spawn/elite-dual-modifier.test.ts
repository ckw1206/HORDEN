/**
 * `R-11.26` dual modifiers (`01` §11, `06` §6.2): an elite realised in a region at
 * or above `DUAL_MODIFIER_REGION_MIN` carries two `EliteModifierDef`s instead of
 * one. Its second modifier is the next entry after the drawn one in the elite's
 * `ELITE_POOL_INDICES` list (R-11.3's ascending-registry list), wrapping — derived,
 * never drawn, so the one `STREAM_SIM` draw per elite (`R-11.3`) stays. Armours
 * add, speed and attack-interval factors multiply (the `R-11.6` floor still
 * applies), and the on-death burst fires if either modifier has one.
 *
 * The second record is derived through the code's decoder, so the generic applier
 * reads the pair through one decode (content over special cases, charter §2.4).
 * Deleting the second-modifier code decodes an `R-11.26` elite's code to the drawn
 * record alone: the pair's interval and speed assertions go red because the
 * product differs from the single factor, and the drawn-`mod_frenzied` burst
 * assertions go red because the burst lives only on the derived side. The merge
 * itself is pinned directly on hand-built records with both sides non-zero.
 * Region 1 and Survival elites keep exactly one modifier.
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
import { DUAL_MODIFIER_REGION_MIN, ENEMY_ATTACK_INTERVAL_FLOOR_S } from "@/content/balance";
import { ENEMY_DEFS } from "@/content/enemies";
import {
  ELITE_DEFS,
  ELITE_MODIFIER_DEFS,
  modWarded,
  modifierParam,
} from "@/content/enemies/elites";
import {
  createDamageInstance,
  eliteModifierForArchetypeCode,
  enemyArmorDR,
  enemyAttackIntervalS,
  enemyModifierSpeedMult,
  eliteModifierIndexOfCode,
  baseArchetypeCode,
  eliteIndexOfCode,
  encodeArchetypeCode,
  NO_MODIFIER,
  NOT_ELITE,
} from "@/sim/combat";
import {
  ELITE_POOL_INDICES,
  elitePoolIndices,
  mergeModifierRecords,
} from "@/sim/combat/elite-codes";
import type { EliteModifierDef } from "@/content/enemies/elites";
import type { EliteModifierId } from "@/content/keys";
import { drainSpawnRequests, Promotion } from "@/sim/spawn";
import { DamageSystem } from "@/sim/systems/damage-system";
import { playerHandleOf } from "@/sim/player";
import { aiRecordFor } from "@/sim/ai/enemy-movement-system";
import { createRngStreams } from "@/core/rng";
import { idx } from "@/core/ecs";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const SEED = 0xd0a1;

function liveSim(
  seed: number,
  region: number,
  mode: "classic" | "survival" = "classic",
): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode,
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  // `R-11.26` realises from region 2 on; the region index is `06` §8.3's
  // wave-clock field, which the stage machine writes on a region transition.
  if (mode === "classic") h.sim.world.budget.regionIndex = region;
  return h;
}

/** Realise one elite in one drain, from region `region` on; return its slot. */
function drainElite(h: SimHarness, id: string, promotion: number): number {
  const requests = h.sim.spawnScratch.requests;
  requests.count = 1;
  requests.archetypeIds[0] = id as never;
  requests.xs[0] = 12;
  requests.zs[0] = 0;
  requests.ys[0] = 0;
  requests.costs[0] = 1;
  requests.promotions[0] = promotion;
  requests.usedAnchor[0] = false;
  requests.ds[0] = 1;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  return [...enemies.slots()][0] as number;
}

function codeOf(h: SimHarness, slot: number): number {
  const store = h.sim.world.stores.byName.get("Enemy") as {
    archetypeCodeAt(i: number): number | undefined;
  };
  return store.archetypeCodeAt(slot)!;
}

/**
 * The entry after `drawnId` in the elite's `ELITE_POOL_INDICES` list (R-11.3's
 * ascending-registry list), wrapping — the derived second `R-11.26` record.
 */
function secondIdOf(code: number, drawnId: string): string {
  const pool = ELITE_POOL_INDICES[eliteIndexOfCode(code)]!;
  const position = pool.findIndex((reg) => ELITE_MODIFIER_DEFS[reg]!.id === drawnId);
  return ELITE_MODIFIER_DEFS[pool[(position + 1) % pool.length]!]!.id as string;
}

/** A hand-built modifier record for the direct merge tests. */
function record(id: string, params: Record<string, number | string>): EliteModifierDef {
  return { id: id as EliteModifierId, kind: "stat", params };
}

/**
 * Realise an elite whose drawn modifier is `drawnId` from region `region` on, at
 * the first seed that draws it, and hand back the world, code and both records.
 */
function dualEliteWith(
  drawnId: string,
  region: number,
): {
  h: SimHarness;
  code: number;
  drawn: (typeof ELITE_MODIFIER_DEFS)[number];
  second: (typeof ELITE_MODIFIER_DEFS)[number];
} {
  for (let seed = 1; seed < 400; seed += 1) {
    const h = liveSim(seed, region);
    const slot = drainElite(h, "elite_alpha", Promotion.Alpha);
    const code = codeOf(h, slot);
    const drawnIndex = eliteModifierIndexOfCode(code);
    const drawn = ELITE_MODIFIER_DEFS[drawnIndex];
    if (drawn === undefined || drawn.id !== drawnId) continue;
    const secondId = secondIdOf(code, drawnId);
    const secondIndex = ELITE_MODIFIER_DEFS.findIndex((m) => m.id === secondId) as number;
    const second = ELITE_MODIFIER_DEFS[secondIndex]!;
    return { h, code, drawn, second };
  }
  throw new Error(`no seed draws ${drawnId} at region ${region}`);
}

describe("R-11.26 — an elite from region 2 on carries two EliteModifierDefs", () => {
  it("armour adds, the speed and interval factors multiply, and the burst fires if either side has one", () => {
    // Drawn mod_warded (armorDRAdd 0.25); derived mod_frenzied (speed +0.3,
    // interval −0.15 — the `R-11.6` floor still applies to the product). Neither
    // side declares a burst. Deleting the second record decodes the code to the
    // drawn record alone: the interval and speed then read the drawn record's 0.
    const { code, drawn, second } = dualEliteWith("mod_warded", 2);
    expect(second.id).toBe("mod_frenzied");
    const merged = eliteModifierForArchetypeCode(code)!;
    expect(merged.id).toBe(drawn.id); // informational only, never branched on
    expect(merged.kind).toBe(drawn.kind);
    // Armours add: one record, read through one decode (`R-6.4`'s generic applier).
    expect(merged.params["armorDRAdd"]).toBeCloseTo(
      modifierParam(drawn, "armorDRAdd") + modifierParam(second, "armorDRAdd"),
      12,
    );
    const plainAlpha = ENEMY_DEFS[baseArchetypeCode(code)]!.stats.armorDR;
    expect(enemyArmorDR(code)).toBeCloseTo(plainAlpha + 0.25, 12);
    // Speed multiplies: (1 + 0)(1 + 0.3) − 1 = 0.3, not the drawn record's 0 alone.
    expect(merged.params["moveSpeedPct"]).toBeCloseTo(0.3, 12);
    expect(enemyModifierSpeedMult(code)).toBeCloseTo(1.3, 12);
    // The interval multiplies: (1 − 0.15)(1 + 0) − 1 = −0.15, not 0 alone.
    expect(merged.params["attackIntervalPct"]).toBeCloseTo(-0.15, 12);
    expect(enemyAttackIntervalS(code, 2)).toBeCloseTo(2 * 0.85, 12); // 1.7, not 2
    // `R-11.6`'s floor still applies to the product: a base interval of 0.3 s
    // times the pair's 0.85 is 0.255 s, below the floor, so it clamps to the floor.
    expect(0.3 * 0.85).toBeLessThan(ENEMY_ATTACK_INTERVAL_FLOOR_S);
    expect(enemyAttackIntervalS(code, 0.3)).toBe(ENEMY_ATTACK_INTERVAL_FLOOR_S);
    // Neither side carries a burst, so the pair carries none: the generic applier
    // reads no radius and fires nothing (`R-11.3`'s on-death case stays untouched).
    expect(merged.params["radiusM"]).toBeUndefined();
    expect(merged.params["damageFrac"]).toBeUndefined();
    expect(merged.params["element"]).toBeUndefined();
    expect(enemyAttackIntervalS(code, 0)).toBe(0);
  });

  it("the second is the next in the pool after the drawn one, wrapping — never itself", () => {
    // Drawn mod_frenzied sits last in the pool; the next entry wraps to pool[0] =
    // mod_volatile — never the drawn record again. Self-stacking would double the
    // interval and speed factors (−0.15 twice ⇒ −0.2775, 0.3 twice ⇒ 0.51) and
    // leave the burst params missing; the pair instead carries both sides.
    const { code, drawn, second } = dualEliteWith("mod_frenzied", 2);
    expect(drawn.id).toBe("mod_frenzied");
    expect(second.id).toBe("mod_volatile");
    expect(second.id).not.toBe(drawn.id); // never the same record twice
    const merged = eliteModifierForArchetypeCode(code)!;
    expect(merged.id).toBe(drawn.id); // informational, never branched on
    expect(merged.params["attackIntervalPct"]).toBeCloseTo(-0.15 + 0 + 0, 12); // not −0.2775
    expect(merged.params["moveSpeedPct"]).toBeCloseTo(0.3 + 0 + 0, 12); // not 0.51
    expect(enemyAttackIntervalS(code, 2)).toBeCloseTo(2 * 0.85, 12); // 1.7, not 1.445
    expect(enemyModifierSpeedMult(code)).toBeCloseTo(1.3, 12);
    // The on-death burst fires if either modifier has one — here the derived side.
    expect(merged.params["radiusM"]).toBe(3.5);
    expect(merged.params["damageFrac"]).toBe(0.5);
    expect(merged.params["element"]).toBe("Fire");
  });

  it("the second takes no draw of its own: one STREAM_SIM float still per elite", () => {
    // `R-11.3`'s one draw per elite stays: the world's stream advances by exactly
    // one float across the whole drain, at region 2 on too.
    const h = liveSim(SEED, 2);
    const probe = createRngStreams(SEED).STREAM_SIM;
    const first = probe.nextFloat();
    const second = probe.nextFloat();
    expect(first).not.toBe(second);
    const slot = drainElite(h, "elite_alpha", Promotion.Alpha);
    const code = codeOf(h, slot);
    expect(eliteIndexOfCode(code)).not.toBe(NOT_ELITE);
    expect(eliteModifierIndexOfCode(code)).not.toBe(NO_MODIFIER);
    // Exactly one draw consumed: the world's stream sits at the probe's second float.
    expect(h.sim.world.rng!.STREAM_SIM.nextFloat()).toBe(second);
  });

  it("an R-11.26 elite's burst queues the damage the generic applier already reads", () => {
    // The applier reads the pair's burst params through one decode: a mod_frenzied
    // elite whose derived side carries the burst bursts on death exactly as
    // mod_volatile's own record does — same radius and fraction, from the second side.
    const { h, code, drawn, second } = dualEliteWith("mod_frenzied", 2);
    expect(drawn.id).toBe("mod_frenzied");
    expect(second.id).toBe("mod_volatile");
    const world = h.sim.world;
    const slot = [
      ...(world.stores.byName.get("Enemy") as { slots(): Iterable<number> }).slots(),
    ][0] as number;
    const player = playerHandleOf(world)!;
    const transforms = world.stores.byName.get("Transform") as {
      place(i: number, p: { x: number; z: number }, rotY: number): void;
      get(i: number): Record<string, number> | undefined;
    };
    const self = transforms.get(slot)!;
    transforms.place(idx(player), { x: (self["x"] as number) + 2, z: self["z"] as number }, 0);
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
    expect(queued.length).toBe(1); // fires if either modifier has one
    expect(queued[0]!.target).toBe(player);
    expect(queued[0]!.source).toBe(handle);
    expect(queued[0]!.element).toBe("Fire");
    expect(queued[0]!.base).toBeCloseTo(damage * 0.5, 9);
    void code;
  });

  it("a drawn mod_volatile pairs with mod_warded: warded's armour and volatile's own burst", () => {
    // Drawn mod_volatile carries the burst on the first side; the derived second
    // is mod_warded, the next entry in the ascending-registry pool list. Taking the
    // burst from the second side only would drop it here; ignoring the second
    // armour would leave the plain archetype's DR.
    const { code, drawn, second } = dualEliteWith("mod_volatile", 2);
    expect(drawn.id).toBe("mod_volatile");
    expect(second.id).toBe("mod_warded");
    const merged = eliteModifierForArchetypeCode(code)!;
    expect(merged).not.toBe(drawn); // the pair, not the drawn record alone
    // Armours add: volatile's 0 plus warded's 0.25.
    expect(merged.params["armorDRAdd"]).toBeCloseTo(modifierParam(modWarded, "armorDRAdd"), 12);
    const plainAlpha = ENEMY_DEFS[baseArchetypeCode(code)]!.stats.armorDR;
    expect(enemyArmorDR(code)).toBeCloseTo(plainAlpha + 0.25, 12);
    // The burst fires if either side has one — here the drawn (first) side.
    expect(merged.params["radiusM"]).toBe(3.5);
    expect(merged.params["damageFrac"]).toBe(0.5);
    expect(merged.params["element"]).toBe("Fire");
  });
});

describe("R-11.26 — the merge, on records with both sides non-zero", () => {
  it("speed and interval factors multiply as factors, not add", () => {
    const a = record("mod_a", { moveSpeedPct: 0.3, attackIntervalPct: -0.15 });
    const b = record("mod_b", { moveSpeedPct: 0.2, attackIntervalPct: -0.1 });
    const merged = mergeModifierRecords(a, b);
    // (1.3)(1.2) − 1 = 0.56, not the sum 0.5.
    expect(merged.params["moveSpeedPct"]).toBeCloseTo(0.56, 12);
    // (0.85)(0.9) − 1 = −0.235, not the sum −0.25.
    expect(merged.params["attackIntervalPct"]).toBeCloseTo(-0.235, 12);
    // Order does not matter for a product.
    const swapped = mergeModifierRecords(b, a);
    expect(swapped.params["moveSpeedPct"]).toBeCloseTo(0.56, 12);
    expect(swapped.params["attackIntervalPct"]).toBeCloseTo(-0.235, 12);
  });

  it("armours add when both sides carry one", () => {
    const a = record("mod_a", { armorDRAdd: 0.25 });
    const b = record("mod_b", { armorDRAdd: 0.1 });
    expect(mergeModifierRecords(a, b).params["armorDRAdd"]).toBeCloseTo(0.35, 12);
    expect(mergeModifierRecords(b, a).params["armorDRAdd"]).toBeCloseTo(0.35, 12);
  });

  it("the burst comes from whichever side declares one; the first side's when both do", () => {
    const burstA = record("mod_a", { radiusM: 3.5, damageFrac: 0.5, element: "Fire" });
    const burstB = record("mod_b", { radiusM: 2, damageFrac: 0.25, element: "Frost" });
    const plain = record("mod_c", { armorDRAdd: 0.1 });
    const firstOnly = mergeModifierRecords(burstA, plain).params;
    expect([firstOnly["radiusM"], firstOnly["damageFrac"], firstOnly["element"]]).toEqual([
      3.5,
      0.5,
      "Fire",
    ]);
    const secondOnly = mergeModifierRecords(plain, burstB).params;
    expect([secondOnly["radiusM"], secondOnly["damageFrac"], secondOnly["element"]]).toEqual([
      2,
      0.25,
      "Frost",
    ]);
    const both = mergeModifierRecords(burstA, burstB).params;
    expect([both["radiusM"], both["damageFrac"], both["element"]]).toEqual([3.5, 0.5, "Fire"]);
    const neither = mergeModifierRecords(plain, plain).params;
    expect(neither["radiusM"]).toBeUndefined();
  });

  it("the pair walks R-11.3's pool list, the one the draw indexes", () => {
    // One definition of the pool order: the decoder and the draw both read
    // `ELITE_POOL_INDICES`, built by `elitePoolIndices` (ascending registry index).
    for (let e = 0; e < ELITE_DEFS.length; e += 1) {
      expect(ELITE_POOL_INDICES[e]).toEqual(elitePoolIndices(ELITE_DEFS[e]!.modifierPool));
    }
  });
});

describe("R-11.26 — region 1 and Survival elites keep exactly one modifier", () => {
  it("a Survival elite (region index 0) carries exactly the drawn record", () => {
    // Survival's region index is 0 (`06` §8.3), below DUAL_MODIFIER_REGION_MIN, so
    // its elites decode to the one drawn record, never a merged pair.
    expect(DUAL_MODIFIER_REGION_MIN).toBeGreaterThan(0);
    for (let seed = 1; seed <= 6; seed += 1) {
      const h = liveSim(seed, 0, "survival");
      expect(h.sim.world.budget.regionIndex).toBe(0);
      const code = codeOf(h, drainElite(h, "elite_alpha", Promotion.Alpha));
      const drawnIndex = eliteModifierIndexOfCode(code);
      expect(drawnIndex).not.toBe(NO_MODIFIER);
      expect(code).toBe(
        encodeArchetypeCode(baseArchetypeCode(code), eliteIndexOfCode(code), drawnIndex),
      );
      expect(eliteModifierForArchetypeCode(code)).toBe(ELITE_MODIFIER_DEFS[drawnIndex]);
    }
  });

  it("a region 1 elite realises with one modifier, and the same seed at region 2 carries the pair", () => {
    // Same seed, same draw (`R-11.3`): the region index alone gates the pair, so
    // the interval and speed read the single factor at region 1 and the product
    // at region 2 — and deleting the second-modifier code leaves region 1's
    // single value (2, 1) while region 2's pair assertion (1.7, 1.3) goes red.
    for (let seed = 1; seed < 400; seed += 1) {
      const high = liveSim(seed, 2);
      const slotHigh = drainElite(high, "elite_alpha", Promotion.Alpha);
      const codeHigh = codeOf(high, slotHigh);
      const drawnIndex = eliteModifierIndexOfCode(codeHigh);
      const drawn = ELITE_MODIFIER_DEFS[drawnIndex];
      if (drawn === undefined || drawn.id !== "mod_warded") continue;
      const low = liveSim(seed, 1);
      const slotLow = drainElite(low, "elite_alpha", Promotion.Alpha);
      const codeLow = codeOf(low, slotLow);
      expect(eliteModifierIndexOfCode(codeLow)).toBe(drawnIndex); // one draw either way
      const single = eliteModifierForArchetypeCode(codeLow)!;
      expect(single.id).toBe("mod_warded"); // one record, not the pair
      const plainAlpha = ENEMY_DEFS[baseArchetypeCode(codeLow)]!.stats.armorDR;
      expect(enemyArmorDR(codeLow)).toBeCloseTo(plainAlpha + 0.25, 12); // added once, not twice
      expect(enemyAttackIntervalS(codeLow, 2)).toBe(2); // single factor, not the product's 1.7
      expect(enemyModifierSpeedMult(codeLow)).toBe(1); // single factor, not the product's 1.3
      expect(eliteModifierForArchetypeCode(codeLow)).toBe(modWarded);
      const pair = eliteModifierForArchetypeCode(codeHigh)!;
      expect(pair.params["attackIntervalPct"]).toBeCloseTo(-0.15, 12); // pair, not single
      expect(enemyAttackIntervalS(codeHigh, 2)).toBeCloseTo(2 * 0.85, 12);
      expect(enemyModifierSpeedMult(codeHigh)).toBeCloseTo(1.3, 12);
      return;
    }
    throw new Error("no seed draws mod_warded at region 1");
  });
});

describe("R-11.26 — merged records for every elite × drawn modifier", () => {
  // Captured from the merge before its combine rules moved into the modifier registry.
  const FRENZIED = {
    armorDRAdd: 0,
    moveSpeedPct: 0.3,
    attackIntervalPct: -0.15,
    radiusM: 3.5,
    damageFrac: 0.5,
    element: "Fire",
  };
  const VOLATILE = {
    armorDRAdd: 0.25,
    moveSpeedPct: 0,
    attackIntervalPct: 0,
    radiusM: 3.5,
    damageFrac: 0.5,
    element: "Fire",
  };
  const WARDED = { armorDRAdd: 0.25, moveSpeedPct: 0.3, attackIntervalPct: -0.15 };
  const EXPECTED = [
    { id: "mod_frenzied", kind: "stat", params: FRENZIED },
    { id: "mod_volatile", kind: "onDeath", params: VOLATILE },
    { id: "mod_warded", kind: "stat", params: WARDED },
  ];

  it("all six decode to the pre-refactor record", () => {
    expect(ELITE_DEFS).toHaveLength(2);
    for (let e = 0; e < ELITE_DEFS.length; e += 1) {
      const pool = ELITE_POOL_INDICES[e]!;
      expect(pool).toHaveLength(3);
      for (let pos = 0; pos < pool.length; pos += 1) {
        const code = encodeArchetypeCode(0, e, pool[pos]!, true);
        expect(eliteModifierForArchetypeCode(code)).toEqual(EXPECTED[pos]);
      }
    }
  });
});
