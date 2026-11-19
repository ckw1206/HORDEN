import { readFileSync } from "node:fs";
import { ShaderLib } from "three";
import { describe, expect, it } from "vitest";
import {
  JOINT_NAMES,
  LANE_MODELS,
  RECOIL_S,
  assertModel,
  buildModelGeometry,
  createAnimator,
  jointSwingRad,
  laneRequiresJoints,
  validateModel,
  type JointName,
  type JointSpec,
  type ModelRecipe,
} from "@/render/models";
import * as joints from "@/render/models/joints";
import { POSE_FLOATS, createInstancePool } from "@/render/scene/instance-pool";
import { patchJointShader } from "@/render/scene/toon";

/** R-27.2 to R-27.7 (`23-model-standard.md`): the joint table, the pose, the validator. */

const CORE_RULES = readFileSync("docs/design/01-core-rules.md", "utf8");
const JOINTED = LANE_MODELS.filter((lane) => lane.recipe.joints !== undefined);
const CONTEXT = { file: "src/render/models/recipes/demons/example.ts", requiresJoints: true };

/** The reference of the vertex stage: `walk × walkAmp × sin(walkPhase) + idle + hit` about the pivot. */
function turned(
  p: readonly [number, number, number],
  pivot: readonly [number, number, number],
  swing: readonly [number, number, number, number],
  pose: readonly [number, number, number, number],
): [number, number, number] {
  const angle =
    swing[0] * pose[1] * Math.sin(pose[0]) + swing[1] * Math.sin(pose[3]) + swing[2] * pose[2];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const v = [p[0] - pivot[0], p[1] - pivot[1], p[2] - pivot[2]] as const;
  const out: [number, number, number] =
    swing[3] < 0.5
      ? [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]]
      : [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]];
  return [out[0] + pivot[0], out[1] + pivot[1], out[2] + pivot[2]];
}

/** A recipe that conforms, built from a real one so the bad cases below change one thing each. */
const GOOD: ModelRecipe = LANE_MODELS.find((l) => l.recipe.id === "basic_crawler")!.recipe;

describe("R-27.7: the constants equal the rulebook's table", () => {
  const names = Object.keys(joints).filter((k) => k.startsWith("MODEL_"));
  it("R-27.7: lists every MODEL_ constant of the rulebook section, with its value", () => {
    const section = CORE_RULES.slice(CORE_RULES.indexOf("**R-27.7"));
    const rows = [...section.matchAll(/`(MODEL_[A-Z_]+)`\s*\|\s*([0-9.]+)/g)];
    expect(rows.length).toBe(names.length);
    for (const [, name, value] of rows) {
      expect((joints as Record<string, unknown>)[name!], name).toBe(Number(value));
    }
  });
});

describe("R-27.6: validateModel — good and bad cases", () => {
  it("R-27.6: accepts every jointed recipe in the registry (good input passes)", () => {
    expect(JOINTED.length).toBe(11);
    for (const lane of JOINTED) {
      expect(validateModel(lane.recipe, CONTEXT), lane.recipe.id).toEqual([]);
    }
  });

  it("R-27.6, R-27.2: requires joints for a regular enemy and a player lane, and not for a boss", () => {
    for (const lane of LANE_MODELS) {
      const needs = laneRequiresJoints(lane.cls, lane.recipe);
      expect(lane.recipe.joints !== undefined || !needs, lane.recipe.id).toBe(true);
    }
    expect(JOINTED.map((l) => l.recipe.id).sort()).toEqual(
      [
        "aquafin",
        "basic_crawler",
        "elite_alpha",
        "elite_stormshell",
        "emberling",
        "explosive_bloom",
        "fast_skitter",
        "ranged_spitter",
        "tank_bulwark",
        "thornback",
        "treasure_imp",
      ].sort(),
    );
  });

  const rigidOf = (r: ModelRecipe): ModelRecipe => {
    const copy: { -readonly [K in keyof ModelRecipe]: ModelRecipe[K] } = { ...r };
    delete copy.joints;
    return copy;
  };
  const joint = (name: JointName) => GOOD.joints![name]!;
  const without = (name: JointName): ModelRecipe => {
    const rest: Partial<Record<JointName, JointSpec>> = { ...GOOD.joints! };
    delete rest[name];
    return { ...GOOD, joints: rest };
  };
  const bad: readonly (readonly [string, ModelRecipe, string, string])[] = [
    ["a rigid recipe where joints are required", rigidOf(GOOD), "joints.head", "R-27.6"],
    ["no head", without("head"), "joints.head", "R-27.6"],
    ["no left leg", without("leg_l"), "joints.leg_l", "R-27.6"],
    ["a lone arm", without("arm_r"), "joints.arm_r", "R-27.6"],
    [
      "an unknown joint name",
      {
        ...GOOD,
        joints: { ...GOOD.joints!, wing: { pivot: [0, 0, 0] } } as NonNullable<
          ModelRecipe["joints"]
        >,
      },
      "joints.wing",
      "R-27.2",
    ],
    [
      "a part naming an undeclared joint",
      {
        ...GOOD,
        parts: [...GOOD.parts, { ...GOOD.parts[0]!, joint: "tail" }],
        joints: without("tail").joints!,
      },
      "parts[",
      "R-27.2",
    ],
    [
      "a pivot far outside its parts",
      { ...GOOD, joints: { ...GOOD.joints!, head: { pivot: [0, 0.05, 0] } } },
      "joints.head.pivot",
      "R-27.6",
    ],
    [
      "an amplitude multiplier over the maximum",
      { ...GOOD, joints: { ...GOOD.joints!, head: { ...joint("head"), amp: 9 } } },
      "joints.head.amp",
      "R-27.6",
    ],
    [
      "the left and right legs swapped (left parts at -x)",
      {
        ...GOOD,
        joints: { ...GOOD.joints!, leg_l: joint("leg_r"), leg_r: joint("leg_l") },
        parts: GOOD.parts.map((p) =>
          p.joint === "leg_l"
            ? { ...p, joint: "leg_r" as const }
            : p.joint === "leg_r"
              ? { ...p, joint: "leg_l" as const }
              : p,
        ),
      },
      "joints.leg_l",
      "R-27.6",
    ],
    [
      "legs that hang above the ground",
      {
        ...GOOD,
        parts: GOOD.parts.map((p) =>
          p.joint?.startsWith("leg_")
            ? { ...p, offset: [p.offset[0], p.offset[1] + 0.5, p.offset[2]] as const }
            : p,
        ),
        joints: {
          ...GOOD.joints!,
          leg_l: {
            pivot: [
              joint("leg_l").pivot[0],
              joint("leg_l").pivot[1] + 0.5,
              joint("leg_l").pivot[2],
            ],
          },
          leg_r: {
            pivot: [
              joint("leg_r").pivot[0],
              joint("leg_r").pivot[1] + 0.5,
              joint("leg_r").pivot[2],
            ],
          },
        },
      },
      "joints.leg_",
      "R-27.6",
    ],
    [
      "a joint with no part",
      { ...GOOD, parts: GOOD.parts.filter((p) => p.joint !== "tail") },
      "joints.tail",
      "R-27.6",
    ],
    [
      "too many parts",
      { ...GOOD, parts: [...GOOD.parts, ...GOOD.parts, ...GOOD.parts] },
      "parts",
      "R-27.5",
    ],
  ];
  it.each(bad)(
    "R-27.2, R-27.5, R-27.6: rejects %s, naming the file, the field and the rule",
    (_name, recipe, field, rule) => {
      const found = validateModel(recipe, CONTEXT);
      const hit = found.find((v) => v.field.startsWith(field) && v.rule === rule);
      expect(hit, JSON.stringify(found)).toBeDefined();
      expect(hit!.file).toBe(CONTEXT.file);
      expect(() => assertModel(recipe, CONTEXT)).toThrow(
        new RegExp(
          `${CONTEXT.file.replace(/[.\\/]/g, "\\$&")}: ${field.replace(/[[\]]/g, "\\$&")}.*\\(${rule}\\)`,
        ),
      );
    },
  );
});

describe("R-27.3: the swing reaches the geometry and the shader", () => {
  const geometry = buildModelGeometry(GOOD);
  const pivots = geometry.getAttribute("jointPivot");
  const swings = geometry.getAttribute("jointSwing");
  const positions = geometry.getAttribute("position");

  /** The vertex of `joint` farthest from its pivot: the tip a swing moves most. */
  function tipOf(name: JointName): number {
    const pivot = GOOD.joints![name]!.pivot;
    let best = -1;
    let reach = -1;
    for (let i = 0; i < positions.count; i += 1) {
      if (swings.getX(i) === 0 && swings.getY(i) === 0 && swings.getZ(i) === 0) continue;
      if (
        pivots.getX(i) !== Math.fround(pivot[0]) ||
        pivots.getY(i) !== Math.fround(pivot[1]) ||
        pivots.getZ(i) !== Math.fround(pivot[2])
      ) {
        continue;
      }
      const d = Math.hypot(
        positions.getX(i) - pivot[0],
        positions.getY(i) - pivot[1],
        positions.getZ(i) - pivot[2],
      );
      if (d > reach) {
        reach = d;
        best = i;
      }
    }
    return best;
  }

  const swingOf = (i: number): [number, number, number, number] => [
    swings.getX(i),
    swings.getY(i),
    swings.getZ(i),
    swings.getW(i),
  ];

  it("R-27.2: a torso vertex carries zeros and never moves", () => {
    let torso = 0;
    for (let i = 0; i < positions.count; i += 1) {
      if (swings.getX(i) !== 0 || swings.getY(i) !== 0 || swings.getZ(i) !== 0) continue;
      torso += 1;
      expect(pivots.getX(i) + pivots.getY(i) + pivots.getZ(i)).toBe(0);
    }
    expect(torso).toBeGreaterThan(0);
  });

  it("R-27.3: a foot moves fore-aft when the model walks, the legs in opposition, by at least a hand's width", () => {
    const left = tipOf("leg_l");
    const right = tipOf("leg_r");
    const at = (i: number): [number, number, number] => [
      positions.getX(i),
      positions.getY(i),
      positions.getZ(i),
    ];
    const pivotL = GOOD.joints!.leg_l!.pivot;
    const pivotR = GOOD.joints!.leg_r!.pivot;
    const walkQuarter = [Math.PI / 2, 1, 0, 0] as const;
    const l = turned(at(left), pivotL, swingOf(left), walkQuarter);
    const r = turned(at(right), pivotR, swingOf(right), walkQuarter);
    const dzL = l[2] - at(left)[2];
    const dzR = r[2] - at(right)[2];
    expect(Math.abs(dzL)).toBeGreaterThan(0.1);
    expect(Math.abs(dzR)).toBeGreaterThan(0.1);
    expect(Math.sign(dzL)).toBe(-Math.sign(dzR));
    // The turn is rigid: the tip stays the same distance from its pivot.
    const reach = (p: readonly number[], q: readonly number[]): number =>
      Math.hypot(p[0]! - q[0]!, p[1]! - q[1]!, p[2]! - q[2]!);
    expect(reach(l, pivotL)).toBeCloseTo(reach(at(left), pivotL), 6);
  });

  it("R-27.3: a standing model (walk amount 0, hit 0, idle phase 0) is exactly its rest pose", () => {
    const i = tipOf("leg_l");
    const p: [number, number, number] = [positions.getX(i), positions.getY(i), positions.getZ(i)];
    const rest = turned(p, GOOD.joints!.leg_l!.pivot, swingOf(i), [1.3, 0, 0, 0]);
    expect(rest[0]).toBeCloseTo(p[0], 9);
    expect(rest[1]).toBeCloseTo(p[1], 9);
    expect(rest[2]).toBeCloseTo(p[2], 9);
  });

  it("R-27.3: the head recoils on a hit and the swing is zero without it (the swing is what moves it)", () => {
    const i = tipOf("head");
    const p: [number, number, number] = [positions.getX(i), positions.getY(i), positions.getZ(i)];
    const hit = turned(p, GOOD.joints!.head!.pivot, swingOf(i), [0, 0, 1, 0]);
    expect(Math.hypot(hit[1] - p[1], hit[2] - p[2])).toBeGreaterThan(0.05);
    const dead = turned(p, GOOD.joints!.head!.pivot, [0, 0, 0, 0], [0, 0, 1, 0]);
    expect(dead).toEqual(p);
  });

  it("R-27.3: jointSwingRad folds the gait signs: left leg with right arm, opposite the right leg", () => {
    const sw = (n: JointName): number[] => {
      const out: [number, number, number, number] = [0, 0, 0, 0];
      jointSwingRad(n, 1, out);
      return out;
    };
    expect(Math.sign(sw("leg_l")[0]!)).toBe(Math.sign(sw("arm_r")[0]!));
    expect(Math.sign(sw("leg_l")[0]!)).toBe(-Math.sign(sw("leg_r")[0]!));
    expect(sw("tail")[3]).toBe(1);
    for (const n of JOINT_NAMES.filter((j) => j !== "tail")) expect(sw(n)[3]).toBe(0);
  });

  it("R-27.3: the vertex shader patch turns position and normal about the pivot, in body and hull alike", () => {
    for (const lib of [ShaderLib.toon!, ShaderLib.basic!]) {
      const shader = { vertexShader: lib.vertexShader };
      patchJointShader(shader);
      expect(shader.vertexShader).toContain("attribute vec3 jointPivot");
      expect(shader.vertexShader).toContain("attribute vec4 instancePose");
      expect(shader.vertexShader).toContain(
        "transformed = jointPivot + hzJoint * ( transformed - jointPivot );",
      );
    }
    const body = { vertexShader: ShaderLib.toon!.vertexShader };
    patchJointShader(body);
    expect(body.vertexShader).toContain("objectNormal = hzJoint * objectNormal;");
    // The patch must land before the instance matrix: it edits `transformed`, not the clip position.
    expect(body.vertexShader.indexOf("hzJoint * ( transformed")).toBeLessThan(
      body.vertexShader.indexOf("project_vertex"),
    );
  });
});

describe("R-27.3: the animator publishes the pose of a row", () => {
  const profile = { bobHz: 1.5, squash: 1, cyclesPerM: 0.5, lean: 1, heightM: 1, liftM: 0 };
  function row(): { m: Float32Array; c: Float32Array; p: Float32Array } {
    return { m: new Float32Array(16), c: new Float32Array(3), p: new Float32Array(POSE_FLOATS) };
  }

  it("R-27.3: walking advances the walk phase and raises the walk amount; standing leaves it at zero", () => {
    const a = createAnimator([profile]);
    const r = row();
    for (let f = 0; f < 60; f += 1) {
      a.begin(1 / 60);
      a.apply(r.m, 0, r.c, 0, 0, 7, f * 0.05, 0, 0, 0, r.p, 0);
    }
    expect(r.p[1]).toBeGreaterThan(0.9);
    expect(r.p[0]).not.toBe(0);
    const s = createAnimator([profile]);
    const q = row();
    for (let f = 0; f < 60; f += 1) {
      s.begin(1 / 60);
      s.apply(q.m, 0, q.c, 0, 0, 7, 3, 0, 3, 0, q.p, 0);
    }
    expect(q.p[1]).toBe(0);
  });

  it("R-27.3, R-28.5: a hit sets the hit fraction and it decays to zero over RECOIL_S", () => {
    const a = createAnimator([profile]);
    const r = row();
    a.begin(1 / 60);
    a.apply(r.m, 0, r.c, 0, 0, 9, 0, 0, 0, 0, r.p, 0);
    a.flash(9);
    a.apply(r.m, 0, r.c, 0, 0, 9, 0, 0, 0, 0, r.p, 0);
    expect(r.p[2]).toBeGreaterThan(0.9);
    for (let f = 0; f < Math.ceil(RECOIL_S * 60) + 1; f += 1) {
      a.begin(1 / 60);
      a.apply(r.m, 0, r.c, 0, 0, 9, 0, 0, 0, 0, r.p, 0);
    }
    expect(r.p[2]).toBe(0);
  });

  it("R-27.3: two entities idle out of step (the phase comes from the handle), and the pose is optional", () => {
    const a = createAnimator([profile]);
    const r = row();
    const q = row();
    a.begin(1 / 60);
    a.apply(r.m, 0, r.c, 0, 0, 1, 0, 0, 0, 0, r.p, 0);
    a.apply(q.m, 0, q.c, 0, 0, 2, 0, 0, 0, 0, q.p, 0);
    expect(r.p[3]).not.toBe(q.p[3]);
    expect(() => a.apply(r.m, 0, r.c, 0, 0, 1, 0, 0, 0, 0)).not.toThrow();
  });
});

describe("R-27.5: the pose pool keeps the pool invariant", () => {
  it("R-27.5: allocate, release everything: poses are zero and the length is the capacity × POSE_FLOATS", () => {
    const pool = createInstancePool(8);
    expect(pool.poses.length).toBe(8 * POSE_FLOATS);
    for (let i = 0; i < 8; i += 1) {
      const slot = pool.acquire();
      pool.poses.fill(1, slot * POSE_FLOATS, slot * POSE_FLOATS + POSE_FLOATS);
    }
    expect(pool.acquire()).toBe(-1);
    pool.releaseAll();
    expect(pool.live).toBe(0);
    expect(pool.poses.length).toBe(8 * POSE_FLOATS);
    expect(pool.poses.every((v) => v === 0)).toBe(true);
  });
});
