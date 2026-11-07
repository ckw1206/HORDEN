/**
 * `R-16.5` — the Essence ledger is folded into the state hash: the per-source
 * split and the settle latch each change it (`R-15.4`).
 */

import { describe, expect, it } from "vitest";

import { bankEssence } from "@/sim/progression";

import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim } from "../harness/make-sim";

function harness() {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 3,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
}

describe("R-16.5: the Essence ledger is hashed", () => {
  it("moving Essence between sources at an equal total changes the hash", () => {
    const a = harness();
    const b = harness();
    bankEssence(a.sim.world.progression, "kill", 5);
    bankEssence(b.sim.world.progression, "boss", 5);
    expect(a.sim.world.progression.essenceEarned).toBe(b.sim.world.progression.essenceEarned);
    expect(a.hash()).not.toBe(b.hash());
  });

  it("a ledger slot written without the total changes the hash", () => {
    const h = harness();
    const before = h.hash();
    h.sim.world.progression.essenceLedger[0] = 1;
    expect(h.hash()).not.toBe(before);
  });

  it("the settle latch changes the hash", () => {
    const h = harness();
    const before = h.hash();
    h.sim.world.progression.essenceSettled = true;
    expect(h.hash()).not.toBe(before);
  });
});
