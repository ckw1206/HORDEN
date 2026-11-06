/**
 * `content/balance/wave-constants` — the **single declaration site** for
 * `R-1.6`/`R-1.7`/`R-1.12`/`R-11.17`'s wave and throttle constants (L1).
 *
 * **Why this file exists.** `R-1.6` fixes `WAVES_PER_WAVE_REGION` and
 * `WAVE_DURATION_S`; `R-1.7` fixes `ELITE_WAVE_BUDGET_MULT` and
 * `ELITE_WAVE_GUARANTEED_ELITES`; `R-1.12` fixes the three Survival elite-window
 * constants; `R-11.17` fixes `INTER_WAVE_PAUSE_S`. `sim/spawn/wave-controller.ts`
 * reads them to run the wave clock and the throttle, and `sim/spawn/spawn-director.ts`
 * reads the multiplier. The wave shape is balance data, so it belongs to L1
 * `content` (`10` §2.1, §3.1), read downward by `sim` (`AGENTS.md` §3).
 *
 * **Names are the rulebook's own.** **Values are the rulebook's and must not be
 * changed** (`AGENTS.md` §4).
 */

/** `R-1.6` — sequential waves in a wave region. */
export const WAVES_PER_WAVE_REGION = 5;

/** `R-1.6` — each wave's duration in seconds. */
export const WAVE_DURATION_S = 30;

/**
 * `R-1.7` — the spawn-budget multiplier on the elite wave (the final wave of a
 * wave region). This is the value `R-11.17`'s `waveSpawnMult` takes on wave 5.
 */
export const ELITE_WAVE_BUDGET_MULT = 1.5;

/**
 * `R-1.7` — elites force-spawned at an elite wave's start
 * (`guaranteedElitesPending` in `06` §7.8's state).
 */
export const ELITE_WAVE_GUARANTEED_ELITES = 1;

/**
 * `R-11.17` — the between-wave pause in seconds, during which the spawn rate
 * drops to 0 so orbs can be collected.
 */
export const INTER_WAVE_PAUSE_S = 3.0;

/** `R-1.12` — the Survival elite window's period in seconds. */
export const SURVIVAL_ELITE_PERIOD_S = 60;

/** `R-1.12` — the multiplier applied to the spawn rate during the elite window. */
export const SURVIVAL_ELITE_BUDGET_MULT = 2.0;

/** `R-1.12` — the elite window's duration in seconds. */
export const SURVIVAL_ELITE_WINDOW_S = 10;

/** `R-1.12` — the periodic Survival boss cadence in seconds. */
export const SURVIVAL_BOSS_PERIOD_S = 180;

/**
 * `R-1.12` — the Survival boss cycle order: the Guardian, then the final boss,
 * repeating. `bossCycleIndex` indexes this list, so the order is gameplay data
 * fixed by the rule and declared once here.
 */
export const SURVIVAL_BOSS_CYCLE = ["guardian_rootbeast", "finalboss_rootheart"] as const;

/** The `R-1.12` Survival boss cycle entry union. */
export type SurvivalBossId = (typeof SURVIVAL_BOSS_CYCLE)[number];
