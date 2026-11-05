/**
 * `services/save/integrity.ts` — the integrity checksum of `12-save.md` §4.2.
 *
 * What §4.2 pins (`12-save.md:381`): the checksum "is computed over a
 * **canonical serialisation** of `payload` (deterministic key order, integers
 * where integers are declared) with a 64-bit FNV-1a, chosen so the save
 * service carries no cryptographic dependency and matches the hashing family
 * already in `core` (R-16.5 uses FNV-1a/xxHash64)". The stored form is the
 * 16-hex-digit `value` (§4 sketch, `12-save.md:365`), and §4.3's examples
 * render it lowercase (`12-save.md:404`, `12-save.md:432`). §4.3's own hex
 * values are illustrative and are not hash expectations — nothing here is
 * derived from them.
 *
 * **Input contract: bytes, not payloads.** FNV-1a consumes octets; the
 * payload→octets decision is owned by `canonical.ts`, whose encoding was
 * RULED by the coordinator on 2026-11-04: **RFC 8785 (JCS)** — its §3.2.3
 * supplies the "deterministic key order" and its §3.2.2.3 the "integers
 * where integers are declared" that §4.2 (`12-save.md:381`) pins, and its
 * §3.2.4 fixes the byte form as UTF-8 (not the sim's UTF-16 fold). This
 * module still hashes a bare `Uint8Array` — one job, one layer — and the
 * caller (the write path, which "recompute[s] `next.integrity` over
 * `next.payload` **inside** this transaction", §8.3, `12-save.md:944`; the
 * loader, which "recompute[s] the canonical FNV-1a over `payload`; compare
 * to `envelope.integrity.value`", §7.1 step 2, `12-save.md:826`) supplies
 * the canonical bytes via `canonicalPayload`.
 *
 * What this check buys — and the four things it must never be described as
 * buying — are §4.2 verbatim, `12-save.md:383-390`: truncation / partial
 * commit / bit-flip detection only; no authenticity (no signature, no key);
 * no schema validity (validation is the separate §7 step); no protection
 * against a bug writing a wrong-but-consistent value; and cross-engine
 * equality is not asserted — it is computed and verified in one runtime.
 * A mismatch is failure class F2 (§7.3, `12-save.md:850`; §9.1 detector 2,
 * `12-save.md:1005`).
 *
 * Determinism hygiene (AGENTS §4): `BigInt` arithmetic is exact; iteration is
 * over the indexed byte order supplied by the caller; no wall-clock, no
 * `Math.random`, no key-order iteration. The constants are public-domain
 * algorithm parameters, not gameplay numbers with an `R-*` owner.
 *
 * Algorithm parameters verified against primary sources (2026-11-04):
 * - FNV-1a 64-bit offset basis `0xcbf29ce484222325` and prime
 *   `0x100000001b3`, and the FNV-1a octet order (XOR, then multiply):
 *   https://en.wikipedia.org/wiki/Fowler%E2%80%93Noll%E2%80%93Vo_hash_function
 * - The reference distribution (public domain) and its validated test-vector
 *   file, named by the FNV reference page
 *   (https://www.isthe.com/chongo/tech/comp/fnv/ — "test_fnv.c — (FNV test
 *   vectors) … The test_fnv.c file contains validated test vectors"):
 *   https://raw.githubusercontent.com/lcn2/fnv/master/test_fnv.c , array
 *   `fnv1a_64_vector[]` (the vectors are asserted in
 *   `tests/save/format/integrity.test.ts`).
 */

/**
 * FNV-1a 64-bit offset basis — the seed every checksum starts from
 * (`0xcbf29ce484222325`; decimal 14695981039346656037). Public-domain
 * algorithm constant; source cited in this file's header. The empty input
 * hashes to this value (verified vector: `fnv1a_64_vector[]` index 0,
 * `""` → `0xcbf29ce484222325`).
 */
export const FNV1A64_OFFSET_BASIS = 0xcbf29ce484222325n;

/**
 * FNV-1a 64-bit prime (`0x100000001b3`; decimal 1099511628211). Public-domain
 * algorithm constant; source cited in this file's header.
 */
export const FNV1A64_PRIME = 0x100000001b3n;

/** The 64-bit wrap mask — every fold is masked to stay inside a u64. */
const MASK64 = 0xffffffffffffffffn;

/**
 * `12`'s integrity `value`: exactly 16 hex digits, either case accepted at
 * the structural boundary — §4 (`12-save.md:365`) fixes "16-hex-digit" and
 * the §4.3 examples render lowercase (`:404`, `:432`), while case-sensitivity
 * of the stored string is not stated. Parsing accepts either case
 * (`envelope.ts`); the loader's comparison (§7.1 step 2, `12-save.md:826`)
 * is exact against the lowercase rendering this module produces, so a
 * differently-cased stored value fails as F2 rather than being silently
 * normalised.
 *
 * PARSE SIDE ONLY. The write side has its own stricter check,
 * `isRenderedIntegrityValueHex` below — the asymmetry is deliberate (§7.4:882:
 * construct loud, parse recoverable).
 */
const INTEGRITY_HEX_16 = /^[0-9a-fA-F]{16}$/;

/**
 * The **write-side** shape of `integrity.value`: exactly 16 **lowercase** hex
 * digits — the one form `fnv1a64Hex` can produce (§4, `12-save.md:365`;
 * lowercase per the §4.3 examples, `:404`/`:432`).
 *
 * Stricter than `INTEGRITY_HEX_16` by design. `constructEnvelope` copies the
 * value verbatim and the loader compares the recomputed lowercase render
 * byte-for-byte (§7.1 step 2, `12-save.md:826`), so accepting an uppercase
 * digest at construct would author a checksum its own render can never
 * reproduce — a guaranteed false F2 on a healthy save, discovered only when
 * the record is loaded. Loud here, recoverable there (the §7.4 `:882` split).
 */
const INTEGRITY_HEX_16_RENDER_FORM = /^[0-9a-f]{16}$/;

/**
 * FNV-1a over an octet stream: per byte, `h = (h XOR byte)`, then
 * `h = h * FNV1A64_PRIME`, each step wrapped to 64 bits (§4.2 names the
 * algorithm, `12-save.md:381`; octet order per the primary sources cited in
 * this file's header). Deterministic for the same bytes by construction:
 * `BigInt` arithmetic is exact and the loop order is the input's own.
 */
export function fnv1a64(bytes: Uint8Array): bigint {
  let h = FNV1A64_OFFSET_BASIS;
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] as number;
    h = ((h ^ BigInt(byte)) * FNV1A64_PRIME) & MASK64;
  }
  return h;
}

/**
 * Render the §4.2 checksum for `envelope.integrity.value`: the FNV-1a-64 of
 * the canonical payload bytes as exactly **16 lowercase hex digits,
 * zero-padded** (§4, `12-save.md:365`; lowercase per the §4.3 examples,
 * `:404`/`:432`). Zero-padding is load-bearing: 1/256 of digests have a
 * leading zero byte, and a truncated 15-digit render would change the
 * stored value (`tests/save/format/integrity.test.ts` pins it with the
 * reference vector `"fo"` → `08985907b541d342`).
 */
export function fnv1a64Hex(bytes: Uint8Array): string {
  return fnv1a64(bytes).toString(16).padStart(16, "0");
}

/**
 * Structural check of a stored `integrity.value`: the 16-hex-digit shape of
 * §4 (`12-save.md:365`). Used by `envelope.ts` when parsing; it verifies the
 * *shape*, never recomputes — recomputation and comparison are the loader's
 * pipeline step (§7.1 step 2, `12-save.md:826`).
 */
export function isIntegrityValueHex(value: string): boolean {
  return INTEGRITY_HEX_16.test(value);
}

/**
 * Structural check of an `integrity.value` about to be **written**: the
 * lowercase 16-hex form `fnv1a64Hex` renders (§4, `12-save.md:365`). Used by
 * `constructEnvelope` only — the parse side keeps the case-tolerant
 * `isIntegrityValueHex` above, because a stored record is user data that must
 * stay recoverable (§7.4, `12-save.md:882`), while a build that authors a
 * value it can never re-render is a programming error and fails loudly.
 */
export function isRenderedIntegrityValueHex(value: string): boolean {
  return INTEGRITY_HEX_16_RENDER_FORM.test(value);
}
