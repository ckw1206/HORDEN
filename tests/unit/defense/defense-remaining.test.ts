/**
 * Vigil of Solenne (D-682): the HUD's remaining-monster count. A round's monsters are written as
 * spawn requests at the end of one tick and only become enemies at the start of the next, so a
 * count of "planned less released plus alive" dropped by each batch for one tick and came back:
 * the number flickered while the round was being released. The view counts the queued requests
 * too, so the number starts at the round's total and only ever falls.
 */
import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { buildDefenseView } from "@/app/run/defense-view";
import { stepSimulation } from "@/sim";
import { DEFENSE } from "@/content/defense";
import type { InputFrame } from "@/core/input";

const IDLE: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

describe("defense view: remaining monsters", () => {
  it("shows the round's total from the first assault tick and never rises while it is released", () => {
    const sim = createRunSim(
      { runSeed: 41, mode: "defense", creatureId: "emberling", difficulty: "Normal" },
      loadRunContent(),
    );
    while (sim.defense?.phase !== "ASSAULT") stepSimulation(sim, 1, IDLE);
    const planned = sim.defense.planned;
    expect(planned).toBeGreaterThan(0);
    let last = buildDefenseView(sim)!.remaining;
    expect(last).toBe(planned);
    let rises = 0;
    let releases = 0;
    // The whole release window and a little more: every batch is written and realised in it.
    for (
      let i = 0;
      i < (DEFENSE.spawnWindowS + 5) * 60 && sim.defense.phase === "ASSAULT";
      i += 1
    ) {
      const before = sim.defense.released;
      stepSimulation(sim, 1, IDLE);
      if (sim.defense.released !== before) releases += 1;
      const now = buildDefenseView(sim)!.remaining;
      if (now > last) rises += 1;
      last = now;
    }
    expect(releases).toBeGreaterThan(1);
    expect(rises).toBe(0);
  });
});
