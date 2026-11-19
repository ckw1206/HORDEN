/**
 * `services/save/migrations/step-1_2_to_1_3.ts` — the profile step that adds the D10
 * skill-tree domain (`12-save.md` §16.2). §6.3 in force: pure; total over 1.2 (every read is
 * guarded); nothing dropped (envelope keys, payload keys and `domainSchemas` entries survive
 * verbatim); rejects where no honest result exists (a 1.2 record that already carries
 * `skillTrees`, or a `domainSchemas` that is not an object); one version step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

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

/** The `1.3` shape of an empty D10: a list of node ids per class, frozen here, not read from the live default. */
function emptyTrees13(): Record<string, unknown> {
  return {
    byClass: {
      archer: { allocated: [], essenceSpent: 0 },
      mage: { allocated: [], essenceSpent: 0 },
      warrior: { allocated: [], essenceSpent: 0 },
    },
  };
}

/** `migrate_1_2_to_1_3` — `skillTrees` and its `domainSchemas` entry (§16.2). */
export const migrate_1_2_to_1_3: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_2_to_1_3: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const payload = prev["payload"];
  if (!isRecord(payload)) {
    throw new Error(
      "migrate_1_2_to_1_3: payload is not an object — refusing (F5 material, 12-save.md §7.4)",
    );
  }
  if (hasOwn(payload, "skillTrees")) {
    throw new Error(
      'migrate_1_2_to_1_3: a 1.2 profile already carries "skillTrees" — refusing rather than overwriting it (12-save.md §6.4)',
    );
  }
  if (hasOwn(prev, "domainSchemas") && !isRecord(prev["domainSchemas"])) {
    throw new Error(
      "migrate_1_2_to_1_3: domainSchemas present but not an object — refusing rather than discarding it (12-save.md §6.4)",
    );
  }

  const outPayload = copyOf(payload);
  outPayload["skillTrees"] = emptyTrees13();
  const schemasOut = copyOf(isRecord(prev["domainSchemas"]) ? prev["domainSchemas"] : {});
  schemasOut["skillTrees"] = "1.0";

  const out = copyOf(prev);
  out["saveVersion"] = "1.3";
  out["domainSchemas"] = schemasOut;
  out["payload"] = outPayload;
  return out as unknown as SaveEnvelope<unknown>;
};
