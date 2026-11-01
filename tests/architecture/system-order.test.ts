/**
 * `tests/architecture/system-order` — the **production** system registry's
 * ordering and phase contract (`02` §5.2, §5.3, §5.4; `R-14.3`, `R-16.4`).
 *
 * **Why an architecture test and not only `tests/unit/sim/systems/registry`.**
 * That suite exercises `createSystemRegistry`/`validateRegistry` over *synthetic*
 * descriptor lists, so it proves the scheduler is correct while saying nothing
 * about the table the sim actually runs. A duplicate order key or a wrongly
 * phased system inserted into `REGISTRY_DEFS` would pass it. This file asserts the
 * shipped `REGISTRY` directly, which is the artifact `stepSimulation` consults.
 *
 * **What it holds, and why each half is needed.** `02` §5.2 requires order keys to
 * be unique and the execution order total; `02` §5.3 fixes each system's *rank*
 * (the order relation), and `M6 B1` recorded `PlayerMovementSystem`'s integer key
 * as `100` because rank 3 must sit strictly between `RunTimer` (50) and
 * `EnemyAISystem` (200). The rank relations are asserted against the **live**
 * neighbour keys rather than against the literal `50`/`200` alone, so a future
 * renumber of a neighbour fails here with a readable message instead of leaving a
 * stale comment in place.
 *
 * Both directions are covered, per `AGENTS.md` §6: the ordering relations that
 * must hold, and the duplicate-key condition that must not.
 */

import { describe, expect, it } from "vitest";
import { REGISTRY } from "@/sim/systems/registry";
import { maskIncludes } from "@/sim/systems/system-def";

/** Every registered system's `id` → `order`, for readable assertions. */
const orders = new Map(REGISTRY.defs.map((d) => [d.id, d.order]));

/** One registered system by id, or a failure naming what is missing. */
function system(id: string) {
  const found = REGISTRY.defs.find((d) => d.id === id);
  expect(found, `the production registry must register "${id}"`).toBeDefined();
  return found!;
}

describe("production REGISTRY — order keys are unique and the sequence is total (02 §5.2)", () => {
  it("no two registered systems share an order key", () => {
    // The other direction of a uniqueness claim: every key appears exactly once.
    // A registry with a duplicate would be rejected by `validateRegistry` at
    // import time — this asserts the shipped table is the validated one.
    const seen = new Map<number, string>();
    const clashes: string[] = [];
    for (const def of REGISTRY.defs) {
      const previous = seen.get(def.order);
      if (previous !== undefined) clashes.push(`${def.order}: ${previous} vs ${def.id}`);
      else seen.set(def.order, def.id);
    }
    expect(clashes, clashes.join("\n")).toEqual([]);
    expect(seen.size).toBe(REGISTRY.defs.length);
  });

  it("every registered system id is unique", () => {
    const ids = REGISTRY.defs.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("the def list is in strictly ascending order key order", () => {
    for (let i = 1; i < REGISTRY.defs.length; i += 1) {
      const previous = REGISTRY.defs[i - 1]!;
      const current = REGISTRY.defs[i]!;
      // Strictly, because the keys are unique — a tie could only come from a
      // duplicate, which the case above rejects.
      expect(
        current.order,
        `"${current.id}" (${current.order}) must sort after "${previous.id}" (${previous.order})`,
      ).toBeGreaterThan(previous.order);
    }
  });

  it("every registered system has a non-empty phaseMask (02 §5.6)", () => {
    for (const def of REGISTRY.defs) {
      expect(def.phaseMask, `${def.id} must be enabled in at least one phase`).not.toBe(0);
    }
  });
});

describe("B1 — PlayerMovementSystem sits at rank 3 and ticks only in RUN_ACTIVE", () => {
  it("carries order 100, strictly between its two ranked neighbours", () => {
    const movement = system("PlayerMovementSystem");
    expect(movement.order).toBe(100);

    // The neighbours are read live, so moving either one fails here loudly.
    expect(orders.get("RunTimer")).toBe(50);
    expect(orders.get("EnemyAISystem")).toBe(200);
    expect(movement.order).toBeGreaterThan(orders.get("RunTimer")!);
    expect(movement.order).toBeLessThan(orders.get("EnemyAISystem")!);
  });

  it("runs BEFORE SpawnSystem, so a same-tick spawn reads this tick's position", () => {
    // `02` §5.3's ordering rationale: a system's inputs must have been written
    // earlier in the same tick. `SpawnSystem` reads `playerX/playerZ` for
    // `R-11.15` ring placement, so movement must precede it — this is the
    // same-tick-staleness class `spawn-system.ts` documents for `level`.
    const movement = system("PlayerMovementSystem");
    const spawn = system("SpawnSystem");
    expect(movement.order).toBeLessThan(spawn.order);
  });

  it("runs BEFORE StageSystem, so a gate is measured against this tick's position", () => {
    // `StageSystem` is the reader that made B1 observable: its `R-1.9` portal and
    // `R-13.6` final-gate tests both take the player position.
    const movement = system("PlayerMovementSystem");
    const stage = system("StageSystem");
    expect(movement.order).toBeLessThan(stage.order);
  });

  it("is enabled in RUN_ACTIVE and in NO other phase (R-14.3, R-14.4)", () => {
    const movement = system("PlayerMovementSystem");
    expect(maskIncludes(movement.phaseMask, "RUN_ACTIVE")).toBe(true);

    // The frozen set is the assertion that matters. `LEVEL_UP` is false per
    // R-14.4: the grace ticks run gameplay systems *except* input, and movement
    // is input-driven.
    for (const phase of [
      "BOOTSTRAP",
      "LEVEL_UP",
      "PAUSED",
      "REGION_TRANSITION",
      "BOSS_INTRO",
      "RUN_RESULTS",
    ] as const) {
      expect(maskIncludes(movement.phaseMask, phase), `${phase} must be frozen`).toBe(false);
    }

    // And no sim system renders (charter §2.3).
    for (const def of REGISTRY.defs) {
      expect(def.needsRender, `${def.id} must not render`).toBe(false);
    }
  });
});
