/**
 * The `1.4 → 1.5` profile step (`12-save.md` §16.2, D-549): the archer keystone's node id
 * `windwalker` becomes `thistledrift`, keeping its rank, with the allocation still sorted. A
 * record without the old id moves only `saveVersion`. Through the real service, a 1.4 save that
 * held the keystone loads at 1.5 still holding it, and the keystone's heartwood still folds.
 */
import { beforeEach, describe, expect, it } from "vitest";
import {
  TREE_KEYSTONE_GATE,
  directionPoints,
  treeByClass,
  type SkillTreeDef,
} from "@/content/skill-trees";
import { foldBuild } from "@/sim/build";
import { HEARTWOOD_EFFECTS } from "@/sim/heartwoods";
import { migrate_1_4_to_1_5 } from "@/services/save/migrations/step-1_4_to_1_5";
import {
  migrate_character_1_4_to_1_5,
  migrate_settings_1_4_to_1_5,
} from "@/services/save/migrations/identity-1_4_to_1_5";
import { SAVE_VERSION } from "@/services/save/migrations";
import { allocationFault } from "@/services/save/skill-tree";
import { SAVE_LOCAL_KEY } from "@/services/save/storage";
import type { SaveEnvelope } from "@/services/save/types";
import {
  V14_ENVELOPE,
  V14_PAYLOAD,
  clone,
  deepFreeze,
  envelopeText,
  freshIndexedDb,
  plant,
  quietService,
} from "../service/env";

type Env = { payload: Record<string, unknown> } & Record<string, unknown>;
type Trees = { byClass: Record<string, { allocated: Record<string, number> }> };

const ARCHER = treeByClass("archer") as SkillTreeDef;
const KEYSTONE = ARCHER.nodes.find((n) => n.heartwoodId === "thistledrift")!;

/** A legal archer allocation holding the keystone: the shortest path to it, ranked up until the gate holds. */
function keystoneAllocation(): Record<string, number> {
  const prev = new Map<string, string>();
  const queue = [ARCHER.startNodeId];
  for (let head = 0; head < queue.length; head++) {
    const node = ARCHER.nodes.find((n) => n.id === queue[head])!;
    for (const link of node.links) {
      if (link === ARCHER.startNodeId || prev.has(link)) continue;
      prev.set(link, node.id);
      queue.push(link);
    }
  }
  const out: Record<string, number> = {};
  for (let id = KEYSTONE.id; id !== ARCHER.startNodeId; id = prev.get(id)!) out[id] = 1;
  for (const id of Object.keys(out)) {
    const node = ARCHER.nodes.find((n) => n.id === id)!;
    while (
      directionPoints(ARCHER, out, KEYSTONE.direction!) < TREE_KEYSTONE_GATE &&
      out[id]! < node.maxRank
    )
      out[id] = out[id]! + 1;
  }
  return Object.fromEntries(
    Object.keys(out)
      .sort()
      .map((k) => [k, out[k]!]),
  );
}

/** `allocation` with `thistledrift` spelled as the 1.4 build stored it. */
function as14(allocation: Record<string, number>): Record<string, number> {
  return Object.fromEntries(
    Object.keys(allocation)
      .map((k) => (k === "thistledrift" ? "windwalker" : k))
      .sort()
      .map((k) => [k, allocation[k === "windwalker" ? "thistledrift" : k]!]),
  );
}

function v14With(archer: Record<string, number>): Env {
  const env = clone(V14_ENVELOPE) as unknown as Env;
  (env.payload["skillTrees"] as Trees).byClass["archer"]!.allocated = archer;
  return env;
}

describe("migrate_1_4_to_1_5 (12 §16.2, D-549)", () => {
  it("the keystone allocation used below is legal at 1.5 and holds the keystone", () => {
    expect(KEYSTONE.id).toBe("thistledrift");
    expect(allocationFault(ARCHER, keystoneAllocation())).toBeNull();
  });

  it("renames windwalker to thistledrift at the same rank, keeps the keys sorted, and changes nothing else (literal 1.4 to 1.5)", () => {
    const before = {
      saveVersion: "1.4",
      domainSchemas: { skillTrees: "1.1" },
      payload: {
        currency: { essenceBalance: 7, goldBalance: 0 },
        skillTrees: {
          byClass: {
            archer: { allocated: { archer_x: 2, windwalker: 1 }, essenceSpent: 30 },
            mage: { allocated: { windwalker: 3 }, essenceSpent: 10 },
          },
        },
      },
    };
    const after = {
      saveVersion: "1.5",
      domainSchemas: { skillTrees: "1.1" },
      payload: {
        currency: { essenceBalance: 7, goldBalance: 0 },
        skillTrees: {
          byClass: {
            archer: { allocated: { archer_x: 2, thistledrift: 1 }, essenceSpent: 30 },
            mage: { allocated: { windwalker: 3 }, essenceSpent: 10 },
          },
        },
      },
    };
    const input = deepFreeze(clone(before));
    expect(migrate_1_4_to_1_5(input as unknown as SaveEnvelope<unknown>)).toEqual(after);
  });

  it("sorts the renamed key by code unit: a key between the two ids moves past it (§16.1)", () => {
    const out = migrate_1_4_to_1_5(
      v14With({ archer_x: 1, uu: 1, windwalker: 1 }) as unknown as SaveEnvelope<unknown>,
    ) as unknown as Env;
    const archer = (out.payload["skillTrees"] as Trees).byClass["archer"]!.allocated;
    expect(Object.keys(archer)).toEqual(["archer_x", "thistledrift", "uu"]);
  });

  it("a record without the old id moves saveVersion alone", () => {
    const input = deepFreeze(clone(V14_ENVELOPE)) as unknown as Env;
    const out = migrate_1_4_to_1_5(input as unknown as SaveEnvelope<unknown>) as unknown as Env;
    expect(out).toEqual({ ...input, saveVersion: "1.5" });
  });

  it("a record holding both ids is left as stored, for §16.3 to reset that tree (R-22.4)", () => {
    const input = deepFreeze(v14With({ thistledrift: 1, windwalker: 1 }));
    const out = migrate_1_4_to_1_5(input as unknown as SaveEnvelope<unknown>) as unknown as Env;
    expect(out).toEqual({ ...input, saveVersion: "1.5" });
  });

  it("the settings and character steps move saveVersion alone", () => {
    const env = { saveVersion: "1.4", domainSchemas: {}, payload: { a: 1 } };
    for (const step of [migrate_settings_1_4_to_1_5, migrate_character_1_4_to_1_5]) {
      expect(step(env as unknown as SaveEnvelope<unknown>)).toEqual({ ...env, saveVersion: "1.5" });
    }
  });
});

describe("a 1.4 save holding the keystone, through the real service (R-22.7, R-22.18)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("loads at 1.5 holding thistledrift at rank 1, and the keystone's heartwood still folds", async () => {
    expect(SAVE_VERSION).toBe("1.5");
    const allocation = keystoneAllocation();
    const payload = clone(V14_PAYLOAD) as unknown as Record<string, unknown>;
    (payload["skillTrees"] as Trees).byClass["archer"]!.allocated = as14(allocation);
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(payload, { saveVersion: "1.4" }));

    const { doc, load } = await quietService().load();
    expect(load.class).toBe("migrated");
    expect(doc.skillTrees.byClass.archer.allocated).toEqual(allocation);

    const { heartwoods } = foldBuild("archer", [], doc.skillTrees.byClass.archer.allocated);
    expect(heartwoods).toContain("thistledrift");
    const effect = HEARTWOOD_EFFECTS.find((e) => e.id === "thistledrift");
    expect(effect?.entries.map((e) => e.stat)).toEqual([
      "moveSpeedPct",
      "dashRechargePct",
      "maxHealthPct",
    ]);
  });

  it("a 1.4 archer holding both ids loads with the archer tree reset and the essence kept (§16.3)", async () => {
    const payload = clone(V14_PAYLOAD) as unknown as Record<string, unknown>;
    (payload["currency"] as { essenceBalance: number }).essenceBalance = 999;
    (payload["skillTrees"] as Trees).byClass["archer"]!.allocated = {
      thistledrift: 1,
      windwalker: 1,
    };
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(payload, { saveVersion: "1.4" }));

    const { doc } = await quietService().load();
    expect(doc.currency.essenceBalance).toBe(999);
    expect(doc.skillTrees.byClass.archer.allocated).toEqual({});
    expect(doc.skillTrees.byClass.archer.essenceSpent).toBe(0);
  });
});
