/**
 * `sim/spawn/difficulty` — the **single declaration site** for `D` (`R-11.5`)
 * and the per-stat scaling it drives (`R-11.6`).
 *
 * **There is exactly one `D` in the repo.** `R-13.3` is explicit: *"No other
 * per-region hidden multiplier exists — all region scaling lives in those two
 * formulas"* (`R-11.5`'s `regionMult`, `R-9.1`'s XP multiplier). `06` §13 records
 * that a second copy of the difficulty formula was the defect this codebase
 * actually hit, so **callers import `difficulty()` from here and never
 * re-derive it** — a test must assert against this function, not a private
 * re-implementation of it.
 *
 * `D` is a **pure function of run state**: elapsed run time, region index, player
 * level and the difficulty setting. It reads no ambient input — no clock, no
 * global, no world handle — which is what makes it step-testable in isolation
 * (`06` §7.8) and impossible to desynchronise from a replay.
 *
 * **Units.** `t` is `runTimeS` in seconds (`R-1.15`), which advances only in
 * `RUN_ACTIVE`/`BOSS_INTRO`, so `D`'s time term does not advance while frozen
 * (`06` §7.7).
 */

import {
  DIFFICULTY_MAX,
  DIFFICULTY_MIN,
  DIFFICULTY_SETTING_MULT_EASY,
  DIFFICULTY_SETTING_MULT_HARD,
  DIFFICULTY_SETTING_MULT_NORMAL,
  ENEMY_ATTACK_INTERVAL_FLOOR_S,
  ENEMY_SPEED_CAP_MPS,
  ROUND_DIFFICULTY_STEP,
  SPAWN_RAMP_TIME_S,
  type DifficultySetting,
} from "@/content/balance";

/**
 * The four inputs `R-11.5`'s formula reads. Passed as one struct so a caller
 * cannot forget a factor and silently get a different `D`.
 *
 * Every field is **run state**, never ambient: a struct built from the world is
 * a pure function of the world, so two runs of one seed agree.
 */
export interface DifficultyInputs {
  /** `t` — elapsed gameplay seconds (`R-1.15`). */
  readonly runTimeS: number;
  /** The current region index (`R-13.1`); `0` in Survival. */
  readonly regionIndex: number;
  /** The player's current level (`R-9.6`); `1` at run start. */
  readonly playerLevel: number;
  /** The `R-11.5` difficulty setting. */
  readonly setting: DifficultySetting;
  /**
   * The stage machine's 1-based wave while a wave region's wave is running or just
   * completed, from {@link roundWaveOf}; `0` in every other state (`R-11.22`).
   * Omitted means `0`: a caller outside a wave region (a gate encounter, a Survival
   * boss) gets the neutral round factor without naming it.
   */
  readonly roundWave?: number;
}

/**
 * `R-11.22` — the wave that feeds the round factor, or `0` for "no round".
 *
 * The factor applies only while the stage machine is in `WAVE_ACTIVE` or
 * `WAVE_COMPLETE` of a Classic wave region. Region 3, a gate encounter and the
 * boss intro are other stage states, and Survival is excluded by its mode: its
 * `D` already ramps with `runTimeS`, so a round term would count the ramp twice.
 *
 * `stageState` is the stage machine's state name; it is taken as a string so this
 * module stays a leaf and does not import `sim/stage`.
 */
export function roundWaveOf(mode: string, stageState: string, stageWaveIndex: number): number {
  if (mode === "survival") return 0;
  if (stageState !== "WAVE_ACTIVE" && stageState !== "WAVE_COMPLETE") return 0;
  return stageWaveIndex;
}

/**
 * The `R-11.22` round factor: `1 + ROUND_DIFFICULTY_STEP × (roundWave - 1)`, and
 * exactly `1.0` when no round is running (`roundWave <= 0`) and at wave 1.
 */
export function roundMult(roundWave: number): number {
  if (roundWave <= 0) return 1.0;
  return 1 + ROUND_DIFFICULTY_STEP * (roundWave - 1);
}

/**
 * The `R-11.5` region factor: `1 + 0.25 × (regionIndex - 1)` in Classic, and
 * exactly `1.0` in Survival.
 *
 * Region index `0` is `06` §8.3's Survival marker (`regionIndex = 0`, no region
 * term), so the formula's `(regionIndex - 1)` would otherwise yield `0.75` and
 * silently make Survival *easier* than region 1; the explicit branch is what
 * `R-11.5`'s table requires and is why this is a named function rather than an
 * inlined expression.
 *
 * A negative index is clamped to Survival's `1.0` rather than producing a
 * sub-`1.0` factor: no legal run has one, and clamping keeps the function total
 * without inventing a value.
 */
export function regionMult(regionIndex: number): number {
  if (regionIndex <= 0) return 1.0;
  return 1 + 0.25 * (regionIndex - 1);
}

/** The `R-11.5` player-level factor: `1 + 0.02 × (playerLevel - 1)`. */
export function levelMult(playerLevel: number): number {
  return 1 + 0.02 * (playerLevel - 1);
}

/** The `R-11.5` setting factor, from its three declared constants. */
export function settingMult(setting: DifficultySetting): number {
  switch (setting) {
    case "easy":
      return DIFFICULTY_SETTING_MULT_EASY;
    case "normal":
      return DIFFICULTY_SETTING_MULT_NORMAL;
    case "hard":
      return DIFFICULTY_SETTING_MULT_HARD;
  }
}

/**
 * The `R-11.5` difficulty setting every run uses, in the sim's lowercase form. The director
 * and the round events that spawn scaled enemies both read it here, so they agree on `D`.
 *
 * **Known seam, reported rather than faked.** `RunConfig.difficulty`
 * (`"Easy" | "Normal" | "Hard"`) is the rulebook's run-start input, but it has
 * **no `World` member** — `World` carries no `config` field, and `RunConfig` is
 * not reachable from `Sim` after construction. So this system cannot read the
 * run's real setting today. It uses the neutral `normal` multiplier
 * (`DIFFICULTY_SETTING_MULT_NORMAL`) and says so, rather than inventing a
 * `World.config` member to plumb it through — a wrong-but-plausible member would be worse than an honest gap.
 *
 * `World.budget`'s director state does carry the real `R-1.3` mode, which the
 * director needs for the Survival path; only the *difficulty setting* is
 * unavailable. Wiring it is a small follow-up: add a `World` member seeded from
 * `RunConfig.difficulty` in `bootstrapSim`, exactly as `mode` reaches the
 * director state.
 */
export const DIFFICULTY_SETTING_DEFAULT: DifficultyInputs["setting"] = "normal";

/**
 * `R-11.5` — the difficulty scalar.
 *
 * `D = (1 + t / SPAWN_RAMP_TIME_S) × regionMult × roundMult × levelMult × difficultySetting`,
 * clamped to `[DIFFICULTY_MIN, DIFFICULTY_MAX]`.
 *
 * The clamp is `R-18.19`'s: it is what makes a very long Survival run plateau
 * rather than diverge numerically.
 */
export function difficulty(inputs: DifficultyInputs): number {
  const timeRamp = 1 + inputs.runTimeS / SPAWN_RAMP_TIME_S;
  const raw =
    timeRamp *
    regionMult(inputs.regionIndex) *
    roundMult(inputs.roundWave ?? 0) *
    levelMult(inputs.playerLevel) *
    settingMult(inputs.setting);
  if (raw < DIFFICULTY_MIN) return DIFFICULTY_MIN;
  if (raw > DIFFICULTY_MAX) return DIFFICULTY_MAX;
  return raw;
}

/**
 * `R-11.6` — scales one base stat row by `D`.
 *
 * Returns a **new object**, so this is a load/spawn-time helper and **not** a
 * hot-path function: it is called when an enemy is spawned (or in a test), not
 * once per tick per live enemy. The director's per-tick path reads precomputed
 * values and calls none of this.
 *
 * The four rules are `R-11.6`'s verbatim:
 * - health `× (1 + 0.6 × (D - 1))`;
 * - damage `× (1 + 0.35 × (D - 1))`;
 * - speed `× (1 + 0.05 × (D - 1))`, capped at `ENEMY_SPEED_CAP_MPS`;
 * - attack interval never scales below `ENEMY_ATTACK_INTERVAL_FLOOR_S`.
 *
 * The interval floor is a **floor on the interval**, not a multiplier: `R-11.6`
 * says intervals *"do not scale below"* that value, so the returned interval is
 * `max(base, floor)`. `R-11.6` fixes no interval *multiplier*, so none is
 * invented here.
 */
export function scaleStatsByD<T extends ScaledStatRow>(base: T, d: number): T {
  const interval =
    base.attackIntervalS === null
      ? null
      : Math.max(base.attackIntervalS, ENEMY_ATTACK_INTERVAL_FLOOR_S);
  return {
    ...base,
    maxHealth: base.maxHealth * healthScaleOf(d),
    damage: base.damage * damageScaleOf(d),
    moveSpeed: scaledMoveSpeed(base.moveSpeed, d),
    attackIntervalS: interval,
  };
}

/** `R-11.6`: the health multiplier, `1 + 0.6 × (D - 1)`. Allocates nothing. */
export function healthScaleOf(d: number): number {
  return 1 + 0.6 * (d - 1);
}

/** `R-11.6`: the damage multiplier, `1 + 0.35 × (D - 1)`. Allocates nothing. */
export function damageScaleOf(d: number): number {
  return 1 + 0.35 * (d - 1);
}

/** `R-11.6`: `baseSpeed × (1 + 0.05 × (D - 1))`, capped at `ENEMY_SPEED_CAP_MPS`. */
export function scaledMoveSpeed(baseSpeed: number, d: number): number {
  const speed = baseSpeed * (1 + 0.05 * (d - 1));
  return speed > ENEMY_SPEED_CAP_MPS ? ENEMY_SPEED_CAP_MPS : speed;
}

/**
 * The minimal row {@link scaleStatsByD} needs. Structural rather than a named
 * import of `content/enemies`' `ArchetypeStatRow`, so this module stays a leaf
 * and a caller can pass that row unchanged — the fields it reads are exactly the
 * four `R-11.6` scales.
 */
export interface ScaledStatRow {
  /** Base HP (`R-11.2`). */
  readonly maxHealth: number;
  /** Base damage per hit (`R-11.2`). */
  readonly damage: number;
  /** Base speed in m/s (`R-11.2`). */
  readonly moveSpeed: number;
  /** Base attack interval in seconds; `null` where the row has none (`R-11.2`). */
  readonly attackIntervalS: number | null;
}
