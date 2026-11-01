/**
 * `content/enemies/archetype-stats` — the **single declaration site** for
 * `R-11.2`'s archetype base stats (L1).
 *
 * **Why this file exists.** `R-11.2` fixes a row of numbers per archetype, and
 * `06` §2.3 is explicit that the records *"cite, not restate"* them: a record
 * reads its row from here, and the engine (`sim/spawn/scaling.ts`, `R-11.6`)
 * reads the same row rather than carrying its own copy. One declaration site, two
 * consumers — the `AGENTS.md` §1 rule that a rulebook number has exactly one
 * home. A second copy anywhere is the defect this file is shaped to prevent.
 *
 * **What is and is not here.** Only `R-11.2`'s own columns: `maxHealth`,
 * `moveSpeed`, `damage`, `attackRange`, `attackIntervalS`, `spawnCost`, `capsule`
 * and `element`. Values `R-11.2` does not fix — `armorDR`, `resistances`,
 * `poise`, `knockbackResist` — are content decisions and live in the archetype
 * records, not here.
 *
 * **Scaling is not applied here.** These are base values at region index 1 with
 * no scaling; `R-11.6` scales them at spawn using `D` (`R-11.5`). This module is
 * pure data with no dependency on the sim.
 *
 * **Fetch policy.** A row is a `Map` get keyed by archetype id — a keyed lookup,
 * never an iteration-order-dependent scan (`AGENTS.md` §4).
 */

import type { EnemyDefId } from "@/core/ids";
import type { Element } from "@/core/content-enums";
import type { EnemyCapsule } from "./types";

/**
 * One `R-11.2` row, in the rulebook's own column order. `attackIntervalS` is
 * `null` for an archetype `R-11.2` gives no interval (the explosive row, whose
 * cadence is its one-shot detonation fuse rather than a repeating attack).
 */
export interface ArchetypeStatRow {
  /** `R-11.2` column `maxHealth`, HP. */
  readonly maxHealth: number;
  /** `R-11.2` column `moveSpeed`, m/s. */
  readonly moveSpeed: number;
  /** `R-11.2` column `damage`, per hit. */
  readonly damage: number;
  /** `R-11.2` column `attackRange`, metres. */
  readonly attackRangeM: number;
  /** `R-11.2` column `attackInterval`, seconds; `null` where the row has none. */
  readonly attackIntervalS: number | null;
  /** `R-11.2` column `spawnCost`, spawn-budget units (`R-11.13`). */
  readonly spawnCost: number;
  /** `R-11.2` column `capsule r×h`, metres (`R-2.7`). */
  readonly capsule: EnemyCapsule;
  /** `R-11.2` column `element` (`R-6.5`). */
  readonly element: Element;
}

/**
 * `R-11.2`'s rows for the five MVP basic archetypes, in the rulebook's table
 * order. Transcribed once, here, and nowhere else.
 *
 * The ids match `06` §2.3's roster exactly; a record whose id is absent from
 * this table has no rulebook row and cannot be authored (`R-11.2` is the owner
 * of base stats, so there is nothing to invent).
 */
const ROWS: readonly (readonly [EnemyDefId, ArchetypeStatRow])[] = [
  [
    "basic_crawler" as EnemyDefId,
    {
      maxHealth: 20,
      moveSpeed: 3.0,
      damage: 6,
      attackRangeM: 1.4,
      attackIntervalS: 1.2,
      spawnCost: 1,
      capsule: { radius: 0.4, height: 1.2 },
      element: "Physical",
    },
  ],
  [
    "fast_skitter" as EnemyDefId,
    {
      maxHealth: 12,
      moveSpeed: 5.0,
      damage: 4,
      attackRangeM: 1.2,
      attackIntervalS: 0.9,
      spawnCost: 1,
      capsule: { radius: 0.35, height: 1.0 },
      element: "Physical",
    },
  ],
  [
    "tank_bulwark" as EnemyDefId,
    {
      maxHealth: 60,
      moveSpeed: 2.0,
      damage: 12,
      attackRangeM: 1.8,
      attackIntervalS: 1.8,
      spawnCost: 3,
      capsule: { radius: 0.55, height: 1.6 },
      element: "Physical",
    },
  ],
  [
    "ranged_spitter" as EnemyDefId,
    {
      maxHealth: 16,
      moveSpeed: 2.6,
      damage: 7,
      attackRangeM: 12.0,
      attackIntervalS: 1.5,
      spawnCost: 2,
      capsule: { radius: 0.4, height: 1.3 },
      element: "Earth",
    },
  ],
  [
    "explosive_bloom" as EnemyDefId,
    {
      maxHealth: 14,
      moveSpeed: 4.2,
      damage: 22,
      attackRangeM: 2.0,
      attackIntervalS: null,
      spawnCost: 2,
      capsule: { radius: 0.45, height: 1.1 },
      element: "Fire",
    },
  ],
];

/**
 * The `R-11.2` rows keyed by archetype id. Built once at module load; `Map`-keyed
 * so a lookup never depends on iteration order (`AGENTS.md` §4).
 */
export const ARCHETYPE_STATS: ReadonlyMap<EnemyDefId, ArchetypeStatRow> = new Map(ROWS);

/**
 * The `R-11.2` row for an archetype, or throw a named diagnostic. A missing row
 * means the record has no rulebook backing — a content error, and one worth
 * naming rather than returning `undefined` into a stat block (`AGENTS.md` §4's
 * diagnostics policy: a failure names the field and the rule).
 */
export function archetypeStatRow(id: EnemyDefId): ArchetypeStatRow {
  const row = ARCHETYPE_STATS.get(id);
  if (row === undefined) {
    throw new Error(
      `archetype-stats: no R-11.2 row for archetype "${id}" — every EnemyDef's base stats come from R-11.2 and the row is its single declaration (06 §2.3).`,
    );
  }
  return row;
}
