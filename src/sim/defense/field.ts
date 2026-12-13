/**
 * `sim/defense/field` — the objectives of the vigil that are not the monsters (D-685).
 *
 * Ember Offerings (loot a hero fetches and carries to the dais), Lane Braziers (lit by standing in
 * them, they burn what walks past) and the Eclipse anchors of rounds 10 and 20 (sealed by standing
 * in them while she is exposed). Each one costs the hero time away from the goddess, which is the
 * point. All of it is plain arithmetic on `DefenseState`; positions come from the gate geometry
 * and the one event stream, so every client agrees.
 */

import { FIELD, GODDESS } from "@/content/defense";
import { sinCosOf, type SinCos } from "@/core/math";
import { TICKS_PER_SECOND } from "@/core/time";
import { MAX_MARKS, type DefenseState } from "./state";

export const LANES = 4;
const SC: SinCos = { sin: 0, cos: 1 };
const DX = [0, 1, 0, -1] as const;
const DZ = [1, 0, -1, 0] as const;

export function brazierX(s: DefenseState, lane: number): number {
  return s.gx + DX[lane]! * s.gateR * FIELD.brazierInwardFrac;
}
export function brazierZ(s: DefenseState, lane: number): number {
  return s.gz + DZ[lane]! * s.gateR * FIELD.brazierInwardFrac;
}
export function anchorX(s: DefenseState, lane: number): number {
  return s.gx + DX[lane]! * s.gateR * FIELD.eclipseAnchorFrac;
}
export function anchorZ(s: DefenseState, lane: number): number {
  return s.gz + DZ[lane]! * s.gateR * FIELD.eclipseAnchorFrac;
}

/** True while an Eclipse anchor stands: she takes more and her bolt is weak. */
export function eclipseOn(s: DefenseState): boolean {
  return s.anchorsLeft > 0;
}

/** Darken three lanes on an Eclipse round; the lane that stays clear is picked by the round. */
export function beginEclipse(s: DefenseState): void {
  if (!FIELD.eclipseRounds.includes(s.round)) return;
  const clear = s.round % LANES;
  let n = 0;
  for (let lane = 0; lane < LANES; lane += 1) {
    if (lane === clear) continue;
    s.anchorHold[lane] = FIELD.eclipseHoldTicks;
    n += 1;
  }
  s.anchorsLeft = n;
}

/** The round is over: braziers go out, anchors are gone. */
export function endRoundField(s: DefenseState): void {
  for (let lane = 0; lane < LANES; lane += 1) {
    s.brazierLitUntil[lane] = 0;
    s.brazierHold[lane] = 0;
    s.anchorHold[lane] = -1;
  }
  s.anchorsLeft = 0;
}

/** An Ember Offering at a point 9 to 18 m from her, drawn from the event stream. */
export function dropOffering(s: DefenseState, angle01: number, dist01: number): void {
  const sc = sinCosOf(angle01 * Math.PI * 2, SC);
  const d = FIELD.offeringNearM + dist01 * (FIELD.offeringFarM - FIELD.offeringNearM);
  if (s.offerValue.length >= FIELD.offeringMax) {
    s.offerX.shift();
    s.offerZ.shift();
    s.offerValue.shift();
  }
  s.offerX.push(s.gx + sc.cos * d);
  s.offerZ.push(s.gz + sc.sin * d);
  s.offerValue.push(FIELD.offeringBase + FIELD.offeringPerRound * s.round);
}

function near(ax: number, az: number, bx: number, bz: number, r: number): boolean {
  const dx = ax - bx;
  const dz = az - bz;
  return dx * dx + dz * dz <= r * r;
}

/** One tick of the field with the hero at `(hx, hz)`, `up` false while he is down. */
export function stepField(
  s: DefenseState,
  tick: number,
  hx: number,
  hz: number,
  up: boolean,
): void {
  const decay = 1 - FIELD.offeringDecayPerS / TICKS_PER_SECOND;
  if (!up) s.carried = 0;
  for (let i = s.offerValue.length - 1; i >= 0; i -= 1) {
    const v = s.offerValue[i]! * decay;
    if (v < 3) {
      s.offerX.splice(i, 1);
      s.offerZ.splice(i, 1);
      s.offerValue.splice(i, 1);
      continue;
    }
    s.offerValue[i] = v;
    if (up && near(hx, hz, s.offerX[i]!, s.offerZ[i]!, FIELD.pickupM)) {
      s.carried += v;
      s.offerX.splice(i, 1);
      s.offerZ.splice(i, 1);
      s.offerValue.splice(i, 1);
    }
  }
  if (s.carried > 0) {
    if (up && near(hx, hz, s.gx, s.gz, GODDESS.sanctuaryRadiusM)) {
      s.devotion += s.carried;
      s.devotionEarned += s.carried;
      s.offeringsDelivered += 1;
      s.carried = 0;
    } else {
      s.carried *= 1 - FIELD.carryDecayPerS / TICKS_PER_SECOND;
    }
  }
  if (s.phase !== "ASSAULT") return;
  for (let lane = 0; lane < LANES; lane += 1) {
    const lit = s.brazierLitUntil[lane]! > tick;
    if (!lit) s.brazierLitUntil[lane] = 0;
    const holding =
      up && near(hx, hz, brazierX(s, lane), brazierZ(s, lane), FIELD.brazierHoldRadiusM);
    if (!lit && holding) {
      s.brazierHold[lane] = s.brazierHold[lane]! + 1;
      if (s.brazierHold[lane]! >= FIELD.brazierHoldTicks) {
        s.brazierHold[lane] = 0;
        s.brazierLitUntil[lane] = tick + FIELD.brazierLitS * TICKS_PER_SECOND;
      }
    } else if (s.brazierHold[lane]! > 0) {
      s.brazierHold[lane] = Math.max(0, s.brazierHold[lane]! - 2);
    }
    const left = s.anchorHold[lane]!;
    if (
      left > 0 &&
      up &&
      near(hx, hz, anchorX(s, lane), anchorZ(s, lane), FIELD.eclipseHoldRadiusM)
    ) {
      s.anchorHold[lane] = left - 1;
      if (left - 1 <= 0) {
        s.anchorHold[lane] = -1;
        s.anchorsLeft -= 1;
        if (s.anchorsLeft === 0) {
          s.devotion += FIELD.eclipseDevotion;
          s.devotionEarned += FIELD.eclipseDevotion;
        }
      }
    }
  }
}

/** Whether a brazier of `lane` is burning at `tick`. */
export function brazierLit(s: DefenseState, lane: number, tick: number): boolean {
  return s.brazierLitUntil[lane]! > tick;
}

/** Fill the render marks: `[kind, x, z, progress]` per mark; kinds 1 brazier, 2 lit, 3 anchor, 4 offering. */
export function fillMarks(s: DefenseState, tick: number, out: Float32Array): number {
  let n = 0;
  const put = (kind: number, x: number, z: number, p: number): void => {
    if (n >= MAX_MARKS) return;
    out[n * 4] = kind;
    out[n * 4 + 1] = x;
    out[n * 4 + 2] = z;
    out[n * 4 + 3] = p;
    n += 1;
  };
  if (s.phase === "ASSAULT") {
    for (let lane = 0; lane < LANES; lane += 1) {
      const lit = brazierLit(s, lane, tick);
      put(
        lit ? 2 : 1,
        brazierX(s, lane),
        brazierZ(s, lane),
        lit ? 1 : s.brazierHold[lane]! / FIELD.brazierHoldTicks,
      );
      if (s.anchorHold[lane]! > 0) {
        put(
          3,
          anchorX(s, lane),
          anchorZ(s, lane),
          1 - s.anchorHold[lane]! / FIELD.eclipseHoldTicks,
        );
      }
    }
  }
  for (let i = 0; i < s.offerValue.length; i += 1) put(4, s.offerX[i]!, s.offerZ[i]!, 1);
  return n;
}
