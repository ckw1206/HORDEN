/**
 * The per-model `meshKind` lane every published entity carries (`16` §12.1,
 * `02` §9.1). The expected values below are the §12.1 table's numbers, written out
 * as literals so the oracle is the design table and not the code under test.
 */

import { describe, expect, it } from "vitest";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { publishRenderSnapshot } from "@/sim/snapshot";
import {
  LANE_BY_BOSS_ID,
  LANE_BY_CREATURE_ULTIMATE_ID,
  LANE_BY_ENEMY_ID,
  laneForEntity,
} from "@/sim/snapshot/mesh-kind-lanes";
import { startBossEncounter, type BossStore } from "@/sim/boss";
import type { TransformStore } from "@/sim/combat";
import { BOSS_DEFS } from "@/content/bosses";
import { ENEMY_DEFS } from "@/content/enemies";
import { ELITE_DEFS } from "@/content/enemies/elites";
import { CREATURE_LOADOUT } from "@/sim/progression/start-loadout-caller";

const LANES = 7;

/** `16` §12.1 — `objectId` → lane, for every enemy, elite and the Gilded Imp. */
const ENEMY_LANE_16: Readonly<Record<string, number>> = {
  basic_crawler: 1,
  fast_skitter: 7,
  tank_bulwark: 8,
  ranged_spitter: 9,
  explosive_bloom: 10,
  treasure_imp: 11,
  elite_alpha: 2,
  elite_stormshell: 12,
};

/** `16` §12.1 — a boss's `objectId` → lane. */
const BOSS_LANE_16: Readonly<Record<string, number>> = {
  guardian_rootbeast: 3,
  finalboss_rootheart: 13,
};

/** `16` §12.1 — a creature's `objectId` → lane. */
const CREATURE_LANE_16: Readonly<Record<string, number>> = {
  emberling: 4,
  aquafin: 14,
  thornback: 15,
};

function run(creatureId = "emberling"): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId,
    difficulty: "Normal",
  });
}

/** The published lane-5 value of the row for `handle`. */
function publishedLane(h: SimHarness, handle: number): number {
  const snap = publishRenderSnapshot(h.sim, 0);
  const row = snap.entityHandles.indexOf(handle);
  expect(row, "the entity is not in the entity block").toBeGreaterThanOrEqual(0);
  return snap.entities[row * LANES + 5]!;
}

describe("enemy lanes match 16 §12.1", () => {
  it("gives every roster EnemyDef and every elite its table lane, read through the Enemy row", () => {
    for (let code = 0; code < ENEMY_DEFS.length; code += 1) {
      const id = ENEMY_DEFS[code]!.id;
      const stores = new Map<string, unknown>([["Enemy", { archetypeCodeAt: () => code }]]);
      expect(laneForEntity(stores, 5), id).toBe(ENEMY_LANE_16[id]);
    }
    for (const def of ELITE_DEFS) {
      expect(LANE_BY_ENEMY_ID[def.id], def.id).toBe(ENEMY_LANE_16[def.id]);
    }
  });

  it("lists exactly the section's enemy models, including the Gilded Imp", () => {
    expect(LANE_BY_ENEMY_ID).toEqual(ENEMY_LANE_16);
    expect(LANE_BY_ENEMY_ID["treasure_imp"]).toBe(11);
  });

  it("gives an unknown archetype lane 0, never a neighbour's lane", () => {
    const stores = new Map<string, unknown>([["Enemy", { archetypeCodeAt: () => 9999 }]]);
    expect(laneForEntity(stores, 5)).toBe(0);
    expect(laneForEntity(new Map(), 5)).toBe(0);
  });
});

describe("boss lanes match 16 §12.1", () => {
  it("publishes each BossDef on its own lane", () => {
    expect(LANE_BY_BOSS_ID).toEqual(BOSS_LANE_16);
    for (const def of BOSS_DEFS) {
      const h = run();
      h.step(1);
      const world = h.sim.world;
      const handle = world.handles.alloc();
      const encounter = startBossEncounter(world, def, 1, 1, handle);
      (world.stores.byName.get("Boss") as BossStore).bind(handle, encounter);
      (world.stores.byName.get("Transform") as TransformStore).place(
        handle >>> 0,
        { x: 4, z: 5 },
        0,
      );
      expect(publishedLane(h, handle), def.id).toBe(BOSS_LANE_16[def.id]);
    }
  });
  it("publishes each of two bound bosses on its own lane, whichever holds the lower slot", () => {
    // A Survival boss comes due while the previous one still lives (R-1.12), so the Boss store
    // holds two encounters; each boss's lane comes from its own encounter, not the first one's.
    for (const order of [BOSS_DEFS, BOSS_DEFS.slice().reverse()]) {
      const h = run();
      h.step(1);
      const world = h.sim.world;
      const store = world.stores.byName.get("Boss") as BossStore;
      const transforms = world.stores.byName.get("Transform") as TransformStore;
      const handles = order.map((def, i) => {
        const handle = world.handles.alloc();
        store.bind(handle, startBossEncounter(world, def, 1, 1, handle));
        transforms.place(handle >>> 0, { x: 4 + i, z: 5 }, 0);
        return handle;
      });
      for (let i = 0; i < order.length; i += 1) {
        expect(publishedLane(h, handles[i]!), order[i]!.id).toBe(BOSS_LANE_16[order[i]!.id]);
      }
    }
  });
});

describe("creature lanes match 16 §12.1", () => {
  it("publishes the player on the lane of the chosen creature", () => {
    expect(CREATURE_LOADOUT.map((row) => row.creatureId).sort()).toEqual(
      Object.keys(CREATURE_LANE_16).sort(),
    );
    for (const row of CREATURE_LOADOUT) {
      expect(LANE_BY_CREATURE_ULTIMATE_ID[row.ultimate.id], row.creatureId).toBe(
        CREATURE_LANE_16[row.creatureId],
      );
      const h = run(row.creatureId);
      h.step(1);
      const handle = publishRenderSnapshot(h.sim, 0).player.handle;
      expect(publishedLane(h, handle), row.creatureId).toBe(CREATURE_LANE_16[row.creatureId]);
    }
  });
});
