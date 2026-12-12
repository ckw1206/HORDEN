/**
 * R-11.15: the spawn ring is centred on the player. The director must read the player's live
 * position, not the origin.
 */
import { describe, expect, it } from "vitest";
import { createSim, type SimDeps } from "@/sim";
import { createRngStreams } from "@/core/rng";
import { SpawnSystem } from "@/sim/systems/spawn-system";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

function ringCentre(px: number, pz: number): { x: number; z: number; n: number } {
  const deps: SimDeps = {
    rng: { create: (seed: number) => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: { emit: () => undefined },
    config: { mode: "classic", difficulty: "Normal", creatureId: "fix_creature", runSeed: 11 },
  };
  const sim = createSim(deps);
  sim.world.progression.playerX = px;
  sim.world.progression.playerZ = pz;
  let sx = 0;
  let sz = 0;
  let n = 0;
  for (let t = 0; t < 1200 && n < 12; t += 1) {
    sim.world.tick += 1;
    sim.world.run.runTimeS += 1 / 60;
    SpawnSystem.run(sim, sim.world.input);
    const r = sim.spawnScratch.requests;
    for (let i = 0; i < r.count; i += 1) {
      sx += r.xs[i]!;
      sz += r.zs[i]!;
      n += 1;
    }
    r.count = 0;
  }
  return { x: sx / n, z: sz / n, n };
}

describe("spawn ring placement", () => {
  it("centres on the player's position", () => {
    const at = ringCentre(20, -15);
    expect(at.n).toBeGreaterThan(5);
    expect(at.x).toBeGreaterThan(10);
    expect(at.z).toBeLessThan(-5);
  });
});
