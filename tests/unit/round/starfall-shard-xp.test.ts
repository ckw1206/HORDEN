/**
 * R-19.7 and R-9.1: a Star Fall shard orb is worth a basic orb scaled by the region XP
 * multiplier, and Survival (stage region index 0) reads as region 1, so the multiplier is
 * 1.0 there, the same clamp the reward step uses.
 */

import { describe, expect, it } from "vitest";
import { starFall } from "@/content/events";
import { idx } from "@/core/ecs";
import type { EntityHandle } from "@/core/ids";
import type { TransformStore } from "@/sim/combat";
import { orbValueAtSpawn } from "@/sim/progression";
import { createRoundScratch } from "@/sim/round";
import { driveRound, fromRoundOne, roundRun } from "./round-harness";

describe("R-19.7 / R-9.1 Star Fall shard value", () => {
  it("a Survival star's shard orbs are worth the region-1 basic orb, not 0.85 of it", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    expect(world.stage.regionIndex).toBe(0);
    const defs = [fromRoundOne(starFall)];
    const scratch = createRoundScratch();
    driveRound(run, defs, 121, scratch);
    const handle = world.round.eventTelegraphHandle as EntityHandle;
    const row = (world.stores.byName.get("Transform") as TransformStore).get(idx(handle))!;
    world.progression.playerX = (row["x"] as number) + 20;
    world.progression.playerZ = row["z"] as number;
    const before = world.progression.orbs.length;

    driveRound(run, defs, 72, scratch);

    const shards = world.progression.orbs.slice(before);
    const xpShards = shards.filter((o) => (o.healAmount ?? 0) === 0);
    expect(xpShards.length).toBeGreaterThan(0);
    const expected = orbValueAtSpawn("basic", 1);
    for (const orb of xpShards) expect(orb.value).toBeCloseTo(expected, 12);
  });
});
