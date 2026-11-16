import { ShaderLib } from "three";
import { describe, expect, it, vi } from "vitest";
import { createAnimator } from "@/render/models";
import { validateModel, type ModelRecipe } from "@/render/models";
import { ANIM_PROFILES, MESH_KIND, createSnapshotBridge } from "@/render/scene";
import { POSE_FLOATS } from "@/render/scene/instance-pool";
import { createGradientMap, createOutlineMaterial, createToonMaterial } from "@/render/scene/toon";
import { makeSnapshot } from "../scene/snapshot-fixture";

/** R-27.3 and R-27.6 wiring: each link from the recipe to the vertex shader fails the test if cut. */

const patchedVertex = (
  material: { onBeforeCompile: (s: never, r: never) => void },
  stock: string,
): string => {
  const shader = { uniforms: {}, vertexShader: stock, fragmentShader: "", defines: {} };
  material.onBeforeCompile(shader as never, undefined as never);
  return shader.vertexShader;
};

describe("R-27.3: both materials run the joint stage", () => {
  it("the body toon material patches the toon vertex shader, position and normal", () => {
    const out = patchedVertex(
      createToonMaterial(createGradientMap()),
      ShaderLib.toon!.vertexShader,
    );
    expect(out).toContain("transformed = jointPivot + hzJoint * ( transformed - jointPivot );");
    expect(out).toContain("objectNormal = hzJoint * objectNormal;");
  });

  it("the outline material patches the basic vertex shader, so the hull follows the body", () => {
    const out = patchedVertex(createOutlineMaterial(), ShaderLib.basic!.vertexShader);
    expect(out).toContain("transformed = jointPivot + hzJoint * ( transformed - jointPivot );");
  });

  it("the rotation matrices are the right-handed turns about X and Y (a flipped sign fails)", () => {
    const out = patchedVertex(createOutlineMaterial(), ShaderLib.basic!.vertexShader);
    expect(out).toContain("mat3( 1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c )");
    expect(out).toContain("mat3( c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c )");
    // The walk term multiplies the walk amount, so a standing model does not swing.
    expect(out).toContain("jointSwing.x * instancePose.y * sin( instancePose.x )");
  });
});

describe("R-27.3: the bridge publishes a pose for every drawn row", () => {
  it("a walking enemy gets a non-zero walk amount in its pool's pose lane, a standing one none", () => {
    const animator = createAnimator(ANIM_PROFILES);
    const bridge = createSnapshotBridge(undefined, animator, {
      distanceM: Number.POSITIVE_INFINITY,
      nearCap: Number.POSITIVE_INFINITY,
    });
    const lane = MESH_KIND.ENEMY_BASIC;
    for (let tick = 1; tick <= 40; tick += 1) {
      animator.begin(1 / 60);
      bridge.update(
        makeSnapshot(
          [
            { index: 1, x: tick * 0.1, z: 0, meshKind: lane },
            { index: 2, x: 5, z: 5, meshKind: lane },
          ],
          { tick, alpha: 1, player: { index: 3000 } },
        ),
      );
    }
    const pool = bridge.pools[lane]!;
    expect(pool.live).toBe(2);
    expect(pool.poses.length).toBe(pool.capacity * POSE_FLOATS);
    expect(pool.poses[1]).toBeGreaterThan(0.5);
    expect(pool.poses[POSE_FLOATS + 1]).toBe(0);
  });
});

describe("R-27.6: the registry validates every model when it loads", () => {
  it("a recipe that breaks the standard stops the registry from loading, naming file, field and rule", async () => {
    vi.resetModules();
    vi.doMock("@/render/models/recipes/demons", async () => {
      const actual = await vi.importActual<typeof import("@/render/models/recipes/demons")>(
        "@/render/models/recipes/demons",
      );
      const [first, ...rest] = actual.DEMON_RECIPES;
      const broken: ModelRecipe = { ...first!, joints: {} };
      return { ...actual, DEMON_RECIPES: [broken, ...rest] };
    });
    await expect(import("@/render/models/registry")).rejects.toThrow(
      /recipes\/demons\/basic-crawler\.ts: joints\.head: .*\(R-27\.6\)/,
    );
    vi.doUnmock("@/render/models/recipes/demons");
    vi.resetModules();
  });
});

describe("R-27.6: the validator measures what the rule says", () => {
  const leg = (offsetY: number, rotationZ = 0, shape: "sphere" | "box" = "sphere"): ModelRecipe => {
    const part = (x: number, joint: "leg_l" | "leg_r") => ({
      shape,
      size: [0.2, 0.2, 0.2] as const,
      offset: [x, offsetY, 0] as const,
      rotationDeg: [0, 0, rotationZ] as const,
      color: "ink" as const,
      joint,
    });
    const head = {
      shape: "sphere" as const,
      size: [0.2, 0.2, 0.2] as const,
      offset: [0, 1, 0] as const,
      color: "ink" as const,
      joint: "head" as const,
    };
    return {
      meshKind: MESH_KIND.ENEMY_BASIC,
      id: "probe",
      parts: [part(0.1, "leg_l"), part(-0.1, "leg_r"), head],
      joints: {
        leg_l: { pivot: [0.1, offsetY, 0] },
        leg_r: { pivot: [-0.1, offsetY, 0] },
        head: { pivot: [0, 1, 0] },
      },
      outline: "unit",
      anim: { bobHz: 1, squash: 1, cyclesPerM: 1, lean: 1, waddle: 1 },
    };
  };
  const ctx = { file: "probe.ts", requiresJoints: true };
  const feet = (r: ModelRecipe): string[] =>
    validateModel(r, ctx)
      .filter((v) => v.field.startsWith("joints.leg_"))
      .map((v) => v.field);

  it("accepts legs standing on the ground and rejects legs that float or sink (both directions)", () => {
    expect(feet(leg(0.1))).toEqual([]);
    expect(feet(leg(0.17))).toEqual(["joints.leg_l", "joints.leg_r"]);
    expect(feet(leg(-0.4))).toEqual(["joints.leg_l", "joints.leg_r"]);
  });

  it("a rotated sphere reaches no lower than its ellipsoid: a floating one is rejected", () => {
    expect(feet(leg(0.17, 45))).toEqual(["joints.leg_l", "joints.leg_r"]);
  });

  it("a pivot off a part's corner is measured by straight-line distance", () => {
    const r = leg(0.1);
    // 0.04 m off in x and in y at once: inside the tolerance per axis, outside as a distance.
    const off: ModelRecipe = {
      ...r,
      joints: { ...r.joints!, leg_l: { pivot: [0.1 + 0.1 + 0.04, 0.1 + 0.1 + 0.04, 0] } },
    };
    expect(validateModel(off, ctx).some((v) => v.field === "joints.leg_l.pivot")).toBe(true);
    const near: ModelRecipe = {
      ...r,
      joints: { ...r.joints!, leg_l: { pivot: [0.1 + 0.1 + 0.03, 0.1 + 0.1 + 0.03, 0] } },
    };
    expect(validateModel(near, ctx).some((v) => v.field === "joints.leg_l.pivot")).toBe(false);
  });
});
