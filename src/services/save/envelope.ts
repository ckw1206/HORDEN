/**
 * `services/save/envelope.ts` — construct + structural parse of the save
 * envelope, `12-save.md` §4 (`12-save.md:355-369`).
 *
 * The envelope is "the unit of integrity, versioning, and recovery; the
 * payload inside is a domain document (§5)" (`12-save.md:353`). This module
 * owns its **shape** — nothing else:
 *
 * - `constructEnvelope` is the build side. It validates every declared field,
 *   copies only the declared fields ("the build writes only the fields it
 *   declares", §7.4, `12-save.md:867`), and **fails loudly** — construction
 *   is write-path code, and a malformed envelope reaching it is a programming
 *   error, so it throws naming the field (the loud/quiet split between
 *   content/build validation and save/load recovery is §7.4's own boundary,
 *   `12-save.md:882`; diagnostics naming the field follow §7.5, `12-save.md:889`).
 *   `integrity.value` is an **input**: §8.3 fixes "next.integrity is
 *   recomputed over next.payload **inside** this transaction, just before
 *   step 3" (`12-save.md:944`) and §6.5 repeats it for the write-back path
 *   (`12-save.md:717`) — the recomposition `canonical.ts` → `integrity.ts` is
 *   the write path's (§8.3); the canonical encoding was RULED 2026-11-04 as
 *   RFC 8785 (JCS), implemented in `canonical.ts`. `contentVersion`
 *   is "a *reference*, not a copy" (§4.1, `12-save.md:375`) and the
 *   timestamps arrive from the write path: this module reads **no clock**
 *   (§4.1, `12-save.md:376`; R-16.3 keeps wall-clock out of anything the sim
 *   can reach).
 *
 * - `parseEnvelope` is the load side and is **recoverable: it returns a
 *   typed outcome and never throws** (§7.4's validation/repair boundary,
 *   `12-save.md:882`: "A save is user data and must be **recoverable**, so a
 *   save validation failure is repaired, never thrown, except where repair
 *   is impossible (F2/F4/F5/F6)" — contrast content validation, which "fails
 *   loudly and aborts"). A structural failure here is the loader's F2
 *   material: "an envelope that does not decode at all → F2" (§7.1 step 2,
 *   `12-save.md:826`; §9.1 detector 1, `12-save.md:1004`; §7.3, `12-save.md:850`).
 *
 *   Decode requires only what §7.1 steps 2–3 need before migration: a
 *   `major.minor` `saveVersion` (S6.1, `12-save.md:616`), an `integrity` of
 *   `algo: "fnv1a64"` with a 16-hex `value` (`12-save.md:364-365`), and an
 *   object `payload` (§7.4: a missing whole payload or a payload of the wrong
 *   top-level type is structural, "treat as **F2**", `12-save.md:874`). The
 *   other four fields are validated **when present** but tolerated when
 *   absent, because the chain must be able to receive historical records —
 *   the §6.5 `1.0` worked example has **no `domainSchemas` and no
 *   `createdAt`** (`12-save.md:667-683`; the step adds the `domainSchemas`
 *   map with `unlocks` at `"1.1"` and the rest `"1.0"` — `12-save.md:712-713`
 *   — and back-fills `createdAt` from the INPUT ENVELOPE's own `updatedAt`:
 *   "the step may read the *input envelope's own* field — it reads no clock",
 *   `12-save.md:715`), and a step "may not assume fields the 1.0 schema did
 *   not require" (S6.3.3, `12-save.md:645`).
 *
 *   Unknown fields are ignored (`12-save.md:866`) and never copied into the
 *   parsed envelope; all field failures are collected in one pass
 *   (`12-save.md:829`, `12-save.md:889`). Domain validation of `payload`
 *   is **not** here — §4.2: "A correct checksum says the bytes match what was
 *   written, not that the payload is well-formed. Validation is a separate
 *   pipeline step (§7)" (`12-save.md:388`); §7.1 steps 5–6 and the per-domain
 *   validators own it. Likewise the integrity **comparison** is the pipeline
 *   (§7.1 step 2, `12-save.md:826`) — parsing accepts an envelope whose value
 *   nobody has recomputed yet; it only requires the stored shape.
 */

import { isIntegrityValueHex, isRenderedIntegrityValueHex } from "./integrity";
import type { SaveEnvelope, SaveIntegrity } from "./types";

/* ------------------------------------------------------------------ *
 * Shared shape predicates                                             *
 * ------------------------------------------------------------------ */

/**
 * `major.minor` — "two non-negative integers separated by a dot" (S6.1.1,
 * `12-save.md:616`), the format shared by `saveVersion` and the per-domain
 * schema versions ("This rule applies identically to `saveVersion` and to
 * content `schemaVersion`", `12-save.md:620`; §6.2, `12-save.md:622-624`).
 * Leading-zero strictness is not stated in the doc; the parse takes the
 * permissive reading (any `\d+\.\d+`) so a legal-shaped string never
 * triggers an unnecessary F2 — the ordering rule of `12-save.md:620` is the
 * pipeline's comparison step, not this pattern.
 *
 * PARSE SIDE ONLY — the coordinator's §8 ruling of 2026-11-05 keeps this
 * permissive reading for stored records verbatim (the recoverable side of
 * §7.4:882; S6.3.3, `12-save.md:645` — a step "may not assume fields the 1.0
 * schema did not require", and historical records may carry any `\d+\.\d+`
 * a past build wrote). The build side has its own stricter pattern below.
 */
const MAJOR_MINOR = /^\d+\.\d+$/;

/**
 * The **write-side** `major.minor`: the same "two non-negative integers and a
 * dot" (S6.1.1, `12-save.md:616`) in canonical digit form — no leading zeros
 * (coordinator §8 ruling, 2026-11-05).
 *
 * Why the build must not emit a padded stamp: the chain walks by **string**
 * equality (`entry.from` vs the running version, `migrations/index.ts:155`)
 * while classification is numeric (`compareSaveVersions`, `:87-98`). A stamp
 * like `"01.0"` is numerically `1.0` but never string-equals the chain entry
 * `"1.0"`, so a build that authored one would turn its own save into a chain
 * gap → F5 refuse-and-start-fresh. Digit count alone is NOT bounded here —
 * the numeric bound that goes with it is `isSafeVersionComponents` below
 * (coordinator supplement ruling, same date).
 */
const MAJOR_MINOR_WRITE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

/**
 * The **write-side** bound on the components of a canonical stamp: each must
 * survive `Number()` exactly (coordinator ruling of 2026-11-05, the REV-03
 * supplement to `MAJOR_MINOR_WRITE` above).
 *
 * Measured reason, not roundness: `parseSaveVersion`
 * (`migrations/index.ts:71-75`) converts both components with `Number()` and
 * `compareSaveVersions` orders by them (`12-save.md:620`, "compare …
 * numerically"), while the chain matches positions by string (`:155`). Past
 * `Number.MAX_SAFE_INTEGER` the double is no longer exact — measured,
 * `Number("999999999999999999999999") === Number("999999999999999999999998")`
 * is `true` — so two DIFFERENT stamps this build could author collapse into
 * ONE numeric version and compare equal, which makes a stamp an unfaithful
 * identity for a chain position. That is a programming error ⇒ loud here; a
 * stored record keeps the permissive parse (§7.4:882; S6.3.3, `12-save.md:645`).
 *
 * `canonical` is only reached once `MAJOR_MINOR_WRITE` passed, so the split
 * yields exactly two components; under `noUncheckedIndexedAccess` the
 * `undefined` arm fails closed anyway — `Number(undefined)` is NaN, never a
 * safe integer.
 */
function isSafeVersionComponents(canonical: string): boolean {
  const [major, minor] = canonical.split(".");
  return Number.isSafeInteger(Number(major)) && Number.isSafeInteger(Number(minor));
}

/** A JSON-object-shaped container: non-null object, not an array. */
function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/**
 * epoch ms stamp: integer, finite, non-negative (§4 sketch, `12-save.md:361-362`).
 * PARSE SIDE ONLY — see `isEpochMsWrite` for the stricter build-side rule.
 */
function isEpochMs(value: unknown): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

/**
 * The **write-side** epoch-ms stamp: a `Number.isSafeInteger` ≥ 0
 * (§4 sketch, `12-save.md:361-362`). Stricter than `isEpochMs` above by the
 * same asymmetry the version pattern uses (coordinator §8 ruling): a build
 * that writes a stamp past `2^53-1` stores a double that cannot round-trip
 * its own value through `JSON.stringify`/structured clone, so it is a
 * programming error and fails loudly; a **stored** record carrying one stays
 * recoverable on the parse side (§7.4:882) — repair, never throw.
 */
function isEpochMsWrite(value: unknown): boolean {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

/* ------------------------------------------------------------------ *
 * construct — the build side (fails loudly)                           *
 * ------------------------------------------------------------------ */

/** Everything `constructEnvelope` needs; every value arrives from the caller. */
export interface EnvelopeInit<T> {
  saveVersion: string;
  domainSchemas: Record<string, string>;
  contentVersion: string;
  createdAt: number;
  updatedAt: number;
  integrity: SaveIntegrity;
  payload: T;
}

/** Loud field-named construction failure (see the module header for why loud). */
function constructionFailure(path: string, why: string, cite: string): never {
  throw new Error(`save envelope: ${path}: ${why} (${cite})`);
}

/**
 * Build a current-shape `SaveEnvelope` (§4, `12-save.md:355-369`). Validates
 * every declared field against the format §4/§6.1 fixes and copies **only**
 * the declared fields (§7.4, `12-save.md:867`), so no undeclared key can
 * reach a durable write ("No implementer may write an undeclared key to the
 * durable record", §5.2, `12-save.md:518`). Throws an `Error` naming the
 * first offending field — loud, per the module header.
 *
 * `integrity` is supplied, not computed here; see the module header (§8.3,
 * `12-save.md:944`) — the write path composes `canonicalPayload` → `fnv1a64Hex`.
 *
 * The build-side formats are the **canonical render forms** — lowercase hex
 * integrity (`isRenderedIntegrityValueHex`), leading-zero-free versions whose
 * components stay exact under `Number()` (`MAJOR_MINOR_WRITE` +
 * `isSafeVersionComponents`), safe-integer stamps (`isEpochMsWrite`). Each is
 * stricter than its parse-side counterpart on purpose: whatever construct
 * accepts must be re-derivable by this build's own render, or a healthy save
 * would fail its own checksum or its own migration chain (§7.4:882 loud side;
 * coordinator §8 rulings, 2026-11-05).
 */
export function constructEnvelope<T>(init: EnvelopeInit<T>): SaveEnvelope<T> {
  if (typeof init.saveVersion !== "string" || !MAJOR_MINOR_WRITE.test(init.saveVersion)) {
    constructionFailure(
      "saveVersion",
      `expected canonical major.minor (no leading zeros), got ${JSON.stringify(init.saveVersion)}`,
      "12-save.md:616",
    );
  }
  if (!isSafeVersionComponents(init.saveVersion)) {
    constructionFailure(
      "saveVersion",
      `expected major/minor within Number.MAX_SAFE_INTEGER, got ${JSON.stringify(init.saveVersion)}`,
      "12-save.md:616",
    );
  }
  const schemas = asRecord(init.domainSchemas);
  if (schemas === null) {
    constructionFailure(
      "domainSchemas",
      "expected an object of domain → major.minor",
      "12-save.md:359",
    );
  }
  for (const [domain, version] of Object.entries(schemas)) {
    if (domain.length === 0) {
      constructionFailure(
        "domainSchemas",
        "domain key must be a non-empty string",
        "12-save.md:359",
      );
    }
    if (typeof version !== "string" || !MAJOR_MINOR_WRITE.test(version)) {
      constructionFailure(
        `domainSchemas.${domain}`,
        `expected canonical major.minor (no leading zeros), got ${JSON.stringify(version)}`,
        "12-save.md:620",
      );
    }
    if (!isSafeVersionComponents(version)) {
      constructionFailure(
        `domainSchemas.${domain}`,
        `expected major/minor within Number.MAX_SAFE_INTEGER, got ${JSON.stringify(version)}`,
        "12-save.md:620",
      );
    }
  }
  if (typeof init.contentVersion !== "string" || init.contentVersion.length === 0) {
    constructionFailure(
      "contentVersion",
      "expected the non-empty registry fingerprint reference",
      "12-save.md:375",
    );
  }
  if (!isEpochMsWrite(init.createdAt)) {
    constructionFailure(
      "createdAt",
      "expected a safe-integer epoch-ms stamp ≥ 0",
      "12-save.md:361",
    );
  }
  if (!isEpochMsWrite(init.updatedAt)) {
    constructionFailure(
      "updatedAt",
      "expected a safe-integer epoch-ms stamp ≥ 0",
      "12-save.md:362",
    );
  }
  const integrity = asRecord(init.integrity);
  if (integrity === null) {
    constructionFailure("integrity", "expected { algo, value }", "12-save.md:363-366");
  }
  if (integrity["algo"] !== "fnv1a64") {
    constructionFailure(
      "integrity.algo",
      `expected the literal "fnv1a64", got ${JSON.stringify(integrity["algo"])}`,
      "12-save.md:364",
    );
  }
  if (typeof integrity["value"] !== "string" || !isRenderedIntegrityValueHex(integrity["value"])) {
    constructionFailure(
      "integrity.value",
      "expected a 16-digit lowercase-hex checksum (the fnv1a64Hex render)",
      "12-save.md:365",
    );
  }
  if (asRecord(init.payload) === null) {
    constructionFailure(
      "payload",
      "expected the domain document object",
      "12-save.md:367; 12-save.md:874",
    );
  }

  return {
    saveVersion: init.saveVersion,
    domainSchemas: Object.fromEntries(Object.entries(schemas)) as Record<string, string>,
    contentVersion: init.contentVersion,
    createdAt: init.createdAt,
    updatedAt: init.updatedAt,
    integrity: { algo: "fnv1a64", value: integrity["value"] as string },
    payload: init.payload,
  };
}

/* ------------------------------------------------------------------ *
 * parse — the load side (recoverable, never throws)                   *
 * ------------------------------------------------------------------ */

/** One structural problem: the field `path` (diagnostics spirit of §7.5, `12-save.md:889`). */
export interface EnvelopeParseFailure {
  path: string;
  message: string;
}

/**
 * A decoded envelope. The three §7.1 step-2/step-3 fields are always present
 * after a successful parse; the four historically-optional fields appear only
 * when the record carried them (see the module header and §6.5,
 * `12-save.md:667-683`). The `payload` is trusted only as "an object" —
 * per-domain validation is §7.1 steps 5–6, not this parse (`12-save.md:388`).
 */
export interface ParsedEnvelope<T> {
  saveVersion: string;
  integrity: { algo: "fnv1a64"; value: string };
  payload: T;
  domainSchemas?: Record<string, string>;
  contentVersion?: string;
  createdAt?: number;
  updatedAt?: number;
}

/** Typed parse outcome — success carries the envelope, failure carries ALL field paths (§7.1 step 5 collect-all, `12-save.md:829`). */
export type EnvelopeParseOutcome<T> =
  | { ok: true; envelope: ParsedEnvelope<T> }
  | { ok: false; failures: readonly EnvelopeParseFailure[] };

/**
 * Structural envelope decode (§7.1 step 2, `12-save.md:826`): accepts the
 * stored value (a structured-clone object) or its JSON text (truncated or
 * foreign text then decodes to a failure — §9.1 detector 1, `12-save.md:1004`)
 * and returns a typed outcome. **Never throws** (§7.4, `12-save.md:882`):
 * even an unexpected internal exception is converted to a failure. A failed
 * outcome is F2 material for the pipeline (§7.3, `12-save.md:850`); this
 * module does not itself choose the recovery class — the loader does (§7.1).
 */
export function parseEnvelope<T = unknown>(raw: unknown): EnvelopeParseOutcome<T> {
  try {
    return decodeEnvelope<T>(raw);
  } catch (cause) {
    return {
      ok: false,
      failures: [
        {
          path: "$",
          message: `envelope decode raised unexpectedly and was recovered: ${String(cause)}`,
        },
      ],
    };
  }
}

function decodeEnvelope<T>(raw: unknown): EnvelopeParseOutcome<T> {
  const failures: EnvelopeParseFailure[] = [];

  let source = raw;
  if (typeof source === "string") {
    try {
      source = JSON.parse(source);
    } catch {
      return {
        ok: false,
        failures: [{ path: "$", message: "envelope text is not parseable JSON (F2 material)" }],
      };
    }
  }

  const record = asRecord(source);
  if (record === null) {
    return {
      ok: false,
      failures: [{ path: "$", message: "decoded value is not an envelope object (F2 material)" }],
    };
  }

  // — saveVersion (§4 :358; format S6.1 :616) — required for step 3.
  if (!hasOwn(record, "saveVersion")) {
    failures.push({ path: "saveVersion", message: "missing (12-save.md:358)" });
  } else if (
    typeof record["saveVersion"] !== "string" ||
    !MAJOR_MINOR.test(record["saveVersion"])
  ) {
    failures.push({ path: "saveVersion", message: "not a major.minor string (12-save.md:616)" });
  }

  // — integrity (§4 :363-366) — required for step 2's comparison input.
  if (!hasOwn(record, "integrity")) {
    failures.push({ path: "integrity", message: "missing (12-save.md:363)" });
  } else {
    const integrity = asRecord(record["integrity"]);
    if (integrity === null) {
      failures.push({ path: "integrity", message: "not an object (12-save.md:363)" });
    } else {
      if (integrity["algo"] !== "fnv1a64") {
        failures.push({
          path: "integrity.algo",
          message: `not the "fnv1a64" literal (12-save.md:364)`,
        });
      }
      if (typeof integrity["value"] !== "string" || !isIntegrityValueHex(integrity["value"])) {
        failures.push({ path: "integrity.value", message: "not 16 hex digits (12-save.md:365)" });
      }
    }
  }

  // — payload (§4 :367) — "missing whole payload or a payload of the wrong
  // top-level type … treat as F2" (§7.4, 12-save.md:874).
  if (!hasOwn(record, "payload")) {
    failures.push({ path: "payload", message: "missing (12-save.md:367)" });
  } else if (asRecord(record["payload"]) === null) {
    failures.push({
      path: "payload",
      message: "not an object — structural, not per-field repair (12-save.md:874)",
    });
  }

  // — historically-optional four: validated when present, absent is legal for
  //   pre-1.1 records the chain must receive (§6.5 :667-683; S6.3.3 :645).
  let parsedSchemas: Record<string, string> | undefined;
  if (hasOwn(record, "domainSchemas")) {
    const schemas = asRecord(record["domainSchemas"]);
    if (schemas === null) {
      failures.push({
        path: "domainSchemas",
        message: "present but not an object (12-save.md:359)",
      });
    } else {
      parsedSchemas = {};
      for (const [domain, version] of Object.entries(schemas)) {
        if (domain.length === 0) {
          failures.push({ path: "domainSchemas", message: "empty domain key (12-save.md:359)" });
          parsedSchemas = undefined;
          break;
        }
        if (typeof version !== "string" || !MAJOR_MINOR.test(version)) {
          failures.push({
            path: `domainSchemas.${domain}`,
            message: "schema version is not major.minor (12-save.md:620)",
          });
          parsedSchemas = undefined;
          break;
        }
      }
      if (parsedSchemas !== undefined) {
        // Fresh own-property copy (CreateDataProperty semantics, so a stored
        // "__proto__" key cannot poison the copy); contents stay verbatim —
        // unknown domains are informational and tolerated (§6.7.5; §7.4:866).
        parsedSchemas = Object.fromEntries(Object.entries(schemas)) as Record<string, string>;
      }
    }
  }

  let parsedContentVersion: string | undefined;
  if (hasOwn(record, "contentVersion")) {
    const value = record["contentVersion"];
    if (typeof value !== "string" || value.length === 0) {
      failures.push({
        path: "contentVersion",
        message: "present but not a non-empty string (12-save.md:360)",
      });
    } else {
      parsedContentVersion = value;
    }
  }

  let parsedCreatedAt: number | undefined;
  if (hasOwn(record, "createdAt")) {
    if (!isEpochMs(record["createdAt"])) {
      failures.push({
        path: "createdAt",
        message: "present but not an integer epoch-ms stamp ≥ 0 (12-save.md:361)",
      });
    } else {
      parsedCreatedAt = record["createdAt"] as number;
    }
  }

  let parsedUpdatedAt: number | undefined;
  if (hasOwn(record, "updatedAt")) {
    if (!isEpochMs(record["updatedAt"])) {
      failures.push({
        path: "updatedAt",
        message: "present but not an integer epoch-ms stamp ≥ 0 (12-save.md:362)",
      });
    } else {
      parsedUpdatedAt = record["updatedAt"] as number;
    }
  }

  if (failures.length > 0) {
    return { ok: false, failures };
  }

  const integrity = asRecord(record["integrity"]) as Record<string, unknown>;
  const envelope: ParsedEnvelope<T> = {
    saveVersion: record["saveVersion"] as string,
    integrity: { algo: "fnv1a64", value: integrity["value"] as string },
    // Domain validation is §7.1 steps 5–6 (12-save.md:829-830), not here
    // (§4.2, 12-save.md:388) — the parse only proved object-ness (:874).
    payload: record["payload"] as T,
  };
  if (parsedSchemas !== undefined) envelope.domainSchemas = parsedSchemas;
  if (parsedContentVersion !== undefined) envelope.contentVersion = parsedContentVersion;
  if (parsedCreatedAt !== undefined) envelope.createdAt = parsedCreatedAt;
  if (parsedUpdatedAt !== undefined) envelope.updatedAt = parsedUpdatedAt;

  return { ok: true, envelope };
}
