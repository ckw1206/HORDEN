/**
 * `render/world/field-actor` — the vigil's ground marks (D-685): lane braziers, Eclipse anchors and
 * Ember Offerings, drawn from the `marks` of the snapshot's defense block.
 *
 * A pool of sixteen small meshes, each given a shape and a colour by its mark's kind each frame
 * (assigning a shared geometry and material allocates nothing). Unlit braziers grow as they are
 * held; lit ones and offerings are bright, anchors are dark violet. No lights.
 */

import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
} from "three";
import type { DefenseRenderView } from "@/core/contracts";
import { PALETTE_LINEAR, type PaletteToken } from "@/render/models";

const POOL = 16;

function material(token: PaletteToken): MeshBasicMaterial {
  const [r, g, b] = PALETTE_LINEAR[token];
  return new MeshBasicMaterial({ color: new Color(r, g, b) });
}

export interface FieldActor {
  readonly root: Group;
  update(view: DefenseRenderView | undefined, tick: number, groundY: number): void;
  dispose(): void;
}

export function createFieldActor(): FieldActor {
  const bowl = new CylinderGeometry(0.5, 0.35, 0.9, 7);
  const spire = new ConeGeometry(0.55, 2.6, 5);
  const gem = new OctahedronGeometry(0.4);
  const geometries: readonly BufferGeometry[] = [bowl, bowl, bowl, spire, gem];
  const materials: readonly MeshBasicMaterial[] = [
    material("stone"),
    material("stone"),
    material("ember_flame"),
    material("demon_imp"),
    material("flower_gold"),
  ];
  const root = new Group();
  const meshes: Mesh[] = [];
  for (let i = 0; i < POOL; i += 1) {
    const m = new Mesh(bowl, materials[0]!);
    m.visible = false;
    meshes.push(m);
    root.add(m);
  }
  root.visible = false;
  return {
    root,
    update(view, tick, groundY): void {
      if (view === undefined) {
        root.visible = false;
        return;
      }
      root.visible = true;
      const n = view.markCount;
      for (let i = 0; i < POOL; i += 1) {
        const m = meshes[i]!;
        if (i >= n) {
          m.visible = false;
          continue;
        }
        const kind = view.marks[i * 4]!;
        const x = view.marks[i * 4 + 1]!;
        const z = view.marks[i * 4 + 2]!;
        const progress = view.marks[i * 4 + 3]!;
        m.visible = true;
        m.geometry = geometries[kind]!;
        m.material = materials[kind]!;
        const lift = kind === 4 ? 0.8 + Math.sin(tick * 0.08 + i) * 0.15 : kind === 3 ? 1.3 : 0.45;
        m.position.set(x, groundY + lift, z);
        m.rotation.y = kind === 4 ? tick * 0.04 : 0;
        const grow = kind === 1 ? 0.7 + progress * 0.6 : kind === 2 ? 1.3 : 1;
        m.scale.set(1, grow, 1);
      }
    },
    dispose(): void {
      bowl.dispose();
      spire.dispose();
      gem.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
