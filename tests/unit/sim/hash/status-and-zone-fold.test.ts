import { describe, expect, it } from "vitest";
import { rootNetwork } from "@/content/abilities";
import {
  STATUS_INSTANCE_FOLD_FIELDS,
  STUN_BASE_DURATION_TICKS,
  type StatusStore,
} from "@/sim/combat";
import { stateHash } from "@/sim/hash";
import {
  ZONE_RECORD_FOLD,
  ZONE_RECORD_FOLD_ORDER,
  ZONE_STATS_FOLD,
  ZONE_STATS_FOLD_ORDER,
} from "@/sim/hash/zone-fold";
import { abilityZonesFor } from "@/sim/systems/ability-zones";
import { drive, equip, newHarness, spawnDummy, tape } from "../../abilities/ability-harness";

/**
 * `R-16.5` — the `StatusEffects` rows (including the `R-8.9` stun end tick and the
 * `R-8.6` Freeze-Immunity end tick) and the ability-zone pool are part of the
 * state hash, and each fold's field classification is complete.
 */

function statusStore(h: ReturnType<typeof newHarness>): StatusStore {
  return h.sim.world.stores.byName.get("StatusEffects") as StatusStore;
}

function freezeSource(nowTick: number) {
  return { sourceHandle: null, sourceDamage: 0, nowTick, element: "Water" as const };
}

describe("R-16.5 — StatusEffects folds into the state hash", () => {
  it("R-16.5/R-8.9: stunning an enemy moves the hash; the unstunned twin does not", () => {
    const a = newHarness();
    const b = newHarness();
    const ua = spawnDummy(a.sim, 4, 0);
    const ub = spawnDummy(b.sim, 4, 0);
    statusStore(a).containerFor(ua);
    statusStore(b).containerFor(ub);
    expect(stateHash(a.sim.world)).toBe(stateHash(b.sim.world));
    statusStore(a).containerFor(ua).applyStun(a.sim.world.tick, STUN_BASE_DURATION_TICKS);
    expect(stateHash(a.sim.world)).not.toBe(stateHash(b.sim.world));
  });

  it("R-16.5/R-8.3: freezing an enemy moves the hash, and so does its remaining duration", () => {
    const a = newHarness();
    const b = newHarness();
    const ua = spawnDummy(a.sim, 4, 0);
    const ub = spawnDummy(b.sim, 4, 0);
    statusStore(a).containerFor(ua).applyStatus("Freeze", freezeSource(0));
    statusStore(b).containerFor(ub);
    expect(stateHash(a.sim.world)).not.toBe(stateHash(b.sim.world));

    statusStore(b).containerFor(ub).applyStatus("Freeze", freezeSource(0));
    expect(stateHash(a.sim.world)).toBe(stateHash(b.sim.world));
    statusStore(b).peek(ub)!.instances[0]!.remainingTicks -= 1;
    expect(stateHash(a.sim.world)).not.toBe(stateHash(b.sim.world));
  });

  it("R-16.5/R-8.6: the Freeze-Immunity end tick moves the hash", () => {
    const a = newHarness();
    const b = newHarness();
    const ua = spawnDummy(a.sim, 4, 0);
    const ub = spawnDummy(b.sim, 4, 0);
    statusStore(a).containerFor(ua).grantFreezeImmunity(10);
    statusStore(b).containerFor(ub);
    expect(stateHash(a.sim.world)).not.toBe(stateHash(b.sim.world));
  });

  it("R-16.5: every StatusInstance field is folded except the creation ordinal `id`", () => {
    const h = newHarness();
    const unit = spawnDummy(h.sim, 4, 0);
    const instance = statusStore(h).containerFor(unit).applyStatus("Freeze", freezeSource(0))!;
    const unfolded = Object.keys(instance).filter(
      (k) => !(STATUS_INSTANCE_FOLD_FIELDS as readonly string[]).includes(k),
    );
    expect(unfolded).toEqual(["id"]);
  });
});

describe("R-16.5 — the ability-zone fold classifies every field", () => {
  it("R-16.5: the fold orders are exactly the fields classified folded", () => {
    const folded = (m: Record<string, string>) =>
      Object.keys(m)
        .filter((k) => m[k] === "folded")
        .sort();
    expect([...ZONE_RECORD_FOLD_ORDER].sort()).toEqual(folded(ZONE_RECORD_FOLD));
    expect([...ZONE_STATS_FOLD_ORDER].sort()).toEqual(folded(ZONE_STATS_FOLD));
  });

  it("R-16.5: mutating any folded zone field moves the hash, and restoring it restores the hash", () => {
    const h = newHarness();
    spawnDummy(h.sim, 5, 0);
    equip(h.sim, [rootNetwork]);
    drive(h, 4, tape());
    const zone = abilityZonesFor(h.sim).records.find((r) => r.live)!;
    const base = stateHash(h.sim.world);
    const record = zone as unknown as Record<string, unknown>;
    for (const field of ZONE_RECORD_FOLD_ORDER) {
      if (field === "def") continue; // a def swap is covered by the id fold below
      const before = record[field];
      record[field] = typeof before === "boolean" ? !before : (before as number) + 0.5;
      expect(stateHash(h.sim.world), field).not.toBe(base);
      record[field] = before;
      expect(stateHash(h.sim.world), field).toBe(base);
    }
    const stats = zone.stats as unknown as Record<string, number>;
    for (const field of ZONE_STATS_FOLD_ORDER) {
      stats[field]! += 0.5;
      expect(stateHash(h.sim.world), field).not.toBe(base);
      stats[field]! -= 0.5;
    }
    const def = zone.def!;
    zone.def = { ...def, id: "other" as typeof def.id };
    expect(stateHash(h.sim.world)).not.toBe(base);
    zone.def = def;
    expect(stateHash(h.sim.world)).toBe(base);
  });
});
