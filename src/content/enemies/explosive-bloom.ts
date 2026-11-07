/**
 * `explosive_bloom` — the Blastling (`06` §2.3, `R-11.1`). Explosive ·
 * `rush_detonate` · detonate.
 *
 * Per `06` §2.3's notes it reaches detonation range, fuses (`R-11.10`), detonates
 * for `damage` in the explosive radius, then self-kills and drops normal rewards.
 * Contact damage is tagged per `R-3.10`, which is why `contactDamage` is the one
 * flag that is `true` on this archetype and no other basic.
 */

import type { EnemyDef } from "./types";
import { ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE } from "@/content/balance";
import { archetypeStatRow } from "./archetype-stats";
import { tierXpValue, tierEssenceValue } from "./tier-values";
import { EXPLOSIVE_FUSE_S, EXPLOSIVE_RADIUS_M } from "./constants";

/** `R-11.2`'s row for this archetype; the record and the engine both read it. */
const row = archetypeStatRow("explosive_bloom" as EnemyDef["id"]);

export const explosiveBloom: EnemyDef = {
  id: "explosive_bloom" as EnemyDef["id"],
  displayName: "Blastling",
  tier: "explosive",

  presentation: {
    modelId: "mdl_cinderpod" as EnemyDef["presentation"]["modelId"],
    scale: 1,
    hitFlashColor: "#e0892b" as EnemyDef["presentation"]["hitFlashColor"],
    telegraphStyle: "tlg_detonate_bloom" as NonNullable<EnemyDef["presentation"]["telegraphStyle"]>,
    audioProfileId: "aud_cinderpod" as NonNullable<EnemyDef["presentation"]["audioProfileId"]>,
  },

  stats: {
    // R-11.2's explosive row: 14 HP, 4.2 m/s, and 22 damage — the detonation
    // damage, since this archetype has no repeating attack.
    maxHealth: row.maxHealth,
    damage: row.damage,
    moveSpeed: row.moveSpeed,
    capsule: row.capsule,
    armorDR: 0,
    resistances: { Physical: 0, Fire: 0.6, Water: -0.2, Lightning: 0, Earth: 0, Shadow: 0 },
    // R-11.11: staggers — the explosive tier is not stagger-resistant.
    poise: 0,
    knockbackResist: 0,
  },

  // R-11.1's explosive row: `rush_detonate`.
  behaviours: [{ key: "rush_detonate", params: { detonationRadiusM: row.attackRangeM } }],

  attack: {
    kind: "detonate",
    // R-11.10's fuse is the whole wind-up here (`EXPLOSIVE_FUSE_S`).
    windupS: EXPLOSIVE_FUSE_S,
    requiresTelegraph: true,
    fuseS: EXPLOSIVE_FUSE_S,
    radius: EXPLOSIVE_RADIUS_M,
  },

  // R-11.10: the self-kill counts as a normal death for reward purposes, so it
  // takes the ordinary explosive-tier row rather than a reduced one.
  drops: { xpOrbCount: 1, essenceDropChance: 1.0 },

  // R-9.1's explosive-tier row, read from its single declaration site.
  xpValue: tierXpValue("explosive"),
  essenceValue: tierEssenceValue("explosive"),

  spawn: {
    spawnCost: row.spawnCost,
    // Weights owned by content/balance/spawn-weights.ts (10 §8 R12).
    unlockAtRunTimeS: 0,
    // R-11.23: the round this archetype first enters the director's draw.
    unlockRound: ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE,
    directorEligible: true,
  },

  flags: {
    // R-3.10: explosive enemies are the only ones dealing tagged contact damage.
    contactDamage: true,
    // R-11.10: it detonates and dies rather than being killed.
    selfDetonates: true,
    elitePromotable: true,
    countsTowardConcurrency: true,
    isBoss: false,
    ccImmune: "none",
  },
};
