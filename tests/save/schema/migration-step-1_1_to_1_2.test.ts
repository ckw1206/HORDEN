/**
 * `tests/save/schema/migration-step-1_1_to_1_2.test.ts` — the profile step of `12-save.md` §16.2
 * tested in isolation (§13.2): a literal 1.1 fixture in, a literal expectation out, purity
 * asserted operationally, and the unknown-field rule of §6.4 asserted at every level the step
 * touches. Also the two identity steps of the settings and character chains.
 */
import { describe, expect, it } from "vitest";

import {
  migrate_character_1_1_to_1_2,
  migrate_settings_1_1_to_1_2,
} from "@/services/save/migrations/identity-1_1_to_1_2";
import { migrate_1_1_to_1_2 } from "@/services/save/migrations/step-1_1_to_1_2";
import type { SaveEnvelope } from "@/services/save/types";
import { validateProfileDoc } from "@/services/save/validate";

import character11 from "@/services/save/__fixtures__/character_v1_1.json";
import v11 from "@/services/save/__fixtures__/profile_v1_1.json";
import v12 from "@/services/save/__fixtures__/profile_v1_2.json";
import settings11 from "@/services/save/__fixtures__/settings_v1_1.json";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function step(record: unknown): SaveEnvelope<unknown> {
  return migrate_1_1_to_1_2(record as unknown as SaveEnvelope<unknown>);
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

describe("migrate_1_1_to_1_2 — the §16.2 profile step", () => {
  it("12 §16.2: the 1.1 fixture maps to the 1.2 golden, field for field (integrity aside)", () => {
    const out = step(clone(v11)) as unknown as Record<string, unknown>;
    const golden = clone(v12) as unknown as Record<string, unknown>;
    // `integrity` is the input's, carried: write-back recomputes it (§8.3).
    expect({ ...out, integrity: null }).toEqual({ ...golden, integrity: null });
    expect(out["integrity"]).toEqual((clone(v11) as { integrity: unknown }).integrity);
  });

  it("12 §16.2: adds goldBalance 0, the default inventory, and both domainSchemas entries", () => {
    const out = step(clone(v11)) as unknown as {
      saveVersion: string;
      domainSchemas: Record<string, string>;
      payload: Record<string, Record<string, unknown>>;
    };
    expect(out.saveVersion).toBe("1.2");
    expect(out.payload["currency"]).toEqual({ essenceBalance: 742, goldBalance: 0 });
    expect(out.payload["inventory"]).toEqual({
      nextItemUid: 1,
      items: [],
      equipped: { archer: {}, mage: {}, warrior: {} },
      materials: { ember_shard: 0, aether_core: 0 },
      quarantined: [],
    });
    expect(out.domainSchemas["currency"]).toBe("1.1");
    expect(out.domainSchemas["inventory"]).toBe("1.0");
  });

  it("12 §16.2: an existing currency.goldBalance is never overwritten with the default", () => {
    const input = clone(v11) as unknown as { payload: { currency: Record<string, unknown> } };
    input.payload.currency["goldBalance"] = 1234;
    const out = step(input) as unknown as { payload: { currency: Record<string, unknown> } };
    expect(out.payload.currency["goldBalance"]).toBe(1234);
  });

  it("12 §6.4: unknown fields survive verbatim at the envelope, payload, currency and domainSchemas levels", () => {
    const input = clone(v11) as unknown as Record<string, unknown>;
    input["futureEnvelopeKey"] = { a: [1, 2] };
    const payload = input["payload"] as Record<string, unknown>;
    payload["futureDomain"] = { keep: true };
    (payload["currency"] as Record<string, unknown>)["futureCurrency"] = 7;
    (input["domainSchemas"] as Record<string, unknown>)["futureDomain"] = "3.1";
    const out = step(input) as unknown as Record<string, unknown>;
    expect(out["futureEnvelopeKey"]).toEqual({ a: [1, 2] });
    const outPayload = out["payload"] as Record<string, unknown>;
    expect(outPayload["futureDomain"]).toEqual({ keep: true });
    expect((outPayload["currency"] as Record<string, unknown>)["futureCurrency"]).toBe(7);
    expect((out["domainSchemas"] as Record<string, unknown>)["futureDomain"]).toBe("3.1");
    // and the fields the step does not own are equal to the input's
    expect(outPayload["statistics"]).toEqual(payload["statistics"]);
    expect(outPayload["unlocks"]).toEqual(payload["unlocks"]);
    expect(out["createdAt"]).toBe(input["createdAt"]);
  });

  it("§6.3.1 pure: the input is not mutated (also when frozen), and the same input gives the same output", () => {
    const frozen = deepFreeze(clone(v11)) as unknown as SaveEnvelope<unknown>;
    const first = migrate_1_1_to_1_2(frozen);
    const second = migrate_1_1_to_1_2(frozen);
    expect(first).toEqual(second);
    expect(frozen).toEqual(clone(v11)); // no mutation
    expect(first).not.toBe(frozen);
    expect(first.payload).not.toBe(frozen.payload);
  });

  it("§6.3.1 pure: no object is shared between runs (a caller mutating one output cannot reach the next)", () => {
    const a = step(clone(v11)) as unknown as { payload: { inventory: { items: unknown[] } } };
    a.payload.inventory.items.push({ poisoned: true });
    const b = step(clone(v11)) as unknown as { payload: { inventory: { items: unknown[] } } };
    expect(b.payload.inventory.items).toEqual([]);
  });

  it("idempotent through the loader's rule: the step's output is at 1.2 and the validator repairs only the 1.3 domain, the 1.7 sigil and 1.9 seal counts the 1.10 glyph fields and the 1.11 mastery counts it lacks", () => {
    const out = step(clone(v11));
    const validated = validateProfileDoc(out.payload);
    expect(validated.status).toBe("repaired");
    if (validated.status === "repaired") {
      // The 1.3 domain, the 1.7 sigil and 1.9 seal counts the 1.10 glyph fields and the 1.11 mastery counts the later steps add.
      expect(validated.repairs.map((r) => r.path).sort()).toEqual([
        "inventory.glyphs",
        "inventory.hardenedSeals",
        "inventory.ink",
        "inventory.mastery",
        "inventory.mendingSigils",
        "inventory.nextGlyphUid",
        "inventory.wardenSeals",
        "skillTrees",
      ]);
    }
    expect(out.saveVersion).toBe("1.2");
  });

  it("a currency that is missing or not an object is left for the validator, which fills the default", () => {
    for (const currency of [undefined, 42, "x"]) {
      const input = clone(v11) as unknown as { payload: Record<string, unknown> };
      if (currency === undefined) delete input.payload["currency"];
      else input.payload["currency"] = currency;
      const out = step(input) as unknown as { payload: Record<string, unknown> };
      expect(out.payload["currency"]).toBe(currency); // not invented here
      const validated = validateProfileDoc(out.payload);
      expect(validated.status).toBe("repaired");
      if (validated.status !== "reject") {
        expect(validated.value.currency.goldBalance).toBe(0);
      }
    }
  });

  it("§6.4 rejects where no honest result exists: an inventory already present on a 1.1 record throws", () => {
    const input = clone(v11) as unknown as { payload: Record<string, unknown> };
    input.payload["inventory"] = { items: [{ uid: 1 }] };
    expect(() => step(input)).toThrow(/inventory/);
    // control, the other direction: without it the same record migrates
    delete input.payload["inventory"];
    expect(() => step(input)).not.toThrow();
  });

  it("§6.4 rejects a non-object domainSchemas rather than discarding it, and a non-object payload or envelope", () => {
    const badSchemas = clone(v11) as unknown as Record<string, unknown>;
    badSchemas["domainSchemas"] = "nope";
    expect(() => step(badSchemas)).toThrow(/domainSchemas/);
    const badPayload = clone(v11) as unknown as Record<string, unknown>;
    badPayload["payload"] = [];
    expect(() => step(badPayload)).toThrow(/payload/);
    expect(() => step(null)).toThrow(/envelope/);
  });

  it("a 1.1 record with no domainSchemas map (a hand-built one) gets the full seven-domain map", () => {
    const input = clone(v11) as unknown as Record<string, unknown>;
    delete input["domainSchemas"];
    const out = step(input) as unknown as { domainSchemas: Record<string, string> };
    expect(out.domainSchemas).toEqual((clone(v12) as { domainSchemas: unknown }).domainSchemas);
  });
});

describe("the settings and character identity steps — 12 §16.2", () => {
  const cases = [
    ["settings", migrate_settings_1_1_to_1_2, settings11],
    ["character", migrate_character_1_1_to_1_2, character11],
  ] as const;

  for (const [kind, migrate, fixture] of cases) {
    it(`${kind}: moves saveVersion alone; payload, domainSchemas and every other key are equal`, () => {
      const input = clone(fixture) as unknown as SaveEnvelope<unknown>;
      const out = migrate(input) as unknown as Record<string, unknown>;
      expect(out["saveVersion"]).toBe("1.2");
      expect({ ...out, saveVersion: null }).toEqual({
        ...(clone(fixture) as unknown as Record<string, unknown>),
        saveVersion: null,
      });
    });

    it(`${kind}: unknown fields survive and the input is not mutated`, () => {
      const input = clone(fixture) as unknown as Record<string, unknown>;
      input["futureEnvelopeKey"] = 1;
      (input["payload"] as Record<string, unknown>)["futureField"] = [1];
      const frozen = deepFreeze(input) as unknown as SaveEnvelope<unknown>;
      const out = migrate(frozen) as unknown as Record<string, unknown>;
      expect(out["futureEnvelopeKey"]).toBe(1);
      expect((out["payload"] as Record<string, unknown>)["futureField"]).toEqual([1]);
      expect((frozen as unknown as Record<string, unknown>)["saveVersion"]).toBe("1.1");
    });

    it(`${kind}: a non-object input throws (F5 material)`, () => {
      expect(() => migrate(null as unknown as SaveEnvelope<unknown>)).toThrow(/envelope/);
    });
  }
});
