/**
 * `tests/save/format/integrity.test.ts` — the FNV-1a-64 checksum of
 * `12-save.md` §4.2, verified against external vectors and a differential
 * oracle (AGENTS §6: enumerations, both directions, no fabricated
 * expectations).
 *
 * **External vectors — primary sources (verified 2026-11-04, not relayed):**
 * - The FNV reference page — https://www.isthe.com/chongo/tech/comp/fnv/ —
 *   lists in its "FNV source" section: "test_fnv.c — (FNV test vectors) …
 *   The test_fnv.c file contains validated test vectors."
 * - That distribution's vector file, read from source:
 *   https://raw.githubusercontent.com/lcn2/fnv/master/test_fnv.c — the array
 *   `fnv1a_64_vector[]` ("FNV-1a 64 bit test vectors"), strings from
 *   `fnv_test_str[]`. Every `EXPECTED` row below is copied from that table.
 * - The parameters (offset basis 14695981039346656037 = 0xcbf29ce484222325,
 *   prime 1099511628211 = 0x100000001b3, 64-bit wrap) and the FNV-1a octet
 *   order (XOR first, then multiply) from the parameters/pseudocode table:
 *   https://en.wikipedia.org/wiki/Fowler%E2%80%93Noll%E2%80%93Vo_hash_function
 *
 * The vectors are defined over BYTE strings; `asciiBytes` builds exactly the
 * ASCII byte string each published text stands for, so no Unicode encoding
 * choice is smuggled in — the payload→bytes encoding is owned by
 * `canonical.ts`, whose byte form is RULED 2026-11-04 as RFC 8785 (JCS) — see
 * canonical.ts header; nothing in this test pre-decides it.
 *
 * `12` §4.3's example `integrity.value` strings ("9f2c41ab77de0031",
 * "3d81ba0c5f7a2210") are deliberately NOT used as expectations — §4.2 gives
 * no encoding those values could have been computed with, so they are
 * illustrative, and re-using them here would be fabricated evidence
 * (AGENTS §6).
 */

import { describe, expect, it } from "vitest";

import {
  FNV1A64_OFFSET_BASIS,
  FNV1A64_PRIME,
  fnv1a64,
  fnv1a64Hex,
  isIntegrityValueHex,
  isRenderedIntegrityValueHex,
} from "@/services/save/integrity";

/* ------------------------------------------------------------------ *
 * helpers (test-local; deterministic only — no Math.random, no clock) *
 * ------------------------------------------------------------------ */

/** The exact octet string a published ASCII vector stands for. */
function asciiBytes(text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code > 0x7f) throw new Error("asciiBytes: non-ASCII input");
    bytes[i] = code;
  }
  return bytes;
}

/** A fixed-seed LCG (numbers): deterministic inputs, not Math.random. */
function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state;
  };
}

/**
 * The second, dead-simple implementation — the differential oracle.
 * Deliberately structured differently from `integrity.ts`: `h % 2^64` by
 * division instead of `h & MASK` by bitmask, and a hand-rolled nibble-by-
 * division hex render instead of `toString(16).padStart(16, "0")`. Same spec
 * (the Wikipedia pseudocode cited in the header), independent transcription:
 * a transcription bug in one implementation shows as disagreement on the
 * random corpus, which shared-structure copies could not catch.
 */
function referenceFnv1a64Hex(bytes: Uint8Array): string {
  const MOD_2_64 = 18446744073709551616n; // 2^64, spelled in full
  const BASIS_DEC = 14695981039346656037n; // decimal spelling of the basis
  const PRIME_DEC = 1099511628211n; // decimal spelling of the prime
  let h = BASIS_DEC;
  for (let i = 0; i < bytes.length; i += 1) {
    h ^= BigInt(bytes[i] as number);
    h %= MOD_2_64; // wrap after XOR (no-op, but the spec wraps both steps)
    h = (h * PRIME_DEC) % MOD_2_64;
  }
  const digits = "0123456789abcdef";
  let out = "";
  for (let nibble = 0; nibble < 16; nibble += 1) {
    out = digits[Number(h % 16n)] + out;
    h /= 16n;
  }
  return out;
}

/* ------------------------------------------------------------------ *
 * 1. Published vectors (primary source)                               *
 * ------------------------------------------------------------------ */

/** `fnv1a_64_vector[]` rows from test_fnv.c (URLs in the file header). */
const PUBLISHED_VECTORS: ReadonlyArray<readonly [text: string, expected: string]> = [
  ["", "cbf29ce484222325"],
  ["a", "af63dc4c8601ec8c"],
  ["b", "af63df4c8601f1a5"],
  ["c", "af63de4c8601eff2"],
  ["d", "af63d94c8601e773"],
  ["e", "af63d84c8601e5c0"],
  ["f", "af63db4c8601ead9"],
  ["fo", "08985907b541d342"],
  ["foo", "dcb27518fed9d577"],
  ["foob", "dd120e790c2512af"],
  ["fooba", "cac165afa2fef40a"],
  ["foobar", "85944171f73967e8"],
];

describe("fnv1a64/fnv1a64Hex — published reference vectors", () => {
  it.each(PUBLISHED_VECTORS)("fnv1a64Hex(%j) === %j", (text, expected) => {
    expect(fnv1a64Hex(asciiBytes(text))).toBe(expected);
  });

  it("constants agree in BOTH spellings (hex source vs decimal source)", () => {
    // Cross-check the hex literals `integrity.ts` declares against the
    // decimal values published by the Wikipedia parameter table — a typo in
    // either spelling cannot pass both directions.
    expect(FNV1A64_OFFSET_BASIS).toBe(14695981039346656037n);
    expect(FNV1A64_PRIME).toBe(1099511628211n);
    expect(FNV1A64_OFFSET_BASIS).toBe(0xcbf29ce484222325n);
    expect(FNV1A64_PRIME).toBe(0x100000001b3n);
    // And the empty-input vector equals the offset basis itself.
    expect(fnv1a64(new Uint8Array(0))).toBe(FNV1A64_OFFSET_BASIS);
  });

  it("renders 16 digits even when the top byte of the digest is 0x00", () => {
    // "fo" → 0x08985907b541d342: the published digest starts with a zero
    // nibble. An implementation without zero-padding renders 15 digits here
    // — this vector is the padding control (AGENTS §6: the expected value
    // cannot coincide with the buggy one).
    const rendered = fnv1a64Hex(asciiBytes("fo"));
    expect(rendered).toHaveLength(16);
    expect(rendered).toBe("08985907b541d342");
  });
});

/* ------------------------------------------------------------------ *
 * 2. Differential oracle against the inline reference                 *
 * ------------------------------------------------------------------ */

describe("differential oracle — integrity.ts vs an independent transcription", () => {
  it("agrees on every single byte value 0x00…0xff", () => {
    const disagreements: number[] = [];
    for (let byte = 0; byte <= 0xff; byte += 1) {
      const bytes = new Uint8Array([byte]);
      if (fnv1a64Hex(bytes) !== referenceFnv1a64Hex(bytes)) disagreements.push(byte);
    }
    expect(disagreements).toEqual([]);
  });

  it("agrees on 400 seeded random buffers, lengths 0…512, full byte range", () => {
    const next = lcg(0x5eed_2026);
    const disagreements: string[] = [];
    let sawEmpty = false;
    let sawLong = false;
    for (let caseNo = 0; caseNo < 400; caseNo += 1) {
      const length = caseNo === 0 ? 0 : next() % 513;
      sawEmpty ||= length === 0;
      sawLong ||= length > 255;
      const bytes = new Uint8Array(length);
      for (let i = 0; i < length; i += 1) bytes[i] = next() & 0xff;
      const mine = fnv1a64Hex(bytes);
      const theirs = referenceFnv1a64Hex(bytes);
      if (mine !== theirs) disagreements.push(`len=${length}: ${mine} vs ${theirs}`);
      expect(mine).toMatch(/^[0-9a-f]{16}$/); // render contract, every case
    }
    expect(disagreements).toEqual([]);
    // Control: the corpus actually varied the thing it claims to vary.
    expect(sawEmpty).toBe(true);
    expect(sawLong).toBe(true);
  });

  it("agrees on the published vectors too (oracle sanity)", () => {
    for (const [text, expected] of PUBLISHED_VECTORS) {
      expect(referenceFnv1a64Hex(asciiBytes(text))).toBe(expected);
    }
  });
});

/* ------------------------------------------------------------------ *
 * 3. Discrimination enumerations (every position, not a sample)       *
 * ------------------------------------------------------------------ */

describe("digest discrimination — enumerated mutations, per AGENTS §6", () => {
  const next = lcg(0xcafe_f00d);
  const BASE_LEN = 251;
  const BASE = new Uint8Array(BASE_LEN);
  for (let i = 0; i < BASE_LEN; i += 1) BASE[i] = 0x20 + (next() % 95);
  const BASE_HEX = fnv1a64Hex(BASE);

  it("every single-position byte change (all 251 positions × 94 values) changes the digest", () => {
    // FNV-1a guarantees this: after the changed octet the two states differ
    // in the low byte, XOR-then-multiply by the ODD prime is a bijection on
    // u64, and the identical suffix applies identical bijections — so equal
    // digests are impossible. The enumeration is the point, not a sample.
    const survivors: string[] = [];
    for (let position = 0; position < BASE_LEN; position += 1) {
      for (let delta = 1; delta < 95; delta += 1) {
        const mutated = Uint8Array.from(BASE);
        const original = BASE[position] as number;
        mutated[position] = 0x20 + ((original - 0x20 + delta) % 95);
        if (fnv1a64Hex(mutated) === BASE_HEX) survivors.push(`pos=${position} delta=${delta}`);
      }
    }
    expect(survivors).toEqual([]);
  });

  it("no truncation survives: every proper prefix (all 251 lengths) digests differently", () => {
    // §4.2 "It buys: detection of a truncated, partially-committed, or
    // bit-flipped record" (12-save.md:383) — exercised over every prefix,
    // not a spot check.
    const collisions: number[] = [];
    for (let length = 0; length < BASE_LEN; length += 1) {
      if (fnv1a64Hex(BASE.subarray(0, length)) === BASE_HEX) collisions.push(length);
    }
    expect(collisions).toEqual([]);
  });

  it("appended bytes always change the digest (all 95 printable appends)", () => {
    const survivors: number[] = [];
    for (let byte = 0x20; byte <= 0x7e; byte += 1) {
      const extended = new Uint8Array(BASE.length + 1);
      extended.set(BASE);
      extended[BASE.length] = byte;
      if (fnv1a64Hex(extended) === BASE_HEX) survivors.push(byte);
    }
    expect(survivors).toEqual([]);
  });

  it("zero bytes are not transparent (the FNV-0 degeneracy the 1a basis avoids)", () => {
    const empty = fnv1a64Hex(new Uint8Array(0));
    const one = fnv1a64Hex(new Uint8Array([0x00]));
    const two = fnv1a64Hex(new Uint8Array([0x00, 0x00]));
    expect(one).not.toBe(empty);
    expect(two).not.toBe(one);
    expect(two).not.toBe(empty);
  });
});

/* ------------------------------------------------------------------ *
 * 4. The stored-value shape check (12-save.md:365)                    *
 * ------------------------------------------------------------------ */

describe("isIntegrityValueHex — both directions", () => {
  it("accepts 16 hex digits, lowercase (the render) and uppercase (stored-shape tolerance)", () => {
    expect(isIntegrityValueHex("08985907b541d342")).toBe(true);
    expect(isIntegrityValueHex("9F2C41AB77DE0031")).toBe(true); // shape only;
    // case-insensitive SHAPE — comparison of values stays exact in the
    // pipeline (see integrity.ts header, 12-save.md:365 note).
  });

  it("rejects every wrong shape: wrong length, non-hex, empty, spaced, unicode digits", () => {
    const illegal = [
      "",
      "0",
      "08985907b541d34", // 15 — the unpadded-render bug's own output
      "08985907b541d3421", // 17
      "08985907b541d34g", // non-hex character
      "08985907b541d34 ", // trailing space
      " 8985907b541d342", // leading space
      "08985907b541d34200", // 18
      "٠١٢٣٤٥٦٧٨٩٠١٢٣٤٥", // 16 chars, but Arabic-Indic digits, not hex
    ];
    for (const value of illegal) {
      expect(isIntegrityValueHex(value), JSON.stringify(value)).toBe(false);
    }
  });

  it("accepts exactly the renders fnv1a64Hex produces (round contract)", () => {
    const next = lcg(0xbadf00d);
    for (let caseNo = 0; caseNo < 200; caseNo += 1) {
      const bytes = new Uint8Array(next() % 64);
      for (let i = 0; i < bytes.length; i += 1) bytes[i] = next() & 0xff;
      expect(isIntegrityValueHex(fnv1a64Hex(bytes))).toBe(true);
    }
  });
});

/* ------------------------------------------------------------------ *
 * 5. The write-side shape check (construct side of the §7.4 :882 split)*
 * ------------------------------------------------------------------ */

describe("isRenderedIntegrityValueHex — the write side is stricter than the parse side", () => {
  it("accepts the lowercase render and refuses the uppercase one parse tolerates", () => {
    // Both directions (AGENTS §6). The asymmetry is the point: a value the
    // render cannot produce must not be authorable, while the same value
    // stays decodable as stored data (12-save.md:365 shape; §7.4 :882).
    expect(isRenderedIntegrityValueHex("08985907b541d342")).toBe(true);
    expect(isRenderedIntegrityValueHex("9F2C41AB77DE0031")).toBe(false);
    expect(isIntegrityValueHex("9F2C41AB77DE0031")).toBe(true); // parse: unchanged
    // Mixed case is not the render either — the render is all-lowercase.
    expect(isRenderedIntegrityValueHex("08985907b541d34A")).toBe(false);
    expect(isIntegrityValueHex("08985907b541d34A")).toBe(true);
  });

  it("still refuses every wrong shape, and accepts every published render", () => {
    for (const illegal of ["", "0", "08985907b541d34", "08985907b541d3421", "08985907b541d34g"]) {
      expect(isRenderedIntegrityValueHex(illegal), JSON.stringify(illegal)).toBe(false);
    }
    for (const [text, expected] of PUBLISHED_VECTORS) {
      expect(expected).toMatch(/^[0-9a-f]{16}$/); // the published rows are lowercase
      expect(isRenderedIntegrityValueHex(fnv1a64Hex(asciiBytes(text)))).toBe(true);
    }
  });
});
