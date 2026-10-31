/**
 * `tests/fixtures/content/fix-min-world` — the minimal `FIX_*` stub registry
 * (14-testing.md §3, "FixtureSpec modules: FIX_MIN_WORLD, FIX_DAMAGE_LAB, …").
 *
 * Per `02` §10.2 a stub declares exactly the records a test needs — one
 * creature, one ability, one enemy archetype, one upgrade — with a fixed version
 * string (R-16.8). It exists so a unit test never depends on balance values.
 *
 * Record *shapes* are not fixed at M0 (the `content/*` substores own their
 * records and land with the milestones that need them), so the payloads here are
 * minimal, fully-known `{ id }` stubs whose only promise is identity. Adding a
 * real field is that substore's change, not this fixture's.
 */

import { createFixtureSpec, FIX_VERSION, type FixtureSpec } from "../../harness/content-fixture";

/** The four record ids the minimal world declares (`02` §10.2). */
export const FIX_MIN_WORLD_IDS = {
  creature: "fix_min_creature",
  ability: "fix_min_ability",
  enemy: "fix_min_enemy",
  upgrade: "fix_min_upgrade",
} as const;

/** Build the minimal stub registry: one creature, ability, enemy, upgrade. */
export function buildFixMinWorld(): FixtureSpec {
  return createFixtureSpec()
    .creature(FIX_MIN_WORLD_IDS.creature, { id: FIX_MIN_WORLD_IDS.creature })
    .ability(FIX_MIN_WORLD_IDS.ability, { id: FIX_MIN_WORLD_IDS.ability })
    .enemy(FIX_MIN_WORLD_IDS.enemy, { id: FIX_MIN_WORLD_IDS.enemy })
    .upgrade(FIX_MIN_WORLD_IDS.upgrade, { id: FIX_MIN_WORLD_IDS.upgrade });
}

/** The version string a stub registry carries; re-exported for callers. */
export { FIX_VERSION };
