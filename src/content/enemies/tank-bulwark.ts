/**
 * `tank_bulwark` — the Obsidian Brute (`06` §2.3, `R-11.1`). Tank · `pursue_melee`
 * (slow profile) · melee.
 *
 * Per `06` §2.3's notes this is the same module again; what distinguishes it is
 * `poise`, which is set so the tank resists stagger per `R-11.11` (*"Tanks and
 * elites resist stagger (`poise ≥ 1` ignores stagger)"*), and its higher
 * `spawnCost`/weights, which come from `R-11.2`/`R-11.16` and are read from
 * their owners rather than restated here.
 */

import type { EnemyDef } from "./types";
import { ARCHETYPE_UNLOCK_ROUND_TANK } from "@/content/balance";
import { archetypeStatRow } from "./archetype-stats";
import { tierXpValue, tierEssenceValue } from "./tier-values";
import { ENEMY_MELEE_WINDUP_S } from "./constants";

/** `R-11.2`'s row for this archetype; the record and the engine both read it. */
const row = archetypeStatRow("tank_bulwark" as EnemyDef["id"]);

export const tankBulwark: EnemyDef = {
  id: "tank_bulwark" as EnemyDef["id"],
  displayName: "Obsidian Brute",
  tier: "tank",

  presentation: {
    modelId: "mdl_stonehusk" as EnemyDef["presentation"]["modelId"],
    scale: 1.15,
    hitFlashColor: "#8c8377" as EnemyDef["presentation"]["hitFlashColor"],
    telegraphStyle: "tlg_melee_slam" as NonNullable<EnemyDef["presentation"]["telegraphStyle"]>,
    audioProfileId: "aud_stonehusk" as NonNullable<EnemyDef["presentation"]["audioProfileId"]>,
  },

  stats: {
    maxHealth: row.maxHealth,
    damage: row.damage,
    moveSpeed: row.moveSpeed,
    capsule: row.capsule,
    // A plated content choice: some flat damage reduction (R-6.4's defenderDR).
    armorDR: 0.1,
    resistances: { Physical: 0.15, Fire: 0, Water: 0, Lightning: 0, Earth: 0, Shadow: 0 },
    // R-11.11: poise >= 1 ignores stagger. This is the tank's defining trait.
    poise: 1,
    knockbackResist: 0.5,
  },

  // R-11.1's tank row: `pursue_melee` with the slow profile carried by the R-11.2 row.
  behaviours: [{ key: "pursue_melee", params: { stopRangeM: row.attackRangeM } }],

  attack: {
    kind: "melee",
    windupS: ENEMY_MELEE_WINDUP_S,
    requiresTelegraph: true,
  },

  drops: { xpOrbCount: 1, essenceDropChance: 1.0 },

  // R-9.1's tank-tier row, read from its single declaration site.
  xpValue: tierXpValue("tank"),
  essenceValue: tierEssenceValue("tank"),

  spawn: {
    spawnCost: row.spawnCost,
    // Weights owned by content/balance/spawn-weights.ts (10 §8 R12).
    unlockAtRunTimeS: 0,
    // R-11.23: the round this archetype first enters the director's draw.
    unlockRound: ARCHETYPE_UNLOCK_ROUND_TANK,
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
