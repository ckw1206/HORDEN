/**
 * The `1.3 → 1.4` profile step (`12-save.md` §16.2, R-22.4, R-22.13): every class tree is reset
 * with a full Essence refund and the rank-map shape. Pure, total over 1.3, rejecting where no
 * honest result exists. A real old save is carried through the whole chain and the service.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { canonicalPayload } from "@/services/save/canonical";
import { fnv1a64Hex } from "@/services/save/integrity";
import { migrate_1_3_to_1_4 } from "@/services/save/migrations/step-1_3_to_1_4";
import { migrate_1_6_to_1_7 } from "@/services/save/migrations/step-1_6_to_1_7";
import { migrate_1_8_to_1_9 } from "@/services/save/migrations/step-1_8_to_1_9";
import { migrate_1_9_to_1_10 } from "@/services/save/migrations/step-1_9_to_1_10";
import { migrate_1_10_to_1_11 } from "@/services/save/migrations/step-1_10_to_1_11";
import {
  migrate_character_1_3_to_1_4,
  migrate_settings_1_3_to_1_4,
} from "@/services/save/migrations/identity-1_3_to_1_4";
import type { SaveEnvelope } from "@/services/save/types";
import { validateProfileDoc } from "@/services/save/validate";
import {
  V13_ENVELOPE,
  V14_ENVELOPE,
  clone,
  deepFreeze,
  freshIndexedDb,
  envelopeText,
  plant,
  quietService,
} from "../service/env";
import { SAVE_LOCAL_KEY } from "@/services/save/storage";

type Env = { payload: Record<string, unknown> } & Record<string, unknown>;

/** The 1.3 golden with trees an old player could hold: ids of the retired trees and their spend. */
function oldSave(): SaveEnvelope<unknown> {
  const env = clone(V13_ENVELOPE) as unknown as Env;
  const trees = env.payload["skillTrees"] as { byClass: Record<string, unknown> };
  trees.byClass["archer"] = {
    allocated: ["archer_quickdraw_b1", "archer_quickdraw_b2"],
    essenceSpent: 70,
  };
  trees.byClass["warrior"] = { allocated: ["warrior_wildfury_b1"], essenceSpent: 30 };
  return env as unknown as SaveEnvelope<unknown>;
}

describe("migrate_1_3_to_1_4 (12 §16.2)", () => {
  it("R-22.4: refunds every class's essenceSpent in full and clears the trees to the rank map", () => {
    const out = migrate_1_3_to_1_4(oldSave()) as unknown as Env;
    const payload = out.payload as {
      currency: { essenceBalance: number };
      skillTrees: { byClass: Record<string, { allocated: unknown; essenceSpent: number }> };
    };
    expect(payload.currency.essenceBalance).toBe(742 + 70 + 30);
    for (const classId of ["archer", "mage", "warrior"]) {
      expect(payload.skillTrees.byClass[classId]).toEqual({ allocated: {}, essenceSpent: 0 });
    }
    expect(out["saveVersion"]).toBe("1.4");
    expect((out["domainSchemas"] as Record<string, string>)["skillTrees"]).toBe("1.1");
  });

  it("§16.3: carries a class entry with no tree over unchanged and refunds nothing for it", () => {
    const env = clone(V13_ENVELOPE) as unknown as Env;
    (env.payload["skillTrees"] as { byClass: Record<string, unknown> }).byClass["druid"] = { x: 1 };
    const balance = (env.payload["currency"] as { essenceBalance: number }).essenceBalance;
    const out = migrate_1_3_to_1_4(env as unknown as SaveEnvelope<unknown>) as unknown as Env;
    const payload = out.payload as {
      currency: { essenceBalance: number };
      skillTrees: { byClass: Record<string, unknown> };
    };
    expect(payload.skillTrees.byClass["druid"]).toEqual({ x: 1 });
    expect(payload.currency.essenceBalance).toBe(balance);
    expect(out["saveVersion"]).toBe("1.4");
  });

  it("keeps every other payload and envelope key byte-equal and does not mutate its input", () => {
    const input = deepFreeze(oldSave());
    const out = migrate_1_3_to_1_4(input) as unknown as Env;
    const before = input as unknown as Env;
    for (const key of Object.keys(before.payload)) {
      if (key === "skillTrees" || key === "currency") continue;
      expect(out.payload[key]).toEqual(before.payload[key]);
    }
    expect((out.payload["currency"] as { goldBalance: number }).goldBalance).toBe(
      (before.payload["currency"] as { goldBalance: number }).goldBalance,
    );
    expect(out["contentVersion"]).toBe(before["contentVersion"]);
    expect(out["createdAt"]).toBe(before["createdAt"]);
  });

  it("an empty 1.3 tree migrates to the 1.4 golden payload (the committed fixture pair)", () => {
    const out = migrate_1_3_to_1_4(
      clone(V13_ENVELOPE) as unknown as SaveEnvelope<unknown>,
    ) as unknown as Env;
    expect(out.payload).toEqual((V14_ENVELOPE as unknown as Env).payload);
    expect(fnv1a64Hex(canonicalPayload(out.payload))).toBe(
      ((V14_ENVELOPE as unknown as Env)["integrity"] as { value: string }).value,
    );
  });

  it("the output validates clean once the 1.6 → 1.7, 1.8 → 1.9 and 1.9 → 1.10 and 1.10 → 1.11 steps add the upgrade-risk fields, seal counts, glyph fields and mastery counts", () => {
    const out = migrate_1_10_to_1_11(
      migrate_1_9_to_1_10(migrate_1_8_to_1_9(migrate_1_6_to_1_7(migrate_1_3_to_1_4(oldSave())))),
    ) as unknown as Env;
    expect(validateProfileDoc(out.payload).status).toBe("ok");
  });

  it("§6.4 rejects where no honest result exists", () => {
    const base = oldSave() as unknown as Env;
    const bad = (mutate: (e: Env) => void): Env => {
      const e = clone(base) as Env;
      mutate(e);
      return e;
    };
    const step = (e: Env) => migrate_1_3_to_1_4(e as unknown as SaveEnvelope<unknown>);
    expect(() => step(bad((e) => ((e as Record<string, unknown>)["payload"] = 7)))).toThrow(
      /payload/,
    );
    expect(() => step(bad((e) => delete e.payload["skillTrees"]))).toThrow(/skillTrees/);
    expect(() => step(bad((e) => (e.payload["currency"] = { essenceBalance: "x" })))).toThrow(
      /essenceBalance/,
    );
    expect(() =>
      step(
        bad((e) => {
          const t = e.payload["skillTrees"] as { byClass: Record<string, { allocated: unknown }> };
          t.byClass["archer"]!.allocated = {};
        }),
      ),
    ).toThrow(/not a list/);
    expect(() =>
      step(
        bad((e) => {
          const t = e.payload["skillTrees"] as {
            byClass: Record<string, { essenceSpent: unknown }>;
          };
          t.byClass["archer"]!.essenceSpent = -1;
        }),
      ),
    ).toThrow(/essenceSpent/);
    expect(() => step(bad((e) => (e["domainSchemas"] = 7)))).toThrow(/domainSchemas/);
  });

  it("the settings and character steps move saveVersion alone", () => {
    for (const step of [migrate_settings_1_3_to_1_4, migrate_character_1_3_to_1_4]) {
      const input = { saveVersion: "1.3", payload: { a: 1 }, domainSchemas: { x: "1.0" } };
      expect(step(input as unknown as SaveEnvelope<unknown>)).toEqual({
        ...input,
        saveVersion: "1.4",
      });
    }
  });
});

describe("an old 1.3 save through the real service (round trip, refund amount)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("loads at 1.4 with the Essence refunded, the trees empty, and a reload is a fixed point", async () => {
    const old = oldSave() as unknown as Env;
    old["integrity"] = {
      algo: "fnv1a64",
      value: fnv1a64Hex(canonicalPayload(old.payload)),
    };
    await plant("profile", SAVE_LOCAL_KEY, JSON.stringify(old));
    const first = await quietService().load();
    expect(first.load.class).toBe("migrated");
    expect(first.doc.currency.essenceBalance).toBe(742 + 70 + 30);
    expect(first.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
    expect(first.doc.skillTrees.byClass.warrior).toEqual({ allocated: {}, essenceSpent: 0 });
    const second = await quietService().load();
    expect(second.load.class).toBe("loaded");
    expect(second.doc).toEqual(first.doc);
  });

  it("a 1.4 record with the old list shape is repaired by the loader with the same refund (the validator's net)", async () => {
    const doc = clone((V14_ENVELOPE as unknown as Env).payload) as Record<string, unknown>;
    (doc["skillTrees"] as { byClass: Record<string, unknown> }).byClass["archer"] = {
      allocated: ["archer_quickdraw_b1"],
      essenceSpent: 30,
    };
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(doc));
    const out = await quietService().load();
    expect(out.doc.skillTrees.byClass.archer).toEqual({ allocated: {}, essenceSpent: 0 });
    expect(out.doc.currency.essenceBalance).toBe(742 + 30);
  });
});
