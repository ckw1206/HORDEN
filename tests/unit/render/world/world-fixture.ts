import { MeshBasicMaterial, MeshToonMaterial } from "three";
import { GROUND_CONFIG, patchNoise } from "@/render/scene";
import { createWorld, type World, type WorldFrame, type WorldSnapshotFields } from "@/render/world";
import { makeSnapshot } from "../scene/snapshot-fixture";

/** A world over throwaway shared materials; the caller disposes both. */
export function makeWorld(): {
  world: World;
  body: MeshToonMaterial;
  outline: MeshBasicMaterial;
} {
  const body = new MeshToonMaterial({ vertexColors: true });
  const outline = new MeshBasicMaterial();
  const world = createWorld({
    body,
    outline,
    floor: {
      patchNoise,
      cellM: GROUND_CONFIG.cellM,
      cells: GROUND_CONFIG.cells,
      edgeBandM: GROUND_CONFIG.edgeBandM,
    },
  });
  return { world, body, outline };
}

/** A frame at `tick` with the world's extra fields. */
export function makeFrame(extra: WorldSnapshotFields, tick = 0, alpha = 0): WorldFrame {
  return { ...makeSnapshot([], { tick, alpha }), ...extra };
}
