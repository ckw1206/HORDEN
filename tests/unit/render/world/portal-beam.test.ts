import { describe, expect, it } from "vitest";
import { createPortalBeam } from "@/render/world/portal-beam";
import { PORTAL_BEAM_CONFIG } from "@/render/world/config";

describe("render/world portal beam", () => {
  it("is hidden until the portal is live, then stands on the portal and reaches the sky", () => {
    const beam = createPortalBeam();
    expect(beam.mesh.visible).toBe(false);
    beam.update(true, 10, 2, -4, 30);
    expect(beam.mesh.visible).toBe(true);
    expect([beam.mesh.position.x, beam.mesh.position.z]).toEqual([10, -4]);
    expect(beam.mesh.position.y - PORTAL_BEAM_CONFIG.heightM / 2).toBeCloseTo(2, 6);
    beam.update(false, 0, 0, 0, 31);
    expect(beam.mesh.visible).toBe(false);
    beam.dispose();
  });
});
