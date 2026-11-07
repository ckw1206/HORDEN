// `render/scene` barrel (10-modules.md §4.1, §3.1). The scene module's public surface:
// the canvas host that proves the shell boots, the three.js run renderer behind
// `CreateRunRenderer`, and the pure parts the renderer is built from, exported by name
// so headless tests reach them through this entrypoint.
export { mountCanvas, BACKGROUND_COLOR } from "./canvas-host";
export type { CanvasHost } from "./canvas-host";
export type { CreateRunRenderer, RunRenderer } from "./run-renderer";
export { createRunRenderer } from "./create-run-renderer";
export {
  CAMERA_CONFIG,
  ENEMY_INSTANCE_CAPACITY,
  FOG_CONFIG,
  GROUND_CONFIG,
  PLAYER_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
  RENDER_DISTANCE_M,
  RESOLUTION_SCALE,
} from "./scene-config";
export { COLOR_FLOATS, MATRIX_FLOATS, createInstancePool } from "./instance-pool";
export type { InstancePool } from "./instance-pool";
export {
  TINT_COUNT,
  TINT_PALETTE_LINEAR,
  TINT_PALETTE_SRGB,
  srgbToLinear,
  tintIndex,
  writeTintColor,
} from "./palette";
export {
  MESH_KIND,
  MESH_KIND_COUNT,
  MESH_KIND_IDS,
  VISUALS,
  fixedLinearColor,
  visualIndexForMeshKind,
} from "./visuals";
export type { ColorSource, MeshKindId, ShapeKey, VisualSpec } from "./visuals";
export { SHAPE_BUILDERS, buildShape } from "./shapes";
export {
  ENTITY_LANES,
  MAX_SNAPSHOT_ROWS,
  angleLerp,
  composeInstanceMatrix,
  createSnapshotBridge,
  lerp,
  slotOfHandle,
} from "./snapshot-bridge";
export type { BridgeStats, PlayerPose, SnapshotBridge } from "./snapshot-bridge";
export { clampPitch, createCameraRig, shortestAngleDelta, springFactor } from "./camera-rig";
export type { CameraPose, CameraRig } from "./camera-rig";
export { computeDrawingBuffer } from "./viewport";
export type { DrawingBufferSize } from "./viewport";
