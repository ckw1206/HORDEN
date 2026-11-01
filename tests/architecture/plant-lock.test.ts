// The plant-lock's own negative control (M0.5-7, `AGENTS.md` §3/§6).
//
// The lock exists so two architecture tests cannot plant-and-lint `src/` at the
// same time. This test proves the *mutual exclusion* property directly: the
// critical sections of two overlapping `withPlantLock` calls must never
// interleave. Delete the lock (or make `withPlantLock` call `fn` straight
// through) and the overlap assertion fails.
import { describe, expect, it } from "vitest";
import { withPlantLock } from "./plant-lock";

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

describe("plant-lock -- the planters are mutually exclusive", () => {
  it("never lets two critical sections overlap", async () => {
    let inside = 0;
    let maxInside = 0;
    const section = async (): Promise<void> => {
      inside += 1;
      maxInside = Math.max(maxInside, inside);
      await sleep(40);
      inside -= 1;
    };

    // Two sections launched together; with the lock the second waits.
    const t0 = Date.now();
    await Promise.all([withPlantLock(section), withPlantLock(section)]);
    const elapsed = Date.now() - t0;

    expect(maxInside, "the two critical sections must not overlap").toBe(1);
    // Serialised: the pair costs at least two 40 ms sections, not one.
    expect(elapsed, "the second section must have waited for the first").toBeGreaterThanOrEqual(75);
    // Runs under the same lock the planting controls hold for 1-2 s each, so it
    // can wait behind them; the budget is headroom, not the test's own cost.
  }, 30_000);
});
