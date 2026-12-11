/**
 * `sim/abilities/status-application` — `R-5.14` step 3: deciding and applying an
 * ability's statuses when its damage instance resolves (`R-5.14`, `R-8`;
 * `03` §11).
 *
 * `R-5.14`'s trigger ordering lives in `sim/combat/triggers`, whose step 3
 * (`applyStatuses`) is a seam, because *which* statuses an instance applies is
 * ability content (`04` §2.7). This module is the content side of that seam: given a resolved `DamageInstance`
 * whose `abilityId` names an ability, it rolls each `statusApplications[i]`
 * chance from `STREAM_COMBAT` (`R-8`, `R-16.1`) and applies the ones that hit.
 *
 * **The apply sink is injected.** Resolving the defender's eligibility flags and
 * writing the status container live in `sim/systems/status-effect-system`
 * (`applyStatusToEntity`) and the health store; this module declares the one
 * callback it needs so `sim/abilities` imports no `sim/systems` file. That keeps
 * the dependency direction `sim/systems/ability-system`
 * → `sim/abilities`/`sim/combat`, never the reverse (the reverse edge would be a
 * cycle, `10` §5 IR-8).
 *
 * **Determinism (`AGENTS.md` §4).** Every roll is a draw from `STREAM_COMBAT`,
 * and the applications are walked in **record order** (`statusApplications`'
 * array index) — never a `Map`/`Set`/object-key order. A draw happens only for
 * an application whose chance is strictly between `0` and `1`, so the stream
 * advances identically on two runs of the same seed.
 *
 * **Not a second damage path.** This module applies statuses; it never resolves
 * damage. Periodic status damage is the status container's job (`R-8.5`), and
 * status-proc damage a handler enqueues goes to the next-tick queue (`R-18.6`).
 */

import type { AbilityDef, StatusApplication } from "@/content/abilities";
import type { Element } from "@/core/content-enums";
import type { EntityHandle } from "@/core/ids";
import type { Rng } from "@/core/rng";
import type { EffectKind } from "@/content/keys";
import type { DamageInstance } from "../combat";

/**
 * A wall-clock-free lookup from an ability id to its def, so the module needs no
 * content-registry import and no `switch` on a kind (`R-10.14`).
 */
export type AbilityDefLookup = (defId: string) => AbilityDef | undefined;

/**
 * The single sink this module writes statuses through. Implemented in
 * `sim/systems/status-effect-system` by `applyStatusToEntity`; injected so the
 * abilities layer carries no systems dependency.
 */
export type ApplyStatusSink = (
  target: EntityHandle,
  kind: EffectKind,
  source: {
    sourceHandle: EntityHandle | null;
    sourceDamage: number;
    nowTick: number;
    element: Element;
    magnitude?: number;
    contagion?: boolean;
  },
) => void;

/** Everything one `R-5.14` step-3 pass needs that is not on the instance. */
export interface StatusApplicationContext {
  /** The ability lookup (`R-10.14`). */
  readonly lookup: AbilityDefLookup;
  /** The `STREAM_COMBAT` stream status-proc rolls draw from (`R-8`, `R-16.1`). */
  readonly rng: Rng;
  /** The tick the application happens on. */
  readonly nowTick: number;
  /** The sink that resolves eligibility and writes the container. */
  readonly applyStatus: ApplyStatusSink;
  /**
   * The ability's level-scaled chance bonus for `statusApplications[index]`
   * (`04` §6.1). Absent means no bonus.
   */
  readonly chanceBonus?: (defId: string, statusIndex: number) => number;
}

/**
 * `R-5.14` step 3 — apply `instance`'s source ability's status effect
 * applications to the defender, on behalf of the ability content (`04` §2.7).
 *
 * Only instances with an `abilityId` that resolves to a def with a non-empty
 * `statusApplications` do anything; a hazard or DoT tick (`abilityId === null`)
 * applies none, which is the honest behaviour of a source-less instance.
 *
 * Returns the number of applications made, so a caller (or a test) can observe
 * that the pass ran and how much it applied without re-reading the container.
 */
export function applyAbilityStatuses(
  instance: DamageInstance,
  ctx: StatusApplicationContext,
): number {
  if (instance.abilityId === null || instance.skipStatuses) return 0;
  const def = ctx.lookup(instance.abilityId);
  if (def === undefined) return 0;
  return applyStatusRecords(
    instance,
    def.statusApplications,
    instance.abilityId,
    ctx.chanceBonus,
    ctx,
    1,
  );
}

/**
 * Roll and apply `applications` for `instance`, in record order. `chanceBonus(bonusKey, i)`
 * adds to record `i`'s chance (absent: none). Shared by an ability's own statuses and the arrow attribute's
 * (`R-21.14`), so both draw from `STREAM_COMBAT` the same way. `sourceDamageMult` scales the
 * `R-8.5` `S` the statuses capture (`R-21.17`; 1 for an ability's own). Returns the
 * applications made.
 */
export function applyStatusRecords(
  instance: DamageInstance,
  applications: readonly StatusApplication[],
  bonusKey: string,
  chanceBonus: ((bonusKey: string, statusIndex: number) => number) | undefined,
  ctx: StatusApplicationContext,
  sourceDamageMult: number,
): number {
  if (applications.length === 0) return 0;
  let applied = 0;
  // Ascending array order — the record order, never a key order (AGENTS.md §4).
  for (let i = 0; i < applications.length; i += 1) {
    const application = applications[i]!;
    // A chance of 1 applies unconditionally (no draw); a chance in (0,1) rolls
    // from STREAM_COMBAT (R-8, R-16.1); a chance of 0 never applies.
    const chance = application.chance + (chanceBonus === undefined ? 0 : chanceBonus(bonusKey, i));
    if (chance <= 0) continue;
    if (chance < 1) {
      const roll = ctx.rng.nextFloat();
      if (roll >= chance) continue;
    }
    const magnitude =
      application.magnitudeOverride === undefined ? undefined : application.magnitudeOverride;
    ctx.applyStatus(instance.targetHandle, application.kind as EffectKind, {
      sourceHandle: instance.sourceHandle,
      // R-8.5's `S`: the applying instance's post-mitigation damage, times R-21.17's factor.
      sourceDamage: instance.finalDamage * sourceDamageMult,
      nowTick: ctx.nowTick,
      element: instance.element,
      ...(magnitude === undefined ? {} : { magnitude }),
      ...(application.contagion === true ? { contagion: true } : {}),
    });
    applied += 1;
  }
  return applied;
}
