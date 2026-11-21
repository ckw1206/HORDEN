/**
 * `services/save/migrations/step-1_1_to_1_2.ts` — the profile step that adds the P4 inventory
 * domain and the gold balance (`12-save.md` §16.2).
 *
 * §6.3 in force:
 *
 * 1. **Pure.** Reads the input envelope, returns a new one: no I/O, no event, no clock, no
 *    global. Same input, same output.
 * 2. **Total over 1.1.** Every read is guarded. A `currency` that is absent or not an object is
 *    left as it is for the validator to repair (§7.4 fills a missing domain with its default,
 *    which carries `goldBalance`); nothing is invented for it here.
 * 3. **Nothing is dropped.** Envelope keys, payload keys, `currency` keys and `domainSchemas`
 *    entries all survive verbatim (§6.4). An existing `currency.goldBalance` is kept, never
 *    overwritten with the default.
 * 4. **Rejects where no honest result exists.** A 1.1 record that already carries `inventory`
 *    contradicts the version it claims; overwriting it would be the silent drop §6.4 forbids,
 *    and keeping both spellings would write one fact twice. The step throws, which the loader
 *    routes to F5 (§6.4).
 * 5. **One version step:** `1.1 → 1.2` only.
 *
 * `integrity` is not touched: the write-back path recomputes it over the new payload (§8.3).
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

/** The `1.2` shape of an empty D9, frozen here, not read from the live default (§6.3). */
function emptyInventory12(): Record<string, unknown> {
  return {
    nextItemUid: 1,
    items: [],
    equipped: { archer: {}, mage: {}, warrior: {} },
    materials: { ember_shard: 0, aether_core: 0 },
    quarantined: [],
  };
}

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

/** The profile domains a 1.1 record's `domainSchemas` names, with the version each stood at (§6.5). */
const PROFILE_1_1_DOMAIN_SCHEMAS: readonly (readonly [string, string])[] = [
  ["metaUpgrades", "1.0"],
  ["unlocks", "1.1"],
  ["statistics", "1.0"],
  ["progress", "1.0"],
  ["achievements", "1.0"],
];

/** `migrate_1_1_to_1_2` — `currency.goldBalance`, `inventory`, and their `domainSchemas` entries (§16.2). */
export const migrate_1_1_to_1_2: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_1_to_1_2: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const payload = prev["payload"];
  if (!isRecord(payload)) {
    throw new Error(
      "migrate_1_1_to_1_2: payload is not an object — refusing (F5 material, 12-save.md §7.4)",
    );
  }
  if (hasOwn(payload, "inventory")) {
    throw new Error(
      'migrate_1_1_to_1_2: a 1.1 profile already carries "inventory" — refusing rather than overwriting it (12-save.md §6.4)',
    );
  }
  if (hasOwn(prev, "domainSchemas") && !isRecord(prev["domainSchemas"])) {
    throw new Error(
      "migrate_1_1_to_1_2: domainSchemas present but not an object — refusing rather than discarding it (12-save.md §6.4)",
    );
  }

  const outPayload = copyOf(payload);
  const currency = payload["currency"];
  if (isRecord(currency)) {
    const currencyOut = copyOf(currency);
    if (!hasOwn(currencyOut, "goldBalance")) currencyOut["goldBalance"] = 0;
    outPayload["currency"] = currencyOut;
  }
  outPayload["inventory"] = emptyInventory12();

  const schemasIn = isRecord(prev["domainSchemas"]) ? prev["domainSchemas"] : {};
  const schemasOut = copyOf(schemasIn);
  for (const [domain, version] of PROFILE_1_1_DOMAIN_SCHEMAS) {
    if (!hasOwn(schemasOut, domain)) schemasOut[domain] = version;
  }
  schemasOut["currency"] = "1.1";
  schemasOut["inventory"] = "1.0";

  const out = copyOf(prev);
  out["saveVersion"] = "1.2";
  out["domainSchemas"] = schemasOut;
  out["payload"] = outPayload;
  return out as unknown as SaveEnvelope<unknown>;
};
