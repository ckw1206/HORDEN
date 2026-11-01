/**
 * `sim/lifecycle` — the **shared entity-lifecycle tick constants**, declared once
 * at a layer both `sim/combat` and `sim/boss` can import downward.
 *
 * **Why this module exists (`AGENTS.md` §3, `10` §5 IR-8).** `R-7.6`'s death
 * window is a single number owned by the rulebook, and two sibling subtrees need
 * it: `sim/combat/health` (the `DYING` clock on the health row) and `sim/boss`
 * (the final boss's death sequence, `boss-fsm`'s `deathTicksLeft`). The constant
 * was declared in `sim/combat/health.ts`, so `boss-fsm` imported it through the
 * `@/sim/combat` barrel — and because `sim/combat/component-stores` constructs
 * the `Boss` store, that produced a genuine cycle:
 *
 * ```
 * sim/combat/index.ts → component-stores.ts → boss-store.ts
 *   → boss-encounter.ts → boss-fsm.ts → sim/combat/index.ts     ← IR-8 cycle
 * ```
 *
 * An earlier revision of `component-stores.ts` asserted in a comment that
 * *"`sim/boss` never imports this module — so it creates no cycle."* **That
 * assertion was false**, and nothing checked it: the comment was a claim about
 * the import graph written by hand, in a file that does not own the import graph.
 * The cycle test found it. This module is the boundary fix (`AGENTS.md` §3: *"fix
 * the boundary, not the call sites"*) — the constant moves **down** to a module
 * neither subtree owns, so both import it and the edge that closed the cycle
 * disappears.
 *
 * **Ownership.** `R-7.6` owns the value `0.4`; this module is the single
 * declaration site for its tick form, as `01-core-rules.md` §"constants" row
 * requires. `sim/combat` re-exports both names from this module, so every
 * existing consumer keeps its import path and no number is restated.
 */

import { secondsToTicks } from "@/core/time";

/** `R-7.6`: `DEATH_DURATION_S = 0.4` s — the `DYING` window. */
export const DEATH_DURATION_S = 0.4;

/** `R-7.6`: the `DYING` window in whole ticks (`DEATH_DURATION_S × TICK_RATE`, 24 at 60 Hz). */
export const DEATH_DURATION_TICKS = secondsToTicks(DEATH_DURATION_S);
