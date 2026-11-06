/**
 * `services/save/migrations/step-1_0_to_1_1.ts` — the one worked-example step
 * of `12-save.md` §6.5 (`12-save.md`), implemented verbatim. "The
 * change. In 1.0, unlocks were stored as two fixed booleans. In 1.1, they are
 * a set keyed by creature id … A `minor` bump: additive in effect, but the
 * *shape* of D3 changed, so a step is required" (`12-save.md`).
 *
 * S6.3 in force (each line is independently asserted in
 * `tests/save/schema/migration-step-1_0_to_1_1.test.ts`, §13.2):
 *
 * 1. **Pure** : reads the input envelope, returns a new one — no I/O,
 *    no store, no event, **no clock** (the `createdAt` back-fill reads "the
 *    *input envelope's own* field — it reads no clock"; R-16.3), no
 *    global. Same input → same output.
 * 2. **Independently testable** (`12-save.md` §6.3): a literal fixture in, a literal
 *    expectation out; no chain, no browser, no fake IndexedDB.
 * 3. **Total over 1.0** (`12-save.md` §6.3): "It may not assume fields the 1.0 schema
 *    did not require" — every read is runtime-guarded; a partial 1.0 record
 *    migrates (missing booleans contribute nothing; missing `unlocks` yields
 *    the empty set and the §5.4 starter invariant later restores the
 *    starter), and the *one* field the 1.0 schema always carried
 *    (`updatedAt`) is the only back-fill source. Where no honest result
 *    exists (no `createdAt` to carry AND no `updatedAt` to back-fill from —
 *    inventing either would need a clock) the step **explicitly rejects** by
 *    throwing, which §6.4 routes to F5 refuse-and-quarantine.
 * 4. **One version step** : `1.0 → 1.1` only.
 * 5. **Dangerous-and-silent is forbidden** : "if a step cannot
 *    interpret a field it preserves it verbatim (unknown fields survive a
 *    step, §7.4) or rejects" — unknown keys survive at envelope level,
 *    payload level, and *inside* the transformed `unlocks` document; the
 *    one true collision (a 1.0 `unlocks` already carrying `ownedCreatureIds`)
 *    rejects rather than overwriting, because overwriting *is* the silent
 *    drop the rule forbids.
 *
 * `integrity` is **untouched by the step**: "`integrity` is recomputed on the
 * new payload by the write-back path (§8.3), not by the step; the step's
 * output envelope carries a stale value that is never used to write"
 * (`12-save.md`). The recomposition is `canonicalPayload` → `fnv1a64Hex`
 * inside the write transaction (§8.3) — never here.
 *
 * **Finding (recorded, ruled):** the §6.5 *prose*  and the
 * coordinator's ruling both say `createdAt` is back-filled **from the input
 * envelope's `updatedAt`**, but the §6.5 after-JSON (`12-save.md`) shows
 * `createdAt: 1793000000000` ≠ that record's `updatedAt: 1793040000000`. The
 * prose + ruling win (the after-JSON's value is §4.3's example-profile stamp
 * copied across); the step implements the prose. Escalated to the lead for
 * the doc owner; see `tests/save/schema/chain.test.ts` for the golden that
 * follows the prose.
 */

import { defaultProfile } from "../defaults";
import type { SaveEnvelope } from "../types";

/**
 * The chain's step contract — `12-save.md` §6.3's sketch verbatim
 * (`12-save.md`): "type MigrationStep = (prev: SaveEnvelope<unknown>) =>
 * SaveEnvelope<unknown>;". Declared here rather than in `index.ts` because
 * `index.ts` imports this file: a step importing its type *from* the chain
 * would close the cycle IR-8 (`no-circular`) forbids. `index.ts` re-exports
 * it, so consumers still name it at the chain.
 */
export type MigrationStep = (prev: SaveEnvelope<unknown>) => SaveEnvelope<unknown>;

/** The `1.0` unlocks encoding: `"<creatureId>Unlocked": boolean` (§6.5 before-shape, `12-save.md`). */
const LEGACY_UNLOCK_SUFFIX = "Unlocked";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

/** CreateDataProperty-safe own-key copy (a stored `"__proto__"` key stays an own data property). */
function ownEntries(source: Record<string, unknown>): [string, unknown][] {
  return Object.entries(source);
}

/**
 * `migrate_1_0_to_1_1` — the §6.5 step. What it does, line by line against the
 * doc's own checklist (`12-save.md`, "each line is independently
 * assertable in a unit test"):
 *
 * - `unlocks`: "the three booleans became `ownedCreatureIds` = the ids whose
 *   boolean was `true`, then sorted" — `thornbackUnlocked:false`
 *   contributes nothing; keys this step cannot interpret (non-`…Unlocked`
 *   keys, or `…Unlocked` keys whose value is not a boolean) are preserved
 *   verbatim per `12-save.md` §6.4, never dropped.
 * - `domainSchemas.unlocks` moved `"1.0"` → `"1.1"`; "all other domains stay
 *   `\"1.0\"`" — the map is absent on a real `1.0` record
 *   and is *added* carrying the six profile domains the `1.1` profile holds
 *   (`12-save.md` §6.5); an input map's own entries survive, and unknown future
 *   domain keys survive with them (§6.7.5).
 * - `saveVersion` moved `"1.0"` → `"1.1"`.
 * - `progress` and `achievements` "were **absent** in `1.0` and are **added**
 *   by the step with their defaults" (§5.3; the defaults
 *   come from `defaultProfile()` — the §7.2 constructor, never ad hoc);
 *   `createdAt` back-filled "from `updatedAt`" (prose wins over the
 *   after-JSON slip — see the file header finding).
 * - "Everything else (`currency`, `metaUpgrades`, `statistics`,
 *   `lastSettledRunId`, `contentVersion`) is carried through **verbatim**"
 *    — including `statistics.stagesCompleted`, which the 1.0 record
 *   carried against a D5 domain that did not exist: the step repairs nothing
 *   (validation does, §5.4), the step transforms shapes.
 * - `integrity` untouched — the output carries the input's value.
 */
export function migrate_1_0_to_1_1(prev: SaveEnvelope<unknown>): SaveEnvelope<unknown> {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_0_to_1_1: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const payload = prev["payload"];
  if (!isRecord(payload)) {
    throw new Error(
      "migrate_1_0_to_1_1: payload is not an object — refusing (F5 material, 12-save.md §7.4)",
    );
  }

  // — D3 transform, §6.5. —
  const unlocksIn = isRecord(payload["unlocks"]) ? payload["unlocks"] : {};
  if (hasOwn(unlocksIn, "ownedCreatureIds")) {
    // A 1.0 record already carrying the 1.1 field: a shape contradiction the
    // step cannot reconcile. Overwriting it would be the silent drop
    // forbids; preserving both would write two spellings of one fact. Reject
    // — §6.3.3's "or explicitly reject (§6.4)" branch, F5.
    throw new Error(
      'migrate_1_0_to_1_1: 1.0 unlocks carries "ownedCreatureIds" — refusing rather than overwriting it (12-save.md §6.4)',
    );
  }
  const unlocksOut: Record<string, unknown> = {};
  const ids: string[] = [];
  for (const [key, value] of ownEntries(unlocksIn)) {
    if (key.length > LEGACY_UNLOCK_SUFFIX.length && key.endsWith(LEGACY_UNLOCK_SUFFIX)) {
      if (typeof value === "boolean") {
        if (value) ids.push(key.slice(0, -LEGACY_UNLOCK_SUFFIX.length));
        continue; // interpreted: `true` became an id, `false` contributes nothing
      }
      // `…Unlocked` with a non-boolean value is uninterpretable → preserved verbatim.
    }
    unlocksOut[key] = value; // unknown / uninterpretable → survives verbatim .
  }
  // ":712 … then sorted" — default sort is the UTF-16 code-unit order, locale-
  // and insertion-order independent (deterministic by construction, AGENTS §4).
  ids.sort();
  unlocksOut["ownedCreatureIds"] = ids;

  // — payload: verbatim base + the declared transformations. —
  const outPayload: Record<string, unknown> = Object.fromEntries(ownEntries(payload));
  outPayload["unlocks"] = unlocksOut;
  if (!hasOwn(outPayload, "progress")) outPayload["progress"] = defaultProfile().progress; // { stages: {} } (§5.3)
  if (!hasOwn(outPayload, "achievements"))
    outPayload["achievements"] = defaultProfile().achievements; // {} (§5.3)

  // — envelope: verbatim base + declared moves; unknown envelope keys survive. —
  const out: Record<string, unknown> = Object.fromEntries(ownEntries(prev));
  out["saveVersion"] = "1.1";
  out["payload"] = outPayload;

  // domainSchemas: absent on a real 1.0 record → the six-domain map of `12-save.md` §6.5;
  // present → its entries survive, `unlocks` moves to "1.1", missing profile
  // domains are stated at "1.0" ("all other domains stay \"1.0\"").
  if (hasOwn(prev, "domainSchemas") && !isRecord(prev["domainSchemas"])) {
    throw new Error(
      "migrate_1_0_to_1_1: domainSchemas present but not an object — refusing rather than discarding it (12-save.md §6.4)",
    );
  }
  const schemasIn = isRecord(prev["domainSchemas"]) ? prev["domainSchemas"] : {};
  const schemasOut: Record<string, unknown> = Object.fromEntries(ownEntries(schemasIn));
  for (const domain of ["currency", "metaUpgrades", "statistics", "progress", "achievements"]) {
    if (!hasOwn(schemasOut, domain)) schemasOut[domain] = "1.0";
  }
  schemasOut["unlocks"] = "1.1";
  out["domainSchemas"] = schemasOut;

  // createdAt : carry if present; else back-fill from the input
  // envelope's OWN updatedAt — "the step may read the *input envelope's own*
  // field — it reads no clock" (R-16.3). No source and no target → no honest
  // value exists: reject (§6.3.3, §6.4 F5) rather than invent
  // one. `updatedAt` itself is carried verbatim by the envelope copy.
  if (!hasOwn(prev, "createdAt")) {
    if (typeof prev["updatedAt"] !== "number" || !Number.isInteger(prev["updatedAt"])) {
      throw new Error(
        "migrate_1_0_to_1_1: no createdAt to carry and no integer updatedAt to back-fill from — refusing rather than reading a clock (12-save.md §6.5; R-16.3)",
      );
    }
    out["createdAt"] = prev["updatedAt"];
  }

  // integrity: deliberately NOT re-touched — the copy above carries the
  // input's value; write-back recomputes over the new payload (§8.3).
  return out as unknown as SaveEnvelope<unknown>;
}
