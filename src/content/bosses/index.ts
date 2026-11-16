/**
 * `content/bosses` — the `BossDef` catalogue barrel (`06` §11, `10` §3.1, L1).
 * It re-exports the record type, the rulebook constants, the load-time validator
 * and the loaded catalogue list, and owns the one `id → BossDef` lookup.
 *
 * **Adding a boss is a data-only change** (charter §2.4, `R-18.16`): one new
 * record file plus one import and one array element here. Nothing in `sim` is
 * touched — `sim/boss/**` reads the phase script, the arena mechanics and the
 * summon budgets as *fields*, and never branches on a `BossDefId`.
 *
 * The catalogue is `06` §11's MVP encounter list: **exactly two** bosses. `15` §5
 * M4's non-goals forbid more (*"No bosses beyond the MVP two"*), and no MVP
 * mini-boss encounter exists (`R-11.19`), so none is authored.
 *
 * The list order is **declaration order** and is not a gameplay order — Survival
 * draws the two in cycle order per `R-1.12`, which is M5's scheduling concern and
 * not a property of this array.
 */

import type { BossDef } from "./types";
import { guardianRootbeast } from "./guardian-rootbeast";
import { finalbossRootheart } from "./finalboss-rootheart";

export type {
  BossDef,
  BossPhaseDef,
  BossMoveDef,
  BossSummonDef,
  BossRewards,
  ArenaMechanicDef,
  ArenaMechanicKind,
  ArenaMechanicPlacement,
  HazardHook,
} from "./types";

export { ARENA_MECHANIC_KINDS } from "./types";

export {
  BOSS_PHASE_COUNT,
  BOSS_PHASE_THRESHOLDS,
  BOSS_PHASE_ATTACK_SPEED_MULT,
  BOSS_PHASE_RECOVERY_MULT,
  BOSS_TRANSITION_S,
  BOSS_WINDUP_DEFAULT_S,
  BOSS_ACTIVE_DEFAULT_S,
  BOSS_RECOVERY_DEFAULT_S,
  BOSS_HEAVY_WINDUP_S,
  BOSS_MIN_WINDUP_S,
  BOSS_FACE_WALK_FRACTION,
  BOSS_FEELER_COS,
  BOSS_FEELER_COUNT,
  BOSS_FEELER_LENGTH_M,
  BOSS_FEELER_SIN,
  BOSS_STEER_COMMIT_TICKS,
  ENRAGE_SPEED_MULT,
  ENRAGE_INTERVAL_MULT,
  ENRAGE_WINDUP_MULT,
  SURVIVAL_BOSS_ENRAGE_AFTER_S,
  SLAM_ZONE_DAMAGE,
  SLAM_ZONE_RADIUS_M,
  SLAM_ZONE_WINDUP_S,
  RIFT_SPAWN_INTERVAL_S,
  RIFT_EMIT_COUNT,
  BOSS_INTRO_S,
  BOSS_DEBUFF_MULT,
  BOSS_DAMAGE_CAP_PER_HIT,
  BOSS_HEALTH_SCALE_COEF,
  BOSS_DAMAGE_SCALE_COEF,
  BOSS_SUMMON_CAP,
  BOSS_ADD_RING_M,
} from "./constants";

export { BOSS_MOVE_EFFECTS, BOSS_SLAM_ZONE_ABILITY_ID, bossMoveEffectFor } from "./moves";
export type { BossMoveEffectDef, BossMoveKind } from "./moves";

export {
  validateBoss,
  validateBossCatalog,
  validateBossMoveRecords,
  assertValidBossCatalog,
} from "./validate";
export type { BossContentIssue, BossSource } from "./validate";

// The individual records, so a consumer (or a test) can name a def directly.
export { guardianRootbeast } from "./guardian-rootbeast";
export { finalbossRootheart } from "./finalboss-rootheart";

/**
 * Every authored boss record, in declaration order — `06` §11's two MVP
 * encounters. The MVP count is measured over the catalogue by a test, not
 * hardcoded here.
 */
export const BOSS_DEFS: readonly BossDef[] = [guardianRootbeast, finalbossRootheart];

/**
 * The authored catalogue paired with its file paths, for load-time diagnostics
 * (`AGENTS.md` §4: a validation failure names the content file).
 */
export const BOSS_SOURCES: readonly { readonly file: string; readonly def: BossDef }[] =
  BOSS_DEFS.map((def) => ({ file: `content/bosses/${def.id.replace(/_/g, "-")}.ts`, def }));

/**
 * Build the `id → BossDef` map the content registry stores. Keying by the
 * record's own `id` (not by array position) is what makes a lookup independent of
 * iteration order (`AGENTS.md` §4).
 */
export function bossDefsById(defs: readonly BossDef[] = BOSS_DEFS): Map<string, BossDef> {
  const byId = new Map<string, BossDef>();
  for (const def of defs) {
    byId.set(def.id, def);
  }
  return byId;
}
