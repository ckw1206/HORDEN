// D-528: the engine's static world is built from the region's data and its solid big props, in
// authored order; a capsule that starts inside a collider is pushed out; a sphere cast stops at a
// blocking solid (R-2.7, R-2.9, R-5.11). The cross-platform half is tools/physics-hash-check.mjs.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { MAP_DEFS, requireRegion, solidPropInstances } from "@/content/maps";
import { slideXZ, solidsFor, type SolidBox } from "@/sim/world";
import { GROUP_STATIC, SEES_BOSS, SEES_ENEMY, StaticWorld, initPhysics } from "@/sim/physics";
import { MAX_STEP_HEIGHT_M } from "@/content/hazards";

type RegionId = Parameters<typeof requireRegion>[0];
const regions = MAP_DEFS.flatMap((m) =>
  [...m.regions.keys()].map((id) => ({ map: m, region: requireRegion(id) })),
);

function worldOf(id: string): { world: StaticWorld; region: ReturnType<typeof requireRegion> } {
  const region = requireRegion(id as RegionId);
  return {
    world: new StaticWorld(solidsFor(region), region.bounds, region.elevation.length),
    region,
  };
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
    expect(
      () => new fresh.StaticWorld(solidsFor(region), region.bounds, region.elevation.length),
    ).toThrow(/initPhysics/);
  });

  for (const { region } of regions) {
    it(`${region.id}: one collider per platform and taller-than-a-step obstacle (ramps excluded) plus four walls`, () => {
      const solids = solidsFor(region);
      const expected =
        solids.boxes.filter(
          (b, i) =>
            !b.isRamp &&
            (i < region.elevation.length || b.maxY - solids.floorY > MAX_STEP_HEIGHT_M),
        ).length + 4;
      const world = new StaticWorld(solids, region.bounds, region.elevation.length);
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

  describe("a capsule that starts inside a blocker leaves it (every blocker kind, every region)", () => {
    const out = { x: 0, z: 0 };
    const depthIn = (b: SolidBox, x: number, z: number): number =>
      Math.max(0, Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z));
    const starts: readonly [string, (b: SolidBox) => [number, number]][] = [
      ["0.5 m inside a face", (b) => [b.minX + 0.5, (b.minZ + b.maxZ) / 2]],
      ["at the centre", (b) => [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2]],
    ];
    const moves: readonly [string, number][] = [
      ["standing still", 0],
      ["walking toward +x", 1],
      ["walking toward -x", -1],
    ];
    for (const { region } of regions) {
      const solids = solidsFor(region);
      // authored obstacles and solid props are `STATIC`, platforms `PLATFORM`; an enemy and a boss
      // see both; a step-height box is walked over and is no blocker. An obstacle standing on a
      // platform is walled in twice over (no mover is ever legally there), so it is not a case.
      const onPlatform = (b: SolidBox): boolean =>
        solids.boxes.some(
          (p, i) =>
            i < region.elevation.length &&
            !p.isRamp &&
            p.maxY > MAX_STEP_HEIGHT_M &&
            b.minX < p.maxX &&
            b.maxX > p.minX &&
            b.minZ < p.maxZ &&
            b.maxZ > p.minZ,
        );
      const kinds: { kind: string; sees: number; boxes: SolidBox[] }[] = [
        { kind: "obstacle", sees: SEES_ENEMY, boxes: [] },
        { kind: "solid prop", sees: SEES_ENEMY, boxes: [] },
        { kind: "platform", sees: SEES_BOSS, boxes: [] },
      ];
      solids.boxes.forEach((b, i) => {
        if (b.isRamp || b.maxY <= MAX_STEP_HEIGHT_M) return;
        if (i < region.elevation.length) kinds[2]!.boxes.push(b);
        else if (onPlatform(b)) return;
        else if (region.obstacles[i - region.elevation.length]!.id.startsWith("prop_"))
          kinds[1]!.boxes.push(b);
        else kinds[0]!.boxes.push(b);
      });
      for (const { kind, sees, boxes } of kinds) {
        if (boxes.length === 0) continue;
        it(`${region.id}: ${kind} (${boxes.length} boxes)`, () => {
          const world = new StaticWorld(solids, region.bounds, region.elevation.length);
          const bad: string[] = [];
          for (const b of boxes) {
            for (const [startName, at] of starts) {
              for (const [moveName, dir] of moves) {
                let [x, z] = at(b);
                for (let t = 0; t < 120; t += 1) {
                  world.slide(region.bounds, sees, x, z, x + dir / 20, z, 0.4, 1.7, out);
                  x = out.x;
                  z = out.z;
                }
                const depth = depthIn(b, x, z);
                if (depth > 0.05)
                  bad.push(
                    `${JSON.stringify(b)} ${startName}, ${moveName}: ended ${depth.toFixed(2)} m inside`,
                  );
              }
            }
          }
          expect(bad).toEqual([]);
          world.dispose();
        });
      }
    }

    it("control: a mover that sees only obstacles ignores a platform, so a capsule inside one stays (the group filter works)", () => {
      const region = requireRegion("region_verdant_outer" as RegionId);
      const solids = solidsFor(region);
      const platform = solids.boxes.find(
        (b, i) => i < region.elevation.length && !b.isRamp && b.maxY > 1,
      )!;
      const world = new StaticWorld(solids, region.bounds, region.elevation.length);
      const x = (platform.minX + platform.maxX) / 2;
      const z = (platform.minZ + platform.maxZ) / 2;
      world.slide(region.bounds, GROUP_STATIC, x, z, x, z, 0.4, 1.7, out);
      expect(depthIn(platform, out.x, out.z)).toBeGreaterThan(1);
      world.slide(region.bounds, SEES_ENEMY, x, z, x, z, 0.4, 1.7, out);
      expect(depthIn(platform, out.x, out.z)).toBe(0);
      world.slide(region.bounds, SEES_BOSS, x, z, x, z, 0.4, 1.7, out);
      expect(depthIn(platform, out.x, out.z)).toBe(0);
      world.dispose();
    });

    it("control: the stock slide leaves a capsule standing at a rock's centre inside it", () => {
      const region = requireRegion("region_verdant_outer" as RegionId);
      const solids = solidsFor(region);
      const rock = solids.boxes
        .filter((b, i) => i >= region.elevation.length && !b.isRamp && b.maxY > 1)
        .sort((a, b) => area(b) - area(a))[0]!;
      const cx = (rock.minX + rock.maxX) / 2;
      const cz = (rock.minZ + rock.maxZ) / 2;
      slideXZ(solids, region.bounds, cx, cz, cx, cz, 0.4, 1.7, out);
      expect(depthIn(rock, out.x, out.z)).toBeGreaterThan(1);
    });
  });

  describe("the groups and the broad phase", () => {
    it("a platform's side stops a boss's and an enemy's feeler cast, and not an obstacles-only one", () => {
      const region = requireRegion("region_verdant_outer" as RegionId);
      const solids = solidsFor(region);
      const platform = solids.boxes.find(
        (b, i) => i < region.elevation.length && !b.isRamp && b.maxY > 1,
      )!;
      const world = new StaticWorld(solids, region.bounds, region.elevation.length);
      const z = (platform.minZ + platform.maxZ) / 2;
      const x = platform.minX - 3;
      expect(world.castCapsuleBlocked(SEES_BOSS, x, z, 6, 0, 0.4, 1.7, 0.999)).toBe(true);
      expect(world.castCapsuleBlocked(SEES_ENEMY, x, z, 6, 0, 0.4, 1.7, 0.999)).toBe(true);
      expect(world.castCapsuleBlocked(GROUP_STATIC, x, z, 6, 0, 0.4, 1.7, 0.999)).toBe(false);
      world.dispose();
    });

    it("the arena edge alone does not block a feeler (the walls are not in a mover's groups)", () => {
      const region = requireRegion("region_verdant_outer" as RegionId);
      const world = new StaticWorld(solidsFor(region), region.bounds, region.elevation.length);
      const b = region.bounds;
      // along the west wall, clear of obstacles, toward the wall's face but not past the inset
      expect(
        world.castCapsuleBlocked(SEES_BOSS, b.minX + 3, b.minZ + 1.5, -2.5, 0, 0.4, 1.7, 0.999),
      ).toBe(false);
      world.dispose();
    });

    it("open ground never reaches the engine; a step beside a rock does", () => {
      const region = requireRegion("region_verdant_outer" as RegionId);
      const world = new StaticWorld(solidsFor(region), region.bounds, region.elevation.length);
      const out = { x: 0, z: 0 };
      const b = region.bounds;
      world.slide(b, SEES_ENEMY, b.minX + 1, b.minZ + 1, b.minX + 1.1, b.minZ + 1.1, 0.4, 1.2, out);
      expect(world.engineSlides).toBe(0);
      expect(out.x).toBeCloseTo(b.minX + 1.1, 12);
      const rock = solidsFor(region).boxes.find(
        (bx, i) => i >= region.elevation.length && bx.maxY > 1,
      )!;
      world.slide(
        b,
        SEES_ENEMY,
        rock.minX - 0.6,
        (rock.minZ + rock.maxZ) / 2,
        rock.minX - 0.5,
        (rock.minZ + rock.maxZ) / 2,
        0.4,
        1.2,
        out,
      );
      expect(world.engineSlides).toBe(1);
      world.dispose();
    });
  });
});
