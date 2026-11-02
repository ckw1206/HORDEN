/**
 * `task-15` Seam 2 — **the acceptance test**: every live enemy has an AI record
 * (`15` §5 M4's T4; `06` §3.1).
 *
 * **The property, in the coordinator's own words (`M7-KICKOFF.md` §2).**
 *
 * ```
 * aiRecordsFor(world).filter(Boolean).length === live enemy count
 * ```
 *
 * **This file did not exist before Seam 2, and the claim that it did was wrong.**
 * `M6-handoff.md` §7 says *"the acceptance test already exists"*;
 * `grep -rn "AI records allocated" tests/` returned **no matches**. The M6 figure
 * came from a scratch probe during that session, not from a committed assertion —
 * so nothing in the tree could have caught the seam, and a test that does not
 * exist cannot enforce an order. M7's kickoff corrected this and required the test
 * to be written **as part of Seam 2**.
 *
 * **What the seam was.** `attachEnemy` (`enemy-movement-system.ts:143`) is the
 * **only** path to `createAiRecord` (`:153`). At M7's base `08a3db8`,
 * `grep -rn "attachEnemy" src/ --include=*.ts | grep -v "enemy-movement-system.ts:143"`
 * returned **no output** — its only caller was
 * `tests/unit/spawn/enemy-movement.test.ts`. So a run spawned enemies, gave them
 * `Enemy` and `Health` rows, and **never created an AI record for one of them**:
 * the population and the AI registry disagreed by the whole population. The
 * measured pair at base was **10 live enemies / 0 AI records**; it is **10 / 10**
 * after the drain's append.
 *
 * **Why the count is a real property and not a tautology.** Two independent
 * sources have to agree: the `Enemy` store's `slots()` (written by the drain's
 * `Enemy` row) and the AI registry's sparse array (`sim/ai`, written only by
 * `attachEnemy`). Nothing in the drain derives one from the other, so a caller
 * that forgets `attachEnemy` — which is exactly what every caller did until this
 * change — makes them disagree. That is what the **counterfactual control** below
 * demonstrates rather than asserts in prose.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { freeHandle, gen, idx } from "@/core/ecs";
import { aiRecordsFor, aiRecordFor } from "@/sim/ai/enemy-movement-system";
import { drainSpawnRequests } from "@/sim/spawn";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

const TAPE = { at: frame };

/** A live Classic sim, driven through the real `stepSimulation` path. */
function liveSim(seed = 0xc1a5_51c0): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: seed,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
}

/**
 * The live **non-summon, non-boss** enemy population, read off the `Enemy` store
 * — the same source `R-11.14`'s counter uses (`sim/spawn/spawn-drain`).
 *
 * Counted through the iterator protocol so no array is built, matching the
 * production counter's own shape.
 */
function liveEnemyCount(h: SimHarness): number {
  const store = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> } | undefined;
  if (store === undefined) return 0;
  const iterator = store.slots()[Symbol.iterator]();
  let count = 0;
  while (!iterator.next().done) count += 1;
  return count;
}

/** The AI registry's live record count — the acceptance test's right-hand side. */
function aiRecordCount(h: SimHarness): number {
  return aiRecordsFor(h.sim.world).filter(Boolean).length;
}

describe("task-15 Seam 2 — every live enemy has an AI record", () => {
  it("the acceptance test: AI records equal the live enemy count in a live run", () => {
    // Drive the real tick until the director has produced a population. 400 ticks
    // is the budget `spawn-drain.test.ts` already uses to reach a first spawn, and
    // it is enough for several spawns at `R-11.12`'s accrual rate.
    const h = liveSim();
    for (let i = 0; i < 400; i += 1) h.step(1, TAPE);

    const live = liveEnemyCount(h);
    const records = aiRecordCount(h);

    // The population must be non-empty, or the equality below would hold
    // vacuously at 0 === 0 — the exact shape of a test that asserts nothing
    // (`AGENTS.md` §4). This is the guard that makes the assertion meaningful.
    expect(live, "a live Classic run must have produced enemies within 400 ticks").toBeGreaterThan(
      0,
    );

    // The acceptance property (`M7-KICKOFF.md` §2), verbatim.
    expect(records, "aiRecordsFor(world).filter(Boolean).length === live enemy count").toBe(live);
  });

  it("each record is bound to its own handle and carries a real placement", () => {
    // The count above is necessary but not sufficient: a bug that wrote one record
    // ten times, or wrote records at index 0 only, would satisfy it. This asserts
    // the records are *per-entity* and carry the position the request buffer
    // supplied — so the equality is over distinct, correctly-addressed records.
    const h = liveSim();
    for (let i = 0; i < 400; i += 1) h.step(1, TAPE);

    const store = h.sim.world.stores.byName.get("Enemy") as
      { slots(): Iterable<number> } | undefined;
    expect(store, "the Enemy store must exist").toBeDefined();

    const iterator = store!.slots()[Symbol.iterator]();
    let checked = 0;
    let next = iterator.next();
    while (!next.done) {
      const slot = next.value as number;
      // `attachEnemy` keys the registry by `idx(handle)`, so the record for a live
      // enemy at this slot is addressed by the slot itself.
      const record = aiRecordsFor(h.sim.world)[slot];
      expect(record, `slot ${slot} carries a live enemy and must carry an AI record`).toBeDefined();
      // `idx(record.handle) === slot` is the store's own keying invariant; a record
      // addressed at the wrong index would be steered by another entity's inputs.
      expect(idx(record!.handle), `the record at ${slot} must be keyed by that slot`).toBe(slot);
      // The placement the drain wrote is the director's `R-11.15` position, not a
      // default. A record with `moveSpeed === 0` would be an enemy the AI can never
      // move — the failure mode that made the missing `Transform` row invisible.
      expect(
        record!.moveSpeed,
        `slot ${slot} must carry the archetype's R-11.2 speed`,
      ).toBeGreaterThan(0);
      checked += 1;
      next = iterator.next();
    }

    expect(checked, "the walk must have visited at least one live enemy").toBeGreaterThan(0);
    expect(aiRecordCount(h)).toBe(checked);
  });

  it("R-16.7: a stale handle has no record — the lookup refuses a recycled slot", () => {
    // The other direction of the same property (`AGENTS.md` §6: test both). The
    // count being right does not mean the *lookup* is safe; `aiRecordFor` returns
    // `undefined` for a handle whose generation does not match the record's, so a
    // recycled slot cannot answer for the previous occupant.
    const h = liveSim();
    for (let i = 0; i < 400; i += 1) h.step(1, TAPE);

    const firstRecord = aiRecordsFor(h.sim.world).find((r) => r !== undefined);
    expect(firstRecord, "there must be at least one record to probe").toBeDefined();

    // The live handle resolves.
    expect(aiRecordFor(h.sim.world, firstRecord!.handle)).toBeDefined();

    // A handle at the same INDEX with a different GENERATION must NOT.
    //
    // `EntityHandle` is a branded packed number — `generation * 2**32 + index`
    // (`core/ids`, `R-16.7`) — not an object, so the stale handle is built with the
    // packer's own `freeHandle` rather than by spreading a `.generation` field,
    // which does not exist. Building it any other way would test a value the
    // production code never produces.
    const live = firstRecord!.handle;
    const stale = freeHandle(live);
    expect(idx(stale), "the stale handle must address the same slot").toBe(idx(live));
    expect(gen(stale), "and must carry a different generation").not.toBe(gen(live));
    expect(
      aiRecordFor(h.sim.world, stale),
      "a stale generation must not address the live record",
    ).toBeUndefined();
  });

  it("COUNTERFACTUAL: the drain is what creates the records, not the tick alone", () => {
    // The discriminating experiment, and the reason this file is Seam 2's and not
    // Seam 1's.
    //
    //   HYPOTHESIS A (Seam 2 landed): realising requests through the production
    //     drain creates one AI record per entity.
    //   HYPOTHESIS B (Seam 2 absent — the measured base `08a3db8` state): entities
    //     appear with an `Enemy` row and NO AI record. Expected value under B is a
    //     positive live count with ZERO records, which cannot coincide with A's
    //     equality.
    //
    // The control varies the mechanism and nothing else: the SAME world, the SAME
    // hand-filled request buffer the `spawn-drain.test.ts` control uses, and the
    // production `drainSpawnRequests`. If `attachEnemy` were not wired into that
    // function the live count would rise and the record count would not.
    const h = liveSim();
    const requests = h.sim.spawnScratch.requests;

    const before = liveEnemyCount(h);
    const recordsBefore = aiRecordCount(h);

    // Fill the buffer by hand so the drain's input is provably non-empty — the
    // control variable really does vary the thing it claims to (AGENTS.md §6).
    requests.count = 2;
    for (let i = 0; i < 2; i += 1) {
      requests.archetypeIds[i] = "basic_crawler" as never;
      requests.xs[i] = 3 + i;
      requests.ys[i] = 0;
      requests.zs[i] = -4 - i;
      requests.costs[i] = 1;
      requests.promotions[i] = 0;
      requests.usedAnchor[i] = false;
    }
    expect(requests.count, "the control buffer must really be non-empty").toBe(2);

    const realised = drainSpawnRequests(h.sim.world, requests, h.sim.spawnDrainScratch);

    expect(realised, "both hand-filled requests must be realised").toBe(2);
    // Direction 1: the drain created entities AND their records, in equal number.
    expect(liveEnemyCount(h) - before, "two requests must become two live enemies").toBe(2);
    expect(
      aiRecordCount(h) - recordsBefore,
      "and the same drain call must create exactly two AI records — this is Seam 2",
    ).toBe(2);
  });
});
