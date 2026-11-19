/**
 * `services/save/migrations/step-1_4_to_1_5.ts` — the profile step that renames the archer
 * keystone's node id from `windwalker` to `thistledrift` in the D10 skill-tree domain
 * (`12-save.md` §16.2, `DECISIONS.md` D-549). The rank is kept and the allocation stays sorted by
 * code unit (§16.1). Both ids are frozen here as literals: the step never reads the content
 * registry, so a later content change does not change how an old `1.4` save migrates.
 * §6.3 in force: pure; total over 1.4 (a record without the key, or with a domain shape the step
 * does not recognise, moves only `saveVersion` and is left to §16.3's validator); nothing dropped;
 * rejects where no honest result exists (both ids held at once); one version step only.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

/** The node ids this step renames, as they were when `1.5` shipped: old id to new id, by class. */
const RENAMED_NODE_IDS: readonly (readonly [classId: string, from: string, to: string])[] = [
  ["archer", "windwalker", "thistledrift"],
];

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

/** `allocation` with key `from` renamed to `to`, keys sorted by UTF-16 code unit (§16.1). */
function renamedSorted(
  allocation: Record<string, unknown>,
  from: string,
  to: string,
): Record<string, unknown> {
  const keys = Object.keys(allocation).map((k) => (k === from ? to : k));
  keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return Object.fromEntries(keys.map((k) => [k, allocation[k === to ? from : k]]));
}

/** `migrate_1_4_to_1_5` — rename the archer keystone's node id (§16.2, D-549). */
export const migrate_1_4_to_1_5: MigrationStep = (
  prev: SaveEnvelope<unknown>,
): SaveEnvelope<unknown> => {
  if (!isRecord(prev)) {
    throw new Error(
      "migrate_1_4_to_1_5: input envelope is not an object — refusing (F5 material, 12-save.md §6.4)",
    );
  }
  const out = copyOf(prev);
  out["saveVersion"] = "1.5";
  const payload = prev["payload"];
  const trees = isRecord(payload) ? payload["skillTrees"] : undefined;
  const byClass = isRecord(trees) ? trees["byClass"] : undefined;
  if (!isRecord(payload) || !isRecord(trees) || !isRecord(byClass)) {
    return out as unknown as SaveEnvelope<unknown>;
  }

  let byClassOut: Record<string, unknown> | null = null;
  for (const [classId, from, to] of RENAMED_NODE_IDS) {
    const entry = hasOwn(byClass, classId) ? byClass[classId] : undefined;
    if (!isRecord(entry)) continue;
    const allocated = entry["allocated"];
    if (!isRecord(allocated) || !hasOwn(allocated, from)) continue;
    if (hasOwn(allocated, to)) {
      throw new Error(
        `migrate_1_4_to_1_5: skillTrees.byClass.${classId}.allocated holds both ${from} and ${to} — refusing rather than choosing a rank (12-save.md §6.4)`,
      );
    }
    const next = copyOf(entry);
    next["allocated"] = renamedSorted(allocated, from, to);
    byClassOut ??= copyOf(byClass);
    byClassOut[classId] = next;
  }
  if (byClassOut === null) return out as unknown as SaveEnvelope<unknown>;

  const treesOut = copyOf(trees);
  treesOut["byClass"] = byClassOut;
  const payloadOut = copyOf(payload);
  payloadOut["skillTrees"] = treesOut;
  out["payload"] = payloadOut;
  return out as unknown as SaveEnvelope<unknown>;
};
