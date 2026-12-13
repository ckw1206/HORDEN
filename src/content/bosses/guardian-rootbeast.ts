/**
 * `guardian_rootbeast` — the region-2 Guardian boss (`06` §11, `R-12.1`–`R-12.13`).
 *
 * **Shape.** `06` §10.5's worked example is the shape for phase 1 verbatim: three
 * moves (`rb_swipe` melee, `rb_slam` heavy AoE with a `slamZone` hazard hook,
 * `rb_seedpack` summon with a telegraph), `summonBurstOnEnter: 3`, and every
 * timing citing `R-12.6`'s defaults rather than restating them. Phases 2 and 3
 * follow the same shape; `06` §10.5's closing note makes them **content**, and
 * `06` Deferred item 6 fixes the minimal default — *"one melee, one AoE/arena
 * mechanic, one signature per phase"*.
 *
 * **What is authored here and what is cited.** A boss's own HP, damage, capsule,
 * move weights and range brackets are this record's content — the definition
 * site, not a restatement (`AGENTS.md` §1). Every *rule* number (a wind-up
 * default, the transition duration, the summon cap, the debuff halving) is read
 * from `./constants`, which names its owning rule. `06` §2.3's "values cite
 * `R-12.6` defaults and `R-12.8` mechanics; nothing bespoke" is the standard this
 * file holds to.
 *
 * **No branch on `id` anywhere.** This record is read by `sim/boss/boss-fsm`
 * (`phases`, `isFinal`), `sim/boss/arena-mechanics` (`arenaMechanics[]`, by
 * `kind`), `sim/boss/boss-summons` (`summonBudgetPerPhase`) and
 * `sim/boss/boss-scaling` (`baseMaxHealth`/`baseDamage`). No consumer compares
 * the id, which is what makes the second boss a data file.
 *
 * **IP.** Rootbeast is the design's own original creature (`06` §11's MVP
 * encounter list). Nothing here derives from any franchise.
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
  SLAM_ZONE_DAMAGE,
  SLAM_ZONE_RADIUS_M,
  SLAM_ZONE_WINDUP_S,
} from "./constants";
import type { TelegraphStyleId } from "@/content/enemies";

/**
 * Phase 1 (`06` §10.5's worked example). Basic attacks plus a minor summon —
 * `R-12.4`'s phase-1 description. `enterAtHpFrac: 1.0` because phase 1 is
 * entered at encounter start, not by an HP crossing.
 */
const phase1 = {
  index: 1 as const,
  enterAtHpFrac: 1.0,
  // `BOSS_PHASE_ATTACK_SPEED_MULT[1]` / `BOSS_PHASE_RECOVERY_MULT[1]` (R-12.4).
  attackSpeedMult: BOSS_PHASE_ATTACK_SPEED_MULT[0]!,
  recoveryMult: BOSS_PHASE_RECOVERY_MULT[0]!,
  slowImmune: true,
  moves: [
    {
      id: "rb_swipe",
      abilityRef: "rootbeast_swipe" as AbilityDefId,
      selectionWeight: 50,
      minRangeM: 0,
      maxRangeM: 3.5,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: false,
      cooldownS: 2.0,
    },
    {
      id: "rb_slam",
      abilityRef: "rootbeast_slam" as AbilityDefId,
      selectionWeight: 30,
      minRangeM: 2.0,
      maxRangeM: 7.0,
      // Heavy attacks override the wind-up to the longer telegraph (R-12.6).
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      // `06` §10.4 is binding: heavy ⇒ telegraph visible for the whole wind-up.
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 9.0,
      spawnsHazard: { kind: "slamZone" as const },
    },
    {
      id: "rb_seedpack",
      abilityRef: "boss_summon_pack" as AbilityDefId,
      selectionWeight: 20,
      minRangeM: 0,
      maxRangeM: 99,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      // A summon telegraphs even though it is not heavy: the player must be able
      // to see the pack coming (R-12.6), and `06` §10.5 authors it this way.
      requiresTelegraph: true,
      cooldownS: 12.0,
      summons: { count: 3, spread: 4.0 },
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rb_charge",
      abilityRef: "rootbeast_charge" as AbilityDefId,
      selectionWeight: 22,
      minRangeM: 6.0,
      maxRangeM: 16.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.5, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 11.0,
    },
  ],
  summonBurstOnEnter: 3,
} satisfies BossDef["phases"][number];

/**
 * Phase 2 (`R-12.4`: *"adds area attacks, ground hazards, increased attack
 * frequency"*). The phase-entry hazard is the phase's signature, and the melee
 * gains a second, longer-reaching option so the phase is not a repetition of
 * phase 1 with bigger numbers.
 */
const phase2 = {
  index: 2 as const,
  enterAtHpFrac: BOSS_PHASE_THRESHOLDS[0]!,
  attackSpeedMult: BOSS_PHASE_ATTACK_SPEED_MULT[1]!,
  recoveryMult: BOSS_PHASE_RECOVERY_MULT[1]!,
  slowImmune: true,
  moves: [
    {
      id: "rb_swipe",
      abilityRef: "rootbeast_swipe" as AbilityDefId,
      selectionWeight: 40,
      minRangeM: 0,
      maxRangeM: 3.5,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: false,
      cooldownS: 1.6,
    },
    {
      id: "rb_slam",
      abilityRef: "rootbeast_slam" as AbilityDefId,
      selectionWeight: 35,
      minRangeM: 2.0,
      maxRangeM: 8.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 9.0,
      spawnsHazard: { kind: "slamZone" as const },
    },
    {
      id: "rb_seedpack",
      abilityRef: "boss_summon_pack" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 0,
      maxRangeM: 99,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: true,
      cooldownS: 10.0,
      summons: { count: 4, spread: 5.0 },
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rb_charge",
      abilityRef: "rootbeast_charge" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 6.0,
      maxRangeM: 16.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.5, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 10.0,
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rb_leap",
      abilityRef: "rootbeast_leap" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 5.0,
      maxRangeM: 13.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.55, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 11.0,
    },
  ],
  summonBurstOnEnter: 4,
  // `R-12.5`: the phase's `onEnter` effects run — here, a ground hazard.
  onEnterHazards: [{ kind: "slamZone" as const, radiusM: SLAM_ZONE_RADIUS_M }],
} satisfies BossDef["phases"][number];

/**
 * Phase 3 (`R-12.4`: *"enrage (R-12.7), a signature attack, and shorter recovery
 * windows"*). Entering this phase is what sets the enrage flag — enrage is
 * **not** a state (`06` §9.2), it is a flag the FSM raises on entry and applies
 * monotonically for the rest of the encounter.
 */
const phase3 = {
  index: 3 as const,
  enterAtHpFrac: BOSS_PHASE_THRESHOLDS[1]!,
  attackSpeedMult: BOSS_PHASE_ATTACK_SPEED_MULT[2]!,
  recoveryMult: BOSS_PHASE_RECOVERY_MULT[2]!,
  slowImmune: true,
  moves: [
    {
      id: "rb_swipe",
      abilityRef: "rootbeast_swipe" as AbilityDefId,
      selectionWeight: 30,
      minRangeM: 0,
      maxRangeM: 3.5,
      windupS: BOSS_WINDUP_DEFAULT_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false,
      requiresTelegraph: false,
      cooldownS: 1.2,
    },
    {
      id: "rb_slam",
      abilityRef: "rootbeast_slam" as AbilityDefId,
      selectionWeight: 30,
      minRangeM: 2.0,
      maxRangeM: 8.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 8.0,
      spawnsHazard: { kind: "slamZone" as const },
    },
    {
      // The phase-3 signature (R-12.4). Heavy, so it telegraphs for its whole
      // wind-up — a signature the player cannot read would be unavoidable
      // damage, which `06` §10.4 forbids.
      id: "rb_rootquake",
      abilityRef: "rootbeast_rootquake" as AbilityDefId,
      selectionWeight: 40,
      minRangeM: 0,
      maxRangeM: 12.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 9.0,
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rb_charge",
      abilityRef: "rootbeast_charge" as AbilityDefId,
      selectionWeight: 20,
      minRangeM: 6.0,
      maxRangeM: 16.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.5, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 8.0,
    },
    {
      // D-685: a moving attack (see `content/bosses/moves`). Heavy, so it telegraphs its whole wind-up.
      id: "rb_leap",
      abilityRef: "rootbeast_leap" as AbilityDefId,
      selectionWeight: 25,
      minRangeM: 5.0,
      maxRangeM: 13.0,
      windupS: BOSS_HEAVY_WINDUP_S,
      activeS: 0.55, // the body travels through the whole window
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true,
      requiresTelegraph: true,
      cooldownS: 9.0,
    },
  ],
  summonBurstOnEnter: 6,
  onEnterHazards: [{ kind: "slamZone" as const, radiusM: SLAM_ZONE_RADIUS_M }],
  signature: true,
} satisfies BossDef["phases"][number];

/**
 * Rootbeast — the region-2 Guardian (`06` §11). Tier `guardian` reads its XP and
 * Essence rows from `R-9.1` via `content/enemies/tier-values`, so no number from
 * that table is restated here; `isFinal: false` is why killing it opens the
 * region gate (`R-1.8`) without ending the run (`R-1.11`).
 */
export const guardianRootbeast: BossDef = {
  id: "guardian_rootbeast" as BossDefId,
  displayName: "Rootbeast",
  nameZhHant: "根獸",
  // `06` §11: the region-2 gate encounter (`R-1.8`'s gate wiring is 07's).
  arenaId: "arena_verdant_deep",
  // This record is the definition site for the encounter's base stats; both are
  // multiplied at encounter start by R-12.11's scalar, never at author time.
  baseMaxHealth: 2400,
  baseDamage: 26,
  moveSpeedMps: 3.2,
  addsEnemyDefId: "basic_crawler",
  capsule: { radius: 1.6, height: 3.4 },
  element: "Earth",
  // R-12.10's boss windows: Freeze/Slow immune, Shock/Vulnerability halved.
  cc: "boss",
  damageCapPerHit: BOSS_DAMAGE_CAP_PER_HIT,
  phases: [phase1, phase2, phase3],
  // R-12.8: the Guardian's MVP arena mechanic is `slamZone`.
  arenaMechanics: [
    {
      kind: "slamZone",
      placement: "at_player",
      damage: SLAM_ZONE_DAMAGE,
      radiusM: SLAM_ZONE_RADIUS_M,
      windupS: SLAM_ZONE_WINDUP_S,
    },
  ],
  // R-12.12: per-phase budgets, none above BOSS_SUMMON_CAP.
  summonBudgetPerPhase: [3, 4, 6],
  rewards: { essencePerTier: true },
  isFinal: false,
  tier: "guardian",
  telegraphStyle: "ground_ring" as TelegraphStyleId,
};
