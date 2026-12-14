/**
 * The `1.9 → 1.10` profile step (`12-save.md` §16.2, R-23.40, R-23.41): the inventory gains
 * `nextGlyphUid: 1`, `glyphs: []` and `ink: 0`; `domainSchemas.inventory` becomes `"1.4"`. Through
 * the real service, a 1.9 save loads at 1.10 with every other field equal, writes back once, and
 * the reload is a fixed point.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { migrate_1_9_to_1_10 } from "@/services/save/migrations/step-1_9_to_1_10";
import {
  migrate_character_1_9_to_1_10,
  migrate_settings_1_9_to_1_10,
} from "@/services/save/migrations/identity-1_9_to_1_10";
import { parseEnvelope } from "@/services/save/envelope";
import { SAVE_LOCAL_KEY, readRaw } from "@/services/save/storage";
import type { SaveEnvelope } from "@/services/save/types";
import {
  V19_ENVELOPE,
  V110_ENVELOPE,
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

const step = (env: unknown) => migrate_1_9_to_1_10(env as SaveEnvelope<unknown>) as unknown as Env;

/** A 1.9 save holding seals and sigils, as that version wrote it: no glyph fields. */
function save19(): Env {
  const env = clone(V19_ENVELOPE) as Env;
  const inventory = env.payload["inventory"] as Record<string, unknown>;
  inventory["mendingSigils"] = 3;
  inventory["wardenSeals"] = 7;
  return env;
}

describe("migrate_1_9_to_1_10 (12 §16.2, R-23.40, R-23.41)", () => {
  it("R-23.40: adds the glyph list, its next uid and ink, and inventory schema 1.4, and moves nothing else", () => {
    const before = save19();
    const out = step(deepFreeze(clone(before)));
    expect(out.saveVersion).toBe("1.10");
    expect((out["domainSchemas"] as Record<string, string>)["inventory"]).toBe("1.4");
    expect(out.payload["inventory"]).toEqual({
      ...(before.payload["inventory"] as Record<string, unknown>),
      nextGlyphUid: 1,
      glyphs: [],
      ink: 0,
    });
    expect({ ...out.payload, inventory: null }).toEqual({ ...before.payload, inventory: null });
  });

  it("R-23.41: never overwrites a stored field, so the step on its own output changes nothing", () => {
    const once = step(deepFreeze(save19()));
    expect(step(deepFreeze(clone(once)))).toEqual(once);
    const preset = save19();
    (preset.payload["inventory"] as Record<string, unknown>)["ink"] = 4;
    const out = step(deepFreeze(preset)).payload["inventory"] as Record<string, unknown>;
    expect([out["ink"], out["nextGlyphUid"]]).toEqual([4, 1]);
  });

  it("a record without an inventory moves the versions only", () => {
    const bare = deepFreeze({
      saveVersion: "1.9",
      domainSchemas: { currency: "1.1" },
      payload: { currency: { essenceBalance: 5, goldBalance: 0 } },
    });
    expect(step(bare)).toEqual({
      ...bare,
      saveVersion: "1.10",
      domainSchemas: { currency: "1.1", inventory: "1.4" },
    });
  });

  it("refuses a non-object envelope (F5 material, §6.4)", () => {
    expect(() => step(null)).toThrow(/migrate_1_9_to_1_10/);
  });

  it("the settings and character steps move saveVersion alone", () => {
    const env = { saveVersion: "1.9", domainSchemas: {}, payload: { a: 1 } };
    for (const s of [migrate_settings_1_9_to_1_10, migrate_character_1_9_to_1_10]) {
      expect(s(env as unknown as SaveEnvelope<unknown>)).toEqual({ ...env, saveVersion: "1.10" });
    }
  });

  it("the 1.9 fixture migrates to the 1.10 golden", () => {
    const out = step(deepFreeze(clone(V19_ENVELOPE)));
    const golden = clone(V110_ENVELOPE) as Env;
    expect(out.payload).toEqual(golden.payload);
    expect(out["domainSchemas"]).toEqual(golden["domainSchemas"]);
  });
});

describe("a 1.9 save, through the real service (12 §16.2)", () => {
  beforeEach(() => {
    freshIndexedDb();
  });

  it("R-23.40: loads at the current version with no glyphs and the seals kept, writes back once, and reloads as a fixed point", async () => {
    await plant("profile", SAVE_LOCAL_KEY, envelopeText(save19().payload, { saveVersion: "1.9" }));
    const spy = installWriteSpy();
    try {
      const { doc, load } = await quietService().load();
      expect(load.class).toBe("migrated");
      expect([doc.inventory.glyphs, doc.inventory.ink, doc.inventory.nextGlyphUid]).toEqual([
        [],
        0,
        1,
      ]);
      expect([doc.inventory.wardenSeals, doc.inventory.mendingSigils]).toEqual([7, 3]);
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
