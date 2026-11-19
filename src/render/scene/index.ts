// `render/scene` barrel (10-modules.md §4.1, §3.1). The scene module's public surface:
// the canvas host that proves the shell boots, the three.js run renderer behind
// `CreateRunRenderer`, and the pure parts the renderer is built from, exported by name
// so headless tests reach them through this entrypoint.
export { mountCanvas, BACKGROUND_COLOR } from "./canvas-host";
export type { CanvasHost } from "./canvas-host";
export { IMPACT_KIND } from "./run-renderer";
export type {
  CreateRunRenderer,
  EssenceWispInfo,
  HitFlashInfo,
  ImpactInfo,
  ImpactKind,
  ImpactStats,
  PostStats,
  RunRenderer,
  SkillCastInfo,
} from "./run-renderer";
export { createHitPause } from "./hit-pause";
export type { HitPause } from "./hit-pause";
export { createDeathGhosts } from "./death-ghosts";
export type { DeathGhosts } from "./death-ghosts";
export { footprintRadiusM } from "./visuals";
export { createRunRenderer } from "./create-run-renderer";
export { CHARACTER_FILES, CHARACTER_FILE_OF_MODEL_ID } from "./character-actors";
export { createPostChain, patchBrightPass, patchOutputShader, selectPostPlan } from "./post";
export type { PostChain } from "./post";
export { BOSS_FILES } from "./boss-actors";
export { createCharacterPreview } from "./character-preview";
export type { CharacterPreview } from "./character-preview";
export {
  ARENA_HALF_EXTENT_M,
  BLOOM_RADIUS,
  BLOOM_STRENGTH,
  BLOOM_THRESHOLD,
  LOOT_LIGHT_GAIN,
  POST_MSAA_SAMPLES,
  SHADOW_BLEND_EXP,
  VIGNETTE_INNER,
  VIGNETTE_STRENGTH,
  CAMERA_CONFIG,
  DEATH_GHOST_POOL_MAX,
  DEATH_GHOST_S,
  DEATH_GHOST_WIDEN,
  ENEMY_INSTANCE_CAPACITY,
  FOG_CONFIG,
  GROUND_CONFIG,
  HIT_PAUSE_BOSS_DEFEAT_S,
  HIT_PAUSE_BOSS_HIT_S,
  HIT_PAUSE_COOLDOWN_S,
  HIT_PAUSE_CRIT_KILL_S,
  LIGHT_CONFIG,
  LOD_BASE_DISTANCE_M,
  PERF_TIERS,
  PRES_MAX_DPR,
  PROP_CONFIG,
  PLAYER_INSTANCE_CAPACITY,
  LOOT_INSTANCE_CAPACITY,
  POOL_ORB_CAPACITY,
  PROJECTILE_INSTANCE_CAPACITY,
  RENDER_DISTANCE_M,
  RESOLUTION_SCALE,
  SHAKE_DECAY_S,
  SHAKE_IMPULSE_CAP,
  SHAKE_MAX_AMPLITUDE_M,
  SHAKE_MAX_YAW_RAD,
  SHADOW_FADE_HEIGHT_M,
  SHADOW_HEIGHT_SHRINK,
  SHADOW_INSTANCES_MAX,
  SHADOW_LIFT_M,
  SHADOW_OPACITY,
  SHADOW_RADIUS_FRAC,
  SHADOW_RADIUS_MAX_M,
  SHADOW_RADIUS_MIN_M,
  SKY_CONFIG,
  lodDistanceM,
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
  ANIM_PROFILES,
  MESH_KIND,
  MESH_KIND_COUNT,
  MESH_KIND_IDS,
  VISUALS,
  applyEnemyScale,
  visualIndexForMeshKind,
} from "./visuals";
export type { MeshKindId, VisualSpec } from "./visuals";
export type { PerfTierConfig, PerfTierName } from "./scene-config";
export {
  createGradientMap,
  createOutlineMaterial,
  createToonMaterial,
  liftAmbient,
  patchRimShader,
  tokenColor,
} from "./toon";
export { isSoftwareRendered, isSoftwareRendererName, probeGpu } from "./gpu-probe";
export { createGpuTimer } from "./gpu-timer";
export type { GpuTimer } from "./gpu-timer";
export { createSky } from "./sky";
export type { SkyDome } from "./sky";
export { buildGroundGeometry, createGround, groundColorAt, patchNoise } from "./ground";
export { fixedTotal, fixedTriangles, laneTriangles, lodPlan, worstCaseTriangles } from "./lod";
export type { FixedTriangles, LaneTriangles, LodPlan } from "./lod";
export { LOOT_LANES, createLootActors } from "./loot-actors";
export type { LootActors, LootLaneSpec } from "./loot-actors";
export { LANE_MATERIAL, PROP_MATERIAL, REGION_TERRAIN, WORLD_MATERIAL } from "./material-binding";
export { createProps, placeProps } from "./props";
export type { PropField } from "./props";
export {
  ENTITY_LANES,
  MAX_SNAPSHOT_ROWS,
  angleLerp,
  applyXpOrbTier,
  composeInstanceMatrix,
  createSnapshotBridge,
  headingFromDelta,
  lerp,
  slotOfHandle,
} from "./snapshot-bridge";
export type { BridgeStats, PlayerPose, SnapshotBridge } from "./snapshot-bridge";
export { clampPitch, createCameraRig, shortestAngleDelta, springFactor } from "./camera-rig";
export type { CameraPose, CameraRig, CameraRigOptions } from "./camera-rig";
export { computeDrawingBuffer } from "./viewport";
export type { DrawingBufferSize } from "./viewport";
