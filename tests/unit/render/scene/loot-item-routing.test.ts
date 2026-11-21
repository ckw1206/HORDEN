import { describe, expect, it } from "vitest";
import { BASE_ITEMS } from "@/content/gear";
import { MESH_KIND, createSnapshotBridge } from "@/render/scene";
import { LOOT_ITEM_KEYS, LOOT_ITEM_OF_ROW } from "@/render/scene/loot-item-meshes";
import { makeSnapshot } from "./snapshot-fixture";

/** `23` §8, R-24.7: no gear base item routes to an item mesh; every gear pickup keeps its rarity container. */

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

describe("a gear pickup draws its rarity container — R-24.7, 23 §8", () => {
  it("maps no base item to an item mesh", () => {
    expect(LOOT_ITEM_KEYS).toEqual([]);
    expect(Array.from(LOOT_ITEM_OF_ROW).every((k) => k === -1)).toBe(true);
  });

  it("keeps a weapon pickup on its rarity lane with its container drawn", () => {
    const b = bridge();
    b.itemEnabled.fill(1);
    const bow = INDEX("windthread_longbow") + 1;
    b.update(withItems([{ index: 5, lane: MESH_KIND.LOOT_GEAR_RARE, item: bow }]));
    const lane = b.pools[MESH_KIND.LOOT_GEAR_RARE]!;
    expect(lane.live).toBe(1);
    expect(Math.abs(lane.matrices[0]!)).toBeGreaterThan(0);
    expect(b.itemPools).toHaveLength(0);
  });
});
