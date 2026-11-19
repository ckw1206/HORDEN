/**
 * `sim/abilities/instance` — the runtime ability instance (`04` §5, L2).
 *
 * An instance is **runtime state**, never content: the `AbilityDef` it was
 * built from is immutable L1 data and is not copied into the instance beyond
 * the `defId` (`04` §5.1). What the instance owns is the mutable state a run
 * carries: its slot, its level, and its cooldown anchor.
 *
 * **`R-5.17` — cooldown persistence is structural, not remembered.** Cooldowns
 * are per-instance state that survives level-up, pause and region transitions
 * and resets **only** at run start and on evolution. "Structural" here means the
 * value is `#`-private and the only mutation paths are:
 *
 * - {@link AbilityInstance.tickCooldown}, which decrements toward ready;
 * - {@link AbilityInstance.resetCooldown}, called by run start and by the
 *   evolution path — nowhere else.
 *
 * There is deliberately **no method that levels up and resets**, no setter, and
 * no public field: an implementation that "forgot" to preserve the cooldown
 * across a level-up cannot be written against this type, because leveling
 * ({@link AbilityInstance.applyLevel}) touches no cooldown state. A caller
 * cannot get the rule wrong by forgetting it (`15` §5 M2 standard 5: a fix makes
 * the wrong thing unexpressible).
 *
 * Determinism (`AGENTS.md` §4). Every operation is integer arithmetic on ticks
 * and a plain field read/write — no wall clock, no RNG, no allocation. The
 * tick→seconds conversion is `core/time`'s `secondsToTicks` (R-1.1).
 */

import type { AbilityDef } from "@/content/abilities";
import type { AbilityTrigger } from "@/content/keys";
import { secondsToTicks } from "@/core/time";
import { cadenceMultiplierAt } from "./stats";

/**
 * The seconds→ticks conversion for each trigger, as a **keyed table** rather than
 * a `switch` (`04` §4.4: no branch on a content kind outside its registry). The
 * table is total over `AbilityTrigger`, so a new trigger is a compile error until
 * it has an entry — the same property the behaviour registry has.
 */
const CADENCE_SECONDS: Readonly<Record<AbilityTrigger, (def: AbilityDef) => number>> = {
  interval: (def) => def.attackIntervalS ?? 0,
  cooldown: (def) => def.cooldownS ?? 0,
  manual: (def) => def.ultimateCooldownS ?? 0,
};

/**
 * Whether a trigger fires from the automatic per-tick path, as a **keyed table**
 * rather than a comparison (`04` §4.4: no module branches on a content-kind
 * string outside its registry). `interval` and `cooldown` fire automatically
 * (`R-5.3`); `manual` is caller-driven — the ultimate (`R-5.15`). The table is
 * total over `AbilityTrigger`, so a new trigger is a compile error until it has
 * an entry, and `firing` reads the boolean instead of comparing a kind string.
 */
const FIRES_AUTOMATICALLY: Readonly<Record<AbilityTrigger, boolean>> = {
  interval: true,
  cooldown: true,
  manual: false,
};

/**
 * `R-20.4` — whether `skillCooldownPct` scales a trigger's cadence: `cooldown` abilities and
 * the `manual` ultimate, never an `interval` ability. A keyed table, total over
 * `AbilityTrigger`, read by the firing path instead of a comparison on the trigger.
 */
export const TRIGGER_USES_SKILL_COOLDOWN: Readonly<Record<AbilityTrigger, boolean>> = {
  interval: false,
  cooldown: true,
  manual: true,
};

/**
 * Where an instance sits in the run's slot layout (`04` §5.2). `0` is the
 * creature's starting ability (unremovable, `R-5.1`), `1..SLOTS_ACTIVE_MAX-1`
 * are the remaining active slots, `PASSIVE_SLOT` is the passive slot and
 * `ULTIMATE_SLOT` is the single ultimate slot.
 */
export type SlotIndex = number;

/** The passive slot's index (`04` §5.2). */
export const PASSIVE_SLOT = -1;

/** The ultimate slot's index (`04` §5.2). */
export const ULTIMATE_SLOT = -2;

/**
 * The tick count a def's trigger waits between fires (`R-5.3`, `R-5.15`). The
 * record authors seconds; ticks are derived here, once (R-1.1).
 *
 * - `interval` → `attackIntervalS`;
 * - `cooldown` → `cooldownS`;
 * - `manual` → `ultimateCooldownS`.
 *
 * A def missing the field its trigger requires is a content defect the loader
 * rejects (`11` §5.2's validation rules); this function trusts its input
 * (`AGENTS.md` §4) and reads `0` for an absent field, which the loader's
 * validation makes unreachable in production.
 */
export function cadenceTicksFor(def: AbilityDef): number {
  return secondsToTicks(CADENCE_SECONDS[def.trigger](def));
}

/**
 * The live runtime instance of one ability (`04` §5.2). Construct with
 * {@link createAbilityInstance}; the class is not exported as a constructor so
 * creation always goes through one path.
 */
export class AbilityInstance {
  /** The `AbilityDef` this instance was built from (`04` §5.1). */
  readonly defId: string;

  /** The slot this instance occupies; see {@link SlotIndex}. */
  readonly slotIndex: SlotIndex;

  /**
   * The trigger semantic this instance fires under (`R-5.3`, `R-5.15`). Stored
   * at creation so the firing path (`sim/abilities/firing`) can report it
   * without re-reading the content record.
   */
  readonly trigger: AbilityTrigger;

  /**
   * Whether this instance fires from the automatic per-tick path (`R-5.3`): true
   * for `interval` and `cooldown`, false for the caller-driven `manual` ultimate
   * (`R-5.15`). Derived from the trigger through a keyed table at creation, so
   * the firing path compares a boolean instead of a content-kind string
   * (`04` §4.4).
   */
  readonly firesAutomatically: boolean;

  /**
   * The ticks between fires for this instance's trigger (`R-5.3`, `R-5.15`).
   * Derived from the def's cadence and the track's cumulative
   * `attackIntervalMult`/`cooldownMult` at the current level (`04` §6.1), from a
   * table built once at creation so a level-up allocates nothing, scaled by the
   * last fire's `R-20.4` factor.
   */
  get cadenceTicks(): number {
    const table = this.#cadenceSecondsByLevel;
    const at = this.#level - 1;
    const seconds = table[at < 0 ? 0 : at >= table.length ? table.length - 1 : at]!;
    const ticks = secondsToTicks(seconds * this.#cadenceScale);
    const floored = ticks < this.#cadenceFloorTicks ? this.#cadenceFloorTicks : ticks;
    // `R-22.16`: a tree tuning's `cooldownMult` applies after the floor and is not floored again.
    return this.#cadenceTuneMult === 1 ? floored : Math.round(floored * this.#cadenceTuneMult);
  }

  /** Cadence seconds for levels `1..def.levelMax` (`04` §6.1). */
  readonly #cadenceSecondsByLevel: number[];

  /**
   * `R-20.4` — the factor and floor the last fire anchored its cadence with: the basic
   * attack's `1 / (1 + ΣbasicAttackSpeedPct)` or a skill's `1 − ΣskillCooldownPct`. They
   * are `1` and `0` until a fire supplies them.
   */
  #cadenceScale = 1;
  #cadenceFloorTicks = 0;
  /** `R-22.16` — the tree tunings' `cooldownMult` the last fire applied after the floor; `1` until then. */
  #cadenceTuneMult = 1;

  /**
   * `R-5.17` — ticks until this instance may fire again. `#`-private so nothing
   * outside this class can write it; the only paths to it are
   * {@link tickCooldown} and {@link resetCooldown} (`AGENTS.md` §4's ban on
   * reachable `private` fields — M2's perf-counter lesson).
   */
  #cooldownRemainingTicks: number;

  /**
   * `R-10.8` — the instance's level, `1..levelMax`. `#`-private for the same
   * reason as the cooldown: level changes go through {@link applyLevel}.
   */
  #level: number;

  /** `R-10.12` — set on evolution; unlocks the evolved level cap. */
  #evolved: boolean;

  /** The def's level cap (`R-10.8`, `R-10.12`). */
  #levelMax: number;

  constructor(def: AbilityDef, slotIndex: SlotIndex, level: number) {
    this.defId = def.id;
    this.slotIndex = slotIndex;
    this.trigger = def.trigger;
    this.firesAutomatically = FIRES_AUTOMATICALLY[def.trigger];
    const baseSeconds = CADENCE_SECONDS[def.trigger](def);
    const levels = def.levelMax < 1 ? 1 : def.levelMax;
    this.#cadenceSecondsByLevel = [];
    for (let lv = 1; lv <= levels; lv += 1) {
      this.#cadenceSecondsByLevel.push(baseSeconds * cadenceMultiplierAt(def, lv));
    }
    this.#levelMax = def.levelMax;
    this.#level = level;
    this.#evolved = false;
    // R-5.2: the starting loadout (and every freshly created instance) begins
    // with its cooldown ready. This is the run-start reset path.
    this.#cooldownRemainingTicks = 0;
  }

  /** `R-10.8` — the current level. */
  get level(): number {
    return this.#level;
  }

  /** `R-10.8` — the level cap for this instance. */
  get levelMax(): number {
    return this.#levelMax;
  }

  /** `R-5.17` — ticks remaining before this instance is ready. */
  get cooldownRemainingTicks(): number {
    return this.#cooldownRemainingTicks;
  }

  /** `R-10.12` — whether this instance has evolved. */
  get evolved(): boolean {
    return this.#evolved;
  }

  /**
   * `R-5.17`/`R-14.3` — advance the cooldown by one tick, flooring at ready.
   *
   * This is the **only** decrementing path, and it never allocates. The run
   * calls it only while the session is `RUN_ACTIVE` or `BOSS_INTRO` (`R-14.3`);
   * that phase gate is the firing path's, not this method's, so the
   * method itself is phase-agnostic and has no wall-clock dependency.
   */
  tickCooldown(): void {
    if (this.#cooldownRemainingTicks > 0) {
      this.#cooldownRemainingTicks -= 1;
    }
  }

  /**
   * `R-5.17` — set the cooldown to ready. Reachable only from **run start** and
   * **evolution** (`R-10.12`), which is what makes persistence structural: no
   * other operation calls it, and no other operation can zero the value.
   */
  resetCooldown(): void {
    this.#cooldownRemainingTicks = 0;
  }

  /**
   * `R-5.17`/`R-5.3` — anchor the cooldown at the trigger's cadence, the state a
   * fire leaves behind. The firing path is the caller. `scale` and `floorTicks` are the
   * `R-20.4` factor and floor for this fire; the cadence is rounded to whole ticks after
   * scaling (`R-1.1`). `tuneMult` is the `R-22.16` tuning factor, applied after the floor.
   */
  startCooldown(scale = 1, floorTicks = 0, tuneMult = 1): void {
    this.#cadenceScale = scale;
    this.#cadenceFloorTicks = floorTicks;
    this.#cadenceTuneMult = tuneMult;
    this.#cooldownRemainingTicks = this.cadenceTicks;
  }

  /**
   * `R-10.8` — raise (or set) the instance's level. It touches **no** cooldown
   * state; the level cap and the evolved cap are the contract.
   *
   * Leveling past `levelMax` is a caller error the loader/upgrade path prevents
   * (`R-10.8`); this method clamps to the cap so a bad caller cannot leave an
   * instance in an out-of-range state (a clamp *the rule permits* — the cap is
   * the rule, and `R-10.8` states it).
   */
  applyLevel(level: number): void {
    if (level < 1) {
      this.#level = 1;
      return;
    }
    this.#level = level > this.#levelMax ? this.#levelMax : level;
  }

  /**
   * `R-10.12` — mark the instance evolved and unlock the evolved level cap.
   * Evolution is the *other* `R-5.17` reset point; the caller pairs this with
   * {@link resetCooldown}.
   */
  markEvolved(levelMax: number): void {
    this.#evolved = true;
    if (levelMax > this.#levelMax) {
      this.#levelMax = levelMax;
    }
  }
}

/**
 * Construct an instance for `def` at `slotIndex` and `level` (`04` §5.3). The
 * single creation path: it fixes the trigger cadence in ticks and leaves the
 * cooldown ready (`R-5.2`).
 *
 * Allocation note. This allocates one instance, which is correct at creation
 * time (run start, a new-ability apply, an evolution) — never on the per-tick
 * path. The firing path operates on existing instances and allocates nothing.
 */
export function createAbilityInstance(
  def: AbilityDef,
  slotIndex: SlotIndex,
  level = 1,
): AbilityInstance {
  return new AbilityInstance(def, slotIndex, level);
}
