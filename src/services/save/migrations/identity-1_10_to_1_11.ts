/**
 * `services/save/migrations/identity-1_10_to_1_11.ts` — the settings and character steps for the
 * `1.10 → 1.11` bump (`12-save.md` §16.2). The bump changes only the profile (weapon mastery in D9),
 * but `SAVE_VERSION` is shared, so each other record kind needs a step of its own (D-475).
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
    return { ...prev, saveVersion: "1.11" };
  };
}

/** Settings `1.10 → 1.11`: `saveVersion` only. */
export const migrate_settings_1_10_to_1_11: MigrationStep = identityStep(
  "migrate_settings_1_10_to_1_11",
);

/** Character `1.10 → 1.11`: `saveVersion` only. */
export const migrate_character_1_10_to_1_11: MigrationStep = identityStep(
  "migrate_character_1_10_to_1_11",
);
