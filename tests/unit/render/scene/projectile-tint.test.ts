import { describe, expect, it } from "vitest";
import { abilityRowOf } from "@/content/abilities";
import { VFX_COLOURS, VFX_SETS, vfxSetIndex } from "@/render/effects";
import { MESH_KIND, createSnapshotBridge, srgbToLinear } from "@/render/scene";
import { writeProjectileTint } from "@/render/scene/projectile-tint";
import { makeSnapshot } from "./snapshot-fixture";

/** `22`, `02` §9.1: a player projectile's body takes its skill's effect colour (`R-25.2`). */

const LANE = MESH_KIND.UNSPECIFIED_OR_PROJECTILE;

function bodyColour(skillId: string): number[] {
  const bridge = createSnapshotBridge();
  const tint = abilityRowOf(skillId) + 1;
  bridge.update(
    makeSnapshot([{ index: 5, x: 2, z: 0, meshKind: LANE, tint }], { tick: 1, alpha: 0 }),
  );
  return Array.from(bridge.pools[LANE]!.colors.slice(0, 3));
}

function primaryOf(skillId: string): number[] {
  const hex = VFX_COLOURS[VFX_SETS[vfxSetIndex(skillId)]!.colour].primary;
  return [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((c) => srgbToLinear(c / 255));
}

describe("projectile body colour by skill — 22, R-25.2", () => {
  it("draws a fire skill's bolt in the fire colour and a water skill's in the water colour", () => {
    const fire = bodyColour("cinder_bolt");
    const water = bodyColour("tide_lance");
    primaryOf("cinder_bolt").forEach((v, i) => expect(fire[i]).toBeCloseTo(v, 5));
    primaryOf("tide_lance").forEach((v, i) => expect(water[i]).toBeCloseTo(v, 5));
    expect(fire).not.toEqual(water);
    expect(fire).not.toEqual([1, 1, 1]);
  });

  it("leaves a projectile with no skill (tint 0) white and writes nothing for an unknown row", () => {
    const bridge = createSnapshotBridge();
    bridge.update(
      makeSnapshot([{ index: 5, x: 2, z: 0, meshKind: LANE, tint: 0 }], { tick: 1, alpha: 0 }),
    );
    expect(Array.from(bridge.pools[LANE]!.colors.slice(0, 3))).toEqual([1, 1, 1]);
    const out = new Float32Array([7, 7, 7]);
    writeProjectileTint(out, 0, 99999);
    writeProjectileTint(out, 0, 0);
    expect(Array.from(out)).toEqual([7, 7, 7]);
  });
});
