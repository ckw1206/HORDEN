/**
 * `sim/upgrades/apply` — `R-10.11`'s `applyUpgrade`: the per-category mutation,
 * the derived-stat recompute (`R-10.7`) and the idempotence guard.
 *
 * `05` §5.1 splits this work: `04` owns the per-category mutation and the
 * atomic-effect semantics (R-10.7, R-10.11); `05` owns the recompute/invalidation
 * step and the event contract. This module implements both halves against an
 * explicit {@link UpgradeApplicationState}, so a unit test exercises each
 * category's path without a whole sim.
 *
 * **Every application path is enumerated (the trap).** A `Record` over
 * `UpgradeCategory` gives each category one handler and makes a missing member a
 * compile error; the effect union is dispatched through a second `Record` over
 * `UpgradeEffect["kind"]`. There is no `switch` on a content kind here
 * (`AGENTS.md` §3, `10` §9).
 *
 * **Idempotence (R-10.11, `14` §"Upgrade application").** The guard is keyed on
 * the **selection** (`UpgradeChoice.selectionId`), and its observable is
 * `14`'s: applying the same selection twice increments the run applied-count
 * once. The applied-count map (`appliedCounts`) is still the per-run
 * `R-10.11`/R-10.6 bookkeeping; a repeatable upgrade stacks through distinct
 * selections up to its `R-10.8` cap.
 *
 * Determinism (`AGENTS.md` §4): array scans only, monotonic modifier ids, no
 * key-order iteration, no unseeded randomness.
 */

import type { AbilityDef } from "@/content/abilities";
import type { EvolutionDef } from "@/content/evolutions";
import {
  CATEGORY_TAKES_ACTIVE_SLOT,
  type Element,
  type UpgradeCategory,
} from "@/core/content-enums";
import type { AbilityDefId } from "@/core/ids";
import type { TriggerEffect, UpgradeDef, UpgradeEffect } from "@/content/upgrades";
import type { GameEvent } from "@/core/events";
import type { StatBase, StatBlock, StatModifier } from "@/sim/combat";
import { recomputeStatBlock } from "@/sim/combat";
import type { AbilitySlots } from "@/sim/abilities";
import {
  createAbilityInstance,
  assignActiveSlot,
  assignPassiveSlot,
  lowestFreeActiveSlot,
  PASSIVE_SLOT,
  replaceActiveSlot,
  replaceTargetValid,
} from "@/sim/abilities";
import { applyEvolution } from "./evolution";
import type { AppliedUpgradeCount } from "./eligibility";

/** A selection the FSM presents and the player picks (`R-10.11`'s `choice`). */
export interface UpgradeChoice {
  /** The def being applied. */
  readonly upgradeDefId: string;
  /**
   * A per-run unique id for this selection event. The idempotence guard keys on
   * it, so re-applying the same selection is a no-op while a distinct selection
   * of the same def stacks (R-10.11, `14` §"Upgrade application").
   */
  readonly selectionId: number;
  /**
   * `R-10.9` (D-568) — the active slot a `NewAbility` replaces while every active slot is full.
   * Absent on every other apply.
   */
  readonly replaceSlot?: number;
}

/** Publishes an event through the sim's sink (structural; avoids a `Sim` import). */
export type EmitUpgradeEvent = (event: GameEvent) => void;

/**
 * The mutable state `applyUpgrade` mutates. Held by the run's progression state;
 * declared structurally so this module needs no `Sim`/`World` import.
 */
export interface UpgradeApplicationState {
  /** The run's ability slots (`R-5.1`, `R-10.9`). */
  slots: AbilitySlots;
  /** Per-run applied counts (`R-10.11` idempotency map, `R-10.6`). */
  appliedCounts: AppliedUpgradeCount[];
  /** Selection ids already applied this run (the idempotence guard). */
  appliedSelections: number[];
  /** The run's in-run stat modifiers, in application order. */
  modifiers: StatModifier[];
  /** The creature/content base the modifiers fold onto (`03` §4). */
  base: StatBase;
  /** The recomputed derived-stat block (`R-10.7`, `05` §5.4). */
  statBlock: StatBlock;
  /** Monotonic modifier id (`R-16.4` accumulation order). */
  nextModifierId: number;
  /** The event sink (`R-10.11`: emit `UpgradeApplied`). */
  emit: EmitUpgradeEvent;
  /** Resolve an ability def by id (NewAbility / AbilityUpgrade paths). */
  abilityDef: (id: string) => AbilityDef | undefined;
  /**
   * Resolve an evolution def by id (`R-10.12`). Absent when a caller does not
   * apply evolutions; the `evolution` effect handler then does nothing rather
   * than fabricating a result it cannot resolve.
   */
  evolutionDef: ((id: string) => EvolutionDef | undefined) | undefined;
  /**
   * Heal the player by `amount` through `healPlayer` (`R-7.10`). The
   * selection-time `onLevelUp` trigger heal runs through it. Absent in pure-apply
   * tests, where the heal then has nothing to act on.
   */
  healPlayer: ((amount: number) => void) | undefined;
}

/** The mutable shape {@link createUpgradeApplicationState} takes. */
export interface UpgradeApplicationInit {
  readonly slots: AbilitySlots;
  readonly appliedCounts?: AppliedUpgradeCount[];
  /**
   * Selection ids already applied this run (the idempotence guard). Passed in by
   * the production seam so the guard survives across ticks; defaults to empty.
   */
  readonly appliedSelections?: number[];
  /** The run's accumulated stat modifiers (`R-10.7`); defaults to empty. */
  readonly modifiers?: StatModifier[];
  /** The next monotonic modifier id (`R-16.4`); defaults to 1. */
  readonly nextModifierId?: number;
  readonly base?: StatBase;
  /** A flat base max health folded in when `base` does not set one. */
  readonly baseMaxHealth?: number;
  readonly emit: EmitUpgradeEvent;
  readonly abilityDef: (id: string) => AbilityDef | undefined;
  /** Resolve an evolution def by id (`R-10.12`); `undefined` for pure-apply tests. */
  readonly evolutionDef?: ((id: string) => EvolutionDef | undefined) | undefined;
  /** Heal the player (`R-7.10`); `undefined` for pure-apply tests. */
  readonly healPlayer?: ((amount: number) => void) | undefined;
}

/** Build a fresh application state for a run (`R-10.11`'s per-run maps). */
export function createUpgradeApplicationState(
  init: UpgradeApplicationInit,
): UpgradeApplicationState {
  const base: StatBase =
    init.baseMaxHealth === undefined
      ? { ...init.base }
      : { maxHealthFlat: init.baseMaxHealth, ...init.base };
  const modifiers = init.modifiers ?? [];
  return {
    slots: init.slots,
    appliedCounts: init.appliedCounts ?? [],
    appliedSelections: init.appliedSelections ?? [],
    modifiers,
    base,
    statBlock: recomputeStatBlock(base, modifiers),
    nextModifierId: init.nextModifierId ?? 1,
    emit: init.emit,
    abilityDef: init.abilityDef,
    evolutionDef: init.evolutionDef,
    healPlayer: init.healPlayer,
  };
}

/** `R-10.11`/`R-10.6` — how many times `id` has been applied this run. */
export function appliedCountOf(state: UpgradeApplicationState, id: string): number {
  const entry = state.appliedCounts.find((c) => c.id === id);
  return entry === undefined ? 0 : entry.count;
}

/** Increment the run's applied count for `id` (`R-10.11`). */
function bumpAppliedCount(state: UpgradeApplicationState, id: string): number {
  const entry = state.appliedCounts.find((c) => c.id === id);
  if (entry === undefined) {
    state.appliedCounts.push({ id, count: 1 });
    return 1;
  }
  (entry as { count: number }).count += 1;
  return entry.count;
}

/** The `statModifier` mode → `StatModifier.op` map (`03` §4). */
const STAT_OP: Readonly<Record<string, "flat" | "pctAdd">> = {
  flat: "flat",
  pct: "pctAdd",
};

/**
 * The element an `elementPct` modifier belongs to, read from the def's own
 * `element:*` synergy tag (`R-6.2`). A def with no such tag carries none, and the
 * modifier then matches no element.
 */
const ELEMENT_BY_TAG: Readonly<Record<string, Element>> = {
  "element:fire": "Fire",
  "element:water": "Water",
  "element:lightning": "Lightning",
  "element:earth": "Earth",
  "element:shadow": "Shadow",
  "element:physical": "Physical",
};

function elementOfDef(def: UpgradeDef): Element | undefined {
  for (let i = 0; i < def.synergyTags.length; i += 1) {
    const element = ELEMENT_BY_TAG[def.synergyTags[i]!];
    if (element !== undefined) return element;
  }
  return undefined;
}

/** The stat key an upgrade's `statModifier` names is a `StatKey` (`03` §4). */
function addStatModifier(
  state: UpgradeApplicationState,
  def: UpgradeDef,
  effect: { stat: string; mode: string; value: number },
): void {
  const element = effect.stat === "elementPct" ? elementOfDef(def) : undefined;
  state.modifiers.push({
    id: state.nextModifierId,
    sourceKind: "runUpgrade",
    sourceId: def.id,
    ...(element === undefined ? {} : { element }),
    stat: effect.stat as StatModifier["stat"],
    op: STAT_OP[effect.mode] ?? "flat",
    value: effect.value,
  });
  state.nextModifierId += 1;
}

/**
 * `R-10.11`/`R-10.7` — recompute derived stats from the current modifier list.
 * `recomputeStatBlock` (`03` §4) produces max health, the damage pools, crit, DR
 * and move speed in the rulebook's fixed order, so the next damage resolution
 * reads the new build.
 */
export function recomputeDerivedStats(state: UpgradeApplicationState): void {
  state.statBlock = recomputeStatBlock(state.base, state.modifiers);
}

/** The effect dispatch, keyed by the union's own member (`04` §7.3). */
type EffectHandler = (
  state: UpgradeApplicationState,
  def: UpgradeDef,
  effect: UpgradeEffect,
  choice: UpgradeChoice,
) => void;

const EFFECT_HANDLERS: Record<UpgradeEffect["kind"], EffectHandler> = {
  statModifier: (state, def, effect) => {
    addStatModifier(state, def, effect as { stat: string; mode: string; value: number });
  },
  abilityUpgrade: (state, _def, effect) => {
    const abilityId = (effect as { abilityId: string }).abilityId;
    raiseOwnedAbilityLevel(state, abilityId);
  },
  grantAbility: (state, _def, effect, choice) => {
    const abilityId = (effect as { abilityId: string }).abilityId;
    grantAbility(state, abilityId, false, choice.replaceSlot);
  },
  grantPassive: (state, _def, effect) => {
    const passiveId = (effect as { passiveId: string }).passiveId;
    grantAbility(state, passiveId, true);
  },
  // Behaviour overrides are another task's (`04` §7.3); the handler exists so
  // the union is exhausted, and it deliberately mutates nothing this task owns.
  behaviourOverride: () => {},
  grantTrigger: (state, _def, effect) => {
    applyGrantedTrigger(state, effect as Extract<UpgradeEffect, { kind: "grantTrigger" }>);
  },
  evolution: (state, _def, effect) => {
    applyEvolutionEffect(state, (effect as { evolutionId: string }).evolutionId);
  },
  // `R-21.14`: the active arrow attribute is derived from the applied counts (the last attribute
  // card applied, `sim/abilities/arrow-attribute`), so recording this def's count below is what
  // makes it active and replaces the one before.
  setArrowAttribute: () => {},
};

/**
 * `grantTrigger` — a trigger hooked on `onLevelUp` fires at selection time, so
 * its effect runs here. The `onHit`/`onDamaged` hooks fire on damage instances:
 * they are derived from the run's applied counts and run in `DamageSystem`
 * (`sim/progression/granted-triggers`), so recording this def's count (below) is
 * what registers them.
 */
function applyGrantedTrigger(
  state: UpgradeApplicationState,
  effect: Extract<UpgradeEffect, { kind: "grantTrigger" }>,
): void {
  if (effect.on !== "onLevelUp") return;
  SELECTION_TIME_TRIGGERS[effect.effect.kind](state, effect.effect);
}

/**
 * What each trigger-effect kind does when its hook fires at selection time.
 * Only a heal is meaningful there (it is the one authored `onLevelUp` effect);
 * a damage, status or shield effect needs a damage instance, so it has none.
 */
const SELECTION_TIME_TRIGGERS: Record<
  TriggerEffect["kind"],
  (state: UpgradeApplicationState, effect: TriggerEffect) => void
> = {
  heal: (state, effect) => state.healPlayer?.((effect as { amount: number }).amount),
  dealDamage: () => {},
  applyStatus: () => {},
  grantShield: () => {},
};

/**
 * `R-10.12`/`04` §9.3 — the `evolution` effect's apply path. Resolves the
 * evolution def, runs {@link applyEvolution} (consume ingredients, place the
 * evolved output, reset its cooldown) and emits `AbilityEvolved` so the reveal
 * VFX/audio can react (`04` §9.3 step 5). An unresolvable id is a no-op: the
 * loader rejects a carrier naming no evolution (`11` §5.4), so this trusts its
 * input (`AGENTS.md` §4) and does not fabricate a result.
 */
function applyEvolutionEffect(state: UpgradeApplicationState, evolutionId: string): void {
  const def = state.evolutionDef?.(evolutionId);
  if (def === undefined) return;
  const output = applyEvolution(state.slots, def, state.abilityDef);
  if (output === null) return;
  state.emit({
    kind: "AbilityEvolved",
    tick: 0,
    abilityDefId: output.defId as AbilityDefId,
    ingredientIds: def.recipe.ingredients.map((i) => i.abilityDefId as string),
    outputId: def.recipe.outputAbilityDefId,
  });
}

/**
 * `R-10.9` — place a newly granted ability in the lowest free slot. With every active slot full,
 * it takes `replaceSlot` instead, at level 1 with a ready cooldown; the ability there is dropped
 * with its level and cooldown (`R-5.17`, D-568).
 */
function grantAbility(
  state: UpgradeApplicationState,
  abilityId: string,
  passive = false,
  replaceSlot?: number,
): void {
  const def = state.abilityDef(abilityId);
  if (def === undefined) return;
  if (passive) {
    assignPassiveSlot(state.slots, createAbilityInstance(def, PASSIVE_SLOT, 1));
    return;
  }
  const at = lowestFreeActiveSlot(state.slots);
  if (at >= 0) {
    assignActiveSlot(state.slots, createAbilityInstance(def, at, 1));
    return;
  }
  if (replaceSlot === undefined) return;
  replaceActiveSlot(state.slots, replaceSlot, createAbilityInstance(def, replaceSlot, 1));
}

/** `R-10.8` — raise an owned ability's level by one, clamped to its cap. */
function raiseOwnedAbilityLevel(state: UpgradeApplicationState, abilityId: string): void {
  const active = state.slots.active as (ReturnType<typeof createAbilityInstance> | null)[];
  for (let i = 0; i < active.length; i += 1) {
    const instance = active[i];
    if (instance != null && instance.defId === abilityId) {
      instance.applyLevel(instance.level + 1);
      return;
    }
  }
  const passive = state.slots.passive as (ReturnType<typeof createAbilityInstance> | null)[];
  for (let i = 0; i < passive.length; i += 1) {
    const instance = passive[i];
    if (instance != null && instance.defId === abilityId) {
      instance.applyLevel(instance.level + 1);
      return;
    }
  }
}

/**
 * `R-10.11` — the per-category dispatch. Each category has one handler; a
 * missing member is a compile error (the `Record` is total over
 * `UpgradeCategory`). The handler mutates the relevant slot/stat; the recompute
 * and the event are done once, after it, so every category is treated alike.
 */
const dispatchEffect: EffectHandler = (state, def, effect, choice) =>
  EFFECT_HANDLERS[effect.kind](state, def, effect, choice);

const CATEGORY_HANDLERS: Record<UpgradeCategory, EffectHandler> = {
  NewAbility: dispatchEffect,
  AbilityUpgrade: dispatchEffect,
  Attribute: dispatchEffect,
  Passive: dispatchEffect,
  Special: dispatchEffect,
};

/**
 * `R-10.11` — apply `def` for `choice`: mutate the relevant slot/stat, recompute
 * derived stats, increment the run applied count and emit `UpgradeApplied`. The
 * whole effect is atomic (R-10.7): the modifier list, the slots, the count and
 * the recompute all happen before this call returns.
 *
 * **Idempotence.** If `choice.selectionId` was already applied, this is a no-op
 * — the same selection applied twice increments the run applied-count once.
 */
export function applyUpgrade(
  state: UpgradeApplicationState,
  def: UpgradeDef,
  choice: UpgradeChoice,
): void {
  if (state.appliedSelections.includes(choice.selectionId)) return;
  // R-10.8/R-10.6: a def already at its authored cap is ineligible; applying it
  // would exceed the cap the load-time validator checked. The guard is at the
  // mutation, so no path can bypass it.
  if (appliedCountOf(state, def.id) >= def.maxLevel) return;
  // R-10.9 (D-568): a NewAbility with every active slot full needs a legal replace target, and
  // no other apply takes one. A refused apply changes nothing.
  if (
    !replaceTargetValid(state.slots, CATEGORY_TAKES_ACTIVE_SLOT[def.category], choice.replaceSlot)
  )
    return;
  state.appliedSelections.push(choice.selectionId);

  // R-10.11: every effect record is applied (a def may carry several).
  for (let i = 0; i < def.effects.length; i += 1) {
    const effect = def.effects[i]!;
    CATEGORY_HANDLERS[def.category](state, def, effect, choice);
  }

  // R-10.7: derived stats recomputed before the next damage resolution.
  recomputeDerivedStats(state);

  const newLevel = bumpAppliedCount(state, def.id);
  state.emit({
    kind: "UpgradeApplied",
    tick: 0,
    upgradeDefId: def.id,
    newLevel,
    category: def.category,
  });
}
