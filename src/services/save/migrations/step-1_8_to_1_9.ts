/**
 * `services/save/migrations/step-1_8_to_1_9.ts` — the profile step that adds the two seal counts
 * to the D9 inventory domain (`12-save.md` §16.2, R-23.37). The inventory gains
 * `wardenSeals: 0` and `hardenedSeals: 0` (no seal could be earned before `1.9`), and
 * `domainSchemas.inventory` becomes `"1.3"`.
 * §6.3 in force: pure; total over 1.8 (a record without an inventory moves only `saveVersion` and
 * is left to §16.3's validator); a field already present is never overwritten, so the step run on
 * its own output changes nothing; one version step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

/** The D9 schema version this step writes, frozen as it was when `1.9` shipped. */
const INVENTORY_SCHEMA_1_9 = "1.3";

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

/** `migrate_1_8_to_1_9` — the two seal counts on the inventory (§16.2). */
export const migrate_1_8_to_1_9: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_8_to_1_9: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const out = copyOf(prev);
  out["saveVersion"] = "1.9";
  const schemas = prev["domainSchemas"];
  if (isRecord(schemas)) {
    const schemasOut = copyOf(schemas);
    schemasOut["inventory"] = INVENTORY_SCHEMA_1_9;
    out["domainSchemas"] = schemasOut;
  }
  const payload = prev["payload"];
  const inventory = isRecord(payload) ? payload["inventory"] : undefined;
  if (!isRecord(payload) || !isRecord(inventory)) return out as unknown as SaveEnvelope<unknown>;

  const inventoryOut = copyOf(inventory);
  if (!hasOwn(inventoryOut, "wardenSeals")) inventoryOut["wardenSeals"] = 0;
  if (!hasOwn(inventoryOut, "hardenedSeals")) inventoryOut["hardenedSeals"] = 0;
  const payloadOut = copyOf(payload);
  payloadOut["inventory"] = inventoryOut;
  out["payload"] = payloadOut;
  return out as unknown as SaveEnvelope<unknown>;
};
