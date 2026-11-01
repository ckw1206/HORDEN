/**
 * `sim/systems/run-timer` — the registered `RunTimer` (`02` §5.3 row 2, §5.4;
 * `10-modules.md` §3.2's `sim/systems/run-timer` row, §4.7's resolution **C3**:
 * *"Canonical `sim/systems/run-timer.ts` (it is a registered system)"*).
 *
 * One `SystemDef` whose body advances `world.run.runTimeS` under `R-1.15`'s
 * predicate. `10` §3.2 gives this module exactly one public export, `RunTimer`,
 * and it is the `SystemDef` — the `SystemDef.id` string is `"RunTimer"` and the
 * symbol is the descriptor, exactly as `SpawnSystem`/`DamageSystem` name theirs.
 *
 * ## Why this file exists (M5 T7)
 *
 * `02` §5.3 and `R-14.3` both list `RunTimer` as a system with its own order rank
 * (rank 2) and its own phase row, and `10` §3.2 gives it a module row — but it was
 * never registered, and the timer instead advanced **inline** in `sim/step.ts`,
 * outside the registry. That is the `R-1.15` predicate with **two writers**
 * (`step.ts` and `sim/session/session-fsm.ts`), which is the same
 * two-sources-of-truth defect class `AGENTS.md` §1 names. Registering the system
 * and deleting the inline advance leaves the predicate one implementation
 * (`sim/systems/system-def.ts`'s `runTimerAdvances`) and one production caller
 * (this system), reached the sanctioned way: through `REGISTRY.run`.
 *
 * ## Order
 *
 * `RunTimer` is `02` §5.3 **rank 2** — the earliest registered rank, ahead of
 * every gameplay row. The rule it implements, `R-1.15`, is a *time basis*: every
 * consumer of `runTimeS` in a tick (the `R-11.5` spawn scaling read by
 * `SpawnSystem`, the `R-12.7` enrage clock read by `BossSystem`) resolves against
 * the value of the tick it is running in, and `02` §5.3's ordering rationale is
 * that *"effects resolve after their causes within a single tick"*. Advancing the
 * clock first is what keeps that true for a same-tick reader.
 *
 * **The key is `50`, not `100`.** `ORDER_GAP` is the scheme's spacing, not a
 * required key value (`02` §5.2: *"keys are spaced by 100 so a new system can be
 * inserted between two existing ones"*), and the arithmetic forces an off-gap
 * key here: the lowest occupied key is `EnemyAISystem`'s `200`, so a key of `100`
 * would be legal but would leave **no** room for the several `02` §5.3 rows that
 * must sit at ranks 1–4 (Input, RunTimer, PlayerMovement, EnemyAI) and are still
 * unlanded. `50` sits strictly below `200` (so RunTimer runs first, which is
 * what rank 2 requires) and leaves 50..150 free for the rows above it. `50` is
 * divisible by `ORDER_GAP / 2` and collides with none of the fourteen occupied
 * keys. The integer is a design-doc gap: no document names one, so it is
 * recorded in `02` §5.3 in the same change (`AGENTS.md` §8).
 *
 * **This placement changes no golden tape, and the reason is measured.** Before
 * this change `step.ts` advanced `runTimeS` **before** `REGISTRY.run`, so every
 * system already observed the current tick's value. Folding the advance back into
 * the registry at rank 2 preserves that exactly — every existing reader keeps
 * reading the same number, and the `R-16.5` digest is unchanged.
 *
 * ## Phase
 *
 * `R-14.3`'s row is `tick` in `RUN_ACTIVE` and `BOSS_INTRO`, `frozen` in
 * `LEVEL_UP`, `PAUSED`, `REGION_TRANSITION` and `RUN_RESULTS`. `BOOTSTRAP` has no
 * column in that matrix, so — like every other registered system — this mask does
 * **not** set its bit.
 *
 * ## The gate is the predicate, not the mask
 *
 * The body calls {@link runTimerAdvances} rather than relying on the mask alone.
 * The two are deliberately redundant: the mask is the scheduler's gate (`R-14.3`)
 * and the predicate is `R-1.15`'s own predicate, which
 * `tests/unit/session/session-fsm.test.ts` holds in agreement with
 * `sim/session`'s statement of the same rule. A mask typo would otherwise be
 * invisible at runtime — the system simply would not run — whereas calling the
 * predicate makes the rule the body's own decision, and the phase-mask test
 * asserts the mask independently.
 *
 * ## Determinism (`AGENTS.md` §4)
 *
 * Time enters as the tick count, converted by `R-1.1`'s `1/60` step. There is no
 * wall clock, no `Date.now`, no `performance.now()`. The accumulation is
 * `ticks × 1/60` recomputed from an integer rather than repeated float addition,
 * for the reason `sim/session/session-fsm.ts`'s `RunTimer` class documents:
 * repeated `+= 1/60` drifts, and `R-16.5` folds `runTimeS`, so a drift would make
 * two same-seed runs disagree.
 *
 * ## One declaration of the `R-1.15` step
 *
 * `SECONDS_PER_TICK` is declared here, in the file that owns the write. It is the
 * same expression `sim/session/session-fsm.ts` declares for its own `RunTimer`
 * class; the two are the rule's two implementations of one number `R-1.1` fixes
 * (`TICKS_PER_SECOND`), and neither restates the constant itself.
 */

import { TICKS_PER_SECOND } from "@/core/time";
import type { Sim } from "../bootstrap";
import { phaseMask, runTimerAdvances, type SystemDef } from "./system-def";

/** The seconds-per-tick step `runTimeS` advances by (`R-1.1`, `R-1.15`). */
const SECONDS_PER_TICK = 1 / TICKS_PER_SECOND;

/**
 * Whole ticks `runTimeS` has accumulated, kept beside it so the seconds value is
 * always `ticks × 1/60` and never a running float sum.
 *
 * **Why a module-level counter is safe here.** It is *not* gameplay state and it
 * is *not* hashed — `WORLD_FIELD_PLACEMENT` folds `world.run.runTimeS`, which is
 * the authoritative value. This counter is a **write-side accumulator** whose
 * only job is to keep that value drift-free, and it is re-derived from the world
 * on every tick, so it cannot diverge from the world it describes: {@link
 * runElapsedTicks} recomputes it whenever the world's `runTimeS` is not the value
 * this counter last produced (a fresh run, a hand-injected test value, or a
 * second sim in the same process — `02` §2.3). Nothing reads it except the next
 * tick's own write.
 */
let elapsedTicks = 0;
let lastWrittenSeconds = 0;

/**
 * The drift-free tick count for `world.run.runTimeS`, re-derived from the world
 * whenever the two disagree.
 *
 * The re-derivation is `round(runTimeS × 60)`, which is exact for every value this
 * system wrote (it wrote `ticks / 60`) and is the honest best-effort value for one
 * it did not: a hand-injected `runTimeS` (a test, a debug harness) resynchronises
 * the accumulator rather than being silently overwritten with a stale count.
 */
function runElapsedTicks(runTimeS: number): number {
  if (runTimeS !== lastWrittenSeconds) {
    elapsedTicks = Math.round(runTimeS * TICKS_PER_SECOND);
  }
  return elapsedTicks;
}

/**
 * The `RunTimer` descriptor (`02` §5.1/§5.3 row 2). Its `run` advances
 * `runTimeS` by one whole tick when `R-1.15` allows it.
 */
export const RunTimer: SystemDef = {
  id: "RunTimer",
  // `02` §5.3 rank 2 — strictly below every gameplay row (the lowest occupied key
  // is 200), so the tick's clock is advanced before anything reads it.
  order: 50,
  phaseMask: phaseMask("RUN_ACTIVE", "BOSS_INTRO"), // R-14.3 / R-1.15
  needsRender: false,
  run(sim: Sim): void {
    const phase = sim.world.run.phase;

    // `R-1.15`: `runTimeS` accumulates only in `RUN_ACTIVE` and `BOSS_INTRO`, and
    // the predicate that owns that rule is `sim/systems/system-def`'s.
    if (!runTimerAdvances(phase)) {
      // The clock is frozen, but the accumulator must still resynchronise if the
      // world's value moved by another route — otherwise a later live tick would
      // resume from a count that no longer describes the world.
      runElapsedTicks(sim.world.run.runTimeS);
      return;
    }

    const ticks = runElapsedTicks(sim.world.run.runTimeS) + 1;
    const seconds = ticks * SECONDS_PER_TICK;

    elapsedTicks = ticks;
    lastWrittenSeconds = seconds;
    sim.world.run.runTimeS = seconds;
  },
};
