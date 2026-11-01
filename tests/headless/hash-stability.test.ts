/**
 * `tests/headless/hash-stability` — `01` **R-16.5**'s replay hash stability
 * across a whole headless run, with the **mandatory mutated-tick control**
 * (`15-roadmap.md` §M5's exit gate: *"The replay hash is stable across each whole
 * run"*; `14-testing.md` §6).
 *
 * **This file is expected to be GREEN, and it is the second of the two M5 gate
 * conditions that is genuinely reachable in this tree.**
 *
 * Two identical runs of one seed must produce the **same** hash. That assertion
 * alone, however, is satisfied by a `hash()` that returns a **constant** — so it
 * is not evidence on its own (`AGENTS.md` §6: *"A test whose result is the same
 * under both hypotheses is not evidence"*; `14` §6's mutation control is the
 * remedy). This file therefore also runs a **mutated** control whose hash must
 * **differ**, and asserts the two hashes are unequal before claiming stability
 * means anything.
 *
 * ## The control varies a tick COUNT, not an input, and that is deliberate
 *
 * A tape varying only `move` would be a **non-discriminating** control here. The
 * player position in this tree is a constant at the origin (see
 * `classic-run.test.ts`'s header, blocker B1: nothing in `src/sim` writes
 * `RunProgression.playerX/playerZ`), so a movement-only mutation **may produce an
 * identical hash** — and a control that cannot differ proves nothing.
 *
 * The mutation used instead is `step(N)` vs `step(N + 1)`. That changes
 * `world.tick` and `run.runTimeS`, both of which `R-16.5` folds, so the control
 * is **verifiably** discriminating: the file asserts the two runs' tick counts
 * differ too, so a reader can see *why* the hash moved.
 *
 * ## The `Boss` store is mandatory, and this file does not remove it
 *
 * `stateHash` **throws** when a `"built"`-classified store is absent
 * (`src/sim/hash/state-hash.ts:335`), and the `Boss` store is M5-T8's `"built"`
 * entry. `makeSim` worlds carry it via `createM2ComponentStores()`. Every world
 * hashed here is a `makeSim` world, so the store is present and the fold is total
 * — no deliberate vacuity probe is performed, because the point of this file is
 * the stability control, not the missing-store path (which
 * `tests/unit/sim/hash/**` owns).
 *
 * Determinism (`AGENTS.md` §4): the content registry is the fixed-version stub,
 * the clock is the manual fixed clock, the RNG is the real seeded stream factory,
 * and the tape is a pure function of `seq`. Nothing here reads a wall clock or an
 * unseeded RNG, and each run is driven tick by tick so both runs take exactly the
 * same path.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

/**
 * The ticks each run is driven for before the hashes are compared.
 *
 * **Chosen to be a live, mid-run tick, not a boundary.** `500` is inside region
 * 1's first wave (`WAVE_DURATION_TICKS === 1800`), so the hash covers a running
 * wave clock, a live progression row and a fully-folded store block rather than a
 * tick-0 skeleton. It is also far below the tick at which the Classic machine
 * stalls (`9901` — measured in `classic-run.test.ts`), so this file is measuring
 * hash stability and **not** accidentally depending on the stall.
 */
const COMPARE_TICKS = 500;

/** The run seed both identical runs use (`R-1.2`, `R-16.1`). */
const RUN_SEED = 0x5eed_0007;

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/** A tape that yields the same frame for any `seq` — a pure function, no clock. */
const TAPE = { at: frame };

/** Build a fresh Classic world with the fixed-version stub registry. */
function classicHarness(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: RUN_SEED,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/** Render an `R-16.5` hash the way it is reported: fixed-width lowercase hex. */
function hex(hash: bigint): string {
  return hash.toString(16).padStart(16, "0");
}

describe("headless/R-16.5 replay hash stability (15 §M5 exit gate, 14 §6)", () => {
  it("two identical whole runs produce the SAME hash (R-16.5)", () => {
    const runA = classicHarness();
    const runB = classicHarness();

    runA.step(COMPARE_TICKS, TAPE);
    runB.step(COMPARE_TICKS, TAPE);

    const hashA = runA.hash();
    const hashB = runB.hash();

    // Both hashes printed, because the gate requires the final hashes pasted and
    // because a reader comparing two hex strings by eye is the cheapest check
    // that this is not the same object hashed twice.
    console.log(`[hash-stability] run A @ ${COMPARE_TICKS} ticks = 0x${hex(hashA)}`);
    console.log(`[hash-stability] run B @ ${COMPARE_TICKS} ticks = 0x${hex(hashB)}`);

    // The two runs really are two runs: independent worlds, same tick, same seed.
    expect(runA.sim.world.tick).toBe(COMPARE_TICKS);
    expect(runB.sim.world.tick).toBe(COMPARE_TICKS);
    expect(runA.sim.world.run.runSeed).toBe(RUN_SEED);
    expect(runB.sim.world.run.runSeed).toBe(RUN_SEED);

    expect(hashB).toBe(hashA);
  });

  it("the control: a mutated TICK COUNT produces a DIFFERENT hash (14 §6)", () => {
    const runA = classicHarness();
    const mutated = classicHarness();

    runA.step(COMPARE_TICKS, TAPE);
    // The mutation: one extra tick. `R-16.5` folds `world.tick` and
    // `run.runTimeS`, both of which this moves — so the control varies something
    // the sim actually CONSUMES, unlike a `move`-only tape (see this file's
    // header: the player position in this tree is a constant).
    mutated.step(COMPARE_TICKS + 1, TAPE);

    const hashA = runA.hash();
    const hashMutated = mutated.hash();

    console.log(`[hash-stability] unmutated @ ${COMPARE_TICKS} ticks = 0x${hex(hashA)}`);
    console.log(`[hash-stability] mutated   @ ${COMPARE_TICKS + 1} ticks = 0x${hex(hashMutated)}`);

    // **Verify the control variable actually varies the thing it claims to vary**
    // (`AGENTS.md` §6: the port-capture probe that "proved" a bug without changing
    // the port is the precedent). If the two tick counts coincided, the hash
    // comparison below would be vacuous and its agreement worthless.
    expect(mutated.sim.world.tick).toBe(COMPARE_TICKS + 1);
    expect(mutated.sim.world.tick).not.toBe(runA.sim.world.tick);
    expect(mutated.sim.world.run.runTimeS).not.toBe(runA.sim.world.run.runTimeS);

    // And the discriminating assertion: the hashes differ. Without this, the
    // stability assertion above passes on a constant hash and the gate is vacuous.
    expect(hashMutated).not.toBe(hashA);
  });

  it("the control's inverse: the SAME tick count reproduces the same hash exactly", () => {
    // The other direction of the same control. The mutated run above differs at
    // N+1; a third run driven to exactly N must land back on run A's hash — which
    // is what proves the difference came from the tick count and not from some
    // per-instance variation that would make *any* two worlds disagree.
    const runA = classicHarness();
    const runC = classicHarness();

    runA.step(COMPARE_TICKS, TAPE);
    runC.step(COMPARE_TICKS, TAPE);

    expect(runC.hash()).toBe(runA.hash());
  });

  it("the hash actually MOVES as a run advances (the stability check is not over a constant)", () => {
    // A third, independent vacuity control, and the cheapest one: if `hash()`
    // returned a constant, every assertion above would be trivially satisfied.
    // `tests/determinism/replay.test.ts` makes the same argument for the M1 gate;
    // this is the M5 headless run's own version of it, over a live world rather
    // than a committed tape.
    const h = classicHarness();
    const atZero = h.hash();
    h.step(1, TAPE);
    const atOne = h.hash();
    h.step(COMPARE_TICKS - 1, TAPE);
    const atCompare = h.hash();

    expect(atOne).not.toBe(atZero);
    expect(atCompare).not.toBe(atOne);
    expect(atCompare).not.toBe(atZero);
  });
});
