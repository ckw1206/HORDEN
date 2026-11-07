/**
 * The heal globe (`01` R-9.3, R-19.7, R-7.10, `16` §4.6): the Star Fall impact rolls
 * for one, a globe heals by `ELITE_HEAL_AMOUNT` on collection through `healPlayer`,
 * and the render snapshot publishes it on the `HEAL_GLOBE` lane.
 */

import { describe, expect, it } from "vitest";
import { ELITE_HEAL_AMOUNT } from "@/content/balance";
import { starFall } from "@/content/events";
import type { RoundEventDef } from "@/content/keys";
import { MESH_KIND } from "@/core/contracts";
import { idx } from "@/core/ecs";
import { spawnHealGlobe, spawnXpOrbs } from "@/sim/progression";
import { createRoundScratch } from "@/sim/round";
import { publishRenderSnapshot } from "@/sim/snapshot";
import type { HealthStore } from "@/sim/combat";
import { driveRound, fromRoundOne, roundRun } from "../round/round-harness";

const LANES = 7;

/** Star Fall with its heal-globe chance set to `chance`. */
function starWith(chance: number): RoundEventDef {
  const base = fromRoundOne(starFall);
  return {
    ...base,
    effect: { ...base.effect, params: { ...base.effect.params, healGlobeChance: chance } },
  };
}

function globes(run: ReturnType<typeof roundRun>) {
  return run.sim.world.progression.orbs.filter((o) => (o.healAmount ?? 0) > 0);
}

describe("Star Fall heal-globe roll (R-19.7, R-9.3)", () => {
  it("R-19.7: a successful roll leaves one globe worth the R-9.3 amount at the impact point", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const defs = [starWith(1)];
    const scratch = createRoundScratch();
    driveRound(run, defs, 121, scratch);
    world.progression.playerX = 500; // out of the blast, so the player's position is not the oracle
    const star = world.stores.byName.get("Transform") as {
      get(i: number): Record<string, number> | undefined;
    };
    const handle = world.round.eventTelegraphHandle!;
    const row = star.get(idx(handle))!;
    expect(globes(run)).toHaveLength(0);
    driveRound(run, defs, 72, scratch);
    const found = globes(run);
    expect(found).toHaveLength(1);
    expect(found[0]!.healAmount).toBe(ELITE_HEAL_AMOUNT);
    expect(found[0]!.value).toBe(0);
    expect(found[0]!.x).toBe(row["x"]);
    expect(found[0]!.z).toBe(row["z"]);
  });

  it("R-19.7: a failed roll leaves no globe", () => {
    const run = roundRun("survival");
    const defs = [starWith(0)];
    const scratch = createRoundScratch();
    driveRound(run, defs, 121 + 72, scratch);
    expect(globes(run)).toHaveLength(0);
  });
});

describe("heal globe pickup (R-9.3, R-7.10)", () => {
  it("R-9.3: collecting a globe heals ELITE_HEAL_AMOUNT, removes it and frees its pool slot", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const record = (world.stores.byName.get("Health") as HealthStore).recordFor(
      world.handles.handleAt(1),
    );
    record.health = 20;
    spawnHealGlobe(
      world.progression,
      ELITE_HEAL_AMOUNT,
      world.progression.playerX,
      world.progression.playerZ,
    );
    expect(globes(run)).toHaveLength(1);

    run.step(1);
    expect(record.health).toBe(20 + ELITE_HEAL_AMOUNT);
    expect(globes(run)).toHaveLength(0);
    expect(world.progression.orbs).toHaveLength(0);
  });

  it("R-9.3: a globe out of pickup range stays and heals nothing", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    const record = (world.stores.byName.get("Health") as HealthStore).recordFor(
      world.handles.handleAt(1),
    );
    record.health = 20;
    spawnHealGlobe(
      world.progression,
      ELITE_HEAL_AMOUNT,
      world.progression.playerX + 40,
      world.progression.playerZ,
    );
    run.step(5);
    expect(record.health).toBeLessThan(21); // only the base regeneration, far below a globe heal
    expect(globes(run)).toHaveLength(1);
  });
});

describe("heal globe lane (16 §12.1)", () => {
  it("publishes a globe on the HEAL_GLOBE lane and an XP orb on the XP_ORB lane", () => {
    const run = roundRun("survival");
    const { world } = run.sim;
    spawnHealGlobe(world.progression, ELITE_HEAL_AMOUNT, 30, 0);
    spawnXpOrbs(world.progression, "basic", 1, 1, -30, 0);
    const entities = publishRenderSnapshot(run.sim, 0).entities;
    const lanes: number[] = [];
    for (let i = 0; i < entities.length; i += LANES) lanes.push(entities[i + 5]!);
    expect(lanes.filter((l) => l === MESH_KIND.HEAL_GLOBE)).toHaveLength(1);
    expect(lanes.filter((l) => l === MESH_KIND.XP_ORB)).toHaveLength(1);
  });
});
