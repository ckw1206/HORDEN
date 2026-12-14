/**
 * The `1.7 → 1.8` profile step (`12-save.md` §16.2, R-23.35): each item, held or quarantined,
 * gains `awakening: 0`; `domainSchemas.inventory` becomes `"1.2"`. Through the real service, a
 * 1.7 save holding items loads at 1.8 with every other field equal, writes back once, and the
 * reload is a fixed point.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { migrate_1_7_to_1_8 } from "@/services/save/migrations/step-1_7_to_1_8";
import {
  migrate_character_1_7_to_1_8,
  migrate_settings_1_7_to_1_8,
} from "@/services/save/migrations/identity-1_7_to_1_8";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { SaveEnvelope } from "@/services/save/types";
import {
  V17_ENVELOPE,
  V18_ENVELOPE,
  clone,
  deepFreeze,
  drainWriteQueue,
  envelopeText,
  freshIndexedDb,
  installWriteSpy,
  plant,
  quietService,
} from "../service/env";

type Env = Record<string, unknown> & { payload: Record<string, unknown> };

const step = (env: unknown) => migrate_1_7_to_1_8(env as SaveEnvelope<unknown>) as unknown as Env;

/** A 1.7 item as that version wrote it: no `awakening`. */
function item17(uid: number, upgradeLevel: number): Record<string, unknown> {
  return {
    uid,
    baseId: "wildgrip_gloves",
    rarity: "epic",
    upgradeLevel,
    attempts: upgradeLevel,
    broken: false,
    affixes: [{ affixId: "fierce", q: 0.9 }],
    spent: { ember_shard: 8, aether_core: 0, gold: 45 },
    rerolls: 1,
  };
}

function save17(): Env {
  const env = clone(V17_ENVELOPE) as Env;
  const inventory = env.payload["inventory"] as Record<string, unknown>;
  inventory["items"] = [item17(1, 10), item17(2, 0)];
  inventory["quarantined"] = [{ ...item17(3, 6), baseId: "removed_base_item" }];
  inventory["nextItemUid"] = 4;
  return env;
}

describe("migrate_1_7_to_1_8 (12 §16.2, R-23.35)", () => {
  it("adds awakening = 0 to every item and inventory schema 1.2, and moves nothing else", () => {
    const before = save17();
    const out = step(deepFreeze(clone(before)));
    const inv = out.payload["inventory"] as { items: unknown[]; quarantined: unknown[] };
    expect(out.saveVersion).toBe("1.8");
    expect((out["domainSchemas"] as Record<string, string>)["inventory"]).toBe("1.2");
    expect(inv.items).toEqual([
      { ...item17(1, 10), awakening: 0 },
      { ...item17(2, 0), awakening: 0 },
    ]);
    expect(inv.quarantined).toEqual([
      { ...item17(3, 6), baseId: "removed_base_item", awakening: 0 },
    ]);
    expect({ ...out.payload, inventory: null }).toEqual({ ...before.payload, inventory: null });
  });

  it("never overwrites a stored awakening, so the step on its own output changes nothing", () => {
    const once = step(deepFreeze(save17()));
    expect(step(deepFreeze(clone(once)))).toEqual(once);
    const preset = save17();
    const inv = preset.payload["inventory"] as { items: Record<string, unknown>[] };
    inv.items[0]!["awakening"] = 2;
    const out = step(deepFreeze(preset)).payload["inventory"] as typeof inv;
    expect(out.items[0]!["awakening"]).toBe(2);
  });

  it("a non-object item is carried as stored; a record without an inventory moves the versions only", () => {
    const env = save17();
    (env.payload["inventory"] as { items: unknown[] }).items = [42];
    expect((step(deepFreeze(env)).payload["inventory"] as { items: unknown[] }).items).toEqual([
      42,
    ]);
    const bare = deepFreeze({
      saveVersion: "1.7",
      domainSchemas: { currency: "1.1" },
      payload: { currency: { essenceBalance: 5, goldBalance: 0 } },
    });
    expect(step(bare)).toEqual({
      ...bare,
      saveVersion: "1.8",
      domainSchemas: { currency: "1.1", inventory: "1.2" },
    });
  });

  it("refuses a non-object envelope (F5 material, §6.4)", () => {
    expect(() => step(null)).toThrow(/migrate_1_7_to_1_8/);
  });

  it("the settings and character steps move saveVersion alone", () => {
    const env = { saveVersion: "1.7", domainSchemas: {}, payload: { a: 1 } };
    for (const s of [migrate_settings_1_7_to_1_8, migrate_character_1_7_to_1_8]) {
      expect(s(env as unknown as SaveEnvelope<unknown>)).toEqual({ ...env, saveVersion: "1.8" });
    }
  });

  it("the 1.7 fixture migrates to the 1.8 golden", () => {
    const out = step(deepFreeze(clone(V17_ENVELOPE)));
    const golden = clone(V18_ENVELOPE) as Env;
    expect(out.payload).toEqual(golden.payload);
    expect(out["domainSchemas"]).toEqual(golden["domainSchemas"]);
  });
});

describe("a 1.7 save holding items, through the real service (12 §16.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("loads at the current version with awakening 0, writes back once, and reloads as a fixed point", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(save17().payload, { saveVersion: "1.7" }));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      expect(doc.inventory.items.map((i) => [i.uid, i.upgradeLevel, i.awakening])).toEqual([
        [1, 10, 0],
        [2, 0, 0],
      ]);
      expect(doc.inventory.quarantined[0]).toMatchObject({ uid: 3, awakening: 0 });
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
    } finally {
      spy.restore();
    }
    const stored = parseEnvelope<Record<string, unknown>>(
      (await readRaw("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (!stored.ok) throw new Error("the written record must parse");
    expect(stored.envelope.saveVersion).toBe("1.11");
    expect(stored.envelope.domainSchemas?.["inventory"]).toBe("1.5");
    const first = (await quietService().load()).doc;
    const again = await quietService().load();
    expect(again.load.class).toBe("loaded");
    expect(again.doc).toEqual(first);
  });
});
