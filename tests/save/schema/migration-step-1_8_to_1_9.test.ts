/**
 * The `1.8 → 1.9` profile step (`12-save.md` §16.2, R-23.37): the inventory gains
 * `wardenSeals: 0` and `hardenedSeals: 0`; `domainSchemas.inventory` becomes `"1.3"`. Through the
 * real service, a 1.8 save loads at 1.9 with every other field equal, writes back once, and the
 * reload is a fixed point.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { migrate_1_8_to_1_9 } from "@/services/save/migrations/step-1_8_to_1_9";
import {
  migrate_character_1_8_to_1_9,
  migrate_settings_1_8_to_1_9,
} from "@/services/save/migrations/identity-1_8_to_1_9";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { SaveEnvelope } from "@/services/save/types";
import {
  V18_ENVELOPE,
  V19_ENVELOPE,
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

const step = (env: unknown) => migrate_1_8_to_1_9(env as SaveEnvelope<unknown>) as unknown as Env;

/** A 1.8 save holding sigils and materials, as that version wrote it: no seal counts. */
function save18(): Env {
  const env = clone(V18_ENVELOPE) as Env;
  const inventory = env.payload["inventory"] as Record<string, unknown>;
  inventory["mendingSigils"] = 3;
  inventory["materials"] = { ember_shard: 40, aether_core: 5 };
  return env;
}

describe("migrate_1_8_to_1_9 (12 §16.2, R-23.37)", () => {
  it("adds both seal counts at 0 and inventory schema 1.3, and moves nothing else", () => {
    const before = save18();
    const out = step(deepFreeze(clone(before)));
    expect(out.saveVersion).toBe("1.9");
    expect((out["domainSchemas"] as Record<string, string>)["inventory"]).toBe("1.3");
    expect(out.payload["inventory"]).toEqual({
      ...(before.payload["inventory"] as Record<string, unknown>),
      wardenSeals: 0,
      hardenedSeals: 0,
    });
    expect({ ...out.payload, inventory: null }).toEqual({ ...before.payload, inventory: null });
  });

  it("never overwrites a stored count, so the step on its own output changes nothing", () => {
    const once = step(deepFreeze(save18()));
    expect(step(deepFreeze(clone(once)))).toEqual(once);
    const preset = save18();
    (preset.payload["inventory"] as Record<string, unknown>)["hardenedSeals"] = 4;
    const out = step(deepFreeze(preset)).payload["inventory"] as Record<string, unknown>;
    expect([out["wardenSeals"], out["hardenedSeals"]]).toEqual([0, 4]);
  });

  it("a record without an inventory moves the versions only", () => {
    const bare = deepFreeze({
      saveVersion: "1.8",
      domainSchemas: { currency: "1.1" },
      payload: { currency: { essenceBalance: 5, goldBalance: 0 } },
    });
    expect(step(bare)).toEqual({
      ...bare,
      saveVersion: "1.9",
      domainSchemas: { currency: "1.1", inventory: "1.3" },
    });
  });

  it("refuses a non-object envelope (F5 material, §6.4)", () => {
    expect(() => step(null)).toThrow(/migrate_1_8_to_1_9/);
  });

  it("the settings and character steps move saveVersion alone", () => {
    const env = { saveVersion: "1.8", domainSchemas: {}, payload: { a: 1 } };
    for (const s of [migrate_settings_1_8_to_1_9, migrate_character_1_8_to_1_9]) {
      expect(s(env as unknown as SaveEnvelope<unknown>)).toEqual({ ...env, saveVersion: "1.9" });
    }
  });

  it("the 1.8 fixture migrates to the 1.9 golden", () => {
    const out = step(deepFreeze(clone(V18_ENVELOPE)));
    const golden = clone(V19_ENVELOPE) as Env;
    expect(out.payload).toEqual(golden.payload);
    expect(out["domainSchemas"]).toEqual(golden["domainSchemas"]);
  });
});

describe("a 1.8 save, through the real service (12 §16.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("loads at the current version with no seals and the sigils kept, writes back once, and reloads as a fixed point", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(save18().payload, { saveVersion: "1.8" }));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      expect([doc.inventory.wardenSeals, doc.inventory.hardenedSeals]).toEqual([0, 0]);
      expect(doc.inventory.mendingSigils).toBe(3);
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
