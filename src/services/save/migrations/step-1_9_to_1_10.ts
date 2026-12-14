/**
 * `services/save/migrations/step-1_9_to_1_10.ts` — the profile step that adds glyphs and ink to the
 * D9 inventory domain (`12-save.md` §16.2, R-23.40, R-23.41). The inventory gains
 * `nextGlyphUid: 1`, `glyphs: []` and `ink: 0` (no glyph or ink could be earned before `1.10`),
 * and `domainSchemas.inventory` becomes `"1.4"`.
 * §6.3 in force: pure; total over 1.9 (a record without an inventory moves only `saveVersion` and
 * is left to §16.3's validator); a field already present is never overwritten, so the step run on
 * its own output changes nothing; one version step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

/** The D9 schema version this step writes, frozen as it was when `1.10` shipped. */
const INVENTORY_SCHEMA_1_10 = "1.4";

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

/** `migrate_1_9_to_1_10` — glyphs and ink on the inventory (§16.2). */
export const migrate_1_9_to_1_10: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_9_to_1_10: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const out = copyOf(prev);
  out["saveVersion"] = "1.10";
  const schemas = prev["domainSchemas"];
  if (isRecord(schemas)) {
    const schemasOut = copyOf(schemas);
    schemasOut["inventory"] = INVENTORY_SCHEMA_1_10;
    out["domainSchemas"] = schemasOut;
  }
  const payload = prev["payload"];
  const inventory = isRecord(payload) ? payload["inventory"] : undefined;
  if (!isRecord(payload) || !isRecord(inventory)) return out as unknown as SaveEnvelope<unknown>;

  const inventoryOut = copyOf(inventory);
  if (!hasOwn(inventoryOut, "nextGlyphUid")) inventoryOut["nextGlyphUid"] = 1;
  if (!hasOwn(inventoryOut, "glyphs")) inventoryOut["glyphs"] = [];
  if (!hasOwn(inventoryOut, "ink")) inventoryOut["ink"] = 0;
  const payloadOut = copyOf(payload);
  payloadOut["inventory"] = inventoryOut;
  out["payload"] = payloadOut;
  return out as unknown as SaveEnvelope<unknown>;
};
