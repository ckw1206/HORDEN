/**
 * The two single-column reads `R-8.3`'s Shock arc performs on the hot path:
 * `TransformStore.xzOf` (the shocked entity's position) and
 * `EnemyStore.factionOf` (a candidate's faction). Each returns the stored value,
 * reports an absent row, and builds no row object (`AGENTS.md` §4): the inner
 * `SoAStore.get`, which allocates a row, is never called.
 */
import { describe, expect, it } from "vitest";
import type { SoAStore } from "@/sim/ecs";
import { ENEMY_FACTION_HOSTILE, TransformStore } from "@/sim/combat";
import { EnemyStore } from "@/sim/combat/enemy-store";

/** Count calls to the wrapped store's allocating `get`. */
function countGets(wrapper: object): () => number {
  const inner = (wrapper as unknown as { store: SoAStore<string> }).store;
  let calls = 0;
  const original = inner.get.bind(inner);
  (inner as unknown as { get: unknown }).get = (index: number) => {
    calls += 1;
    return original(index);
  };
  return () => calls;
}

describe("R-8.3 arc store reads", () => {
  it("R-8.3: TransformStore.xzOf writes the stored x/z into out without building a row", () => {
    const transform = new TransformStore();
    transform.place(5, { x: 3.25, z: -7.5 }, 0);
    const gets = countGets(transform);
    const out = { x: 0, z: 0 };

    expect(transform.xzOf(5, out)).toBe(true);
    expect(out).toEqual({ x: 3.25, z: -7.5 });
    expect(gets()).toBe(0);
  });

  it("R-8.3: TransformStore.xzOf reports an absent row and leaves out untouched", () => {
    const transform = new TransformStore();
    const out = { x: 1, z: 2 };
    expect(transform.xzOf(9, out)).toBe(false);
    expect(out).toEqual({ x: 1, z: 2 });
  });

  it("R-8.3: EnemyStore.factionOf reads each slot's faction without building a row", () => {
    const enemy = new EnemyStore();
    enemy.set(2, { archetypeId: 0, faction: ENEMY_FACTION_HOSTILE, spawnAnchorIdx: 0, tier: 0 });
    enemy.set(4, { archetypeId: 0, faction: 1, spawnAnchorIdx: 0, tier: 0 });
    const gets = countGets(enemy);

    expect(enemy.factionOf(2)).toBe(ENEMY_FACTION_HOSTILE);
    expect(enemy.factionOf(4)).toBe(1);
    expect(enemy.factionOf(3)).toBeUndefined();
    expect(gets()).toBe(0);
  });

  it("R-8.3: the get counter detects an allocating read (non-vacuous control)", () => {
    const enemy = new EnemyStore();
    enemy.set(2, { archetypeId: 0, faction: 1, spawnAnchorIdx: 0, tier: 0 });
    const gets = countGets(enemy);
    enemy.get(2);
    expect(gets()).toBe(1);
  });
});
