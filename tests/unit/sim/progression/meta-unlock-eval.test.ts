/**
 * `R-15.7`: `evaluateUnlocks` returns the creature ids a run unlocks over `UNLOCK_DEFS`, skipping
 * owned creatures, and `unlocksEarnedFor` (the run-result entry point) agrees with it.
 */
import { describe, expect, it } from "vitest";
import { evaluateUnlocks, unlocksEarnedFor } from "@/sim/progression";

const NO_KILLS = {};
const GUARDIAN_KILL = { guardian: 1 };

describe("R-15.7: evaluateUnlocks", () => {
  it("unlocks aquafin for a run with a Guardian (guardian_rootbeast) kill, win or lose", () => {
    for (const outcome of ["victory", "failure", "abandoned"] as const) {
      expect(
        evaluateUnlocks({ killsByTier: GUARDIAN_KILL, mode: "survival", outcome }),
        outcome,
      ).toEqual(["aquafin"]);
    }
  });

  it("unlocks thornback on a Classic victory and not on a Classic failure", () => {
    expect(evaluateUnlocks({ killsByTier: NO_KILLS, mode: "classic", outcome: "victory" })).toEqual(
      ["thornback"],
    );
    expect(evaluateUnlocks({ killsByTier: NO_KILLS, mode: "classic", outcome: "failure" })).toEqual(
      [],
    );
  });

  it("unlocks nothing for a Survival victory without a Guardian kill", () => {
    expect(
      evaluateUnlocks({ killsByTier: NO_KILLS, mode: "survival", outcome: "victory" }),
    ).toEqual([]);
  });

  it("returns both in UNLOCK_DEFS order and never the starter", () => {
    expect(
      evaluateUnlocks({ killsByTier: GUARDIAN_KILL, mode: "classic", outcome: "victory" }),
    ).toEqual(["aquafin", "thornback"]);
  });

  it("returns nothing for an owned creature", () => {
    expect(
      evaluateUnlocks({ killsByTier: GUARDIAN_KILL, mode: "classic", outcome: "victory" }, [
        "aquafin",
      ]),
    ).toEqual(["thornback"]);
    expect(
      evaluateUnlocks({ killsByTier: GUARDIAN_KILL, mode: "classic", outcome: "victory" }, [
        "aquafin",
        "thornback",
      ]),
    ).toEqual([]);
  });

  it("unlocksEarnedFor is the same rule", () => {
    expect(unlocksEarnedFor(GUARDIAN_KILL, "classic", "victory")).toEqual(["aquafin", "thornback"]);
    expect(unlocksEarnedFor(NO_KILLS, "survival", "failure")).toEqual([]);
  });
});
