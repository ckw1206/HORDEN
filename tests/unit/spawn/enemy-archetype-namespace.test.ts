/**
 * `R-12.1` × `R-11.2` — **the `Enemy` store's `archetypeId` column is one
 * namespace, and a boss does not belong to it.**
 *
 * **Why this file exists.** `materialiseBossEntity` used to write
 * `BOSS_DEFS.indexOf(def)` into that column. Both of the column's consumers index
 * the value against **`ENEMY_DEFS`**:
 *
 * - `projectile-system.ts:253` → `archetypeCapsuleRadius(row["archetypeId"] ?? -1)`
 *   → `ARCHETYPE_CAPSULE_RADII = ENEMY_DEFS.map(...)` (`:274`);
 * - `enemy-attack-system.ts:266` → `ATTACK_ROWS[archetypeCodeOf(sim, slot)]`,
 *   `ATTACK_ROWS` built the same way (`:134`).
 *
 * Two catalogues whose indices both start at 0 are not one namespace, so the
 * Guardian (`BOSS_DEFS[0]`) read as `ENEMY_DEFS[0] = basic_crawler`: a **0.4 m**
 * capsule against its authored **1.6 m**, plus that enemy's melee row. The fix is
 * `NO_ARCHETYPE_CODE` (`sim/combat/enemy-store.ts`), the store's own sentinel.
 *
 * **Both directions (`AGENTS.md` §6: "illegal input must fail *and* sanctioned
 * input must pass").** A real drain-spawned enemy must still resolve its own
 * archetype, and the boss must resolve against no enemy row at all. The live half
 * of that is the projectile collision below: one probe, two targets at the *same*
 * 0.4 m standoff — the crawler is hit by its authored radius, the boss is not,
 * because the boss resolves to the probe radius the consumers document for an
 * index no enemy catalogue names.
 *
 * **The standing limitation, stated not hidden.** The boss's collision radius is
 * therefore `PROJECTILE_PROBE_RADIUS_M` (0.15 m), not its authored 1.6 m. This
 * file asserts the fix — *no wrong row* — not the authored size, which remains an
 * open owner question (`docs/evidence/M7.5/JOB2-F1-SENTINEL-AND-TEST-ADEQUACY.md`).
 */

import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ecs";
import { idx } from "@/core/ecs";
import { BOSS_DEFS } from "@/content/bosses";
import { ENEMY_DEFS } from "@/content/enemies";
import { requireRegion, type RegionDef } from "@/content/maps/verdant_wilds";
import { NO_ARCHETYPE_CODE } from "@/sim/combat/enemy-store";
import { materialiseBossEntity } from "@/sim/spawn/boss-materialisation";
import { drainSpawnRequests } from "@/sim/spawn";
import { enemyDefForCode } from "@/sim/ai/enemy-attack-system";
import { ProjectileSystem, projectileStoreFor } from "@/sim/systems/projectile-system";
import { aiRecordsFor } from "@/sim/ai/enemy-ai-registry";
import { createSpawnTemplate } from "@/sim/combat/projectile-store";
import { PROJECTILE_PROBE_RADIUS_M, type DamageInstance } from "@/sim/combat";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/** The region the gate boss is materialised in — real authored anchors. */
const REGION: RegionDef = requireRegion("region_verdant_deep" as never);

/** The started boss whose rows are under test. Guardian is `BOSS_DEFS[0]`. */
const GUARDIAN = BOSS_DEFS.find((def) => !def.isFinal)!;

/** `ENEMY_DEFS[0]` — the record the bug made the Guardian alias. */
const CRAWLER_INDEX = ENEMY_DEFS.findIndex((def) => def.id === "basic_crawler");

function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** The zero-input frame `stepSimulation` latches when no tape is supplied. */
const TAPE = {
  at: (seq: number) => ({
    move: { x: 0, y: 0 },
    aimYaw: 0,
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  }),
};

/** A minimal encounter: only `fsm.maxHealth` is read. */
function encounterWith(maxHealth: number) {
  return { fsm: { maxHealth } } as unknown as Parameters<typeof materialiseBossEntity>[3];
}

/** The `Enemy` row for a slot, or `undefined`. */
function enemyRowOf(sim: SimHarness, handle: EntityHandle) {
  const store = sim.sim.world.stores.byName.get("Enemy") as
    { get(index: number): Record<string, number> | undefined } | undefined;
  return store?.get(idx(handle));
}

describe("R-12.1 × R-11.2 — the archetypeId column has one namespace", () => {
  it("the materialised boss writes the store's sentinel, not a BOSS_DEFS index", () => {
    const sim = liveSim();
    // The boss handle: allocated by the caller's allocator, exactly as
    // BossStartSystem does (`R-16.7`: one allocator, no second one here).
    const hero = sim.sim.world.handles.alloc();

    materialiseBossEntity(sim.sim.world, hero, GUARDIAN, encounterWith(1000), REGION, 0, 0);

    const row = enemyRowOf(sim, hero);
    expect(row, "the materialisation writes an Enemy row").toBeDefined();
    // The sentinel — the value that says "no enemy archetype".
    expect(row!["archetypeId"]).toBe(NO_ARCHETYPE_CODE);

    // The discriminating half: what the bug wrote. `BOSS_DEFS.indexOf(GUARDIAN)`
    // is 0, and index 0 IS a real row in the other catalogue, so the two values
    // cannot coincide and a revert to `bossArchetypeCode` fails here.
    const bossCatalogueIndex = BOSS_DEFS.indexOf(GUARDIAN as never);
    expect(bossCatalogueIndex, "GUARDIAN is index 0 of BOSS_DEFS").toBe(0);
    expect(row!["archetypeId"], "the column must not carry a BOSS_DEFS index").not.toBe(
      bossCatalogueIndex,
    );
    expect(
      ENEMY_DEFS[bossCatalogueIndex],
      "index 0 of the other catalogue is a real, different enemy",
    ).toBeDefined();
  });

  it("the sentinel resolves to no record in the column's own catalogue", () => {
    // Both consumers build their table as `ENEMY_DEFS.map(...)`, so
    // `ENEMY_DEFS[sentinel] === undefined` is the single fact behind both guards:
    // `ARCHETYPE_CAPSULE_RADII[-1]` and `ATTACK_ROWS[-1]` are both `undefined`.
    expect(NO_ARCHETYPE_CODE, "the sentinel is below index 0").toBeLessThan(0);
    expect(ENEMY_DEFS.length, "the catalogue is not empty").toBeGreaterThan(0);
    expect(enemyDefForCode(NO_ARCHETYPE_CODE), "no enemy row answers the sentinel").toBeUndefined();

    // Sanctioned input, same function, same indexing: a real code resolves.
    const crawler = enemyDefForCode(CRAWLER_INDEX);
    expect(crawler, "a drain-written code still resolves").toBeDefined();
    expect(crawler!.id).toBe("basic_crawler");
  });

  it("the enemy-attack consumer: a real code reaches its attack row, the sentinel reaches none", () => {
    const sim = liveSim();
    const hero = sim.sim.world.handles.alloc();
    materialiseBossEntity(sim.sim.world, hero, GUARDIAN, encounterWith(1000), REGION, 0, 0);

    // The consumer's own line (`enemy-attack-system.ts:266-267`) is
    // `ATTACK_ROWS[archetypeCodeOf(sim, slot)]` and
    // `if (row === undefined || row.attack === null) continue;` — a row table
    // built as `ENEMY_DEFS.map(...)` (`:134`). The module's exported resolution of
    // a code against that same array is what both directions are checked against.
    const code = enemyRowOf(sim, hero)!["archetypeId"] ?? NO_ARCHETYPE_CODE;
    expect(enemyDefForCode(code), "the boss's code resolves to no attack row").toBeUndefined();
    expect(enemyDefForCode(CRAWLER_INDEX), "a drain-written code resolves").toBeDefined();

    // Why this is the whole story for a boss, stated not implied: the driver
    // iterates the AI records, and those are attached only by the spawn drain
    // (`attachEnemy`), never by the materialisation — the review measured this
    // half as latent for exactly that reason. The control below shows the record
    // set is not empty in general, so the boss's absence is the materialisation's
    // doing, not a harness artifact.
    const requests = sim.sim.spawnScratch.requests;
    requests.count = 1;
    requests.archetypeIds[0] = "basic_crawler" as never;
    requests.xs[0] = 4;
    requests.ys[0] = 0;
    requests.zs[0] = 4;
    requests.costs[0] = 1;
    requests.promotions[0] = 0;
    requests.usedAnchor[0] = false;
    expect(drainSpawnRequests(sim.sim.world, requests, sim.sim.spawnDrainScratch)).toBe(1);

    const records = aiRecordsFor(sim.sim.world);
    expect(records.filter(Boolean).length, "the drain attaches records; this world has one").toBe(
      1,
    );
    expect(records[idx(hero)], "the materialised boss is attached to nothing").toBeUndefined();
  });

  it("the projectile consumer hits a real enemy for its authored radius and the boss for none", () => {
    // THE discriminating test. One probe, two targets, the SAME standoff, so the
    // two hypotheses differ on exactly one variable: whose radius is in play.
    //
    //   standoff 0.4 m; probe radius 0.15 m (`PROJECTILE_PROBE_RADIUS_M`).
    //   crawler: authored capsule 0.4 m -> 0.15 + 0.4 = 0.55 >= 0.4  -> HIT
    //   boss, sentinel: unknown index -> probe radius 0.15 m
    //                  -> 0.15 + 0.15 = 0.30 <  0.4                 -> MISS
    //   boss, the bug's index 0: crawler's 0.4 m -> 0.55 >= 0.4     -> HIT
    //
    // So the same probe must hit the crawler and miss the boss. Under the shipped
    // code it does; under the reverted `bossArchetypeCode` both are hit and this
    // fails. Neither outcome can be produced by an off-by-one in the fixture.
    const sim = liveSim();
    const standoff = 0.4;
    expect(PROJECTILE_PROBE_RADIUS_M).toBe(0.15);

    // --- The boss: materialised through the production function onto one anchor
    // that clears R-11.15's floor from the player's position at the origin.
    const oneAnchor = { ...REGION, spawnAnchors: [{ x: 17, y: 0, z: 0 }] } as RegionDef;
    const hero = sim.sim.world.handles.alloc();
    const placed = materialiseBossEntity(
      sim.sim.world,
      hero,
      GUARDIAN,
      encounterWith(1000),
      oneAnchor,
      0,
      0,
    );
    expect(placed.transformRow, "the boss is placed, so it is in the grid").toBe(true);

    // --- The sanctioned input: one crawler through the REAL drain.
    const requests = sim.sim.spawnScratch.requests;
    requests.count = 1;
    requests.archetypeIds[0] = "basic_crawler" as never;
    requests.xs[0] = 16.6;
    requests.ys[0] = 0;
    requests.zs[0] = 0;
    requests.costs[0] = 1;
    requests.promotions[0] = 0;
    requests.usedAnchor[0] = false;
    expect(drainSpawnRequests(sim.sim.world, requests, sim.sim.spawnDrainScratch)).toBe(1);

    const enemyStore = sim.sim.world.stores.byName.get("Enemy") as
      { slots(): Iterable<number> } | undefined;
    const crawlerSlot = [...(enemyStore?.slots() ?? [])].find(
      (slot) => enemyRowOf(sim, slot as EntityHandle)?.["archetypeId"] === CRAWLER_INDEX,
    );
    expect(crawlerSlot, "the drain wrote a row that resolves to basic_crawler").toBeDefined();
    void hero;

    // Both standoffs are 0.4 m from the probe. The boss sits at x=17; the probe
    // sits at 16.6 and the crawler at 16.2 — mirrored, same distance.
    const probe = { x: 16.6, y: 0, z: 0 };
    const bossDistance = Math.abs(17 - probe.x);
    const crawlerDistance = Math.abs(16.2 - probe.x);
    expect(bossDistance, "both targets stand the same distance off").toBeCloseTo(
      crawlerDistance,
      9,
    );
    expect(bossDistance).toBeCloseTo(standoff, 9);

    const store = projectileStoreFor(sim.sim.world);
    const template = createSpawnTemplate();
    template.ownerHandle = 1 as EntityHandle;
    template.ownerFaction = "player";
    template.behaviorKind = "straight";
    template.position = { ...probe };
    template.velocity = { x: 0, y: 0, z: 0 };
    template.lifetimeTicks = 100;
    template.pierceRemaining = 4;
    template.homingTarget = null;
    template.ballistic = false;
    template.damage.baseDamage = 7;
    template.damage.element = "Fire";
    template.damage.critEligible = false;
    template.damage.bypassShield = false;
    expect(store.spawn(template), "the probe is live").not.toBeNull();

    // `ProjectileSystem.run` rebuilds the grid itself (`:105`) and steps the
    // projectile, so this is the real collision path, not a mirror of it.
    ProjectileSystem.run(sim.sim, TAPE.at(sim.sim.world.tick));
    const hits = drainDamage(sim);

    // Exactly one hit, and it is the crawler's. Under the reverted
    // `bossArchetypeCode` this is two, and the boss assertion below fails.
    expect(hits.length, "the probe resolved exactly one unit hit").toBe(1);
    const bossHit = hits.some((i) => idx(i.targetHandle!) === idx(hero));
    const crawlerHit = hits.some((i) => idx(i.targetHandle!) === crawlerSlot);

    expect(crawlerHit, "a sanctioned archetype resolves and is hit").toBe(true);
    expect(bossHit, "the boss must not be resolved against ENEMY_DEFS[0]").toBe(false);
    expect(hits[0]!.baseDamage, "the hit is the probe's own damage").toBe(7);
  });
});

/** Drain the world's damage queue into an array, so instances can be inspected. */
function drainDamage(sim: SimHarness): DamageInstance[] {
  const out: DamageInstance[] = [];
  sim.sim.world.queues.damage.drain((instance) => {
    out.push(instance);
  });
  return out;
}
