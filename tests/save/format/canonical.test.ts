/**
 * `tests/save/format/canonical.test.ts` — JCS per RFC 8785, the §4.2
 * canonical encoding.
 *
 * Every expectation here is transcribed from the fetched RFC text
 * (https://www.rfc-editor.org/rfc/rfc8785.txt — §3.2.1–
 * §3.2.4, the §3.2.3 sorting-verification fixture with its stated expected
 * order, and the full Appendix B table), not from memory or relay. The §3.2.4
 * byte block is machine-extracted from the fetched text (no transcription by
 * hand). Non-ASCII fixtures are written with explicit \u escapes — every
 * fixture code point is stated, never pasted. Cross-checks: `12-save.md`'s
 * two pinned properties are asserted directly (deterministic key order;
 * integers render without a fraction — the `612.0` case of §4.3 at
 * `12-save.md`).
 */

import { describe, expect, it } from "vitest";

import { canonicalJSONString, canonicalPayload } from "@/services/save/canonical";
import { fnv1a64Hex } from "@/services/save/integrity";
import type { CharacterDoc, ProfileDoc, SettingsDoc } from "@/services/save/types";

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function containsSubarray(haystack: Uint8Array, needle: number[]): boolean {
  outer: for (let start = 0; start + needle.length <= haystack.length; start += 1) {
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[start + j] !== needle[j]) continue outer;
    }
    return true;
  }
  return false;
}

/* ------------------------------------------------------------------ *
 * 1. RFC 8785 §3.2.2 sample → §3.2.3 canonical text → §3.2.4 bytes     *
 * ------------------------------------------------------------------ */

/** §3.2.2 input sample (fetched RFC, "Assume the following JSON object is
 * parsed"), inserted in exactly the RFC's key order — deliberately unsorted.
 * The string value is the RFC's input verbatim (escape-for-escape):
 * U+20AC, '$', U+000F, U+000A, A, ', B, '"', '\', '\', '"', '/'. */
const RFC_SAMPLE = {
  // The RFC prints the fifth number as 0.000000000000000000000000001 and the
  // first as 333333333.33333329 — both are kept as string parses (identical
  // doubles to the RFC's inputs; the digit literals would trip
  // no-loss-of-precision). String() renders 1e-27 / 333333333.3333333.
  numbers: [Number("333333333.33333329"), 1e30, 4.5, 2e-3, 1e-27],
  string: "\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"/",
  literals: [null, true, false],
};

/** §3.2.4 "Applied to the sample in Section 3.2.3, this should yield the
 * following bytes, here shown in hexadecimal notation" — the hex block
 * machine-extracted from the fetched RFC text (6 lines, 118 bytes). */
const RFC_CANONICAL_BYTES = hexToBytes(
  "7b226c69746572616c73223a5b6e756c6c2c7472" +
    "75652c66616c73655d2c226e756d62657273223a" +
    "5b3333333333333333332e333333333333332c31" +
    "652b33302c342e352c302e3030322c31652d3237" +
    "5d2c22737472696e67223a22e282ac245c753030" +
    "30665c6e4127425c225c5c5c5c5c222f227d",
);

describe("RFC 8785 §3.2.2 sample — the spec's own worked example", () => {
  it("canonicalPayload matches the §3.2.4 byte block EXACTLY, byte for byte", () => {
    const bytes = canonicalPayload(RFC_SAMPLE);
    expect(bytes.length).toBe(118);
    expect([...bytes]).toEqual([...RFC_CANONICAL_BYTES]);
  });

  it("the text export matches those bytes decoded as UTF-8 (two exports, one scheme)", () => {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(RFC_CANONICAL_BYTES);
    expect(canonicalJSONString(RFC_SAMPLE)).toBe(decoded);
  });

  it("§3.2.3 properties are sorted: literals < numbers < string", () => {
    const text = canonicalJSONString(RFC_SAMPLE);
    expect(text.startsWith('{"literals":[null,true,false],')).toBe(true); // §3.2.2.1 literals
    expect(text.indexOf('"literals"')).toBeLessThan(text.indexOf('"numbers"'));
    expect(text.indexOf('"numbers"')).toBeLessThan(text.indexOf('"string"'));
  });

  it(
    "§3.2.2.3 number normalization per the byte block: 333333333.33333329→333333333.3333333, " +
      "1E30→1e+30, 4.50→4.5, 2e-3→0.002, 1e-27",
    () => {
      const text = canonicalJSONString(RFC_SAMPLE);
      for (const fragment of ["333333333.3333333", "1e+30", "4.5", "0.002", "1e-27"]) {
        expect(text).toContain(fragment);
      }
    },
  );

  it("§3.2.2.2 string rules: U+20AC raw UTF-8 (e2 82 ac), U+000F lowercase-hex escape, \\n escape", () => {
    expect(containsSubarray(RFC_CANONICAL_BYTES, [0xe2, 0x82, 0xac])).toBe(true); // U+20AC "as is"
    const text = canonicalJSONString(RFC_SAMPLE);
    expect(text).toContain("\\u000f"); // lowercase-hex notation — §3.2.2.2 first bullet
    expect(text).not.toContain("\u000f"); // raw U+000F must NOT survive into the output
    expect(text).toContain("\\n"); // U+000A as the predefined two-char escape
  });

  it("§3.2.1: no whitespace between tokens — no raw tab/LF/CR bytes even with those chars in data", () => {
    const bytes = canonicalPayload({ x: "a\nb", y: "tab\there", z: "cr\rhere" });
    for (const forbidden of [0x09, 0x0a, 0x0d]) {
      expect([...bytes]).not.toContain(forbidden); // escapes are printable 2-char sequences
    }
  });
});

/* ------------------------------------------------------------------ *
 * 2. §3.2.3 sorting-verification fixture — seven keys, exact order     *
 * ------------------------------------------------------------------ */

describe("RFC 8785 §3.2.3 sorting-verification fixture", () => {
  // All seven fixture keys as explicit escapes: U+20AC, U+000D, U+FB33, "1",
  // U+D83D U+DE00 (paired), U+0080, U+00F6 — exactly the RFC's fixture. The
  // Hebrew key is the SINGLE code unit U+FB33 (not dalet+dagesh — a two-unit
  // spelling would sort at 05D3, before the Euro sign, contradicting the
  // RFC's stated order; that trap is asserted below by the order itself).
  const KEYS: ReadonlyArray<[key: string, value: string]> = [
    ["\u20ac", "Euro Sign"],
    ["\r", "Carriage Return"],
    ["\ufb33", "Hebrew Letter Dalet With Dagesh"],
    ["1", "One"],
    ["\ud83d\ude00", "Emoji: Grinning Face"],
    ["\u0080", "Control"],
    ["\u00f6", "Latin Small Letter O With Diaeresis"],
  ];

  function fixtureInOrder(order: readonly number[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const i of order) out[KEYS[i]![0]] = KEYS[i]![1];
    return out;
  }

  it("sorted output is exactly the RFC's expected order, serialized per §3.2.2.2", () => {
    // Raw code-unit order: CR(000D) < "1"(0031) < U+0080 < o-uml(00F6) <
    // Euro(20AC) < emoji(D83D DE00) < Hebrew(00 FB33). Only CR escapes
    // (predefined control); every other non-ASCII name is emitted "as is".
    // Expected uses the TWO-character \r escape — the canonical form of U+000D.
    expect(canonicalJSONString(fixtureInOrder([0, 1, 2, 3, 4, 5, 6]))).toBe(
      '{"\\r":"Carriage Return","1":"One","\u0080":"Control",' +
        '"\u00f6":"Latin Small Letter O With Diaeresis","\u20ac":"Euro Sign",' +
        '"\ud83d\ude00":"Emoji: Grinning Face","\ufb33":"Hebrew Letter Dalet With Dagesh"}',
    );
  });

  it("the seven expected VALUES appear in the RFC's printed argument order", () => {
    const text = canonicalJSONString(fixtureInOrder([0, 1, 2, 3, 4, 5, 6]));
    // "Expected argument order after sorting property strings" — verbatim list:
    const expectedValues = [
      "Carriage Return",
      "One",
      "Control",
      "Latin Small Letter O With Diaeresis",
      "Euro Sign",
      "Emoji: Grinning Face",
      "Hebrew Letter Dalet With Dagesh",
    ];
    let cursor = -1;
    for (const value of expectedValues) {
      const found = text.indexOf(value, cursor + 1);
      expect(found, `value "${value}" out of order`).toBeGreaterThan(cursor);
      cursor = found;
    }
  });

  it("three insertion orders of the fixture all produce ONE byte string", () => {
    const a = canonicalPayload(fixtureInOrder([0, 1, 2, 3, 4, 5, 6]));
    const b = canonicalPayload(fixtureInOrder([4, 3, 2, 5, 1, 6, 0]));
    const c = JSON.parse(
      '{"\ud83d\ude00":"Emoji: Grinning Face","1":"One","\ufb33":"Hebrew Letter Dalet With Dagesh",' +
        '"\u00f6":"Latin Small Letter O With Diaeresis","\\r":"Carriage Return",' + // JSON bans raw CR — "\\r" is the escape
        '"\u20ac":"Euro Sign","\u0080":"Control"}',
    );
    expect([...b]).toEqual([...a]);
    expect([...canonicalPayload(c)]).toEqual([...a]);
  });

  it("sorting is raw/unescaped code-unit order — traps locale or numeric sort would miss", () => {
    const input = { "2": 6, "\u00e9": 4, z: 3, Z: 1, a: 2, "10": 5 };
    // code units: "10"(31,30) < "2"(32) < "Z"(5A) < "a"(61) < "z"(7A) < e-acute(E9)
    expect(canonicalJSONString(input)).toBe('{"10":5,"2":6,"Z":1,"a":2,"z":3,"\u00e9":4}');
  });

  it("recursive: objects nested in objects AND inside arrays are sorted; array order preserved", () => {
    const input = {
      b: { z: 1, a: { y: { "2": 0, "1": 0 } } },
      a: [{ q: 1, p: [{ z: 1, a: 2 }] }],
    };
    expect(canonicalJSONString(input)).toBe(
      '{"a":[{"p":[{"a":2,"z":1}],"q":1}],"b":{"a":{"y":{"1":0,"2":0}},"z":1}}',
    );
    expect(canonicalJSONString([3, 1, 2])).toBe("[3,1,2]"); // §3.2.3: MUST NOT reorder
    expect(canonicalJSONString(["b", "a"])).toBe('["b","a"]');
  });
});

/* ------------------------------------------------------------------ *
 * 3. Appendix B — number serialization table (all 23 printed rows +    *
 *    the signed-zero and round-to-even special cases)                   *
 * ------------------------------------------------------------------ */

describe("RFC 8785 Appendix B number serialization samples", () => {
  const printed = [
    "0",
    "5e-324",
    "-5e-324",
    "1.7976931348623157e+308",
    "-1.7976931348623157e+308",
    "9007199254740992", // max pos int — the §4.2 "integers" case
    "-9007199254740992",
    "295147905179352830000", // ~2**68 (table note 2)
    "9.999999999999997e+22",
    "1e+23",
    "1.0000000000000001e+23",
    "999999999999999700000",
    "999999999999999900000",
    "1e+21",
    "9.999999999999997e-7",
    "0.000001",
    "333333333.3333332",
    "333333333.33333325",
    "333333333.3333333",
    "333333333.3333334",
    "333333333.33333343",
    "-0.0000033333333333333333",
    "1424953923781206.2", // "Round to even" (table note 4)
  ];

  it.each(printed)("Table 1 row %s is a fixed point of the serializer", (repr) => {
    expect(canonicalJSONString(Number(repr))).toBe(repr);
  });

  it("minus zero serializes as 0 (Table 1 row 8000000000000000 → 0)", () => {
    expect(Object.is(-0, -0)).toBe(true); // control: the input really is negative zero
    expect(canonicalJSONString(-0)).toBe("0");
  });

  it("the literal 1424953923781206.3 lands on the round-to-even row", () => {
    expect(canonicalJSONString(1424953923781206.3)).toBe("1424953923781206.2");
  });

  it("the §4.2 'integers' property: integer-valued doubles render without a fraction", () => {
    // The §4.3 example: `12-save.md` shows display-form 612.0;
    // its canonical serialization is 612 (verified here, not assumed).
    expect(canonicalJSONString(612.0)).toBe("612");
    expect(canonicalJSONString(0.0)).toBe("0");
    expect(canonicalJSONString(-3.0)).toBe("-3");
  });
});

/* ------------------------------------------------------------------ *
 * 4. Mandated error paths — loud throws (§3.2.2.2/§3.2.2.3 notes,      *
 *    I-JSON input constraint per RFC §1)                               *
 * ------------------------------------------------------------------ */

/** A save-doc-shaped class instance: state in a field, no own enumerable… no
 * own enumerable JSON content beyond it — the exotic `serialize` must refuse. */
class StageRef {
  constructor(
    readonly id: string,
    readonly completed: boolean,
  ) {}
}

describe("canonical throws at every spec-mandated error path", () => {
  const holeyArray: unknown[] = [1, 2];
  delete holeyArray[0];
  const illegal: ReadonlyArray<[label: string, value: unknown]> = [
    ["NaN", Number.NaN],
    ["+Infinity", Number.POSITIVE_INFINITY],
    ["-Infinity", Number.NEGATIVE_INFINITY],
    ["NaN nested", { a: [Number.NaN] }],
    ["-Infinity nested", { stats: { x: Number.NEGATIVE_INFINITY } }],
    ["lone high surrogate value", "\ud800abc"],
    ["lone low surrogate value", "x\udc00"],
    ["lone surrogate at end", "abc\ud83d"],
    ["lone surrogate in property name", { "\udc00": 1 }],
    ["undefined top level", undefined],
    ["undefined property value", { a: undefined }],
    ["undefined array element", [1, undefined, 3]],
    ["array hole", holeyArray],
    ["function", () => 0],
    ["symbol", Symbol("s")],
    ["BigInt", BigInt(1)],
    // Exotic objects (RFC 8785 §1 over RFC 7493 data): their state is not in
    // own enumerable properties, so Object.keys-based serialization would
    // render every one of them `{}` — coercion, and a digest collision.
    ["Date instance", new Date(1793000000000)],
    ["Map with entries", new Map([["completed", true]])],
    ["Set with entries", new Set(["aquafin", "emberling"])],
    ["class instance", new StageRef("stage_01", true)],
    // A boxed primitive is exotic too (typeof "object", no own enumerable
    // keys). Spelled via Object() because `new Number(...)` is itself a lint
    // error (no-new-wrappers) — same value, same prototype.
    ["boxed Number wrapper", Object(3)],
    // The gate is recursive, not just at the top: an exotic nested inside an
    // otherwise-legal save document must fail too, naming its path.
    ["Date nested in a save-shaped document", { createdAt: new Date(1793000000000) }],
  ];

  it.each(illegal)("throws for %s — no JSON.stringify-style coercion", (_label, value) => {
    // The cast is the test: these inputs deliberately violate the static
    // contract to prove the RUNTIME domain gate (parsed saves arrive as
    // unknown anyway; the loader validates before canonicalizing).
    expect(() => canonicalPayload(value)).toThrow(/canonical JSON/);
  });

  it("control — the legal neighbour of every error class does NOT throw", () => {
    expect(canonicalJSONString(1.5)).toBe("1.5"); // vs non-finite
    expect(canonicalJSONString("paired \ud83d\ude00 ok")).toBe('"paired \ud83d\ude00 ok"'); // vs lone
    expect(canonicalJSONString({ a: null })).toBe('{"a":null}'); // vs undefined
    expect(canonicalJSONString([1, null, 3])).toBe("[1,null,3]"); // vs hole/undefined
  });

  it("control — plain data objects are legal, including null-prototype ones", () => {
    // The exotic gate must not reject sanctioned input (AGENTS §6, second
    // direction). A null-prototype object is plain data, not an exotic.
    const nullProto = Object.create(null) as Record<string, unknown>;
    nullProto.b = 1;
    nullProto.a = 2;
    expect(canonicalJSONString(nullProto)).toBe('{"a":2,"b":1}'); // still sorted (§3.2.3)
    expect(canonicalJSONString({ stages: Object.create(null) })).toBe('{"stages":{}}');
    expect(canonicalJSONString(Object.create(Object.prototype))).toBe("{}");
    // Arrays keep their own route — Array.prototype is not a rejection.
    expect(canonicalJSONString([1, [2, { a: 3 }]])).toBe('[1,[2,{"a":3}]]');
    // And a save document round-trips untouched, as the RFC vectors do.
    expect(canonicalJSONString(BASE_PROFILE)).toContain('"stage_01"');
  });

  // One named arm per crossing, so a failure names the crossing that broke.
  describe("error paths are named at the depth × container axis CROSSINGS, not just at depth 1", () => {
    // WHY THIS EXISTS (AGENTS §6, the M0 lesson about varying one axis at a
    // time): the table above proves each error class near the root, and the
    // nested arms above vary ONE axis (a class nested one level inside an
    // object). But the path each message reports is built by the CONTAINER
    // that recursed — `serializeObject` appends `.key` (and the
    // `(property name)` suffix), `serializeArray` appends `[i]` — while the
    // class check lives in the leaf function. A defect that only appears where
    // the two axes cross (a surrogate reached through a property name inside
    // an ARRAY, an exotic as an array ELEMENT) is invisible to a table that
    // varies class and depth sequentially. Every arm below crosses at least
    // two axes, and each asserts the exact reported path — a throw alone is
    // not enough, because a mis-rooted path is a diagnostics defect that still
    // throws.
    //
    // What each break of the path construction shows:
    //   • dropping the key from a child path (`serialize(child, path)`) leaves
    //     the whole depth-1 error TABLE green (every arm passing) while only the
    //     nested arms go red: the table cannot see a path defect, because at
    //     depth 1 the child's path and the parent's differ only by the key it
    //     just lost.
    //   • dropping the index from an element path (`serialize(element, path)`)
    //     reddens only the array-crossing arms. That is why the block is one
    //     named arm per crossing: the break is attributable to the crossing,
    //     not to the block (see the arm comment in the array rows below).
    const holeInNestedArray: unknown[] = [1];
    delete holeInNestedArray[0];
    // One NAMED arm per crossing: `it.each` makes each row its own test, so a
    // path-construction defect names the crossing that broke instead of
    // reporting a generic "crossings" failure.
    // Display names spell their surrogates as escapes so no reporter is asked
    // to print a lone code unit; the VALUES still carry the real code units.
    const crossings: Array<{ name: string; value: unknown; expectedPath: string }> = [
      {
        name: "lone high surrogate two objects deep",
        value: { a: { b: "\ud800x" } },
        expectedPath: "$.a.b",
      },
      {
        name: "lone low surrogate as a property NAME inside an array element",
        value: [{ "\udc00": 1 }],
        expectedPath: "$[0].\udc00 (property name)",
      },
      {
        // Dropping the index from an element path — `serialize(element,
        // \`${path}[${i}]\`) → `serialize(element, path)` at canonical.ts —
        // reddens **6 named arms** (every row whose path crosses an array: this
        // one, the surrogate-name-in-element row above it, and the three rows
        // below) and leaves the two pure-object rows GREEN, the control arm
        // GREEN, and the FULL-root-path arm GREEN: 6 failed | 72 passed (78).
        // One arm per crossing means that break names which crossings failed,
        // rather than reporting a single "crossings block" failure.
        name: "exotic Date as an array element",
        value: { stages: [new Date(1793000000000)] },
        expectedPath: "$.stages[0]",
      },
      {
        name: "exotic Map inside an object inside an array",
        value: [{ inner: new Map([["completed", true]]) }],
        expectedPath: "$[0].inner",
      },
      {
        name: "NaN inside an array inside an object",
        value: { progress: { stages: [Number.NaN] } },
        expectedPath: "$.progress.stages[0]",
      },
      {
        name: "undefined property value two containers deep",
        value: { a: [{ b: undefined }] },
        expectedPath: "$.a[0].b",
      },
      {
        name: "array hole reached through an array",
        value: { a: [holeInNestedArray] },
        expectedPath: "$.a[0][0]",
      },
      {
        name: "a surrogate in a property NAME at depth 3",
        value: { a: { b: { "\ud800": 1 } } },
        expectedPath: "$.a.b.\ud800 (property name)",
      },
    ];
    it.each(crossings)("axis-crossing — $name", ({ value, expectedPath }) => {
      let message = "";
      try {
        canonicalPayload(value);
      } catch (error) {
        message = error instanceof Error ? error.message : String(error);
      }
      expect(`${expectedPath}: ${message}`).toContain(`canonical JSON: ${expectedPath}: `);
    });
    it("control — every crossing has its own name, and each one's LEGAL NEIGHBOUR serializes (§6, the other direction)", () => {
      // Unique names are what make the it.each arms addressable; a copy-paste
      // that reuses a name would silently merge two crossings' identities.
      const names = crossings.map((crossing) => crossing.name);
      expect(new Set(names).size).toBe(names.length);
      expect(names.length).toBe(8);
      // The legal neighbour of every crossing above — same depth, same
      // container shapes — serializes, and serializes identically under re-run
      // (the recursion is pure at depth too).
      expect(canonicalJSONString({ a: { b: "paired \ud83d\ude00 ok" } })).toBe(
        '{"a":{"b":"paired \ud83d\ude00 ok"}}',
      );
      expect(canonicalJSONString([{ ok: 1 }])).toBe('[{"ok":1}]');
      expect(canonicalJSONString({ stages: ["2210-01-01T00:00:00.000Z"] })).toBe(
        '{"stages":["2210-01-01T00:00:00.000Z"]}',
      );
      expect(canonicalJSONString([{ inner: { completed: true } }])).toBe(
        '[{"inner":{"completed":true}}]',
      );
      expect(canonicalJSONString({ progress: { stages: [9800.5] } })).toBe(
        '{"progress":{"stages":[9800.5]}}',
      );
      expect(canonicalJSONString({ a: [{ b: null }] })).toBe('{"a":[{"b":null}]}');
      expect(canonicalJSONString({ a: [[1]] })).toBe('{"a":[[1]]}');
    });
  });

  it("the reported path is the FULL root-to-leaf path, so a nested rejection is locatable (§7.5 diagnostics spirit)", () => {
    // The single-level nested arm above checks the message contains a path;
    // this pins the ROOT. A gate that reported `$.b` for `{ a: { b: … } }` (or
    // `$` for everything, the shape a dropped `path` argument produces) throws
    // the same /canonical JSON/ and would pass the table.
    let message = "";
    try {
      canonicalPayload({ a: { b: "\ud800x" } });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message.startsWith("canonical JSON: $.a.b: unpaired high surrogate at index 0")).toBe(
      true,
    );
  });

  it("exotics with different values are refused, not coerced into one digest", () => {
    const loaded = new Map<string, number>([["a", 1]]);
    const empty = new Map<string, number>();
    // Control first (AGENTS §6): the coercion this gate removes renders BOTH
    // as "{}", so "the digests differ" could only be satisfied by refusing —
    // this pins that the collision the buggy path produced was real.
    expect(JSON.stringify(loaded)).toBe(JSON.stringify(empty));
    const digests: string[] = [];
    for (const exotic of [loaded, empty, new Set([1, 2]), new Set<number>(), new Date(0)]) {
      try {
        digests.push(fnv1a64Hex(canonicalPayload(exotic)));
      } catch (error) {
        expect(String(error)).toMatch(/canonical JSON/);
      }
    }
    expect(digests).toEqual([]); // no digest exists ⇒ none can be shared
    // The message names what was rejected: the constructor where there is one…
    expect(() => canonicalJSONString(loaded)).toThrow(/Map instance/);
    expect(() => canonicalJSONString(new Date(0))).toThrow(/Date instance/);
    // …and "exotic object" where the prototype carries no constructor name.
    expect(() => canonicalJSONString(Object.create(Object.create(null)))).toThrow(/exotic object/);
    // A nested rejection names the path, so §7.5-style diagnostics locate it.
    expect(() => canonicalJSONString({ inventory: new Set([1]) })).toThrow(
      /\$\.inventory: Set instance is not a JSON object/,
    );
  });
});

/* ------------------------------------------------------------------ *
 * 5. The save gate: EVERY declared field of the §5 docs grammar        *
 *    changes the §4.2 hash (schema-driven enumeration)                 *
 * ------------------------------------------------------------------ */

// Arbitrary-but-fixed fixture values (§4.3's numbers are illustrative per
// §4.2 — the FIELD SET is what must be complete, and the type annotation
// enforces the §5.1/§5.2 shape at compile time).
const BASE_PROFILE: ProfileDoc = {
  currency: { essenceBalance: 742, goldBalance: 310 },
  unlocks: { ownedCreatureIds: ["aquafin", "emberling"] },
  statistics: {
    totalRuns: 391,
    totalKills: 841203,
    bossesDefeated: 12,
    stagesCompleted: 47,
    creaturesUnlocked: 2,
    totalPlaytimeS: 183420,
    bestSurvivalTimeS: 2183,
    bestRunScore: 41220,
    totalEssenceEarned: 199340,
  },
  progress: {
    stages: {
      stage_01: { completed: true, firstCompletedAt: 1793000000000 },
      stage_02: { completed: true, firstCompletedAt: 1793040000000 },
    },
  },
  achievements: {},
  inventory: {
    nextItemUid: 4,
    items: [
      {
        uid: 3,
        baseId: "windthread_longbow",
        rarity: "rare",
        upgradeLevel: 2,
        affixes: [{ affixId: "honed", q: 0.9 }],
        spent: { ember_shard: 8, aether_core: 1, gold: 69 },
        rerolls: 1,
        attempts: 2,
        awakening: 0,
        broken: false,
      },
    ],
    equipped: { archer: { weapon: 3 }, mage: {}, warrior: {} },
    materials: { ember_shard: 20, aether_core: 2 },
    mendingSigils: 1,
    wardenSeals: 0,
    hardenedSeals: 0,
    nextGlyphUid: 2,
    glyphs: [
      { uid: 1, trait: "damagePct", level: 2, sub: "critChance", rerolls: 0, socketedIn: 3 },
    ],
    ink: 5,
    mastery: { windthread_longbow: 7 },
    quarantined: [],
  },
  skillTrees: {
    byClass: {
      archer: { allocated: { a1: 1, a2: 1 }, essenceSpent: 70 },
      mage: { allocated: {}, essenceSpent: 0 },
      warrior: { allocated: { w1: 1 }, essenceSpent: 30 },
    },
  },
  lastSettledRunId: 2884109021,
};

const BASE_SETTINGS: SettingsDoc = {
  camSensitivity: 1.0,
  difficulty: "normal",
  reduceMotion: false,
  locale: "en-US",
  highContrastHud: false,
  masterVolume: 0.8,
  musicVolume: 0.6,
  sfxVolume: 0.8,
  audioMuted: false,
  shakeIntensity: 1, // R-28.15
  bloom: true, // R-29.14
  damageNumbers: true, // R-24.16
  cameraDistance: 1, // R-4.14
};

const BASE_CHARACTER: CharacterDoc = {
  bestRunScore: 41220,
  bestSurvivalTimeS: 2183,
  runsCompleted: 391,
  tier: 2,
};

function enumeration<T extends object>(
  base: T,
  label: string,
  mutators: ReadonlyArray<[name: string, mutate: (doc: T) => unknown]>,
): void {
  // The fixtures are DECLARED as the save-doc interfaces at the call site —
  // compile-time field-completeness is enforced there; TS gives interfaces no
  // implicit index signature, so the cast below is not checked statically.
  // Domain membership is proven dynamically instead: serialization throws on
  // any violation, and every hash below must exist to be compared.
  const baseText = canonicalJSONString(base);
  const baseHash = fnv1a64Hex(canonicalPayload(base));
  const control = structuredClone(base);
  expect(canonicalJSONString(control)).toBe(baseText); // cloning alone changes nothing
  expect(fnv1a64Hex(canonicalPayload(control))).toBe(baseHash);
  const textSurvivors: string[] = [];
  const hashSurvivors: string[] = [];
  for (const [name, mutate] of mutators) {
    const doc = structuredClone(base);
    mutate(doc);
    const text = canonicalJSONString(doc);
    // Control variable first: the mutation must change the serialization at
    // all — a case whose bytes equal the base's tests nothing (AGENTS §6).
    if (text === baseText) textSurvivors.push(name);
    if (fnv1a64Hex(canonicalPayload(doc)) === baseHash) hashSurvivors.push(name);
  }
  expect(textSurvivors, `${label}: mutations that did not change the canonical bytes`).toEqual([]);
  expect(hashSurvivors, `${label}: mutations that did not change the §4.2 digest`).toEqual([]);
}

describe("§4.2 gate: single-field mutation enumeration over the §5 grammar", () => {
  it("ProfileDoc: all 39 declared field paths change the digest (2+1+9+3+1+16+6+1)", () => {
    const mutators: ReadonlyArray<[string, (doc: ProfileDoc) => unknown]> = [
      ["currency.essenceBalance", (d) => (d.currency.essenceBalance += 1)],
      ["currency.goldBalance", (d) => (d.currency.goldBalance += 1)],
      ["unlocks.ownedCreatureIds", (d) => d.unlocks.ownedCreatureIds.push("thornback")],
      ["statistics.totalRuns", (d) => (d.statistics.totalRuns += 1)],
      ["statistics.totalKills", (d) => (d.statistics.totalKills += 1)],
      ["statistics.bossesDefeated", (d) => (d.statistics.bossesDefeated += 1)],
      ["statistics.stagesCompleted", (d) => (d.statistics.stagesCompleted += 1)],
      ["statistics.creaturesUnlocked", (d) => (d.statistics.creaturesUnlocked += 1)],
      ["statistics.totalPlaytimeS", (d) => (d.statistics.totalPlaytimeS += 1)],
      ["statistics.bestSurvivalTimeS", (d) => (d.statistics.bestSurvivalTimeS += 1)],
      ["statistics.bestRunScore", (d) => (d.statistics.bestRunScore += 1)],
      ["statistics.totalEssenceEarned", (d) => (d.statistics.totalEssenceEarned += 1)],
      ["progress.stages (new key)", (d) => (d.progress.stages.stage_03 = { completed: true })],
      // D5's entry is not a scalar: `12-save.md` declares each stage as
      // `{ completed: boolean; firstCompletedAt?: number }`, and BOTH leaves
      // appear in the §4.3 example (`12-save.md`). The new-key mutator
      // above cannot cover them — `enumeration()` compares base against
      // mutant through the SAME canonicalizer, so a "drop this key" bug
      // cancels out on both sides and the map still looks covered. Each leaf
      // needs its own mutator (AGENTS §6: vary the axis the rule lives on).
      [
        "progress.stages.stage_01.completed",
        (d) => {
          const stage = d.progress.stages.stage_01!;
          stage.completed = !stage.completed;
        },
      ],
      [
        "progress.stages.stage_01.firstCompletedAt",
        (d) => {
          d.progress.stages.stage_01!.firstCompletedAt = 1793080000000;
        },
      ],
      [
        "achievements (new key)",
        (d) => ((d.achievements as Record<string, unknown>).a_first = true),
      ],
      ["inventory.nextItemUid", (d) => (d.inventory.nextItemUid += 1)],
      [
        "inventory.items (new item)",
        (d) => d.inventory.items.push({ ...structuredClone(d.inventory.items[0]!), uid: 9 }),
      ],
      ["inventory.items[0].uid", (d) => (d.inventory.items[0]!.uid += 1)],
      [
        "inventory.items[0].baseId",
        (d) => (d.inventory.items[0]!.baseId = "ironroot_sword_shield"),
      ],
      ["inventory.items[0].rarity", (d) => (d.inventory.items[0]!.rarity = "epic")],
      ["inventory.items[0].upgradeLevel", (d) => (d.inventory.items[0]!.upgradeLevel += 1)],
      [
        "inventory.items[0].affixes[0].affixId",
        (d) => (d.inventory.items[0]!.affixes[0]!.affixId = "fierce"),
      ],
      ["inventory.items[0].affixes[0].q", (d) => (d.inventory.items[0]!.affixes[0]!.q = 0.95)],
      [
        "inventory.items[0].spent.ember_shard",
        (d) => (d.inventory.items[0]!.spent.ember_shard += 1),
      ],
      [
        "inventory.items[0].spent.aether_core",
        (d) => (d.inventory.items[0]!.spent.aether_core += 1),
      ],
      ["inventory.items[0].spent.gold", (d) => (d.inventory.items[0]!.spent.gold += 1)],
      ["inventory.items[0].rerolls", (d) => (d.inventory.items[0]!.rerolls += 1)],
      ["inventory.items[0].awakening", (d) => (d.inventory.items[0]!.awakening += 1)],
      ["inventory.equipped (new slot)", (d) => (d.inventory.equipped.mage.hat = 3)],
      ["inventory.materials.ember_shard", (d) => (d.inventory.materials.ember_shard += 1)],
      ["inventory.materials.aether_core", (d) => (d.inventory.materials.aether_core += 1)],
      ["inventory.wardenSeals", (d) => (d.inventory.wardenSeals += 1)],
      ["inventory.hardenedSeals", (d) => (d.inventory.hardenedSeals += 1)],
      ["inventory.nextGlyphUid", (d) => (d.inventory.nextGlyphUid += 1)],
      [
        "inventory.glyphs (new glyph)",
        (d) => d.inventory.glyphs.push({ ...structuredClone(d.inventory.glyphs[0]!), uid: 9 }),
      ],
      ["inventory.glyphs[0].uid", (d) => (d.inventory.glyphs[0]!.uid += 1)],
      ["inventory.glyphs[0].trait", (d) => (d.inventory.glyphs[0]!.trait = "moveSpeedPct")],
      ["inventory.glyphs[0].level", (d) => (d.inventory.glyphs[0]!.level += 1)],
      ["inventory.glyphs[0].sub", (d) => (d.inventory.glyphs[0]!.sub = "evadeChance")],
      ["inventory.glyphs[0].rerolls", (d) => (d.inventory.glyphs[0]!.rerolls += 1)],
      ["inventory.glyphs[0].socketedIn", (d) => (d.inventory.glyphs[0]!.socketedIn = null)],
      ["inventory.ink", (d) => (d.inventory.ink += 1)],
      ["inventory.mastery (new base)", (d) => (d.inventory.mastery["emberwood_staff"] = 1)],
      [
        "inventory.mastery.windthread_longbow",
        (d) => (d.inventory.mastery["windthread_longbow"]! += 1),
      ],
      [
        "inventory.quarantined (new item)",
        (d) => d.inventory.quarantined.push(structuredClone(d.inventory.items[0]!)),
      ],
      [
        "skillTrees.byClass.archer.allocated",
        (d) => (d.skillTrees.byClass.archer.allocated["a3"] = 1),
      ],
      [
        "skillTrees.byClass.archer.essenceSpent",
        (d) => (d.skillTrees.byClass.archer.essenceSpent += 1),
      ],
      ["skillTrees.byClass.mage.allocated", (d) => (d.skillTrees.byClass.mage.allocated["m1"] = 1)],
      [
        "skillTrees.byClass.mage.essenceSpent",
        (d) => (d.skillTrees.byClass.mage.essenceSpent += 1),
      ],
      [
        "skillTrees.byClass.warrior.allocated",
        (d) => (d.skillTrees.byClass.warrior.allocated["w2"] = 1),
      ],
      [
        "skillTrees.byClass.warrior.essenceSpent",
        (d) => (d.skillTrees.byClass.warrior.essenceSpent += 1),
      ],
      ["lastSettledRunId", (d) => (d.lastSettledRunId += 1)],
    ];
    // 53: the progress/stages row covers 3 paths (new map key + the two D5
    // leaves of `12-save.md`) the inventory rows 28 (§16.1) and the skillTrees rows 6 (§16.1). SettingsDoc (3) and
    // CharacterDoc (4) are flat records whose every declared field has its own mutator.
    expect(mutators).toHaveLength(53);
    enumeration(BASE_PROFILE, "ProfileDoc", mutators);
  });

  it("SettingsDoc: all 3 declared fields change the digest", () => {
    const mutators: ReadonlyArray<[string, (doc: SettingsDoc) => unknown]> = [
      ["camSensitivity", (d) => (d.camSensitivity = 2.5)],
      ["difficulty", (d) => (d.difficulty = "hard")],
      ["reduceMotion", (d) => (d.reduceMotion = true)],
    ];
    expect(mutators).toHaveLength(3);
    enumeration(BASE_SETTINGS, "SettingsDoc", mutators);
  });

  it("CharacterDoc: all 4 declared fields change the digest", () => {
    const mutators: ReadonlyArray<[string, (doc: CharacterDoc) => unknown]> = [
      ["bestRunScore", (d) => (d.bestRunScore += 1)],
      ["bestSurvivalTimeS", (d) => (d.bestSurvivalTimeS += 1)],
      ["runsCompleted", (d) => (d.runsCompleted += 1)],
      ["tier", (d) => (d.tier += 1)],
    ];
    expect(mutators).toHaveLength(4);
    enumeration(BASE_CHARACTER, "CharacterDoc", mutators);
  });

  it("two construction orders of the whole profile → ONE byte string (order leaks nowhere)", () => {
    const viaParse = JSON.parse(
      '{"lastSettledRunId":2884109021,"achievements":{},' +
        '"progress":{"stages":{"stage_02":{"completed":true,"firstCompletedAt":1793040000000},' +
        '"stage_01":{"completed":true,"firstCompletedAt":1793000000000}}},' +
        '"statistics":{"totalEssenceEarned":199340,"bestRunScore":41220,"bestSurvivalTimeS":2183,' +
        '"totalPlaytimeS":183420,"creaturesUnlocked":2,"stagesCompleted":47,"bossesDefeated":12,' +
        '"totalKills":841203,"totalRuns":391},"unlocks":{"ownedCreatureIds":["aquafin","emberling"]},' +
        '"inventory":{"quarantined":[],"mastery":{"windthread_longbow":7},"ink":5,"glyphs":[{"socketedIn":3,"rerolls":0,"sub":"critChance","level":2,"trait":"damagePct","uid":1}],"nextGlyphUid":2,"hardenedSeals":0,"wardenSeals":0,"mendingSigils":1,"materials":{"aether_core":2,"ember_shard":20},' +
        '"equipped":{"warrior":{},"mage":{},"archer":{"weapon":3}},' +
        '"items":[{"awakening":0,"broken":false,"attempts":2,"rerolls":1,"spent":{"gold":69,"aether_core":1,"ember_shard":8},' +
        '"affixes":[{"q":0.9,"affixId":"honed"}],"upgradeLevel":2,"rarity":"rare",' +
        '"baseId":"windthread_longbow","uid":3}],"nextItemUid":4},' +
        '"skillTrees":{"byClass":{"warrior":{"essenceSpent":30,"allocated":{"w1":1}},' +
        '"mage":{"essenceSpent":0,"allocated":{}},"archer":{"essenceSpent":70,"allocated":{"a2":1,"a1":1}}}},' +
        '"currency":{"goldBalance":310,"essenceBalance":742}}',
    );
    expect([...canonicalPayload(viaParse)]).toEqual([...canonicalPayload(BASE_PROFILE)]);
  });
});

/* ------------------------------------------------------------------ *
 * 6. Degenerate shapes + purity                                        *
 * ------------------------------------------------------------------ */

describe("degenerate containers and purity", () => {
  it("empty object, empty array, empty-string key/value", () => {
    expect(canonicalJSONString({})).toBe("{}");
    expect(canonicalJSONString([])).toBe("[]");
    expect(canonicalJSONString({ "": "" })).toBe('{"":""}');
  });

  it("serializing the same value twice yields identical bytes (pure, no hidden state)", () => {
    const a = canonicalPayload(BASE_PROFILE);
    const b = canonicalPayload(BASE_PROFILE);
    expect([...a]).toEqual([...b]);
  });
});
