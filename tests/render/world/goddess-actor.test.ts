// D-682: Solenne's actor draws nothing without a defense view, follows the view's position, starts a
// bolt, a pulse and a starfall when their counters move, and stays inside its draw-call and
// triangle budget (0 dynamic lights, model <= 2k triangles).
import { describe, expect, it } from "vitest";
import { Mesh, MeshBasicMaterial, MeshToonMaterial, PointLight } from "three";
import type { DefenseRenderView } from "@/core/contracts";
import { createGoddessActor } from "@/render/world/goddess-actor";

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
    gateR: 56,
    lanesMask: 0b0111,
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

  it("holds the budget: model triangles at most 2000, no light, a bounded mesh count", () => {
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
    const shown = () =>
      meshes(actor.root).filter((m) => m.renderOrder === 2 && m.visible && m.scale.x > 7);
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
});
