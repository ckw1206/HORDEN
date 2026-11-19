/**
 * `content/tuning/live-tuning` — the one override seam (`DECISIONS.md` D-541).
 *
 * The sim reads a handful of rulebook numbers through an `export const` binding, and three of
 * its tables are copied from the content records when the module loads. A binding cannot be
 * patched, so the sim reads these numbers from {@link LIVE_TUNING} instead, a plain object
 * whose every field is initialised **from** the rulebook constant it stands for. Nothing writes
 * it in production, so each read returns the very number the constant held: no state hash moves.
 *
 * The only writer is the dev-only admin overlay (`app/dev/admin/apply`), and only between
 * `stepSimulation` batches. A sim cache that was built from content records registers a
 * rebuilder with {@link onTuningApplied}; the overlay calls {@link notifyTuningApplied} after it
 * patches the records, so the caches rebuild from the patched values.
 *
 * Every field names its rule. Declarations only; no clock and no randomness (`R-16.3`).
 */

import { SPAWN_BASE_RATE } from "@/content/balance";
import { INTER_WAVE_PAUSE_S, SURVIVAL_BOSS_PERIOD_S, WAVE_DURATION_S } from "@/content/balance";
import {
  DASH_CHARGES_BASE,
  DASH_CHARGE_RECHARGE_S,
  DASH_RECHARGE_FLOOR_MULT,
  JUMP_VELOCITY_MPS,
  PLAYER_MAX_SPEED_MPS,
} from "@/content/player";
import { secondsToTicks } from "@/core/time";

/** The values the sim reads live. Each field is the rule's constant until the overlay writes it. */
export interface LiveTuning {
  /** `R-11.13` `SPAWN_BASE_RATE`, points per second. */
  spawnBaseRate: number;
  /** `R-1.6` `WAVE_DURATION_S`. */
  waveDurationS: number;
  /** `R-1.6` in ticks, kept equal to `waveDurationS` by {@link setWaveTimingS}. */
  waveDurationTicks: number;
  /** `R-11.17` `INTER_WAVE_PAUSE_S`. */
  interWavePauseS: number;
  /** `R-11.17` in ticks, kept equal to `interWavePauseS` by {@link setWaveTimingS}. */
  interWavePauseTicks: number;
  /** `R-1.12` `SURVIVAL_BOSS_PERIOD_S`. */
  survivalBossPeriodS: number;
  /** `R-9.5`: the factor on every XP threshold; `1` is the rulebook curve. */
  xpCurveMult: number;
  /** `R-3.1` `PLAYER_MAX_SPEED_MPS`, m/s. */
  playerMaxSpeedMps: number;
  /** `R-3.6` `JUMP_VELOCITY_MPS`, m/s. */
  jumpVelocityMps: number;
  /** `R-3.9` `DASH_CHARGES_BASE`. */
  dashChargesBase: number;
  /** `R-3.9` `DASH_CHARGE_RECHARGE_S` in ticks. */
  dashRechargeTicks: number;
  /** `R-3.9`: the recharge floor, `DASH_CHARGE_RECHARGE_S × DASH_RECHARGE_FLOOR_MULT`, in ticks. */
  dashRechargeMinTicks: number;
  /** Ability ids the level-up pool must not offer or raise (empty in production). */
  disabledAbilityIds: Set<string>;
}

/** The rulebook's own values, the shape {@link LIVE_TUNING} starts as. */
function rulebookTuning(): LiveTuning {
  return {
    spawnBaseRate: SPAWN_BASE_RATE,
    waveDurationS: WAVE_DURATION_S,
    waveDurationTicks: secondsToTicks(WAVE_DURATION_S),
    interWavePauseS: INTER_WAVE_PAUSE_S,
    interWavePauseTicks: secondsToTicks(INTER_WAVE_PAUSE_S),
    survivalBossPeriodS: SURVIVAL_BOSS_PERIOD_S,
    xpCurveMult: 1,
    playerMaxSpeedMps: PLAYER_MAX_SPEED_MPS,
    jumpVelocityMps: JUMP_VELOCITY_MPS,
    dashChargesBase: DASH_CHARGES_BASE,
    dashRechargeTicks: secondsToTicks(DASH_CHARGE_RECHARGE_S),
    dashRechargeMinTicks: secondsToTicks(DASH_CHARGE_RECHARGE_S * DASH_RECHARGE_FLOOR_MULT),
    disabledAbilityIds: new Set<string>(),
  };
}

/** The live tuning object the sim reads. Written only by the dev admin overlay. */
export const LIVE_TUNING: LiveTuning = rulebookTuning();

/** A copy of the rulebook values, for a caller that needs the defaults. */
export function rulebookTuningDefaults(): Readonly<LiveTuning> {
  return rulebookTuning();
}

/** Put every field back to the rulebook value. */
export function resetLiveTuning(): void {
  Object.assign(LIVE_TUNING, rulebookTuning());
}

/** Set the wave and pause lengths in seconds and keep their tick counts equal to them. */
export function setWaveTimingS(waveDurationS: number, interWavePauseS: number): void {
  LIVE_TUNING.waveDurationS = waveDurationS;
  LIVE_TUNING.waveDurationTicks = secondsToTicks(waveDurationS);
  LIVE_TUNING.interWavePauseS = interWavePauseS;
  LIVE_TUNING.interWavePauseTicks = secondsToTicks(interWavePauseS);
}

/** Set the dash recharge in seconds, with its floor at the rulebook's share of it. */
export function setDashRechargeS(seconds: number): void {
  LIVE_TUNING.dashRechargeTicks = secondsToTicks(seconds);
  LIVE_TUNING.dashRechargeMinTicks = secondsToTicks(seconds * DASH_RECHARGE_FLOOR_MULT);
}

const rebuilders: (() => void)[] = [];

/** Register a sim cache that is built from content records; it rebuilds when the overlay patches them. */
export function onTuningApplied(rebuild: () => void): void {
  rebuilders.push(rebuild);
}

/** Run every registered rebuilder, in registration order. Called by the overlay after it patches records. */
export function notifyTuningApplied(): void {
  for (let i = 0; i < rebuilders.length; i += 1) rebuilders[i]!();
}
