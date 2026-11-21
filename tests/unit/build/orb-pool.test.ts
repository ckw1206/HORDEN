/**
 * `tests/unit/build/orb-pool` — the run's XP-orb pool (`13` §5.5 "Orb",
 * `R-18.17`, `R-9.1`–`R-9.3`, `R-16.5`).
 *
 * Two properties: the pool invariant (take every slot, release every slot, no
 * live object and an unchanged capacity), and that which slot a spawn reuses
 * changes no `R-16.5` hash.
 */

import { describe, expect, it } from "vitest";

import { POOL_CAPACITIES } from "@/sim/ecs/pools";
import {
  createRunProgression,
  spawnXpOrbs,
  stepOrbCollection,
  type OrbState,
} from "@/sim/progression";

import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

const DT = 1 / 60;

describe("R-18.17 the XP-orb pool", () => {
  it("R-18.17: allocate every slot, release every slot, zero live and capacity unchanged", () => {
    const run = createRunProgression();
    const pool = run.orbPool.pool;
    const capacity = pool.capacity;
    expect(capacity).toBe(POOL_CAPACITIES.orb);

    spawnXpOrbs(run, "basic", 1, capacity, 0, 0);
    expect(pool.liveCount).toBe(capacity);
    expect(run.orbs.length).toBe(capacity);

    // `R-18.17`: an exhausted pool drops and counts; nothing is allocated.
    spawnXpOrbs(run, "basic", 1, 3, 0, 0);
    expect(run.orbs.length).toBe(capacity);
    expect(run.orbPool.droppedAtCapacity).toBe(3);

    // The player stands on every orb, so one collection pass releases them all.
    stepOrbCollection(run, 0, DT);
    expect(run.orbs.length).toBe(0);
    expect(pool.liveCount).toBe(0);
    expect(pool.capacity).toBe(capacity);
    // `R-9.1` basic row: 3 XP per orb, all of it awarded.
    expect(run.level > 1 || run.xpTotal > 0).toBe(true);
  });

  it("R-9.1: a reused slot carries only its new orb's fields", () => {
    const run = createRunProgression();
    spawnXpOrbs(run, "tank", 3, 1, 1, 1);
    const first = run.orbs[0]!;
    first.magnetState = "pulled";
    stepOrbCollection(run, 0, DT);
    expect(run.orbs.length).toBe(0);

    run.playerX = 500;
    spawnXpOrbs(run, "basic", 1, 1, 30, 40);
    const reused = run.orbs[0]!;
    // The pool is LIFO, so the released object is the one handed out again.
    expect(reused).toBe(first);
    expect(reused.value).toBe(4);
    expect(reused.magnetState).toBe("idle");
    expect(reused.x).toBe(30);
    expect(reused.y).toBe(0);
    expect(reused.z).toBe(40);
  });

  it("R-23.30, R-9.4: a reused slot that was vacuumed comes back idle", () => {
    const run = createRunProgression();
    spawnXpOrbs(run, "basic", 1, 1, 0, 0);
    const first = run.orbs[0]!;
    first.magnetState = "vacuumed";
    stepOrbCollection(run, 0, DT);
    expect(run.orbs.length).toBe(0);

    run.playerX = 500;
    spawnXpOrbs(run, "basic", 1, 1, 30, 40);
    const reused = run.orbs[0]!;
    expect(reused).toBe(first);
    expect(reused.magnetState).toBe("idle");
  });
});

describe("R-16.5 orb slot reuse changes no hash", () => {
  function harness(): SimHarness {
    return makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0x0f0f_0f0f,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Normal",
    });
  }

  it("R-16.5: two runs whose pools hand out different slots hash identically", () => {
    const a = harness();
    const b = harness();

    // Reorder run B's free list and leave garbage in the slots it will reuse.
    const pool = b.sim.world.progression.orbPool.pool;
    const churned: OrbState[] = [];
    for (let i = 0; i < 5; i += 1) {
      const orb = pool.acquire()!;
      orb.value = 999;
      orb.magnetState = "pulled";
      orb.x = -7;
      orb.y = 4;
      orb.z = 11;
      churned.push(orb);
    }
    for (const k of [2, 4, 0, 3, 1]) pool.release(churned[k]!);
    expect(pool.liveCount).toBe(0);

    let firstOrbB: OrbState | undefined;
    let spawned = false;
    for (let t = 0; t < 6000; t += 1) {
      a.step(1);
      b.step(1);
      const orbsB = b.sim.world.progression.orbs;
      if (firstOrbB === undefined && orbsB.length > 0) firstOrbB = orbsB[0];
      if (orbsB.length > 0) spawned = true;
      if (t % 250 === 0) expect(b.hash()).toBe(a.hash());
      if (a.sim.world.run.phase !== "RUN_ACTIVE") break;
    }
    expect(b.hash()).toBe(a.hash());

    // Non-vacuity: kills spawned orbs, and run B's first one reused the last
    // slot released above (LIFO), a different slot from run A's first.
    expect(spawned).toBe(true);
    expect(firstOrbB).toBe(churned[1]);
  });
});
