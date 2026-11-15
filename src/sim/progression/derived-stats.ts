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
 * **The base is empty and that is deliberate.** `05` §5.3 step 1 supplies the
 * base from the creature record (`R-15.8`). The three MVP records carry no stat
 * modifiers and the reference health and move speed (`D-91`), so their base adds
 * nothing to any pool and this helper folds over an empty base and the in-run
 * modifier list only. A record with `statModifiers` would pass its base here.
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
import type { Element } from "@/core/content-enums";
import type { RunProgression } from "./run-progression";

/**
 * The empty creature base (every MVP record's `statModifiers` is empty, `D-91`). A named
 * constant rather than an inline literal so the one place a record's base would be
 * supplied is obvious.
 */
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

/**
 * `R-6.2` — the one multiplicative pool a player damage instance carries,
 * `1 + Σpct` over `damagePct`, `abilityPct` and `evolutionPct`, summed in the
 * block's order and evaluated once. `eventDamagePct` is the round event's in-run
 * `damagePct` buff (`R-19.7`, `05` §5.4), a further entry of the same pool.
 * `element` adds the `elementPct` bonuses of the instance's own element to the
 * same pool (`R-6.2`); an instance of another element gains nothing from them.
 *
 * The permanent-upgrade term is not in the pool: it multiplies the evaluated pool last,
 * `(in-run pool) × (1 + m_damage)` (`R-6.2` amendment, `R-15.13`).
 */
export function runDamagePctPool(
  run: RunProgression,
  eventDamagePct = 0,
  element?: Element,
): number {
  const elementSum =
    element === undefined ? 0 : sumRunModifiers(run, "elementPct", "pctAdd", element);
  const sum =
    sumRunModifiers(run, "damagePct", "pctAdd") +
    sumRunModifiers(run, "abilityPct", "pctAdd") +
    sumRunModifiers(run, "evolutionPct", "pctAdd") +
    elementSum;
  return (1 + sum + eventDamagePct) * (1 + run.metaStats.damagePct);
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
