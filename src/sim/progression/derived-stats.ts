/**
 * `sim/progression/derived-stats` — the run's derived-stat read for the display
 * rules that consume a single stat, `05` §5.4's recalculation checklist, in its
 * minimal in-run form.
 *
 * `05` §5.4 lists the derived stats `recomputeDerivedStats(world)` must cache and
 * names two this milestone consumes:
 *
 * - `pickupRadius` / magnet radius ← `pickupRadius%` upgrades, consumed by orb
 *   detection (`R-9.2`, `R-9.4`) — read by `ExperienceSystem`.
 * - `fortune` ← the fortune stat (default 0), consumed by the rarity weights
 *   (`R-10.4`) — read when an offer screen is built.
 *
 * **The base is empty; the class block is a run-start entry list.** `R-20.3` folds the
 * creature's class block into `run.modifiers` once at run start
 * ({@link foldRunStartEntries}), beside the upgrades the run later applies, so this helper
 * folds over an empty base and that one list. The two base multipliers (health, move speed)
 * are not pool entries; the world's class block carries them.
 *
 * Determinism (`AGENTS.md` §4): `recomputeStatBlock` folds modifiers in
 * ascending `id` order over the run's array — no `Map`/`Set`, no key order, no
 * copy and no sort (the list is already ascending by construction, R-16.4). The
 * only allocation is the returned `StatBlock` literal. This is reached per tick
 * by `ExperienceSystem` while an orb exists (the collection step reads the
 * effective pickup radius), so it must stay allocation-free apart from that
 * block.
 *
 * Layer: L2 (`sim`), importing `sim/combat` (`recomputeStatBlock`, `StatBase`)
 * downward only.
 */

import {
  CRIT_CHANCE_CAP,
  CRIT_MULT_CAP,
  recomputeStatBlock,
  type StatBase,
  type StatBlock,
  type StatKey,
  type StatModifier,
} from "@/sim/combat";
import {
  BASIC_ATTACK_INTERVAL_FLOOR_S,
  EVADE_CHANCE_CAP,
  SKILL_CDR_CAP,
  SKILL_CDR_FLOOR,
} from "@/content/classes";
import type { UpgradeStatKey } from "@/content/keys";
import { DASH_DISTANCE_M, DASH_DISTANCE_MAX_M } from "@/content/player";
import type { Element } from "@/core/content-enums";
import { secondsToTicks } from "@/core/time";
import type { RunProgression } from "./run-progression";

/** The empty base: every creature entry is in `run.modifiers` (`R-20.3`). */
const EMPTY_BASE: StatBase = Object.freeze({});

/**
 * Assemble the run's `StatBlock` from its in-run modifier list (`05` §5.4),
 * folding over the empty base (`R-15.8` outstanding). Pure in
 * `(EMPTY_BASE, run.modifiers)`, so two runs with the same applied upgrades read
 * the same block (`R-6.10`).
 */
export function derivedStatBlock(run: RunProgression): StatBlock {
  return recomputeStatBlock(EMPTY_BASE, run.modifiers);
}

/**
 * Sum the run's modifiers that name `stat` with `op`, in ascending `id` order
 * (`R-16.4`), without allocating. This is `recomputeStatBlock`'s own fold
 * (`sim/combat/stats`) for one stat, written as a scalar loop because the
 * per-tick readers (movement, projectile damage) may not build a `StatBlock`
 * (`AGENTS.md` §4). A `stackGroup` contributes its strongest member once
 * (`R-8.8`), exactly as the block's fold does. The parity test
 * `tests/unit/combat/player-stat-fold.test.ts` holds the two equal.
 */
export function sumRunModifiers(
  run: RunProgression,
  stat: StatKey,
  op: StatModifier["op"],
  element?: Element,
): number {
  const mods = run.modifiers;
  let total = 0;
  for (let i = 0; i < mods.length; i += 1) {
    const mod = mods[i]!;
    if (mod.stat !== stat || mod.op !== op) continue;
    if (element !== undefined && mod.element !== element) continue;
    if (mod.stackGroup === undefined) {
      total += mod.value;
      continue;
    }
    // A group counts once, at its first member, as the group's maximum.
    let firstOfGroup = true;
    let best = mod.value;
    for (let j = 0; j < mods.length; j += 1) {
      const other = mods[j]!;
      if (other.stackGroup !== mod.stackGroup || other.stat !== stat || other.op !== op) continue;
      if (element !== undefined && other.element !== element) continue;
      if (j < i) {
        firstOfGroup = false;
        break;
      }
      if (other.value > best) best = other.value;
    }
    if (firstOfGroup) total += best;
  }
  return total;
}

/** `R-3.1` — `ΣmoveSpeedPct`, the sum the speed formula scales by. */
export function runMoveSpeedPct(run: RunProgression): number {
  return sumRunModifiers(run, "moveSpeedPct", "pctAdd");
}

/**
 * `R-3.1` + `R-15.13` — the move-speed factor, `(1 + ΣmoveSpeedPct) × (1 + m_moveSpeed)`: the in-run
 * sum first, the frozen meta term last. The caller clamps the product by `PLAYER_MAX_SPEED_CAP_MPS`.
 */
export function runMoveSpeedFactor(run: RunProgression): number {
  return (1 + runMoveSpeedPct(run)) * (1 + run.metaStats.moveSpeedPct);
}

/** `R-3.16` — `ΣdashRechargePct`, the sum the dash recharge period shrinks by. */
export function runDashRechargePct(run: RunProgression): number {
  return sumRunModifiers(run, "dashRechargePct", "pctAdd");
}

/** `R-3.18` — `ΣdashDistancePct`, the sum the dash distance grows by. */
export function runDashDistancePct(run: RunProgression): number {
  return sumRunModifiers(run, "dashDistancePct", "pctAdd");
}

/**
 * `R-3.18` — the dash distance as a multiple of `DASH_DISTANCE_M`:
 * `min(DASH_DISTANCE_M × (1 + ΣdashDistancePct), DASH_DISTANCE_MAX_M) / DASH_DISTANCE_M`.
 */
export function runDashDistanceMult(run: RunProgression): number {
  const distance = DASH_DISTANCE_M * (1 + runDashDistancePct(run));
  return (distance < DASH_DISTANCE_MAX_M ? distance : DASH_DISTANCE_MAX_M) / DASH_DISTANCE_M;
}

/**
 * `R-6.2` — the one multiplicative pool a player damage instance carries,
 * `1 + Σpct` over `damagePct`, `abilityPct` and `evolutionPct`, summed in the
 * block's order and evaluated once. `eventDamagePct` is the round event's in-run
 * `damagePct` buff (`R-19.7`, `05` §5.4), a further entry of the same pool.
 * `element` adds the `elementPct` bonuses of the instance's own element to the
 * same pool (`R-6.2`); an instance of another element gains nothing from them.
 * `classDamagePct` is the instance's share of the class keys ({@link runClassDamagePct}).
 *
 * The permanent-upgrade term is not in the pool: it multiplies the evaluated pool last,
 * `(in-run pool) × (1 + m_damage)` (`R-6.2` amendment, `R-15.13`).
 */
export function runDamagePctPool(
  run: RunProgression,
  eventDamagePct = 0,
  element?: Element,
  classDamagePct = 0,
): number {
  const elementSum =
    element === undefined ? 0 : sumRunModifiers(run, "elementPct", "pctAdd", element);
  const sum =
    sumRunModifiers(run, "damagePct", "pctAdd") +
    sumRunModifiers(run, "abilityPct", "pctAdd") +
    sumRunModifiers(run, "evolutionPct", "pctAdd") +
    elementSum;
  return (1 + sum + eventDamagePct + classDamagePct) * (1 + run.metaStats.damagePct);
}

/**
 * `R-6.4` — the player's flat damage reduction from run modifiers, summed before
 * the pipeline's clamp to `[0, DR_CAP]`.
 */
export function runDamageReduction(run: RunProgression): number {
  return sumRunModifiers(run, "damageReduction", "flat");
}

/** `R-7.2` — the player's `healthRegenPerSecond` from run modifiers (base is 0). */
export function runHealthRegenPerSecond(run: RunProgression): number {
  return sumRunModifiers(run, "healthRegenPerSecond", "flat");
}

/** `R-6.1` step 1 — `ΣdamageFlat`, the flat adds a player damage instance carries. */
export function runDamageFlat(run: RunProgression): number {
  return sumRunModifiers(run, "damageFlat", "flat");
}

/**
 * `R-6.3` + `R-15.13` — the player's crit chance, the in-run sum plus the additive meta term,
 * clamped to `[0, CRIT_CHANCE_CAP]`.
 */
export function runCritChance(run: RunProgression): number {
  const value = sumRunModifiers(run, "critChance", "flat") + run.metaStats.critChance;
  return value < 0 ? 0 : value > CRIT_CHANCE_CAP ? CRIT_CHANCE_CAP : value;
}

/** `R-6.3` — the player's crit multiplier (base 1.0), clamped to `[1.0, CRIT_MULT_CAP]`. */
export function runCritMultiplier(run: RunProgression): number {
  const value = 1 + sumRunModifiers(run, "critMultiplier", "flat");
  return value < 1 ? 1 : value > CRIT_MULT_CAP ? CRIT_MULT_CAP : value;
}

/** `R-7.1` — `ΣmaxHealthPct`. */
export function runMaxHealthPct(run: RunProgression): number {
  return sumRunModifiers(run, "maxHealthPct", "pctAdd");
}

/** `R-7.1` — `ΣmaxHealthFlat`. */
export function runMaxHealthFlat(run: RunProgression): number {
  return sumRunModifiers(run, "maxHealthFlat", "flat");
}

/**
 * `R-7.10` + `R-15.13` — the `healingEffectiveness` multiplier: the default 1.0 plus `Σpct`,
 * times the frozen meta term `(1 + m_healing)`, times the Challenge heal multiplier (`R-1.18`).
 */
export function runHealingEffectiveness(run: RunProgression): number {
  return (
    (1 + sumRunModifiers(run, "healingEffectiveness", "pctAdd")) *
    (1 + run.metaStats.healingEffectivenessPct) *
    run.challenge.healingMult
  );
}

/** `R-15.13` — the max-health meta term `m_maxHealth`, the factor `(1 + m)` applied last (`R-7.1`). */
export function runMaxHealthMeta(run: RunProgression): number {
  // R-1.18: the Challenge max-health multiplier k joins the last factor, `(1 + m) × k`. A
  // neutral k returns m untouched, so no float rounding moves a run with no challenge.
  const k = run.challenge.playerMaxHealthMult;
  return k === 1 ? run.metaStats.maxHealthPct : (1 + run.metaStats.maxHealthPct) * k - 1;
}

/** One content entry folded at run start or by a buff: a stat, its mode and its value. */
export interface RunEntry {
  readonly stat: UpgradeStatKey;
  readonly mode: "flat" | "pct";
  readonly value: number;
  /** Set for `elementPct` only (`R-22.5`): the element the entry applies to. */
  readonly element?: Element;
}

/** Append `entries` to the run's modifier list in order (`R-16.4`), each with the next id. */
function pushEntries(
  run: RunProgression,
  entries: readonly RunEntry[],
  sourceKind: StatModifier["sourceKind"],
  sourceId: string,
  expiresAtTick?: number,
): void {
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i]!;
    run.modifiers.push({
      id: run.nextModifierId,
      sourceKind,
      sourceId,
      stat: entry.stat,
      op: entry.mode === "pct" ? "pctAdd" : "flat",
      value: entry.value,
      ...(entry.element === undefined ? {} : { element: entry.element }),
      ...(expiresAtTick === undefined ? {} : { expiresAtTick }),
    });
    run.nextModifierId += 1;
  }
}

/**
 * `R-20.3`, `R-22.8` — fold a run-start entry list (the class block, the weapon type's
 * entries, the permanent build) into the run's in-run pools, once, at run start.
 */
export function foldRunStartEntries(
  run: RunProgression,
  entries: readonly RunEntry[],
  sourceId: string,
): void {
  pushEntries(run, entries, "content", sourceId);
}

/**
 * `R-21.9` — add a self buff's entries until `expiresAtTick`. A second fire of the same
 * buff while it is active restarts the duration and does not stack: the earlier entries
 * are removed first.
 */
export function applyRunBuff(
  run: RunProgression,
  entries: readonly RunEntry[],
  sourceId: string,
  expiresAtTick: number,
): void {
  removeModifiers(run, sourceId, Infinity);
  pushEntries(run, entries, "buff", sourceId, expiresAtTick);
}

/** `R-21.9` — drop every buff entry whose window has ended at `tick`. Allocates nothing. */
export function expireRunBuffs(run: RunProgression, tick: number): void {
  removeModifiers(run, null, tick);
}

/**
 * Compact `run.modifiers` in place, dropping the buff entries of `sourceId` (every buff
 * when `null`) that expire at or before `tick`. Order is kept (`R-16.4`).
 */
function removeModifiers(run: RunProgression, sourceId: string | null, tick: number): void {
  const mods = run.modifiers;
  let kept = 0;
  for (let i = 0; i < mods.length; i += 1) {
    const mod = mods[i]!;
    const expired =
      mod.sourceKind === "buff" &&
      mod.expiresAtTick !== undefined &&
      mod.expiresAtTick <= tick &&
      (sourceId === null || mod.sourceId === sourceId);
    if (expired) continue;
    mods[kept] = mod;
    kept += 1;
  }
  mods.length = kept;
}

/**
 * `R-20.4` — the class keys' share of a player instance's `R-6.2` pool:
 * `basicAttackDamagePct` for an instance of the basic attack and `areaDamagePct` for an
 * area-flagged one.
 */
export function runClassDamagePct(run: RunProgression, isBasic: boolean, isArea: boolean): number {
  return (
    (isBasic ? sumRunModifiers(run, "basicAttackDamagePct", "pctAdd") : 0) +
    (isArea ? sumRunModifiers(run, "areaDamagePct", "pctAdd") : 0)
  );
}

/** `R-20.4` — the factor the basic attack's interval is multiplied by, `1 / (1 + Σ)`. */
export function runBasicAttackIntervalFactor(run: RunProgression): number {
  return 1 / (1 + sumRunModifiers(run, "basicAttackSpeedPct", "pctAdd"));
}

/** `R-20.4` — the basic attack's interval floor, in ticks. */
export const BASIC_ATTACK_INTERVAL_FLOOR_TICKS = secondsToTicks(BASIC_ATTACK_INTERVAL_FLOOR_S);

/**
 * `R-20.4` — the factor a `cooldown`-trigger ability's and the ultimate's cooldown is
 * multiplied by, `1 − Σ` with `Σ` clamped to `[−SKILL_CDR_FLOOR, SKILL_CDR_CAP]`.
 */
export function runSkillCooldownFactor(run: RunProgression): number {
  const sum = sumRunModifiers(run, "skillCooldownPct", "pctAdd");
  return (
    1 - (sum < -SKILL_CDR_FLOOR ? -SKILL_CDR_FLOOR : sum > SKILL_CDR_CAP ? SKILL_CDR_CAP : sum)
  );
}

/** `R-21.5` — the player's evade chance, clamped to `[0, EVADE_CHANCE_CAP]`. */
export function runEvadeChance(run: RunProgression): number {
  const value = sumRunModifiers(run, "evadeChance", "flat");
  return value < 0 ? 0 : value > EVADE_CHANCE_CAP ? EVADE_CHANCE_CAP : value;
}
