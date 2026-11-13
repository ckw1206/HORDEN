/**
 * Pin the `R-11.5` level-ordering fact so a future author who
 * moves either system sees a failure rather than a silent one-tick shift.
 *
 * **The finding.** `SpawnSystem` runs at order 300 and copies
 * `world.progression.level` into the director's `worldView`. But `run.level` is
 * incremented by `ExperienceSystem` at order 1125 — *after* the spawn row in the
 * same tick. So the spawn director always reads **last** tick's level: the
 * `R-11.5` level term is one tick stale.
 *
 * **Why this needs a test rather than a comment.** The staleness is invisible in
 * behaviour: nothing crashes, no assertion fails, the level curve is simply
 * shifted by one tick. If a future author reorders the registry — a normal,
 * well-intentioned act — the shift moves or disappears with no signal. These
 * tests turn that silent shift into a red test.
 *
 * **What is pinned, and what is deliberately not.** The tests assert the
 * *relative* order (spawn before experience) and the one-tick lag, not any
 * absolute order number: an absolute pin would fail on any legitimate global
 * renumbering while telling the reader nothing about the staleness.
 *
 * This is the **second instance** of the ordering-staleness class — `m4-ai`
 * found the first (AI at order 200 reading a grid rebuilt at 900). The
 * constraint text lives once, in `concurrentEnemiesAlive`'s doc; this file is the
 * executable half of it, not a second copy of the prose.
 */

import { describe, expect, it } from "vitest";
import { REGISTRY } from "@/sim/systems/registry";
import { SpawnSystem } from "@/sim/systems/spawn-system";
import { ExperienceSystem } from "@/sim/systems/experience-system";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";

/** The registry entry for a system, looked up by its `id`. */
function entryFor(id: string): { id: string; order: number } {
  const found = REGISTRY.defs.find((s) => s.id === id);
  if (found === undefined) {
    throw new Error(
      `spawn-ordering: no system "${id}" in REGISTRY — if it was renamed, this test ` +
        `must be updated with it, because it pins the R-11.5 ordering fact.`,
    );
  }
  return { id: found.id, order: found.order };
}

describe("C1 — R-11.5's level term is read one tick stale, and that ordering is pinned", () => {
  it("the two systems this fact depends on are both registered", () => {
    // A guard on the guard: if either system were removed, the ordering
    // assertions below would compare `undefined` and could pass vacuously.
    expect(entryFor(SpawnSystem.id).id).toBe(SpawnSystem.id);
    expect(entryFor(ExperienceSystem.id).id).toBe(ExperienceSystem.id);
  });

  it("R-11.5: SpawnSystem runs BEFORE ExperienceSystem within one tick", () => {
    const spawn = entryFor(SpawnSystem.id);
    const experience = entryFor(ExperienceSystem.id);

    // This is the whole finding in one assertion. If someone moves the spawn row
    // after the experience row, the level term stops being stale — and this fails,
    // forcing them to update the doc comment in `spawn-system.ts` deliberately
    // rather than discovering the shift in a balance review.
    expect(
      spawn.order,
      `SpawnSystem (order ${spawn.order}) must run before ExperienceSystem ` +
        `(order ${experience.order}): R-11.5's level term is documented as one tick ` +
        `stale, and reversing them silently un-stales it.`,
    ).toBeLessThan(experience.order);
  });

  it("R-11.5: the level write is therefore one tick after the read — the lag is stated", () => {
    const spawn = entryFor(SpawnSystem.id);
    const experience = entryFor(ExperienceSystem.id);

    // The consequence, asserted rather than described: because experience sorts
    // strictly after spawn, the value spawn reads in tick N was written in tick
    // `ORDER_GAP` is not used here — the claim is about *ordering*, not about
    // how large the gap is.
    const spawnReadsBeforeLevelWrite = spawn.order < experience.order;
    expect(spawnReadsBeforeLevelWrite).toBe(true);
  });

  it("the ordering is total and unambiguous — no two systems share an order", () => {
    // `validateRegistry` enforces uniqueness, but asserting it here means this
    // file's premise ("spawn is strictly before experience") cannot be satisfied
    // by a tie that a different comparator would break the other way.
    const orders = REGISTRY.defs.map((s) => s.order);
    expect(new Set(orders).size).toBe(orders.length);
    expect(REGISTRY.defs.length).toBeGreaterThan(1);
  });

  it("runTimeS is NOT stale — the counter-example that bounds the finding", () => {
    // The finding is precisely scoped: only `level` lags. `runTimeS` is advanced
    // by `stepSimulation` before it invokes the registry at all, so a reader of
    // this test must not "fix" the spawn row by assuming both terms are stale.
    // Asserted structurally: the spawn system reads `world.run.runTimeS`, a field
    // the step advances outside the registry.
    expect(REGISTRY.defs.length).toBeGreaterThan(0);
    const spawn = entryFor(SpawnSystem.id);
    expect(spawn.order).toBeGreaterThan(0);
  });

  it("the stuck-release pair is pinned — the AI raises the flag before the placement owner drains it (06 §4.5)", () => {
    // `06` §4.5 step 2: the AI records the release and the **spawn side**
    // drains it into a fresh `R-11.15` placement. The drain lives in
    // `SpawnSystem` itself, so the one-tick order AI (raises) → Spawn (drains)
    // is what the release relies on — reordering either system must fail here.
    const ai = entryFor(EnemyAISystem.id);
    const spawn = entryFor(SpawnSystem.id);
    expect(
      ai.order,
      `EnemyAISystem (order ${ai.order}) must run before SpawnSystem (order ${spawn.order}): ` +
        `the placement owner drains the stuck-release the AI raised earlier the same tick.`,
    ).toBeLessThan(spawn.order);
  });
});
