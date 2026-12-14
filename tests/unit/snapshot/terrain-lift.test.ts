/**
 * D-672, D-711: the sim moves on the floor and platforms, so a body on a hill is drawn on the
 * terrain under it, not inside the hill. The player and a monster both stand on the slope.
 */
import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { requireRegion } from "@/content/maps";
import { drainSpawnRequests } from "@/sim/spawn";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { groundFor, sampleGroundHeight, terrainLiftAt } from "@/sim/world";

const LANES = 7;

function ashenSim() {
  return createRunSim(
    {
      runSeed: 7,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
      mapId: "map_ashen_highlands",
    },
    loadRunContent(),
    { emit: () => undefined },
  );
}

/** A point on a hill (no platform under it) and its ground height. */
function hillPoint(regionId: string): { x: number; z: number; y: number } {
  const ground = groundFor(requireRegion(regionId as never));
  let best = { x: 0, z: 0, y: 0 };
  for (let x = -100; x <= 100; x += 4) {
    const z = 100;
    const lift = terrainLiftAt(ground, x, z);
    if (lift > best.y) best = { x, z, y: sampleGroundHeight(ground, x, z) };
  }
  return best;
}

describe("terrain: bodies stand on the hills", () => {
  it("draws the player and a monster on the hill, not inside it", () => {
    const sim = ashenSim();
    const hill = hillPoint(sim.world.stage.regionId);
    expect(hill.y).toBeGreaterThan(1);

    const run = sim.world.progression;
    run.playerX = hill.x;
    run.playerZ = hill.z;
    run.playerY = 0;

    const requests = sim.spawnScratch.requests;
    requests.count = 1;
    requests.archetypeIds[0] = "basic_crawler" as never;
    requests.xs[0] = hill.x + 2;
    requests.ys[0] = 0;
    requests.zs[0] = hill.z;
    requests.costs[0] = 1;
    requests.promotions[0] = 0;
    requests.usedAnchor[0] = false;
    requests.ds[0] = 1;
    expect(drainSpawnRequests(sim.world, requests, sim.spawnDrainScratch)).toBe(1);

    const snap = publishRenderSnapshot(sim, 0);
    expect(snap.player.y).toBeCloseTo(hill.y, 6);

    const ground = groundFor(requireRegion(sim.world.stage.regionId as never));
    let monster = NaN;
    for (let r = 0; r < snap.entityHandles.length; r += 1) {
      const x = snap.entities[r * LANES + 1]!;
      const z = snap.entities[r * LANES + 3]!;
      if (snap.entityHandles[r] !== snap.player.handle && Math.abs(z - hill.z) < 1e-6 && x > hill.x)
        monster = snap.entities[r * LANES + 2]! - sampleGroundHeight(ground, x, z);
    }
    expect(monster).toBeCloseTo(0, 6);
  });
});
