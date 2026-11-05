/**
 * `tests/save/format/envelope.test.ts` — structural construct + parse of
 * `12-save.md` §4 (`12-save.md:355-369`).
 *
 * Fresh expectations only: every assertion cites a line of `12-save.md` read
 * for this task. Both directions per AGENTS §6 — legal records must parse /
 * construct, illegal records must fail, and the controls are built so a
 * correct and a buggy implementation cannot produce the same output.
 *
 * Not asserted here (deliberately): any canonical-encoding byte string and
 * any payload→hash equality — byte-level determinism of the payload belongs
 * to `canonical.test.ts` (the encoding was RULED 2026-11-04 as RFC 8785 /
 * JCS and is proven there; §4.2 `12-save.md:381`). The `integrity.value`
 * fixture below is a real FNV-1a-64 hex digest of a stand-in ASCII string so
 * the SHAPE is genuine; nothing claims that string is the canonical payload,
 * and parse never checks hashes anyway (§7.1 step 2, `12-save.md:826`).
 */

import { describe, expect, it } from "vitest";

import { defaultProfile } from "@/services/save/defaults";
import {
  constructEnvelope,
  parseEnvelope,
  type EnvelopeInit,
  type EnvelopeParseOutcome,
  type ParsedEnvelope,
} from "@/services/save/envelope";
import { fnv1a64Hex } from "@/services/save/integrity";
import type { ProfileDoc, SaveEnvelope } from "@/services/save/types";

/* ------------------------------------------------------------------ *
 * fixtures                                                            *
 * ------------------------------------------------------------------ */

/** §4.3 profile example's envelope meta (`12-save.md:396-404`) minus the
 * illustrative `integrity` hex, replaced with a REAL fnv1a64Hex render of a
 * stand-in ASCII string (see the file header). */
const REAL_HEX_16 = fnv1a64Hex(
  Uint8Array.from([..."horden-save-format-fixture"].map((c) => c.charCodeAt(0))),
);

function validInit(): EnvelopeInit<ProfileDoc> {
  return {
    saveVersion: "1.0", // §4.3 example profile (`12-save.md:396`)
    domainSchemas: {
      currency: "1.0",
      metaUpgrades: "1.0",
      unlocks: "1.0",
      statistics: "1.0",
      progress: "1.0",
      achievements: "1.0",
    }, // §4.3 (`12-save.md:397-400`): profile-only map, no `characters` key
    contentVersion: "c7a1f0e2", // reference string, format owned by 11 (§6.1 :612)
    createdAt: 1793000000000, // §4.3 (`12-save.md:402`)
    updatedAt: 1793040000000, // §4.3 (`12-save.md:403`)
    integrity: { algo: "fnv1a64", value: REAL_HEX_16 },
    payload: defaultProfile(),
  };
}

function expectThrowsFor(init: unknown, path: string): void {
  let caught: unknown = null;
  try {
    constructEnvelope(init as EnvelopeInit<ProfileDoc>);
  } catch (error) {
    caught = error;
  }
  expect(caught, `construct must fail loudly for "${path}"`).toBeInstanceOf(Error);
  expect((caught as Error).message).toContain(path);
}

/* ------------------------------------------------------------------ *
 * 1. construct — legal input passes                                   *
 * ------------------------------------------------------------------ */

describe("constructEnvelope — legal current-shape records", () => {
  it("builds the seven declared fields of §4 (12-save.md:357-368) and nothing else", () => {
    const envelope = constructEnvelope(validInit());
    expect(Object.keys(envelope).sort()).toEqual([
      "contentVersion",
      "createdAt",
      "domainSchemas",
      "integrity",
      "payload",
      "saveVersion",
      "updatedAt",
    ]);
    expect(envelope).toEqual({ ...validInit() });
  });

  it("copies only declared envelope fields — an extra key cannot reach the write (§7.4 :867, §5.2 :518)", () => {
    const polluted = { ...validInit(), futureEnvelopeField: "from a newer build" };
    const envelope = constructEnvelope(polluted as EnvelopeInit<ProfileDoc>);
    expect("futureEnvelopeField" in envelope).toBe(false);
  });

  it("accepts canonical major.minor stamps — the legal axis of the §8 ruling", () => {
    // REV-03 made the BUILD side stricter (`/^(0|[1-9]\d*)\.(0|[1-9]\d*)$/`),
    // so the legal axis must be re-pinned: a lone `0` is canonical (it is not
    // a leading zero), multi-digit components are canonical, and both fields
    // that carry a stamp accept them.
    expect(constructEnvelope({ ...validInit(), saveVersion: "0.0" }).saveVersion).toBe("0.0");
    expect(constructEnvelope({ ...validInit(), saveVersion: "10.20" }).saveVersion).toBe("10.20");
    expect(
      constructEnvelope({ ...validInit(), domainSchemas: { currency: "0.1" } }).domainSchemas,
    ).toEqual({ currency: "0.1" });
    // The supplement's legal edge (task-10): the largest SAFE integer in BOTH
    // components still constructs, in both fields — the rule is safe-integer,
    // not size. Control first: the template really spells the digits (no
    // exponent form), so the guard sees what this test says it sends.
    const edge = `${Number.MAX_SAFE_INTEGER}.${Number.MAX_SAFE_INTEGER}`;
    expect(edge).toBe("9007199254740991.9007199254740991");
    expect(constructEnvelope({ ...validInit(), saveVersion: edge }).saveVersion).toBe(edge);
    expect(
      constructEnvelope({ ...validInit(), domainSchemas: { currency: edge } }).domainSchemas,
    ).toEqual({ currency: edge });
  });
});

/* ------------------------------------------------------------------ *
 * 2. construct — illegal input fails, naming the field (§7.5 :889)    *
 * ------------------------------------------------------------------ */

describe("constructEnvelope — every declared field rejects illegal shapes", () => {
  const cases: ReadonlyArray<[path: string, patch: Record<string, unknown>]> = [
    // saveVersion — "major.minor": two non-negative integers and a dot (§6.1 :616)
    ["saveVersion", { saveVersion: "1" }],
    ["saveVersion", { saveVersion: "1.0.0" }],
    ["saveVersion", { saveVersion: "v1.0" }],
    ["saveVersion", { saveVersion: "" }],
    ["saveVersion", { saveVersion: "1.x" }],
    ["saveVersion", { saveVersion: " 1.0" }],
    ["saveVersion", { saveVersion: 1.0 }], // the number, not the string
    // saveVersion/§6.1 :616 in CANONICAL digit form — the coordinator's §8
    // ruling (2026-11-05). The chain walks `entry.from`/`to` by STRING
    // equality (migrations/index.ts:155) while compareSaveVersions is numeric
    // (:87-98), so a padded stamp authored here would make the build's own
    // save a chain gap → F5 refuse-and-start-fresh.
    ["saveVersion", { saveVersion: "01.0" }],
    ["saveVersion", { saveVersion: "0.01" }],
    ["saveVersion", { saveVersion: "00.0" }],
    ["saveVersion", { saveVersion: ".5" }],
    ["domainSchemas.currency", { domainSchemas: { currency: "01.0" } }],
    // REV-03 SUPPLEMENT (coordinator ruling, task-10): canonical DIGITS are
    // not enough — each component must also stay exact under `Number()`.
    // `parseSaveVersion` (migrations/index.ts:71-75) reads both components
    // with Number() and `compareSaveVersions` orders by them, and past
    // 2^53-1 two DIFFERENT literals collapse to ONE double (measured:
    // Number("999999999999999999999999") === Number("999999999999999999999998")).
    // Guarded on BOTH components of BOTH fields.
    ["saveVersion", { saveVersion: "999999999999999999999999.0" }],
    ["saveVersion", { saveVersion: "1.99999999999999999999999" }],
    ["domainSchemas.currency", { domainSchemas: { currency: "999999999999999999999999.0" } }],
    ["domainSchemas.currency", { domainSchemas: { currency: "1.99999999999999999999999" } }],
    // The bound is the safe-integer EDGE, not a digit-count cutoff: the very
    // next literal past `Number.MAX_SAFE_INTEGER` must fail too. Without these
    // two rows a `component.length <= 16` rule would pass every row above and
    // still be the wrong rule (AGENTS §6).
    ["saveVersion", { saveVersion: "9007199254740992.0" }], // 2^53 = MAX_SAFE_INTEGER + 1
    ["saveVersion", { saveVersion: "1.9007199254740992" }],
    // domainSchemas — object of domain → major.minor (§4 :359, §6.1 :620)
    ["domainSchemas", { domainSchemas: null }],
    ["domainSchemas", { domainSchemas: "currency=1.0" }],
    ["domainSchemas", { domainSchemas: ["1.0"] }],
    ["domainSchemas.currency", { domainSchemas: { currency: "1" } }],
    ["domainSchemas.currency", { domainSchemas: { currency: 1.0 } }],
    ["domainSchemas", { domainSchemas: { "": "1.0" } }],
    // contentVersion — the reference string, never blank (§4.1 :375)
    ["contentVersion", { contentVersion: "" }],
    ["contentVersion", { contentVersion: 7 }],
    ["contentVersion", { contentVersion: null }],
    // createdAt/updatedAt — integer epoch ms ≥ 0 (§4 :361-362)
    ["createdAt", { createdAt: -1 }],
    ["createdAt", { createdAt: 1793000000000.5 }],
    ["createdAt", { createdAt: Number.NaN }],
    ["createdAt", { createdAt: Number.POSITIVE_INFINITY }],
    ["createdAt", { createdAt: "1793000000000" }],
    ["updatedAt", { updatedAt: -0.5 }],
    ["updatedAt", { updatedAt: null }],
    // integrity — the { algo: "fnv1a64", value: 16-hex } pair (§4 :363-366)
    ["integrity", { integrity: null }],
    ["integrity", { integrity: REAL_HEX_16 }],
    ["integrity.algo", { integrity: { algo: "fnv1a32", value: REAL_HEX_16 } }],
    ["integrity.algo", { integrity: { algo: 0, value: REAL_HEX_16 } }],
    ["integrity.value", { integrity: { algo: "fnv1a64" } }],
    ["integrity.value", { integrity: { algo: "fnv1a64", value: "abc" } }],
    ["integrity.value", { integrity: { algo: "fnv1a64", value: REAL_HEX_16 + "00" } }],
    // REV-02: the build must only author what `fnv1a64Hex` can render. An
    // uppercase digest is the right SHAPE (§4 :365, parse-tolerant) but can
    // never be reproduced by the render the loader recomputes with
    // (§7.1 step 2 :826), so it would be a guaranteed false F2 on a healthy
    // save. Loud here, recoverable there.
    ["integrity.value", { integrity: { algo: "fnv1a64", value: REAL_HEX_16.toUpperCase() } }],
    ["integrity.value", { integrity: { algo: "fnv1a64", value: "08985907B541D342" } }],
    // createdAt/updatedAt — the write side demands a SAFE integer (REV-05):
    // past 2^53-1 the stored double cannot round-trip its own value.
    ["createdAt", { createdAt: 2 ** 53 }],
    ["createdAt", { createdAt: 2 ** 60 }],
    ["updatedAt", { updatedAt: 2 ** 53 }],
    // payload — the domain document object (§4 :367; §7.4 :874)
    ["payload", { payload: null }],
    ["payload", { payload: [] }],
    ["payload", { payload: "profile?" }],
    ["payload", { payload: 0 }],
  ];

  it.each(cases)("throws naming %s for %j", (path, patch) => {
    expectThrowsFor({ ...validInit(), ...patch }, path);
  });
});

/* ------------------------------------------------------------------ *
 * 2b. The construct/parse asymmetry, pinned in BOTH directions         *
 *     (§7.4 :882 — "construct loud, save recoverable"; §8 rulings)     *
 * ------------------------------------------------------------------ */

describe("construct is stricter than parse — deliberately, on all three axes", () => {
  it("REV-02 uppercase digest: construct refuses it, parse still accepts it", () => {
    const upper = REAL_HEX_16.toUpperCase();
    // Control (AGENTS §6): the case flip must actually change the string, or
    // the two hypotheses being distinguished are the same string.
    expect(upper).not.toBe(REAL_HEX_16);
    expect(() =>
      constructEnvelope({ ...validInit(), integrity: { algo: "fnv1a64", value: upper } }),
    ).toThrow(/integrity\.value/);
    // The same value stays decodable as stored data — repaired/classified by
    // the pipeline, never dropped at decode (parse helper unchanged, :882).
    const outcome = parseJsonRoundTrip({
      ...validInit(),
      integrity: { algo: "fnv1a64", value: upper },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.envelope.integrity.value).toBe(upper); // verbatim, not normalised
    // And the render construct DOES accept is the one integrity.ts produces.
    expect(
      constructEnvelope({ ...validInit(), integrity: { algo: "fnv1a64", value: REAL_HEX_16 } })
        .integrity.value,
    ).toBe(REAL_HEX_16);
  });

  it("REV-03 padded stamp: construct refuses what parse tolerates verbatim", () => {
    for (const padded of ["01.0", "0.01", "007.0"]) {
      expect(() => constructEnvelope({ ...validInit(), saveVersion: padded })).toThrow(
        /saveVersion/,
      );
      // Parse keeps the permissive `\d+\.\d+` reading for historical records
      // (§6.5 :667-683; S6.3.3 :645 — a step may not assume fields the 1.0
      // schema did not require), and copies the stamp UN-normalised.
      const outcome = parseJsonRoundTrip({ ...validInit(), saveVersion: padded });
      expect(outcome.ok, `parse must still accept ${JSON.stringify(padded)}`).toBe(true);
      if (outcome.ok) expect(outcome.envelope.saveVersion).toBe(padded);
    }
    // Same rule for a per-domain stamp: the chain compares those by string too
    // (`12-save.md:620` — "This rule applies identically to saveVersion and to
    // content schemaVersion").
    expect(() =>
      constructEnvelope({ ...validInit(), domainSchemas: { currency: "01.0" } }),
    ).toThrow(/domainSchemas\.currency/);
    const parsed = parseJsonRoundTrip({ ...validInit(), domainSchemas: { currency: "01.0" } });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) expect(parsed.envelope.domainSchemas).toEqual({ currency: "01.0" });
  });

  it("REV-03 supplement (huge components): construct refuses, parse still accepts", () => {
    const hugeA = "999999999999999999999999.0";
    const hugeB = "999999999999999999999998.0";
    // Control first (AGENTS §6): the harm is PRECISION, not size. These are
    // two different stamps, and `parseSaveVersion`'s `Number()` (the value
    // `compareSaveVersions` orders by) reduces them to ONE double — a stamp
    // that no longer identifies one chain position.
    expect(hugeA).not.toBe(hugeB);
    expect(Number(hugeA.split(".")[0])).toBe(Number(hugeB.split(".")[0]));
    expect(Number.isSafeInteger(Number(hugeA.split(".")[0]))).toBe(false);
    // Write side: refused, naming the field and the reason (§7.5 :889 spirit;
    // the both-components × both-fields enumeration is in the illegal table).
    expect(() => constructEnvelope({ ...validInit(), saveVersion: hugeA })).toThrow(
      /saveVersion: expected major\/minor within Number\.MAX_SAFE_INTEGER/,
    );
    expect(() => constructEnvelope({ ...validInit(), domainSchemas: { currency: hugeA } })).toThrow(
      /domainSchemas\.currency/,
    );
    // Read side: the SAME literal still decodes, UN-normalised — parse does
    // not inherit the numeric bound (§7.4 :882; S6.3.3, `12-save.md:645`).
    const parsedHuge = parseJsonRoundTrip({ ...validInit(), saveVersion: hugeA });
    expect(parsedHuge.ok, "parse must not inherit the safe-integer bound").toBe(true);
    if (parsedHuge.ok) expect(parsedHuge.envelope.saveVersion).toBe(hugeA);
    const parsedHugeDomain = parseJsonRoundTrip({
      ...validInit(),
      domainSchemas: { currency: hugeA },
    });
    expect(parsedHugeDomain.ok).toBe(true);
    if (parsedHugeDomain.ok) {
      expect(parsedHugeDomain.envelope.domainSchemas).toEqual({ currency: hugeA });
    }
  });

  it("REV-05 unsafe stamp: construct refuses it, parse still accepts it", () => {
    const unsafe = 2 ** 53; // MAX_SAFE_INTEGER + 1
    // Control: the old rule (`Number.isInteger`) accepted this value and the
    // new one (`Number.isSafeInteger`) does not — the axis really moves.
    expect(Number.isInteger(unsafe)).toBe(true);
    expect(Number.isSafeInteger(unsafe)).toBe(false);
    expect(() => constructEnvelope({ ...validInit(), createdAt: unsafe })).toThrow(/createdAt/);
    expect(() => constructEnvelope({ ...validInit(), updatedAt: unsafe })).toThrow(/updatedAt/);
    // A stored record is user data: repaired, never thrown (§7.4 :882).
    const outcome = parseJsonRoundTrip({ ...validInit(), createdAt: unsafe });
    expect(outcome.ok).toBe(true);
    if (outcome.ok) expect(outcome.envelope.createdAt).toBe(unsafe);
    // And the legal neighbour is a safe integer, which construct accepts:
    expect(
      constructEnvelope({ ...validInit(), createdAt: Number.MAX_SAFE_INTEGER }).createdAt,
    ).toBe(Number.MAX_SAFE_INTEGER);
  });
});

/* ------------------------------------------------------------------ *
 * 3. parse — never throws on garbage (§7.4 :882); typed outcome only  *
 * ------------------------------------------------------------------ */

describe("parseEnvelope — recoverable on any garbage input, never a throw", () => {
  const hostile: ReadonlyArray<[label: string, value: unknown]> = [
    ["undefined", undefined],
    ["null", null],
    ["true", true],
    ["number", 42],
    ["NaN", Number.NaN],
    ["empty string", ""],
    ["plain prose", "not a save"],
    ["truncated json", '{"saveVersion": "1.0", "integ'],
    ["json array text", "[1,2"],
    ["json null text", "null"],
    ["json scalar text", "0"],
    ["json string text", '"a string"'],
    ["empty object text", "{}"],
    ["empty array", []],
    ["bare object", {}],
    ["date instance", new Date(1793000000000)],
    ["map instance", new Map([["saveVersion", "1.0"]])],
    ["null-prototype object", Object.create(null)],
    [
      "number saveVersion",
      { saveVersion: 1.0, integrity: { algo: "fnv1a64", value: REAL_HEX_16 }, payload: {} },
    ],
    [
      "throwing proxy",
      new Proxy({} as Record<string, unknown>, {
        get(): never {
          throw new Error("hostile get");
        },
        has(): never {
          throw new Error("hostile has");
        },
      }),
    ],
  ];

  it.each(hostile)("returns a typed failure without throwing for %s", (_label, value) => {
    let outcome: EnvelopeParseOutcome<ProfileDoc> | undefined;
    let thrown: unknown;
    try {
      outcome = parseEnvelope<ProfileDoc>(value);
    } catch (error) {
      thrown = error;
    }
    expect(thrown, "parseEnvelope must never throw (12-save.md:882)").toBeUndefined();
    if (outcome === undefined) throw new Error("parseEnvelope returned nothing without throwing");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    expect(outcome.failures.length).toBeGreaterThan(0);
  });

  it("a HOSTILE proxy with NO own keys is recovered by the hasOwn-missing path, not the catch-all", () => {
    // Contrast control inside the same suite: the hostile proxy throws when
    // accessed OUTSIDE parse. Inside parse it is typed by the STRUCTURAL
    // branches — hasOwn() resolves against the trap-less empty target and
    // answers false for every field (envelope.ts:386), so the required-field
    // return fires before any GET and the trap never runs; this case does
    // NOT pin the outer catch-all. Measured (task-14, 2026-11-05): deleting
    // only the outer catch leaves this suite green. The catch-all's own pin
    // is the throwing-getter fixture in section 7 below.
    const proxy = new Proxy({} as Record<string, unknown>, {
      get(): never {
        throw new Error("hostile get");
      },
    });
    expect(() => proxy.saveVersion).toThrow("hostile get");
    expect(parseEnvelope(proxy).ok).toBe(false);
  });
});

/* ------------------------------------------------------------------ *
 * 4. parse — required-field enumeration (§7.1 step 2 :826; §7.4 :874)  *
 * ------------------------------------------------------------------ */

function parseJsonRoundTrip(input: unknown): EnvelopeParseOutcome<ProfileDoc> {
  return parseEnvelope<ProfileDoc>(JSON.stringify(input));
}

describe("parseEnvelope — required decode fields, enumerated one at a time", () => {
  const requiredCases: ReadonlyArray<[path: string, patch: Record<string, unknown> | null]> = [
    ["saveVersion", null],
    ["integrity", null],
    ["payload", null],
    ["saveVersion", { saveVersion: "1.0.0" }],
    ["saveVersion", { saveVersion: null }],
    ["integrity", { integrity: 12 }],
    ["integrity.algo", { integrity: { algo: "xxhash64", value: REAL_HEX_16 } }],
    ["integrity.value", { integrity: { algo: "fnv1a64", value: "9f2c41ab77de003" } }],
    ["payload", { payload: null }],
    ["payload", { payload: "a string where an object is required — §7.4 :874 F2 material" }],
    ["payload", { payload: [] }],
  ];

  it.each(requiredCases)("fails with path %s", (path, patch) => {
    const input: Record<string, unknown> = { ...validInit() };
    if (patch === null) {
      delete input[path.split(".")[0] as string];
    } else {
      Object.assign(input, patch);
    }
    const outcome = parseJsonRoundTrip(input);
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return; // type narrowing; never reached
    expect(outcome.failures.map((failure) => failure.path)).toContain(path);
  });

  it("collects ALL structural failures in one pass (§7.1 step 5 spirit, 12-save.md:829)", () => {
    const outcome = parseJsonRoundTrip({
      ...validInit(),
      saveVersion: "1",
      integrity: { algo: "fnv1a64", value: "zz" },
      payload: "gone",
    });
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return;
    const paths = outcome.failures.map((failure) => failure.path);
    expect(paths).toContain("saveVersion");
    expect(paths).toContain("integrity.value");
    expect(paths).toContain("payload");
    expect(paths.length).toBeGreaterThanOrEqual(3);
  });

  it("historical 1.0 records WITHOUT domainSchemas/createdAt still decode (§6.5 :667-683; step back-fills, :715)", () => {
    const literal10 = {
      saveVersion: "1.0",
      contentVersion: "c7a1f0e2",
      updatedAt: 1793040000000,
      integrity: { algo: "fnv1a64", value: REAL_HEX_16 },
      payload: {
        currency: { essenceBalance: 742 },
        unlocks: { emberlingUnlocked: true, aquafinUnlocked: true, thornbackUnlocked: false },
      },
    };
    const outcome = parseJsonRoundTrip(literal10);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.envelope.domainSchemas).toBeUndefined();
    expect(outcome.envelope.createdAt).toBeUndefined();
    // The payload is NOT per-field repaired here — that is §7.1 steps 5-6
    // (12-save.md:829-830). The legacy booleans must survive the parse:
    expect(outcome.envelope.payload.unlocks).toEqual({
      emberlingUnlocked: true,
      aquafinUnlocked: true,
      thornbackUnlocked: false,
    } as never); // the legacy booleans: not this layer's schema (§7.1 :829-830)
  });
});

/* ------------------------------------------------------------------ *
 * 5. parse — optional-when-present fields, validated when present     *
 * ------------------------------------------------------------------ */

describe("parseEnvelope — the four historically-optional fields (§6.5 :667-683)", () => {
  const optionalCases: ReadonlyArray<[path: string, patch: Record<string, unknown>]> = [
    ["domainSchemas", { domainSchemas: 5 }],
    ["domainSchemas.currency", { domainSchemas: { currency: "1.0.0" } }],
    ["domainSchemas", { domainSchemas: { "": "1.0" } }],
    ["contentVersion", { contentVersion: "" }],
    ["contentVersion", { contentVersion: 7 }],
    ["createdAt", { createdAt: 1.5 }],
    ["createdAt", { createdAt: -1 }],
    ["updatedAt", { updatedAt: "1793040000000" }],
    ["updatedAt", { updatedAt: Number.NaN }],
  ];

  it.each(optionalCases)(
    "present-but-malformed %s is a structural failure (F2 material)",
    (path, patch) => {
      const outcome = parseJsonRoundTrip({ ...validInit(), ...patch });
      expect(outcome.ok).toBe(false);
      if (outcome.ok) return;
      expect(outcome.failures.map((failure) => failure.path)).toContain(path);
    },
  );

  it("ABSENT is legal for each of the four (the chain must receive them, S6.3.3 :645)", () => {
    const input: Record<string, unknown> = { ...validInit() };
    delete input.domainSchemas;
    delete input.contentVersion;
    delete input.createdAt;
    delete input.updatedAt;
    const outcome = parseJsonRoundTrip(input);
    expect(outcome.ok).toBe(true);
  });
});

/* ------------------------------------------------------------------ *
 * 6. parse — round-trip, key order, determinism, and what it must NOT  *
 *    do (hash comparison)                                             *
 * ------------------------------------------------------------------ */

describe("parseEnvelope — encode→decode round-trip and byte stability", () => {
  it("construct → JSON text → parse yields a deep-equal envelope", () => {
    const envelope: SaveEnvelope<ProfileDoc> = constructEnvelope(validInit());
    const outcome = parseEnvelope<ProfileDoc>(JSON.stringify(envelope));
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.envelope).toEqual<ParsedEnvelope<ProfileDoc>>(envelope);
  });

  it("two insertion orders of the same record parse to deep-equal envelopes", () => {
    const orderA =
      `{"saveVersion":"1.0","contentVersion":"c7a1f0e2","createdAt":1793000000000,` +
      `"updatedAt":1793040000000,"integrity":{"algo":"fnv1a64","value":"${REAL_HEX_16}"},` +
      `"payload":{"b":1,"a":2},"domainSchemas":{"unlocks":"1.0","currency":"1.0"}}`;
    const orderB =
      `{"payload":{"a":2,"b":1},"integrity":{"value":"${REAL_HEX_16}","algo":"fnv1a64"},` +
      `"updatedAt":1793040000000,"createdAt":1793000000000,"contentVersion":"c7a1f0e2",` +
      `"domainSchemas":{"currency":"1.0","unlocks":"1.0"},"saveVersion":"1.0"}`;
    const a = parseEnvelope(orderA);
    const b = parseEnvelope(orderB);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.envelope).toEqual(b.envelope);
    // The ENVELOPE's own field order is insertion-order-free: parse copies the
    // §4 fields in a fixed order (12-save.md:357-368), so a stored record's
    // key order cannot leak into the envelope structure.
    expect(Object.keys(a.envelope)).toEqual(Object.keys(b.envelope));
    // Deliberately NOT asserted: ONE byte string for the two payloads.
    // Byte-level key-order independence of a serialization is the CANONICAL
    // encoding's property (§4.2 :381) — owned by `canonical.ts` (ruled: RFC
    // 8785 / JCS) and PROVEN in `canonical.test.ts`. Parse itself preserves
    // payload/map content verbatim (S6.3.3 :645 forbids a step assuming
    // absent-field shapes; §7.4 :868 "unknown fields preserved verbatim"
    // spirit) — which the control assertion below pins:
    expect(JSON.stringify(a.envelope.payload)).not.toBe(JSON.stringify(b.envelope.payload));
  });

  it("parsing the same record twice yields identical bytes (no hidden state)", () => {
    const text = JSON.stringify(constructEnvelope(validInit()));
    const first = parseEnvelope(text);
    const second = parseEnvelope(text);
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;
    expect(JSON.stringify(first.envelope)).toBe(JSON.stringify(second.envelope));
  });

  it("parse does NOT verify the checksum — payload mismatch still parses (§4.2 :388; §7.1 step 2 :826)", () => {
    const outcome = parseEnvelope<ProfileDoc>({
      ...validInit(),
      integrity: { algo: "fnv1a64", value: "0000000000000000" },
      payload: { ...defaultProfile(), currency: { essenceBalance: 999999 } },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(outcome.envelope.integrity.value).toBe("0000000000000000"); // passes through
    // untouched — recomputation+comparison is the loader pipeline's step, so
    // conflating parse with verification would double-classify F2.
  });

  it("unknown ENVELOPE fields are ignored, never copied (§7.4 :866)", () => {
    const outcome = parseJsonRoundTrip({
      ...validInit(),
      futureEnvelopeField: { nested: true },
    });
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;
    expect(Object.keys(outcome.envelope)).not.toContain("futureEnvelopeField");
  });

  it("a stored '__proto__' envelope key cannot poison the parsed object", () => {
    const outcome = parseEnvelope(
      `{"__proto__":{"polluted":true},"saveVersion":"1.0",` +
        `"integrity":{"algo":"fnv1a64","value":"${REAL_HEX_16}"},"payload":{}}`,
    );
    expect(outcome.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ *
 * 7. parse — THROWING-GETTER host objects: the outer catch-all's pin  *
 * ------------------------------------------------------------------ */

describe("parseEnvelope — own-key throwing getters reach the outer catch-all (R2-F-1)", () => {
  // Why this fixture class exists: every hostile input in the suites above
  // is typed BEFORE any own-key GET runs — garbage text dies in the inner
  // JSON catch (envelope.ts:366-375), non-objects die at asRecord (:377-383),
  // and the hostile Proxy has no own keys, so hasOwn() answers false
  // (envelope.ts:386) and the required-field return fires before a trap can.
  // Measured (task-14, 2026-11-05): deleting ONLY the outer catch of
  // parseEnvelope left all 212 format tests green — the catch was unpinned.
  // An own key whose GETTER THROWS is the smallest input whose read executes
  // hostile code INSIDE the probing: hasOwn true, then the saveVersion read
  // (envelope.ts:389) runs it. parseEnvelope must still return the typed
  // failure and NEVER throw — "a save validation failure is repaired, never
  // thrown" (`12-save.md:882`).
  //
  // Measured probe order (own-accessor host, throwaway vitest run, same day):
  // saveVersion → integrity → payload → domainSchemas → contentVersion →
  // createdAt → updatedAt, then the three required fields are read AGAIN
  // while building the success envelope (:503-509). The first throw aborts
  // collection into the outer catch, so each case below names its own trap.

  function hostileHost(key: string, tag: string): Record<string, unknown> {
    const host: Record<string, unknown> = {
      saveVersion: "1.1",
      integrity: { algo: "fnv1a64", value: REAL_HEX_16 },
      payload: { currency: { essenceBalance: 1 } },
    };
    Object.defineProperty(host, key, {
      enumerable: true,
      configurable: true,
      get(): never {
        throw new Error(`hostile-${tag}`);
      },
    });
    return host;
  }

  function expectRecovered(tag: string, host: Record<string, unknown>): void {
    let outcome: EnvelopeParseOutcome<ProfileDoc> | undefined;
    let thrown: unknown;
    try {
      outcome = parseEnvelope<ProfileDoc>(host);
    } catch (error) {
      thrown = error;
    }
    expect(thrown, `parseEnvelope must never throw for ${tag} (12-save.md:882)`).toBeUndefined();
    if (outcome === undefined) throw new Error("parseEnvelope returned nothing without throwing");
    expect(outcome.ok).toBe(false);
    if (outcome.ok) return; // type narrowing; never reached
    // The failure must name THIS trap — proof the outer catch recovered our
    // getter, not some earlier structural branch:
    expect(outcome.failures).toHaveLength(1);
    expect(outcome.failures[0]?.path).toBe("$");
    expect(outcome.failures[0]?.message).toContain(`hostile-${tag}`);
  }

  it("first-probed required field (saveVersion): getter throws → typed $ failure", () => {
    expectRecovered("saveVersion", hostileHost("saveVersion", "saveVersion"));
  });

  it("later-probed required field (payload): earlier probes pass, then the getter throws", () => {
    // Measured order: saveVersion passes (:389), integrity passes (:399),
    // THEN payload's getter throws (:419) — the catch covers probes beyond
    // the first field, not just its entry line.
    expectRecovered("payload", hostileHost("payload", "payload"));
  });

  it("optional field probed last (updatedAt): the catch covers the optional probes too", () => {
    expectRecovered("updatedAt", hostileHost("updatedAt", "updatedAt"));
  });
});
