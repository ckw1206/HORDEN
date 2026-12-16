// D-682, D-698: Solenne's actor draws nothing without a defense view, follows the view's position,
// starts a bolt, a pulse and a starfall when their counters move, plays her figure's clips from the
// same counters, and stays inside its budget (0 dynamic lights, built parts <= 2k triangles; the
// figure passes the goddess model rules).
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AdditiveBlending,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NormalBlending,
  PerspectiveCamera,
  PointLight,
  ShaderMaterial,
  Vector3,
} from "three";
import type { DefenseRenderView } from "@/core/contracts";
import { createGoddessActor } from "@/render/world/goddess-actor";
import { SOLENNE_MODEL, parseCharacterGltf } from "@/render/models";
import type { GoddessFigure } from "@/render/world/goddess-actor";

function view(patch: Partial<DefenseRenderView> = {}): DefenseRenderView {
  return {
    x: 3,
    z: -4,
    hpFrac: 1,
    wardFrac: 0,
    phase: 1,
    round: 5,
    boltSeq: 0,
    boltX: 10,
    boltZ: 6,
    pulseSeq: 0,
    starfallSeq: 0,
    hurtSeq: 0,
    domeOn: false,
    tiers: [0, 0, 0, 0],
    sanctuaryR: 6,
    boltRangeM: 14,
    gateR: 56,
    lanesMask: 0b0111,
    marks: new Float32Array(64),
    markCount: 0,
    watching: -1,
    watchX: 0,
    watchY: 0,
    watchZ: 0,
    ...patch,
  };
}

function meshes(root: { traverse(fn: (o: unknown) => void): void }): Mesh[] {
  const out: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) out.push(o);
  });
  return out;
}

describe("goddess actor", () => {
  const make = () => createGoddessActor(new MeshToonMaterial(), new MeshBasicMaterial());

  it("is hidden without a view and follows the view's place with one", () => {
    const actor = make();
    actor.update(undefined, 0, 0);
    expect(actor.root.visible).toBe(false);
    actor.update(view(), 0, 1.5);
    expect(actor.root.visible).toBe(true);
    expect(actor.root.position.toArray()).toEqual([3, 1.5, -4]);
    actor.dispose();
  });

  it("holds the budget: built triangles at most 2000, no light, a bounded mesh count", () => {
    const actor = make();
    let triangles = 0;
    let lights = 0;
    actor.root.traverse((o) => {
      if (o instanceof PointLight) lights += 1;
    });
    for (const m of meshes(actor.root)) {
      const index = m.geometry.getIndex();
      const count = index === null ? m.geometry.getAttribute("position").count : index.count;
      // The outline hulls are the same triangles again, drawn once.
      if (m.material instanceof MeshToonMaterial) triangles += count / 3;
    }
    expect(lights).toBe(0);
    expect(triangles).toBeLessThanOrEqual(2000);
    expect(meshes(actor.root).length).toBeLessThanOrEqual(28);
    actor.dispose();
  });

  it("starts a bolt when the counter moves, aimed from her palm to the target, and ends it", () => {
    const actor = make();
    actor.update(view(), 100, 0);
    const bolts = () => meshes(actor.root).filter((m) => m.renderOrder === 4 && m.visible);
    expect(bolts()).toHaveLength(0);
    actor.update(view({ boltSeq: 1 }), 101, 0);
    expect(bolts()).toHaveLength(1);
    actor.update(view({ boltSeq: 1 }), 101 + 60, 0);
    expect(bolts()).toHaveLength(0);
    actor.dispose();
  });

  it("plays the pulse ring and the starfall ring only for their lifetimes", () => {
    const actor = make();
    actor.update(view(), 200, 0);
    // The sanctuary (6 m) and the range ring are always up; the pulse and the starfall come and go.
    const always = (m: Mesh) => m.name === "goddess-range" || m.name === "goddess-sanctuary";
    const shown = () =>
      meshes(actor.root).filter(
        (m) => m.renderOrder === 2 && m.visible && m.scale.x > 7 && !always(m),
      );
    expect(shown()).toHaveLength(0);
    actor.update(view({ pulseSeq: 1, starfallSeq: 1 }), 201, 0);
    const during = meshes(actor.root).filter((m) => m.renderOrder === 2 && m.visible);
    expect(during.length).toBeGreaterThanOrEqual(2);
    actor.update(view({ pulseSeq: 1, starfallSeq: 1 }), 201 + 120, 0);
    expect(shown()).toHaveLength(0);
    actor.dispose();
  });

  it("opens only the gates of the open lanes in the prep and lights them all in the assault", () => {
    const actor = make();
    actor.update(view({ phase: 0, lanesMask: 0b0001 }), 10, 0);
    const gates = () => meshes(actor.root).filter((m) => m.scale.y === 7 && m.visible);
    expect(gates()).toHaveLength(1);
    actor.update(view({ phase: 1, lanesMask: 0b0001 }), 11, 0);
    expect(gates()).toHaveLength(4);
    actor.dispose();
  });

  it("raises the dome only while the view says so", () => {
    const actor = make();
    const dome = () => meshes(actor.root).filter((m) => m.renderOrder === 3 && m.visible);
    actor.update(view({ domeOn: true }), 5, 0);
    expect(dome()).toHaveLength(1);
    actor.update(view({ domeOn: false }), 6, 0);
    expect(dome()).toHaveLength(0);
    actor.dispose();
  });

  it("draws her range ring at Dawnbolt's reach, apart from the sanctuary, and grows it with the view", () => {
    const actor = make();
    actor.update(view({ boltRangeM: 14 }), 1, 0);
    const range = actor.root.getObjectByName("goddess-range") as Mesh;
    const sanctuary = actor.root.getObjectByName("goddess-sanctuary") as Mesh;
    expect(range.visible).toBe(true);
    expect(range.scale.x).toBe(14);
    expect(sanctuary.scale.x).toBe(6);
    // The ring is an ink line, alpha-blended; the sanctuary is an additive glow.
    expect((range.material as ShaderMaterial).blending).toBe(NormalBlending);
    expect((sanctuary.material as ShaderMaterial).blending).toBe(AdditiveBlending);
    actor.update(view({ boltRangeM: 16 }), 2, 0);
    expect(range.scale.x).toBe(16);
    actor.update(view({ boltRangeM: 0 }), 3, 0);
    expect(range.visible).toBe(false);
    actor.dispose();
  });

  it("draws on an unscaled dais, with her figure at the model's scale above it", () => {
    expect(SOLENNE_MODEL.figureScale).toBeGreaterThanOrEqual(2);
    expect(SOLENNE_MODEL.figureScale).toBeLessThanOrEqual(3);
    const actor = make();
    const figure = actor.root.getObjectByName("goddess-figure")!;
    actor.update(view({ x: 0, z: 0 }), 1, 0);
    expect(figure.position.y).toBe(SOLENNE_MODEL.daisH);
    expect(figure.scale.x).toBe(SOLENNE_MODEL.figureScale);
    actor.dispose();
  });

  it("D-698: colours the stand-in palm orb from her blue effects ramp, not ember", () => {
    const ramp = ["sky_top", "water", "flower_white"];
    for (const p of SOLENNE_MODEL.orb.parts) expect(ramp).toContain(p.color);
  });

  it("ships a figure with the hero clips under the goddess triangle cap", async () => {
    const file = readFileSync(`public/assets/models/${SOLENNE_MODEL.file}.glb`);
    const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength);
    const { summary } = await parseCharacterGltf(bytes, "solenne.glb", "goddess");
    expect(summary.clipNames).toEqual(expect.arrayContaining(["idle", "cast", "hit", "death"]));
  });

  it("loads her figure once and plays idle, cast, hit and death from the sim's counters", async () => {
    const played: string[] = [];
    let loads = 0;
    let opacity = 1;
    const figure: GoddessFigure = {
      root: new Group(),
      play: (clip) => void played.push(clip),
      update: () => {},
      setOpacity: (a) => void (opacity = a),
      dispose: () => {},
    };
    const actor = createGoddessActor(new MeshToonMaterial(), new MeshBasicMaterial(), () => {
      loads += 1;
      return Promise.resolve(figure);
    });
    actor.update(undefined, 0, 0);
    expect(loads).toBe(0);
    actor.update(view(), 1, 0);
    await Promise.resolve();
    actor.update(view(), 2, 0);
    expect(played).toEqual(["idle"]);
    actor.update(view({ boltSeq: 1 }), 3, 0);
    actor.update(view({ boltSeq: 1 }), 200, 0);
    actor.update(view({ boltSeq: 1, hurtSeq: 1 }), 201, 0);
    actor.update(view({ boltSeq: 1, hurtSeq: 1 }), 400, 0);
    actor.update(view({ boltSeq: 1, hurtSeq: 1, hpFrac: 0 }), 401, 0);
    actor.update(view({ boltSeq: 2, hurtSeq: 1, hpFrac: 0 }), 402, 0);
    expect(played).toEqual(["idle", "cast", "idle", "hit", "idle", "death"]);
    expect(loads).toBe(1);
    expect(opacity).toBe(1);
    actor.dispose();
  });

  it("casts from her right hand: a sigil before it and a lance with its spiral to the target", async () => {
    const body = new Group();
    const hand = new Group();
    hand.name = "hand_r";
    hand.position.set(0.3, 1.4, 0.2);
    body.add(hand);
    let floor = 0;
    const figure: GoddessFigure = {
      root: body,
      play: () => {},
      update: () => {},
      setFloor: (y) => void (floor = y),
      dispose: () => {},
    };
    const actor = createGoddessActor(new MeshToonMaterial(), new MeshBasicMaterial(), () =>
      Promise.resolve(figure),
    );
    actor.update(view({ x: 0, z: 0 }), 1, 0);
    await Promise.resolve();
    actor.update(view({ x: 0, z: 0, boltX: 10, boltZ: 0, boltSeq: 1 }), 2, 0);
    expect(floor).toBe(SOLENNE_MODEL.daisH);
    const sigil = actor.root.getObjectByName("goddess-sigil")!;
    expect(sigil.visible).toBe(true);
    const shown = meshes(actor.root).filter((m) => m.visible);
    const lance = shown.find((m) => m.renderOrder === 4)!;
    const swirl = shown.find((m) => m.renderOrder === 5)!;
    const palm = new Vector3();
    hand.getWorldPosition(palm);
    const mid = palm
      .clone()
      .add(new Vector3(10, 0.9, 0))
      .multiplyScalar(0.5);
    expect(lance.position.distanceTo(mid)).toBeLessThan(1e-6);
    expect(swirl.position.distanceTo(mid)).toBeLessThan(1e-6);
    actor.update(view({ x: 0, z: 0, boltX: 10, boltZ: 0, boltSeq: 1 }), 2 + 60, 0);
    expect(sigil.visible).toBe(false);
    actor.dispose();
  });

  it("fires Dawnbolt from the scaled figure's palm orb", () => {
    const actor = make();
    actor.update(view({ x: 0, z: 0, boltX: 10, boltZ: 0 }), 100, 0);
    actor.update(view({ x: 0, z: 0, boltX: 10, boltZ: 0, boltSeq: 1 }), 101, 0);
    const bolt = meshes(actor.root).find((m) => m.renderOrder === 4 && m.visible)!;
    const orb = new Vector3(
      SOLENNE_MODEL.orbPos[0] * SOLENNE_MODEL.figureScale,
      SOLENNE_MODEL.daisH +
        (SOLENNE_MODEL.orbPos[1] - SOLENNE_MODEL.daisH) * SOLENNE_MODEL.figureScale,
      SOLENNE_MODEL.orbPos[2] * SOLENNE_MODEL.figureScale,
    );
    const target = new Vector3(10, 0.9, 0);
    const mid = orb.clone().add(target).multiplyScalar(0.5);
    expect(bolt.position.distanceTo(mid)).toBeLessThan(1e-6);
    expect(bolt.scale.y).toBeCloseTo(orb.distanceTo(target), 6);
    actor.dispose();
  });

  it("fades her figure while she stands between the camera and the hero, and only then", () => {
    const actor = make();
    const camera = new PerspectiveCamera();
    const body = actor.root.getObjectByName("goddess-dais")!.children[0] as Mesh;
    const lookFrom = (x: number, z: number, toX: number, toZ: number): void => {
      camera.position.set(x, 4, z);
      camera.lookAt(toX, 1.6, toZ);
      camera.updateMatrixWorld(true);
      body.onBeforeRender(
        undefined as never,
        undefined as never,
        camera,
        body.geometry,
        body.material as never,
        undefined as never,
      );
    };
    actor.update(view({ x: 0, z: 0 }), 0, 0);
    // The hero 4 m in front of her, the camera 7 m behind the hero on her far side: she is in the way.
    lookFrom(-11, 0, -4, 0);
    lookFrom(3, 0, -4, 0);
    for (let tick = 1; tick <= 20; tick += 1) actor.update(view({ x: 0, z: 0 }), tick, 0);
    expect(actor.figureOpacity).toBeCloseTo(0.3, 6);
    // The camera beside her, looking past her at a hero off to the side: she is drawn whole again.
    lookFrom(0, 12, 7, 12);
    for (let tick = 21; tick <= 40; tick += 1) actor.update(view({ x: 0, z: 0 }), tick, 0);
    expect(actor.figureOpacity).toBe(1);
    // Facing her from in front, the hero between: she stays whole, the hero is in front of her.
    lookFrom(-12, 0, -5, 0);
    actor.update(view({ x: 0, z: 0 }), 41, 0);
    expect(actor.figureOpacity).toBe(1);
    actor.dispose();
  });
});
