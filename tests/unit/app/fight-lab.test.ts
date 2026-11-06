/**
 * The fight and stress labs boot the real sim and step it. The sim's own
 * `Transform` store is `TransformStore` (`02` §4.4); the lab must seed that
 * instance rather than replace it with a look-alike, because the spawn drain
 * writes spawn placements through `place()` (`R-2.12`).
 */
import { describe, expect, it } from "vitest";
import { buildFightLab } from "@/app/dev/fight-lab";
import { TransformStore } from "@/sim/combat";

describe("app/dev fight-lab boots and steps the real sim", () => {
  for (const kind of ["fight", "stress"] as const) {
    it(`${kind}: advancing 120 ticks does not throw and the world's tick moves`, () => {
      const lab = buildFightLab(kind);
      expect(() => lab.advance(120)).not.toThrow();
      expect(lab.sim.world.tick).toBeGreaterThanOrEqual(120);
    });

    it(`${kind}: the world's Transform store is the sim's TransformStore and carries the seeded population`, () => {
      const lab = buildFightLab(kind);
      const transform = lab.sim.world.stores.byName.get("Transform");
      expect(transform).toBeInstanceOf(TransformStore);
      const store = transform as TransformStore;
      let rows = 0;
      store.forEachRow(() => {
        rows += 1;
      });
      expect(rows).toBeGreaterThan(0);
    });
  }
});
