import { describe, expect, it } from "vitest";
import {
  brambleSweep,
  deepCurrent,
  frostShard,
  rootNetwork,
  umbralTempest,
} from "@/content/abilities";
import {
  evoDeepCurrent,
  evoRootNetwork,
  evoUmbralTempest,
  type EvolutionDef,
} from "@/content/evolutions";
import { SPECIAL_UPGRADES } from "@/content/upgrades";
import { loadContent } from "@/content/registry";
import type { EntityHandle } from "@/core/ids";
import { secondsToTicks } from "@/core/time";
import type { StatusStore } from "@/sim/combat/status-store";
import type { Sim } from "@/sim/bootstrap";
import { fillAbilityStats, createAbilityStats } from "@/sim/abilities/stats";
import { isEvolutionEligible } from "@/sim/upgrades";
import { stateHash } from "@/sim/hash";
import { abilityZonesFor } from "@/sim/systems/ability-zones";
import { damageEvents, drive, equip, newHarness, spawnDummy, tape } from "./ability-harness";

/**
 * The evolution paths beyond the MVP entry (`04` §9.7, `R-10.12`), the Frost
 * Shard level-4 track entry (`04` §3.1 #5) and the ability-zone `R-16.5` fold.
 * Each `it` names the rule it protects.
 */

function statusCount(sim: Sim, target: EntityHandle, kind: string): number {
  const store = sim.world.stores.byName.get("StatusEffects") as StatusStore;
  const container = store.peek(target);
  return container === undefined ? 0 : container.countOf(kind as never);
}

const NEW_EVOLUTIONS: readonly [EvolutionDef, string, string][] = [
  [evoDeepCurrent, "tide_lance", "stone_skin"],
  [evoRootNetwork, "bramble_sweep", "broodroot"],
  [evoUmbralTempest, "umbral_darts", "keen_edge"],
];

describe("R-10.12 — the new evolution recipes load and arm", () => {
  it("R-10.12: the loaded catalogue validates with every new recipe and carrier", () => {
    expect(() => loadContent()).not.toThrow();
    for (const [evo] of NEW_EVOLUTIONS) {
      const carrier = SPECIAL_UPGRADES.find((u) => u.id === evo.ingredientUpgradeIds[0]);
      expect(carrier?.effects[0]).toEqual({ kind: "evolution", evolutionId: evo.id });
    }
    expect(brambleSweep.evolutionIngredientOf).toEqual(["evo_root_network"]);
  });

  it("R-10.12: each recipe arms at ingredient level 5 with its passive, and not otherwise", () => {
    for (const [evo, ingredient, passive] of NEW_EVOLUTIONS) {
      const at = (level: number, passives: string[]) =>
        isEvolutionEligible(evo, {
          ownedAbilities: [{ id: ingredient, level }],
          ownedPassives: passives,
        });
      expect(at(5, [passive]), evo.id).toBe(true);
      expect(at(4, [passive]), evo.id).toBe(false);
      expect(at(5, []), evo.id).toBe(false);
    }
  });
});

describe("R-10.12 — each output changes behaviour, not only damage", () => {
  it("R-10.12/R-5.13: deep_current is a player-following aura that always Slows", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 3, 0);
    equip(h.sim, [deepCurrent]);
    drive(h, secondsToTicks(2), tape());
    const hits = damageEvents(h.drainEvents(), unit).filter((e) => e.abilityId === "deep_current");
    expect(hits.length).toBeGreaterThanOrEqual(3);
    expect(hits[0]!.amount).toBe(2.5);
    expect(statusCount(h.sim, unit, "Slow")).toBe(1);
    expect(abilityZonesFor(h.sim).liveCount).toBe(1);
  });

  it("R-10.12/R-8.5: root_network drops a ground zone that stacks Poison on the pack", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 5, 0);
    equip(h.sim, [rootNetwork]);
    drive(h, secondsToTicks(1.2), tape());
    const hits = damageEvents(h.drainEvents(), unit).filter((e) => e.abilityId === "root_network");
    expect(hits.length).toBeGreaterThanOrEqual(3);
    expect(hits[0]!.amount).toBe(4.5);
    // Poison is independent-instance (R-8.3): one instance per zone wave.
    expect(statusCount(h.sim, unit, "Poison")).toBeGreaterThanOrEqual(3);
  });

  it("R-10.12/R-5.8: umbral_tempest darts home and every hit applies Vulnerability", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 6, 4);
    equip(h.sim, [umbralTempest]);
    drive(h, secondsToTicks(3), tape());
    const hits = damageEvents(h.drainEvents(), unit).filter(
      (e) => e.abilityId === "umbral_tempest",
    );
    expect(hits.length).toBeGreaterThan(0);
    expect(statusCount(h.sim, unit, "Vulnerability")).toBeGreaterThan(0);
  });
});

describe("04 §3.1 #5 — Frost Shard level-4 track entry", () => {
  it("04 §3.1 #5: level 4 adds one shard, level 3 does not (cinder_bolt's L4)", () => {
    const stats = createAbilityStats();
    expect(fillAbilityStats(frostShard, 3, stats).projectileCount).toBe(frostShard.projectileCount);
    expect(fillAbilityStats(frostShard, 4, stats).projectileCount).toBe(
      frostShard.projectileCount + 1,
    );
    expect(frostShard.upgradeTrack.map((e) => e.level)).toEqual([2, 3, 4, 5]);
  });
});

describe("R-16.5 — ability zones are folded into the state hash", () => {
  it("R-16.5: a live zone moves the hash, and its centre and expiry each move it", () => {
    const h = newHarness();
    spawnDummy(h.sim, 5, 0);
    equip(h.sim, [rootNetwork]);
    drive(h, 4, tape());
    const zones = abilityZonesFor(h.sim);
    expect(zones.liveCount).toBe(1);
    const zone = zones.records.find((r) => r.live)!;
    const live = stateHash(h.sim.world);
    zone.live = false;
    expect(stateHash(h.sim.world)).not.toBe(live);
    zone.live = true;
    expect(stateHash(h.sim.world)).toBe(live);

    zone.x += 0.25;
    const moved = stateHash(h.sim.world);
    expect(moved).not.toBe(live);
    zone.x -= 0.25;
    expect(stateHash(h.sim.world)).toBe(live);

    zone.expiresAtTick += 1;
    expect(stateHash(h.sim.world)).not.toBe(live);
  });
});
