/**
 * `R-12.1` / `R-16.7` / `R-11.15` — **the boss materialisation's unit contract**,
 * and the test `boss-materialisation.ts`'s own header cites.
 *
 * **Why this file exists.** `boss-materialisation.ts`'s header states, of its
 * private `BOSS_TIER_CODES` table: *"The two copies agreeing is enforced by the
 * `R-12.1` test beside this module: it materialises a boss and asserts the row's
 * `tier` equals the value the drain would write for the same tier."* That test did
 * not exist — a header citing an absent test is the same defect class as a rule
 * with no check (`AGENTS.md` §3: *"a rule with no check is a rule that will be
 * dropped silently"*). This is that test.
 *
 * **What it asserts, in both directions.**
 * 1. **The row is written** — `Enemy`, `Health` and `Transform` all land at the
 *    caller's handle, and `R-12.11`'s scaled `maxHealth` is what the `Health` row
 *    carries (not `def.baseMaxHealth`, which would make the row disagree with the
 *    FSM on tick one).
 * 2. **The tier column agrees across both encoders** — the real
 *    `drainSpawnRequests` is run for all five archetypes it can realise, and every
 *    `BOSS_DEFS` record is materialised, and both writers' `tier` columns are
 *    compared against one pinned oracle. Two of the union's nine tiers
 *    (`elite`, `miniboss`) are written by neither, so they are named as
 *    unobservable rather than claimed to be checked.
 * 3. **`R-11.15`'s floor is a hard reject** — an anchor inside
 *    `SPAWN_MIN_PLAYER_DIST_M` is refused, and the one-shot search continues to
 *    the next anchor within `SPAWN_ANCHOR_MAX_M` that clears it. Both the
 *    rejection and the continuation are asserted, because a search that took the
 *    nearest anchor regardless would pass the "position written" test alone.
 * 4. **The absence is readable** — with no eligible anchor, no `Transform` row and
 *    `transformRow: false`, never a fabricated origin.
 * 5. **No handle is allocated** — the module's world view cannot allocate one
 *    (`R-16.7`'s one allocator), asserted by the row landing at the caller's slot.
 */

import { describe, expect, it } from "vitest";
import { idx, type EntityHandle } from "@/core/ecs";
import { BOSS_DEFS } from "@/content/bosses";
import { ENEMY_DEFS } from "@/content/enemies";
import { SPAWN_MIN_PLAYER_DIST_M } from "@/content/balance";
import type { EnemyTier } from "@/core/content-enums";
import { bossSpawnAnchorFor, materialiseBossEntity } from "@/sim/spawn/boss-materialisation";
import { drainSpawnRequests } from "@/sim/spawn";
import { NO_ANCHOR_INDEX } from "@/sim/spawn/placement";
import type { RegionDef } from "@/content/maps/verdant_wilds";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";

/** The region whose authored anchor set the gate boss is placed on. */
const REGION: RegionDef = requireRegion("region_verdant_deep" as never);

/**
 * The closed union's declaration order — this file's **single** copy, used to
 * compare both encoders' output. `core/content-enums` declares `EnemyTier` as a
 * type union with no runtime tuple, so there is no value-level source to read.
 */
const TIER_ORDER: readonly EnemyTier[] = [
  "basic",
  "fast",
  "tank",
  "ranged",
  "explosive",
  "elite",
  "miniboss",
  "guardian",
  "finalboss",
];

/** A live world, for the half of the tier check that runs the real drain. */
function liveSim(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** A recording stand-in for the three `02` §4.4 stores the write targets. */
function recordingWorld() {
  const enemyRows = new Map<
    number,
    { archetypeId: number; faction: number; spawnAnchorIdx: number; tier: number }
  >();
  const healthRows = new Map<number, { health: number; maxHealth: number }>();
  const transformRows = new Map<number, { x: number; z: number; rotY: number }>();
  const world = {
    stores: {
      byName: {
        get(name: string): unknown {
          if (name === "Enemy") {
            return {
              set: (
                index: number,
                row: { archetypeId: number; faction: number; spawnAnchorIdx: number; tier: number },
              ) => {
                enemyRows.set(index, { ...row });
              },
            };
          }
          if (name === "Health") {
            return {
              recordFor: (handle: EntityHandle) => {
                const slot = idx(handle);
                let record = healthRows.get(slot);
                if (record === undefined) {
                  record = { health: 0, maxHealth: 0 };
                  healthRows.set(slot, record);
                }
                return record;
              },
            };
          }
          if (name === "Transform") {
            return {
              place: (index: number, position: { x: number; z: number }, rotY: number) => {
                transformRows.set(index, { x: position.x, z: position.z, rotY });
              },
            };
          }
          return undefined;
        },
      },
    },
  };
  return { world, enemyRows, healthRows, transformRows };
}

/** A minimal encounter record: only the members the materialisation reads. */
function encounterWith(maxHealth: number) {
  return { fsm: { maxHealth } } as unknown as Parameters<typeof materialiseBossEntity>[3];
}

const GUARDIAN = BOSS_DEFS.find((def) => !def.isFinal)!;

describe("R-12.1 — materialiseBossEntity writes the three rows", () => {
  it("writes Enemy, Health and Transform at the caller's own handle", () => {
    const rec = recordingWorld();
    const hero = 253 as EntityHandle;
    const maxHealth = 6844.375;

    const result = materialiseBossEntity(
      rec.world,
      hero,
      GUARDIAN,
      encounterWith(maxHealth),
      REGION,
      0,
      0,
    );

    const slot = idx(hero);
    expect(result.enemyRow).toBe(true);
    expect(result.healthRow).toBe(true);
    expect(result.transformRow).toBe(true);
    expect(rec.enemyRows.has(slot), "the Enemy row is keyed by the caller's slot").toBe(true);
    expect(rec.healthRows.get(slot)!.maxHealth).toBe(maxHealth);
    expect(rec.healthRows.get(slot)!.health).toBe(maxHealth);
  });

  it("R-12.11/R-7.1: the Health row carries the ENCOUNTER's scaled maxHealth", () => {
    // Not `def.baseMaxHealth`. Seeding the unscaled base would make the row
    // disagree with the FSM on tick one — the exact drift the materialisation's
    // header names. Chosen so it cannot coincide with the base value.
    const rec = recordingWorld();
    const scaled = GUARDIAN.baseMaxHealth * 2 + 7.5;
    materialiseBossEntity(
      rec.world,
      100 as EntityHandle,
      GUARDIAN,
      encounterWith(scaled),
      REGION,
      0,
      0,
    );

    const row = rec.healthRows.get(100)!;
    expect(row.maxHealth).toBe(scaled);
    expect(row.maxHealth).not.toBe(GUARDIAN.baseMaxHealth);
    expect(row.health).toBe(row.maxHealth);
  });

  it("the boss is a hostile, unplaced entity: faction 0 and NO_ANCHOR_INDEX", () => {
    // R-12.1: an enemy the player's abilities target. `targeting-system`'s filter
    // reads the faction column, so a wrong value here makes the boss untargetable.
    const rec = recordingWorld();
    materialiseBossEntity(rec.world, 7 as EntityHandle, GUARDIAN, encounterWith(100), REGION, 0, 0);

    const row = rec.enemyRows.get(7)!;
    expect(row.faction).toBe(0);
    expect(row.spawnAnchorIdx).toBe(NO_ANCHOR_INDEX);
  });

  it("R-12.1: both encoders agree — the DRAIN is really run, and so are both bosses", () => {
    // The cross-check `BOSS_TIER_CODES`'s header claims. There is no runtime list
    // to read (`core/content-enums` declares `EnemyTier` as a *type* union), so
    // this file pins one oracle and compares **both writers' observable output**
    // against it. Neither table is exported, so the only honest form of this check
    // is the one used here: run each writer and read the `tier` column it wrote.
    const codeFor = (tier: string): number => TIER_ORDER.indexOf(tier as EnemyTier);

    // --- Writer 1: the real `drainSpawnRequests`, every catalogued record.
    const h = liveSim();
    const requests = h.sim.spawnScratch.requests;
    requests.count = ENEMY_DEFS.length;
    for (let i = 0; i < ENEMY_DEFS.length; i += 1) {
      const def = ENEMY_DEFS[i]!;
      requests.archetypeIds[i] = def.id as never;
      requests.xs[i] = 20 + i;
      requests.ys[i] = 0;
      requests.zs[i] = 20;
      requests.costs[i] = 1;
      requests.promotions[i] = 0;
      requests.usedAnchor[i] = false;
    }
    // Control the input actually varies: an empty buffer would make the loop
    // below vacuous, so the request count and the realised count are both pinned.
    expect(requests.count).toBe(6);
    expect(drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch)).toBe(6);

    const drainStore = h.sim.world.stores.byName.get("Enemy") as {
      slots(): Iterable<number>;
      get(index: number): Record<string, number> | undefined;
    };
    const seen: string[] = [];
    for (const slot of drainStore.slots()) {
      const row = drainStore.get(slot)!;
      const def = ENEMY_DEFS[row["archetypeId"] ?? -1];
      expect(def, "the drain wrote a code the catalogue knows").toBeDefined();
      expect(row.tier, `the drain's tier column for ${def!.id}`).toBe(codeFor(def!.tier));
      seen.push(def!.tier);
    }
    expect(
      seen.sort().join(","),
      "all drain-writable tiers were exercised: the five roster archetypes plus the event-tier treasure_imp (basic)",
    ).toBe("basic,basic,explosive,fast,ranged,tank");

    // --- Writer 2: the materialisation, for every boss the catalogue has.
    for (let i = 0; i < BOSS_DEFS.length; i += 1) {
      const def = BOSS_DEFS[i]!;
      const rec = recordingWorld();
      materialiseBossEntity(
        rec.world,
        (200 + i) as EntityHandle,
        def,
        encounterWith(100),
        REGION,
        0,
        0,
      );
      expect(
        rec.enemyRows.get(200 + i)!.tier,
        `the materialisation's tier column for ${def.id}`,
      ).toBe(codeFor(def.tier));
    }

    // What this cannot cover, said plainly: `elite` (5) and `miniboss` (6) are
    // written by neither writer — no enemy in `ENEMY_DEFS` carries them and no
    // `BOSS_DEFS` record does — so no test can observe them and their agreement is
    // protected only by `Record<EnemyTier, number>`'s exhaustiveness, which is a
    // compile-time guarantee (`10` §9 NS-1), not a runtime one.
  });
});

describe("R-11.15 — the one-shot anchor selection", () => {
  it("rejects an anchor inside SPAWN_MIN_PLAYER_DIST_M and continues to one that clears it", () => {
    // The measured gate case: the player at (23.379, −23.379) has nearest anchor
    // (30, −10) at 14.92 m — inside the 15 m floor. A strict nearest-only reading
    // writes no Transform row at all and strands the boss; the ratified one-shot
    // choice continues the search. This drives the player to that exact position.
    const playerX = 23.379;
    const playerZ = -23.379;
    const anchor = bossSpawnAnchorFor(REGION, playerX, playerZ);

    expect(anchor, "an eligible anchor must exist (R-13.1)").toBeDefined();
    const distSq = (anchor!.x - playerX) ** 2 + (anchor!.z - playerZ) ** 2;
    expect(Math.sqrt(distSq), "the floor is never waived").toBeGreaterThanOrEqual(
      SPAWN_MIN_PLAYER_DIST_M,
    );
    // And it is NOT the floor-violating nearest anchor.
    expect(anchor).not.toEqual({ x: 30, z: -10 });
  });

  it("the returned anchor is within SPAWN_ANCHOR_MAX_M of the player", () => {
    // The other half of the window: the continuation must not walk past the
    // rule's own range to find something.
    const anchor = bossSpawnAnchorFor(REGION, 0, 0);
    expect(anchor).toBeDefined();
    const dist = Math.sqrt(anchor!.x ** 2 + anchor!.z ** 2);
    expect(dist).toBeLessThanOrEqual(45);
  });

  it("R-11.21: an exact tie resolves to the lower-ranked anchor", () => {
    // The rule's normative sentence (`01-core-rules.md`): *"Selection remains
    // the nearest qualifying anchor, with an exact tie resolving to the
    // lower-ranked one."* The implementation is the scan's `sq < bestSq`
    // (`boss-materialisation.ts`), which keeps the incumbent — the earlier
    // index — on an equal distance.
    //
    // A repeatability probe (one function, one input, twenty calls) would not
    // test the tie-break: every pure function satisfies it, and mutating `<` to
    // `<=` — which violates the rule outright — would still pass. So the tie is
    // engineered for real: two anchors at
    // exactly 20 m on opposite sides of the player, both inside the 45 m window
    // and both clearing the 15 m floor, so the two candidates are genuinely tied
    // and only the tie-break can separate them. Index 0 is the `+x` anchor, which
    // must win; the test asserts the winner *and* that the distances really are
    // equal, so a fixture that quietly broke the tie for the wrong reason cannot
    // pass.
    const tieRegion = {
      ...REGION,
      spawnAnchors: [
        { x: 20, y: 0, z: 0 },
        { x: -20, y: 0, z: 0 },
      ],
    } as unknown as RegionDef;

    const chosen = bossSpawnAnchorFor(tieRegion, 0, 0);
    expect(chosen).toBeDefined();

    const d0 = Math.hypot(20 - 0, 0);
    const d1 = Math.hypot(-20 - 0, 0);
    expect(d0, "the two anchors are exactly equidistant").toBe(d1);
    expect(d0, "…both clear R-11.15's floor").toBeGreaterThanOrEqual(SPAWN_MIN_PLAYER_DIST_M);
    expect(d0, "…and both sit inside R-11.15's window").toBeLessThanOrEqual(45);

    expect(chosen, "the lower-ranked index wins an exact tie").toEqual({ x: 20, z: 0 });
    expect(chosen, "and it is not the higher-ranked one").not.toEqual({ x: -20, z: 0 });
  });

  it("R-11.21: the scan is repeatable (a determinism check, not a tie check)", () => {
    // Kept, and kept separate, because it tests a real thing — the anchor choice
    // is a pure function of authored anchors and the player's position with no
    // RNG, no clock and no sort (`AGENTS.md` §4, `R-16.4`). What it is **not** is
    // evidence about ties: it never constructs one.
    const first = bossSpawnAnchorFor(REGION, 0, 0);
    for (let i = 0; i < 20; i += 1) {
      expect(bossSpawnAnchorFor(REGION, 0, 0), `call ${i} must be identical`).toEqual(first);
    }
  });

  it("a region with no eligible anchor returns undefined, and writes no Transform row", () => {
    // `R-11.15`'s honest absence: no eligible anchor means no position, and the
    // caller reads `transformRow: false` rather than a fabricated origin. Built by
    // emptying the authored anchor set, which is the only way to reach it — the
    // module's header records it as unreachable through the production path.
    const emptyRegion = { ...REGION, spawnAnchors: [] } as RegionDef;
    expect(bossSpawnAnchorFor(emptyRegion, 0, 0)).toBeUndefined();

    const rec = recordingWorld();
    const result = materialiseBossEntity(
      rec.world,
      9 as EntityHandle,
      GUARDIAN,
      encounterWith(100),
      emptyRegion,
      0,
      0,
    );
    expect(result.transformRow).toBe(false);
    expect(result.x).toBeUndefined();
    expect(rec.transformRows.size, "no Transform row is written").toBe(0);
    // The entity still exists: the Enemy and Health rows landed.
    expect(result.enemyRow).toBe(true);
    expect(result.healthRow).toBe(true);
  });

  it("an all-anchors-inside-the-floor set is rejected, not waived", () => {
    // Every anchor placed on top of the player: the floor must reject all of them
    // and the answer must be `undefined`, never "the nearest anyway".
    const floorRegion = {
      ...REGION,
      spawnAnchors: [
        { x: 0, z: 0 },
        { x: 1, z: 0 },
        { x: 0, z: 1 },
      ],
    } as unknown as RegionDef;
    expect(bossSpawnAnchorFor(floorRegion, 0, 0)).toBeUndefined();
  });
});
