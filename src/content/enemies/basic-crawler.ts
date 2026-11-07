/**
 * `basic_crawler` — the Gloomimp, the reference basic host (`06` §2.3, `R-11.1`).
 * Basic · `pursue_melee` · melee. The archetype every other basic is a parameter
 * delta of (`06` §2.3's notes).
 *
 * A pure `EnemyDef` record: it drives behaviour only through its
 * `behaviours[].key` (`"pursue_melee"`), so it needs no code of its own
 * (`R-18.16`). Its base stats come from `R-11.2`'s row — read, never restated
 * (`06` §2.3).
 */

import type { EnemyDef } from "./types";
import { ARCHETYPE_UNLOCK_ROUND_BASIC } from "@/content/balance";
import { archetypeStatRow } from "./archetype-stats";
import { tierXpValue, tierEssenceValue } from "./tier-values";
import { ENEMY_MELEE_WINDUP_S } from "./constants";

/** `R-11.2`'s row for this archetype; the record and the engine both read it. */
const row = archetypeStatRow("basic_crawler" as EnemyDef["id"]);

export const basicCrawler: EnemyDef = {
  id: "basic_crawler" as EnemyDef["id"],
  displayName: "Gloomimp",
  tier: "basic",

  presentation: {
    modelId: "mdl_groveller" as EnemyDef["presentation"]["modelId"],
    scale: 1,
    hitFlashColor: "#c8452f" as EnemyDef["presentation"]["hitFlashColor"],
    telegraphStyle: "tlg_melee_arc" as NonNullable<EnemyDef["presentation"]["telegraphStyle"]>,
    audioProfileId: "aud_groveller" as NonNullable<EnemyDef["presentation"]["audioProfileId"]>,
  },

  stats: {
    maxHealth: row.maxHealth,
    damage: row.damage,
    moveSpeed: row.moveSpeed,
    capsule: row.capsule,
    // Content decisions R-11.2 does not fix (06 §2.3: R-11.2 carries the base
    // stat row; armour, resistances and knockback are the record's).
    armorDR: 0,
    resistances: { Physical: 0, Fire: 0, Water: 0, Lightning: 0, Earth: 0, Shadow: 0 },
    // R-11.11: `poise` 0 staggers on melee and large hits.
    poise: 0,
    knockbackResist: 0,
  },

  // R-11.1's basic row: `pursue_melee`. `stopRangeM` is R-11.2's attack range for
  // this archetype, read from the row rather than restated.
  behaviours: [{ key: "pursue_melee", params: { stopRangeM: row.attackRangeM } }],

  attack: {
    kind: "melee",
    // R-11.10's wind-up, read from its single declaration site.
    windupS: ENEMY_MELEE_WINDUP_S,
    requiresTelegraph: true,
  },

  drops: { xpOrbCount: 1, essenceDropChance: 1.0 },

  // R-9.1's basic-tier row, read from its single declaration site.
  xpValue: tierXpValue("basic"),
  essenceValue: tierEssenceValue("basic"),

  spawn: {
    spawnCost: row.spawnCost,
    // `spawnWeight` is omitted: R-11.16's weights are owned by
    // `content/balance/spawn-weights.ts` (10 §7.2 step 3, 10 §8 R12), not by the
    // archetype record. See EnemySpawnData.spawnWeight.
    unlockAtRunTimeS: 0,
    // R-11.23: the round this archetype first enters the director's draw.
    unlockRound: ARCHETYPE_UNLOCK_ROUND_BASIC,
    directorEligible: true,
  },

  flags: {
    contactDamage: false,
    selfDetonates: false,
    elitePromotable: true,
    countsTowardConcurrency: true,
    isBoss: false,
    ccImmune: "none",
  },
};
