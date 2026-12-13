/**
 * `finalboss_rootheart` — the region-3 Final boss (`06` §11, `R-12.1`–`R-12.13`).
 *
 * **Shape.** Same shape as `guardian_rootbeast`: three phases, each with a melee,
 * an area/arena mechanic and a signature, per `06` Deferred item 6's minimal
 * default. The differences from the Guardian are **all data** — a larger stat
 * line, the `bossRift` arena mechanic rather than `slamZone` (`R-12.8` names
 * exactly one MVP mechanic per boss), and `isFinal: true`, which is the single
 * field that changes behaviour (`R-12.13`: the final boss sets the run outcome to
 * `victory`, `R-1.11`).
 *
 * **Why that matters.** The FSM, the scheduler, the arena layer and the reward
 * layer read fields, never the id. If a future consumer needed to branch on
 * `finalboss_rootheart` to know the run had been won, this record's `isFinal`
 * would have failed its job — so the field is the whole seam, and `boss-rewards`
 * reads only it.
 *
 * **`bossRift` (`R-12.8`).** A spawner emitting `RIFT_EMIT_COUNT` basic enemies
 * per `RIFT_SPAWN_INTERVAL_S`. It is the Final boss's arena pressure: the arena
 * keeps producing trash while the boss itself is fought, so the phase script does
 * not have to carry all the pressure alone.
 *
 * **IP.** Rootheart is the design's own original creature (`06` §11). Nothing
 * here derives from any franchise.
 */

import type { AbilityDefId } from "@/core/ids";
import type { BossDef, BossDefId } from "./types";
import {
  BOSS_ACTIVE_DEFAULT_S,
  BOSS_DAMAGE_CAP_PER_HIT,
  BOSS_HEAVY_WINDUP_S,
  BOSS_PHASE_ATTACK_SPEED_MULT,
  BOSS_PHASE_RECOVERY_MULT,
  BOSS_PHASE_THRESHOLDS,
  BOSS_RECOVERY_DEFAULT_S,
  BOSS_WINDUP_DEFAULT_S,
  RIFT_EMIT_COUNT,
  RIFT_SPAWN_INTERVAL_S,
  SLAM_ZONE_DAMAGE,
  SLAM_ZONE_RADIUS_M,
  SLAM_ZONE_WINDUP_S,
} from "./constants";
import type { TelegraphStyleId } from "@/content/enemies";

/**
 * Phase 1 — the final boss's opening: a hard melee, a reach attack and a rift
 * pulse. The rift is the arena mechanic; the phase raises it on entry so the
 * arena is producing from the first second rather than waiting on a move.
 */
const phase1 = {
  index: 1 as const,
  enterAtHpFrac: 1.0,
  attackSpeedMult: BOSS_PHASE_ATTACK_SPEED_MULT[0]!,
  recoveryMult: BOSS_PHASE_RECOVERY_MULT[0]!,
  slowImmune: true,
  moves: [
    {
      id: "rh_cleave",
      abilityRef: "rootheart_cleave" as AbilityDefId,
      selectionWeight: 45,
      minRangeM: 0,
      maxRangeM: 4.0,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: false,
      cooldownS: 2.0,
    },
    {
      id: "rh_lash",
      abilityRef: "rootheart_lash" as AbilityDefId,
      selectionWeight: 35,
      minRangeM: 2.5,
      maxRangeM: 9.0,
      // Heavy: it removes more than 06 §10.4's fraction of a max HP, so it
      // telegraphs for the entire wind-up (R-12.6).
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 6.5,
    },
    {
      id: "rh_riftpulse",
      abilityRef: "boss_summon_pack" as AbilityDefId,
      selectionWeight: 20,
      minRangeM: 0,
      maxRangeM: 99,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: true,
      cooldownS: 11.0,
      summons: { count: 3, spread: 5.0 },
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rh_rush",
      abilityRef: "rootheart_rush" as AbilityDefId,
      selectionWeight: 20,
      minRangeM: 6.0,
      maxRangeM: 16.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.5, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 10.0,
    },
  ],
  summonBurstOnEnter: 3,
  onEnterHazards: [{ kind: "bossRift" as const }],
} satisfies BossDef["phases"][number];

/** Phase 2 — adds the ground hazard (`R-12.4`: *"adds area attacks, ground hazards"*). */
const phase2 = {
  index: 2 as const,
  enterAtHpFrac: BOSS_PHASE_THRESHOLDS[0]!,
  attackSpeedMult: BOSS_PHASE_ATTACK_SPEED_MULT[1]!,
  recoveryMult: BOSS_PHASE_RECOVERY_MULT[1]!,
  slowImmune: true,
  moves: [
    {
      id: "rh_cleave",
      abilityRef: "rootheart_cleave" as AbilityDefId,
      selectionWeight: 35,
      minRangeM: 0,
      maxRangeM: 4.0,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: false,
      cooldownS: 1.7,
    },
    {
      id: "rh_lash",
      abilityRef: "rootheart_lash" as AbilityDefId,
      selectionWeight: 30,
      minRangeM: 2.5,
      maxRangeM: 9.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 5.5,
    },
    {
      id: "rh_riftpulse",
      abilityRef: "boss_summon_pack" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 0,
      maxRangeM: 99,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: true,
      cooldownS: 9.0,
      summons: { count: 4, spread: 6.0 },
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rh_rush",
      abilityRef: "rootheart_rush" as AbilityDefId,
      selectionWeight: 20,
      minRangeM: 6.0,
      maxRangeM: 16.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.5, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 8.5,
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rh_heartfall",
      abilityRef: "rootheart_heartfall" as AbilityDefId,
      selectionWeight: 20,
      minRangeM: 5.0,
      maxRangeM: 14.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.55, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 11.0,
    },
  ],
  summonBurstOnEnter: 4,
  onEnterHazards: [{ kind: "slamZone" as const, radiusM: SLAM_ZONE_RADIUS_M }],
} satisfies BossDef["phases"][number];

/** Phase 3 — enrage, the signature, and the shortest recovery (`R-12.4`). */
const phase3 = {
  index: 3 as const,
  enterAtHpFrac: BOSS_PHASE_THRESHOLDS[1]!,
  attackSpeedMult: BOSS_PHASE_ATTACK_SPEED_MULT[2]!,
  recoveryMult: BOSS_PHASE_RECOVERY_MULT[2]!,
  slowImmune: true,
  moves: [
    {
      id: "rh_cleave",
      abilityRef: "rootheart_cleave" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 0,
      maxRangeM: 4.0,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: false,
      cooldownS: 1.3,
    },
    {
      id: "rh_lash",
      abilityRef: "rootheart_lash" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 2.5,
      maxRangeM: 9.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 4.5,
    },
    {
      // The phase-3 signature (R-12.4): a wide circle about the boss, heavily telegraphed.
      id: "rh_heartburst",
      abilityRef: "rootheart_heartburst" as AbilityDefId,
      selectionWeight: 50,
      minRangeM: 0,
      maxRangeM: 14.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 8.0,
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rh_rush",
      abilityRef: "rootheart_rush" as AbilityDefId,
      selectionWeight: 20,
      minRangeM: 6.0,
      maxRangeM: 16.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.5, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 7.0,
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rh_heartfall",
      abilityRef: "rootheart_heartfall" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 5.0,
      maxRangeM: 14.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.55, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 9.0,
    },
  ],
  summonBurstOnEnter: 6,
  onEnterHazards: [{ kind: "bossRift" as const }],
  signature: true,
} satisfies BossDef["phases"][number];

/**
 * Rootheart — the region-3 Final boss (`06` §11). `isFinal: true` is what makes
 * `sim/boss/boss-rewards` set the run outcome to `victory` on its death
 * (`R-12.13`, `R-1.11`); `tier: "finalboss"` is what makes `R-9.1` grant the
 * final-boss Essence row.
 */
export const finalbossRootheart: BossDef = {
  id: "finalboss_rootheart" as BossDefId,
  displayName: "Rootheart",
  nameZhHant: "根心",
  // `06` §11: the region-3 sanctum encounter; `R-13.6` gates its trigger.
  arenaId: "arena_rootheart_sanctum",
  baseMaxHealth: 4200,
  baseDamage: 34,
  moveSpeedMps: 3.6,
  addsEnemyDefId: "basic_crawler",
  capsule: { radius: 2.0, height: 4.2 },
  element: "Shadow",
  cc: "boss",
  damageCapPerHit: BOSS_DAMAGE_CAP_PER_HIT,
  phases: [phase1, phase2, phase3],
  // R-12.8: the Final boss's MVP arena mechanic is `bossRift`.
  arenaMechanics: [
    // Also hosted (R-12.8's numbers): phase 2's `onEnter` ground hazard (R-12.4) and the
    // phase-3 signature's hazard name this mechanic.
    {
      kind: "slamZone",
      placement: "at_player",
      damage: SLAM_ZONE_DAMAGE,
      radiusM: SLAM_ZONE_RADIUS_M,
      windupS: SLAM_ZONE_WINDUP_S,
    },
    {
      kind: "bossRift",
      placement: "anchored",
      intervalS: RIFT_SPAWN_INTERVAL_S,
      emitCount: RIFT_EMIT_COUNT,
    },
  ],
  summonBudgetPerPhase: [3, 4, 6],
  rewards: { essencePerTier: true },
  isFinal: true,
  tier: "finalboss",
  telegraphStyle: "ground_ring" as TelegraphStyleId,
};
