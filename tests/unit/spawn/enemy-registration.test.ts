/**
 * `EnemyAISystem`'s registration in the world registry (`02` §5.1/§5.3 row 4,
 * `02` §5.6's one-line registration; `15` §5 M4's T4).
 *
 * **Why this test exists — `M4-SERIALIZATION.md` §3.2.** `src/sim/systems/registry.ts`
 * is serialized between M4's tasks because a clobbered entry is **invisible**:
 * both versions typecheck, and the losing system simply never runs. §3.2
 * therefore requires that "each new system must have a test that fails if its
 * registration line is removed". This is that test for `EnemyAISystem`.
 *
 * It is deliberately **not** a tautology over the module constant. Asserting
 * `REGISTRY.has("EnemyAISystem")` alone would still pass if the entry were
 * present but never scheduled, so the test also drives the scheduler and asserts
 * the system is reachable in `RUN_ACTIVE` — the phase `02` §5.4 assigns it.
 *
 * **Order is asserted as a relation, not a magic number.** The milestone requires
 * `EnemyAISystem` strictly below `TargetingSystem`'s 600, so that the tick's
 * targets are resolved from positions the AI has already written; asserting the
 * relation rather than `order === 200` keeps the test true if `ORDER_GAP`'s
 * neighbours are renumbered.
 */

import { describe, expect, it } from "vitest";
import { EnemyAISystem } from "@/sim/ai/enemy-movement-system";
import { REGISTRY, maskIncludes, sortSystems, type SystemDef } from "@/sim/systems/registry";

describe("R-11.7 / 02 §5.3 row 4 — EnemyAISystem is registered and schedulable", () => {
  it("EnemyAISystem is present in the world registry", () => {
    // The direct check. Deleting the `REGISTRY_DEFS` line makes this fail.
    expect(REGISTRY.defs.some((d) => d.id === "EnemyAISystem")).toBe(true);
  });

  it("EnemyAISystem's order is strictly below TargetingSystem's (below 600)", () => {
    const defs: readonly SystemDef[] = REGISTRY.defs;
    const byId = new Map<string, SystemDef>();
    for (const d of defs) byId.set(d.id, d);

    const ai = byId.get("EnemyAISystem");
    const targeting = byId.get("TargetingSystem");
    expect(ai).toBeDefined();
    expect(targeting).toBeDefined();
    // 02 §5.3 orders the AI (row 4) before targeting (row 6): the AI's written
    // positions are what targeting resolves against within the tick.
    expect(ai!.order).toBeLessThan(targeting!.order);
  });

  it("EnemyAISystem runs in RUN_ACTIVE (02 §5.4's R-14.3 matrix)", () => {
    const defs: readonly SystemDef[] = REGISTRY.defs;
    const ai = defs.find((d) => d.id === "EnemyAISystem");
    expect(ai).toBeDefined();
    // The scheduler's own gate (`maskIncludes`, the exact predicate `run` uses),
    // so a mask that excluded RUN_ACTIVE would leave the registered system
    // permanently unrun — the failure mode §3.2 describes.
    expect(maskIncludes(ai!.phaseMask, "RUN_ACTIVE")).toBe(true);
    // And it is NOT enabled outside the run, which is what makes the phase mask
    // meaningful rather than a constant `true`.
    expect(maskIncludes(ai!.phaseMask, "RUN_RESULTS")).toBe(false);
  });

  it("EnemyAISystem's descriptor is the module's own, not a placeholder", () => {
    const defs: readonly SystemDef[] = REGISTRY.defs;
    const registered = defs.find((d) => d.id === "EnemyAISystem");
    // Identity: the registered descriptor IS the exported system object, so an
    // accidentally-registered stub with the right id cannot satisfy this.
    expect(registered).toBe(EnemyAISystem);
    expect(registered!.needsRender).toBe(false);
  });

  it("the registry sorts EnemyAISystem before every system with a higher order", () => {
    const sorted = sortSystems(REGISTRY.defs);
    const aiIndex = sorted.findIndex((d) => d.id === "EnemyAISystem");
    expect(aiIndex).toBeGreaterThanOrEqual(0);
    // The sort is total and stable (02 §5.2), so the AI's position is
    // well-defined and every later system has a strictly greater order.
    for (let i = aiIndex + 1; i < sorted.length; i += 1) {
      expect(sorted[i]!.order).toBeGreaterThan(sorted[aiIndex]!.order);
    }
  });
});
