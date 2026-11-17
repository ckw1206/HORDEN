// D-528: the engine's static world is built from the region's data and its solid big props, in
// authored order; a capsule that starts inside a collider is pushed out; a sphere cast stops at a
// blocking solid (R-2.7, R-2.9, R-5.11). The cross-platform half is tools/physics-hash-check.mjs.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MAP_DEFS, requireRegion, solidPropInstances } from "@/content/maps";
import { slideXZ, solidsFor, type SolidBox } from "@/sim/world";
import { StaticWorld, initPhysics } from "@/sim/physics";

type RegionId = Parameters<typeof requireRegion>[0];
const regions = MAP_DEFS.flatMap((m) =>
  [...m.regions.keys()].map((id) => ({ map: m, region: requireRegion(id) })),
);

function worldOf(id: string): { world: StaticWorld; region: ReturnType<typeof requireRegion> } {
  const region = requireRegion(id as RegionId);
  return { world: new StaticWorld(solidsFor(region), region.bounds), region };
}

const area = (b: SolidBox): number => (b.maxX - b.minX) * (b.maxZ - b.minZ);

describe("sim/physics static world (D-528)", () => {
  beforeAll(async () => {
    await initPhysics();
  });

  it("refuses to build before the wasm is loaded", async () => {
    vi.resetModules();
    const fresh = await import("@/sim/physics");
    const region = requireRegion("region_verdant_outer" as RegionId);
    expect(() => new fresh.StaticWorld(solidsFor(region), region.bounds)).toThrow(/initPhysics/);
  });

  for (const { region } of regions) {
    it(`${region.id}: one collider per platform and obstacle (ramps excluded) plus four walls`, () => {
      const solids = solidsFor(region);
      const expected = solids.boxes.filter((b) => !b.isRamp).length + 4;
      const world = new StaticWorld(solids, region.bounds);
      expect(world.colliderCount).toBe(expected);
      // every obstacle the region lists, generated solid props included, is a collider
      expect(solids.boxes.length).toBe(region.elevation.length + region.obstacles.length);
      world.dispose();
    });
  }

  it("includes the big props the map keeps as solids and no decoration", () => {
    const { map, region } = regions.find((r) => r.region.id === "region_verdant_outer")!;
    const props = region.obstacles.filter((o) => o.id.startsWith("prop_"));
    expect(props.length, "the region has solid props").toBeGreaterThan(0);
    expect(props.length).toBeLessThanOrEqual(solidPropInstances(map).length);
    const { world } = worldOf(region.id);
    for (const o of props) {
      const cx = (o.aabb.minX + o.aabb.maxX) / 2;
      const cz = (o.aabb.minZ + o.aabb.maxZ) / 2;
      const y = o.aabb.maxY / 2;
      // a sphere swept in from 3 m away stops at the prop
      expect(world.castSphere(cx - 3, y, cz, cx, cz, 0.15), o.id).toBe(true);
    }
    // grass, flowers and small stones are not obstacles, so nothing stops a cast across empty ground
    expect(region.obstacles.some((o) => /grass|flower|bush|stone/.test(o.id))).toBe(false);
    world.dispose();
  });

  it("a cast along the floor between props reaches the far side (the control: it can pass)", () => {
    const { world, region } = worldOf("region_verdant_outer");
    const b = region.bounds;
    const clear = { x: b.minX + 1, z: b.minZ + 1 };
    expect(world.castSphere(clear.x, 1, clear.z, clear.x + 0.2, clear.z + 0.2, 0.15)).toBe(false);
    world.dispose();
  });

  it("a cast stops at the arena wall (R-2.4)", () => {
    const { world, region } = worldOf("region_verdant_outer");
    const b = region.bounds;
    const y = 1;
    // from just inside the west edge toward outside the bounds: the boundary collider stops it
    expect(world.castSphere(b.minX + 0.5, y, b.minZ + 20, b.minX - 2, b.minZ + 20, 0.15)).toBe(
      true,
    );
    world.dispose();
  });

  describe("a capsule that starts inside a collider", () => {
    const { region } = { region: requireRegion("region_verdant_outer" as RegionId) };
    const solids = solidsFor(region);
    const rock = solids.boxes
      .filter((b) => !b.isRamp && b.maxY > 1)
      .sort((a, b) => area(b) - area(a))[0]!;
    const cx = (rock.minX + rock.maxX) / 2;
    const cz = (rock.minZ + rock.maxZ) / 2;
    const depth = (x: number, z: number): number =>
      Math.max(0, Math.min(x - rock.minX, rock.maxX - x, z - rock.minZ, rock.maxZ - z));
    const cases: readonly [string, number, number, number][] = [
      ["0.5 m inside, walking out", rock.minX + 0.5, -1, 0],
      ["0.5 m inside, walking deeper", rock.minX + 0.5, 1, 0],
      ["at the centre, walking", cx, 1, 0],
      ["at the centre, standing still", cx, 0, 0],
    ];
    for (const [label, startX, dirX, dirZ] of cases) {
      it(`the engine resolves it (${label})`, () => {
        const world = new StaticWorld(solids, region.bounds);
        const out = { x: 0, z: 0 };
        let x = startX;
        let z = cz;
        for (let t = 0; t < 300; t += 1) {
          world.slide(region.bounds, x, z, x + (dirX * 3) / 60, z + (dirZ * 3) / 60, 0.4, 1.7, out);
          x = out.x;
          z = out.z;
        }
        expect(depth(x, z), `ended ${depth(x, z)} m inside`).toBe(0);
        world.dispose();
      });
    }

    it("control: the stock slide leaves a capsule standing at the centre inside the box", () => {
      const out = { x: 0, z: 0 };
      slideXZ(solids, region.bounds, cx, cz, cx, cz, 0.4, 1.7, out);
      expect(depth(out.x, out.z)).toBeGreaterThan(1);
    });
  });
});
