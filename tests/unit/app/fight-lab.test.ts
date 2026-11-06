/**
 * The fight and stress labs boot the real sim and step it. The sim's own
 * `Transform` store is `TransformStore` (`02` §4.4); the lab must seed that
 * instance rather than replace it with a look-alike, because the spawn drain
 * writes spawn placements through `place()` (`R-2.12`).
 */
import { describe, expect, it } from "vitest";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import { FIGHT_SCENES, buildFightLab } from "@/app/dev/fight-lab";
import { TransformStore } from "@/sim/combat";

/** The slot the lab gives the player; the enemies take every other row. */
const PLAYER_SLOT = 0;

/** The world's Transform store, asserted to be the sim's own `TransformStore`. */
function transformOf(lab: ReturnType<typeof buildFightLab>): TransformStore {
  const transform = lab.sim.world.stores.byName.get("Transform");
  expect(transform).toBeInstanceOf(TransformStore);
  return transform as TransformStore;
}

/** The slots of every Transform row, in ascending sweep order. */
function slotsOf(store: TransformStore): number[] {
  const slots: number[] = [];
  store.forEachRow((index) => {
    slots.push(index);
  });
  return slots;
}

describe("app/dev fight-lab boots and steps the real sim", () => {
  for (const kind of ["fight", "stress"] as const) {
    const seeded = FIGHT_SCENES[kind].seedEnemiesAlive;

    it(`${kind}: advancing 120 ticks does not throw, the world's tick moves, and the sim's TransformStore still carries the whole population`, () => {
      const lab = buildFightLab(kind);
      expect(() => lab.advance(120)).not.toThrow();
      expect(lab.sim.world.tick).toBeGreaterThanOrEqual(120);
      const slots = slotsOf(transformOf(lab));
      expect(slots.filter((slot) => slot !== PLAYER_SLOT).length).toBeGreaterThanOrEqual(seeded);
    });

    it(`${kind}: the world's Transform store is the sim's TransformStore and carries the player plus every seeded enemy`, () => {
      const lab = buildFightLab(kind);
      const slots = slotsOf(transformOf(lab));
      expect(seeded).toBeGreaterThan(1);
      // R-11.14: both scenes are defined as the population held at the cap.
      expect(seeded).toBe(MAX_ENEMIES_ALIVE);
      expect(lab.counters().enemiesAlive).toBeLessThanOrEqual(MAX_ENEMIES_ALIVE);
      expect(slots).toContain(PLAYER_SLOT);
      expect(slots.filter((slot) => slot !== PLAYER_SLOT)).toHaveLength(seeded);
      expect(lab.counters().enemiesAlive).toBe(seeded);
    });
  }
});
