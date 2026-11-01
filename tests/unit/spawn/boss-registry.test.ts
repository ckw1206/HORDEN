/**
 * `BossSystem`'s registration in the sim's system table (`02` §5.3 row 14,
 * `02` §5.2, `R-14.3`; `15` §5 M4's T13).
 *
 * **Why this test is not vacuous.** `M4-SERIALIZATION.md` §1 states the failure
 * this guards: `src/sim/systems/registry.ts` is a single small table every M4
 * system appends to, so a clobbered line is **invisible** — both changes
 * typecheck and the losing system simply never runs. This test therefore asserts
 * the *table's contents*, not merely that the module imports. Verified by
 * construction: deleting the `BossSystem` line from `REGISTRY_DEFS` fails
 * `registers BossSystem with the 02 §5.3 row-14 order` below, because the
 * assertion reads the live `REGISTRY` the sim actually runs.
 *
 * The `R-14.3` phase-mask assertion is the behavioural half: `R-14.3`'s matrix
 * gives `BossSystem` `tick` in `RUN_ACTIVE` and `tick (intro only)` in
 * `BOSS_INTRO`, frozen in the other five phases. A registration whose mask were
 * empty would never run, and one that admitted `PAUSED` would run while paused —
 * both are asserted against.
 */

import { describe, expect, it } from "vitest";
import type { SessionPhase } from "@/core/content-enums";
import type { InputFrame } from "@/core/input";
import type { Sim } from "@/sim";
import { ORDER_GAP, REGISTRY, maskIncludes } from "@/sim/systems/registry";
import { BOSS_SYSTEM_ORDER, BOSS_SYSTEM_PHASE_MASK, BossStore, BossSystem } from "@/sim/boss";

/** Find a registered descriptor by id from the live table. */
function defById(id: string) {
  return REGISTRY.defs.find((d) => d.id === id);
}

describe("BossSystem registration (02 §5.3 row 14)", () => {
  it("registers BossSystem in the live REGISTRY", () => {
    // The load-bearing assertion: the system the sim actually runs.
    expect(defById("BossSystem")).toBeDefined();
  });

  it("registers BossSystem with the 02 §5.3 row-14 order, strictly between level-up and cleanup", () => {
    const boss = defById("BossSystem");
    expect(boss?.order).toBe(BOSS_SYSTEM_ORDER);

    const levelUp = defById("LevelUpSystem");
    const cleanup = defById("CleanupSystem");
    // The task's own constraint: strictly between 1150 (level-up) and 1600
    // (cleanup), with ORDER_GAP headroom on both sides.
    expect(boss!.order).toBeGreaterThan(levelUp!.order);
    expect(boss!.order).toBeLessThan(cleanup!.order);
    expect(boss!.order - levelUp!.order).toBeGreaterThanOrEqual(ORDER_GAP);
    expect(cleanup!.order - boss!.order).toBeGreaterThanOrEqual(ORDER_GAP);
  });

  it("the pre-existing entries and the sibling M4 system all survive", () => {
    // M4-SERIALIZATION.md §1: a writer that removes another worker's entry
    // breaks the milestone silently. Every entry that must be present is named.
    for (const id of [
      "TargetingSystem",
      "AbilitySystem",
      "ProjectileSystem",
      "CollisionSystem",
      "DamageSystem",
      "HealthSystem",
      "LevelUpSystem",
      "StatusEffectSystem",
      "ExperienceSystem",
      "CleanupSystem",
      // task-4's line — the first writer on this serialized file.
      "EnemyAISystem",
      // this task's line.
      "BossSystem",
    ]) {
      expect(defById(id), `${id} must be registered`).toBeDefined();
    }
  });

  it("every order key is unique — validateRegistry would have thrown otherwise", () => {
    const orders = REGISTRY.defs.map((d) => d.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it("the table is sorted ascending by order, so execution order is total (R-16.4)", () => {
    const orders = REGISTRY.defs.map((d) => d.order);
    for (let i = 1; i < orders.length; i += 1) {
      expect(orders[i]!).toBeGreaterThan(orders[i - 1]!);
    }
  });
});

describe("BossSystem's phase mask (R-14.3, 02 §5.3 row 14)", () => {
  it("ticks in RUN_ACTIVE", () => {
    expect(maskIncludes(BOSS_SYSTEM_PHASE_MASK, "RUN_ACTIVE")).toBe(true);
    expect(maskIncludes(BossSystem.phaseMask, "RUN_ACTIVE")).toBe(true);
  });

  it("ticks in BOSS_INTRO", () => {
    expect(maskIncludes(BOSS_SYSTEM_PHASE_MASK, "BOSS_INTRO")).toBe(true);
  });

  it("is frozen in the other five phases", () => {
    // R-14.3's matrix: frozen in LEVEL_UP, PAUSED, REGION_TRANSITION,
    // RUN_RESULTS and BOOTSTRAP.
    const frozen: readonly SessionPhase[] = [
      "LEVEL_UP",
      "PAUSED",
      "REGION_TRANSITION",
      "RUN_RESULTS",
      "BOOTSTRAP",
    ];
    for (const phase of frozen) {
      expect(maskIncludes(BOSS_SYSTEM_PHASE_MASK, phase), `must be frozen in ${phase}`).toBe(false);
    }
  });

  it("the mask is non-empty, so the system can actually run (02 §5.6)", () => {
    expect(BossSystem.phaseMask).not.toBe(0);
  });

  it("the registry's own copy and the system's declared mask agree", () => {
    // A divergence between the two would mean the table and the SystemDef
    // disagree about when the boss runs.
    const registered = defById("BossSystem");
    expect(registered?.phaseMask).toBe(BossSystem.phaseMask);
  });
});

describe("BossSystem's body is wired to the encounter step", () => {
  it("is a sim system: needsRender is false (charter §2.3)", () => {
    expect(BossSystem.needsRender).toBe(false);
  });

  it("running it on a world with no ENCOUNTER is a no-op, not a throw", () => {
    // The system reads a per-world encounter list and returns when that list is
    // empty, so a run before any boss encounter exists is legitimate (see
    // bossEncountersFor).
    //
    // The world must still carry a `Boss` STORE, though, and that is M5-T8's
    // whole point: before the fix, `BossSystem`'s encounters lived in a
    // module-level `WeakMap` keyed by the world object, so this fake world worked
    // — and so did a real world whose boss state the `R-16.5` fold could not see.
    // The state now lives in a store the fold reads, so a world without one is a
    // loud failure rather than a silently unfolded boss (`sim/boss/boss-store`,
    // `sim/hash/store-construction`). The *empty encounter list* is still the
    // legitimate no-op this test is about.
    const fakeSim = {
      world: {
        tick: 0,
        run: { phase: "RUN_ACTIVE", runTimeS: 0 },
        rng: {},
        stores: { byName: new Map<string, unknown>([["Boss", new BossStore()]]) },
      },
    } as unknown as Sim;
    expect(() => BossSystem.run(fakeSim, {} as InputFrame)).not.toThrow();
  });

  it("running it on a world with no Boss STORE throws — the store is mandatory", () => {
    // The other direction (`AGENTS.md` §6): the no-op above must hold because the
    // encounter list is empty, NOT because a missing store is tolerated. A world
    // whose boss state cannot be reached must fail loudly, or an M5 Classic run
    // would hash as if the boss it ends on were not there.
    const fakeSim = {
      world: {
        tick: 0,
        run: { phase: "RUN_ACTIVE", runTimeS: 0 },
        rng: {},
        stores: { byName: new Map<string, unknown>() },
      },
    } as unknown as Sim;
    expect(() => BossSystem.run(fakeSim, {} as InputFrame)).toThrowError(/Boss/);
  });
});
