/**
 * `sim/abilities/firing` — the per-tick firing decision (`R-5.3`, `R-5.4`,
 * `R-5.5`, `R-5.12`, `R-14.3`; `04` §4.3/§5; L2).
 *
 * This module owns **which abilities fire on a tick, and in what order**. It is
 * deterministic by construction and allocates nothing on the hot path:
 *
 * - `R-5.3` — the readiness predicate is one shape for both triggers: an
 *   instance is ready when its anchor has reached zero **and a valid target
 *   exists** (R-5.6). `interval` and `cooldown` differ only in the cadence they
 *   anchor to, which `instance.cadenceTicks` already carries from load
 *   (`cadenceTicksFor`). The trigger is still authored as exactly one of the
 *   two; `manual` (the ultimate, `R-5.15`) is caller-driven and never fires from
 *   this automatic path.
 * - `R-5.4` — there is **no global cooldown**: every ready instance fires on the
 *   same tick. The plan returns all of them; nothing is serialised.
 * - `R-5.5` — the fire order is **ascending `slotIndex`, then ascending `defId`
 *   (lexicographic)**. The order is built here, explicitly, from the two named
 *   keys. It is never inherited from a `Map`, a `Set` or object-key iteration —
 *   that is the determinism trap `AGENTS.md` §4 bans, and it is invisible in a
 *   single-run test.
 * - `R-5.12` — a multi-hit ability produces `ticks` instances spaced by
 *   `multiHitIntervalS`; {@link multiHitTickOffsets} is the schedule, which the
 *   damage-emitting behaviour expands (not this module — this module decides
 *   *when*, the behaviour decides *what*).
 *
 * Cooldowns advance only while the session is `RUN_ACTIVE` or `BOSS_INTRO`
 * (`R-14.3`); {@link tickAbilityCooldowns} takes the phase and consults the
 * run-timer predicate the sim already owns. The predicate is injected as a
 * `(phase) => boolean` so this module does not re-derive `R-14.3` — the caller
 * passes `runTimerAdvances` from `sim/step` (the single owner of that rule).
 */

import type { AbilityDef } from "@/content/abilities";
import type { SessionPhase } from "@/core/content-enums";
import { secondsToTicks } from "@/core/time";
import type { AbilityInstance } from "./instance";
import type { AbilitySlots } from "./slots";

/**
 * The tick offsets of a multi-hit ability's damage instances, relative to the
 * tick of the first instance (`R-5.12`).
 *
 * `ticks: n` yields exactly `n` offsets `0 .. n-1`, each `multiHitIntervalS`
 * apart converted to whole ticks (`R-1.1`). `n <= 1` yields a single offset `0`
 * — the ordinary, single-instance ability. All instances are in ascending tick
 * index order, which is what `R-5.12` fixes.
 *
 * A `n` above the instance's authored value is a content defect the loader
 * rejects (`11` §5.2); this trusts its input and simply emits the offsets the
 * record declares, so tests can pin the exact schedule.
 */
export function multiHitTickOffsets(def: AbilityDef): number[] {
  const count = def.multiHitTicks > 1 ? def.multiHitTicks : 1;
  if (count === 1) return [0];
  const spacing = secondsToTicks(def.multiHitIntervalS);
  const offsets: number[] = new Array(count);
  for (let i = 0; i < count; i += 1) {
    offsets[i] = i * spacing;
  }
  return offsets;
}

/**
 * `R-5.5` — order the run's active instances for firing: **ascending
 * `slotIndex`, then ascending `defId` (lexicographic)**.
 *
 * The passives and the ultimate are excluded: a passive has no trigger and an
 * ultimate is `manual` (`R-5.15`) — neither fires from the automatic path. Slot
 * index `0..SLOTS_ACTIVE_MAX-1` is preserved, so slot 0 (the pinned starting
 * ability, `R-5.1`) sorts first among its slot, and a tie within a slot is
 * broken by the def id as the rule states.
 *
 * The comparison is a plain integer compare and a plain string compare — no
 * `Array.sort` default (which stringifies) and no transcendental key (`R-16.6`).
 * The result is a new array; the input layout is never mutated.
 */
export function orderActiveInstances(slots: AbilitySlots): AbilityInstance[] {
  const out: AbilityInstance[] = [];
  for (let i = 0; i < slots.active.length; i += 1) {
    const instance = slots.active[i];
    if (instance !== null && instance !== undefined) out.push(instance);
  }
  out.sort(compareBySlotThenDefId);
  return out;
}

/**
 * The `R-5.5` total order: `slotIndex` ascending, then `defId` lexicographic
 * ascending. Exported so the rule has one implementation and a test can pin the
 * comparator directly rather than through a whole firing pass.
 */
export function compareBySlotThenDefId(a: AbilityInstance, b: AbilityInstance): number {
  if (a.slotIndex !== b.slotIndex) return a.slotIndex - b.slotIndex;
  if (a.defId < b.defId) return -1;
  if (a.defId > b.defId) return 1;
  return 0;
}

/**
 * `R-5.15` — the phases in which the ultimate is **blocked**, as a keyed set
 * rather than a chain of `===` on a content kind (`04` §4.4). `RUN_ACTIVE` and
 * `REGION_TRANSITION` are the usable phases; `BOSS_INTRO`, `LEVEL_UP`, `PAUSED`
 * and the terminal `BOOTSTRAP`/`RUN_RESULTS` block the ultimate (`R-5.15`,
 * `R-14.3`).
 *
 * A `ReadonlySet` is used with `.has` only, never iterated (`AGENTS.md` §4's
 * ban on iteration-order dependence): membership is decided by value, not by
 * enumeration order.
 */
const ULTIMATE_BLOCKING_PHASES: ReadonlySet<SessionPhase> = new Set<SessionPhase>([
  "BOOTSTRAP",
  "BOSS_INTRO",
  "LEVEL_UP",
  "PAUSED",
  "RUN_RESULTS",
]);

/**
 * `R-5.15` — whether an instance's ultimate can be triggered this tick: it is a
 * `manual` trigger (never the automatic path), the session phase is not one
 * that blocks it, and the owner is not frozen.
 *
 * This is the sim half of `R-5.15`; the L3 input service supplies the `manual`
 * fire request and the default key binding (`content/abilities` `ULTIMATE_KEY`),
 * and the cooldown-readiness half is the instance's own `cooldownRemainingTicks`
 * with {@link isTriggerReady}. The blocking phase set and the frozen flag are
 * read here so the decision has one implementation.
 */
export function isUltimateUsable(
  instance: AbilityInstance,
  phase: SessionPhase,
  frozen: boolean,
): boolean {
  if (instance.firesAutomatically) return false;
  if (frozen) return false;
  return !ULTIMATE_BLOCKING_PHASES.has(phase);
}

/**
 * `R-5.3` — whether `instance`'s trigger is met on this tick.
 *
 * - `interval` / `cooldown`: the anchor has reached zero **and** a valid target
 *   exists (`R-5.6`). The two differ only in what the anchor was set from at
 *   load; both use `cooldownRemainingTicks`, which floors at ready.
 * - `manual`: never ready from the automatic path — the ultimate is
 *   caller-driven (`R-5.15`).
 *
 * The `manual` case is expressed as the instance's `firesAutomatically` boolean
 * (fixed at creation from a keyed table, not a kind-string comparison), so the
 * decision needs no content lookup and no branch on a content kind.
 * `hasValidTarget` is the target-existence result the caller resolves (`R-5.6`);
 * this module does not query the spatial hash itself, so the firing decision
 * stays a pure function of instance state plus one boolean.
 */
export function isTriggerReady(instance: AbilityInstance, hasValidTarget: boolean): boolean {
  return instance.firesAutomatically && instance.cooldownRemainingTicks === 0 && hasValidTarget;
}

/**
 * `R-5.4`/`R-5.5`/`R-5.3` — the tick's fire plan: every ready active instance,
 * in `R-5.5` order, ready to fire **on the same tick** (no global cooldown).
 *
 * `hasValidTarget` answers `R-5.6` for one instance (the caller may resolve a
 * target per ability, since range/filter differ per def); a caller with a single
 * shared predicate passes the same function for each.
 */
export function planFires(
  slots: AbilitySlots,
  hasValidTarget: (instance: AbilityInstance) => boolean,
): AbilityInstance[] {
  const ordered = orderActiveInstances(slots);
  const firing: AbilityInstance[] = [];
  for (let i = 0; i < ordered.length; i += 1) {
    const instance = ordered[i]!;
    if (isTriggerReady(instance, hasValidTarget(instance))) {
      firing.push(instance);
    }
  }
  return firing;
}

/**
 * `R-14.3`/`R-5.17` — advance every active instance's cooldown by one tick, but
 * only while the run timer advances.
 *
 * The phase gate is **injected**, not re-derived: the caller passes
 * `runTimerAdvances` (`sim/step`'s single implementation of `R-14.3`). That keeps
 * the rule in one place — a second copy here is exactly the trap the brief
 * warns about ("a rule enforced in one place while a second copy of the path
 * goes unexercised").
 */
export function tickAbilityCooldowns(
  slots: AbilitySlots,
  phase: SessionPhase,
  runTimerAdvances: (phase: SessionPhase) => boolean,
): void {
  if (!runTimerAdvances(phase)) return;
  for (let i = 0; i < slots.active.length; i += 1) {
    slots.active[i]?.tickCooldown();
  }
  slots.ultimate?.tickCooldown();
}
