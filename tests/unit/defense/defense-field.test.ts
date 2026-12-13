import { describe, expect, it } from "vitest";
import { FIELD } from "@/content/defense";
import {
  anchorX,
  anchorZ,
  beginEclipse,
  brazierLit,
  brazierX,
  brazierZ,
  createDefenseState,
  dropOffering,
  eclipseOn,
  endRoundField,
  fillMarks,
  stepField,
  MAX_MARKS,
} from "@/sim/defense";

function fresh() {
  const s = createDefenseState();
  s.gx = 0;
  s.gz = 0;
  s.gateR = 60;
  s.phase = "ASSAULT";
  return s;
}

describe("the vigil's field (D-683)", () => {
  it("an Ember Offering is picked up on touch, carried, and paid at the dais", () => {
    const s = fresh();
    dropOffering(s, 0.25, 0.5);
    expect(s.offerValue.length).toBe(1);
    const [ox, oz] = [s.offerX[0]!, s.offerZ[0]!];
    stepField(s, 1, ox, oz, true);
    expect(s.offerValue.length).toBe(0);
    expect(s.carried).toBeGreaterThan(20);
    const before = s.devotion;
    stepField(s, 2, 0, 5, true);
    expect(s.carried).toBe(0);
    expect(s.devotion).toBeGreaterThan(before + 20);
    expect(s.offeringsDelivered).toBe(1);
  });

  it("an offering guttering on the ground is lost, and a downed hero drops what he carries", () => {
    const s = fresh();
    dropOffering(s, 0, 0);
    for (let t = 0; t < 60 * 90; t += 1) stepField(s, t, 90, 90, true);
    expect(s.offerValue.length).toBe(0);
    s.carried = 40;
    stepField(s, 1, 0, 0, false);
    expect(s.carried).toBe(0);
  });

  it("holding a brazier lights it for a while, then it goes out", () => {
    const s = fresh();
    const x = brazierX(s, 1);
    const z = brazierZ(s, 1);
    for (let t = 0; t < FIELD.brazierHoldTicks; t += 1) stepField(s, t, x, z, true);
    expect(brazierLit(s, 1, FIELD.brazierHoldTicks)).toBe(true);
    const out = FIELD.brazierHoldTicks + FIELD.brazierLitS * 60 + 2;
    stepField(s, out, 0, 0, true);
    expect(brazierLit(s, 1, out)).toBe(false);
  });

  it("an Eclipse round darkens three lanes; sealing all of them ends it and pays", () => {
    const s = fresh();
    s.round = 10;
    beginEclipse(s);
    expect(s.anchorsLeft).toBe(3);
    expect(eclipseOn(s)).toBe(true);
    const devotion = s.devotion;
    for (let lane = 0; lane < 4; lane += 1) {
      if (s.anchorHold[lane]! < 0) continue;
      for (let t = 0; t < FIELD.eclipseHoldTicks + 1; t += 1) {
        stepField(s, t, anchorX(s, lane), anchorZ(s, lane), true);
      }
    }
    expect(s.anchorsLeft).toBe(0);
    expect(s.devotion).toBe(devotion + FIELD.eclipseDevotion);
  });

  it("other rounds have no Eclipse, and a cleared round puts the field out", () => {
    const s = fresh();
    s.round = 7;
    beginEclipse(s);
    expect(s.anchorsLeft).toBe(0);
    s.round = 10;
    beginEclipse(s);
    s.brazierLitUntil[0] = 999;
    endRoundField(s);
    expect(s.anchorsLeft).toBe(0);
    expect(s.brazierLitUntil[0]).toBe(0);
  });

  it("marks never exceed the pool", () => {
    const s = fresh();
    for (let i = 0; i < 20; i += 1) dropOffering(s, i / 20, 0.5);
    const out = new Float32Array(MAX_MARKS * 4);
    expect(fillMarks(s, 0, out)).toBeLessThanOrEqual(MAX_MARKS);
  });
});
