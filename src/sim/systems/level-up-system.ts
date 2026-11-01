/**
 * `sim/systems/level-up-system` — the registered `LevelUpSystem` (`02` §5.3 row
 * 9, `10-modules.md`'s `sim/progression/level-up.ts`): one `SystemDef` that
 * drives the `R-9.8` level-up sub-FSM by one tick and calls the `R-9.9` offer
 * generator at the end of grace.
 *
 * **Order.** It sits after the combat systems (order 1150) so a threshold the
 * tick's `ExperienceSystem` crossed is presented after damage resolved
 * (`05` §3.5: death wins over the same-tick level-up).
 *
 * **Phase.** It runs in `RUN_ACTIVE` (to observe a crossed threshold and enter
 * `LEVEL_UP`) and in `LEVEL_UP` (to elapse grace and present). R-14.4: during
 * the six grace ticks gameplay systems run; after that the session freezes and
 * this system, with `CleanupSystem`, is what still runs.
 *
 * The FSM's rules live in `sim/progression/level-up`; this file is the per-tick
 * driver and the seam that supplies the sim's phase, event sink and offer
 * generator. `R-10.11`'s application is reached through the FSM's `applySelection`
 * (`sim/upgrades/apply`).
 *
 * Determinism (`AGENTS.md` §4): no wall clock, no unseeded randomness; the offer
 * draw comes from `STREAM_CHOICE` (`R-16.1`).
 */

import type { Sim } from "../bootstrap";
import { phaseMask, type SystemDef } from "./system-def";
import { abilitySlotsFor, type AbilitySlots } from "../abilities";
import {
  advanceLevelUpFsm,
  discardLevelUp,
  ensureProgression,
  type LevelUpContext,
  type RunProgression,
} from "../progression";
import { generateChoiceScreen } from "../progression/choice-gen";
import type { OfferInput, OwnedAbility } from "../upgrades";
import type { UpgradeDef } from "@/content/upgrades";
import type { UpgradeDefId } from "@/core/ids";

/** `R-9.9` — the owned abilities an offer screen sees, read from the loadout. */
function ownedAbilities(slots: AbilitySlots | null): OwnedAbility[] {
  if (slots === null) return [];
  const owned: OwnedAbility[] = [];
  for (const instance of slots.active) {
    if (instance !== null) owned.push({ id: instance.defId, level: instance.level });
  }
  for (const instance of slots.passive) {
    if (instance !== null) owned.push({ id: instance.defId, level: instance.level });
  }
  if (slots.ultimate !== null) {
    owned.push({ id: slots.ultimate.defId, level: slots.ultimate.level });
  }
  return owned;
}

/**
 * Build the immutable `R-10.6` input an offer screen is generated from, from the
 * run's progression state and the loadout (`05` §4.2: the fields this document
 * contributes are its own run state). `creatureTags` is `["any"]` because the
 * creature record that would supply real tags does not exist yet (`R-15.8`); the
 * `R-10.6` character-compatibility predicate treats `["any"]` as compatible with
 * everything, so this does not silently exclude a legal upgrade.
 */
export function buildOfferInput(run: RunProgression, slots: AbilitySlots | null): OfferInput {
  const active = slots?.active ?? [];
  const passive = slots?.passive ?? [];
  return {
    creatureTags: ["any"],
    ownedAbilities: ownedAbilities(slots),
    activeSlotsFull: active.every((s) => s !== null),
    passiveSlotsFull: passive.every((s) => s !== null),
    appliedCounts: run.appliedCounts,
    banished: run.banished,
    playerLevel: run.level,
  };
}

/** `02` §8.2 — `LevelUpOffered`; the candidate set equals the generated offers. */
function emitLevelUpOffered(sim: Sim, run: RunProgression, defs: readonly UpgradeDef[]): void {
  sim.events.emit({
    kind: "LevelUpOffered",
    tick: sim.world.tick,
    level: run.level,
    candidates: defs.map((def, index) => ({
      upgradeDefId: def.id as UpgradeDefId,
      rarity: def.rarity,
      drawnIndex: index,
    })),
  });
}

/**
 * The `LevelUpSystem` descriptor (`02` §5.1). Its body advances the FSM one tick
 * and, at the end of grace, generates the offer screen from `STREAM_CHOICE`.
 *
 * `RUN_RESULTS` is in the mask so the `R-9.13` discard is observed on the tick
 * the run has ended: a queued level-up is dropped rather than presented.
 */
export const LevelUpSystem: SystemDef = {
  id: "LevelUpSystem",
  order: 1150,
  phaseMask: phaseMask("RUN_ACTIVE", "LEVEL_UP", "RUN_RESULTS"), // R-14.4 + R-9.13 discard
  needsRender: false,
  run(sim: Sim): void {
    const run = ensureProgression(sim.world);

    // R-9.13/R-18.7: the player died while a level-up was queued or open. The
    // run has advanced to RUN_RESULTS, so the queued level-up is discarded and
    // the banked XP toward an unearned level is not applied.
    if (sim.world.run.phase === "RUN_RESULTS") {
      discardLevelUp(run);
      return;
    }

    const ctx: LevelUpContext = {
      getPhase: () => sim.world.run.phase,
      setPhase: (phase) => {
        sim.world.run.phase = phase;
      },
      generateOffers: (state) => {
        const input = buildOfferInput(state, abilitySlotsFor(sim.world));
        // R-9.9/R-16.1: the draw comes only from STREAM_CHOICE.
        const result = generateChoiceScreen(input, sim.world.rng.STREAM_CHOICE);
        emitLevelUpOffered(sim, state, result.offers);
        return result.offers;
      },
    };
    advanceLevelUpFsm(run, ctx);
  },
};
