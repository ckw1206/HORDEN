/**
 * `sim/abilities/slots` — the run's ability slot layout (`R-5.1`, `R-5.2`,
 * `R-10.9`; `04` §5.3; L2).
 *
 * A run grants `SLOTS_ACTIVE_MAX` active slots, `SLOTS_PASSIVE_MAX` passive
 * slots and `SLOTS_ULTIMATE` ultimate slot (`R-5.1`). **Active slot index 0 is
 * the creature's starting ability and cannot be removed**; new abilities fill
 * the lowest free active slot `1..SLOTS_ACTIVE_MAX-1` (`R-10.9`). The ultimate
 * slot always holds the creature ultimate (`R-5.1`).
 *
 * **Persistence is structural here too (`R-5.17`).** The layout stores
 * {@link AbilityInstance} objects by reference and never rebuilds them: a
 * level-up mutates the instance in place, and a region transition is a no-op on
 * this structure. There is no `rebuild`/`restore` operation a caller could
 * forget to preserve, which is what makes the cooldown survive by construction
 * rather than by a system remembering.
 *
 * The starting loadout (`R-5.2`) is built by {@link createStartingLoadout} from
 * the creature's `AbilityDef`s — the *binding* of which defs belong to a creature
 * is the creature record's job (`01` R-15.8, a later task's content), so this
 * module takes the defs as arguments and stays content-agnostic.
 */

import type { AbilityDef } from "@/content/abilities";
import { SLOTS_ACTIVE_MAX, SLOTS_PASSIVE_MAX } from "@/content/abilities";
import {
  AbilityInstance,
  createAbilityInstance,
  PASSIVE_SLOT,
  ULTIMATE_SLOT,
} from "./instance";

/** The run's slot layout: fixed-length, holds live instances by reference. */
export interface AbilitySlots {
  /** Active slots, length `SLOTS_ACTIVE_MAX`; index 0 is the pinned starting ability. */
  readonly active: readonly (AbilityInstance | null)[];
  /** Passive slots, length `SLOTS_PASSIVE_MAX`. */
  readonly passive: readonly (AbilityInstance | null)[];
  /** The single ultimate slot (`R-5.1`). */
  readonly ultimate: AbilityInstance | null;
}

/**
 * `R-5.2` — build the loadout a run starts with: the creature's starting ability
 * at level 1 in active slot 0, its passive trait active, and its ultimate with
 * cooldown ready.
 *
 * `startingDef` is required (`R-5.2`); `ultimateDef` and `passiveDef` are
 * optional because a creature's record is authored elsewhere — but when an
 * ultimate is supplied it is an `isUltimate` def, and the starting def is not.
 * The created instances carry ready cooldowns (their constructors set
 * `R-5.2`'s ready state); no caller has to remember to reset them.
 */
export function createStartingLoadout(
  startingDef: AbilityDef,
  ultimateDef: AbilityDef | null = null,
  passiveDef: AbilityDef | null = null,
): AbilitySlots {
  const active: (AbilityInstance | null)[] = new Array(SLOTS_ACTIVE_MAX).fill(null);
  active[0] = createAbilityInstance(startingDef, 0, 1);

  const passive: (AbilityInstance | null)[] = new Array(SLOTS_PASSIVE_MAX).fill(null);
  if (passiveDef !== null) {
    passive[0] = createAbilityInstance(passiveDef, PASSIVE_SLOT, 1);
  }

  const ultimate =
    ultimateDef === null ? null : createAbilityInstance(ultimateDef, ULTIMATE_SLOT, 1);

  return { active, passive, ultimate };
}

/**
 * `R-5.1` — whether `index` is the unremovable starting slot (active index 0).
 * The one predicate a "remove ability" path must consult; keeping it here, next
 * to the layout, is what stops the pin rule being re-implemented per call site.
 */
export function isStartingSlot(index: number): boolean {
  return index === 0;
}

/**
 * `R-10.9` — place `instance` in the **lowest free active slot** `1..max-1`,
 * leaving the pinned starting slot untouched. Returns the index used, or `-1`
 * when every active slot is full (the caller then skips the offer, `R-10.9`).
 *
 * The scan is ascending index and uses no iteration order beyond it
 * (`AGENTS.md` §4): the choice is determined by the layout alone.
 */
export function assignActiveSlot(slots: AbilitySlots, instance: AbilityInstance): number {
  const active = slots.active as (AbilityInstance | null)[];
  for (let i = 1; i < SLOTS_ACTIVE_MAX; i += 1) {
    if (active[i] === null) {
      active[i] = instance;
      return i;
    }
  }
  return -1;
}

/**
 * `R-10.9` — place `instance` in the lowest free passive slot. Returns the index
 * used, or `-1` when the passive layout is full.
 */
export function assignPassiveSlot(slots: AbilitySlots, instance: AbilityInstance): number {
  const passive = slots.passive as (AbilityInstance | null)[];
  for (let i = 0; i < SLOTS_PASSIVE_MAX; i += 1) {
    if (passive[i] === null) {
      passive[i] = instance;
      return i;
    }
  }
  return -1;
}