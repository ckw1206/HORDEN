/**
 * `ranged_spitter` — the Bogcaster (`06` §2.3, `R-11.1`). Ranged ·
 * `kite_ranged` · ranged projectile.
 *
 * Per `06` §2.3's notes it fires the shared `spitter_bolt` ability — a
 * projectile resolved through `R-5.6` targeting and `R-5.8` motion — and its
 * element is Earth (`R-11.2`'s row).
 *
 * **Open dependency (reported, not worked around).** `spitter_bolt` is named by
 * `06` §2.3 but is **not in `content/abilities`' authored catalogue** (measured:
 * the twelve committed ability ids are `bramble_sweep`, `bulwark_tide`,
 * `cinder_bolt`, `flame_nova`, `frost_shard`, `inferno_maelstrom`,
 * `pyre_cataclysm`, `stone_eruption`, `tide_lance`, `umbral_darts`,
 * `verdant_maw`, `voltaic_arc`). Authoring it is a change to `content/abilities`,
 * which is a separate change, so this record references it by the
 * design's own name rather than inventing a substitute or silently pointing at an
 * unrelated ability. `R-18.16` requires an unresolved reference to fail at load;
 * enemies are not yet wired into `loadContent` (`content/registry/resolver.ts`
 * validates abilities/upgrades/evolutions only), so nothing is validated-but-wrong
 * today — but this reference must resolve before enemies join the load pass.
 */

import type { EnemyDef } from "./types";
import { ARCHETYPE_UNLOCK_ROUND_RANGED } from "@/content/balance";
import { archetypeStatRow } from "./archetype-stats";
import { tierXpValue, tierEssenceValue } from "./tier-values";

/** `R-11.2`'s row for this archetype; the record and the engine both read it. */
const row = archetypeStatRow("ranged_spitter" as EnemyDef["id"]);

export const rangedSpitter: EnemyDef = {
  id: "ranged_spitter" as EnemyDef["id"],
  displayName: "Bogcaster",
  tier: "ranged",

  presentation: {
    modelId: "mdl_mire_spitter" as EnemyDef["presentation"]["modelId"],
    scale: 1,
    hitFlashColor: "#5f8f4a" as EnemyDef["presentation"]["hitFlashColor"],
    telegraphStyle: "tlg_ranged_aim" as NonNullable<EnemyDef["presentation"]["telegraphStyle"]>,
    audioProfileId: "aud_mire_spitter" as NonNullable<EnemyDef["presentation"]["audioProfileId"]>,
  },

  stats: {
    maxHealth: row.maxHealth,
    damage: row.damage,
    moveSpeed: row.moveSpeed,
    capsule: row.capsule,
    armorDR: 0,
    // R-11.2's row gives this archetype Earth, so it least-resists its opposite.
    resistances: { Physical: 0, Fire: 0.1, Water: 0.25, Lightning: -0.1, Earth: 0.5, Shadow: 0 },
    // R-11.11: the ranged tier is not stagger-resistant.
    poise: 0,
    knockbackResist: 0,
  },

  // R-11.1's ranged row: `kite_ranged`. The band keeps the spitter at its
  // R-11.2 attack range while it fires (`06` §3.3).
  behaviours: [{ key: "kite_ranged", params: { fireRangeM: row.attackRangeM } }],

  attack: {
    kind: "ranged",
    windupS: 0.5,
    requiresTelegraph: true,
    projectile: "spitter_bolt" as NonNullable<
      Extract<EnemyDef["attack"], { kind: "ranged" }>
    >["projectile"],
  },

  drops: { xpOrbCount: 1, essenceDropChance: 1.0 },

  // R-9.1's ranged-tier row, read from its single declaration site.
  xpValue: tierXpValue("ranged"),
  essenceValue: tierEssenceValue("ranged"),

  spawn: {
    spawnCost: row.spawnCost,
    // Weights owned by content/balance/spawn-weights.ts (10 §8 R12).
    unlockAtRunTimeS: 0,
    // R-11.23: the round this archetype first enters the director's draw.
    unlockRound: ARCHETYPE_UNLOCK_ROUND_RANGED,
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
