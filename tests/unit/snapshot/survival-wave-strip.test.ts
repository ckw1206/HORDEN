/** D-711: Survival has no waves (R-1.12), so its HUD gets no wave number; Classic still does. */
import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { createUiProjection, publishUiProjection } from "@/sim/snapshot/ui-projection";

function projection(mode: "classic" | "survival") {
  const sim = createRunSim(
    { runSeed: 7, mode, creatureId: "emberling", difficulty: "Normal" },
    loadRunContent(),
    { emit: () => undefined },
  );
  sim.world.stage.state = "WAVE_ACTIVE";
  const out = createUiProjection();
  publishUiProjection(sim, out);
  return out;
}

describe("the wave strip's number", () => {
  it("is absent in Survival and present in Classic", () => {
    expect(projection("survival").waveIndex).toBeUndefined();
    expect(projection("classic").waveIndex).toBeTypeOf("number");
  });
});
