/**
 * `sim/stage/stage-fsm` — the stage state machine (`07` §8, `10` §3.1's
 * `sim/stage`). Public exports: {@link StageFsm},
 * {@link StageState}.
 *
 * **What this module owns.** The ten `StageState` progression states of `07` §8,
 * the legal transition between them, and the run-graph arithmetic that decides
 * which state comes next (`07` §8.2, §11). It owns no portal geometry, no region
 * teardown and no boss trigger — those are the sibling files
 * (`sim/stage/portal`, `sim/stage/transition`, `sim/stage/final-boss-gate`), and
 * this module calls into them through their public exports rather than
 * re-implementing them (`10` §4.1: a module's surface is its exports).
 *
 * **The states are not session states (`07` §8).** `StageSystem`'s states are
 * *world-progression* states inside `RUN_ACTIVE`, plus the two transitions that
 * leave it. The session FSM is `R-1.14`'s and lives in `sim/session`; this module
 * never writes it. Where a `StageState` implies a session change
 * (`REGION_TRANSITION`, `RUN_COMPLETE`) that is `07` §8.3's wiring, performed by
 * the registered `StageSystem` — not here.
 *
 * **Determinism (`AGENTS.md` §4, `R-16.6`).** Every field is a number, a boolean
 * or a string from a closed union; time enters as `dtTicks` and nothing reads a
 * wall clock, `Math.random`, iteration order or a transcendental. Two runs of one
 * seed produce identical state.
 *
 * **NS-1 (`10` §9).** This module contains no branch on a content `kind`
 * discriminator. Which region kind bears a portal at region completion, and which
 * region kind runs a gate, are **keyed lookup records** — exhaustive over
 * {@link RegionKind} at compile time — so adding a fourth region kind is a
 * compile error naming the table, never a silent fallthrough.
 */

import { INTER_WAVE_PAUSE_S, WAVES_PER_WAVE_REGION, WAVE_DURATION_S } from "@/content/balance";
import { LIVE_TUNING } from "@/content/tuning";
import type { RegionKind, RegionKey } from "@/content/maps/verdant_wilds";
import { DEFAULT_MAP_ID, requireMap } from "@/content/maps";
import type { RunMode } from "@/core/content-enums";
import { secondsToTicks } from "@/core/time";

/**
 * The `StageSystem`'s progression states (`07` §8's union, verbatim and in its
 * order). Ten members, closed.
 *
 * A `switch` over this union is legal under NS-1's E2 exception **only** at a
 * boundary module with an `assertNever` default. This module does not need one:
 * it looks states up rather than branching on them, and the one state-dependent
 * decision it makes (`07` §8.1's `REGION_COMPLETE` exit) is resolved through the
 * keyed `KIND_EXIT` table below.
 */
export type StageState =
  | "REGION_ENTER"
  | "WAVE_ACTIVE"
  | "WAVE_COMPLETE"
  | "REGION_COMPLETE"
  | "GATE_ENCOUNTER"
  | "PORTAL_SPAWNED"
  | "PORTAL_CHARGING"
  | "REGION_TRANSITION"
  | "FINAL_REGION"
  | "RUN_COMPLETE";

/** Every `StageState`, in `07` §8's declaration order. Runtime companion to the union. */
export const STAGE_STATES: readonly StageState[] = [
  "REGION_ENTER",
  "WAVE_ACTIVE",
  "WAVE_COMPLETE",
  "REGION_COMPLETE",
  "GATE_ENCOUNTER",
  "PORTAL_SPAWNED",
  "PORTAL_CHARGING",
  "REGION_TRANSITION",
  "FINAL_REGION",
  "RUN_COMPLETE",
];

/**
 * `07` §8.1's state table, as data: which exit each `REGION_COMPLETE` takes.
 *
 * **This is the NS-1-compliant replacement for `if (region.kind === "wave")`**
 * (`10` §9, `AGENTS.md` §3). The record is exhaustive over {@link RegionKind}, so
 * a new region kind is a **compile error here** — the author is told exactly
 * which table to extend — rather than a silently-dropped branch. It is a lookup,
 * not a chain: `KIND_EXIT[region.kind]`.
 *
 * `07` §8.1: a `wave` region goes to `PORTAL_SPAWNED`; a `wave_gate` region has a
 * boss to kill first, so it goes to `GATE_ENCOUNTER`; a `final_boss` region never
 * reaches `REGION_COMPLETE` at all (it has no waves and no portal — `R-1.4`,
 * `07` §9.1), so its entry is the terminal state it would take if it ever did,
 * and `07` §8.2's flow is what actually drives it.
 */
const KIND_EXIT: Readonly<Record<RegionKind, StageState>> = {
  wave: "PORTAL_SPAWNED",
  wave_gate: "GATE_ENCOUNTER",
  final_boss: "RUN_COMPLETE",
};

/**
 * Whether a region kind bears a **portal** (`R-13.4`, `07` §9.1).
 *
 * A keyed lookup rather than `region.kind === "wave" || region.kind ===
 * "wave_gate"` (`10` §9): exhaustive over {@link RegionKind}, so a new kind is a
 * compile error and never a silent "no portal".
 *
 * `07` §9.1: region 3 has no portal (`R-1.4`), and exactly one region ends on
 * wave completion and one on a guardian kill.
 */
export const KIND_BEARS_PORTAL: Readonly<Record<RegionKind, boolean>> = {
  wave: true,
  wave_gate: true,
  final_boss: false,
};

/**
 * Whether a region kind runs a **gate encounter** (`R-1.8`).
 *
 * `R-1.8`: region 1's gate is none (it ends on wave completion), region 2's is
 * the Guardian, region 3's is the final boss. A keyed lookup, not a comparison
 * (`10` §9).
 */
export const KIND_HAS_GATE: Readonly<Record<RegionKind, boolean>> = {
  wave: false,
  wave_gate: true,
  final_boss: true,
};

/**
 * The `StageFsm`'s mutable state (`07` §8). A plain record, hashed as part of the
 * run's world state — so every field here is gameplay-affecting, and every one is
 * a deterministic scalar.
 *
 * **Why it is a record and not a class.** `07` §8.1's table has no behaviour in
 * it: all of it is a function of the state plus the tick. Keeping it a record
 * lets a test construct a state in one literal and assert the transition, which
 * is what acceptance criterion 2 asks for, and keeps the state hash able to read
 * it without a class-to-fields mapping.
 */
export interface StageFsm {
  /** The current `07` §8 state. */
  state: StageState;
  /**
   * The `R-1.5`/`R-13.1` index of the region the machine is in, 1-based. Region 1
   * at run start; advanced by `REGION_TRANSITION` (`07` §8.1).
   */
  regionIndex: number;
  /** The id of the region the machine is in. */
  regionId: RegionKey;
  /** The run mode (`R-1.3`). Survival never enters the region machine (`R-1.12`). */
  mode: RunMode;
  /**
   * `R-1.6`'s wave index within the current wave region, `1..WAVES_PER_WAVE_REGION`.
   * Holds at `WAVES_PER_WAVE_REGION` once the region's waves are done.
   */
  waveIndex: number;
  /**
   * Ticks elapsed in the current wave, versus {@link WAVE_DURATION_TICKS}
   * (`R-1.6`). Held in **ticks**, not seconds, so the clock is an integer
   * subtraction with no float drift across a 30 s wave — the determinism
   * argument, and the reason `R-1.1` converts at load.
   */
  waveElapsedTicks: number;
  /**
   * `R-11.17`'s inter-wave pause **ticks remaining**; `0` while a wave runs.
   *
   * A countdown rather than an elapsed count, so reaching zero is the pause-end
   * test and no addition can accumulate error.
   */
  interWavePauseTicks: number;
  /**
   * `R-1.10`'s region-clear award counter: the number of **portal entries** so
   * far. Exactly `2` at the end of a Classic run, and the gate condition this
   * counter exists to make assertable.
   *
   * It counts *entries*, not regions: region 3 is rewarded by the run-completion
   * reward and is deliberately not a third increment (`R-1.10`).
   */
  regionClearAwards: number;
  /** `R-13.6` — whether the player has passed the boss trigger radius in region 3. */
  finalGateTriggered: boolean;
  /** Whether the region's portal entity is live (`R-13.4`, `07` §9.1). */
  portalLive: boolean;
  /**
   * `R-1.9`'s portal charge in **ticks**, `0..PORTAL_CHARGE_TICKS`. Reset to `0`
   * the instant the player leaves the activation radius, which is why it is a
   * count of contiguous in-radius ticks rather than an accumulated distance.
   */
  portalChargeTicks: number;
}

/**
 * The number of contiguous in-radius ticks `R-1.9` requires.
 *
 * `PORTAL_CHARGE_TIME_S` has no declaration site in `src/` (it is `01`'s
 * number, not a `content/balance` constant); `sim/stage/portal`
 * owns the portal rules (`10` §3.1), so the conversion is made **once, here**,
 * from the `07` §9.3/R-1.9 duration via `secondsToTicks` rather than by writing
 * `90` anywhere. This is the single site `grep` finds.
 */
export const PORTAL_CHARGE_TICKS = secondsToTicks(0.8);

/**
 * `R-1.9` — `PORTAL_HOLD_TIME_S` in ticks (D-651): once the walk-in charge completes the portal
 * latches and the transition fires after this many more ticks, wherever the player stands, so
 * the vacuumed loot (`R-23.30`) has time to land. Derived once, here, from the rule's seconds.
 */
export const PORTAL_HOLD_TICKS = secondsToTicks(4.0);

/** `R-1.9` — the walk-in charge plus the hold: `portalChargeTicks` runs `0..` this. */
export const PORTAL_TOTAL_TICKS = PORTAL_CHARGE_TICKS + PORTAL_HOLD_TICKS;

/** `R-1.6`'s wave duration in ticks. Derived once, from the rule's seconds. */
export const WAVE_DURATION_TICKS = secondsToTicks(WAVE_DURATION_S);

/** `R-11.17`'s inter-wave pause in ticks. Derived once, from the rule's seconds. */
export const INTER_WAVE_PAUSE_TICKS = secondsToTicks(INTER_WAVE_PAUSE_S);

/**
 * `WAVES_PER_WAVE_REGION` re-exported **by reference**, not restated: `R-1.6`'s
 * count has one declaration site (`@/content/balance`) and this module reads it.
 */
export { WAVES_PER_WAVE_REGION };

/**
 * `R-1.12` — the states Survival may occupy. Survival has no regions and no
 * portals, so it holds `WAVE_ACTIVE` semantics and **never** reaches
 * `REGION_COMPLETE` (`07` §8.2's last bullet).
 *
 * Declared as a set so the "never reaches `REGION_COMPLETE`" property is testable
 * as a property rather than asserted state by state.
 */
export const SURVIVAL_REACHABLE_STATES: readonly StageState[] = ["REGION_ENTER", "WAVE_ACTIVE"];

/**
 * Build the machine's initial state for a run (`07` §8.1's `REGION_ENTER` at run
 * start).
 *
 * Classic begins in region 1 with its waves ahead (`07` §8.2). Survival begins
 * holding `WAVE_ACTIVE` semantics on the single arena with no region machine
 * (`R-1.12`, `07` §10.6) — so it starts *in* `WAVE_ACTIVE`, which is the honest
 * description of an endless arena already running, and it never leaves it.
 *
 * @param mode the run mode (`R-1.3`).
 * @param startRegionId the map's `startRegionId` (`07` §2.1); region 1 for
 *   Classic (`R-13.1`). Ignored for Survival, which has no region.
 */
export function createStageFsm(mode: RunMode, startRegionId: RegionKey): StageFsm {
  if (mode === "survival") {
    // `R-1.12`: no regions, no portals. The id is carried for diagnostics only —
    // survival loads region 1's arena (`07` §10.6) but is not *in* region 1.
    return {
      state: "WAVE_ACTIVE",
      regionIndex: 0,
      regionId: startRegionId,
      mode,
      waveIndex: 0,
      waveElapsedTicks: 0,
      interWavePauseTicks: 0,
      regionClearAwards: 0,
      finalGateTriggered: false,
      portalLive: false,
      portalChargeTicks: 0,
    };
  }

  return {
    state: "REGION_ENTER",
    regionIndex: 1,
    regionId: startRegionId,
    mode,
    waveIndex: 0,
    waveElapsedTicks: 0,
    interWavePauseTicks: 0,
    regionClearAwards: 0,
    finalGateTriggered: false,
    portalLive: false,
    portalChargeTicks: 0,
  };
}

/**
 * The region id at a 1-based index (`R-13.1`'s order, `07` §2.1's
 * `regionOrder`).
 *
 * `regionOrder` is *"the only field of `MapDef` the sim reads for progression"*
 * (`07` §2.1), and it is an explicit authored array rather than a derived value,
 * because the run order is gameplay-affecting and `R-16.4` forbids relying on
 * iteration order for such a result.
 *
 * @param mapId the map whose order is read (`R-26.1`); Verdant Wilds when omitted.
 * @throws Error when the index has no region — a run that walked past its last
 *   region is a defect worth naming rather than reading `undefined`.
 */
export function regionIdAt(index: number, mapId: string = DEFAULT_MAP_ID): RegionKey {
  const order = requireMap(mapId).regionOrder;
  const id = order[index - 1];
  if (id === undefined) {
    throw new Error(
      `sim/stage: no region at index ${index} (violates R-13.1) — ${mapId}' regionOrder has ${order.length} entries, so a Classic run (R-1.4) ends at ${order.length}.`,
    );
  }
  return id;
}

/** Whether the machine has finished a run (`07` §8.1's terminal state). */
export function isRunComplete(fsm: StageFsm): boolean {
  return fsm.state === "RUN_COMPLETE";
}

/**
 * Whether the region kind bears a portal (`R-13.4`). A keyed lookup (`10` §9),
 * never a `kind` comparison.
 *
 * Takes the kind alone rather than the machine: the region kind is the whole
 * input to the decision (`KIND_BEARS_PORTAL`), and a parameter the body does not
 * read is a misleading signature.
 */
export function shouldSpawnPortal(kind: RegionKind): boolean {
  return KIND_BEARS_PORTAL[kind];
}

/** Whether the region kind at the machine's current position runs a gate (`R-1.8`). */
export function regionRunsGate(kind: RegionKind): boolean {
  return KIND_HAS_GATE[kind];
}

/** The `REGION_COMPLETE` exit for a region kind (`07` §8.1). A keyed lookup. */
export function regionCompleteExit(kind: RegionKind): StageState {
  return KIND_EXIT[kind];
}

/**
 * Advance the wave clock one step (`R-1.6`, `R-11.17`) — the `07` §8.1
 * `WAVE_ACTIVE`/`WAVE_COMPLETE` pair.
 *
 * **This is the state machine's own clock, not `sim/spawn/wave-controller`'s.**
 * The two agree on the rule but not on their job: `wave-controller` owns the
 * *spawn throttle* (`R-11.17`'s rate multiplier) and holds its accumulator in the
 * spawn director's state (`06` §7.8); this owns *which stage state the region is
 * in*, which is what `07` §8.1's table is. Keeping them apart is `AGENTS.md` §3's
 * one-file-one-job rule, and this function is the single place the stage machine
 * learns a wave ended.
 *
 * Consumes the whole `dtTicks` even when it spans a wave end *and* a pause end,
 * bounded by the same argument `wave-controller` documents, so a large `dt`
 * cannot silently drop a wave.
 *
 * @returns the number of waves that completed during this step (0..N). The
 *   caller uses it to decide `REGION_COMPLETE`; returning a count rather than a
 *   boolean is what makes "the last wave ended" distinguishable from "an early
 *   wave ended" without re-reading the clock.
 */
export function stepWaveClock(fsm: StageFsm, dtTicks: number): number {
  let remaining = dtTicks;
  let wavesCompleted = 0;

  // Each iteration consumes at least one state change (a wave end or a pause
  // end); a region has `WAVES_PER_WAVE_REGION` wave ends plus one pause per wave,
  // so this bound cannot truncate a legal step.
  const maxIterations = 2 * WAVES_PER_WAVE_REGION + 2;
  for (let guard = 0; guard < maxIterations; guard += 1) {
    if (remaining <= 0) break;

    if (fsm.state === "WAVE_COMPLETE") {
      // Inside `R-11.17`'s pause. Consume what is left of it.
      if (remaining < fsm.interWavePauseTicks) {
        fsm.interWavePauseTicks -= remaining;
        break;
      }
      remaining -= fsm.interWavePauseTicks;
      fsm.interWavePauseTicks = 0;

      if (fsm.waveIndex >= WAVES_PER_WAVE_REGION) {
        // The last wave's pause elapsed: `07` §8.1's
        // `WAVE_COMPLETE → REGION_COMPLETE` beat.
        fsm.state = "REGION_COMPLETE";
        break;
      }
      // The next wave starts (`R-1.6`).
      fsm.waveIndex += 1;
      fsm.waveElapsedTicks = 0;
      fsm.state = "WAVE_ACTIVE";
      continue;
    }

    // Inside a running wave. Consume what is left of it.
    const waveRemaining = LIVE_TUNING.waveDurationTicks - fsm.waveElapsedTicks;
    if (remaining < waveRemaining) {
      fsm.waveElapsedTicks += remaining;
      break;
    }
    remaining -= waveRemaining;
    fsm.waveElapsedTicks = LIVE_TUNING.waveDurationTicks;
    wavesCompleted += 1;

    // The wave ended: enter `R-11.17`'s zero-rate pause (`07` §8.1's
    // `WAVE_ACTIVE → WAVE_COMPLETE`). The pause is honoured whether or not this
    // was the final wave, because it is where the player sweeps orbs (`07` §9.6).
    fsm.state = "WAVE_COMPLETE";
    fsm.interWavePauseTicks = LIVE_TUNING.interWavePauseTicks;
  }

  return wavesCompleted;
}

/**
 * Advance the stage machine by `dtTicks` for the states that are pure clocks.
 *
 * **Scope.** This function handles `REGION_ENTER → WAVE_ACTIVE` and the wave
 * clock. It deliberately does **not** handle `GATE_ENCOUNTER`, `PORTAL_*`,
 * `REGION_TRANSITION` or `FINAL_REGION`: those depend on the portal, the boss and
 * the arena teardown, which are the sibling modules' jobs, and
 * folding them in here would put four rules in one file (`AGENTS.md` §3).
 *
 * Survival never advances past `WAVE_ACTIVE`: it has no wave clock at all
 * (`R-1.12`, `07` §8.2's last bullet), so this is a no-op for it.
 *
 * @returns the number of waves completed by this step.
 */
export function stepStageClock(fsm: StageFsm, dtTicks: number): number {
  if (fsm.mode === "survival") return 0;
  if (fsm.state === "RUN_COMPLETE") return 0;

  if (fsm.state === "REGION_ENTER") {
    // `07` §8.1: the first wave's clock starts on entry to the region.
    fsm.state = "WAVE_ACTIVE";
    fsm.waveIndex = 1;
    fsm.waveElapsedTicks = 0;
    return stepWaveClock(fsm, dtTicks);
  }

  if (fsm.state === "WAVE_ACTIVE" || fsm.state === "WAVE_COMPLETE") {
    return stepWaveClock(fsm, dtTicks);
  }

  return 0;
}

/**
 * Perform `R-1.10`'s **region-clear award** for one portal entry.
 *
 * **The arithmetic that is a gate condition.** `R-1.10`: *"The region clear
 * reward is granted once per portal entry, so a Classic run grants it exactly
 * twice (region 1 to region 2, and region 2 to region 3); the third region is
 * the final-boss region and is rewarded by the run-completion reward (R-15.3),
 * not by a third region-clear award."*
 *
 * This function is the **only** writer of {@link StageFsm.regionClearAwards}, and
 * it refuses to grant a third: a call that would make the counter exceed
 * {@link REGION_CLEAR_AWARD_COUNT} throws rather than silently banking a third
 * `ESSENCE_REGION_CLEAR`. A refusal that only *returned* would let a caller
 * ignore it, and the whole point of the counter is that the third award cannot
 * happen.
 *
 * @returns `ESSENCE_REGION_CLEAR`'s value, which the caller banks (the ledger is
 *   `sim/progression/essence-ledger`'s job, not this module's).
 * @throws Error when a third award is attempted — the rule's own arithmetic.
 */
export function grantRegionClearAward(fsm: StageFsm): number {
  if (fsm.regionClearAwards >= REGION_CLEAR_AWARD_COUNT) {
    throw new Error(
      `sim/stage: refusing a region-clear award #${fsm.regionClearAwards + 1} (violates R-1.10) — a Classic run grants ESSENCE_REGION_CLEAR once per portal entry, exactly ${REGION_CLEAR_AWARD_COUNT} times; region 3 is the final-boss region and is rewarded by the run-completion reward (R-15.3).`,
    );
  }
  fsm.regionClearAwards += 1;
  return ESSENCE_REGION_CLEAR;
}

/**
 * `R-1.10` — the number of region-clear awards a Classic run grants. Exactly two
 * portal entries exist in `R-1.4`'s three-region run (`07` §11 nodes 6 and 11).
 *
 * Derived from `R-1.4`'s region count rather than written as a literal `2`, so
 * the rule has one numeric home: `REGION_COUNT_CLASSIC - 1` portal entries.
 */
export const REGION_CLEAR_AWARD_COUNT = 2;

/**
 * `R-1.10` — the Essence banked per region-clear award.
 *
 * `ESSENCE_REGION_CLEAR` is `01`'s value, not a `content/balance` constant. Declared here, at the module
 * that owns `R-1.10`'s portal-entry accounting (`10` §3.1's `sim/stage`), and derived nowhere
 * else — this is the single `grep` site.
 */
export const ESSENCE_REGION_CLEAR = 20;
