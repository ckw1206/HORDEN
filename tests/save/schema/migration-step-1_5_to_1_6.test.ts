/**
 * The `1.5 → 1.6` profile step (`12-save.md` §16.2, R-15.15, D-576): the retired D2 domain
 * (`payload.metaUpgrades`) and its `domainSchemas` entry are dropped with no Essence refund. A
 * record without D2 moves only `saveVersion`. Through the real service, a 1.5 save holding upgrade
 * levels loads at the current version with no D2 and the same balance, writes back once, and the
 * reload is a fixed point.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { migrate_1_5_to_1_6 } from "@/services/save/migrations/step-1_5_to_1_6";
import {
  migrate_character_1_5_to_1_6,
  migrate_settings_1_5_to_1_6,
} from "@/services/save/migrations/identity-1_5_to_1_6";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { SaveEnvelope } from "@/services/save/types";
import {
  V15_ENVELOPE,
  V16_PAYLOAD,
  V110_PAYLOAD,
  clone,
  deepFreeze,
  drainWriteQueue,
  freshIndexedDb,
  installWriteSpy,
  plant,
  quietService,
} from "../service/env";

type Env = Record<string, unknown> & { payload: Record<string, unknown> };

const step = (env: unknown) => migrate_1_5_to_1_6(env as SaveEnvelope<unknown>) as unknown as Env;

describe("migrate_1_5_to_1_6 (12 §16.2, R-15.15)", () => {
  it("drops D2 and its domainSchemas entry and leaves the Essence balance unchanged (literal 1.5 to 1.6)", () => {
    const before = {
      saveVersion: "1.5",
      domainSchemas: { currency: "1.1", metaUpgrades: "1.0", skillTrees: "1.1" },
      contentVersion: "c7a1f0e2",
      payload: {
        currency: { essenceBalance: 742, goldBalance: 9 },
        metaUpgrades: { levels: { vitality: 3, power: 2, agility: 0, precision: 1, recovery: 0 } },
        skillTrees: { byClass: { archer: { allocated: {}, essenceSpent: 0 } } },
      },
    };
    const after = {
      saveVersion: "1.6",
      domainSchemas: { currency: "1.1", skillTrees: "1.1" },
      contentVersion: "c7a1f0e2",
      payload: {
        currency: { essenceBalance: 742, goldBalance: 9 },
        skillTrees: { byClass: { archer: { allocated: {}, essenceSpent: 0 } } },
      },
    };
    expect(step(deepFreeze(clone(before)))).toEqual(after);
  });

  it("a record without D2 moves saveVersion alone", () => {
    const input = deepFreeze({
      saveVersion: "1.5",
      domainSchemas: { currency: "1.1" },
      payload: { currency: { essenceBalance: 5, goldBalance: 0 } },
    });
    expect(step(input)).toEqual({ ...input, saveVersion: "1.6" });
  });

  it("is idempotent: running the step on its own output changes nothing", () => {
    const once = step(deepFreeze(clone(V15_ENVELOPE)));
    expect(step(deepFreeze(clone(once)))).toEqual(once);
  });

  it("the 1.5 fixture migrates to the 1.6 golden payload", () => {
    const out = step(deepFreeze(clone(V15_ENVELOPE)));
    expect(out.payload).toEqual(V16_PAYLOAD);
    expect(out.payload).not.toHaveProperty("metaUpgrades");
    expect(out["domainSchemas"]).not.toHaveProperty("metaUpgrades");
  });

  it("refuses a non-object envelope (F5 material, §6.4)", () => {
    expect(() => step(null)).toThrow(/migrate_1_5_to_1_6/);
  });

  it("the settings and character steps move saveVersion alone", () => {
    const env = { saveVersion: "1.5", domainSchemas: {}, payload: { a: 1 } };
    for (const s of [migrate_settings_1_5_to_1_6, migrate_character_1_5_to_1_6]) {
      expect(s(env as unknown as SaveEnvelope<unknown>)).toEqual({ ...env, saveVersion: "1.6" });
    }
  });
});

describe("a 1.5 save holding upgrade levels, through the real service (R-15.15)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("loads with no D2 and the same Essence, writes back once without the D2 domainSchemas entry, and reloads as a fixed point", async () => {
    const v15 = clone(V15_ENVELOPE) as Env;
    const levels = (v15.payload["metaUpgrades"] as { levels: Record<string, number> }).levels;
    expect(Object.values(levels).some((level) => level > 0)).toBe(true); // control: D2 held levels
    const essence = (v15.payload["currency"] as { essenceBalance: number }).essenceBalance;
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(v15));

    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      expect(doc).not.toHaveProperty("metaUpgrades");
      expect(doc.currency.essenceBalance).toBe(essence);
      expect(doc).toEqual(V110_PAYLOAD);
      await drainWriteQueue();
      expect(spy.putsTo("profile")).toBe(1);
    } finally {
      spy.restore();
    }

    const stored = parseEnvelope<Record<string, unknown>>(
      (await readRaw("profile", SAVE_LOCAL_KEY)) as string,
    );
    if (!stored.ok) throw new Error("the written record must parse");
    expect(stored.envelope.saveVersion).toBe("1.10");
    expect(stored.envelope.payload).not.toHaveProperty("metaUpgrades");
    expect(stored.envelope.domainSchemas).not.toHaveProperty("metaUpgrades");

    const again = await quietService().load();
    expect(again.load.class).toBe("loaded");
    expect(again.doc).toEqual(V110_PAYLOAD);
  });
});
