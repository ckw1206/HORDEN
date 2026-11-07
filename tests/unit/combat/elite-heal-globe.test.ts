/**
 * `R-9.3` — an elite's death additionally drops a heal globe with probability
 * `ELITE_HEAL_GLOBE_CHANCE`, healing `ELITE_HEAL_AMOUNT` on pickup. The roll is
 * one seeded draw per elite kill; a non-elite never draws.
 */
import { describe, expect, it } from "vitest";
import { ELITE_HEAL_AMOUNT } from "@/content/balance";
import { createRngStreams } from "@/core/rng";
import {
  ELITE_HEAL_GLOBE_CHANCE,
  createRewardLedger,
  grantKillRewards,
  type KillRewardClaim,
} from "@/sim/combat/drops";
import { createSim, type SimDeps } from "@/sim";
import { progressionFor, spawnHealGlobe, spawnXpOrbs, stepOrbCollection } from "@/sim/progression";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

function run() {
  const deps: SimDeps = {
    rng: { create: (seed: number) => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: { emit: () => undefined },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "emberling",
      runSeed: 7,
      metaStats: {},
    },
  };
  return progressionFor(createSim(deps).world);
}

function claim(overrides: Partial<KillRewardClaim>): KillRewardClaim {
  return {
    tier: "elite",
    xpOrbCount: 1,
    essenceValue: 5,
    essenceDropChance: 1.0,
    isElite: true,
    lootTableId: undefined,
    x: 6,
    z: -2,
    ...overrides,
  };
}

function stream(value: number) {
  const state = {
    draws: 0,
    nextFloat(): number {
      state.draws += 1;
      return value;
    },
  };
  return state;
}

/** Orbs on the run that are heal globes. */
function globes(r: ReturnType<typeof run>) {
  return r.orbs.filter((o) => (o.healAmount ?? 0) > 0);
}

describe("R-9.3 elite heal globe", () => {
  it("R-9.3: a successful roll spawns one globe healing ELITE_HEAL_AMOUNT where the elite fell", () => {
    const r = run();
    const rng = stream(ELITE_HEAL_GLOBE_CHANCE - 0.01);
    grantKillRewards(claim({}), r, 1, createRewardLedger(), rng, spawnXpOrbs, spawnHealGlobe);
    const found = globes(r);
    expect(found).toHaveLength(1);
    expect(found[0]!.healAmount).toBe(ELITE_HEAL_AMOUNT);
    expect(found[0]!.x).toBe(6);
    expect(found[0]!.z).toBe(-2);
  });

  it("R-9.3: a failed roll spawns no globe, and the roll is one draw either way", () => {
    const r = run();
    const rng = stream(ELITE_HEAL_GLOBE_CHANCE);
    grantKillRewards(claim({}), r, 1, createRewardLedger(), rng, spawnXpOrbs, spawnHealGlobe);
    expect(globes(r)).toHaveLength(0);
    expect(rng.draws).toBe(1);

    const hit = run();
    const hitRng = stream(0);
    grantKillRewards(claim({}), hit, 1, createRewardLedger(), hitRng, spawnXpOrbs, spawnHealGlobe);
    expect(hitRng.draws).toBe(1);
  });

  it("R-9.3: the roll does not depend on the record naming a loot table, and a table adds no second draw", () => {
    const r = run();
    const rng = stream(0);
    grantKillRewards(
      claim({ lootTableId: "loot.elite" as KillRewardClaim["lootTableId"] }),
      r,
      1,
      createRewardLedger(),
      rng,
      spawnXpOrbs,
      spawnHealGlobe,
    );
    expect(rng.draws).toBe(1);
    expect(globes(r)).toHaveLength(1);
  });

  it("R-9.3: a non-elite kill never rolls and never drops a globe", () => {
    const r = run();
    const rng = stream(0);
    grantKillRewards(
      claim({ isElite: false, tier: "basic" }),
      r,
      1,
      createRewardLedger(),
      rng,
      spawnXpOrbs,
      spawnHealGlobe,
    );
    expect(rng.draws).toBe(0);
    expect(globes(r)).toHaveLength(0);
  });

  it("R-9.3: the globe is collectable and reports the heal it carries", () => {
    const r = run();
    r.playerX = 6;
    r.playerZ = -2;
    grantKillRewards(claim({}), r, 1, createRewardLedger(), stream(0), spawnXpOrbs, spawnHealGlobe);
    const heal = stepOrbCollection(r, 0, 1 / 60);
    expect(heal).toBe(ELITE_HEAL_AMOUNT);
  });
});
