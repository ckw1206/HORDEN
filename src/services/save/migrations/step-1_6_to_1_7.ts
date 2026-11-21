/**
 * `services/save/migrations/step-1_6_to_1_7.ts` — the profile step that adds upgrade risk to the
 * D9 inventory domain (`12-save.md` §16.2, R-23.25–R-23.27). Each item, held or quarantined,
 * gains `attempts` (its `upgradeLevel`, since every attempt before `1.7` succeeded; 0 when the
 * level is not a count) and `broken: false`; the inventory gains `mendingSigils: 0`; and
 * `domainSchemas.inventory` becomes `"1.1"`.
 * §6.3 in force: pure; total over 1.6 (a record without an inventory, or with a shape the step
 * does not recognise, moves only `saveVersion` and is left to §16.3's validator); a field already
 * present is never overwritten, so the step run on its own output changes nothing; one version
 * step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

/** The D9 schema version this step writes, frozen as it was when `1.7` shipped. */
const INVENTORY_SCHEMA_1_7 = "1.1";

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

/** One item with the two `1.7` fields added where absent; a non-object entry is carried as stored. */
function withRiskFields(item: unknown): unknown {
  if (!isRecord(item)) return item;
  const out = copyOf(item);
  if (!hasOwn(out, "attempts")) {
    const level = item["upgradeLevel"];
    out["attempts"] =
      typeof level === "number" && Number.isSafeInteger(level) && level > 0 ? level : 0;
  }
  if (!hasOwn(out, "broken")) out["broken"] = false;
  return out;
}

/** `migrate_1_6_to_1_7` — the attempt counter, the broken flag and the sigil count (§16.2). */
export const migrate_1_6_to_1_7: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_6_to_1_7: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const out = copyOf(prev);
  out["saveVersion"] = "1.7";
  const schemas = prev["domainSchemas"];
  if (isRecord(schemas)) {
    const schemasOut = copyOf(schemas);
    schemasOut["inventory"] = INVENTORY_SCHEMA_1_7;
    out["domainSchemas"] = schemasOut;
  }
  const payload = prev["payload"];
  const inventory = isRecord(payload) ? payload["inventory"] : undefined;
  if (!isRecord(payload) || !isRecord(inventory)) return out as unknown as SaveEnvelope<unknown>;

  const inventoryOut = copyOf(inventory);
  for (const key of ["items", "quarantined"] as const) {
    const list = inventory[key];
    if (Array.isArray(list)) inventoryOut[key] = list.map(withRiskFields);
  }
  if (!hasOwn(inventoryOut, "mendingSigils")) inventoryOut["mendingSigils"] = 0;
  const payloadOut = copyOf(payload);
  payloadOut["inventory"] = inventoryOut;
  out["payload"] = payloadOut;
  return out as unknown as SaveEnvelope<unknown>;
};
