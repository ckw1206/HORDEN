// R-5.14 step 4, R-9.3: a kill that enters DYING on the tick a choice opens is still paid
// after the player takes longer than the R-7.6 DYING window to choose.
import { describe, expect, it } from "vitest";
import { createRunSim } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { deliverLevelUpSelection } from "@/sim/progression";
import { healthStoreFor } from "@/sim/systems/health-system";
import { idx } from "@/core/ecs";

const FRAME = (seq: number) => ({
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq,
});

function run(openLevelUp: boolean) {
  const sim = createRunSim({
    runSeed: 3,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
  const w = sim.world;
  const enemies = w.stores.byName.get("Enemy") as {
    slots(): Iterable<number>;
    get(i: number): { faction: number } | undefined;
  };
  let seq = 0;
  // Step until a live enemy exists.
  let target = -1;
  while (target < 0 && w.tick < 2000) {
    stepSimulation(sim, 1, FRAME(++seq));
    for (const s of enemies.slots()) {
      if (enemies.get(s)?.faction === 0) {
        target = s;
        break;
      }
    }
  }
  expect(target).toBeGreaterThanOrEqual(0);
  const handle = w.handles.handleAt(target);
  const kills0 = Object.values(w.progression.killsByTier).reduce((a, b) => a + b, 0);
  const orbs0 = w.progression.orbs.length;
  // The enemy takes a lethal hit this coming tick: enter DYING as DamageSystem would on tick+1.
  const rec = healthStoreFor(w).peek(handle)!;
  rec.health = 0;
  (rec as { dyingUntilTick: number }).dyingUntilTick = w.tick + 1 + 24;
  // and the same tick crosses an XP threshold (R-9.8 entry).
  if (openLevelUp) w.progression.pendingLevelCount = 1;
  stepSimulation(sim, 1, FRAME(++seq));
  const openedPhase = w.run.phase;
  // The player takes 2 s to choose.
  for (let i = 0; i < 120; i += 1) stepSimulation(sim, 1, FRAME(++seq));
  if (w.progression.levelUpState === "LU_PRESENT")
    deliverLevelUpSelection(w.progression, { kind: "skip" });
  for (let i = 0; i < 5; i += 1) stepSimulation(sim, 1, FRAME(++seq));
  const kills = Object.values(w.progression.killsByTier).reduce((a, b) => a + b, 0) - kills0;
  return { openedPhase, kills, handleStillThere: enemies.get(idx(handle)) !== undefined, orbs0 };
}

describe("kill on the choice-opening tick", () => {
  it("control: without a level-up the dying enemy is tallied", () => {
    const r = run(false);
    expect(r.kills).toBeGreaterThanOrEqual(1);
  });
  it("with a level-up opening the same tick, the kill is still tallied (R-5.14 step 4, R-14.4)", () => {
    const r = run(true);
    expect(r.openedPhase).toBe("LEVEL_UP");
    expect(r.kills).toBeGreaterThanOrEqual(1);
  });
});
