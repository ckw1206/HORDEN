/**
 * `services/save/migrations/identity-1_4_to_1_5.ts` — the settings and character steps for the
 * `1.4 → 1.5` bump (`12-save.md` §16.2). The bump changes only the profile (a node id in D10), but
 * `SAVE_VERSION` is shared, so each other record kind needs a step of its own (D-475).
 *
 * Each step is pure and moves `saveVersion` alone: the payload, `domainSchemas` and every
 * other envelope key are carried verbatim.
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

function identityStep(name: string): MigrationStep {
  return (prev: SaveEnvelope<unknown>): SaveEnvelope<unknown> => {
    if (typeof prev !== "object" || prev === null || Array.isArray(prev)) {
      throw new Error(`${name}: input envelope is not an object — refusing (12-save.md §6.4)`);
    }
    return { ...prev, saveVersion: "1.5" };
  };
}

/** Settings `1.4 → 1.5`: `saveVersion` only. */
export const migrate_settings_1_4_to_1_5: MigrationStep = identityStep(
  "migrate_settings_1_4_to_1_5",
);

/** Character `1.4 → 1.5`: `saveVersion` only. */
export const migrate_character_1_4_to_1_5: MigrationStep = identityStep(
  "migrate_character_1_4_to_1_5",
);
