/**
 * `app/run/create-run-sim` — the run's meta term (`R-15.13`, `R-15.9`, `R-18.15`).
 *
 * The run carries `metaStats` built once from the profile's levels; the dev labs build their
 * own sims and carry none. A run is observed through the sim's own `World`, the way the
 * sim's meta-fold tests read it.
 */
import { describe, expect, it } from "vitest";
import { buildFightLab } from "@/app/dev/fight-lab";
import { buildLabSim } from "@/app/dev/feel-harness";
import { createRunSim, P1_RUN_SETUP } from "@/app/run";
import { META_UPGRADE_DEFS } from "@/content/meta";
import { metaStatsFromLevels } from "@/sim/progression";
import type { Sim } from "@/sim";
import type { HealthStore } from "@/sim/combat";
import { playerHandleOf } from "@/sim/player";

const SETUP = { ...P1_RUN_SETUP, runSeed: 0x5eed_0007 };

function maxHealth(sim: Sim): number {
  const store = sim.world.stores.byName.get("Health") as HealthStore;
  return store.peek(playerHandleOf(sim.world)!)!.maxHealth;
}

describe("createRunSim carries the profile's meta term (R-15.13)", () => {
  it("builds metaStats from the levels: vitality raises max health by its clamped term, nothing else moves", () => {
    const base = createRunSim(SETUP);
    const upgraded = createRunSim(SETUP, undefined, undefined, { metaLevels: { vitality: 3 } });
    const vitality = META_UPGRADE_DEFS.find((def) => def.id === "vitality")!;
    expect(upgraded.world.progression.metaStats.maxHealthPct).toBeCloseTo(
      3 * vitality.effectPerLevel,
      9,
    );
    expect(upgraded.world.progression.metaStats.damagePct).toBe(0);
    expect(maxHealth(upgraded)).toBeCloseTo(maxHealth(base) * (1 + 3 * vitality.effectPerLevel), 6);
  });

  it("R-15.9: a level past the cap is clamped by metaStatsFromLevels, not by the app", () => {
    const sim = createRunSim(SETUP, undefined, undefined, { metaLevels: { vitality: 10 } });
    const clamped = metaStatsFromLevels({ vitality: 10 }).maxHealthPct;
    expect(clamped).toBeLessThan(10 * 0.04);
    expect(sim.world.progression.metaStats.maxHealthPct).toBe(clamped);
  });

  it("a fresh profile (all-zero levels) and an absent record build the same run", () => {
    const none = createRunSim(SETUP);
    const zeros = createRunSim(SETUP, undefined, undefined, {
      metaLevels: { vitality: 0, power: 0, agility: 0, precision: 0, recovery: 0 },
    });
    expect(zeros.world.progression.metaStats.isEmpty).toBe(true);
    expect(maxHealth(zeros)).toBe(maxHealth(none));
  });
});

describe("dev labs carry no permanent upgrades (R-18.15)", () => {
  it("the fight, stress, damage and status labs build with an empty metaStats", () => {
    for (const kind of ["fight", "stress"] as const) {
      expect(buildFightLab(kind).sim.world.progression.metaStats.isEmpty).toBe(true);
    }
    for (const kind of ["damage", "status"] as const) {
      expect(buildLabSim(kind).sim.world.progression.metaStats.isEmpty).toBe(true);
    }
  });
});
