/**
 * R-19.9: a round-end choice is offered whenever `roundIndex` is a multiple of
 * `ROUND_CHOICE_EVERY_N_ROUNDS`.
 */

import { describe, expect, it } from "vitest";
import { ROUND_CHOICE_EVERY_N_ROUNDS } from "@/content/balance";
import { roundChoiceDue } from "@/sim/round";

describe("R-19.9 round-end choice cadence", () => {
  it("at the shipped value every round offers a choice", () => {
    expect(ROUND_CHOICE_EVERY_N_ROUNDS).toBe(1);
    for (let round = 1; round <= 10; round += 1) expect(roundChoiceDue(round)).toBe(true);
  });

  it("with N = 2 only even rounds offer one, and with N = 3 every third", () => {
    const evens = [1, 2, 3, 4, 5, 6].map((r) => roundChoiceDue(r, 2));
    expect(evens).toEqual([false, true, false, true, false, true]);
    const thirds = [1, 2, 3, 4, 5, 6].map((r) => roundChoiceDue(r, 3));
    expect(thirds).toEqual([false, false, true, false, false, true]);
  });
});
