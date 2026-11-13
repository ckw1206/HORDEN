import { describe, expect, it } from "vitest";
import { CAM_PITCH_MAX_RAD, CAM_PITCH_MIN_RAD } from "@/core/contracts";

// Rules protected: R-4.2 (the pitch clamp values, `01` §17 appendix). These exports are
// the single source both consumers bind to: `services/input` clamps its accumulator to
// them and `render` clamps the rig to them.

describe("camera contracts — R-4.2", () => {
  it("the R-4.2 clamp is -35° to +65°", () => {
    expect(CAM_PITCH_MIN_RAD).toBeCloseTo(-0.6109, 4);
    expect(CAM_PITCH_MAX_RAD).toBeCloseTo(1.1345, 4);
  });
});
