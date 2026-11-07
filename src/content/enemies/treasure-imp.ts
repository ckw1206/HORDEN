/**
 * `treasure_imp` — the Gilded Imp, the `treasure_imp` round event's fleeing
 * enemy (`06` §2.3 event tier, `R-19.7`). Basic tier · `flee_low_hp` · never
 * attacks.
 *
 * The event spawns it; the director never does (`directorEligible: false`), so it
 * has no `R-11.16` weight and costs no budget. Its stats are `R-19.7`'s record
 * constants, scaled by `D` at spawn like any non-boss (`R-11.6`). It takes an
 * `Enemy` row, so it counts toward `MAX_ENEMIES_ALIVE` (`R-11.14`). Its Essence
 * is banked by the event, not by the reward step (`R-19.7`).
 *
 * **Not in `ENEMY_DEFS` yet.** The record is authored and exported, but the
 * catalogue does not list it until the `flee_low_hp` behaviour module exists:
 * listing it earlier would make `R-18.16`'s load check fail by name, and the
 * module is a change to `sim/ai/behaviours` and to the behaviour vocabulary in
 * `content/keys`, which this record does not own. The key below is cast for the
 * same reason; it joins `EnemyBehaviourId` when the module lands (`06` §3.5).
 *
 * "Never attacks" is `attack: null` (the record's existing form for it): the
 * attack system skips a null attack, and `stats.damage` is `0`.
 */

import type { EnemyBehaviourId } from "@/content/keys";
import type { EnemyDef } from "./types";
import {
  TREASURE_IMP_HEIGHT_M,
  TREASURE_IMP_HP,
  TREASURE_IMP_RADIUS_M,
  TREASURE_IMP_SPEED_MPS,
  TREASURE_IMP_XP_ORBS,
} from "@/content/balance";
import { tierXpValue, tierEssenceValue } from "./tier-values";

export const treasureImp: EnemyDef = {
  id: "treasure_imp" as EnemyDef["id"],
  displayName: "Gilded Imp",
  tier: "basic",

  presentation: {
    modelId: "mdl_gilded_imp" as EnemyDef["presentation"]["modelId"],
    scale: 1,
    hitFlashColor: "#e6c34a" as EnemyDef["presentation"]["hitFlashColor"],
  },

  stats: {
    maxHealth: TREASURE_IMP_HP,
    damage: 0,
    moveSpeed: TREASURE_IMP_SPEED_MPS,
    capsule: { radius: TREASURE_IMP_RADIUS_M, height: TREASURE_IMP_HEIGHT_M },
    armorDR: 0,
    resistances: { Physical: 0, Fire: 0, Water: 0, Lightning: 0, Earth: 0, Shadow: 0 },
    poise: 0,
    knockbackResist: 0,
  },

  // `R-19.7`: the flee threshold is at its maximum, so it flees at all times.
  behaviours: [{ key: "flee_low_hp" as EnemyBehaviourId, params: { fleeThreshold: 1 } }],

  attack: null,

  // `R-19.7`: `TREASURE_IMP_XP_ORBS` orbs (`R-9.3`); `R-9.1` tier values unchanged.
  drops: { xpOrbCount: TREASURE_IMP_XP_ORBS, essenceDropChance: 1.0 },
  xpValue: tierXpValue("basic"),
  essenceValue: tierEssenceValue("basic"),

  spawn: {
    // The event spawns it outside the budget, so no points are spent.
    spawnCost: 0,
    unlockAtRunTimeS: 0,
    unlockRound: 1,
    directorEligible: false,
  },

  flags: {
    contactDamage: false,
    selfDetonates: false,
    elitePromotable: false,
    countsTowardConcurrency: true,
    isBoss: false,
    ccImmune: "none",
  },
};
