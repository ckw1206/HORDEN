// R-32.3: every skill draws its own cast and impact; no two skills end in the same picture, and
// no skill falls back to its element's shared muzzle or burst.
import { describe, expect, it } from "vitest";
import {
  VFX_BURSTS,
  VFX_COLOURS,
  VFX_MUZZLES,
  VFX_SETS,
  VFX_SHAPES,
  castLayers,
  hitLayers,
  withLooks,
  type Layer,
} from "@/render/effects";

const fp = (layers: readonly Layer[] | undefined): string => JSON.stringify(layers ?? null);

describe("R-32.3 per-skill identity", () => {
  it("R-32.3: every set's cast and impact is its own, never the element's table", () => {
    const muzzles = new Set(Object.values(VFX_MUZZLES).map(fp));
    const bursts = new Set(Object.values(VFX_BURSTS).map(fp));
    for (const set of VFX_SETS) {
      const shape = VFX_SHAPES[set.shape];
      if (set.castS !== undefined) {
        expect(shape.cast, `${set.skillId} cast`).toBeDefined();
        expect(muzzles.has(fp(shape.cast)), `${set.skillId} cast is a muzzle`).toBe(false);
      }
      if (set.impactS !== undefined) {
        expect(shape.hit, `${set.skillId} impact`).toBeDefined();
        expect(bursts.has(fp(shape.hit)), `${set.skillId} impact is a burst`).toBe(false);
      }
    }
  });

  it("R-32.3: no two skills draw the same cast, and none the same impact", () => {
    for (const phase of ["cast", "hit"] as const) {
      const seen = new Map<string, string>();
      for (const set of VFX_SETS) {
        const layers = VFX_SHAPES[set.shape][phase];
        if (layers === undefined) continue;
        const key = fp(layers);
        expect(seen.get(key), `${set.skillId} ${phase} == ${seen.get(key)}`).toBeUndefined();
        seen.set(key, set.skillId);
      }
    }
  });

  it("R-32.3: two fire skills no longer end in the same burst", () => {
    const hit = (shape: keyof typeof VFX_SHAPES): string => fp(VFX_SHAPES[shape].hit);
    expect(hit("ember_orb")).not.toBe(hit("smoke_bolt"));
    expect(hit("smoke_bolt")).not.toBe(hit("fire_pillar"));
  });

  it("R-32.3: a look is laid over a shape only where the shape authors nothing itself", () => {
    const own: Layer[] = [VFX_SHAPES.needle.body[0]!];
    const out = withLooks({ needle: { body: own, hit: own }, unknown_shape: { body: own } });
    expect(out.needle.hit).toBe(own);
    expect((out.needle as { cast?: readonly Layer[] }).cast).toEqual(VFX_SHAPES.needle.cast);
    expect(out.unknown_shape).toEqual({ body: own });
    // And the builders are what they say: a flipbook layer plays, a bits layer throws.
    const look = { flip: "smoke", size: 1, fps: 40, bits: "orb", n: 3 } as const;
    expect(castLayers(look).some((l) => l.prim === "sprite" && l.frames === 8)).toBe(true);
    expect(hitLayers(look).some((l) => l.prim === "orb" && l.parts === 3)).toBe(true);
    expect(hitLayers({ ...look, bits: "none", n: 0 }).some((l) => l.prim === "orb")).toBe(false);
  });
});

describe("the Archer's arrow is not the white bolt — R-32.3", () => {
  it("R-32.3: swiftshot's arrow layer is steel, and the shared Physical token keeps R-25.2's value", () => {
    const arrow = VFX_SHAPES.needle.body.find((l) => l.prim === "arrow");
    expect(arrow?.tint).toBe("steel");
    expect(VFX_COLOURS.physical.primary).toBe(0xd8dee6);
  });
});
