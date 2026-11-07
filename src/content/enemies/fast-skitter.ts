/**
 * `fast_skitter` — the Flitfiend (`06` §2.3, `R-11.1`). Fast · `pursue_melee`
 * · melee.
 *
 * Per `06` §2.3's notes, this is *"the same module"* as the basic host with
 * `moveSpeed` from `R-11.2`'s fast row — the behaviour treats speed as a
 * first-class stat rather than needing a separate module. So the record differs
 * from `basic_crawler` only in its row and its identity; it adds no code.
 */

import type { EnemyDef } from "./types";
import { ARCHETYPE_UNLOCK_ROUND_FAST } from "@/content/balance";
import { archetypeStatRow } from "./archetype-stats";
import { tierXpValue, tierEssenceValue } from "./tier-values";
import { ENEMY_MELEE_WINDUP_S } from "./constants";

/** `R-11.2`'s row for this archetype; the record and the engine both read it. */
const row = archetypeStatRow("fast_skitter" as EnemyDef["id"]);

export const fastSkitter: EnemyDef = {
  id: "fast_skitter" as EnemyDef["id"],
  displayName: "Flitfiend",
  tier: "fast",

  presentation: {
    modelId: "mdl_skitterling" as EnemyDef["presentation"]["modelId"],
    scale: 0.9,
    hitFlashColor: "#d9743a" as EnemyDef["presentation"]["hitFlashColor"],
    telegraphStyle: "tlg_melee_arc" as NonNullable<EnemyDef["presentation"]["telegraphStyle"]>,
    audioProfileId: "aud_skitterling" as NonNullable<EnemyDef["presentation"]["audioProfileId"]>,
  },

  stats: {
    maxHealth: row.maxHealth,
    damage: row.damage,
    moveSpeed: row.moveSpeed,
    capsule: row.capsule,
    armorDR: 0,
    resistances: { Physical: 0, Fire: 0, Water: 0, Lightning: 0, Earth: 0, Shadow: 0 },
    // R-11.11: staggers — the fast tier is not stagger-resistant.
    poise: 0,
    knockbackResist: 0,
  },

  // R-11.1's fast row: `pursue_melee`, speed carried by the R-11.2 row above.
  behaviours: [{ key: "pursue_melee", params: { stopRangeM: row.attackRangeM } }],

  attack: {
    kind: "melee",
    windupS: ENEMY_MELEE_WINDUP_S,
    requiresTelegraph: true,
  },

  drops: { xpOrbCount: 1, essenceDropChance: 1.0 },

  // R-9.1's fast-tier row, read from its single declaration site.
  xpValue: tierXpValue("fast"),
  essenceValue: tierEssenceValue("fast"),

  spawn: {
    spawnCost: row.spawnCost,
    // Weights owned by content/balance/spawn-weights.ts (10 §8 R12).
    unlockAtRunTimeS: 0,
    // R-11.23: the round this archetype first enters the director's draw.
    unlockRound: ARCHETYPE_UNLOCK_ROUND_FAST,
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
