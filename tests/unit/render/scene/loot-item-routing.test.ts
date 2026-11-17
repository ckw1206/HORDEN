import { describe, expect, it } from "vitest";
import { BASE_ITEMS } from "@/content/gear";
import { MESH_KIND, createLootActors, createSnapshotBridge } from "@/render/scene";
import { LOOT_ITEM_KEYS, LOOT_ITEM_OF_ROW } from "@/render/scene/loot-item-meshes";
import { makeSnapshot } from "./snapshot-fixture";

/** `23` §8, R-24.7: a gear pickup whose item has a mesh draws it; every other pickup keeps its marker. */

const INDEX = (id: string): number => BASE_ITEMS.findIndex((b) => b.id === id);

function bridge(): ReturnType<typeof createSnapshotBridge> {
  return createSnapshotBridge(undefined, null, {
    distanceM: Number.POSITIVE_INFINITY,
    nearCap: Number.POSITIVE_INFINITY,
  });
}

function withItems(
  rows: { index: number; lane: number; item: number }[],
): ReturnType<typeof makeSnapshot> {
  const snap = makeSnapshot(
    rows.map((r) => ({ index: r.index, x: r.index, z: 0, meshKind: r.lane })),
    { tick: 1, alpha: 0, player: { index: 9000 } },
  );
  // The fixture's player row is among the rows: align the item lane to every row.
  const items = new Uint8Array(snap.entityHandles.length);
  const lanes = snap.entities;
  for (let i = 0; i < items.length; i += 1) {
    const row = rows.find((r) => r.index === lanes[i * 7]);
    items[i] = row?.item ?? 0;
  }
  return { ...snap, lootItems: items };
}

describe("the loot item registry rows", () => {
  it("maps the longbow, axe and greatsword to their meshes and every other base item to none", () => {
    const keyOf = (id: string): string | undefined =>
      LOOT_ITEM_KEYS[LOOT_ITEM_OF_ROW[INDEX(id) + 1]!];
    expect(keyOf("windthread_longbow")).toBe("bow");
    expect(keyOf("ironroot_axe")).toBe("axe");
    expect(keyOf("dawnsplitter_greatsword")).toBe("sword");
    expect(keyOf("ashweave_robe")).toBeUndefined();
    expect(LOOT_ITEM_OF_ROW[0]).toBe(-1);
  });
});

describe("the bridge routes item pickups — 23 §8", () => {
  const bow = INDEX("windthread_longbow") + 1;
  const robe = INDEX("ashweave_robe") + 1;

  it("keeps the rarity silhouette while the mesh is not enabled", () => {
    const b = bridge();
    b.update(withItems([{ index: 5, lane: MESH_KIND.LOOT_GEAR_RARE, item: bow }]));
    expect(b.pools[MESH_KIND.LOOT_GEAR_RARE]!.live).toBe(1);
    expect(b.itemPools.every((p) => p.live === 0)).toBe(true);
  });

  it("draws the item mesh once enabled, with the rarity row keeping its translation and a collapsed silhouette", () => {
    const b = bridge();
    b.itemEnabled[LOOT_ITEM_KEYS.indexOf("bow")] = 1;
    b.update(
      withItems([
        { index: 5, lane: MESH_KIND.LOOT_GEAR_RARE, item: bow },
        { index: 6, lane: MESH_KIND.LOOT_GEAR_RARE, item: robe },
        { index: 7, lane: MESH_KIND.GOLD_COIN, item: 0 },
      ]),
    );
    const bowPool = b.itemPools[LOOT_ITEM_KEYS.indexOf("bow")]!;
    expect(bowPool.live).toBe(1);
    expect(b.itemPools.reduce((n, p) => n + p.live, 0)).toBe(1);
    const lane = b.pools[MESH_KIND.LOOT_GEAR_RARE]!;
    expect(lane.live).toBe(2);
    // Slot 0 is the bow's rarity row: its silhouette is collapsed, its translation kept (the beam reads it).
    expect(Array.from(lane.matrices.subarray(0, 12)).every((v) => v === 0)).toBe(true);
    expect(lane.matrices[12]).toBeCloseTo(5, 5);
    expect(bowPool.matrices[12]).toBeCloseTo(5, 5);
    // The robe has no mesh: its silhouette is drawn as before.
    expect(Math.abs(lane.matrices[16]!)).toBeGreaterThan(0);
    expect(b.pools[MESH_KIND.GOLD_COIN]!.live).toBe(1);
  });

  it("a snapshot with no item lane routes nothing", () => {
    const b = bridge();
    b.itemEnabled.fill(1);
    b.update(
      makeSnapshot([{ index: 5, x: 1, z: 0, meshKind: MESH_KIND.LOOT_GEAR_RARE }], {
        tick: 1,
        alpha: 0,
        player: { index: 9000 },
      }),
    );
    expect(b.itemPools.every((p) => p.live === 0)).toBe(true);
  });
});

describe("an item mesh spins and bobs like its pickup — 23 §8, 09 §15.3", () => {
  it("rotates the item row over time and keeps its translation x and z", () => {
    const b = bridge();
    b.itemEnabled[LOOT_ITEM_KEYS.indexOf("bow")] = 1;
    const actors = createLootActors();
    const bow = INDEX("windthread_longbow") + 1;
    const snap = withItems([{ index: 5, lane: MESH_KIND.LOOT_GEAR_RARE, item: bow }]);
    const pool = b.itemPools[LOOT_ITEM_KEYS.indexOf("bow")]!;
    const yaw = (): number => Math.atan2(-pool.matrices[2]!, pool.matrices[0]!);
    b.update(snap);
    actors.update(b.pools, 0.1, false, b.itemPools);
    const first = yaw();
    b.update(snap);
    actors.update(b.pools, 0.5, false, b.itemPools);
    expect(yaw()).not.toBeCloseTo(first, 2);
    expect(pool.matrices[12]).toBeCloseTo(5, 5);
    // Reduced motion: a still item.
    b.update(snap);
    actors.update(b.pools, 0.5, true, b.itemPools);
    const still = yaw();
    b.update(snap);
    actors.update(b.pools, 0.5, true, b.itemPools);
    expect(yaw()).toBeCloseTo(still, 6);
  });
});
