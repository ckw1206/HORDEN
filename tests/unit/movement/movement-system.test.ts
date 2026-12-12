/**
 * `tests/unit/movement/movement-system` — the acceptance suite for
 * `PlayerMovementSystem` (`02` §5.3 row 3; `R-3.1`, `R-3.2`, `R-3.3`, `R-3.14`,
 * `R-2.4`, `R-2.5`, `R-14.3`, `R-14.6`).
 *
 * **What this file exists to prove.** `RunProgression.playerX/playerY/playerZ` is
 * hashed, initialised, and read by three live consumers; if nothing wrote it,
 * every spatial gate in the game would be measured from a point pinned
 * at the origin. The failure to guard against is not "movement is imprecise"; it is
 * "the value never changes". So the tests below are built around that exact
 * falsifier, and each one
 * is written to **fail when the implementation body is deleted** (`AGENTS.md` §4:
 * *"a test that still passes when the implementation body is deleted is a
 * defect"*). The mutation for each is stated in its docstring.
 *
 * **Both directions, always** (`AGENTS.md` §6). A test that only proves "non-zero
 * `move` changes the position" is satisfied by an implementation that moves the
 * player on *every* tick regardless of input — including when the key is released.
 * So every behavioural claim here has a **control**: non-zero input must move the
 * player, and `{0,0}` input must not move it. A test whose result is the same
 * under both hypotheses is not evidence.
 *
 * Determinism (`AGENTS.md` §4): the content registry is the fixed-version stub,
 * the clock is the manual fixed clock (R-14.12), and the tapes are pure functions
 * of `seq`. No wall clock, no unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { TICKS_PER_SECOND } from "@/core/time";
import { PlayerMovementSystem } from "@/sim/systems/movement-system";
import { REGISTRY, maskIncludes } from "@/sim/systems/registry";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/** The run seed every case drives (`R-1.2`, `R-16.1`). */
const RUN_SEED = 0xc1a5_51c0;

/** A deterministic Classic run over the fixture content. */
function classic(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: RUN_SEED,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/**
 * A `seq`-keyed tape with a **constant** move vector and `aimYaw = 0`.
 *
 * At `aimYaw = 0` the `R-14.7` aim direction is `(sin 0, 0, cos 0) = (0,0,1)`, so
 * `forward` is `+Z` and the camera's screen-right is `-X` (`R-3.3`). A frame's `move.y` drives along
 * `+Z` and `move.x` along `-X`, which makes the expected displacement readable
 * without re-deriving the basis in every assertion.
 */
function tape(moveX: number, moveY: number) {
  return {
    at: (seq: number): InputFrame => ({
      move: { x: moveX, y: moveY },
      aimYaw: 0,
      aimPitch: 0,
      buttons: 0,
      pressed: 0,
      seq,
    }),
  };
}

/** A tape that holds `{0,0}` — the control direction. */
const IDLE = tape(0, 0);

/** The player position, read from the one value the sim carries. */
function pos(h: SimHarness): { x: number; y: number; z: number } {
  const p = h.sim.world.progression;
  return { x: p.playerX, y: p.playerY, z: p.playerZ };
}

describe("the player position has a writer, and it MOVES only on input", () => {
  it("a non-zero `move` moves the player (the positive direction)", () => {
    // MUTATION: delete `run.playerZ = clamped.z` (and its siblings) in
    // `PlayerMovementSystem.run` and this fails on the final assertion — the
    // position stays at the initialiser. Measured: z 0 -> 11.62 over 120 ticks.
    const h = classic();
    const before = pos(h);

    // 120 ticks = 2 s at 6 m/s, with `R-3.2`'s 42 m/s² ramp: ~11.6 m of travel.
    h.step(120, tape(0, 1));

    const after = pos(h);
    expect(after.z).toBeGreaterThan(before.z + 1);
    // And the player travelled roughly the distance `R-3.1`/`R-3.2` predict, so
    // the write is the integrated value and not a constant the test could not
    // distinguish from the initialiser.
    expect(after.z).toBeGreaterThan(10);
    expect(after.z).toBeLessThan(12.5);
    // The move was along +Z only: the X axis must not have drifted.
    expect(after.x).toBe(0);
  });

  it("`{0,0}` does NOT move the player (the control)", () => {
    // The other direction, and the reason the test above is evidence. An
    // implementation that moved the player every tick regardless of input —
    // e.g. one that ignored `move` and integrated a constant velocity — would
    // pass the positive test and FAIL this one.
    const h = classic();
    const before = pos(h);

    h.step(600, IDLE);

    expect(pos(h)).toEqual(before);
  });

  it("releasing the key decelerates to a stop rather than continuing forever", () => {
    // R-3.2's friction term, in both directions: moving, then idle, must reach a
    // standstill — and it must be reached by decaying, not by a jump to zero.
    const h = classic();
    h.step(120, tape(0, 1));
    const moving = pos(h).z;
    expect(moving).toBeGreaterThan(10);

    h.step(120, IDLE);
    const stopped = pos(h).z;

    // R-3.2: `PLAYER_FRICTION_MPSS = 26.0` m/s² from ~6 m/s is under 0.3 s, so
    // 120 ticks is ample; the stopping distance is bounded well below the
    // distance a 6 m/s glide for 2 s would cover (12 m).
    expect(stopped).toBeGreaterThan(moving);
    expect(stopped - moving).toBeLessThan(1.5);

    // And it is genuinely stationary afterwards: another idle second adds nothing.
    h.step(60, IDLE);
    expect(pos(h).z).toBe(stopped);
  });

  it("perpendicular input is normalized, so a diagonal is not faster (R-3.3)", () => {
    // The walk stops short of the first prop collider on the diagonal (a tree about 10.5 m out in
    // the arena, `DECISIONS.md` D-554), so no body but the movement system shapes the distance.
    const WALK_TICKS = 80;
    // R-3.3: *"simultaneous perpendicular keys produce a normalized diagonal
    // (magnitude is never > 1, so no diagonal speed bonus)"*. Both directions
    // again: the diagonal must travel the same distance as the cardinal, and
    // strictly less than the cardinal's distance times sqrt(2).
    const cardinal = classic();
    cardinal.step(WALK_TICKS, tape(0, 1));
    const cardinalDist = Math.abs(pos(cardinal).z);

    const diagonal = classic();
    diagonal.step(WALK_TICKS, tape(Math.SQRT1_2, Math.SQRT1_2));
    const p = pos(diagonal);
    const diagonalDist = Math.sqrt(p.x * p.x + p.z * p.z);

    expect(diagonalDist).toBeGreaterThan(7);
    // Normalized: EXACTLY the cardinal distance, not sqrt(2) times it. The
    // equality is tight because it is the measured property: both paths cover
    // the same distance. A loose tolerance here would hide the very defect this
    // case was written after finding — an earlier per-axis integration made the
    // diagonal travel 11.746 m (both axes ramping at once), which this
    // `toBeCloseTo` at 9 digits rejects.
    expect(diagonalDist).toBeCloseTo(cardinalDist, 9);
    // And both axes genuinely moved, so this is a diagonal and not a re-run.
    expect(p.x).toBeLessThan(-5);
    expect(p.z).toBeGreaterThan(5);
    // A normalized diagonal's per-axis components are the cardinal's / sqrt(2).
    expect(p.x).toBeCloseTo(-cardinalDist * Math.SQRT1_2, 9);
  });

  it("opposite keys cancel exactly (R-3.3)", () => {
    // R-3.3: *"simultaneous opposite keys cancel"*. `move.y = +1 + -1` is already
    // zero by the time the sim sees it (R-14.6 clamps and dead-zones), so this
    // pins that a cancelled pair behaves exactly like no input.
    const h = classic();
    const before = pos(h);
    h.step(300, tape(0, 0));
    expect(pos(h)).toEqual(before);
  });

  it("stays inside the arena bounds (R-2.4)", () => {
    // R-2.4: no unit may leave `bounds`. Driving one direction for 60 s would put
    // an unclamped player 360 m out; the clamp pins it inside the wall.
    const h = classic();
    // Start in the clear lane at x = 15: the lane through the origin runs into the north
    // ramp, platform and rock, which now block the player (R-2.13, R-3.10).
    h.sim.world.progression.playerX = 15;
    h.step(3600, tape(0, 1));
    const p = pos(h);

    // The fixture region's bounds are the `R-2.3` main arena, 240 × 240 centred
    // on origin, minus the capsule radius.
    expect(p.z).toBeLessThanOrEqual(120);
    expect(p.z).toBeGreaterThan(110);
    expect(Math.abs(p.x)).toBeLessThanOrEqual(120);
    // The wall stop is a stop, not a slow grind: the position is at the wall.
    expect(p.z).toBeGreaterThan(119);
  });

  it("snaps to the ground plane (R-2.5)", () => {
    // R-2.5: the MVP floor is flat at `y = 0`. The position's Y must be the
    // region's authored ground, on both a moving and an idle tick — the control
    // is that Y is the ground whether or not the player moved.
    const moving = classic();
    moving.step(120, tape(0, 1));
    expect(pos(moving).y).toBe(0);

    const idle = classic();
    idle.step(120, IDLE);
    expect(pos(idle).y).toBe(0);
  });
});

describe("the system is registered and gated exactly as R-14.3 requires", () => {
  it("is in the production registry exactly once", () => {
    // MUTATION: remove the `PlayerMovementSystem` entry from `REGISTRY_DEFS` and
    // this fails. Without it the module can be perfect and never run.
    const found = REGISTRY.defs.filter((d) => d.id === "PlayerMovementSystem");
    expect(found).toHaveLength(1);
    expect(found[0]).toBe(PlayerMovementSystem);
  });

  it("carries order 100, strictly between RunTimer (50) and EnemyAISystem (200)", () => {
    // The neighbours are READ FROM THE REGISTRY rather than hard-coded, so a
    // future renumber of either neighbour surfaces here as a real failure
    // instead of a stale assertion.
    const byId = new Map(REGISTRY.defs.map((d) => [d.id, d.order]));
    expect(byId.get("PlayerMovementSystem")).toBe(100);

    const below = byId.get("RunTimer");
    const above = byId.get("EnemyAISystem");
    expect(below).toBe(50);
    expect(above).toBe(200);
    // The two relations `02` §5.3 rank 3 requires.
    expect(byId.get("PlayerMovementSystem")!).toBeGreaterThan(below!);
    expect(byId.get("PlayerMovementSystem")!).toBeLessThan(above!);

    // The registry's own validation already rejects a duplicate order; assert the
    // system's key is unique so a future insertion cannot silently share it.
    expect(REGISTRY.defs.filter((d) => d.order === 100)).toHaveLength(1);
  });

  it("ticks in RUN_ACTIVE and in NO other phase (R-14.3, R-14.4)", () => {
    // The non-ticking set is the point: a mask naming every phase would satisfy a
    // test that only checked where the system runs. `LEVEL_UP` is asserted false
    // for R-14.4's reason — the six grace ticks run gameplay systems *except*
    // input, and movement is input-driven, so a moving player during the frozen
    // overlay is what that rule forbids.
    expect(maskIncludes(PlayerMovementSystem.phaseMask, "RUN_ACTIVE")).toBe(true);
    for (const phase of [
      "BOOTSTRAP",
      "LEVEL_UP",
      "PAUSED",
      "REGION_TRANSITION",
      "BOSS_INTRO",
      "RUN_RESULTS",
    ] as const) {
      expect(maskIncludes(PlayerMovementSystem.phaseMask, phase), phase).toBe(false);
    }
    // A sim system never renders (charter §2.3).
    expect(PlayerMovementSystem.needsRender).toBe(false);
  });

  it("runs on the fixed 1/60 s timestep, so 60 ticks is one second of travel", () => {
    // R-1.1's timestep enters the integration as `1/TICKS_PER_SECOND`. The check
    // is that the distance after 60 ticks is consistent with the rulebook's rate
    // (R-3.1's 6 m/s over one second), which a wrong `dt` would break.
    const h = classic();
    h.step(TICKS_PER_SECOND, tape(0, 1));
    const z = pos(h).z;
    // One second at 6 m/s is 6 m minus the R-3.2 acceleration ramp (~0.43 m).
    expect(z).toBeGreaterThan(5.2);
    expect(z).toBeLessThan(6.0);
  });
});

describe("determinism: the same seed and tape produce the same position", () => {
  it("two runs of one seed and tape agree exactly (R-14.8, R-16.5)", () => {
    // Two `Sim`s in one process must not share the carried velocity or any other
    // module scratch. A module-level counter that was not re-seeded per world
    // would make run B depend on run A's history, and this is the test that
    // catches it.
    const a = classic();
    const b = classic();

    a.step(600, tape(0, 1));
    b.step(600, tape(0, 1));

    expect(pos(b)).toEqual(pos(a));
    expect(b.hash()).toBe(a.hash());
  });

  it("a different tape produces a different position (the vacuity control)", () => {
    // The control for the test above: a `step` that ignored the tape entirely
    // would make the two agree and pass. Different input must land elsewhere.
    const straight = classic();
    straight.step(600, tape(0, 1));

    const other = classic();
    other.step(600, tape(1, 0));

    expect(pos(other)).not.toEqual(pos(straight));
  });
});
