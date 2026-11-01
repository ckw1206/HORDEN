/**
 * `boss-start` — the `R-1.8`/`R-13.6` gate-encounter start path in a live run
 * (M6 B2).
 *
 * **The defect these tests exist to catch.** `startBossEncounter`
 * (`sim/boss/boss-system.ts:302`) had exactly one caller in `src/` before B2 —
 * `src/app/dev/fight-lab.ts:366`, a **dev lab**. `bossEncountersFor(world)`
 * therefore returned `[]` in every real run, which made `stage-system`'s
 * `gateBossDefeated` permanently false and `run.outcome`'s only writer
 * unreachable. The acceptance this file asserts is the task's own:
 * `bossEncountersFor(world).length > 0` at the gate.
 *
 * **Why `GATE_ENCOUNTER` is driven directly rather than by walking the run.**
 * Reaching region 2's gate organically needs region 1's portal to charge, which is
 * `PlayerMovementSystem`'s path (M6 B1) and is measured by
 * `tests/headless/classic-run.test.ts`. Driving the machine to `GATE_ENCOUNTER`
 * isolates **this** change: it tests the start path, not the walk that precedes
 * it, and it cannot silently pass because of a different blocker's fix.
 *
 * **Both directions.** The start test asserts an encounter appears at the gate;
 * the negative test asserts none appears in a state where the gate has not fired —
 * because "an encounter exists" alone would also be satisfied by a system that
 * started one unconditionally on tick 0.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { bossEncountersFor } from "@/sim/boss";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim, type SimHarness } from "../../harness/make-sim";

/** One frame, taken by `seq` (`R-14.6`, `R-14.8`). */
function frame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

const TAPE = { at: frame };

/** A live Classic sim at the run's real entry state. */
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
 * Put the machine in region 2's gate state, exactly the way `stage-system` does:
 * region 2 is `wave_gate`, so `REGION_COMPLETE`'s exit is `GATE_ENCOUNTER`
 * (`07` §8.1, `STAGE_FSM`'s `KIND_EXIT`).
 *
 * This sets the *machine* fields, not the boss state — the state under test is
 * what the sim does once the machine says the gate is up.
 */
function atRegion2Gate(h: SimHarness): void {
  const stage = h.sim.world.stage;
  stage.regionIndex = 2;
  stage.regionId = "region_verdant_deep" as never;
  stage.state = "GATE_ENCOUNTER";
}

describe("M6 B2 — a boss encounter starts in a live run (R-1.8, R-13.6)", () => {
  it("R-1.8: bossEncountersFor is NON-EMPTY once the region-2 gate is up", () => {
    // The task's acceptance criterion, verbatim: `bossEncountersFor(world).length
    // > 0` at the gate. Before B2 this was `0` forever, in every run, because no
    // production caller of `startBossEncounter` existed.
    const h = liveSim();
    expect(bossEncountersFor(h.sim.world).length, "no encounter before the gate").toBe(0);

    atRegion2Gate(h);
    h.step(1, TAPE);

    const encounters = bossEncountersFor(h.sim.world);
    expect(encounters.length, "the gate must start exactly one encounter").toBe(1);
    // `R-1.8`: region 2's gate is the regional Guardian, resolved by the
    // catalogue's own `isFinal` discriminator rather than a hard-coded id.
    expect(encounters[0]!.def.isFinal).toBe(false);
    expect(typeof encounters[0]!.def.id).toBe("string");
  });

  it("R-1.8: the encounter start is idempotent — it does not re-bind every tick", () => {
    // The gate state persists for the whole fight, so a system that started an
    // encounter on every tick of it would bind a new one each tick. The guard is
    // the store itself, so this asserts the guard rather than a `started` flag.
    const h = liveSim();
    atRegion2Gate(h);
    for (let i = 0; i < 120; i += 1) h.step(1, TAPE);
    expect(bossEncountersFor(h.sim.world).length, "one gate, one encounter").toBe(1);
  });

  it("R-1.8: NO encounter starts before the gate (the negative direction)", () => {
    // Without this, a system that started an encounter unconditionally on any tick
    // would pass every positive assertion above. The run is driven well past the
    // point where the director is producing spawns, and the gate is never reached,
    // so any encounter here would be a start with no gate to justify it.
    const h = liveSim();
    for (let i = 0; i < 900; i += 1) h.step(1, TAPE);
    expect(h.sim.world.stage.state).toBe("WAVE_ACTIVE");
    expect(bossEncountersFor(h.sim.world).length, "no gate, no encounter").toBe(0);
  });

  it("R-1.12: Survival never starts a region gate encounter", () => {
    // Survival has no regions and no portals, so it has no gates; its periodic
    // bosses are the `R-1.12` cadence's. A start path that ignored the mode would
    // bind a region boss into a mode with no regions.
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: 0xc1a5_51c0,
      mode: "survival",
      creatureId: "fix_creature",
      difficulty: "Normal",
    });
    for (let i = 0; i < 600; i += 1) h.step(1, TAPE);
    expect(bossEncountersFor(h.sim.world).length).toBe(0);
  });

  it("R-12.1: the started encounter is bound to a REAL entity handle", () => {
    // The boss is an entity with a handle from the one allocator, not a detached
    // record: that is what puts its state in the world's `Boss` store and
    // therefore inside the `R-16.5` fold (M5-T8's F1 fix). A handle allocated by
    // the drain for an enemy must not have been reused by the boss.
    const h = liveSim();
    atRegion2Gate(h);
    h.step(1, TAPE);

    const live = h.sim.world.handles.liveCount;
    // At least the boss plus whatever the drain produced this tick.
    expect(live).toBeGreaterThanOrEqual(1);

    // The encounter is reachable through the store the fold reads — the same
    // accessor `stage-system`'s `gateBossDefeated` uses.
    const store = h.sim.world.stores.byName.get("Boss") as
      { slots(): Iterable<number> } | undefined;
    expect(store, "the Boss store must exist").toBeDefined();
    let bound = 0;
    if (store !== undefined) {
      const iterator = store.slots()[Symbol.iterator]();
      while (!iterator.next().done) bound += 1;
    }
    expect(bound, "exactly one boss is bound in the store").toBe(1);
  });
});
