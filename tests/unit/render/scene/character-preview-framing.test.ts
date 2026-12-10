/** The camp preview frames the figure so its feet and height land where CharacterStage expects. */
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { PREVIEW_FEET_FRAC, PREVIEW_FIGURE_FRAC, previewFraming } from "@/render/scene";

describe("previewFraming", () => {
  for (const height of [1.5, 1.8, 2.3]) {
    it(`puts the feet at 18% from the bottom and the head at 84% for a ${height} m figure, at any aspect`, () => {
      const { distance, targetY } = previewFraming(height);
      for (const aspect of [0.5, 1, 1.78, 3]) {
        const camera = new PerspectiveCamera(30, aspect, 0.1, 40);
        camera.position.set(0, targetY, distance);
        camera.lookAt(0, targetY, 0);
        camera.updateMatrixWorld();
        const project = (y: number): number => (new Vector3(0, y, 0).project(camera).y + 1) / 2;
        expect(project(0)).toBeCloseTo(PREVIEW_FEET_FRAC, 5);
        expect(project(height)).toBeCloseTo(PREVIEW_FEET_FRAC + PREVIEW_FIGURE_FRAC, 5);
      }
    });
  }
});
