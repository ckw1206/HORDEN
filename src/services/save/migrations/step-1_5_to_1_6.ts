/**
 * `services/save/migrations/step-1_5_to_1_6.ts` — the profile step that drops the retired D2
 * domain (`12-save.md` §16.2, R-15.15, `DECISIONS.md` D-576). It deletes `payload.metaUpgrades`
 * and the envelope's `domainSchemas.metaUpgrades` entry, and refunds nothing: `currency` is carried
 * verbatim, so the Essence balance is unchanged.
 * §6.3 in force: pure; total over 1.5 (a record without D2 moves only `saveVersion`); one version
 * step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

/** The retired domain key, frozen as it was when `1.6` shipped. */
const RETIRED_DOMAIN = "metaUpgrades";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A copy of `source` without `key`; `Object.fromEntries` keeps a stored `"__proto__"` an own key. */
function without(source: Record<string, unknown>, key: string): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source).filter(([k]) => k !== key));
}

/** `migrate_1_5_to_1_6` — drop D2 and its `domainSchemas` entry, with no refund (§16.2, D-576). */
export const migrate_1_5_to_1_6: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_5_to_1_6: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const out = Object.fromEntries(Object.entries(prev));
  out["saveVersion"] = "1.6";
  const payload = prev["payload"];
  if (isRecord(payload)) out["payload"] = without(payload, RETIRED_DOMAIN);
  const schemas = prev["domainSchemas"];
  if (isRecord(schemas)) out["domainSchemas"] = without(schemas, RETIRED_DOMAIN);
  return out as unknown as SaveEnvelope<unknown>;
};
