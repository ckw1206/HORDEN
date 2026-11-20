import { DataTexture, ShaderLib } from "three";
import { describe, expect, it, vi } from "vitest";

/**
 * R-27.18: the shader's clip indices, the act codes and the animator's attack code all come from
 * the order of `ENEMY_BAKED_CLIPS`. This test runs them against a different order and checks each
 * follows it, so no index is a literal that only matches today's order.
 */

const ORDER = ["death", "hit", "move", "attack", "idle"] as const;

vi.mock("@/render/models/enemy-models", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/render/models/enemy-models")>();
  return {
    ...actual,
    ENEMY_BAKED_CLIPS: ORDER,
    ENEMY_CLIP_INDEX: Object.fromEntries(ORDER.map((name, i) => [name, i])),
  };
});

describe("clip indices follow ENEMY_BAKED_CLIPS (R-27.18)", () => {
  it("writes the idle, move and hit indices of the shader from the clip order", async () => {
    const { patchBakedSkinShader, clipTable } = await import("@/render/scene/baked-skin");
    const clips = Object.fromEntries(
      ORDER.map((name, i) => [name, { start: i * 10, frames: 10, loop: false, seconds: 1 }]),
    );
    const shader = {
      vertexShader: ShaderLib.toon!.vertexShader,
      uniforms: {} as Record<string, { value: unknown }>,
    };
    patchBakedSkinShader(
      shader,
      new DataTexture(new Float32Array(4), 1, 1),
      clipTable({ clips: clips as never }),
    );
    const text = shader.vertexShader;
    expect(text).toContain("hzSkin( 4, instancePose.w");
    expect(text).toContain("hzSkin( 2, instancePose.x");
    expect(text).toContain("hzSkin( 1, 1.0 - instancePose.z )");
    expect(text).not.toContain("hzSkin( 0, instancePose");
    expect(text).not.toContain("hzSkin( 3, 1.0 - instancePose.z )");
  });

  it("derives the act codes from the clip order", async () => {
    const { ACT_CLIP } = await import("@/render/scene/instance-pool");
    expect(ACT_CLIP.attack).toBe(ORDER.indexOf("attack"));
    expect(ACT_CLIP.death).toBe(ORDER.indexOf("death"));
  });

  it("derives the animator's attack act from the clip order", async () => {
    const { createAnimator } = await import("@/render/models");
    const a = createAnimator([
      { bobHz: 1, squash: 0, cyclesPerM: 1, lean: 0, waddle: 0, heightM: 1, liftM: 0 },
    ]);
    a.setLaneBaked(0, 2, 1);
    a.begin(1 / 60);
    a.tell(9, 0.5);
    const acts = new Float32Array(4);
    a.apply(
      new Float32Array(16),
      0,
      new Float32Array(3),
      0,
      0,
      9,
      0,
      0,
      0,
      0,
      new Float32Array(4),
      0,
      acts,
      0,
    );
    expect(acts[0]).toBe(ORDER.indexOf("attack"));
  });
});
