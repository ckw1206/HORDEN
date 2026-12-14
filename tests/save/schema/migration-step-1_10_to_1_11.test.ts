/**
 * The `1.10 → 1.11` profile step (`12-save.md` §16.2, R-23.43): the inventory gains `mastery: {}`;
 * `domainSchemas.inventory` becomes `"1.5"`. Through the real service, a 1.10 save loads at 1.11
 * with every other field equal, writes back once, and the reload is a fixed point.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { migrate_1_10_to_1_11 } from "@/services/save/migrations/step-1_10_to_1_11";
import {
  migrate_character_1_10_to_1_11,
  migrate_settings_1_10_to_1_11,
} from "@/services/save/migrations/identity-1_10_to_1_11";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { SaveEnvelope } from "@/services/save/types";
import {
  V110_ENVELOPE,
  V111_ENVELOPE,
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

const step = (env: unknown) => migrate_1_10_to_1_11(env as SaveEnvelope<unknown>) as unknown as Env;

/** A 1.10 save holding ink and seals, as that version wrote it: no mastery counts. */
function save110(): Env {
  const env = clone(V110_ENVELOPE) as Env;
  const inventory = env.payload["inventory"] as Record<string, unknown>;
  inventory["ink"] = 4;
  inventory["wardenSeals"] = 7;
  return env;
}

describe("migrate_1_10_to_1_11 (12 §16.2, R-23.43)", () => {
  it("R-23.43: adds empty mastery counts and inventory schema 1.5, and moves nothing else", () => {
    const before = save110();
    const out = step(deepFreeze(clone(before)));
    expect(out.saveVersion).toBe("1.11");
    expect((out["domainSchemas"] as Record<string, string>)["inventory"]).toBe("1.5");
    expect(out.payload["inventory"]).toEqual({
      ...(before.payload["inventory"] as Record<string, unknown>),
      mastery: {},
    });
    expect({ ...out.payload, inventory: null }).toEqual({ ...before.payload, inventory: null });
  });

  it("R-23.43: never overwrites a stored field, so the step on its own output changes nothing", () => {
    const once = step(deepFreeze(save110()));
    expect(step(deepFreeze(clone(once)))).toEqual(once);
    const preset = save110();
    (preset.payload["inventory"] as Record<string, unknown>)["mastery"] = { windthread_longbow: 3 };
    const out = step(deepFreeze(preset)).payload["inventory"] as Record<string, unknown>;
    expect(out["mastery"]).toEqual({ windthread_longbow: 3 });
  });

  it("a record without an inventory moves the versions only", () => {
    const bare = deepFreeze({
      saveVersion: "1.10",
      domainSchemas: { currency: "1.1" },
      payload: { currency: { essenceBalance: 5, goldBalance: 0 } },
    });
    expect(step(bare)).toEqual({
      ...bare,
      saveVersion: "1.11",
      domainSchemas: { currency: "1.1", inventory: "1.5" },
    });
  });

  it("refuses a non-object envelope (F5 material, §6.4)", () => {
    expect(() => step(null)).toThrow(/migrate_1_10_to_1_11/);
  });

  it("the settings and character steps move saveVersion alone", () => {
    const env = { saveVersion: "1.10", domainSchemas: {}, payload: { a: 1 } };
    for (const s of [migrate_settings_1_10_to_1_11, migrate_character_1_10_to_1_11]) {
      expect(s(env as unknown as SaveEnvelope<unknown>)).toEqual({ ...env, saveVersion: "1.11" });
    }
  });

  it("the 1.10 fixture migrates to the 1.11 golden", () => {
    const out = step(deepFreeze(clone(V110_ENVELOPE)));
    const golden = clone(V111_ENVELOPE) as Env;
    expect(out.payload).toEqual(golden.payload);
    expect(out["domainSchemas"]).toEqual(golden["domainSchemas"]);
  });
});

describe("a 1.10 save, through the real service (12 §16.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-23.43: loads at 1.11 with no mastery and the ink kept, writes back once, and reloads as a fixed point", async () => {
    await plant(
      "profile",
      SAVE_LOCAL_KEY,
      envelopeText(save110().payload, { saveVersion: "1.10" }),
    );
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      expect(doc.inventory.mastery).toEqual({});
      expect([doc.inventory.ink, doc.inventory.wardenSeals]).toEqual([4, 7]);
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
