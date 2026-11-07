/**
 * `AGENTS.md` §4: the enemy think is on the fixed-timestep path, so it allocates
 * nothing. Measured as **reuse**: the `BehaviourInput` a module receives, its
 * vectors, and an enemy's neighbour objects are the same objects on every think.
 * A think that built them as literals hands out new identities and fails here.
 * The input buffers are also per sim (`02` §2.3): two sims never share one.
 */

import { describe, expect, it } from "vitest";
import type { EntityHandle } from "@/core/ecs";
import type { EnemyDefId } from "@/core/ids";
import { makeSim, type SimHarness } from "../../harness/make-sim";
import { createFixtureSpec } from "../../harness/content-fixture";
import { aiRecordFor, attachEnemy } from "@/sim/ai/enemy-ai-registry";
import type {
  BehaviourFactory,
  BehaviourInput,
  BehaviourIntent,
  Neighbour,
} from "@/sim/ai/behaviours/behaviour";
import { createSpawnRequestBuffer, drainSpawnRequests } from "@/sim/spawn";

function build(seed: number): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
}

const STILL: BehaviourIntent = Object.freeze({
  desiredVelocity: Object.freeze({ x: 0, y: 0, z: 0 }),
  facing: Object.freeze({ x: 0, y: 0, z: 1 }),
  attack: null,
});

/** A behaviour that records the input object and its vectors on every think. */
function spy(seen: { inputs: BehaviourInput[]; selfPos: unknown[] }): BehaviourFactory {
  return () => ({
    kind: "pursue_melee",
    init(): void {},
    think(_e: EntityHandle, input: BehaviourInput): BehaviourIntent {
      seen.inputs.push(input);
      seen.selfPos.push(input.selfPos);
      return STILL;
    },
    exit(): void {},
  });
}

/** Realise a tight pack of three crawlers, then give each the spy behaviour. */
function packWithSpy(
  h: SimHarness,
  seen: { inputs: BehaviourInput[]; selfPos: unknown[] },
): EntityHandle[] {
  const requests = createSpawnRequestBuffer();
  for (let n = 0; n < 3; n += 1) {
    requests.archetypeIds[n] = "basic_crawler" as EnemyDefId;
    requests.xs[n] = 8 + n * 0.3;
    requests.zs[n] = 0;
    requests.ds[n] = 1;
  }
  requests.count = 3;
  drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);
  const handles: EntityHandle[] = [];
  for (let slot = 0; slot < h.sim.world.enemyAi.records.length; slot += 1) {
    const record = h.sim.world.enemyAi.records[slot];
    if (record === undefined) continue;
    attachEnemy(
      h.sim.world,
      record.handle,
      8,
      0,
      record.moveSpeed,
      spy(seen),
      {} as Parameters<BehaviourFactory>[0],
    );
    handles.push(record.handle);
  }
  return handles;
}

describe("the enemy think reuses its buffers (AGENTS.md §4, 02 §2.3)", () => {
  it("hands every think the same input object and vectors, and keeps neighbour objects", () => {
    const h = build(1);
    const seen = { inputs: [] as BehaviourInput[], selfPos: [] as unknown[] };
    const handles = packWithSpy(h, seen);

    h.step(6);
    const first = aiRecordFor(h.sim.world, handles[0]!)!;
    const firstNeighbours: Neighbour[] = [...first.neighbours];
    expect(firstNeighbours.length, "the pack is tight enough to have neighbours").toBeGreaterThan(
      0,
    );
    h.step(6);

    expect(seen.inputs.length, "every enemy thought at least twice").toBeGreaterThanOrEqual(6);
    for (const input of seen.inputs) expect(input).toBe(seen.inputs[0]);
    for (const selfPos of seen.selfPos) expect(selfPos).toBe(seen.selfPos[0]);
    // The same enemy's next think rewrote its neighbour objects in place.
    for (let i = 0; i < firstNeighbours.length && i < first.neighbours.length; i += 1) {
      expect(first.neighbours[i]).toBe(firstNeighbours[i]);
    }
  });

  it("gives two sims two input objects", () => {
    const a = build(1);
    const b = build(2);
    const seenA = { inputs: [] as BehaviourInput[], selfPos: [] as unknown[] };
    const seenB = { inputs: [] as BehaviourInput[], selfPos: [] as unknown[] };
    packWithSpy(a, seenA);
    packWithSpy(b, seenB);
    a.step(6);
    b.step(6);
    expect(seenA.inputs[0]).toBeDefined();
    expect(seenA.inputs[0]).not.toBe(seenB.inputs[0]);
  });
});
