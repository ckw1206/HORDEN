// `02` §9.1: the render snapshot carries a row for every live loot pickup, in the lane that its
// kind, rarity and current amount pick (R-24.7, R-24.9), with the amount in the value channel.
import { describe, expect, it } from "vitest";
import { MESH_KIND } from "@/core/contracts";
import { createRngStreams } from "@/core/rng";
import { createSim, type SimDeps } from "@/sim";
import { collectLootWhere, type LootPickup } from "@/sim/loot";
import { publishRenderSnapshot } from "@/sim/snapshot";
import { spawnXpOrbs, progressionFor } from "@/sim/progression";
import { GOLD_TIER_LARGE, GOLD_TIER_MEDIUM } from "@/content/balance";
import { createFixtureSpec } from "../../harness/content-fixture";
import { createFixedClock } from "../../harness/clock-fixture";

function sim() {
  const deps: SimDeps = {
    rng: { create: (seed: number) => createRngStreams(seed) },
    clock: createFixedClock(),
    content: createFixtureSpec().build(),
    events: { emit: () => undefined },
    config: {
      mode: "classic",
      difficulty: "Normal",
      creatureId: "emberling",
      runSeed: 7,
      metaStats: {},
    },
  };
  return createSim(deps);
}

type Sim = ReturnType<typeof sim>;
type Spec = Partial<Pick<LootPickup, "lootKind" | "amount" | "rarity" | "x" | "z">>;

/** Put one live pickup on the ground the way `sim/loot` does: acquire, fill, append. */
function drop(s: Sim, spec: Spec): LootPickup {
  const loot = s.world.loot;
  const p = loot.pool.acquire()!;
  p.index = loot.nextIndex & 0xffff;
  loot.nextIndex += 1;
  p.lootKind = spec.lootKind ?? "gold";
  p.amount = spec.amount ?? 1;
  p.rarity = spec.rarity ?? "common";
  p.x = spec.x ?? 0;
  p.z = spec.z ?? 0;
  loot.pickups.push(p);
  return p;
}

/** The (lane, value, slot) of every loot row of a publish. */
function lootRows(s: Sim) {
  const snap = publishRenderSnapshot(s, 0);
  const rows: { lane: number; value: number; slot: number }[] = [];
  const lanes = snap.entities;
  for (let i = 0; i < snap.entityHandles.length; i += 1) {
    const lane = lanes[i * 7 + 5]!;
    if (lane >= MESH_KIND.LOOT_GEAR_COMMON)
      rows.push({ lane, value: snap.orbValues![i]!, slot: lanes[i * 7]! });
  }
  return rows;
}

describe("the loot item lane of the render snapshot (R-23.11, R-24.7, 02 §9.1)", () => {
  it("R-23.11: a gear pickup's row carries its base-item index plus one, every other row zero", () => {
    const s = sim();
    const bow = drop(s, { lootKind: "gear", rarity: "rare", amount: 1 });
    bow.baseIndex = 0;
    const axe = drop(s, { lootKind: "gear", rarity: "epic", amount: 1 });
    axe.baseIndex = 6;
    drop(s, { lootKind: "gold", amount: 1 });
    drop(s, { lootKind: "ember_shard", amount: 2 });
    const snap = publishRenderSnapshot(s, 0);
    const items = snap.lootItems!;
    expect(items).toBeInstanceOf(Uint8Array);
    expect(items.length).toBe(snap.entityHandles.length);
    const lanes = snap.entities;
    const byLane = new Map<number, number>();
    for (let i = 0; i < items.length; i += 1) byLane.set(lanes[i * 7 + 5]!, items[i]!);
    expect(byLane.get(MESH_KIND.LOOT_GEAR_RARE)).toBe(1);
    expect(byLane.get(MESH_KIND.LOOT_GEAR_EPIC)).toBe(7);
    expect(byLane.get(MESH_KIND.GOLD_COIN)).toBe(0);
    expect(byLane.get(MESH_KIND.LOOT_EMBER_SHARD)).toBe(0);
    expect([...byLane.keys()].sort()).toContain(MESH_KIND.GOLD_COIN);
  });

  it("is a read-only projection: publishing twice changes no pickup and no tick state", () => {
    const s = sim();
    const p = drop(s, { lootKind: "gear", rarity: "rare", amount: 1 });
    p.baseIndex = 3;
    const before = JSON.stringify({ p, tick: s.world.tick, n: s.world.loot.pickups.length });
    publishRenderSnapshot(s, 0);
    publishRenderSnapshot(s, 0.5);
    expect(JSON.stringify({ p, tick: s.world.tick, n: s.world.loot.pickups.length })).toBe(before);
  });
});

describe("loot pickup rows in the render snapshot (R-24.7, R-24.9, R-23.12)", () => {
  it("R-24.7: gear is drawn by rarity and each material in its own lane", () => {
    const s = sim();
    drop(s, { lootKind: "gear", rarity: "common", amount: 1 });
    drop(s, { lootKind: "gear", rarity: "rare", amount: 1 });
    drop(s, { lootKind: "gear", rarity: "epic", amount: 1 });
    drop(s, { lootKind: "gear", rarity: "ultimate", amount: 1 });
    drop(s, { lootKind: "ember_shard", amount: 3 });
    drop(s, { lootKind: "aether_core", amount: 2 });
    const rows = lootRows(s);
    expect(rows.map((r) => r.lane)).toEqual([
      MESH_KIND.LOOT_GEAR_COMMON,
      MESH_KIND.LOOT_GEAR_RARE,
      MESH_KIND.LOOT_GEAR_EPIC,
      MESH_KIND.LOOT_GEAR_ULTIMATE,
      MESH_KIND.LOOT_EMBER_SHARD,
      MESH_KIND.LOOT_AETHER_CORE,
    ]);
    expect(rows.map((r) => r.value)).toEqual([1, 1, 1, 1, 3, 2]);
  });

  it("R-24.9: a gold pickup's lane follows its amount at the GOLD_TIER thresholds", () => {
    const s = sim();
    const amounts = [
      1,
      GOLD_TIER_MEDIUM - 1,
      GOLD_TIER_MEDIUM,
      GOLD_TIER_LARGE - 1,
      GOLD_TIER_LARGE,
    ];
    for (const amount of amounts) drop(s, { lootKind: "gold", amount });
    expect(lootRows(s).map((r) => r.lane)).toEqual([
      MESH_KIND.GOLD_COIN,
      MESH_KIND.GOLD_COIN,
      MESH_KIND.GOLD_POUCH,
      MESH_KIND.GOLD_POUCH,
      MESH_KIND.GOLD_HEAP,
    ]);
  });

  it("R-23.19, R-24.9: a merge that crosses a tier moves the same pickup's row up a lane", () => {
    const s = sim();
    const p = drop(s, { lootKind: "gold", amount: GOLD_TIER_MEDIUM - 1 });
    const before = lootRows(s);
    expect(before.map((r) => r.lane)).toEqual([MESH_KIND.GOLD_COIN]);
    p.amount += 1;
    const mid = lootRows(s);
    expect(mid.map((r) => r.lane)).toEqual([MESH_KIND.GOLD_POUCH]);
    expect(mid[0]!.slot).toBe(before[0]!.slot);
    p.amount = GOLD_TIER_LARGE;
    expect(lootRows(s).map((r) => [r.lane, r.value])).toEqual([
      [MESH_KIND.GOLD_HEAP, GOLD_TIER_LARGE],
    ]);
  });

  it("R-23.12: a collected pickup's row disappears and the others keep their slots and order", () => {
    const s = sim();
    const a = drop(s, { lootKind: "gear", rarity: "rare" });
    const b = drop(s, { lootKind: "ember_shard", amount: 2 });
    const c = drop(s, { lootKind: "gold", amount: 9 });
    const before = lootRows(s);
    expect(before).toHaveLength(3);
    collectLootWhere(s.world.loot, 1, { emit: () => undefined }, (p) => p === b);
    const after = lootRows(s);
    expect(after.map((r) => r.slot)).toEqual([before[0]!.slot, before[2]!.slot]);
    expect(after.map((r) => r.lane)).toEqual([MESH_KIND.LOOT_GEAR_RARE, MESH_KIND.GOLD_POUCH]);
    expect(after.map((r) => r.slot)).toEqual([...after.map((r) => r.slot)].sort((x, y) => x - y));
    expect([a.index, c.index]).toEqual([0, 2]);
    collectLootWhere(s.world.loot, 2, { emit: () => undefined }, () => true);
    expect(lootRows(s)).toEqual([]);
  });

  it("R-24.7: the existing rows keep their order and slots; loot rows come after the XP orbs", () => {
    const s = sim();
    const run = progressionFor(s.world);
    spawnXpOrbs(run, "basic", 1, 1, 0, 5);
    const withoutLoot = publishRenderSnapshot(s, 0);
    const base = Array.from(withoutLoot.entities);
    const baseRows = withoutLoot.entityHandles.length;
    drop(s, { lootKind: "gold", amount: 1 });
    const snap = publishRenderSnapshot(s, 0);
    expect(snap.entityHandles.length).toBe(baseRows + 1);
    expect(Array.from(snap.entities.subarray(0, baseRows * 7))).toEqual(base);
    expect(snap.entities[baseRows * 7]!).toBeGreaterThan(snap.entities[(baseRows - 1) * 7]!);
  });
});
