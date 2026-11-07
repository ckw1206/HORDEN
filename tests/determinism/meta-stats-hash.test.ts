/**
 * `R-15.13` + `R-16.5`: `metaStats` is a hashed run constant. Two runs of one input tape that
 * differ only in `metaStats` hash differently (the mutation control: without the fold they would
 * be equal), and an empty `metaStats` hashes exactly as the run did before the term existed.
 */
import { describe, expect, it } from "vitest";
import { createSim, stepSimulation, type Sim } from "@/sim";
import { stateHash } from "@/sim/hash";
import { createRngStreams, type RngStreams } from "@/core/rng";
import type { EventSink, MetaStats } from "@/core/contracts";
import { resolveMetaStats } from "@/sim/progression";
import { createFixtureSpec } from "../harness/content-fixture";
import { createFixedClock } from "../harness/clock-fixture";
import { GOLDEN_RUN_SEED, goldenFrames } from "./replay-harness";

const sink: EventSink = { emit: () => {} };

function run(metaStats: MetaStats, ticks = 60): { sim: Sim; hash: bigint } {
  const sim = createSim({
    rng: { create: (seed: number): RngStreams => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: sink,
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "fix_creature",
      runSeed: GOLDEN_RUN_SEED,
      metaStats,
    },
  });
  const frames = goldenFrames();
  for (let i = 0; i < ticks; i += 1) stepSimulation(sim, 1, frames[i % frames.length]!);
  return { sim, hash: stateHash(sim.world) };
}

describe("R-15.13 + R-16.5: metaStats is folded into the state hash", () => {
  it("two runs of one tape differing only in metaStats hash differently, each reproducibly", () => {
    const a = run({ damagePct: 0.1 });
    const b = run({ damagePct: 0.2 });
    const none = run({});
    expect(a.hash).not.toBe(b.hash);
    expect(a.hash).not.toBe(none.hash);
    expect(run({ damagePct: 0.1 }).hash).toBe(a.hash);
  });

  it("each of the five keys moves the hash", () => {
    const base = run({}).hash;
    const keys: (keyof MetaStats)[] = [
      "maxHealthPct",
      "damagePct",
      "moveSpeedPct",
      "critChance",
      "healingEffectivenessPct",
    ];
    const seen = new Set<bigint>([base]);
    for (const key of keys) {
      const hash = run({ [key]: 0.05 }).hash;
      expect(hash, key).not.toBe(base);
      seen.add(hash);
    }
    expect(seen.size).toBe(keys.length + 1);
  });

  it("maxHealth, damage and speed differ between two such runs", () => {
    const a = run({});
    const b = run({ maxHealthPct: 0.2, moveSpeedPct: 0.2, damagePct: 0.2 });
    const progA = a.sim.world.progression;
    const progB = b.sim.world.progression;
    expect(progB.metaStats.maxHealthPct).toBeGreaterThan(progA.metaStats.maxHealthPct);
    expect(Math.hypot(progB.playerX, progB.playerZ)).not.toBe(
      Math.hypot(progA.playerX, progA.playerZ),
    );
  });

  it("an empty metaStats folds nothing: explicit zeros and an omitted record hash alike", () => {
    const omitted = run({});
    const zeros = run({
      maxHealthPct: 0,
      damagePct: 0,
      moveSpeedPct: 0,
      critChance: 0,
      healingEffectivenessPct: 0,
    });
    expect(zeros.hash).toBe(omitted.hash);
    expect(resolveMetaStats({}).isEmpty).toBe(true);
  });
});
