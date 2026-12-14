/**
 * `tests/save/schema/migration-step-1_2_to_1_3.test.ts` — the profile step of `12-save.md` §16.2
 * tested in isolation (§13.2): a literal 1.2 fixture in, a literal 1.3 expectation out, purity
 * asserted operationally, and the unknown-field rule of §6.4 at every level the step touches.
 * Also the two identity steps of the settings and character chains.
 */
import { describe, expect, it } from "vitest";

import {
  migrate_character_1_2_to_1_3,
  migrate_settings_1_2_to_1_3,
} from "@/services/save/migrations/identity-1_2_to_1_3";
import { migrate_1_3_to_1_4 } from "@/services/save/migrations/step-1_3_to_1_4";
import { migrate_1_2_to_1_3 } from "@/services/save/migrations/step-1_2_to_1_3";
import { migrate_1_6_to_1_7 } from "@/services/save/migrations/step-1_6_to_1_7";
import { migrate_1_8_to_1_9 } from "@/services/save/migrations/step-1_8_to_1_9";
import { migrate_1_9_to_1_10 } from "@/services/save/migrations/step-1_9_to_1_10";
import { migrate_1_10_to_1_11 } from "@/services/save/migrations/step-1_10_to_1_11";
import type { SaveEnvelope } from "@/services/save/types";
import { validateProfileDoc } from "@/services/save/validate";

import character11 from "@/services/save/__fixtures__/character_v1_1.json";
import v12 from "@/services/save/__fixtures__/profile_v1_2.json";
import v13 from "@/services/save/__fixtures__/profile_v1_3.json";
import settings11 from "@/services/save/__fixtures__/settings_v1_1.json";

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function step(record: unknown): SaveEnvelope<unknown> {
  return migrate_1_2_to_1_3(record as unknown as SaveEnvelope<unknown>);
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
  }
  return value;
}

describe("migrate_1_2_to_1_3 — the §16.2 profile step", () => {
  it("12 §16.2 (R-22.13): the 1.2 fixture maps to the 1.3 golden, field for field (integrity aside)", () => {
    const out = step(clone(v12)) as unknown as Record<string, unknown>;
    const golden = clone(v13) as unknown as Record<string, unknown>;
    expect({ ...out, integrity: null }).toEqual({ ...golden, integrity: null });
    expect(out["integrity"]).toEqual((clone(v12) as { integrity: unknown }).integrity);
  });

  it("12 §16.1: adds the default skillTrees (every class empty, nothing spent) and domainSchemas.skillTrees 1.0", () => {
    const out = step(clone(v12)) as unknown as {
      saveVersion: string;
      domainSchemas: Record<string, string>;
      payload: Record<string, unknown>;
    };
    expect(out.saveVersion).toBe("1.3");
    expect(out.payload["skillTrees"]).toEqual({
      byClass: {
        archer: { allocated: [], essenceSpent: 0 },
        mage: { allocated: [], essenceSpent: 0 },
        warrior: { allocated: [], essenceSpent: 0 },
      },
    });
    expect(out.domainSchemas["skillTrees"]).toBe("1.0");
  });

  it("12 §6.4: unknown fields and every 1.2 domain survive verbatim (envelope, payload, domainSchemas)", () => {
    const input = clone(v12) as unknown as Record<string, unknown>;
    input["futureEnvelopeKey"] = { a: [1, 2] };
    const payload = input["payload"] as Record<string, unknown>;
    payload["futureDomain"] = { keep: true };
    (input["domainSchemas"] as Record<string, unknown>)["futureDomain"] = "3.1";
    const out = step(input) as unknown as Record<string, unknown>;
    expect(out["futureEnvelopeKey"]).toEqual({ a: [1, 2] });
    const outPayload = out["payload"] as Record<string, unknown>;
    expect(outPayload["futureDomain"]).toEqual({ keep: true });
    expect((out["domainSchemas"] as Record<string, unknown>)["futureDomain"]).toBe("3.1");
    for (const key of Object.keys(payload)) expect(outPayload[key]).toEqual(payload[key]);
    expect(out["createdAt"]).toBe(input["createdAt"]);
    expect(out["domainSchemas"]).toMatchObject(input["domainSchemas"] as object);
  });

  it("§6.3.1 pure: the input is not mutated (also when frozen), and the same input gives the same output", () => {
    const frozen = deepFreeze(clone(v12)) as unknown as SaveEnvelope<unknown>;
    const first = migrate_1_2_to_1_3(frozen);
    const second = migrate_1_2_to_1_3(frozen);
    expect(first).toEqual(second);
    expect(frozen).toEqual(clone(v12));
    expect(first).not.toBe(frozen);
    expect(first.payload).not.toBe(frozen.payload);
  });

  it("§6.3.1 pure: no object is shared between runs (a caller mutating one output cannot reach the next)", () => {
    const a = step(clone(v12)) as unknown as {
      payload: { skillTrees: { byClass: { archer: { allocated: string[] } } } };
    };
    a.payload.skillTrees.byClass.archer.allocated.push("poisoned");
    const b = step(clone(v12)) as unknown as {
      payload: { skillTrees: { byClass: { archer: { allocated: string[] } } } };
    };
    expect(b.payload.skillTrees.byClass.archer.allocated).toEqual([]);
  });

  it("the step's output is at 1.3, and the 1.3 → 1.4 step then carries it to a document that validates clean", () => {
    const out = step(clone(v12));
    expect(out.saveVersion).toBe("1.3");
    const next = migrate_1_3_to_1_4(out);
    expect(next.saveVersion).toBe("1.4");
    // The 1.6 → 1.7, 1.8 → 1.9 and 1.9 → 1.10 and 1.10 → 1.11 steps add the upgrade-risk fields,
    // seal counts, glyph fields and mastery counts the current validator requires.
    const current = migrate_1_10_to_1_11(
      migrate_1_9_to_1_10(migrate_1_8_to_1_9(migrate_1_6_to_1_7(next))),
    );
    expect(validateProfileDoc(current.payload).status).toBe("ok");
  });

  it("§6.4 rejects where no honest result exists: a skillTrees already present on a 1.2 record throws", () => {
    const input = clone(v12) as unknown as { payload: Record<string, unknown> };
    input.payload["skillTrees"] = { byClass: {} };
    expect(() => step(input)).toThrow(/skillTrees/);
    delete input.payload["skillTrees"];
    expect(() => step(input)).not.toThrow();
  });

  it("§6.4 rejects a non-object domainSchemas rather than discarding it, and a non-object payload or envelope", () => {
    const badSchemas = clone(v12) as unknown as Record<string, unknown>;
    badSchemas["domainSchemas"] = "nope";
    expect(() => step(badSchemas)).toThrow(/domainSchemas/);
    const badPayload = clone(v12) as unknown as Record<string, unknown>;
    badPayload["payload"] = [];
    expect(() => step(badPayload)).toThrow(/payload/);
    expect(() => step(null)).toThrow(/envelope/);
  });

  it("a 1.2 record with no domainSchemas map (hand-built) gets a map holding skillTrees", () => {
    const input = clone(v12) as unknown as Record<string, unknown>;
    delete input["domainSchemas"];
    const out = step(input) as unknown as { domainSchemas: Record<string, string> };
    expect(out.domainSchemas).toEqual({ skillTrees: "1.0" });
  });
});

describe("the settings and character identity steps 1.2 → 1.3 — 12 §16.2", () => {
  const cases = [
    ["settings", migrate_settings_1_2_to_1_3, { ...clone(settings11), saveVersion: "1.2" }],
    ["character", migrate_character_1_2_to_1_3, { ...clone(character11), saveVersion: "1.2" }],
  ] as const;

  for (const [kind, migrate, fixture] of cases) {
    it(`${kind}: moves saveVersion alone; payload, domainSchemas and every other key are equal`, () => {
      const out = migrate(clone(fixture) as unknown as SaveEnvelope<unknown>) as unknown as Record<
        string,
        unknown
      >;
      expect(out["saveVersion"]).toBe("1.3");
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
      expect((frozen as unknown as Record<string, unknown>)["saveVersion"]).toBe("1.2");
    });

    it(`${kind}: a non-object input throws (F5 material)`, () => {
      expect(() => migrate(null as unknown as SaveEnvelope<unknown>)).toThrow(/envelope/);
    });
  }
});
