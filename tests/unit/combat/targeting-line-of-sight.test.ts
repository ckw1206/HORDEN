/**
 * R-5.7: with `requireLineOfSight`, a candidate is valid only when the ray from the origin to
 * it is unobstructed by the loaded region's `LAYER_WORLD` solids. The targeting world's
 * `hasLineOfSight` is that ray test.
 */
import { describe, expect, it } from "vitest";
import { makeSim } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { buildTargetingWorld } from "@/sim/systems/targeting-system";
import { createCandidateBuffer } from "@/sim/spatial";
import { staticSetFor } from "@/sim/world";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import { requireRegion, type RegionDef } from "@/content/maps/verdant_wilds";

function harness() {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 7,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
}

describe("TargetingSystem line of sight (R-5.7)", () => {
  it("a ray through a region solid is blocked; beside it and above it the ray is clear", () => {
    const h = harness();
    h.step(1);
    const regionId = h.sim.world.stage.regionId as RegionDef["id"];
    const box = staticSetFor(requireRegion(regionId)).volumes.find(
      (b) => b.blocksLineOfSight && b.maxX - b.minX > 0.5 && b.maxZ - b.minZ > 0.5,
    );
    expect(box, `region ${regionId} has a line-of-sight-blocking obstacle`).toBeDefined();
    const world = buildTargetingWorld(h.sim, createCandidateBuffer());
    const cz = (box!.minZ + box!.maxZ) / 2;
    // The ray runs at the caster's capsule centre, half the capsule above its feet (R-2.7).
    const y = (box!.minY + box!.maxY) / 2 - PLAYER_CAPSULE_HEIGHT_M / 2;

    const from = { x: box!.minX - 3, y, z: cz };
    const to = { x: box!.maxX + 3, y, z: cz };
    expect(world.hasLineOfSight(from, to)).toBe(false);

    const above = box!.maxY + 0.5;
    expect(world.hasLineOfSight({ ...from, y: above }, { ...to, y: above })).toBe(true);

    const short = { x: box!.minX - 1, y, z: cz };
    expect(world.hasLineOfSight(from, short)).toBe(true);
  });
});

describe("TargetingSystem line of sight from a grounded caster (R-5.7)", () => {
  it("a floor-standing box taller than the capsule centre blocks a caster at y = 0", () => {
    const h = harness();
    h.step(1);
    const regionId = h.sim.world.stage.regionId as RegionDef["id"];
    const box = staticSetFor(requireRegion(regionId)).volumes.find(
      (b) => b.blocksLineOfSight && b.minY <= 0 && b.maxY > 1 && b.maxX - b.minX > 0.5,
    );
    expect(box, `region ${regionId} has a floor-standing solid over 1 m`).toBeDefined();
    const world = buildTargetingWorld(h.sim, createCandidateBuffer());
    const cz = (box!.minZ + box!.maxZ) / 2;
    const from = { x: box!.minX - 3, y: 0, z: cz };
    expect(world.hasLineOfSight(from, { x: box!.maxX + 3, y: 0, z: cz })).toBe(false);
    expect(world.hasLineOfSight(from, { x: box!.minX - 1, y: 0, z: cz })).toBe(true);
  });
});
