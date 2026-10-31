import { describe, expect, it } from "vitest";
import { LANE_D_EVENTS } from "@/core/events";

// 02 §8.1.1 / §8.2: exactly three lane-D events, produced only by services/save.
// This guards "do not add an event kind" — the set is closed in the design.
describe("core/events lane-D set", () => {
  it("carries exactly the three durable-outcome events (02 §8.2)", () => {
    expect([...LANE_D_EVENTS].sort()).toEqual(
      ["CreatureUnlocked", "MetaUpgradePurchased", "RunResultCommitted"].sort(),
    );
  });

  it("has no duplicate kinds", () => {
    expect(new Set(LANE_D_EVENTS).size).toBe(LANE_D_EVENTS.length);
  });
});
