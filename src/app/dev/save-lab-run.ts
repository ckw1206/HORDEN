/**
 * `app/dev/save-lab-run.ts` — the deterministic run driver behind the M8.1 save
 * lab (`14-testing.md` §8's reload scenario,
 * §15.5's M8 row). It drives the **real sim** to a **real frozen `RunResult`**
 * and nothing else: no DOM, no save service, no clock.
 *
 * **Why this exists instead of a hand-written payload.** `14` §15.5's M8 row
 * opens "settle a short run", and the dispatch for this mount states the rule
 * as *"do not fabricate a `RunResult`"*. A literal payload in this file would
 * be synthesised data (`AGENTS.md` §6) and would test the save service against
 * a document no simulation ever produced. So the lab runs `createSim` +
 * `stepSimulation` and reads the payload the **registered**
 * `RunTerminationSystem` (`sim/systems/run-termination-system`, order 1500)
 * builds into `sim.terminationScratch.result` on the tick `R-1.14`'s FSM enters
 * `RUN_RESULTS`. That is the same production path the real results step reads
 * (`12-save.md` §3.5, §8.1's T1 row: "`RUN_RESULTS` reached and `RunResult`
 * frozen").
 *
 * **How the run ends, stated plainly.** The dev lab's registry is empty
 * (`fixture-loader`'s `emptyContent()`; the shipped `content/` tree has no
 * registry to load: `src/content/index.ts` is `export {}` and `tests/harness`'s
 * `loadRealRegistry()` throws). The spawn drain realises enemies from the
 * `ENEMY_DEFS` catalogue regardless, and the starting kit kills some of them,
 * but nothing kills the player within {@link SAVE_LAB_TICKS}. The lab therefore
 * ends the run through `endRunManually` — `R-11.11(c)`, the pause menu's "Exit
 * run", a real production exit path — and the payload's `outcome` is
 * `abandoned` consequently. `essenceEarned` is the `R-9.3` Essence those kills
 * banked, and `totalKills` is the run's real kill tally; `damageDealt`
 * carries `KILLS_NOT_TALLIED`. Both are measured in `save-lab-run.test.ts`.
 *
 * **Determinism (`AGENTS.md` §4).** Fixed seed, fixed tick count, the shared
 * zero-input lab frame (`LAB_NEUTRAL_INPUT`), and `fixture-loader`'s manual
 * clock — the same headless-deterministic shape as `fight-lab`/`feel-harness`.
 * No `Date.now`, no wall clock, no `Math.random` on this path; two drives of
 * the same key produce a byte-identical payload, which is what lets the browser
 * spec re-deliver "the same run" after a reload and make `12-save.md` §11.3's
 * re-delivery case testable at all.
 *
 * **Two seeds, deliberately.** `a` and `b` are two *different* runs. `12` §11.1's
 * dedupe is keyed on `lastSettledRunId == runSeed` alone, so a test that only
 * ever re-delivers one seed cannot tell "the guard rejected a duplicate" from
 * "the settle path is dead" — the one-directional-test defect `AGENTS.md` §6
 * names. `a` is that duplicate arm; `b` is the arm that must credit.
 */

import { stepSimulation, type RunResult, type Sim } from "@/sim";
import { deliverLevelUpSelection } from "@/sim/progression";
import { endRunManually } from "@/sim/session";
import { LAB_NEUTRAL_INPUT } from "./feel-harness";
import { buildFixtureSim, type DevFixture } from "./fixture-loader";

/**
 * The creature both lab runs start as, and the key the guest settle names for
 * D8 (`12-save.md` §2.9.1's `characters[charId]`).
 *
 * **Why the caller names it.** `RunResult` carries no
 * creature id — `05` §6's payload fields name none, and 05 Deferred Q-5.O
 * records that "the
 * settle path cannot yet name which creature a run used, and D8's key needs
 * it". The lab is not the settle path: it *chose* the creature when it built
 * the run config, so it can name the key without inventing a `RunResult`
 * field. Widening the payload to carry one is `05`'s call, not this mount's.
 * `emberling` is the starter id the save module's own defaults already name
 * (`defaults.ts`'s `unlocks.ownedCreatureIds`, `STARTER_CREATURE_ID`).
 */
export const SAVE_LAB_CREATURE_ID = "emberling";

/**
 * The driven tick count. `R-1.16`'s `MIN_RUN_TICKS = 60` guards the `RUN_RESULTS` entry, so a
 * shorter drive could not end; 440 ticks is 7.3 s of run time, long enough that every
 * `RunResult` field the double-credit control keys on (`runTimeS`, `survivalSeconds`, `score`)
 * is measurably non-zero and run `a` has kills, and short enough that neither seed's run has
 * levelled up yet: a level-up freezes run time (`R-1.15`) and would make the two runs last
 * different times, which the rank-fold control depends on being equal. Measured in
 * `save-lab-run.test.ts`.
 */
export const SAVE_LAB_TICKS = 440;

/** The bounded wait for the registered termination system to build the payload. */
export const SAVE_LAB_END_WAIT_TICKS = 8;

/** Ticks spent answering level-ups on the way out; past this the run is refused as unendable. */
const SAVE_LAB_ANSWER_LIMIT_TICKS = 600;

/** The two lab run keys. `a` is the re-delivery arm, `b` the must-credit arm. */
export const SAVE_LAB_RUN_KEYS = ["a", "b"] as const;
export type SaveLabRunKey = (typeof SAVE_LAB_RUN_KEYS)[number];

/**
 * The two fixtures. Survival because `R-1.13` gives Survival a score and Classic
 * none (`run-result.ts`: "`score` is `0` in Classic") — a zero-score run would
 * make the `bestRunScore` fold and the double-credit control vacuous, the exact
 * "expected value coincides with the buggy value" trap `AGENTS.md` §6 records.
 * The seeds are non-zero (§11.1: `lastSettledRunId` of 0 means "nothing
 * settled yet", so a zero seed could false-positive the guard) and distinct.
 *
 * Seed `a` is `0x5ab10002` and `b` is `0x5ab10006`. Measured at {@link SAVE_LAB_TICKS}: `a`
 * kills five enemies and scores 123, `b` kills three and scores 103, and both last the same
 * 7.35 s, so `R-1.13`'s time term is equal and it is the kills' tier score that puts `a`
 * strictly ahead of `b` in both kills and score — the separation the rank-fold control needs
 * so that `b` folds into `a`'s rank unchanged. The drive stops at 440 ticks because `a`
 * levels up at about tick 460 and a level-up freezes run time (`R-1.15`): driven longer,
 * the two runs would last different times. Pinned in `save-lab-run.test.ts`.
 */
export const SAVE_LAB_FIXTURES: Readonly<Record<SaveLabRunKey, DevFixture>> = Object.freeze({
  a: Object.freeze({
    name: "save-lab-a",
    runSeed: 0x5ab1_0002 as number,
    mode: "survival",
    difficulty: "Normal",
    creatureId: SAVE_LAB_CREATURE_ID,
  }),
  b: Object.freeze({
    name: "save-lab-b",
    runSeed: 0x5ab1_0006 as number,
    mode: "survival",
    difficulty: "Normal",
    creatureId: SAVE_LAB_CREATURE_ID,
  }),
});

/** One driven run: the frozen payload and the facts of how it was produced. */
export interface SaveLabRun {
  readonly key: SaveLabRunKey;
  /** The fixture the run was built from (seed, mode, creature). */
  readonly fixture: DevFixture;
  /** The payload the registered termination system built. Frozen by `buildRunResult`. */
  readonly result: RunResult;
  /** Ticks driven before the exit was requested, plus the ticks it took to end. */
  readonly ticksDriven: number;
  /** The phase read after the payload appeared — `"RUN_RESULTS"` by contract. */
  readonly phase: string;
}

/**
 * Shape check for the payload handed back through `TerminationScratch`, whose
 * `result` field is `unknown` (`TResult` defaults to `unknown` on the scratch
 * type). The check names the fields this mount reads, so a payload from a
 * different builder fails loudly here instead of writing the wrong bytes.
 */
function isRunResult(value: unknown): value is RunResult {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate["runSeed"] === "number" &&
    typeof candidate["runTimeS"] === "number" &&
    typeof candidate["survivalSeconds"] === "number" &&
    typeof candidate["score"] === "number" &&
    typeof candidate["essenceEarned"] === "number" &&
    typeof candidate["outcome"] === "string" &&
    typeof candidate["mode"] === "string"
  );
}

/**
 * Drive the real sim for `ticks`, exit the run through `R-11.11(c)`'s manual
 * exit, and return the `RunResult` the registered termination system built.
 *
 * @throws Error when the payload never appears inside
 * {@link SAVE_LAB_END_WAIT_LIMIT_TICKS} ticks, or arrives with the wrong shape. A
 * silent `null` here would hand the caller a run that never ended, and a save
 * written against it would be a fabricated durable record.
 */
export function driveSaveLabRun(key: SaveLabRunKey, ticks: number = SAVE_LAB_TICKS): SaveLabRun {
  const fixture = SAVE_LAB_FIXTURES[key];
  const { sim } = buildFixtureSim(fixture);
  let driven = 0;

  stepSimulation(sim, ticks, LAB_NEUTRAL_INPUT);
  driven += ticks;

  // `R-11.11(c)` — the manual exit latches on the scratch; the registered
  // `RunTerminationSystem` (order 1500, phase mask RUN_ACTIVE/BOSS_INTRO/PAUSED)
  // is what turns the latch into the FSM transition and the frozen payload.
  endRunManually(sim.terminationScratch);
  let result: unknown = sim.terminationScratch.result;
  let waited = 0;
  let answering = 0;
  while (result === null && waited < SAVE_LAB_END_WAIT_TICKS) {
    // A run that levelled up waits in `LEVEL_UP` (`R-9.8`), where the termination system does
    // not run. The lab answers the open screen with `R-9.10`'s skip, as a player could; those
    // ticks do not count against the wait for the payload, and are bounded on their own.
    if (sim.world.progression.levelUpState === "LU_PRESENT") {
      if (answering >= SAVE_LAB_ANSWER_LIMIT_TICKS) break;
      answering += 1;
      deliverLevelUpSelection(sim.world.progression, { kind: "skip" });
    } else {
      waited += 1;
    }
    stepSimulation(sim, 1, LAB_NEUTRAL_INPUT);
    driven += 1;
    result = sim.terminationScratch.result;
  }

  if (!isRunResult(result)) {
    throw new Error(
      `save-lab: the run never produced a RunResult (key "${key}", ${driven} ticks driven, ` +
        `phase "${sim.world.run.phase}"). The registered RunTerminationSystem builds the ` +
        "payload on the tick R-1.14's FSM enters RUN_RESULTS; a null payload here means the " +
        "run did not end, and the lab refuses to settle a run that never ended.",
    );
  }

  return Object.freeze({
    key,
    fixture,
    result,
    ticksDriven: driven,
    phase: sim.world.run.phase,
  });
}

/**
 * The lab's own determinism probe: two drives of the same key, serialised. Used
 * by `save-lab-run.test.ts` and by the browser spec to state — on measured
 * values, not on the sim's reputation — that a re-delivered run after a reload
 * is the *same* run.
 */
export function driveSaveLabRunTwiceIdentically(key: SaveLabRunKey): {
  readonly json: string;
  readonly identical: boolean;
} {
  const first = JSON.stringify(driveSaveLabRun(key).result);
  const second = JSON.stringify(driveSaveLabRun(key).result);
  return { json: first, identical: first === second };
}

/** The `Sim` type is re-exported for the mount's own signatures (L6 may name it). */
export type { Sim as SaveLabSim };
