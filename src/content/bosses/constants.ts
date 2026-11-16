/**
 * `content/bosses/constants` — the rulebook's boss constants, declared once with
 * their `R-*` IDs (`AGENTS.md` §1). L1.
 *
 * **Why here.** `01-core-rules.md` owns these values and gives each a stable ID;
 * it names no module path. `06` §12's traceability table assigns the boss
 * *logic* to `sim/boss/**`, but a **content record may not import `sim`** —
 * `AGENTS.md` §3's imports are downward-only (`content` → `core`), so a record
 * that needs `BOSS_WINDUP_DEFAULT_S` cannot read it from a `sim` module. The
 * constants therefore live at L1, where both the records (`content/bosses/**`)
 * and the FSM (`sim/boss/**`) can read them downward.
 *
 * This mirrors `content/enemies/constants.ts`, for the same structural reason.
 *
 * **Not here:** anything a record does not need and no `sim` module reads from
 * L1. Each constant below is listed with the consumer that makes it necessary;
 * a constant with no consumer would be the placeholder `AGENTS.md` §5 forbids.
 */

/**
 * `R-12.3` — every boss has up to three phases. Consumed by the records (which
 * author three) and by `sim/boss/boss-fsm` (which refuses to enter a fourth).
 */
export const BOSS_PHASE_COUNT = 3;

/**
 * `R-12.3` — the HP thresholds of max HP at which phases 2 and 3 are entered.
 * A crossing to `<= 0.66` enters phase 2; `<= 0.33` enters phase 3. The FSM
 * reads this list; the records cite it in their `enterAtHpFrac` doc comments.
 */
export const BOSS_PHASE_THRESHOLDS: readonly number[] = [0.66, 0.33];

/**
 * `R-12.4` — attack-frequency multiplier per phase, indexed by `phaseIndex - 1`.
 * Phase 1 is `1.0` (the baseline), phases 2 and 3 are faster.
 */
export const BOSS_PHASE_ATTACK_SPEED_MULT: readonly number[] = [1.0, 1.25, 1.5];

/**
 * `R-12.4` — recovery-window multiplier per phase, indexed by `phaseIndex - 1`.
 * Phase 3's recovery is the shortest, which is what makes it the pressure phase.
 */
export const BOSS_PHASE_RECOVERY_MULT: readonly number[] = [1.0, 0.85, 0.65];

/** `R-12.5` — the `PHASE_TRANSITION` duration, in seconds. */
export const BOSS_TRANSITION_S = 1.2;

/** `R-12.6` — the default wind-up (telegraph) window, in seconds. */
export const BOSS_WINDUP_DEFAULT_S = 0.8;

/** `R-12.6` — the default active (damage-frame) window, in seconds. */
export const BOSS_ACTIVE_DEFAULT_S = 0.3;

/** `R-12.6` — the default recovery window, in seconds. */
export const BOSS_RECOVERY_DEFAULT_S = 0.7;

/**
 * `R-12.6` — the heavy-attack wind-up override, in seconds. `06` §10.4 is
 * binding: a heavy attack telegraphs for the *entire* wind-up and the wind-up is
 * long enough to dodge at base movement.
 */
export const BOSS_HEAVY_WINDUP_S = 1.4;

/**
 * `R-12.7` — the enrage wind-up floor, in seconds. Enrage multiplies telegraph
 * wind-ups by `ENRAGE_WINDUP_MULT` but may never bring one below this floor.
 */
export const BOSS_MIN_WINDUP_S = 0.4;

/** `R-12.7` — the enrage speed multiplier. */
export const ENRAGE_SPEED_MULT = 1.3;

/** `R-12.7` — the enrage attack-interval multiplier (`< 1` = faster). */
export const ENRAGE_INTERVAL_MULT = 0.75;

/** `R-12.7` — the enrage telegraph-wind-up multiplier, floored at `BOSS_MIN_WINDUP_S`. */
export const ENRAGE_WINDUP_MULT = 0.8;

/**
 * `R-12.7` — the Survival-mode run time after which enrage triggers regardless
 * of phase. Content carries it for parity with the rule; M5 owns Survival's use
 * of it (`15` §5 M5), and no M4 code path reaches it.
 */
export const SURVIVAL_BOSS_ENRAGE_AFTER_S = 240;

/**
 * `R-12.15` — the boss feeler fan, a precomputed table (no trigonometry at runtime,
 * `R-16.3`). Ray 0 points at the target; rays 1 and 2 are +30° and −30°, rays 3 and 4 are
 * +60° and −60°. An odd index is the left side, an even index of 2 or more the right.
 * `BOSS_FEELER_COS[i]` and `BOSS_FEELER_SIN[i]` are the cosine and sine of ray `i`'s angle.
 */
export const BOSS_FEELER_COUNT = 5;
export const BOSS_FEELER_COS = [1, 0.8660254037844387, 0.8660254037844387, 0.5, 0.5] as const;
export const BOSS_FEELER_SIN = [0, 0.5, -0.5, 0.8660254037844386, -0.8660254037844386] as const;

/** `R-12.15` — how far ahead a feeler ray sweeps the boss's capsule, in metres. */
export const BOSS_FEELER_LENGTH_M = 4.0;

/** `R-12.15` — a step along a face counts as progress when it covers this fraction of its length. */
export const BOSS_FACE_WALK_FRACTION = 0.1;

/** `R-12.15` — ticks a boss keeps to the side it steered toward before it may switch. */
export const BOSS_STEER_COMMIT_TICKS = 30;

/** `R-12.8` — `slamZone`'s eruption damage, for `guardian_rootbeast`'s arena. */
export const SLAM_ZONE_DAMAGE = 22;

/** `R-12.8` — `slamZone`'s eruption radius in metres. */
export const SLAM_ZONE_RADIUS_M = 5.0;

/** `R-12.8` — `slamZone`'s telegraph window in seconds before it erupts. */
export const SLAM_ZONE_WINDUP_S = 1.0;

/** `R-12.8` — `bossRift`'s emit interval in seconds. */
export const RIFT_SPAWN_INTERVAL_S = 8.0;

/** `R-12.8` — the adds `bossRift` emits per interval. */
export const RIFT_EMIT_COUNT = 3;

/** `R-12.9` — the `BOSS_INTRO` duration in seconds (halved under `reduceMotion`). */
export const BOSS_INTRO_S = 3.0;

/**
 * `R-12.10` — the halving factor applied to Shock's and Vulnerability's
 * damage-taken bonus against a boss. A boss takes the debuff; it takes half the
 * bonus.
 */
export const BOSS_DEBUFF_MULT = 0.5;

/**
 * `R-12.10` — the default per-hit damage clamp. **`0` means UNCAPPED** (`R-6.13`
 * sub-stage `5c`), never "cap of zero" — the two statements are different and
 * only the former is what this value expresses.
 */
export const BOSS_DAMAGE_CAP_PER_HIT = 0;

/**
 * `R-12.11` — the boss health-scaling coefficient. Applied to `(D - 1)` for boss
 * health **only**: bosses scale more slowly than trash.
 */
export const BOSS_HEALTH_SCALE_COEF = 0.15;

/**
 * `R-12.11` (amended, `DECISIONS.md` D-93) — the boss damage-scaling coefficient.
 * Boss damage is multiplied by `1 + BOSS_DAMAGE_SCALE_COEF × (D − 1)`, the same
 * slope `R-11.6` gives every other enemy's damage.
 */
export const BOSS_DAMAGE_SCALE_COEF = 0.35;

/**
 * `R-12.12` — the maximum living adds a boss may summon. Per-phase budgets in
 * `summonBudgetPerPhase` never exceed it, and summons are additionally bounded
 * by the global enemy cap (`R-11.14`).
 */
export const BOSS_SUMMON_CAP = 12;

/**
 * The ring radius, in metres, on which a phase-entry burst and a `bossRift`
 * emission place their adds around the boss (`R-12.5`, `R-12.8`). The rulebook
 * gives no placement radius for either; a summon move authors its own `spread`
 * (`DECISIONS.md` D-131).
 */
export const BOSS_ADD_RING_M = 4.0;
