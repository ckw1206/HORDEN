/**
 * `tests/harness/input-tape` — the deterministic **control tape** the headless
 * fixtures drive a run with.
 *
 * ## Why this file exists
 *
 * A run driven by an **open-loop constant-vector** tape — `frame()` returning
 * the same `move` for every `seq` — cannot park the player where a rule needs
 * him: a zero vector leaves him at the origin, and a fixed non-zero vector
 * runs past every target. A fixture that drives only such a tape leaves
 * `portalChargeTicks` at `0`, whichever vector it picks.
 *
 * `R-1.9` requires the player to stand **within `PORTAL_ACTIVATION_RADIUS_M =
 * 3.0` m of the portal's centre for `PORTAL_CHARGE_TICKS_REQUIRED = 48`
 * contiguous ticks**, and `tickPortal` zeroes `portalChargeTicks` on *every*
 * out-of-radius tick (`sim/stage/portal.ts`). A constant-vector tape
 * cannot satisfy that: it never stops, and it has no notion of *where* it is.
 * Measured, with the fastest legal input:
 *
 * ```
 * hold move {x:1,y:-1} for 900 ticks -> px=63.825 pz=-63.825   (region 1)
 * ```
 *
 * The player passes the region-1 anchor's 25 m mark at ~tick 354 and keeps
 * going. **An open-loop tape is not a weaker tape; it cannot express the
 * instruction the rule needs.** This module supplies it.
 *
 * ## What it does, and what it does NOT do
 *
 * It steers toward a target XZ point and **zeroes its input once inside the
 * arrival radius**, so the player parks. That is the whole behaviour.
 *
 * It does **not**:
 * - read or branch on any gameplay observable (never `portalChargeTicks`, never
 *   the stage state, never an outcome) — it drives from the *player position
 *   the fixture reports*, and nothing else, so it cannot assume the answer it is
 *   being used to test;
 * - encode level geometry. The target is supplied by the caller, which reads it
 *   from the **production map accessor** (`requireRegion(id).portalAnchors[0]`,
 *   `bossArena`) or from `playerStart` — the same way the fixture already reads
 *   `bossEncountersFor(world)` rather than reaching into stores;
 * - consume RNG, a wall clock, or `Math.random`. The frame is a pure function of
 *   `seq` and the two numbers the caller gave it (`AGENTS.md` §4);
 * - accumulate floating-point state of its own. It reads the position from the
 *   sim each frame and computes the next input from it — the sim's own state is
 *   the only state, so two runs of one seed drive identically.
 *
 * ## Determinism (`AGENTS.md` §4, `R-14.6`, `R-14.8`)
 *
 * The frame is `{ move, aimYaw, aimPitch, buttons, pressed, seq }`, exactly
 * `InputFrame`'s shape and nothing more. `seq` is the sim's own tick, so the tape
 * is replayable; two replays of one seed produce byte-identical input. The
 * arithmetic is `+ - * /`, plus one use of `**` on an **integer** operand (the
 * arrival radius squared once, at tape construction) — and **not one `Math.*`
 * call is executed**: the arrival test compares `dx*dx + dz*dz` against the
 * pre-squared radius, so no `sqrt` is needed and none is taken. (All three
 * `Math.` tokens in this file sit inside comments.) `Math.sign` is likewise
 * avoided in favour of explicit comparisons, so the steer is an exact
 * `-1`/`0`/`1` with no `-0` or `NaN` case.
 *
 * **Where this file sits.** It is harness, not `src/sim`: `R-16.6`'s
 * transcendental ban is a *sim* rule and does not bind this module (that is why
 * the integer `**` raises no rulebook question here). It holds the sim's
 * discipline voluntarily anyway, because this tape steers the fixtures whose
 * replays the determinism gate hashes. The contract this module keeps, stated
 * plainly: a constant-vector open-loop tape can never park the player — a
 * fixed non-zero vector runs him past every target, and the zero vector holds
 * him at the origin — so it can never accrue `R-1.9`'s contiguous charge.
 * This tape supplies the one instruction such tapes cannot express: steer
 * toward the target, and zero the input inside the arrival radius.
 *
 * ## The four commands this module's behaviour is evidenced by
 *
 * `tests/headless/control-tape.test.ts` measures, in both directions: a zero
 * tape leaves the player at the origin and `portalChargeTicks` at `0`; a seeking
 * tape parks the player inside the arrival radius and the charge *advances*.
 * The counterfactual is the pair, not either run alone.
 */

import type { InputFrame } from "@/core/input";

/** An XZ point the tape steers toward. */
export interface TapeTarget {
  /** World metres on X. */
  readonly x: number;
  /** World metres on Z. */
  readonly z: number;
  /**
   * How close counts as arrived, in metres. The tape zeroes its input inside
   * this radius, so the player parks rather than orbiting the target.
   *
   * Defaults to {@link DEFAULT_ARRIVAL_RADIUS_M}. A caller charging a portal
   * passes the rule's own `PORTAL_ACTIVATION_RADIUS_M`, so the arrival test and
   * the activation test are the same number rather than two that could drift.
   */
  readonly arrivalRadiusM?: number;
}

/** The arrival radius when a target does not name one (`R-1.9`'s 3.0 m). */
export const DEFAULT_ARRIVAL_RADIUS_M = 3;

/**
 * A deterministic tape that walks to a target and stops there.
 *
 * The returned object satisfies the harness's tape shape
 * (`{ at(seq: number): InputFrame }`), so it is a drop-in for `const TAPE = { at:
 * frame }` at every fixture call site.
 *
 * @param positionOf reads the player's current XZ from the sim. The tape is
 *   driven by the *measured* position rather than an integrated one, so it needs
 *   no state of its own and cannot drift from the sim.
 * @param target the XZ point to walk to, and how close is close enough.
 */
export function seekingTape(
  positionOf: () => { readonly x: number; readonly z: number },
  target: TapeTarget,
): { at(seq: number): InputFrame } {
  const arrivalSq = (target.arrivalRadiusM ?? DEFAULT_ARRIVAL_RADIUS_M) ** 2;

  return {
    at(seq: number): InputFrame {
      const here = positionOf();
      const dx = target.x - here.x;
      const dz = target.z - here.z;

      // Arrived: zero the input. This is the instruction the zero tape could
      // never express, and it is also what makes the charge contiguous —
      // `tickPortal` resets on any out-of-radius tick, so a tape that kept
      // pushing past the target would zero the counter every tick.
      if (dx * dx + dz * dz <= arrivalSq) {
        return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
      }

      // Steer: `move` is a unit-ish direction, not a world vector — the sim
      // normalizes it (`movement-system`'s `R-3.3` vector step), so a sign per
      // axis is the whole input. `Math.sign` is avoided in favour of explicit
      // comparisons so the output is an exact -1/0/1 with no `-0` or `NaN` case.
      // At aim yaw 0 the camera's screen-right, and so `move.x`, points along -X.
      const mx = dx > 0 ? -1 : dx < 0 ? 1 : 0;
      const mz = dz > 0 ? 1 : dz < 0 ? -1 : 0;
      return { move: { x: mx, y: mz }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
    },
  };
}
