/**
 * R-3.3: movement input is camera-relative, read against the camera the player sees. The
 * expected directions come from a three.js camera placed by the shipped rig the way the run
 * renderer places it (eye from the rig pose, `lookAt` the pivot), so screen-right is the
 * camera's own +X axis and is never derived from the sim's formula. The input is produced by
 * the shipped input service from a key or a stick, and the move is the sim's controller
 * (`R-3.14`), at several camera yaws (`R-14.7`).
 */
import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import type { InputFrame } from "@/core/input";
import { createCameraRig } from "@/render/scene";
import { stepPlayerKinematics, type KinematicBody, type KinematicRow } from "@/sim/player";
import { buildSolidSet } from "@/sim/world";
import { makePadRig, stick } from "../../harness/fake-pad-source";

const DEG = Math.PI / 180;
const YAWS_DEG = [0, 90, 180, 270, 37] as const;
const TICKS = 30;

/** The camera's screen-right and screen-forward on XZ, through the shipped rig. */
function cameraAxes(yaw: number): { right: Vector3; forward: Vector3 } {
  const pose = createCameraRig().update(1 / 60, 0, 0, 0, yaw, 0.4); // the first update snaps
  const camera = new PerspectiveCamera();
  camera.position.set(pose.eyeX, pose.eyeY, pose.eyeZ);
  camera.lookAt(pose.pivotX, pose.pivotY, pose.pivotZ);
  camera.updateMatrixWorld();
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0).setY(0).normalize();
  const forward = new Vector3()
    .setFromMatrixColumn(camera.matrixWorld, 2)
    .negate()
    .setY(0)
    .normalize();
  return { right, forward };
}

type Source = (rig: ReturnType<typeof makePadRig>) => void;

/** The `move` the input service publishes for one held key or one held stick. */
function sampleMove(source: Source): { x: number; y: number } {
  const rig = makePadRig();
  rig.live();
  source(rig);
  const move = rig.step(3).move;
  rig.dispose();
  return move;
}

/** The unit XZ displacement of `TICKS` ticks of the controller under `move` at `yaw`. */
function travel(move: { x: number; y: number }, yaw: number): Vector3 {
  const body: KinematicBody = {
    playerX: 0,
    playerY: 0,
    playerZ: 0,
    playerVelX: 0,
    playerVelY: 0,
    playerVelZ: 0,
    playerGrounded: true,
  };
  const row: KinematicRow = {
    controllerState: 0,
    dashTicksLeft: 0,
    dashDirX: 0,
    dashDirZ: 0,
    dashCharges: 1,
    dashRechargeTicks: 0,
    coyoteTicks: 0,
    jumpBufferTicks: 0,
  };
  const env = {
    solids: buildSolidSet(0, [], []),
    bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 },
    maxSpeed: 6,
    bonusCharges: 0,
    dashRechargePct: 0,
    frozen: false,
    desired: { x: 0, y: 0, z: 0 },
    probe: { x: 0, y: 0, z: 0 },
  };
  for (let seq = 1; seq <= TICKS; seq += 1) {
    const frame: InputFrame = { move, aimYaw: yaw, aimPitch: 0, buttons: 0, pressed: 0, seq };
    stepPlayerKinematics(body, row, frame, env);
  }
  return new Vector3(body.playerX, 0, body.playerZ).normalize();
}

const SOURCES: ReadonlyArray<{
  name: string;
  source: Source;
  expected: (axes: { right: Vector3; forward: Vector3 }) => Vector3;
}> = [
  { name: "D", source: (r) => r.key("KeyD"), expected: (a) => a.right },
  { name: "A", source: (r) => r.key("KeyA"), expected: (a) => a.right.clone().negate() },
  { name: "W", source: (r) => r.key("KeyW"), expected: (a) => a.forward },
  { name: "S", source: (r) => r.key("KeyS"), expected: (a) => a.forward.clone().negate() },
  {
    name: "left stick right",
    source: (r) => stick(r.source.connect(), 1, 0),
    expected: (a) => a.right,
  },
  {
    name: "left stick left",
    source: (r) => stick(r.source.connect(), -1, 0),
    expected: (a) => a.right.clone().negate(),
  },
  {
    name: "left stick up",
    source: (r) => stick(r.source.connect(), 0, -1),
    expected: (a) => a.forward,
  },
];

describe("R-3.3 camera-relative movement follows the screen", () => {
  for (const yawDeg of YAWS_DEG) {
    for (const { name, source, expected } of SOURCES) {
      it(`R-3.3: ${name} at camera yaw ${yawDeg} deg moves along the camera's matching screen axis`, () => {
        const yaw = yawDeg * DEG;
        const want = expected(cameraAxes(yaw));
        const got = travel(sampleMove(source), yaw);
        expect(got.dot(want)).toBeGreaterThan(0.999);
      });
    }
  }
});
