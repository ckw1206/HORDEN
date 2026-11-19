/**
 * `services/save/migrations/step-1_3_to_1_4.ts` — the profile step that moves the D10
 * skill-tree domain to ranks (`12-save.md` §16.2, `R-22.13`). A `1.3` tree holds a list of
 * node ids of the retired 41-node trees; the new trees have other nodes and ranks, so no old
 * id can be carried. Each class tree is reset: its `essenceSpent` is added to
 * `currency.essenceBalance` always in full (`12-save.md` §16.2), whatever R-22.4's refund
 * percentage, and its allocation is cleared to the new shape (node id to rank). An entry whose
 * class had no tree when `1.4` shipped is carried over unchanged and refunds nothing, as §16.3's
 * validator keeps it.
 * §6.3 in force: pure; total over 1.3 (every read guarded); nothing dropped (envelope keys,
 * payload keys and unknown tree keys survive verbatim); rejects where no honest result exists
 * (a `skillTrees` that is not an object, a class entry with an `allocated` that is already a
 * rank map, a balance that is not a number); one version step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The classes that had a tree when `1.4` shipped. Frozen here rather than read from the content
 * registry, so a class given a tree later does not change how an old `1.3` save migrates (§6.3). */
const TREE_CLASSES_AT_1_4: readonly string[] = ["archer", "mage", "warrior"];

/** `Object.fromEntries` copy: a stored `"__proto__"` key stays an own data property. */
function copyOf(source: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(source));
}

/** `migrate_1_3_to_1_4` — free reset of every class tree with a full Essence refund (§16.2). */
export const migrate_1_3_to_1_4: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_3_to_1_4: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const payload = prev["payload"];
  if (!isRecord(payload)) {
    throw new Error(
      "migrate_1_3_to_1_4: payload is not an object — refusing (F5 material, 12-save.md §7.4)",
    );
  }
  const trees = payload["skillTrees"];
  if (!isRecord(trees) || !isRecord(trees["byClass"])) {
    throw new Error(
      "migrate_1_3_to_1_4: skillTrees.byClass is not an object — refusing rather than guessing a refund (12-save.md §6.4)",
    );
  }
  const currency = payload["currency"];
  if (
    !isRecord(currency) ||
    typeof currency["essenceBalance"] !== "number" ||
    !Number.isFinite(currency["essenceBalance"])
  ) {
    throw new Error(
      "migrate_1_3_to_1_4: currency.essenceBalance is not a number — refusing rather than losing the refund (12-save.md §6.4)",
    );
  }
  if (hasOwn(prev, "domainSchemas") && !isRecord(prev["domainSchemas"])) {
    throw new Error(
      "migrate_1_3_to_1_4: domainSchemas present but not an object — refusing rather than discarding it (12-save.md §6.4)",
    );
  }

  let refund = 0;
  const byClassOut: Record<string, unknown> = {};
  for (const [classId, entry] of Object.entries(trees["byClass"])) {
    if (!TREE_CLASSES_AT_1_4.includes(classId)) {
      byClassOut[classId] = entry;
      continue;
    }
    if (!isRecord(entry)) {
      throw new Error(
        `migrate_1_3_to_1_4: skillTrees.byClass.${classId} is not an object — refusing (12-save.md §6.4)`,
      );
    }
    if (!Array.isArray(entry["allocated"])) {
      throw new Error(
        `migrate_1_3_to_1_4: skillTrees.byClass.${classId}.allocated is not a list — a 1.3 profile holds a list; refusing (12-save.md §6.4)`,
      );
    }
    const spent = entry["essenceSpent"];
    if (typeof spent !== "number" || !Number.isFinite(spent) || spent < 0) {
      throw new Error(
        `migrate_1_3_to_1_4: skillTrees.byClass.${classId}.essenceSpent is not a count — refusing rather than guessing the refund (12-save.md §6.4)`,
      );
    }
    refund += Math.floor(spent);
    const next = copyOf(entry);
    next["allocated"] = {};
    next["essenceSpent"] = 0;
    byClassOut[classId] = next;
  }

  const treesOut = copyOf(trees);
  treesOut["byClass"] = byClassOut;
  const currencyOut = copyOf(currency);
  currencyOut["essenceBalance"] = (currency["essenceBalance"] as number) + refund;
  const outPayload = copyOf(payload);
  outPayload["skillTrees"] = treesOut;
  outPayload["currency"] = currencyOut;
  const schemasOut = copyOf(isRecord(prev["domainSchemas"]) ? prev["domainSchemas"] : {});
  schemasOut["skillTrees"] = "1.1";

  const out = copyOf(prev);
  out["saveVersion"] = "1.4";
  out["domainSchemas"] = schemasOut;
  out["payload"] = outPayload;
  return out as unknown as SaveEnvelope<unknown>;
};

function hasOwn(record: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key);
}
