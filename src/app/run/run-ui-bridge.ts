/**
 * `app/run/run-ui-bridge` — the `RunUiBridge` implementation (`08` §3.4). L6.
 *
 * The UI sends commands down through this and reads nothing back; the outcome of each shows
 * up in the next projection (IR-12). Every command resolves the live run through
 * {@link BridgeHost.sim}, so a bridge created once serves every run of the page: a Retry
 * replaces the sim and the same bridge reaches the new one.
 *
 * - Level-up commands go to `deliverLevelUpSelection` (R-9.8, R-9.9, R-9.10). It does
 *   nothing unless the offer is open, so a stale click cannot re-apply a level. The run's
 *   slots go with a selection, so a new ability's replace target is checked against them
 *   (R-10.9).
 * - Pause and resume are session transitions (R-14.9). Each is refused by the FSM outside
 *   its legal phases; a refused transition changes nothing.
 * - Abandon latches the manual end; the next tick moves the session to `RUN_RESULTS` with
 *   the `abandoned` outcome (R-1.11(c)).
 * - Restart is the host's: it disposes the run and builds a new one (`08` §8.5).
 *
 * Reroll and banish have no sim entry point: `LevelUpSelection` has no such kind and the
 * run's budgets for both stay at zero (R-9.10; `BANISHES_BASE`), so the overlay never
 * renders either control. They are no-ops, not fakes: nothing can call them with a budget.
 */

import type { RunUiBridge } from "@/core/contracts";
import type { Sim } from "@/sim";
import { deliverLevelUpSelection } from "@/sim/progression";
import { endRunManually } from "@/sim/session";
import { applyDefenseCommand, type DefenseCommand } from "@/sim/defense";
import { BRANCHES } from "@/content/defense";
import type { DefenseUiCommand } from "@/core/contracts";

/** What the bridge needs from the run's owner. */
export interface BridgeHost {
  /** The live sim, or `null` between runs. */
  sim(): Sim | null;
  /** The accumulator restarts at 0 on resume (R-14.9, R-18.9). */
  onResumed(): void;
  /** Tear the current run down and build a new one with a new seed (R-1.2). */
  restart(): void;
  /**
   * Dispose the run and return to the main menu. Supplied by the app shell; a host built
   * without a shell has no menu to return to, and the command does nothing.
   */
  quitToMenu?(): void;
  /**
   * Commit the finished run's Essence to the profile (`12` §8.1.2). Supplied by the run
   * lifecycle; a host built without a save flow has nothing to commit, and the command
   * does nothing.
   */
  keepProgress?(): void;
}

/** Build the bridge over `host`. */
export function createRunUiBridge(host: BridgeHost): RunUiBridge {
  return {
    pause(): void {
      const sim = host.sim();
      if (sim === null) return;
      const phase = sim.session.phase;
      // Only a live phase may request PAUSED (`08` §8.2).
      if (phase === "RUN_ACTIVE" || phase === "BOSS_INTRO") sim.session.tryTransition("PAUSED");
    },

    resume(): void {
      const sim = host.sim();
      if (sim === null || sim.session.phase !== "PAUSED") return;
      if (sim.session.tryTransition("RUN_ACTIVE") === null) host.onResumed();
    },

    abandonRun(): void {
      const sim = host.sim();
      if (sim !== null) endRunManually(sim.terminationScratch);
    },

    restartRun(): void {
      host.restart();
    },

    selectUpgrade(upgradeDefId, replaceSlot): void {
      const sim = host.sim();
      if (sim === null) return;
      // R-10.9: the run's slots go with the selection, so a missing or illegal replace target
      // is refused and the offer stays open.
      deliverLevelUpSelection(
        sim.world.progression,
        replaceSlot === undefined
          ? { kind: "apply", upgradeDefId }
          : { kind: "apply", upgradeDefId, replaceSlot },
        sim.world.slots,
      );
    },

    skipLevelUp(): void {
      const sim = host.sim();
      if (sim === null) return;
      deliverLevelUpSelection(sim.world.progression, { kind: "skip" });
    },

    quitToMenu(): void {
      host.quitToMenu?.();
    },

    keepProgress(): void {
      host.keepProgress?.();
    },

    defense(command): void {
      const sim = host.sim();
      if (sim?.defense === undefined || sim.session.phase !== "RUN_ACTIVE") return;
      applyDefenseCommand(sim.defense, toSimCommand(command));
    },

    reroll(): void {},

    banish(): void {},
  };
}

/** The UI's plain command as the sim's typed one (the branch index names its id). */
function toSimCommand(command: DefenseUiCommand): DefenseCommand {
  if ("branch" in command) return { kind: "buy", branch: BRANCHES[command.branch] ?? "radiance" };
  return command;
}
