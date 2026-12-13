/**
 * `content/balance` — the L1 balance-constants barrel (`10` §3.1; `10` §2.1 lists
 * balance tables such as the XP curve and spawn weights under L1). Re-exports by name only, never `export *` (`10` §4.1), and
 * carries no logic.
 *
 * **Why this module exists at all.** `IA-1` requires every cross-layer import to
 * terminate at a barrel (`…/index.ts`), and `AGENTS.md` §3 makes it a rule: *"A
 * module imports only from layers below it, and only through that module's public
 * entrypoint. Deep imports are forbidden."* So `sim/spawn` must import
 * `@/content/balance`, never `@/content/balance/spawn-weights`. The architecture
 * test enforces this, which is why every consumer in `src/sim/spawn/**` imports
 * from here.
 *
 * **One owner per value, and this barrel is not an owner.** Each constant below
 * is declared exactly once in the leaf module named in its group comment; the
 * barrel is a re-export site only, so there is still exactly one declaration site
 * per rulebook number (`AGENTS.md` §1).
 *
 * **Contents are grouped by owning rule**, so a reader looking for a number can
 * find its leaf without guessing:
 * - `R-11.13` spawn budget → `./budget-constants`
 * - `R-11.14` hard caps → `./caps`
 * - `R-11.5` difficulty and `R-11.25` calibration targets → `./difficulty-constants`
 * - `R-11.6` scaling caps → `./enemy-scaling`
 * - `R-11.18`/`R-11.20` elites → `./elite-constants`
 * - `R-11.15` placement → `./placement-constants`
 * - `R-11.16` spawn weights → `./spawn-weights`
 * - `R-1.6`/`R-1.7`/`R-1.12`/`R-11.17` waves → `./wave-constants`
 * - `R-11.22`–`R-11.24` round escalation, `R-19.7` Gilded Imp → `./round-constants`
 * - `R-24.8`/`R-24.10` drop beams, gold pickup tiers and sizes → `./drop-constants`
 */

// `R-11.13` — the spawn budget rate and the accumulator's clamp.
export { SPAWN_BASE_RATE, SPAWN_BUDGET_BACKLOG_MAX } from "./budget-constants";
export {
  COOP_BOSS_HEALTH_PER_EXTRA_PLAYER,
  COOP_REVIVE_HEALTH_FRACTION,
  COOP_REVIVE_INVULNERABLE_TICKS,
  COOP_REVIVE_RADIUS_M,
  COOP_REVIVE_TICKS,
  COOP_ENEMY_HEALTH_PER_EXTRA_PLAYER,
  COOP_SPAWN_RATE_PER_EXTRA_PLAYER,
  coopMultiplier,
} from "./coop";

// `R-11.14` — the hard caps. Read from their owner, never re-declared in `sim/`.
export { MAX_ENEMIES_ALIVE, POOL_ENEMY_CAPACITY, MAX_PROJECTILES_ALIVE } from "./caps";

// `R-11.5` — the difficulty constants `D`'s formula reads; `R-11.25` — the calibration targets.
export {
  SPAWN_RAMP_TIME_S,
  DIFFICULTY_SETTING_MULT_EASY,
  DIFFICULTY_SETTING_MULT_NORMAL,
  DIFFICULTY_SETTING_MULT_HARD,
  DIFFICULTY_MIN,
  DIFFICULTY_MAX,
  DIFFICULTY_SETTINGS,
  DIFFICULTY_TARGET_NOBUILD_WIN_MAX,
  DIFFICULTY_TARGET_MIDBUILD_WIN_MIN,
  DIFFICULTY_TARGET_MIDBUILD_WIN_MAX,
  DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MIN,
  DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MAX,
  CHALLENGE_WIN_DROP_MIN,
} from "./difficulty-constants";
export type { DifficultySetting } from "./difficulty-constants";

// `R-11.6` — the scaling caps.
export { ENEMY_SPEED_CAP_MPS, ENEMY_ATTACK_INTERVAL_FLOOR_S } from "./enemy-scaling";

// `R-11.18`/`R-11.20`/`R-11.26` — the elite constants and the ascending-id type walk order.
export {
  ELITE_RANDOM_CHANCE,
  ELITE_STAT_MULT,
  FREEZE_IMMUNITY_ELITE_S,
  ELITE_TYPE_COUNT_MVP,
  ELITE_ALPHA_WEIGHT,
  ELITE_STORMSHELL_WEIGHT,
  DUAL_MODIFIER_REGION_MIN,
  ELITE_TYPE_IDS,
  ELITE_HEAL_AMOUNT,
  ELITE_HEAL_GLOBE_CHANCE,
} from "./elite-constants";
export type { EliteTypeId } from "./elite-constants";

// `R-11.15` — the placement ring, try budget, anchor range and hard floor.
export {
  SPAWN_RING_MIN_M,
  SPAWN_RING_MAX_M,
  SPAWN_MIN_PLAYER_DIST_M,
  SPAWN_PLACEMENT_MAX_TRIES,
  SPAWN_ANCHOR_MAX_M,
} from "./placement-constants";

// `R-11.16` — the spawn-weight table and its ascending-id walk order.
export {
  SPAWN_WEIGHTS,
  SPAWN_WEIGHT_ARCHETYPE_IDS,
  spawnWeightFor,
  spawnWeightTotal,
} from "./spawn-weights";
export type { SpawnWeightRow } from "./spawn-weights";

// `R-1.6`/`R-1.7`/`R-1.12`/`R-11.17` — the wave clock and the throttle.
export {
  WAVES_PER_WAVE_REGION,
  WAVE_DURATION_S,
  ELITE_WAVE_BUDGET_MULT,
  ELITE_WAVE_GUARANTEED_ELITES,
  INTER_WAVE_PAUSE_S,
  SURVIVAL_ELITE_PERIOD_S,
  SURVIVAL_ELITE_BUDGET_MULT,
  SURVIVAL_ELITE_WINDOW_S,
  SURVIVAL_BOSS_PERIOD_S,
  SURVIVAL_BOSS_CYCLE,
} from "./wave-constants";
export type { SurvivalBossId } from "./wave-constants";

// `R-11.22`–`R-11.24` round escalation and `R-19.7`'s Gilded Imp record constants.
export {
  ROUND_DIFFICULTY_STEP,
  ARCHETYPE_UNLOCK_ROUND_BASIC,
  ARCHETYPE_UNLOCK_ROUND_FAST,
  ARCHETYPE_UNLOCK_ROUND_RANGED,
  ARCHETYPE_UNLOCK_ROUND_TANK,
  ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE,
  ROUND_BURST_BASE_POINTS,
  ROUND_CHOICE_EVERY_N_ROUNDS,
  ROUND_BURST_STEP_POINTS,
  TREASURE_IMP_DEF_ID,
  TREASURE_IMP_HP,
  TREASURE_IMP_SPEED_MPS,
  TREASURE_IMP_RADIUS_M,
  TREASURE_IMP_HEIGHT_M,
  TREASURE_IMP_XP_ORBS,
  TREASURE_IMP_ESSENCE,
} from "./round-constants";

// `R-24.8`/`R-24.10` — the drop beams and the gold pickup tiers and sizes.
export {
  GOLD_TIER_MEDIUM,
  GOLD_TIER_LARGE,
  GOLD_PICKUP_SCALE,
  DROP_BEAM_RARE_M,
  DROP_BEAM_EPIC_M,
  DROP_BEAM_ULTIMATE_M,
} from "./drop-constants";
