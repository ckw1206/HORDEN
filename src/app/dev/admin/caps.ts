/**
 * `app/dev/admin/caps` — clamping for the dev admin overlay (`DECISIONS.md` D-541 decision 4).
 *
 * Caps are rulebook values (`R-11.14`, `R-9.6`, `R-5.16`, `R-12.12`). The overlay never edits one
 * and never lets a value or a command push past one: it clamps and says which rule did it.
 */

import { MAX_ENEMIES_ALIVE, MAX_PROJECTILES_ALIVE, POOL_ENEMY_CAPACITY } from "@/content/balance";
import { SLOTS_ACTIVE_MAX, SUMMON_MAX_ACTIVE } from "@/content/abilities";
import { BOSS_SUMMON_CAP } from "@/content/bosses";
import { PLAYER_LEVEL_CAP } from "@/sim/progression";
import type { Tunable } from "./tunables";

/** A value after clamping, and the line that says why it moved (or `null`). */
export interface Clamped {
  readonly value: number;
  readonly note: string | null;
}

/** Clamp `value` into `tunable`'s range, round an integer kind, and name the rule if it moved. */
export function clampTunable(tunable: Tunable, value: number): Clamped {
  if (!Number.isFinite(value))
    return { value: tunable.default, note: "Not a number: kept the default." };
  let next = value;
  if (tunable.valueKind === "integer") next = Math.round(next);
  if (tunable.quantize !== null) next = tunable.quantize(next);
  const why = tunable.rangeRule ?? "the overlay's safety range";
  if (next < tunable.min) {
    return { value: tunable.min, note: `Raised to ${tunable.min} (${why}).` };
  }
  if (next > tunable.max) {
    return { value: tunable.max, note: `Lowered to ${tunable.max} (${why}).` };
  }
  return { value: next, note: next === value ? null : `Rounded to ${next}.` };
}

/** What a spawn command may do under `R-11.14`. */
export interface SpawnClamp {
  /** How many to spawn. */
  readonly count: number;
  /** The line naming the cap, or `null` when nothing was cut. */
  readonly note: string | null;
}

/**
 * `R-11.14`: at most `MAX_ENEMIES_ALIVE` enemies alive and `POOL_ENEMY_CAPACITY` pooled. A
 * request is cut to the room left under both.
 */
export function clampEnemySpawn(requested: number, alive: number, pooled: number): SpawnClamp {
  const want = Math.max(0, Math.floor(requested));
  const room = Math.max(0, Math.min(MAX_ENEMIES_ALIVE - alive, POOL_ENEMY_CAPACITY - pooled));
  if (want <= room) return { count: want, note: null };
  return {
    count: room,
    note: `Spawned ${room} of ${want}: R-11.14 allows ${MAX_ENEMIES_ALIVE} enemies alive (pool ${POOL_ENEMY_CAPACITY}); ${alive} are alive.`,
  };
}

/** `R-9.6`: a level grant stops at `PLAYER_LEVEL_CAP`. */
export function clampLevelGrant(requested: number, level: number): SpawnClamp {
  const want = Math.max(0, Math.floor(requested));
  const room = Math.max(0, PLAYER_LEVEL_CAP - level);
  if (want <= room) return { count: want, note: null };
  return {
    count: room,
    note: `Granted ${room} of ${want} levels: R-9.6 caps the level at ${PLAYER_LEVEL_CAP}.`,
  };
}

/** The caps the live readout shows, each with its rule. */
export const READOUT_CAPS = {
  enemies: { rule: "R-11.14", value: MAX_ENEMIES_ALIVE },
  pool: { rule: "R-11.14", value: POOL_ENEMY_CAPACITY },
  projectiles: { rule: "R-11.14", value: MAX_PROJECTILES_ALIVE },
  summons: { rule: "R-5.16", value: SUMMON_MAX_ACTIVE },
  bossAdds: { rule: "R-12.12", value: BOSS_SUMMON_CAP },
  activeSlots: { rule: "R-5.1", value: SLOTS_ACTIVE_MAX },
} as const;
