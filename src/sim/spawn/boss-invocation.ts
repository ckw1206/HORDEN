/**
 * `sim/spawn/boss-invocation` — **which boss a live run must start, and when**
 * (`R-1.8`, `R-13.6`, M4-handoff §5.2's *"no spawn-drain"* seam; B2's other half).
 *
 * **The defect this closes.** `startBossEncounter` (`sim/boss/boss-system.ts:302`)
 * had exactly one caller in the tree — `src/app/dev/fight-lab.ts:366`, a **dev
 * lab**. `src/sim/spawn`'s director filled its request buffer and nothing consumed
 * it; `bossEncountersFor(world)` therefore returned `[]` forever, and every
 * consumer of that read was inert: `stage-system`'s `gateBossDefeated` could never
 * be true, `run.outcome`'s only writer (`stage-system.ts:511`) was unreachable,
 * and an M5 Classic run stalled in `GATE_ENCOUNTER` with nothing to fight.
 *
 * **What this module owns: the *decision*, not the call.** It answers "does this
 * tick start an encounter, and which boss?" as a pure predicate over two authored
 * facts and two machine states — so the decision is unit-testable with no world,
 * and the system that acts on it stays a thin driver (the same split
 * `sim/spawn/difficulty` and `sim/boss/boss-fsm` already use).
 *
 * **The two triggers, both keyed relations, neither a branch on an id.**
 *
 * | Region kind | Trigger | Rule |
 * |---|---|---|
 * | `wave_gate` (region 2) | the machine has entered `GATE_ENCOUNTER` | `R-1.8`: the Guardian is the gate, and `07` §8.1 enters `GATE_ENCOUNTER` when the waves complete |
 * | `final_boss` (region 3) | the machine has entered `GATE_ENCOUNTER` | `R-13.6`: the final boss triggers once the region-3 arena is loaded **and** the player has passed `BOSS_TRIGGER_RADIUS_M` from `playerStart` |
 *
 * Both cases read the **same** machine state, because `07` §8.2 collapses them:
 * `stage-system`'s `stepFinalRegion` performs `R-13.6`'s conjunction (arena loaded
 * **and** radius passed, via `tickFinalGate`) and moves the machine to
 * `GATE_ENCOUNTER` on exactly the tick both hold. So this module does not
 * re-derive the radius test: doing so would be a **second** declaration of
 * `R-13.6`'s conjunction, and the two could disagree. It reads the one state the
 * gate produces, and `KIND_HAS_GATE` (`sim/stage/stage-fsm`) says which region
 * kinds have a gate at all (`R-1.8`).
 *
 * **Which boss.** `BossDef.isFinal` is the catalogue's own statement of the
 * Guardian/final split (`06` §9.1: *"a field rather than a branch on `id`"*), so
 * the lookup is by that field — the same relation `stage-system`'s
 * `GATE_BOSS_BY_KIND` composes, and it names no boss id here either.
 *
 * **Idempotence.** The predicate is "the machine is in `GATE_ENCOUNTER`", which
 * stays true for the whole fight. A caller that started an encounter on every
 * such tick would bind a second encounter each tick. The *caller* therefore
 * guards on the store ({@link bossAlreadyLive}) — the store is the one truth
 * about whether an encounter exists, so the guard cannot drift from it.
 *
 * **Determinism (`AGENTS.md` §4).** Every input is an authored record field or an
 * integer from the stage machine. No RNG, no clock, no iteration order.
 */

import type { BossDef } from "@/content/bosses";
import { BOSS_DEFS } from "@/content/bosses";
import type { RegionKind } from "@/content/maps/verdant_wilds";
import type { StageFsm } from "@/sim/stage";

/**
 * `R-1.8` / `07` §8.1 — whether the machine is in the state a gate encounter runs
 * in.
 *
 * `GATE_ENCOUNTER` is the single state both gates produce: a `wave_gate` region
 * enters it at `REGION_COMPLETE`'s exit, and a `final_boss` region enters it when
 * `R-13.6`'s conjunction fires. Reading one state rather than testing two
 * different conditions here is what keeps this module from becoming a second
 * declaration of either rule.
 */
export function atGateEncounter(fsm: StageFsm): boolean {
  return fsm.state === "GATE_ENCOUNTER";
}

/**
 * `R-1.8` — the gate boss a region kind runs, or `undefined` when the kind runs
 * no gate (region 1's `wave`).
 *
 * A **keyed lookup** over {@link RegionKind} composed with the catalogue's
 * `isFinal` field, mirroring `stage-system`'s `GATE_BOSS_BY_KIND` (which it must
 * agree with, since that is the function deciding whether the gate was cleared).
 * It names no region id and no boss id (`10` §9 NS-1).
 */
const GATE_BOSS_BY_KIND: Readonly<Record<RegionKind, BossDef | undefined>> = {
  wave: undefined,
  wave_gate: BOSS_DEFS.find((def) => !def.isFinal),
  final_boss: BOSS_DEFS.find((def) => def.isFinal),
};

/** `R-1.8` — the gate boss for a region kind (see {@link GATE_BOSS_BY_KIND}). */
export function gateBossForKind(kind: RegionKind): BossDef | undefined {
  return GATE_BOSS_BY_KIND[kind];
}

/**
 * The boss a live run must start this tick, or `undefined` when none is due.
 *
 * The decision is the conjunction of three already-decided facts:
 * 1. the machine is in `GATE_ENCOUNTER` (`07` §8.1/§8.2 — the gate fired);
 * 2. the region kind has a gate (`R-1.8` — `KIND_HAS_GATE`, read as
 *    {@link gateBossForKind} returning a record); and
 * 3. no encounter is live for it yet (`R-1.8`: one gate, one encounter).
 *
 * Condition 3 is passed in as a boolean rather than read from the store here, so
 * this predicate stays pure and a test can drive all four combinations of
 * (at gate) × (encounter live) with no world at all.
 *
 * @param fsm the stage machine (`07` §8).
 * @param kind the current region's `RegionKind`.
 * @param encounterLive whether the world's `Boss` store already holds this
 *   region's gate encounter.
 */
export function bossToStart(
  fsm: StageFsm,
  kind: RegionKind,
  encounterLive: boolean,
): BossDef | undefined {
  if (encounterLive) return undefined;
  if (!atGateEncounter(fsm)) return undefined;
  return gateBossForKind(kind);
}

/**
 * `R-12.11` — the difficulty scalar `D` an encounter starts at.
 *
 * **`sim/spawn/difficulty` owns `D`** (`R-11.5`), and `R-13.3` forbids a second
 * per-region multiplier. `startBossEncounter` takes `D` as an argument for
 * exactly this reason (`boss-system.ts:295`: *"`D` is an argument rather than
 * computed here"*), so the caller must supply the director's own number rather
 * than inventing one.
 *
 * This module therefore does **not** compute `D`; the system passes the value
 * `sim/spawn/difficulty` already produces for the tick. This function exists only
 * to state that contract in one place, so the boss path cannot quietly grow a
 * second difficulty formula.
 */
export function bossDifficultyFrom(difficultyScalar: number): number {
  return difficultyScalar;
}
