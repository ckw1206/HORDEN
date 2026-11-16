/**
 * `services/save/migrations/identity-1_1_to_1_2.ts` — the settings and character steps for the
 * `1.1 → 1.2` bump (`12-save.md` §16.2). The bump changes only the profile's shape, but
 * `SAVE_VERSION` is shared, so each other record kind needs a step of its own or the loader
 * would refuse its `1.1` records (D-475).
 *
 * Each step is pure and moves `saveVersion` alone: the payload, `domainSchemas` and every
 * other envelope key are carried verbatim, so a `1.1` record loads with every field equal to
 * the input. `integrity` is untouched: the payload bytes are the same, and write-back
 * recomputes it anyway (§8.3).
 */

import type { SaveEnvelope } from "../types";
import type { MigrationStep } from "./step-1_0_to_1_1";

function identityStep(name: string): MigrationStep {
  return (prev: SaveEnvelope<unknown>): SaveEnvelope<unknown> => {
    if (typeof prev !== "object" || prev === null || Array.isArray(prev)) {
      throw new Error(`${name}: input envelope is not an object — refusing (12-save.md §6.4)`);
    }
    return { ...prev, saveVersion: "1.2" };
  };
}

/** Settings `1.1 → 1.2`: `saveVersion` only. */
export const migrate_settings_1_1_to_1_2: MigrationStep = identityStep(
  "migrate_settings_1_1_to_1_2",
);

/** Character `1.1 → 1.2`: `saveVersion` only. */
export const migrate_character_1_1_to_1_2: MigrationStep = identityStep(
  "migrate_character_1_1_to_1_2",
);
