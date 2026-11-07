/**
 * `sim/progression/granted-triggers` — the event-time half of `grantTrigger`
 * (`04` §7.3, `R-5.14`).
 *
 * An upgrade's `grantTrigger` effect is a hook the sim runs when its event fires.
 * The set of live hooks is **derived from the run's applied counts**
 * (`RunProgression.appliedCounts`, folded by the state hash), so no second
 * registration list exists to drift from it: a def applied `n` times fires its
 * trigger `n` times per event. The hooks that fire at selection time
 * (`onLevelUp`) run in `sim/upgrades/apply`; the ones that fire on a damage
 * instance (`onHit`, `onDamaged`) run here, called by `DamageSystem` at
 * `R-5.14`'s positions.
 *
 * Each effect kind has one handler in a total `Record` over the union's own
 * `kind` (`AGENTS.md` §3). Handlers act only through a {@link TriggerRuntime}, so
 * this module needs no world import and a unit test supplies a recording one.
 *
 * Determinism (`AGENTS.md` §4): `appliedCounts` is walked by ascending index;
 * the content def lookup is a keyed read, never an iteration; every chance goes
 * through `TriggerRuntime.rollChance`, which draws from the seeded combat stream.
 *
 * Layer: L2 (`sim`), importing `content` downward.
 */

import type { StatusKind } from "@/core/content-enums";
import type { TriggerOn } from "@/content/keys";
import {
  UPGRADE_DEFS,
  upgradesById,
  type TriggerEffect,
  type UpgradeDef,
} from "@/content/upgrades";
import type { AppliedUpgradeCount } from "../run-progression";

/** What a trigger effect may do to the world; supplied by the firing system. */
export interface TriggerRuntime {
  /** A seeded draw against `chance`; `1.0` passes without consuming a draw. */
  rollChance(chance: number): boolean;
  /** Apply `kind` to the instance's target through the R-8 status gate. */
  applyStatus(kind: StatusKind): void;
  /** Queue `baseDamage` of `element` against the instance's target (`R-18.6`). */
  dealDamage(baseDamage: number, element: string): void;
  /** Raise the player's shield by `amount`; it drains over `durationS` (`R-7.3`). */
  grantShield(amount: number, durationS: number): void;
  /** Heal the player by `amount` through `healPlayer` (`R-7.10`). */
  heal(amount: number): void;
}

type EffectOf<K extends TriggerEffect["kind"]> = Extract<TriggerEffect, { readonly kind: K }>;

/** One handler per trigger-effect kind; a missing member is a compile error. */
const TRIGGER_EFFECT_HANDLERS: {
  readonly [K in TriggerEffect["kind"]]: (effect: EffectOf<K>, runtime: TriggerRuntime) => void;
} = {
  dealDamage: (effect, runtime) => {
    if (runtime.rollChance(effect.chance)) runtime.dealDamage(effect.baseDamage, effect.element);
  },
  applyStatus: (effect, runtime) => {
    if (runtime.rollChance(effect.chance)) runtime.applyStatus(effect.statusKind);
  },
  grantShield: (effect, runtime) => {
    runtime.grantShield(effect.amount, effect.durationS);
  },
  heal: (effect, runtime) => {
    runtime.heal(effect.amount);
  },
};

/** The loaded upgrade catalogue by id; content is frozen at load. */
const UPGRADE_BY_ID: ReadonlyMap<string, UpgradeDef> = upgradesById(UPGRADE_DEFS);

/** The run state the triggers derive from (structural, to avoid a cycle). */
interface TriggerRun {
  readonly appliedCounts: readonly AppliedUpgradeCount[];
}

/**
 * Fire every granted trigger hooked on `on`, in application order, once per
 * applied level of its def.
 */
export function fireGrantedTriggers(run: TriggerRun, on: TriggerOn, runtime: TriggerRuntime): void {
  const counts = run.appliedCounts;
  for (let i = 0; i < counts.length; i += 1) {
    const entry = counts[i]!;
    const def = UPGRADE_BY_ID.get(entry.id);
    if (def === undefined) continue;
    for (let level = 0; level < entry.count; level += 1) {
      for (let e = 0; e < def.effects.length; e += 1) {
        const effect = def.effects[e]!;
        if (effect.kind !== "grantTrigger" || effect.on !== on) continue;
        const trigger = effect.effect;
        (TRIGGER_EFFECT_HANDLERS[trigger.kind] as (t: TriggerEffect, r: TriggerRuntime) => void)(
          trigger,
          runtime,
        );
      }
    }
  }
}

/** `R-7.3` — the sum of every applied `grantShield` amount: the player's shield ceiling. */
export function grantedShieldCap(run: TriggerRun): number {
  return sumShield(run, false);
}

/**
 * `R-7.3` — HP of shield lost per second so a grant lasts its `durationS`: the
 * sum of `amount / durationS` over every applied `grantShield`.
 */
export function grantedShieldDrainPerSecond(run: TriggerRun): number {
  return sumShield(run, true);
}

function sumShield(run: TriggerRun, perSecond: boolean): number {
  const counts = run.appliedCounts;
  let total = 0;
  for (let i = 0; i < counts.length; i += 1) {
    const entry = counts[i]!;
    const def = UPGRADE_BY_ID.get(entry.id);
    if (def === undefined) continue;
    for (let e = 0; e < def.effects.length; e += 1) {
      const effect = def.effects[e]!;
      if (effect.kind !== "grantTrigger" || effect.effect.kind !== "grantShield") continue;
      const shield = effect.effect;
      total += (perSecond ? shield.amount / shield.durationS : shield.amount) * entry.count;
    }
  }
  return total;
}
