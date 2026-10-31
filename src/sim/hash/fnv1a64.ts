/**
 * `sim/hash/fnv1a64` — the 64-bit FNV-1a primitive `R-16.5` names (`01` R-16.5:
 * "a 64-bit FNV-1a (or xxHash64)"). This file owns only the fold primitive; the
 * *domain* and its order are `stateHash`'s and `02` §7.4's.
 *
 * FNV-1a processes a byte stream: `h = (h XOR byte) * FNV_PRIME`, with the
 * initial word `FNV_OFFSET_BASIS`. The constants below are the FNV-1a 64-bit
 * parameters, which are public-domain algorithm constants rather than gameplay
 * numbers — they have no `R-*` owner and are not restated from a rule.
 *
 * Determinism (`AGENTS.md` §4): `BigInt` arithmetic is exact and has no
 * order dependence beyond the byte order this module fixes. No wall-clock or
 * unseeded-randomness source (R-16.3), no `Array.sort`, and no object/`Map`/`Set`
 * key-order iteration appears here; only integer ops.
 */

/** The FNV-1a 64-bit offset basis (public-domain algorithm constant). */
export const FNV1A64_OFFSET_BASIS = 0xcbf29ce484222325n;

/** The FNV-1a 64-bit prime (public-domain algorithm constant). */
export const FNV1A64_PRIME = 0x100000001b3n;

/** The 64-bit mask, so every fold stays inside a u64. */
const MASK64 = 0xffffffffffffffffn;

/**
 * Fold one byte into an FNV-1a 64 hash: XOR the byte into the low byte, then
 * multiply by the prime and mask to 64 bits.
 */
export function fnv1a64Byte(hash: bigint, byte: number): bigint {
  return ((hash ^ BigInt(byte & 0xff)) * FNV1A64_PRIME) & MASK64;
}

/**
 * Fold a 64-bit unsigned integer into the hash, low byte first, so every bit of
 * the input reaches the fold. Inputs are masked to 64 bits, so a caller cannot
 * smuggle a wider value into the digest.
 */
export function fnv1a64U64(hash: bigint, value: bigint): bigint {
  const masked = value & MASK64;
  let h = hash;
  for (let shift = 0n; shift < 64n; shift += 8n) {
    h = fnv1a64Byte(h, Number((masked >> shift) & 0xffn));
  }
  return h;
}

/**
 * Fold a JS number into the hash. Sim state is stored as IEEE-754 doubles
 * (`R-16.6`), and the digest must be sensitive to a bit-level change, so the
 * number is folded through its IEEE-754 byte image via a `Float64Array` view —
 * not through `Number.toString`, whose formatting is not stable enough for a
 * divergence detector.
 */
export function fnv1a64Number(hash: bigint, value: number): bigint {
  const buffer = new ArrayBuffer(8);
  new Float64Array(buffer)[0] = value;
  const bytes = new Uint8Array(buffer);
  let h = hash;
  for (let i = 0; i < bytes.length; i += 1) {
    h = fnv1a64Byte(h, bytes[i]!);
  }
  return h;
}

/**
 * Fold a JS string's UTF-16 code units into the hash, two bytes each in
 * little-endian order. Used for the content version (`R-16.8`), whose bytes are
 * the only thing about it that matters — the hash asserts a content change, not
 * a particular string.
 */
export function fnv1a64String(hash: bigint, value: string): bigint {
  let h = hash;
  for (let i = 0; i < value.length; i += 1) {
    h = fnv1a64Byte(h, value.charCodeAt(i) & 0xff);
    h = fnv1a64Byte(h, (value.charCodeAt(i) >> 8) & 0xff);
  }
  return h;
}
