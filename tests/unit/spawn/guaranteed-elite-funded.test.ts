/**
 * D-711: `R-1.7`'s guaranteed elite is funded by the shipped catalogue (which has no elite row, so it
 * was never spawned before), and Survival's elite window brings one too. The Stormshell, whose
 * Thunder Stomp the goddess mode's mini boss shows, then meets the player in Survival.
 */
import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { eliteDefForArchetypeCode } from "@/sim/combat/elite-codes";
import { PlayBot, driveRun } from "../../harness/play-bot";

/** Whether an `elite_stormshell` is realised in the first `seconds` of a Survival run. */
function stormshellWithin(seed: number, seconds: number): boolean {
  const sim = createRunSim(
    { runSeed: seed, mode: "survival", creatureId: "emberling", difficulty: "Normal" },
    loadRunContent(),
    { emit: () => undefined },
  );
  const enemies = sim.world.stores.byName.get("Enemy") as {
    slots(): Iterable<number>;
    archetypeCodeAt(i: number): number | undefined;
  };
  let found = false;
  driveRun(sim, new PlayBot(sim, loadRunContent(), "normal"), (f) => stepSimulation(sim, 1, f), {
    maxTicks: seconds * 60,
    onTick: () => {
      for (const slot of enemies.slots()) {
        const code = enemies.archetypeCodeAt(slot);
        if (code !== undefined && eliteDefForArchetypeCode(code)?.id === "elite_stormshell")
          found = true;
      }
      return found;
    },
  });
  return found;
}

describe("D-711: the guaranteed elite reaches Survival", () => {
  it("brings a Stormshell in the first elite window of some of six seeds", () => {
    const seeds = [1, 2, 3, 4, 5, 6];
    expect(seeds.filter((s) => stormshellWithin(s, 75)).length).toBeGreaterThan(0);
  }, 120_000);
});
