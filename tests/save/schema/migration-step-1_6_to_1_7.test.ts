/**
 * The `1.6 → 1.7` profile step (`12-save.md` §16.2, R-23.25–R-23.27): each item, held or
 * quarantined, gains `attempts` (its level) and `broken: false`; the inventory gains
 * `mendingSigils: 0`; `domainSchemas.inventory` becomes `"1.1"`. Through the real service, a 1.6
 * save holding upgraded items loads at 1.7 with every other field equal, writes back once, and
 * the reload is a fixed point.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { migrate_1_6_to_1_7 } from "@/services/save/migrations/step-1_6_to_1_7";
import {
  migrate_character_1_6_to_1_7,
  migrate_settings_1_6_to_1_7,
} from "@/services/save/migrations/identity-1_6_to_1_7";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { SaveEnvelope } from "@/services/save/types";
import {
  V16_ENVELOPE,
  V17_PAYLOAD,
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

const step = (env: unknown) => migrate_1_6_to_1_7(env as SaveEnvelope<unknown>) as unknown as Env;

/** A 1.6 item as that version wrote it: no `attempts`, no `broken`. */
function item16(uid: number, upgradeLevel: number): Record<string, unknown> {
  return {
    uid,
    baseId: "wildgrip_gloves",
    rarity: "epic",
    upgradeLevel,
    affixes: [{ affixId: "fierce", q: 0.9 }],
    spent: { ember_shard: 8, aether_core: 0, gold: 45 },
    rerolls: 1,
  };
}

function save16(): Env {
  const env = clone(V16_ENVELOPE) as Env;
  const inventory = env.payload["inventory"] as Record<string, unknown>;
  inventory["items"] = [item16(1, 3), item16(2, 0)];
  inventory["quarantined"] = [{ ...item16(3, 6), baseId: "removed_base_item" }];
  inventory["nextItemUid"] = 4;
  return env;
}

describe("migrate_1_6_to_1_7 (12 §16.2, R-23.25–R-23.27)", () => {
  it("adds attempts = level and broken = false to every item, mendingSigils = 0, and inventory schema 1.1 (literal 1.6 to 1.7)", () => {
    const before = {
      saveVersion: "1.6",
      domainSchemas: { currency: "1.1", inventory: "1.0" },
      payload: {
        currency: { essenceBalance: 3, goldBalance: 9 },
        inventory: {
          nextItemUid: 3,
          items: [item16(1, 4)],
          equipped: { archer: { gloves: 1 }, mage: {}, warrior: {} },
          materials: { ember_shard: 2, aether_core: 1 },
          quarantined: [item16(2, 0)],
        },
      },
    };
    const after = {
      saveVersion: "1.7",
      domainSchemas: { currency: "1.1", inventory: "1.1" },
      payload: {
        currency: { essenceBalance: 3, goldBalance: 9 },
        inventory: {
          nextItemUid: 3,
          items: [{ ...item16(1, 4), attempts: 4, broken: false }],
          equipped: { archer: { gloves: 1 }, mage: {}, warrior: {} },
          materials: { ember_shard: 2, aether_core: 1 },
          quarantined: [{ ...item16(2, 0), attempts: 0, broken: false }],
          mendingSigils: 0,
        },
      },
    };
    expect(step(deepFreeze(clone(before)))).toEqual(after);
  });

  it("never overwrites a field already present, so the step on its own output changes nothing (idempotent)", () => {
    const once = step(deepFreeze(save16()));
    expect(step(deepFreeze(clone(once)))).toEqual(once);
    const preset = save16();
    const inv = preset.payload["inventory"] as { items: Record<string, unknown>[] } & Record<
      string,
      unknown
    >;
    inv.items[0]!["attempts"] = 9;
    inv.items[0]!["broken"] = true;
    inv["mendingSigils"] = 4;
    const out = step(deepFreeze(preset)).payload["inventory"] as typeof inv;
    expect([out.items[0]!["attempts"], out.items[0]!["broken"], out["mendingSigils"]]).toEqual([
      9,
      true,
      4,
    ]);
  });

  it("a non-count level gives attempts 0, a non-object item is carried as stored", () => {
    const env = save16();
    const inv = env.payload["inventory"] as { items: unknown[] };
    inv.items = [{ ...item16(1, 0), upgradeLevel: "x" }, 42];
    const out = step(deepFreeze(env)).payload["inventory"] as { items: unknown[] };
    expect(out.items).toEqual([
      { ...item16(1, 0), upgradeLevel: "x", attempts: 0, broken: false },
      42,
    ]);
  });

  it("a record without an inventory moves saveVersion and the inventory schema only", () => {
    const input = deepFreeze({
      saveVersion: "1.6",
      domainSchemas: { currency: "1.1" },
      payload: { currency: { essenceBalance: 5, goldBalance: 0 } },
    });
    expect(step(input)).toEqual({
      ...input,
      saveVersion: "1.7",
      domainSchemas: { currency: "1.1", inventory: "1.1" },
    });
  });

  it("refuses a non-object envelope (F5 material, §6.4)", () => {
    expect(() => step(null)).toThrow(/migrate_1_6_to_1_7/);
  });

  it("the settings and character steps move saveVersion alone", () => {
    const env = { saveVersion: "1.6", domainSchemas: {}, payload: { a: 1 } };
    for (const s of [migrate_settings_1_6_to_1_7, migrate_character_1_6_to_1_7]) {
      expect(s(env as unknown as SaveEnvelope<unknown>)).toEqual({ ...env, saveVersion: "1.7" });
    }
  });

  it("the 1.6 fixture migrates to the 1.7 golden payload", () => {
    expect(step(deepFreeze(clone(V16_ENVELOPE))).payload).toEqual(V17_PAYLOAD);
  });
});

describe("a 1.6 save holding upgraded items, through the real service (12 §16.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("loads at the current version with the new fields, writes back once, and reloads as a fixed point", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(save16().payload, { saveVersion: "1.6" }));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      expect(doc.inventory.items.map((i) => [i.uid, i.upgradeLevel, i.attempts, i.broken])).toEqual(
        [
          [1, 3, 3, false],
          [2, 0, 0, false],
        ],
      );
      expect(doc.inventory.quarantined[0]).toMatchObject({ uid: 3, attempts: 6, broken: false });
      expect(doc.inventory.mendingSigils).toBe(0);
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
