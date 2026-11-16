/**
 * The Essence ledger in a live sim, and the `RunResult` it fills (`01` R-1.10,
 * R-9.10, R-9.3, R-15.3-R-15.7, R-15.10, R-15.12, R-19.13, R-6.12; `05` §6-§7).
 *
 * The stage and termination systems are driven directly on a sim that has run past
 * `MIN_RUN_TICKS` (`R-1.16`), so each flow is the production code path, not a
 * re-implementation of it.
 */

import { describe, expect, it } from "vitest";

import { BOSS_DEFS } from "@/content/bosses";
import { tierEssenceValue } from "@/content/enemies";
import { requireRegion } from "@/content/maps/verdant_wilds";
import type { RunMode } from "@/core/content-enums";
import { startBossEncounter, stepBossEncounters } from "@/sim/boss";
import { createDamageInstance } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";
import {
  ESSENCE_SOURCES,
  SKIP_ESSENCE,
  bankEssence,
  essenceFor,
  essenceLedgerTotal,
  type RunResult,
} from "@/sim/progression";
import { PORTAL_CHARGE_TICKS_REQUIRED, spawnPortal } from "@/sim/stage";
import { REGISTRY } from "@/sim/systems/registry";
import { StageSystem } from "@/sim/systems/stage-system";
import { endRunAsVictory, endRunManually } from "@/sim/systems/run-termination-system";

import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";

const SEED = 0x0f0f_0f0f;
/** Past `R-1.16`'s `MIN_RUN_TICKS` so the session accepts `RUN_RESULTS`. */
const PAST_MIN_RUN = 70;

function liveHarness(mode: RunMode): SimHarness {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: SEED,
    mode,
    creatureId: "emberling",
    difficulty: "Normal",
    answerLevelUps: true,
  });
  h.step(PAST_MIN_RUN);
  expect(h.sim.world.run.phase).toBe("RUN_ACTIVE");
  return h;
}

/** Charge the current region's portal to completion through `StageSystem`. */
function usePortal(h: SimHarness): void {
  const { sim } = h;
  const fsm = sim.world.stage;
  const before = fsm.regionIndex;
  const portal = spawnPortal(requireRegion(fsm.regionId));
  fsm.portalLive = true;
  fsm.portalChargeTicks = 0;
  fsm.state = "PORTAL_SPAWNED";
  const run = sim.world.progression;
  run.playerX = portal.position.x;
  run.playerY = portal.position.y;
  run.playerZ = portal.position.z;
  for (let i = 0; i < PORTAL_CHARGE_TICKS_REQUIRED + 5 && fsm.regionIndex === before; i += 1) {
    StageSystem.run(sim, sim.world.input);
  }
  expect(fsm.regionIndex, "the portal never completed").toBe(before + 1);
}

/** End the run as `outcome` and return the latched payload. */
function endRun(h: SimHarness, outcome: "victory" | "failure" | "abandoned"): RunResult {
  const { sim } = h;
  if (outcome === "victory") {
    expect(sim.session.tryTransition("RUN_RESULTS")).toBeNull();
    sim.world.run.outcome = "won";
    endRunAsVictory(sim);
  } else {
    if (outcome === "abandoned") endRunManually(sim.terminationScratch);
    if (outcome === "failure") {
      // The player's death is the termination step's own trigger.
      const handle = playerHandleOf(sim.world);
      expect(handle).toBeDefined();
      const health = sim.world.stores.byName.get("Health") as {
        recordFor(h: unknown): { health: number };
      };
      health.recordFor(handle).health = 0;
    }
    for (let i = 0; i < 200 && !sim.terminationScratch.ended; i += 1) h.step(1);
  }
  const result = sim.terminationScratch.result as RunResult | null;
  expect(result, "the run produced no result").not.toBeNull();
  expect(result!.outcome).toBe(outcome);
  return result!;
}

function bySourceTotal(result: RunResult): number {
  const s = result.essenceBySource;
  return (
    s.kill +
    s.elite +
    s.boss +
    s.regionClear +
    s.skip +
    s.xpCap +
    s.runComplete +
    s.survivalScore +
    s.roundEvent
  );
}

describe("R-1.10/R-15.12: region-clear Essence", () => {
  it("R-1.10: StageSystem banks the clear exactly twice in Classic, and a third entry is refused", () => {
    const h = liveHarness("classic");
    const run = h.sim.world.progression;
    const base = essenceFor(run, "regionClear");
    const totalBase = run.essenceEarned;

    usePortal(h);
    expect(essenceFor(run, "regionClear") - base).toBe(20);
    usePortal(h);
    expect(essenceFor(run, "regionClear") - base).toBe(40);
    expect(run.essenceEarned - totalBase).toBeGreaterThanOrEqual(40);
    expect(h.sim.world.stage.regionClearAwards).toBe(2);

    // Region 3 has no portal: entering one again is refused, banking nothing more.
    expect(() => usePortal(h)).toThrow();
    expect(essenceFor(run, "regionClear") - base).toBe(40);
  });

  it("R-15.12: Survival banks no region Essence and no completion Essence", () => {
    const h = liveHarness("survival");
    const run = h.sim.world.progression;
    expect(essenceFor(run, "regionClear")).toBe(0);
    const result = endRun(h, "abandoned");
    expect(essenceFor(run, "regionClear")).toBe(0);
    expect(essenceFor(run, "runComplete")).toBe(0);
    expect(result.regionsCleared).toBe(0);
  });
});

describe("R-15.3/R-15.10: the run-end awards by outcome", () => {
  it("R-15.3: a Classic victory banks 3 regions of completion and reports regionsCleared 3", () => {
    const h = liveHarness("classic");
    usePortal(h);
    usePortal(h);
    const run = h.sim.world.progression;
    const before = run.essenceEarned;
    expect(essenceFor(run, "runComplete")).toBe(0);
    const result = endRun(h, "victory");
    expect(result.regionsCleared).toBe(3);
    expect(essenceFor(run, "runComplete")).toBe(150);
    expect(result.essenceEarned - before).toBe(150);
    expect(result.essenceBySource.regionClear).toBe(40);
    expect(bySourceTotal(result)).toBe(result.essenceEarned);
  });

  it("R-15.10: a failure keeps the banked Essence minus the completion bonus", () => {
    const h = liveHarness("classic");
    usePortal(h);
    const run = h.sim.world.progression;
    bankEssence(run, "kill", 7);
    const before = run.essenceEarned;
    const result = endRun(h, "failure");
    expect(essenceFor(run, "runComplete")).toBe(0);
    expect(result.essenceEarned).toBe(before);
    expect(result.essenceBySource.regionClear).toBe(20);
    expect(bySourceTotal(result)).toBe(result.essenceEarned);
  });

  it("R-15.10: an abandoned run forfeits only the completion bonus", () => {
    const h = liveHarness("classic");
    usePortal(h);
    usePortal(h);
    const run = h.sim.world.progression;
    // Abandon is reachable only from PAUSED (R-1.11 c), never with a level-up open, so the
    // forced region-clear level-ups (R-1.10) queued by the portals are not part of this case.
    run.pendingLevelCount = 0;
    bankEssence(run, "skip", SKIP_ESSENCE);
    const before = run.essenceEarned;
    const result = endRun(h, "abandoned");
    expect(essenceFor(run, "runComplete")).toBe(0);
    expect(result.essenceEarned).toBe(before);
    expect(result.essenceBySource.regionClear).toBe(40);
    expect(result.essenceBySource.skip).toBe(SKIP_ESSENCE);
    expect(bySourceTotal(result)).toBe(result.essenceEarned);
  });

  it("R-15.6: Survival's floor(score / 100) lands at the end only", () => {
    const h = liveHarness("survival");
    const run = h.sim.world.progression;
    run.bossesDefeated = 5;
    h.step(30);
    expect(essenceFor(run, "survivalScore"), "paid before the run ended").toBe(0);
    const result = endRun(h, "abandoned");
    expect(result.score).toBeGreaterThanOrEqual(5000);
    expect(essenceFor(run, "survivalScore")).toBe(Math.floor(result.score / 100));
    expect(essenceFor(run, "survivalScore")).toBeGreaterThan(0);
    expect(bySourceTotal(result)).toBe(result.essenceEarned);
  });
});

describe("R-15.4: every outcome's split sums to essenceEarned", () => {
  const cases: { mode: RunMode; outcome: "victory" | "failure" | "abandoned" }[] = [
    { mode: "classic", outcome: "victory" },
    { mode: "classic", outcome: "failure" },
    { mode: "classic", outcome: "abandoned" },
    { mode: "survival", outcome: "failure" },
    { mode: "survival", outcome: "abandoned" },
  ];
  for (const { mode, outcome } of cases) {
    it(`${mode} ${outcome}`, () => {
      const h = liveHarness(mode);
      const run = h.sim.world.progression;
      if (mode === "classic") usePortal(h);
      // One of every source, so no bucket is a vacuous zero.
      ESSENCE_SOURCES.forEach((source, i) => {
        if (source !== "runComplete" && source !== "survivalScore") bankEssence(run, source, i + 1);
      });
      run.bossesDefeated = mode === "survival" ? 3 : 0;
      if (outcome === "victory") usePortal(h);
      const result = endRun(h, outcome);
      expect(bySourceTotal(result)).toBe(result.essenceEarned);
      expect(essenceLedgerTotal(run.essenceLedger)).toBe(result.essenceEarned);
      expect(result.essenceBySource.kill + result.essenceBySource.elite).toBeGreaterThanOrEqual(
        1 + 2,
      );
    });
  }
});

describe("R-15.7: unlocksEarned", () => {
  it("aquafin after a Guardian kill, on any outcome; thornback only after a Classic victory", () => {
    const failure = liveHarness("classic");
    expect(endRun(failure, "failure").unlocksEarned).toEqual([]);

    const guardian = liveHarness("classic");
    guardian.sim.world.progression.killsByTier.guardian = 1;
    expect(endRun(guardian, "abandoned").unlocksEarned).toEqual(["aquafin"]);

    const victory = liveHarness("classic");
    usePortal(victory);
    usePortal(victory);
    expect(endRun(victory, "victory").unlocksEarned).toEqual(["thornback"]);

    const both = liveHarness("classic");
    usePortal(both);
    usePortal(both);
    both.sim.world.progression.killsByTier.guardian = 1;
    expect(endRun(both, "victory").unlocksEarned).toEqual(["aquafin", "thornback"]);
  });
});

describe("R-12.13/R-15.12: boss tier Essence", () => {
  for (const mode of ["classic", "survival"] as const) {
    it(`a boss's death banks its tier Essence once under 'boss' in ${mode}`, () => {
      const h = makeSim({
        content: createFixtureSpec().build(),
        runSeed: 5,
        mode,
        creatureId: "emberling",
        difficulty: "Normal",
      });
      h.step(1);
      const world = h.sim.world;
      const run = world.progression;
      const def = BOSS_DEFS.find((d) => !d.isFinal)!;
      const encounter = startBossEncounter(world, def, 1, 1, world.handles.alloc());
      stepBossEncounters(h.sim, 1);
      expect(essenceFor(run, "boss")).toBe(0);
      encounter.fsm.health = 0;
      stepBossEncounters(h.sim, 1);
      stepBossEncounters(h.sim, 1);
      expect(essenceFor(run, "boss")).toBe(tierEssenceValue(def.tier));
      expect(run.essenceEarned).toBe(tierEssenceValue(def.tier));
    });
  }
});

describe("R-19.13: round-event Essence", () => {
  it("is banked under 'roundEvent' and counts in essenceEarned", () => {
    const h = liveHarness("classic");
    const run = h.sim.world.progression;
    const before = run.essenceEarned;
    bankEssence(run, "roundEvent", 9);
    expect(essenceFor(run, "roundEvent")).toBe(9);
    expect(run.essenceEarned - before).toBe(9);
    const result = endRun(h, "abandoned");
    expect(result.essenceBySource.roundEvent).toBeGreaterThanOrEqual(9);
  });
});

describe("R-6.12: damage tallies", () => {
  function hit(h: SimHarness, target: unknown, amount: number): void {
    const inst = createDamageInstance();
    inst.sourceHandle = 1 as typeof inst.targetHandle;
    inst.targetHandle = target as typeof inst.targetHandle;
    inst.abilityId = "fire-bolt" as NonNullable<typeof inst.abilityId>;
    inst.element = "Fire";
    inst.ignoresAttackerPools = false;
    inst.baseDamage = amount;
    inst.pctPool = 1;
    inst.tick = h.sim.world.tick;
    h.sim.world.queues.damage.enqueue(inst);
    REGISTRY.run(h.sim, h.sim.world.input, "RUN_ACTIVE");
  }

  it("damage to the player is damageTaken, any other target is damageDealt", () => {
    const h = liveHarness("classic");
    const run = h.sim.world.progression;
    const dealt = run.damageDealt;
    const taken = run.damageTaken;
    hit(h, 2, 40);
    expect(run.damageDealt - dealt).toBeCloseTo(40, 9);
    expect(run.damageTaken).toBe(taken);
    hit(h, playerHandleOf(h.sim.world), 10);
    expect(run.damageTaken - taken).toBeGreaterThan(0);
    const result = endRun(h, "abandoned");
    expect(result.damageDealt).toBe(run.damageDealt);
    expect(result.damageTaken).toBe(run.damageTaken);
  });
});
