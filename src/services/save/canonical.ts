/**
 * `src/services/save/canonical.ts` — the canonical serialisation of §4.2,
 * per the coordinator's ruling of 2026-11-04 (task-1 fix round): the scheme
 * is **RFC 8785, the JSON Canonicalization Scheme (JCS)**,
 * https://www.rfc-editor.org/rfc/rfc8785.txt. Not an invention: the two
 * properties `12-save.md:381` pins are held by TWO modules, not by JCS alone —
 *
 *   - "deterministic key order" (§4.2 `12-save.md:381`)
 *       = RFC 8785 §3.2.3: object properties sorted recursively by raw
 *         (unescaped) UTF-16 code-unit value (`Object.keys(o).sort()`'s
 *         default comparator is exactly that unsigned-code-unit "<"
 *         ordering), arrays scanned for nested objects but element order
 *         MUST NOT change (§3.2.3, third bullet).
 *   - "integers where integers are declared" (§4.2 `12-save.md:381`) is NOT
 *       a JCS property, and an earlier draft of this header said otherwise:
 *       §3.2.2.3 (ECMA-262 §7.1.12.1) drops the fraction only for a double that
 *       IS integer-valued — `612.0` → "612" (verified; the §4.3 example :412) —
 *       while `9800.5` stays "9800.5". That rule is `validate.ts`'s ladder.
 *
 * The rest of the scheme, each clause cited to the spec section that states
 * it (all read from the fetched RFC text, not from memory):
 *   - §3.2.1  no whitespace between tokens;
 *   - §3.2.2.1 literals render as null/true/false;
 *   - §3.2.2.2 strings (and property names): ASCII controls as lowercase
 *             \uhhhh except the five predefined escapes; \\ and \" escaped;
 *             everything else — including non-ASCII — "as is". That is
 *             exactly JSON.stringify's behaviour, which the spec builds on
 *             (RFC §1);
 *   - §3.2.2.2 note: a lone surrogate MUST cause an error — thrown below;
 *   - §3.2.2.3 note: NaN/±Infinity MUST cause an error — thrown below;
 *   - RFC §1 input constraint to the I-JSON/RFC 7493 subset + the ruling:
 *             values outside the JSON domain (undefined, function, symbol,
 *             BigInt) — including undefined-valued object properties and
 *             array holes, which JSON.stringify silently coerces — MUST
 *             throw. The save documents' value grammar (12-save.md §5,
 *             §5.2:504-518) is total inside these types; anything else is
 *             a write-path bug and fails loudly on the §7.4:882 loud side
 *             (same contract as `constructEnvelope`). Exotic objects — Date,
 *             Map, Set, a class instance, a boxed primitive — are outside
 *             that subset as well and MUST throw for the same reason: their
 *             state is not in own enumerable properties, so `Object.keys`
 *             renders every one of them `{}` and a Map carrying entries would
 *             digest identically to an empty one (a collision, i.e. coercion
 *             — the opposite of what a checksum is for, §4.2:383). A
 *             null-prototype object is plain data and stays legal.
 *   - §3.2.4  the final string is encoded as UTF-8 — via TextEncoder here.
 *             NOT the sim's UTF-16 code-unit fold (`src/sim/hash/fnv1a64.ts`):
 *             "matches the hashing family already in `core`" (§4.2:381) is
 *             about the FNV-1a ALGORITHM (R-16.5), not the tape's string
 *             mapping — save is not the replay tape (12 §1.2; ruling).
 *
 * Composition (§4.2:381 scope "…of `payload`"): the write path composes
 * `canonicalPayload(payload)` → `fnv1a64Hex` → `integrity.value` inside the
 * save transaction (12-save.md:944; §6.5:717 for write-back), and the loader
 * recomputes and compares at §7.1 step 2 (12-save.md:826). No dependency is
 * added: the npm `canonicalize` package (RFC Appendix G) was rejected by the
 * ruling — two approved deps only (12-save.md:381 "carries no cryptographic
 * dependency" :383-384); this file is the ~40-line canonicalizer of RFC
 * Appendix A plus the mandated error paths.
 */

/**
 * The JSON value domain that the runtime enforces (RFC 8785 §1: RFC 7493
 * I-JSON data as an ECMAScript value tree). Exported as the documented
 * contract; the public functions below take `unknown` because parsed saves
 * arrive untyped and TS gives the §5 doc INTERFACES no implicit index
 * signature (structural assignability to this arm is not statically checkable
 * from an interface) — the runtime checks are authoritative, not the type.
 *
 * The object arm widens to `| undefined` purely so OPTIONAL properties of the
 * §5 documents (`firstCompletedAt?`, `12-save.md:472` — the D5 `ProgressDoc`
 * declaration; the historically optional envelope fields, `12-save.md:667-683`
 * — the §6.5 `1.0` example) type-check — with `exactOptionalPropertyTypes` a
 * present optional has value type `number | undefined` when extracted, and
 * "absent" is the ONLY legal state for an absent one (the docs grammar).
 * A PRESENT-but-undefined property is still out of the parsed-JSON domain and
 * throws at runtime (`serializeObject` below; RFC §1 + coordinator ruling).
 */
export type JSONValue =
  | null
  | boolean
  | number
  | string
  | readonly JSONValue[]
  | { readonly [key: string]: JSONValue | undefined };

/** RFC 8785 §3.2.4: one UTF-8 encoder is enough; TextEncoder is stateless. */
const UTF8 = new TextEncoder();

/** RFC 8785 §3.2.2.2 note — lone surrogates break signatures; MUST error. */
function assertNoLoneSurrogate(value: string, path: string): void {
  for (let i = 0; i < value.length; i += 1) {
    const unit = value.charCodeAt(i);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const trail = i + 1 < value.length ? value.charCodeAt(i + 1) : 0;
      if (trail < 0xdc00 || trail > 0xdfff) {
        throw new Error(
          `canonical JSON: ${path}: unpaired high surrogate at index ${i} (RFC 8785 §3.2.2.2)`,
        );
      }
      i += 1; // the trail unit belongs to this code point
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      throw new Error(
        `canonical JSON: ${path}: unpaired low surrogate at index ${i} (RFC 8785 §3.2.2.2)`,
      );
    }
  }
}

/**
 * RFC 8785 §1 takes RFC 7493 (I-JSON) data as its input, and a JSON object is
 * a **data container**: its content is its own enumerable properties. An
 * exotic object keeps its content elsewhere (internal slots, private fields),
 * so serializing it by `Object.keys` would emit `{}` for all of them — two
 * different values sharing one §4.2 digest. Rejected loudly here, like every
 * other out-of-domain value (ruling; §7.4:882).
 *
 * `null` prototype is legal INPUT: `Object.create(null)` has no exotic
 * behaviour, only an absent `Object.prototype` — a legal JSON-domain value
 * that parse NEITHER produces NOR requires. The envelope copies are ordinary
 * objects: both copy sites use `Object.fromEntries` (`envelope.ts:296`,
 * `:457`) — normal `Object.prototype`; the "CreateDataProperty semantics"
 * note at `envelope.ts:454-456` is about `__proto__`-KEY safety (the copy
 * defines a stored `__proto__` as a data property instead of routing it
 * through a `[[Set]]`), not prototype elision.
 * Arrays never reach here: the caller routes them to `serializeArray`.
 */
function assertPlainJsonObject(value: object, path: string): void {
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype === Object.prototype || prototype === null) return;
  const name: unknown = (value as { readonly constructor?: { readonly name?: unknown } })
    .constructor?.name;
  const label = typeof name === "string" && name.length > 0 ? `${name} instance` : "exotic object";
  throw new Error(
    `canonical JSON: ${path}: ${label} is not a JSON object (RFC 8785 §1; RFC 7493 data)`,
  );
}

function serialize(value: unknown, path: string): string {
  if (value === null) return "null"; // RFC 8785 §3.2.2.1
  switch (typeof value) {
    case "boolean":
      return value ? "true" : "false"; // §3.2.2.1
    case "string":
      // §3.2.2.2: JSON.stringify's escapes already are the mandated set;
      // the only divergence from stringify is the mandated surrogate error.
      assertNoLoneSurrogate(value, path);
      return JSON.stringify(value);
    case "number":
      // §3.2.2.3 + ECMA-262 §7.1.12.1 — String(n) IS that algorithm, incl.
      // -0 → "0". NaN/±Infinity MUST error (spec note); they are impossible
      // after §7.4:879 repair, so reaching this is a write-path bug.
      if (!Number.isFinite(value)) {
        throw new Error(
          `canonical JSON: ${path}: ${String(value)} is not a JSON number (RFC 8785 §3.2.2.3)`,
        );
      }
      return String(value);
    case "object":
      // TS cannot remove `readonly JSONValue[]` from a union through
      // Array.isArray (the readonly-narrowing gap), so the object branch
      // states what the domain analysis already guarantees.
      if (Array.isArray(value)) return serializeArray(value, path);
      assertPlainJsonObject(value, path);
      return serializeObject(value as { readonly [key: string]: JSONValue | undefined }, path);
    default:
      // undefined / function / symbol / bigint — outside the JSON domain
      // (RFC 8785 §1 input constraint; coordinator ruling): throw, where
      // JSON.stringify would coerce (drop the property / emit null).
      throw new Error(`canonical JSON: ${path}: ${typeof value} is not a JSON value (RFC 8785 §1)`);
  }
}

function serializeArray(value: readonly JSONValue[], path: string): string {
  const parts: string[] = [];
  for (let i = 0; i < value.length; i += 1) {
    // Array holes are `undefined` in disguise; JSON.stringify would emit
    // null for them — out of domain, so throw (ruling).
    if (!(i in value)) {
      throw new Error(`canonical JSON: ${path}[${i}]: array hole (RFC 8785 §1)`);
    }
    const element = value[i] as JSONValue; // presence checked above
    parts.push(serialize(element, `${path}[${i}]`)); // element order preserved (§3.2.3)
  }
  return `[${parts.join(",")}]`;
}

function serializeObject(
  value: { readonly [key: string]: JSONValue | undefined },
  path: string,
): string {
  // §3.2.3: raw (unescaped) key strings sorted by UTF-16 code-unit value —
  // Array.prototype.sort's default comparator is exactly that ordering.
  const keys = Object.keys(value).sort();
  const parts: string[] = [];
  for (const key of keys) {
    const keyPath = `${path}.${key}`;
    assertNoLoneSurrogate(key, `${keyPath} (property name)`); // §3.2.2.2 covers names
    const child = value[key];
    if (child === undefined) {
      // JSON.stringify drops such properties; JCS input is plain parsed
      // JSON where this cannot occur — a live undefined is a write-path bug.
      throw new Error(`canonical JSON: ${keyPath}: undefined property value (RFC 8785 §1)`);
    }
    parts.push(`${JSON.stringify(key)}:${serialize(child, keyPath)}`);
  }
  return `{${parts.join(",")}}`;
}

/**
 * The canonical JSON TEXT of `value` (RFC 8785 §3.2.1–§3.2.3 applied; §3.2.4
 * encoding left to `canonicalPayload`). `value` must be in the `JSONValue`
 * domain above — enforced at runtime; throws exactly at the spec-mandated
 * error paths (lone surrogates, non-finite numbers, non-JSON values) plus the
 * out-of-domain exotic objects `assertPlainJsonObject` rejects.
 *
 * `toJSON` is deliberately NEVER invoked, and that omission is a decision, not
 * an oversight: RFC 8785's NORMATIVE text never mentions it — §3.2.2 serializes
 * own enumerable properties structurally — and it appears only in the
 * informative Appendix A. A save payload is parsed JSON (§5's grammar), so
 * nothing in the legal domain carries a `toJSON`; honouring one would let a
 * hostile record decide what its own digest covers, which is the opposite of
 * what §4.2's checksum is for. Recorded the same way in
 * `docs/evidence/M8/M8-REPORT.md:164` (row (a); :161 before the §1 honesty
 * rewrite of the same round, which grew that section by 3 lines — the cite was
 * re-pointed here rather than left pointing at a moved line) ("the RFC's `toJSON` path
 * is deliberately NOT implemented (§8-minimal)"). What is NOT true is the wording that
 * accompanied it: no code path invokes `toJSON`, but the word does appear here, and
 * only here — prose, never a call (4 mentions, all inside this comment).
 */
export function canonicalJSONString(value: unknown): string {
  return serialize(value, "$");
}

/**
 * `12-save.md` §4.2: the canonical serialisation of a save `payload`, as
 * UTF-8 bytes (RFC 8785 §3.2.4) ready for `fnv1a64` (integrity.ts). This is
 * the §4.2 checksum input: `integrity.value = fnv1a64Hex(canonicalPayload(payload))`,
 * composed by the write path (12-save.md:944) and recomputed+compared by the
 * loader (§7.1 step 2, 12-save.md:826).
 */
export function canonicalPayload(payload: unknown): Uint8Array {
  return UTF8.encode(canonicalJSONString(payload));
}
