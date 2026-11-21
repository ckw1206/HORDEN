/**
 * `sim/systems/level-up-system` — the registered `LevelUpSystem` (`02` §5.3 row
 * 9, `10-modules.md` §3.1's `sim/progression`): one `SystemDef` that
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
import type { SessionPhase } from "@/core/content-enums";
import { phaseMask, type SystemDef } from "./system-def";
import { abilitySlotsFor, type AbilitySlots } from "../abilities";
import { healPlayer, playerIsDowned, syncPlayerMaxHealth } from "../player";
import {
  advanceLevelUpFsm,
  bankEssence,
  discardLevelUp,
  ensureProgression,
  retainOffer,
  runMaxHealthFlat,
  runMaxHealthLastTerm,
  runMaxHealthPct,
  SKIP_ESSENCE,
  type ChoiceSource,
  type LevelUpContext,
  type LevelUpSelection,
  type RunProgression,
} from "../progression";
import { generateChoiceScreen } from "../progression/choice-gen";
import { derivedStatBlock, runHealingEffectiveness } from "../progression/derived-stats";
import type { OfferInput, OwnedAbility } from "../upgrades";
import { applyUpgrade, createUpgradeApplicationState } from "../upgrades";
import { ABILITY_DEFS, abilityDefsById, type AbilityDef } from "@/content/abilities";
import { EVOLUTION_DEFS, evolutionsById, type EvolutionDef } from "@/content/evolutions";
import { UPGRADE_DEFS, upgradesById, type UpgradeDef } from "@/content/upgrades";
import type { ChoiceCandidate } from "@/core/events";
import type { UpgradeDefId } from "@/core/ids";

/**
 * The content these seams resolve defs from. `R-16.8`'s content registry seam is
 * injected into `SimDeps` but is **not carried on `World`** (the same gap
 * `damage-system.ts` records), so the catalogue is read from the loaded content
 * module. A def absent here is a no-op rather than a fabricated result
 * (`AGENTS.md` §4: the loader validated the def set before the run started).
 */
const UPGRADE_BY_ID: ReadonlyMap<string, UpgradeDef> = upgradesById(UPGRADE_DEFS);
const ABILITY_BY_ID: ReadonlyMap<string, AbilityDef> = abilityDefsById(ABILITY_DEFS);
const EVOLUTION_BY_ID: ReadonlyMap<string, EvolutionDef> = evolutionsById(EVOLUTION_DEFS);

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
 * contributes are its own run state). `creatureTags` are the creature record's tags
 * (`R-15.8`), read from the world; an id with no record carries `["any"]`, which the
 * `R-10.6` character-compatibility predicate treats as compatible with everything.
 *
 * **`fortune` (`R-10.4`).** The run's fortune stat is read from its derived stat
 * block (`05` §5.4: `fortune` ≤ the in-run modifier list, `R-15.8` base
 * outstanding) and carried on the input, so `normalizeTierWeights(…, fortune)`
 * reads the real stat rather than its `?? 0` default; leaving it unset would make
 * `R-10.4` inert and a fortune modifier produce a byte-identical screen.
 */
export function buildOfferInput(
  run: RunProgression,
  slots: AbilitySlots | null,
  source: ChoiceSource = "level",
  creatureTags: readonly string[] = ["any"],
  classId: string | null = null,
): OfferInput {
  const active = slots?.active ?? [];
  const passive = slots?.passive ?? [];
  return {
    source,
    creatureTags,
    classId,
    ownedAbilities: ownedAbilities(slots),
    activeSlotsFull: active.every((s) => s !== null),
    passiveSlotsFull: passive.every((s) => s !== null),
    appliedCounts: run.appliedCounts,
    banished: run.banished,
    playerLevel: run.level,
    fortune: derivedStatBlock(run).fortune,
  };
}

/** `R-9.9` — the candidate set an offer screen is: one per generated def, in drawn order. */
function candidatesOf(defs: readonly UpgradeDef[]): ChoiceCandidate[] {
  return defs.map((def, index) => ({
    upgradeDefId: def.id as UpgradeDefId,
    rarity: def.rarity,
    drawnIndex: index,
  }));
}

/**
 * `02` §8.2 — `LevelUpOffered` for an XP level-up, `RoundChoiceOffered` for a
 * round-end choice (`R-19.10`); the candidate set equals the generated offers.
 */
function emitOffered(
  sim: Sim,
  run: RunProgression,
  source: ChoiceSource,
  candidates: ChoiceCandidate[],
): void {
  if (source === "round") {
    sim.events.emit({
      kind: "RoundChoiceOffered",
      tick: sim.world.tick,
      roundIndex: sim.world.round.roundIndex,
      candidates,
    });
    return;
  }
  sim.events.emit({
    kind: "LevelUpOffered",
    tick: sim.world.tick,
    level: run.level,
    candidates,
  });
}

/**
 * `R-10.11`/`R-9.10`/`R-9.13` — the production application seam: route one
 * level-up outcome to its rule owner.
 *
 * Every outcome is a member of {@link LevelUpSelection}, and each has one
 * handler in {@link LEVEL_UP_OUTCOME_HANDLERS} — a total `Record` over the
 * union's own `kind`, not a `switch`/comparison chain (the NS-1 pattern from
 * `sim/upgrades/apply.ts`: a missing member is a compile error).
 *
 * - `apply` resolves the selected `UpgradeDef` and runs `R-10.11`'s
 *   `applyUpgrade` on a state built from the run's **persistent** core
 *   (`appliedCounts`, `appliedSelections`, `modifiers`, `nextModifierId`), so
 *   two applications accumulate and the idempotence guard survives the tick.
 * - `skip` (`R-9.10`) grants `SKIP_ESSENCE`; the level is consumed by the FSM's
 *   `LU_EXIT`.
 * - `discard` (`R-9.13`) clears the queue and returns the sub-FSM to idle.
 *
 * An unresolvable def id is a no-op, not a fabricated effect (`AGENTS.md` §4: the
 * loader validated the def set). The `base` stat block is empty because the
 * creature base (`R-15.8`) is not wired into the run yet — a separate,
 * outstanding task; the applied-count map and `UpgradeApplied` are unaffected.
 */
export function applyLevelUpSelection(
  sim: Sim,
  run: RunProgression,
  selection: LevelUpSelection,
): void {
  LEVEL_UP_OUTCOME_HANDLERS[selection.kind](sim, run, selection);
}

/** The `apply` arm of {@link LevelUpSelection}. */
type ApplySelection = Extract<LevelUpSelection, { readonly kind: "apply" }>;

/** Apply `R-10.11`: resolve the def and mutate the run's persistent core. */
function applySelectedUpgrade(sim: Sim, run: RunProgression, selection: ApplySelection): void {
  const def = UPGRADE_BY_ID.get(selection.upgradeDefId);
  if (def === undefined) return;
  const slots = abilitySlotsFor(sim.world);
  if (slots === null) return;

  const state = createUpgradeApplicationState({
    slots,
    appliedCounts: run.appliedCounts,
    appliedSelections: run.appliedSelections,
    modifiers: run.modifiers,
    nextModifierId: run.nextModifierId,
    base: {},
    emit: (event) => sim.events.emit(event),
    abilityDef: (id) => ABILITY_BY_ID.get(id),
    evolutionDef: (id) => EVOLUTION_BY_ID.get(id),
    healPlayer: (amount) => healPlayer(sim.world, amount, runHealingEffectiveness(run)),
  });

  // R-10.9 (D-568): a replace target travels with the selection into the apply.
  const selectionId = nextLevelUpSelectionId(sim);
  applyUpgrade(
    state,
    def,
    selection.replaceSlot === undefined
      ? { upgradeDefId: def.id, selectionId }
      : { upgradeDefId: def.id, selectionId, replaceSlot: selection.replaceSlot },
  );

  // The state's live arrays are the run's arrays (passed by reference above);
  // copy the scalar back so the run's persistent core matches what applied.
  run.nextModifierId = state.nextModifierId;

  // R-7.1: a max-health modifier raises the player's ceiling now; health is not
  // raised with it.
  syncPlayerMaxHealth(
    sim.world,
    runMaxHealthPct(run),
    runMaxHealthFlat(run),
    runMaxHealthLastTerm(run),
  );
}

/**
 * The outcome dispatch, keyed by `LevelUpSelection["kind"]` (the union's own
 * discriminator, so a missing member is a compile error). `skip` is the declared
 * `R-9.10` no-op of this milestone.
 */
const LEVEL_UP_OUTCOME_HANDLERS: Record<
  LevelUpSelection["kind"],
  (sim: Sim, run: RunProgression, selection: LevelUpSelection) => void
> = {
  apply: (sim, run, selection) => applySelectedUpgrade(sim, run, selection as ApplySelection),
  skip: (_sim, run) => {
    // R-9.10, R-19.10: a skip applies no upgrade and banks SKIP_ESSENCE into the
    // run's Essence ledger; the level or round choice is consumed either way.
    bankEssence(run, "skip", SKIP_ESSENCE, {
      emit: (event) => _sim.events.emit(event),
      tick: _sim.world.tick,
      x: run.playerX,
      z: run.playerZ,
    });
  },
  discard: (sim, run) => {
    discardLevelUp(run);
    // R-19.11: a round choice that is queued or open dies with the run.
    sim.world.round.pendingRoundChoice = false;
  },
};

/**
 * A per-run unique selection id for the `R-10.11` idempotence guard. It is
 * monotonic per world, derived from the number of selections already applied
 * (`run.appliedSelections.length`) — a deterministic value, so a replay of the
 * same tape yields the same ids (`R-16.5`). It is not folded by the hash
 * directly; its observable, the applied-count map, is.
 */
function nextLevelUpSelectionId(sim: Sim): number {
  return sim.world.progression.appliedSelections.length + 1;
}

/**
 * `R-1.14` — perform the level-up FSM's phase move through the session seam.
 *
 * The level-up FSM asks for exactly two moves, `RUN_ACTIVE → LEVEL_UP` (on
 * entering grace, `R-9.8`) and `LEVEL_UP → RUN_ACTIVE` (on selection), and both
 * are edges `R-1.14`'s table lists. Routing them through
 * {@link WorldSessionFsm} means the table is **consulted**: the seam refuses an
 * edge the table does not list, so this writer cannot put the run in a
 * state its own FSM says is unreachable.
 *
 * **There is deliberately no fallback path.** Writing `sim.world.run.phase`
 * directly when `sim.session` is absent would be a *second writer*, and it would
 * make the phase movable by an unchecked route in precisely the worlds least
 * likely to be reviewed. A `Sim` without a session seam is a malformed `Sim`: the seam is a
 * required member of the type, `createSim` always builds it, and a fixture that
 * omits it is a fixture bug to fix at the fixture, not a case to accommodate
 * here. The absence is a `TypeError` with the reason attached.
 */
function setSessionPhase(sim: Sim, phase: SessionPhase): void {
  const session = sim.session;
  if (session === undefined) {
    throw new TypeError(
      "sim/systems/level-up-system: this Sim has no `session` seam, so the R-1.14 " +
        "phase move cannot be performed. `Sim.session` is required (bootstrap.ts) and " +
        "is the phase's single writer; a world built without it is a malformed Sim. " +
        "Build the world with `createSim`/`makeSim` rather than casting a literal to `Sim`.",
    );
  }
  // The seam's `transition` throws on an illegal edge, which is the R-1.14
  // contract working rather than a failure to paper over.
  session.transition(phase);
}

/**
 * The `LevelUpSystem` descriptor (`02` §5.1). Its body advances the FSM one tick
 * and, at the end of grace, generates the offer screen from `STREAM_CHOICE`;
 * `R-10.11`'s application runs through the required `applySelection` seam.
 *
 * `RUN_RESULTS` is in the mask so the `R-9.13` discard is observed on the tick
 * the run has ended: a queued level-up is dropped rather than presented. The
 * discard is routed through the same required seam, so there is exactly one way
 * a level-up can end.
 */
export const LevelUpSystem: SystemDef = {
  id: "LevelUpSystem",
  order: 1150,
  phaseMask: phaseMask("RUN_ACTIVE", "LEVEL_UP", "RUN_RESULTS"), // R-14.4 + R-9.13 discard
  needsRender: false,
  run(sim: Sim): void {
    const run = ensureProgression(sim.world);

    const ctx: LevelUpContext = {
      getPhase: () => sim.world.run.phase,
      // `R-1.14`: transitions are the only way session state changes. This write
      // is routed through the `WorldSessionFsm` seam, which holds the
      // legal-transition table and refuses an edge the table does not list — so
      // `RUN_ACTIVE -> LEVEL_UP` and `LEVEL_UP -> RUN_ACTIVE` are *checked*, not
      // merely performed. A bare `sim.world.run.phase = phase` would make the
      // FSM's table advisory: an illegal move would be invisible.
      setPhase: (phase) => {
        setSessionPhase(sim, phase);
      },
      generateOffers: (state, source) => {
        const input = buildOfferInput(
          state,
          abilitySlotsFor(sim.world),
          source,
          sim.world.creatureTags,
          sim.world.playerClass?.classId ?? null,
        );
        // R-9.9/R-16.1/R-19.9: the draw comes only from STREAM_CHOICE, for both sources.
        // R-22.17: the run's first XP level-up screen places the tree's guaranteed signatures
        // first; generating it spends the guarantee, whether or not the player takes the offer.
        const guarantee = source === "level" && !state.guaranteeSpent ? state.guaranteedOffers : [];
        const result = generateChoiceScreen(
          input,
          sim.world.rng.STREAM_CHOICE,
          undefined,
          undefined,
          guarantee,
        );
        if (source === "level") state.guaranteeSpent = true;
        const candidates = candidatesOf(result.offers);
        emitOffered(sim, state, source, candidates);
        // R-9.9: the open offer stays in the run so the UI projection can show it.
        // `retainOffer` copies each candidate, so the event's objects stay untouched.
        retainOffer(state, candidates, source);
        return result.offers;
      },
      // R-19.10: `world.round.pendingRoundChoice` is set by `RoundSystem` at a round
      // clear and cleared here when the choice opens (or by a discard, R-19.11).
      roundChoicePending: () => sim.world.round.pendingRoundChoice,
      consumeRoundChoice: () => {
        sim.world.round.pendingRoundChoice = false;
      },
      // R-10.11/R-9.10/R-9.13: the one required application seam.
      applySelection: (state, selection) => applyLevelUpSelection(sim, state, selection),
    };

    // R-9.13/R-18.7: the player died while a level-up was queued or open. The
    // run has advanced to RUN_RESULTS, so the queued level-up is discarded and
    // the banked XP toward an unearned level is not applied. Routed through the
    // required seam so no end-of-level-up path bypasses it.
    if (sim.world.run.phase === "RUN_RESULTS") {
      ctx.applySelection(run, { kind: "discard" });
      return;
    }

    // R-18.7 / 05 §3.2: a death during the grace ticks (R-14.4), or with a level or
    // round choice (R-19.11) still queued, discards it. The session leaves LEVEL_UP by its one
    // legal exit, so the run can then enter RUN_RESULTS (R-1.14).
    if (
      playerIsDowned(sim.world) &&
      (run.levelUpState === "LU_GRACE" ||
        (run.levelUpState === "LU_IDLE" &&
          (run.pendingLevelCount > 0 || sim.world.round.pendingRoundChoice)))
    ) {
      const inLevelUp = sim.world.run.phase === "LEVEL_UP";
      ctx.applySelection(run, { kind: "discard" });
      if (inLevelUp) setSessionPhase(sim, "RUN_ACTIVE");
      return;
    }

    advanceLevelUpFsm(run, ctx);
  },
};
