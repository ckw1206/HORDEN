/**
 * Elite realisation — `R-11.18`, `R-11.20`, `06` §6, `11` §5.7.
 *
 * The director rolls `R-11.18`'s promotion and fills `SpawnRequestBuffer.promotions`
 * (and the elite wave's guaranteed spawn names the elite itself). Elites are
 * `EliteDef` records, not `EnemyDef` records, so a drain that only knows
 * `ENEMY_DEFS` refuses the guaranteed request and ignores every promotion: no
 * elite entity ever existed. These tests drive the real drain and the real
 * `stepSimulation` path and read the real stores and the published snapshot, so
 * deleting the drain's promotion handling fails them.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { MESH_KIND } from "@/core/contracts";
import { ELITE_RANDOM_CHANCE, ELITE_STAT_MULT } from "@/content/balance";
import { ENEMY_DEFS } from "@/content/enemies";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { drainSpawnRequests, Promotion } from "@/sim/spawn";
import { aiRecordFor } from "@/sim/ai/enemy-movement-system";
import { eliteDefForArchetypeCode, setInvulnerable } from "@/sim/combat";
import { healthStoreFor } from "@/sim/systems/health-system";
import { playerHandleOf } from "@/sim/player";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}
const TAPE = { at: frame };

/** `RenderSnapshot.entities` packs `[index, x, y, z, rotY, meshKind, tint]` per row. */
const SNAPSHOT_LANES = 7;

function liveSim(seed = 0xc1a5_51c0): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

function baseDef(id: string) {
  const def = ENEMY_DEFS.find((d) => (d.id as string) === id);
  if (def === undefined) throw new Error(`no EnemyDef ${id}`);
  return def;
}

function eliteDef(id: string) {
  const def = ELITE_DEFS.find((d) => (d.id as string) === id);
  if (def === undefined) throw new Error(`no EliteDef ${id}`);
  return def;
}

/** Fill request 0 and drain it into a fresh world; return the realised slot. */
function drainOne(h: SimHarness, id: string, promotion: number): number {
  const requests = h.sim.spawnScratch.requests;
  requests.count = 1;
  requests.archetypeIds[0] = id as never;
  requests.xs[0] = 12;
  requests.ys[0] = 0;
  requests.zs[0] = 0;
  requests.costs[0] = 1;
  requests.promotions[0] = promotion;
  requests.usedAnchor[0] = false;
  expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(1);
  const enemies = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  const slots = [...enemies.slots()];
  expect(slots.length).toBe(1);
  return slots[0]!;
}

function enemyCode(h: SimHarness, slot: number): number {
  const store = h.sim.world.stores.byName.get("Enemy") as {
    archetypeCodeAt(index: number): number | undefined;
  };
  return store.archetypeCodeAt(slot)!;
}

function maxHealthOf(h: SimHarness, slot: number): number {
  const handle = h.sim.world.handles.handleAt(slot);
  return healthStoreFor(h.sim.world).recordFor(handle).maxHealth;
}

/** The meshKind lane the snapshot publishes for entity slot `slot`. */
function publishedLane(h: SimHarness, slot: number): number | undefined {
  const entities = publishRenderSnapshot(h.sim, 0).entities;
  for (let i = 0; i < entities.length; i += SNAPSHOT_LANES) {
    if (entities[i] === slot) return entities[i + 5];
  }
  return undefined;
}

describe("a promoted spawn is realised as elite_alpha (R-11.18)", () => {
  it("carries the elite id, health x ELITE_STAT_MULT, base speed, and publishes the elite lane", () => {
    const h = liveSim();
    const base = baseDef("basic_crawler");
    const slot = drainOne(h, "basic_crawler", Promotion.Alpha);

    const elite = eliteDefForArchetypeCode(enemyCode(h, slot));
    expect(elite?.id as string | undefined).toBe("elite_alpha");
    expect(maxHealthOf(h, slot)).toBe(base.stats.maxHealth * ELITE_STAT_MULT);
    expect(maxHealthOf(h, slot)).toBeGreaterThan(base.stats.maxHealth);

    // R-11.18: speed x1.0 — the AI record is seeded with the base archetype's speed.
    const record = aiRecordFor(h.sim.world, h.sim.world.handles.handleAt(slot));
    expect(record?.moveSpeed).toBe(base.stats.moveSpeed);

    expect(publishedLane(h, slot)).toBe(MESH_KIND.ENEMY_ELITE);
  });

  it("an unpromoted spawn of the same archetype is a plain enemy on its own lane (control)", () => {
    const h = liveSim();
    const base = baseDef("basic_crawler");
    const slot = drainOne(h, "basic_crawler", Promotion.None);
    expect(eliteDefForArchetypeCode(enemyCode(h, slot))).toBeUndefined();
    expect(maxHealthOf(h, slot)).toBe(base.stats.maxHealth);
    expect(publishedLane(h, slot)).toBe(MESH_KIND.ENEMY_BASIC);
  });

  it("a promotion on a non-elitePromotable archetype is ignored (R-11.18, 06 §2.1)", () => {
    const h = liveSim();
    const imp = baseDef("treasure_imp");
    expect(imp.flags.elitePromotable).toBe(false);
    const slot = drainOne(h, "treasure_imp", Promotion.Alpha);
    expect(eliteDefForArchetypeCode(enemyCode(h, slot))).toBeUndefined();
    expect(maxHealthOf(h, slot)).toBe(imp.stats.maxHealth);
  });
});

describe("a guaranteed elite-wave spawn is realised, not refused (R-1.7, R-11.20)", () => {
  it("elite_stormshell carries its absolute stats and publishes its own lane", () => {
    const h = liveSim();
    const def = eliteDef("elite_stormshell");
    const slot = drainOne(h, "elite_stormshell", Promotion.Stormshell);

    expect(eliteDefForArchetypeCode(enemyCode(h, slot))?.id as string | undefined).toBe(
      "elite_stormshell",
    );
    expect(maxHealthOf(h, slot)).toBe(def.baseStatOverride!.maxHealth);
    const record = aiRecordFor(h.sim.world, h.sim.world.handles.handleAt(slot));
    expect(record?.moveSpeed).toBe(def.baseStatOverride!.moveSpeed);
    expect(publishedLane(h, slot)).toBe(MESH_KIND.ELITE_STORMSHELL);
  });

  it("a guaranteed elite_alpha composes onto its record's base archetype", () => {
    const h = liveSim();
    const def = eliteDef("elite_alpha");
    const base = baseDef(def.baseArchetypeId as string);
    const slot = drainOne(h, "elite_alpha", Promotion.Alpha);
    expect(eliteDefForArchetypeCode(enemyCode(h, slot))?.id as string | undefined).toBe(
      "elite_alpha",
    );
    expect(maxHealthOf(h, slot)).toBe(base.stats.maxHealth * ELITE_STAT_MULT);
    expect(publishedLane(h, slot)).toBe(MESH_KIND.ENEMY_ELITE);
  });
});

describe("seeded Classic runs promote and realise elites at the rule's cadence", () => {
  // A zero-input run spawns its first wave's enemies and then holds in
  // WAVE_COMPLETE, so one seed is too few draws to measure a 2% rate; twenty-four fixed
  // seeds give a deterministic sample of several hundred spawns.
  const SEEDS = Array.from({ length: 24 }, (_, i) => (i + 1) * 7919);

  it("elites appear, publish an elite lane, and the promoted share tracks ELITE_RANDOM_CHANCE", () => {
    let realised = 0;
    let elites = 0;
    let sawEliteLane = false;
    for (const seed of SEEDS) {
      const h = liveSim(seed);
      const player = playerHandleOf(h.sim.world);
      if (player !== undefined) {
        setInvulnerable(healthStoreFor(h.sim.world).recordFor(player), 1e12);
      }
      for (let tick = 0; tick < 2000; tick += 1) {
        h.step(1, TAPE);
        realised += h.sim.spawnDrainScratch.spawnedThisTick;
        const promotedNow = h.sim.spawnDrainScratch.elitesThisTick;
        elites += promotedNow;
        if (promotedNow > 0) {
          const entities = publishRenderSnapshot(h.sim, 0).entities;
          for (let i = 0; i < entities.length; i += SNAPSHOT_LANES) {
            if (entities[i + 5] === MESH_KIND.ENEMY_ELITE) sawEliteLane = true;
          }
        }
      }
    }

    expect(realised, "enough spawns to measure a rate").toBeGreaterThan(500);
    expect(elites, "at least one elite is realised").toBeGreaterThan(0);
    expect(sawEliteLane, "the snapshot publishes the elite lane while one is alive").toBe(true);
    // R-11.18: 2% of promotable spawns. A wide band catches "never" and "every spawn".
    const share = elites / realised;
    expect(share).toBeGreaterThan(ELITE_RANDOM_CHANCE / 4);
    expect(share).toBeLessThan(ELITE_RANDOM_CHANCE * 4);
  });
});
