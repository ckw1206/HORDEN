/**
 * `tests/determinism/level-up-draw-hash` — the `R-16.5`/`R-9.9` clause that M3's
 * gate condition 4 depends on and that no test in this suite owned: **the
 * level-up draw is reproducible, and the `STREAM_CHOICE` advance it drives is
 * folded into the `R-16.5` state hash.**
 *
 * **The gap this closes (task 54, reviewer 96).** M3 gate condition 4 is
 * *"replayed to the same hash"* (`15-roadmap.md` §3.1), and the level-up offer is
 * the one place `STREAM_CHOICE` advances during normal play (`04` §8.2: the draw
 * is the only consumer of that stream). But no file in `tests/determinism/`
 * referenced `STREAM_CHOICE` or a level-up draw — the property was true (reviewer
 * 96 proved it with a probe) and simply untested. `AGENTS.md` §3: *a rule with no
 * check is a rule that will be dropped silently.* This is that check.
 *
 * **What is asserted, and why each assertion is load-bearing.**
 *
 * 1. **Reproducibility over 8 seeds.** Two independently-constructed sims of the
 *    same seed, driven to the offer screen through the **registered**
 *    `LevelUpSystem`, hash identically. This is the gate's own bar
 *    (`AGENTS.md` §4: "any value that differs between two runs of the same seed
 *    is a defect") applied to the one path that draws.
 * 2. **The draw actually advanced `STREAM_CHOICE`.** A null result is only
 *    evidence if the control variable actually varies: the test asserts the
 *    levelled world's `STREAM_CHOICE` state differs from a same-seed world that
 *    did not level up. If the draw never consumed the stream, (3) below would be
 *    vacuous.
 * 3. **The same-seed level-up-vs-not control, isolated to the stream.** Two worlds
 *    are made identical in *every* field of the `R-16.5` fold except the
 *    `STREAM_CHOICE` state: the control's progression and run phase are copied
 *    from the levelled world, so the only remaining difference is the stream the
 *    level-up advanced. The hashes must then differ — which is exactly the claim
 *    that the level-up-driven stream advance is folded.
 *
 * **Reproducibility scope (honest statement).** The two runs are separate `Sim`
 * objects built from a seeded factory in this process, not two OS processes.
 * Reviewer 96's probe ran across two processes and found the draw reproducible;
 * this permanent test exercises the same code path a second process would, with
 * the same seeding, and does not itself cross a process boundary. Process-level
 * nondeterminism sources (an unseeded `Math.random`, wall-clock seeding) would
 * have to be inside `createSim`'s seams, which are all injected and literal here.
 *
 * Determinism (`14` §3): explicit seeds, fixed clock, the real `R-16.1` stream
 * factory; the 8 seeds are literals. Nothing reads a wall clock or an unseeded
 * RNG.
 */

import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim, type SimDeps } from "@/sim";
import { ensureProgression, LEVEL_UP_GRACE_TICKS, type RunProgression } from "@/sim/progression";
import { stateHash } from "@/sim/hash";
import { createRngStreams, STREAM_CHOICE, type RngStreams } from "@/core/rng";
import type { EventKind, GameEvent } from "@/core/events";
import type { EventSink } from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";

const NEUTRAL_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** The eight seeds every claim holds over. Literals, never a draw (`14` §3). */
const SEEDS: readonly number[] = [1, 2, 3, 5, 8, 13, 21, 34];

function capturingSink(): EventSink {
  return {
    emit<K extends EventKind>(_event: GameEvent<K>): void {
      void _event;
    },
  };
}

function deps(runSeed: number): SimDeps {
  return {
    rng: { create: (seed: number): RngStreams => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: capturingSink(),
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed,
      metaStats: {},
    },
  };
}

/** The `STREAM_CHOICE` state a world currently holds (the draw's stream). */
function choiceState(sim: Sim): bigint {
  // `peekState` is on the concrete `RngStreamSet`, not the `RngStreams` interface
  // the sim consumes; the same narrow cast `sim/hash/hashed-fields`'s `rng` reader
  // uses, since reading a stream's state is a hash/observation concern, not a
  // gameplay one.
  const rng = sim.world.rng as unknown as { peekState(name: string): bigint };
  return rng.peekState(STREAM_CHOICE);
}

/**
 * Drive a sim to the open offer screen through the registered `LevelUpSystem`: a
 * queued level enters grace, and at the end of grace the system draws the offers
 * from `STREAM_CHOICE` (`R-9.9`). Reaching `LU_PRESENT` is the point at which the
 * stream has advanced exactly once per generated screen.
 */
function driveToOfferScreen(sim: Sim): RunProgression {
  const run = ensureProgression(sim.world);
  run.pendingLevelCount = 1;
  // One tick enters LU_GRACE, then the grace ticks elapse; offers are generated at
  // the grace boundary, so the stream has advanced when this returns.
  stepSimulation(sim, LEVEL_UP_GRACE_TICKS + 1, NEUTRAL_INPUT);
  return run;
}

describe("determinism gate — the level-up draw is reproducible and folded (R-16.5, R-9.9)", () => {
  it("R-16.5: the level-up draw is reproducible over 8 seeds (two independent sims hash identically)", () => {
    for (const seed of SEEDS) {
      const a = createSim(deps(seed));
      const b = createSim(deps(seed));

      const runA = driveToOfferScreen(a);
      const runB = driveToOfferScreen(b);

      // Non-vacuous: both runs really reached the offer screen (the draw ran).
      expect(runA.levelUpState, `seed ${seed} did not reach the offer screen`).toBe("LU_PRESENT");
      expect(runB.levelUpState, `seed ${seed} did not reach the offer screen`).toBe("LU_PRESENT");

      expect(stateHash(a.world), `seed ${seed}: two runs of one seed diverged`).toBe(
        stateHash(b.world),
      );
    }
  });

  it("R-16.5: a level-up advances STREAM_CHOICE and the same-seed non-level-up control does not", () => {
    for (const seed of SEEDS) {
      const levelled = createSim(deps(seed));
      const control = createSim(deps(seed));

      // Both step the identical number of ticks on the identical seed; only the
      // levelled run draws. The stream states must differ, or the hash claim below
      // would be vacuous (the control variable would not vary).
      driveToOfferScreen(levelled);
      stepSimulation(control, LEVEL_UP_GRACE_TICKS + 1, NEUTRAL_INPUT);

      expect(
        choiceState(levelled),
        `seed ${seed}: the level-up draw did not advance STREAM_CHOICE`,
      ).not.toBe(choiceState(control));
    }
  });

  it("R-16.5: the level-up-driven STREAM_CHOICE advance is folded — isolated by a same-seed control", () => {
    for (const seed of SEEDS) {
      const levelled = createSim(deps(seed));
      const control = createSim(deps(seed));
      driveToOfferScreen(levelled);
      stepSimulation(control, LEVEL_UP_GRACE_TICKS + 1, NEUTRAL_INPUT);

      // Make the control identical to the levelled world in every `R-16.5` fold
      // field EXCEPT the stream the draw advanced: copy the progression row and
      // the run phase (the only other fields that diverged), leaving the control's
      // `STREAM_CHOICE` untouched. Tick, stores and the other three streams are
      // already equal (same seed, same tick count).
      Object.assign(control.world.progression, levelled.world.progression);
      control.world.run.phase = levelled.world.run.phase;

      // Positive control that the isolation is real: the ONLY remaining
      // difference is the choice stream.
      expect(
        choiceState(control),
        `seed ${seed}: the isolated control must differ from the levelled run only in STREAM_CHOICE`,
      ).not.toBe(choiceState(levelled));
      expect(control.world.progression.levelUpState).toBe(
        levelled.world.progression.levelUpState,
      );

      // If `STREAM_CHOICE` were not folded, these two worlds — identical in every
      // other fold field — would hash the same. They must not.
      expect(
        stateHash(control.world),
        `seed ${seed}: a STREAM_CHOICE-only difference did not move the hash`,
      ).not.toBe(stateHash(levelled.world));
    }
  });
});