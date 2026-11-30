/**
 * `content/enemies` — the `EnemyDef` catalogue barrel (`06` §2, `10` §3.1, L1).
 * It re-exports the record type, the `R-11.2`/`R-9.1` value modules and the
 * loaded catalogue list, and owns the one `id → EnemyDef` lookup.
 *
 * **Adding an archetype is a data-only change** (`10` §7.2, charter §2.4): one
 * new record file plus one import and one array element here, plus the weight row
 * in its owner (`content/balance/spawn-weights.ts`, step 3). Nothing in `sim` is
 * touched — a system reads enemies only through this list and the behaviour
 * registry its `behaviours[].key` names.
 *
 * The catalogue is `06` §2.3's MVP basic roster: the five basic types `R-11.1`
 * requires. Elites are **not** authored here — `R-11.20` composes them as
 * `base archetype behaviour + one EliteModifier` (two from `DUAL_MODIFIER_REGION_MIN`
 * on, `R-11.26`), and `11` §5.8 gives
 * them their own `EliteDef` records under `content/enemies/elites/`.
 *
 * The list order is **declaration order** and is not a gameplay order — the
 * director selects by the `R-11.16` weighted table, which lives with its owner.
 */

import type { EnemyDef } from "./types";
import { basicCrawler } from "./basic-crawler";
import { fastSkitter } from "./fast-skitter";
import { tankBulwark } from "./tank-bulwark";
import { rangedSpitter } from "./ranged-spitter";
import { explosiveBloom } from "./explosive-bloom";
import { treasureImp } from "./treasure-imp";

export type {
  EnemyDef,
  EnemyStats,
  EnemyCapsule,
  EnemyPresentation,
  BehaviourRef,
  EnemyAttack,
  EnemyAttackTiming,
  MeleeAttack,
  RangedAttack,
  DetonateAttack,
  EnemyDrops,
  EnemySpawnData,
  EnemyFlags,
  ModelAssetId,
  HexColor,
  TelegraphStyleId,
  AudioProfileId,
  LootTableId,
} from "./types";

export { ARCHETYPE_STATS, archetypeStatRow } from "./archetype-stats";
export type { ArchetypeStatRow } from "./archetype-stats";

export { TIER_VALUES, tierValueRow, tierXpValue, tierEssenceValue, tierScore } from "./tier-values";
export type { TierValueRow } from "./tier-values";

export {
  ENEMY_MELEE_WINDUP_S,
  EXPLOSIVE_FUSE_S,
  EXPLOSIVE_RADIUS_M,
  EXPLOSIVE_DETONATION_RADIUS_M,
} from "./constants";

// The individual records, so a consumer (or a test) can name a def directly.
export { basicCrawler } from "./basic-crawler";
export { fastSkitter } from "./fast-skitter";
export { tankBulwark } from "./tank-bulwark";
export { rangedSpitter } from "./ranged-spitter";
export { explosiveBloom } from "./explosive-bloom";
export { treasureImp } from "./treasure-imp";

/**
 * Every authored enemy record, in declaration order — `06` §2.3's five basic
 * archetypes, then the event-tier `treasure_imp` last. The position is the
 * archetype code the `Enemy` row stores, so a new record appends and never reorders.
 * The MVP *basic* count (`R-11.1`) is measured over the catalogue by a test, not
 * hardcoded here.
 */
export const ENEMY_DEFS: readonly EnemyDef[] = [
  basicCrawler,
  fastSkitter,
  tankBulwark,
  rangedSpitter,
  explosiveBloom,
  treasureImp,
];

/**
 * Build the `id → EnemyDef` map the content registry stores. Keying by the
 * record's own `id` (not by array position) is what makes a lookup independent of
 * iteration order (`AGENTS.md` §4).
 */
export function enemyDefsById(defs: readonly EnemyDef[] = ENEMY_DEFS): Map<string, EnemyDef> {
  const byId = new Map<string, EnemyDef>();
  for (const def of defs) {
    byId.set(def.id, def);
  }
  return byId;
}
