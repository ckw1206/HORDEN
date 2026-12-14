/**
 * `services/save/migrations/step-1_10_to_1_11.ts` — the profile step that adds weapon mastery to
 * the D9 inventory domain (`12-save.md` §16.2, R-23.43). The inventory gains `mastery: {}` (no
 * mastery could be earned before `1.11`), and `domainSchemas.inventory` becomes `"1.5"`.
 * §6.3 in force: pure; total over 1.10 (a record without an inventory moves only `saveVersion` and
 * is left to §16.3's validator); a field already present is never overwritten, so the step run on
 * its own output changes nothing; one version step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

/** The D9 schema version this step writes, frozen as it was when `1.11` shipped. */
const INVENTORY_SCHEMA_1_11 = "1.5";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}

/** `Object.fromEntries` copy: a stored `"__proto__"` key stays an own data property. */
function copyOf(source: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source));
}

/** `migrate_1_10_to_1_11` — weapon mastery on the inventory (§16.2). */
export const migrate_1_10_to_1_11: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_10_to_1_11: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const out = copyOf(prev);
  out["saveVersion"] = "1.11";
  const schemas = prev["domainSchemas"];
  if (isRecord(schemas)) {
    const schemasOut = copyOf(schemas);
    schemasOut["inventory"] = INVENTORY_SCHEMA_1_11;
    out["domainSchemas"] = schemasOut;
  }
  const payload = prev["payload"];
  const inventory = isRecord(payload) ? payload["inventory"] : undefined;
  if (!isRecord(payload) || !isRecord(inventory)) return out as unknown as SaveEnvelope<unknown>;

  const inventoryOut = copyOf(inventory);
  if (!hasOwn(inventoryOut, "mastery")) inventoryOut["mastery"] = {};
  const payloadOut = copyOf(payload);
  payloadOut["inventory"] = inventoryOut;
  out["payload"] = payloadOut;
  return out as unknown as SaveEnvelope<unknown>;
};
