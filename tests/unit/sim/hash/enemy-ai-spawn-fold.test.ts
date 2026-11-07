/**
 * R-16.5 step 2b: the state that crosses a tick boundary outside the `02` §4.4
 * stores reaches the hash. Two members carry it:
 *
 * - `world.spawnRequests` — filled by the director (order 300) and the round
 *   effects (order 1375), realised by the drain (order 250) on the next tick from
 *   the placement, promotion and `R-11.5` `D` it carries (R-11.6, R-11.13);
 * - `world.enemyAi` — the AI records the movement, attack and hit-reaction systems
 *   read on later ticks: the `R-11.6` damage and move speed, the neighbours the
 *   last think found (R-11.7, R-11.8), the module memory (06 §3.1).
 *
 * Each case mutates one field of a live world and asserts the digest moves at
 * once; the controls mutate storage the sim never reads and assert it does not.
 */

import { describe, expect, it } from "vitest";
import type { EnemyDefId } from "@/core/ids";
import { makeSim, type SimHarness } from "../../../harness/make-sim";
import { createFixtureSpec } from "../../../harness/content-fixture";
import { aiRecordsFor } from "@/sim/ai/enemy-ai-registry";
import type { EnemyAiRecord } from "@/sim/ai/enemy-ai-core";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";

function build(mode: "classic" | "survival" = "survival"): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: 4242,
    mode,
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
}

/** Step until the director has left requests for the next tick's drain. */
function withPendingRequests(): SimHarness {
  const h = build();
  for (let t = 0; t < 600; t += 1) {
    h.step(1);
    if (h.sim.world.spawnRequests.count > 0) return h;
  }
  throw new Error("no tick ended with a pending spawn request");
}

/** A sim with a tight pack of crawlers realised through the drain, stepped past a think cycle. */
function withPack(): SimHarness {
  const h = build("classic");
  const requests = createSpawnRequestBuffer();
  for (let n = 0; n < 9; n += 1) {
    requests.archetypeIds[n] = "basic_crawler" as EnemyDefId;
    requests.xs[n] = 6 + (n % 3) * 0.3;
    requests.zs[n] = Math.floor(n / 3) * 0.3;
    requests.ds[n] = 1;
  }
  requests.count = 9;
  drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);
  h.step(12);
  return h;
}

function liveRecords(h: SimHarness): EnemyAiRecord[] {
  return aiRecordsFor(h.sim.world).filter((r): r is EnemyAiRecord => r !== undefined);
}

describe("R-16.5: pending spawn requests are folded (R-11.13, R-11.6)", () => {
  it("the director writes into the world's own buffer", () => {
    const h = build();
    expect(h.sim.spawnScratch.requests).toBe(h.sim.world.spawnRequests);
  });

  it("mutating requests.ds[0] while a request is pending changes the hash at once", () => {
    const h = withPendingRequests();
    const h0 = h.hash();
    h.sim.world.spawnRequests.ds[0] = (h.sim.world.spawnRequests.ds[0] as number) + 0.5;
    expect(h.hash()).not.toBe(h0);
  });

  it("every column of a pending row reaches the hash", () => {
    const h = withPendingRequests();
    const buffer = h.sim.world.spawnRequests;
    const mutations: readonly (readonly [string, () => void])[] = [
      ["archetypeIds", () => (buffer.archetypeIds[0] = "tank_bulwark" as EnemyDefId)],
      ["xs", () => (buffer.xs[0] = (buffer.xs[0] as number) + 1)],
      ["ys", () => (buffer.ys[0] = (buffer.ys[0] as number) + 1)],
      ["zs", () => (buffer.zs[0] = (buffer.zs[0] as number) + 1)],
      ["costs", () => (buffer.costs[0] = (buffer.costs[0] as number) + 1)],
      ["promotions", () => (buffer.promotions[0] = (buffer.promotions[0] as number) + 1)],
      ["usedAnchor", () => (buffer.usedAnchor[0] = !buffer.usedAnchor[0])],
    ];
    for (const [column, mutate] of mutations) {
      const h0 = h.hash();
      mutate();
      expect(h.hash(), `${column} does not reach the hash`).not.toBe(h0);
    }
  });

  it("a row past count is stale and not folded", () => {
    const h = withPendingRequests();
    const buffer = h.sim.world.spawnRequests;
    const h0 = h.hash();
    buffer.ds[buffer.count] = 123;
    expect(h.hash()).toBe(h0);
  });
});

describe("R-16.5: the enemy AI records are folded (R-11.6, R-11.7, 06 §3.1)", () => {
  it("mutating a record's damage changes the hash at once", () => {
    const h = withPack();
    const record = liveRecords(h)[0]!;
    const h0 = h.hash();
    record.damage = (record.damage ?? 0) + 1;
    expect(h.hash()).not.toBe(h0);
  });

  it("mutating a record's moveSpeed changes the hash at once", () => {
    const h = withPack();
    const record = liveRecords(h)[0]!;
    const h0 = h.hash();
    record.moveSpeed += 0.25;
    expect(h.hash()).not.toBe(h0);
  });

  it("mutating a stored neighbour's position changes the hash at once", () => {
    const h = withPack();
    const record = liveRecords(h).find((r) => r.neighbours.length > 0);
    expect(record, "the pack produced no neighbours").toBeDefined();
    const neighbour = record!.neighbours[0] as { position: { x: number } };
    const h0 = h.hash();
    neighbour.position.x += 0.1;
    expect(h.hash()).not.toBe(h0);
  });

  it("mutating a record's behaviour memory changes the hash at once", () => {
    const h = withPack();
    const record = liveRecords(h)[0]!;
    const h0 = h.hash();
    record.behaviourMemory += 1;
    expect(h.hash()).not.toBe(h0);
  });

  it("the neighbour pool past the live neighbours is storage, not folded", () => {
    const h = withPack();
    const record = liveRecords(h)[0]!;
    const h0 = h.hash();
    record.neighbourPool.push({ handle: 999 as never, position: { x: 9, y: 0, z: 9 } });
    expect(h.hash()).toBe(h0);
  });
});
