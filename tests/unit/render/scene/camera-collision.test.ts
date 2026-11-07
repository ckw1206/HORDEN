/**
 * R-4.3 camera collision push-in (09 §5.4): the eye never ends inside a static box, push-in is
 * instant, push-out is smoothed, and the distance floors at `CAM_MIN_DISTANCE_M`.
 */
import { describe, expect, it } from "vitest";
import { VERDANT_REGIONS } from "@/content/maps/verdant_wilds";
import { CAMERA_CONFIG, createCameraRig } from "@/render/scene";
import { buildBoxSet } from "@/render/world";
import { sweepDistance } from "@/render/scene/camera-rig";

const BOX = (minX: number, minY: number, minZ: number, maxX: number, maxY: number, maxZ: number) =>
  new Float64Array([minX, minY, minZ, maxX, maxY, maxZ]);

describe("sweepDistance — R-4.3 sphere sweep", () => {
  it("reports the face distance minus the probe radius, for a box dead ahead", () => {
    const boxes = BOX(-1, 0, 10, 1, 5, 12);
    const hit = sweepDistance(boxes, 1, -Infinity, 0, 1, 0, 0, 0, 1, 20, 0.3);
    expect(hit).toBeCloseTo(10 - 0.3, 6);
  });

  it("misses a box off the ray, past the length and behind the origin", () => {
    const boxes = BOX(5, 0, 10, 7, 5, 12);
    expect(sweepDistance(boxes, 1, -Infinity, 0, 1, 0, 0, 0, 1, 20, 0.3)).toBe(Infinity);
    const ahead = BOX(-1, 0, 10, 1, 5, 12);
    expect(sweepDistance(ahead, 1, -Infinity, 0, 1, 0, 0, 0, 1, 5, 0.3)).toBe(Infinity);
    expect(sweepDistance(ahead, 1, -Infinity, 0, 1, 0, 0, 0, -1, 20, 0.3)).toBe(Infinity);
  });

  it("returns 0 when the origin starts inside the grown box, and the floor plane's hit", () => {
    expect(sweepDistance(BOX(-1, 0, -1, 1, 5, 1), 1, -Infinity, 0, 1, 0, 0, 0, 1, 7, 0.3)).toBe(0);
    const down = Math.SQRT1_2;
    // From height 3 sloping down at 45 degrees onto a floor at 0: the sphere touches at y = r.
    const t = sweepDistance(new Float64Array(0), 0, 0, 0, 3, 0, 0, -down, down, 20, 0.3);
    expect(t).toBeCloseTo((3 - 0.3) / down, 6);
  });
});

describe("camera rig collision — R-4.3", () => {
  const dt = 1 / 60;

  it("pulls the eye in instantly to hit distance minus the pad", () => {
    const rig = createCameraRig();
    // A wall 4 m behind the player (the eye sits behind along -Z for yaw 0, pitch 0).
    rig.setColliders(BOX(-20, -1, -4.5, 20, 20, -4), 1, -Infinity);
    const pose = rig.update(dt, 0, 0, 0, 0, 0);
    // Wall face at z = -4; the pivot is at z = 0; the grown face is at -4 + 0.3 away.
    expect(pose.distance).toBeCloseTo(
      4 - CAMERA_CONFIG.probeRadiusM - CAMERA_CONFIG.collisionPadM,
      5,
    );
    expect(pose.eyeZ).toBeGreaterThan(-4);
  });

  it("never goes closer than CAM_MIN_DISTANCE_M", () => {
    const rig = createCameraRig();
    rig.setColliders(BOX(-20, -1, -2, 20, 20, -1.9), 1, -Infinity);
    expect(rig.update(dt, 0, 0, 0, 0, 0).distance).toBe(CAMERA_CONFIG.minDistanceM);
  });

  it("pushes out on a spring over CAM_PUSHOUT_SMOOTH_S, not in one frame", () => {
    const rig = createCameraRig();
    rig.setColliders(BOX(-20, -1, -4.5, 20, 20, -4), 1, -Infinity);
    const near = rig.update(dt, 0, 0, 0, 0, 0).distance;
    rig.setColliders(null, 0, -Infinity);
    const one = rig.update(dt, 0, 0, 0, 0, 0).distance;
    expect(one).toBeGreaterThan(near);
    expect(one).toBeLessThan(CAMERA_CONFIG.distanceM - 0.5);
    for (let i = 0; i < 90; i += 1) rig.update(dt, 0, 0, 0, 0, 0);
    expect(rig.pose.distance).toBeCloseTo(CAMERA_CONFIG.distanceM, 1);
  });

  it("keeps the eye above the floor plane when looking up from low pitch", () => {
    const rig = createCameraRig();
    rig.setColliders(new Float64Array(0), 0, 0);
    const pose = rig.update(dt, 0, 0, 0, 0, CAMERA_CONFIG.pitchMinRad);
    expect(pose.eyeY).toBeGreaterThanOrEqual(0.3 - 1e-9);
  });
});

/** Is `(x, y, z)` strictly inside the box at `at` of `boxes`? */
function inside(boxes: Float64Array, at: number, x: number, y: number, z: number): boolean {
  return (
    x > boxes[at]! &&
    x < boxes[at + 3]! &&
    y > boxes[at + 1]! &&
    y < boxes[at + 4]! &&
    z > boxes[at + 2]! &&
    z < boxes[at + 5]!
  );
}

/** Euclidean distance from a point to a box (0 inside). */
function distanceToBox(boxes: Float64Array, at: number, x: number, y: number, z: number): number {
  const dx = Math.max(boxes[at]! - x, 0, x - boxes[at + 3]!);
  const dy = Math.max(boxes[at + 1]! - y, 0, y - boxes[at + 4]!);
  const dz = Math.max(boxes[at + 2]! - z, 0, z - boxes[at + 5]!);
  return Math.hypot(dx, dy, dz);
}

describe("camera rig over the three regions — R-4.3", () => {
  it("never ends inside a collider (sweep over every region, yaw and pitch)", () => {
    const clear =
      CAMERA_CONFIG.minDistanceM + CAMERA_CONFIG.collisionPadM + CAMERA_CONFIG.probeRadiusM;
    let considered = 0;
    let pushedIn = 0;
    let insideWithout = 0;
    for (const region of VERDANT_REGIONS) {
      const { boxes, entries } = buildBoxSet(region);
      const b = region.bounds;
      for (let x = b.minX + 1; x < b.maxX; x += 7) {
        for (let z = b.minZ + 1; z < b.maxZ; z += 7) {
          for (let yawIndex = 0; yawIndex < 8; yawIndex += 1) {
            for (const pitch of [
              CAMERA_CONFIG.pitchMinRad,
              0,
              CAMERA_CONFIG.defaultPitchRad,
              1.0,
            ]) {
              const yaw = (yawIndex * Math.PI) / 4;
              const pivotY = region.floorY + CAMERA_CONFIG.heightM;
              let near = Infinity;
              for (let k = 0; k < entries.length; k += 1) {
                near = Math.min(near, distanceToBox(boxes, k * 6, x, pivotY, z));
              }
              if (near < clear) continue;
              considered += 1;

              const rig = createCameraRig();
              rig.setColliders(boxes, entries.length, region.floorY);
              const pose = rig.update(1 / 60, x, region.floorY, z, yaw, pitch);
              if (pose.distance < CAMERA_CONFIG.distanceM - 1e-9) pushedIn += 1;
              expect(pose.eyeY).toBeGreaterThanOrEqual(region.floorY - 1e-9);
              for (let k = 0; k < entries.length; k += 1) {
                if (inside(boxes, k * 6, pose.eyeX, pose.eyeY, pose.eyeZ)) {
                  throw new Error(
                    `${region.id}: eye (${pose.eyeX}, ${pose.eyeY}, ${pose.eyeZ}) is inside ${entries[k]!.id} for player (${x}, ${z}) yaw ${yaw} pitch ${pitch}`,
                  );
                }
              }

              // Control: the same placement without colliders does end inside some box.
              const free = createCameraRig();
              const freePose = free.update(1 / 60, x, region.floorY, z, yaw, pitch);
              for (let k = 0; k < entries.length; k += 1) {
                if (inside(boxes, k * 6, freePose.eyeX, freePose.eyeY, freePose.eyeZ)) {
                  insideWithout += 1;
                  break;
                }
              }
            }
          }
        }
      }
    }
    expect(considered).toBeGreaterThan(1000);
    expect(pushedIn).toBeGreaterThan(50);
    expect(insideWithout).toBeGreaterThan(0);
  });
});
