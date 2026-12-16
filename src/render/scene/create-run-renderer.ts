/**
 * `render/scene/create-run-renderer` — the three.js run renderer behind
 * {@link CreateRunRenderer} (`09` §2–§5, D-18: three.js used directly).
 * L4. The browser-facing shell around the pure modules beside it.
 *
 * It mounts one canvas that fills its host, keeps the drawing buffer and the camera aspect in
 * step with the host's size and the device pixel ratio, and draws a `RenderSnapshot` per frame:
 * the snapshot bridge writes instance data into fixed-capacity pools, and per registry lane one
 * body `InstancedMesh` (its class's shared registry material, `09` §10.13) and, for an outlined model, one hull
 * `InstancedMesh` read those pools (`09` §10.9, §11.11). A lane over the LOD threshold also owns
 * a coarse body `InstancedMesh` (no hull) over its far pool, which rows beyond the LOD distance
 * fill (`13` §7.5). The world is a gradient sky dome, a
 * vertex-coloured grass field and scattered props, lit by a warm key light and a hemisphere
 * light under horizon fog. The scene is three roots, as `09` §2.4 names them: the world, the
 * actors and the effects, which hold the pooled damage numbers (`09` §15.1).
 *
 * The host needs a definite size (the app gives it the window). The canvas is `100% × 100%`, so
 * a host that sizes itself from its content would be sized by the canvas in turn.
 *
 * `draw` allocates nothing: every buffer is created here, once, and only written afterwards.
 */

import {
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  Fog,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
  type BufferAttribute,
  type BufferGeometry,
  type Material,
} from "three";
import {
  DAMAGE_NUMBERS_DEFAULT,
  MESH_KIND,
  SHAKE_INTENSITY_DEFAULT,
  type RenderSnapshot,
} from "@/core/contracts";
import type { InputFrame } from "@/core/input";
import { sampleTerrainInto } from "@/core/math";
import {
  colourTokenOfElement,
  createEffectMesh,
  ARROW_GLOW_HEX,
  createEffectPool,
  STATUS_FX_RANGE_M,
  createStatusFx,
  playStatusBurst,
  createStatusLayers,
  createStatusShells,
  playStatusMoment,
  STATUS_KINDS,
  STATUS_MOMENT,
  type StatusLayerBuffers,
  stunTintAt,
  clearSkillsMaxed,
  playCast,
  playCritBurst,
  playDashCue,
  playDeathPuff,
  playImpact,
  playLevelUpBurst,
  playLingerAtCast,
  setSkillMaxed,
  playMark,
  createHitLagQueue,
  createImpactBudget,
  hitLagOf,
  type HeldHit,
  MARK_LIVE_MAX,
  playLootCollect,
  playPickupSparkle,
} from "@/render/effects";
import {
  NUMBER_KIND,
  PERF_DAMAGE_NUMBERS_LIVE_MAX,
  createDamageNumberPool,
  createNumberMesh,
  createWispPool,
  elementTint,
  jitterM,
  xpOrbTier,
  type HeadPoint,
} from "@/render/feedback";
import { createMaterialLibrary } from "@/render/materials";
import { createShakeController, createShakeCues } from "@/render/shake";
import {
  buildModelGeometry,
  buildOutlineGeometry,
  createAnimator,
  outlineWidthM,
} from "@/render/models";
import {
  bossFramingActive,
  createStarFallWatch,
  createWorld,
  findEntityPosition,
  forEachAttackTell,
  TELL_TINT_MULT,
  type PlanarPoint,
  type WorldFrame,
} from "@/render/world";
import { DEFAULT_MAP_ID, requireMap } from "@/content/maps";
import { DASH_DISTANCE_MAX_M } from "@/content/player";
import { cameraThreatHandle, createCameraRig } from "./camera-rig";
import {
  CAM_FOV_KICK_DASH_DEG,
  CAM_FOV_KICK_LEVEL_DEG,
  CAM_FOV_KICK_ULT_DEG,
  DASH_CUE_COOLDOWN_S,
  HIT_PAUSE_ULTIMATE_S,
  LOOT_COLLECT_MIN_INTERVAL_S,
  PICKUP_SPARKLE_MIN_INTERVAL_S,
} from "./feel-rules";
import {
  RUN_END_KIND,
  bendXpOrbs,
  clearCrowdAround,
  createHeadLookup,
  createCrowdClear,
  createRateLimiter,
  createRunEndBeat,
  crowdDensity,
  XP_ORB_LANE,
} from "./feel";
import { ANIM_TELEPORT_STEP_M, isDashStep } from "./player-animation";
import { createDeathGhosts } from "./death-ghosts";
import { createHitPause } from "./hit-pause";
import { createShadowMesh } from "./shadow-mesh";
import { lodPlan } from "./lod";
import { probeGpu } from "./gpu-probe";
import { createGpuTimer, type GpuTimer } from "./gpu-timer";
import { createPostChain, selectPostPlan, type PostChain } from "./post";
import { createUltimateRig } from "./ultimate-rig";
import { createSkillRig } from "./skill-rig";
import { patchNoise } from "./ground";
import { ACT_FLOATS, COLOR_FLOATS, MATRIX_FLOATS, POSE_FLOATS } from "./instance-pool";
import { createLootActors } from "./loot-actors";
import { createLootMeshes } from "./loot-meshes";
import { LANE_MATERIAL, PROP_MATERIAL, REGION_TERRAIN, WORLD_MATERIAL } from "./material-binding";
import { createNatureProps, regionGround } from "./nature-props";
import { createProps } from "./props";
import {
  CAMERA_CONFIG,
  FOG_CONFIG,
  GROUND_CONFIG,
  HIT_PAUSE_BOSS_DEFEAT_S,
  HIT_PAUSE_BOSS_HIT_S,
  HIT_PAUSE_CRIT_KILL_S,
  LIGHT_CONFIG,
  POST_MSAA_SAMPLES,
  RENDER_DISTANCE_M,
  RESOLUTION_SCALE,
} from "./scene-config";
import type { GraphicsQuality } from "@/core/contracts";
import type {
  CreateRunRenderer,
  HitFlashInfo,
  ImpactInfo,
  ImpactStats,
  PostStats,
  RewardInfo,
  RunEndOutcome,
  RunRenderer,
  RunRendererOptions,
  SkillCastInfo,
  StatusChangeInfo,
  EssenceWispInfo,
} from "./run-renderer";
import { createSky } from "./sky";
import { ENTITY_LANES, MAX_SNAPSHOT_ROWS, createSnapshotBridge } from "./snapshot-bridge";
import { IMPACT_KIND, REWARD_KIND, type LookSettings } from "./run-renderer";
import { TREASURE_GLOW, createBakedOutlineMaterial, createBakedToonMaterial } from "./baked-skin";
import { createBossActors } from "./boss-actors";
import { createEnemyActors } from "./enemy-actors";
import { createCharacterActors } from "./character-actors";
import { loadGoddessFigure } from "./goddess-figure";
import { skillFiresAlongAim, skillLaunchesProjectile } from "./skill-action";
import {
  createGradientMap,
  createOutlineMaterial,
  createToonMaterial,
  liftAmbient,
  tokenColor,
} from "./toon";
import { computeDrawingBuffer, type DrawingBufferSize } from "./viewport";
import { ANIM_PROFILES, VISUALS, applyEnemyScale, visualIndexForMeshKind } from "./visuals";

/**
 * Create the run renderer in `host`. Throws when the host has no window or WebGL is
 * unavailable; on failure `host` is left as it was.
 */
export const createRunRenderer: CreateRunRenderer = (
  host: HTMLElement,
  options: RunRendererOptions = {},
): RunRenderer => {
  const doc = host.ownerDocument;
  const view = doc.defaultView;
  if (view === null) {
    throw new Error("render/scene: the host element has no window; the run renderer cannot start.");
  }

  const canvas = doc.createElement("canvas");
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.display = "block";

  // R-29.7: the plan is chosen before the context, because the post chain carries the
  // multisampling and the canvas then needs none.
  const gpu = probeGpu(doc);
  const software = gpu.software;
  const params = new URLSearchParams(view.location?.search ?? "");
  const wantsPost = selectPostPlan({
    webgl2: gpu.webgl2,
    software,
    override: params.get("post"),
  });
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: !software && !wantsPost,
      powerPreference: "high-performance",
    });
  } catch (cause) {
    throw new Error("render/scene: WebGL is unavailable; the run renderer cannot start.", {
      cause,
    });
  }
  renderer.setPixelRatio(1);
  // R-29.1: tone mapped in every run, with or without the post chain; the output pass and the
  // materials both read it from here.
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = LIGHT_CONFIG.exposureDefault;

  try {
    // R-30.10: the looping status layers are dropped on a CPU rasteriser; `?fx=` forces either way.
    const fx = params.get("fx");
    return assemble(
      host,
      view,
      canvas,
      renderer,
      wantsPost,
      params.get("gputime") === "1",
      // D-666: `?fx=` wins, then the player's tier, then the probe.
      lowEffectsFor(fx, options.quality ?? "auto", software),
    );
  } catch (error) {
    // Anything that fails after the context exists must not leak it.
    renderer.dispose();
    renderer.forceContextLoss();
    throw error;
  }
};

/** D-666: whether the run draws the LOW effect tier (`R-25.14`); `?fx=` beats the setting, which beats the probe. */
export function lowEffectsFor(
  fx: string | null,
  quality: GraphicsQuality,
  software: boolean,
): boolean {
  if (fx === "low") return true;
  if (fx === "high") return false;
  if (quality === "low") return true;
  if (quality === "high") return false;
  return software;
}

/** The camera layer the damage numbers are on (`R-29.1`). */
/** Most hits waiting on their effect at once; past it the oldest plays early. */
const HELD_HITS_CAPACITY = 256;
const NUMBER_LAYER = 1;
/** Camera layer masks: the scene without the numbers, the numbers alone, both. */
const LAYERS_SCENE = 1 << 0;
const LAYERS_NUMBERS = 1 << NUMBER_LAYER;

/** One upload-range record, shaped like `three`'s `{ start, count }` range entries. */
interface LiveRange {
  start: number;
  count: number;
}

/**
 * Zero the scale and rotation of the first `live` rows, keeping each row's translation, so a
 * lane drawn by its rigged model shows nothing of its instanced copy (`23` §8).
 */
function collapseRows(m: Float32Array, live: number): void {
  for (let o = 0; o < live * MATRIX_FLOATS; o += MATRIX_FLOATS) {
    m[o] = 0;
    m[o + 1] = 0;
    m[o + 2] = 0;
    m[o + 4] = 0;
    m[o + 5] = 0;
    m[o + 6] = 0;
    m[o + 8] = 0;
    m[o + 9] = 0;
    m[o + 10] = 0;
  }
}

/**
 * Upload only the live prefix of an instance attribute. The pool hands out rows as
 * `slot = live; live += 1` and `reset()` zeroes `[0, live)`, so this frame's rows are
 * exactly slots `0..live-1` and nothing outside that prefix is drawn below `mesh.count`.
 * The record is built once at mount and re-pushed after `three` clears the array, so
 * marking costs no allocation per frame.
 */
function markLiveUpload(
  range: LiveRange,
  attr: BufferAttribute,
  live: number,
  itemSize: number,
): void {
  range.start = 0;
  range.count = live * itemSize;
  const ranges: LiveRange[] = attr.updateRanges;
  if (ranges.length === 0) ranges.push(range);
  attr.needsUpdate = true;
}

/** Build the scene and the per-frame driver around an existing renderer. */
function assemble(
  host: HTMLElement,
  view: Window & typeof globalThis,
  canvas: HTMLCanvasElement,
  renderer: WebGLRenderer,
  wantsPost: boolean,
  wantsGpuTime: boolean,
  lowEffects: boolean,
): RunRenderer {
  const horizon = tokenColor("sky_horizon");

  // --- World root: sky, ground, props, lights, fog (`09` §2.4, §10.9). ---
  const scene = new Scene();
  scene.background = horizon;
  scene.fog = new Fog(
    horizon,
    RENDER_DISTANCE_M * FOG_CONFIG.nearFraction,
    RENDER_DISTANCE_M * FOG_CONFIG.farFraction,
  );
  const worldRoot = new Group();
  const actorsRoot = new Group();
  const effectsRoot = new Group();
  scene.add(worldRoot, actorsRoot, effectsRoot);

  const gradientMap = createGradientMap();
  // The player's rigged model (`23` §8); a host without `fetch` (a headless test) loads none.
  const characters = createCharacterActors(
    typeof (view as { fetch?: unknown }).fetch === "function" ? import.meta.env.BASE_URL : null,
    gradientMap,
  );
  scene.add(characters.root); // after the three roots: scene.children[0..2] keep their roles
  const bosses = createBossActors(
    typeof (view as { fetch?: unknown }).fetch === "function" ? import.meta.env.BASE_URL : null,
    gradientMap,
  );
  scene.add(bosses.root);
  // Solenne is fetched with the other models, so a run starts with her already loaded.
  const goddessFigure =
    typeof (view as { fetch?: unknown }).fetch === "function"
      ? loadGoddessFigure(import.meta.env.BASE_URL, gradientMap)
      : null;
  // A failure is reported where she is drawn (the dais keeps her orb); a run without her ignores it.
  goddessFigure?.catch(() => undefined);
  const library = createMaterialLibrary(() => createToonMaterial(gradientMap));
  const outlineMaterial = createOutlineMaterial();
  const sky = createSky();
  const world = createWorld({
    body: library.get(WORLD_MATERIAL),
    outline: outlineMaterial,
    floor: {
      patchNoise,
      cellM: GROUND_CONFIG.cellM,
      cells: GROUND_CONFIG.cells,
      edgeBandM: GROUND_CONFIG.edgeBandM,
    },
    ...(goddessFigure === null ? {} : { goddessFigure: () => goddessFigure }),
  });
  // The floor mesh outlives region changes; its material follows the region.
  const bindTerrain = (): void => {
    world.floor.material = library.get(REGION_TERRAIN[world.region.id]);
  };
  bindTerrain();
  const props = createProps(library.get(PROP_MATERIAL), outlineMaterial);
  // The map's imported props (`23` §11); the code-built ones above draw until a set has loaded.
  const natureProps = createNatureProps(
    typeof (view as { fetch?: unknown }).fetch === "function" ? import.meta.env.BASE_URL : null,
    worldRoot,
    library.get(PROP_MATERIAL),
    outlineMaterial,
    props.meshes,
  );
  const hemisphere = new HemisphereLight(
    new Color(LIGHT_CONFIG.hemisphereSkyHex),
    tokenColor("grass_dark"),
    LIGHT_CONFIG.hemisphereIntensity,
  );
  const sun = new DirectionalLight(tokenColor("sun_warm"), LIGHT_CONFIG.keyIntensity);
  const keyToSun = new Vector3();
  /** R-29.6: put the key light where a light travelling along `(dx, dy, dz)` comes from. */
  const aimSun = (dx: number, dy: number, dz: number): void => {
    keyToSun.set(-dx, -dy, -dz).normalize().multiplyScalar(LIGHT_CONFIG.keyDistanceM);
    sun.position.copy(keyToSun);
  };
  aimSun(
    LIGHT_CONFIG.keyDirDefault[0],
    LIGHT_CONFIG.keyDirDefault[1],
    LIGHT_CONFIG.keyDirDefault[2],
  );
  worldRoot.add(sky.mesh, world.root, hemisphere, sun);

  // The look of the map in play (`07b` §6). Verdant Wilds keeps the palette-token look above;
  // another map recolours the fog, sky tint, sun and ambient from its `worldLighting`.
  const verdantSun = sun.color.clone();
  const verdantAmbient = hemisphere.color.clone();
  const verdantFog = horizon.clone();
  const white = new Color(1, 1, 1);
  const fog = scene.fog as Fog;
  let lookMapId = DEFAULT_MAP_ID;
  const applyMapLook = (mapId: string): void => {
    natureProps.setMap(mapId);
    if (mapId === lookMapId) return;
    lookMapId = mapId;
    const lighting = mapId === DEFAULT_MAP_ID ? null : requireMap(mapId).worldLighting;
    // R-29.6: the whole of a map's look, not only its colours.
    if (lighting === null) {
      aimSun(
        LIGHT_CONFIG.keyDirDefault[0],
        LIGHT_CONFIG.keyDirDefault[1],
        LIGHT_CONFIG.keyDirDefault[2],
      );
      fog.near = RENDER_DISTANCE_M * FOG_CONFIG.nearFraction;
      fog.far = RENDER_DISTANCE_M * FOG_CONFIG.farFraction;
      renderer.toneMappingExposure = LIGHT_CONFIG.exposureDefault;
    } else {
      aimSun(lighting.sunDir.x, lighting.sunDir.y, lighting.sunDir.z);
      fog.near = lighting.fogNearM;
      fog.far = lighting.fogFarM;
      renderer.toneMappingExposure = lighting.exposure;
    }
    sun.color.copy(lighting === null ? verdantSun : new Color(lighting.sunColorHex));
    hemisphere.color.copy(
      lighting === null ? verdantAmbient : liftAmbient(new Color(lighting.ambientColorHex)),
    );
    const fogColor = lighting === null ? verdantFog : new Color(lighting.fogColorHex);
    (scene.background as Color).copy(fogColor);
    (scene.fog as Fog).color.copy(fogColor);
    sky.material.color.copy(lighting === null ? white : fogColor);
  };
  for (let i = 0; i < props.meshes.length; i += 1) worldRoot.add(props.meshes[i]!);
  natureProps.setRenderDistance(RENDER_DISTANCE_M);
  natureProps.setMap(DEFAULT_MAP_ID);
  natureProps.setRegion(world.region);

  // --- Actors root: per lane, a body InstancedMesh and, when the recipe has an outline, a
  // hull InstancedMesh sharing the body's instance matrices; both read the bridge's pools. ---
  const animator = createAnimator(ANIM_PROFILES);
  const bridge = createSnapshotBridge(MAX_SNAPSHOT_ROWS, animator, lodPlan("high"));
  bridge.terrain.grid = regionGround(world.region);
  // Grounding and impact (R-28): the blob shadow lane, the death ghosts, the shake and the hit pause.
  const shadowMesh = createShadowMesh(bridge.shadows, wantsPost);
  const ghosts = createDeathGhosts();
  const shake = createShakeController();
  const cues = createShakeCues(shake);
  const hitPause = createHitPause();
  const shakePose = { eyeX: 0, eyeY: 0, eyeZ: 0, yaw: 0 };
  const stats: ImpactStats = {
    shadows: 0,
    ghosts: 0,
    ghostsSpawned: 0,
    puffs: 0,
    shakeImpulses: 0,
    heldFrames: 0,
    rewardCues: 0,
    rewardRefused: 0,
    dashCues: 0,
    fovDeg: CAMERA_CONFIG.fovDeg,
    timeScale: 1,
    eyeDistance: CAMERA_CONFIG.distanceM,
    numbersLive: 0,
    numbersDrawn: 0,
    enemiesDrawn: 0,
    playerModel: "",
    arrowGlowing: 0,
    arrowGlow: 0,
  };
  // Reward, dash and run-end presentation (R-24.13, R-24.14, R-28.10, R-28.12): the limiters run on
  // the render clock below, and the dash detector keeps the last drawn player position.
  const sparkleLimiter = createRateLimiter(PICKUP_SPARKLE_MIN_INTERVAL_S);
  const lootLimiter = createRateLimiter(LOOT_COLLECT_MIN_INTERVAL_S);
  const dashLimiter = createRateLimiter(DASH_CUE_COOLDOWN_S);
  const beat = createRunEndBeat();
  const dashLast = new Float64Array(3);
  let dashing = false;
  // Real seconds of held frames (R-28.8) since the player was last stepped: the next position
  // step spans them, so speed is measured over that span, not one frame.
  let heldSpan = 0;
  const threatPoint: PlanarPoint = { x: 0, z: 0 };
  const bossMemo: PlanarPoint = { x: 0, z: 0 };
  let bossMemoSet = false;
  // Real frame time summed (the cooldowns of R-28.4 and R-28.8 run on it) and the targets of the
  // player's recent critical hits, so a kill can tell it was one (R-28.8).
  const clock = new Float64Array(1);
  const critTargets = new Float64Array(16).fill(-1);
  let critNext = 0;
  let shakeIntensity = SHAKE_INTENSITY_DEFAULT;
  let damageNumbersOn = DAMAGE_NUMBERS_DEFAULT;
  let drawnLane = -1;
  const geometries: BufferGeometry[] = [sky.geometry];
  const materials: Material[] = [outlineMaterial, sky.material];
  const meshes: InstancedMesh[] = [];
  const outlines: (InstancedMesh | null)[] = [];
  const farMeshes: (InstancedMesh | null)[] = [];
  const poseAttrs: (InstancedBufferAttribute | null)[] = [];
  const actAttrs: InstancedBufferAttribute[] = [];
  const farPoseAttrs: (InstancedBufferAttribute | null)[] = VISUALS.map(() => null);
  const farActAttrs: (InstancedBufferAttribute | null)[] = VISUALS.map(() => null);
  for (let i = 0; i < VISUALS.length; i += 1) {
    const visual = VISUALS[i]!;
    const pool = bridge.pools[i]!;
    const bodyMaterial = library.get(LANE_MATERIAL[visual.cls]);
    const geometry = buildModelGeometry(visual.recipe);
    geometries.push(geometry);
    const mesh = new InstancedMesh(geometry, bodyMaterial, pool.capacity);
    mesh.instanceMatrix = new InstancedBufferAttribute(pool.matrices, MATRIX_FLOATS);
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    mesh.instanceColor = new InstancedBufferAttribute(pool.colors, COLOR_FLOATS);
    mesh.instanceColor.setUsage(DynamicDrawUsage);
    // A jointed model's vertex shader reads one pose per instance (`R-27.3`); the hull
    // geometry shares the attribute object, so it uploads once.
    const poseAttr =
      visual.recipe.joints === undefined
        ? null
        : new InstancedBufferAttribute(pool.poses, POSE_FLOATS);
    if (poseAttr !== null) {
      poseAttr.setUsage(DynamicDrawUsage);
      geometry.setAttribute("instancePose", poseAttr);
    }
    poseAttrs.push(poseAttr);
    // A baked lane's vertex shader also reads one act per instance (`R-27.18`); a recipe lane
    // never binds it.
    const actAttr = new InstancedBufferAttribute(pool.acts, ACT_FLOATS);
    actAttr.setUsage(DynamicDrawUsage);
    actAttrs.push(actAttr);
    // Instances move every frame and rows past the render distance are never written, so
    // the mesh-level bounding sphere would be stale; the GPU clips per instance.
    mesh.frustumCulled = false;
    mesh.count = 0;
    mesh.visible = false;
    actorsRoot.add(mesh);
    meshes.push(mesh);

    const width = outlineWidthM(visual.recipe.outline);
    if (width > 0) {
      const hull = buildOutlineGeometry(geometry, width);
      geometries.push(hull);
      if (poseAttr !== null) hull.setAttribute("instancePose", poseAttr);
      const hullMesh = new InstancedMesh(hull, outlineMaterial, pool.capacity);
      hullMesh.instanceMatrix = mesh.instanceMatrix;
      hullMesh.frustumCulled = false;
      hullMesh.count = 0;
      hullMesh.visible = false;
      actorsRoot.add(hullMesh);
      outlines.push(hullMesh);
    } else {
      outlines.push(null);
    }

    const farPool = bridge.farPools[i]!;
    if (farPool !== null) {
      const coarse = buildModelGeometry(visual.recipe, 1);
      geometries.push(coarse);
      const farMesh = new InstancedMesh(coarse, bodyMaterial, farPool.capacity);
      farMesh.instanceMatrix = new InstancedBufferAttribute(farPool.matrices, MATRIX_FLOATS);
      farMesh.instanceMatrix.setUsage(DynamicDrawUsage);
      farMesh.instanceColor = new InstancedBufferAttribute(farPool.colors, COLOR_FLOATS);
      farMesh.instanceColor.setUsage(DynamicDrawUsage);
      if (visual.recipe.joints !== undefined) {
        const farPose = new InstancedBufferAttribute(farPool.poses, POSE_FLOATS);
        farPose.setUsage(DynamicDrawUsage);
        coarse.setAttribute("instancePose", farPose);
        farPoseAttrs[i] = farPose;
        const farAct = new InstancedBufferAttribute(farPool.acts, ACT_FLOATS);
        farAct.setUsage(DynamicDrawUsage);
        farActAttrs[i] = farAct;
      }
      farMesh.frustumCulled = false;
      farMesh.count = 0;
      farMesh.visible = false;
      actorsRoot.add(farMesh);
      farMeshes.push(farMesh);
    } else {
      farMeshes.push(null);
    }
  }

  // One retained upload-range record per drawn attribute. `three` consumes an attribute's
  // `updateRanges` as `{ start, count }` pairs and clears the array after uploading; the
  // frame path mutates these records and re-pushes the same object, so it allocates nothing.
  const matrixRanges: LiveRange[] = meshes.map(() => ({ start: 0, count: 0 }));
  const colorRanges: LiveRange[] = meshes.map(() => ({ start: 0, count: 0 }));
  const poseRanges: LiveRange[] = meshes.map(() => ({ start: 0, count: 0 }));
  const farPoseRanges: LiveRange[] = meshes.map(() => ({ start: 0, count: 0 }));
  const actRanges: LiveRange[] = meshes.map(() => ({ start: 0, count: 0 }));
  const farActRanges: LiveRange[] = meshes.map(() => ({ start: 0, count: 0 }));
  // R-27.17, R-27.18: a horde lane drawn from its rigged model. The lane's meshes keep their
  // pools and instance attributes; the geometry and the materials are swapped for the baked ones.
  const enemies = createEnemyActors(
    typeof (view as { fetch?: unknown }).fetch === "function" ? import.meta.env.BASE_URL : null,
    VISUALS.length,
    (lane, baked) => {
      const visual = VISUALS[lane]!;
      // The bind is atomic (R-27.17): everything that can throw is built first, and the lane's
      // meshes, the disposal lists and the animator change only after it has all succeeded, so a
      // failed bind leaves the lane on its recipe.
      const body = createBakedToonMaterial(
        gradientMap,
        baked,
        visual.meshKind === MESH_KIND.ENEMY_TREASURE ? TREASURE_GLOW : undefined,
      );
      let hullMaterial: ReturnType<typeof createBakedOutlineMaterial> | undefined;
      let hull: BufferGeometry | null = null;
      try {
        const outlineMaterial = createBakedOutlineMaterial(baked);
        hullMaterial = outlineMaterial;
        const idleRate = 1 / baked.clips.idle.seconds;
        const hullMesh = outlines[lane];
        // The hull is built from the coarse level: a line a few centimetres wide needs no more
        // triangles than that, and it halves what the near rows draw (`R-27.18`).
        hull =
          hullMesh !== null && hullMesh !== undefined
            ? buildOutlineGeometry(baked.coarse, outlineWidthM(visual.recipe.outline))
            : null;
        const pose = poseAttrs[lane]!;
        const act = actAttrs[lane]!;
        const mesh = meshes[lane]!;
        const farMesh = farMeshes[lane];
        baked.body.setAttribute("instancePose", pose);
        baked.body.setAttribute("instanceAct", act);
        hull?.setAttribute("instancePose", pose);
        hull?.setAttribute("instanceAct", act);
        if (farMesh !== null && farMesh !== undefined) {
          baked.coarse.setAttribute("instancePose", farPoseAttrs[lane]!);
          baked.coarse.setAttribute("instanceAct", farActAttrs[lane]!);
        }
        mesh.geometry.dispose();
        mesh.geometry = baked.body;
        mesh.material = body;
        if (hull !== null && hullMesh !== null && hullMesh !== undefined) {
          hullMesh.geometry.dispose();
          hullMesh.geometry = hull;
          hullMesh.material = outlineMaterial;
        }
        if (farMesh !== null && farMesh !== undefined) {
          farMesh.geometry.dispose();
          farMesh.geometry = baked.coarse;
          farMesh.material = body;
        }
        animator.setLaneBaked(lane, baked.strideM, idleRate);
        materials.push(body, outlineMaterial);
        geometries.push(baked.body, baked.coarse);
        if (hull !== null) geometries.push(hull);
      } catch (error) {
        body.dispose();
        hullMaterial?.dispose();
        hull?.dispose();
        throw error;
      }
    },
  );
  const farMatrixRanges: (LiveRange | null)[] = farMeshes.map((mesh) =>
    mesh === null ? null : { start: 0, count: 0 },
  );
  const farColorRanges: (LiveRange | null)[] = farMeshes.map((mesh) =>
    mesh === null ? null : { start: 0, count: 0 },
  );

  // --- Effects root: damage numbers (`09` §7.2, §15.1, R-24.1–R-24.4). The run renderer is
  // fixed at the High tier, so its live cap is High's (`13` §3 row 8). ---
  const numbers = createDamageNumberPool(PERF_DAMAGE_NUMBERS_LIVE_MAX.high);
  const numberMesh = createNumberMesh(host.ownerDocument, numbers.capacity);
  // R-29.1: the numbers are on layer 1, so the post chain can draw the scene without them and
  // the canvas pass draw them after the output pass. With post off both layers draw at once.
  numberMesh.mesh.layers.set(NUMBER_LAYER);
  effectsRoot.add(numberMesh.mesh);
  // Skill effects (`22`, R-25.1–R-25.7): one pooled set of instanced meshes for every skill.
  const effects = createEffectPool();
  // R-32.5: the ground marks of hits, a pool of their own.
  const marks = createEffectPool(MARK_LIVE_MAX, MARK_LIVE_MAX);
  const effectMesh = createEffectMesh(effects.capacity);
  // Essence wisps (R-24.6), drawn by the same meshes.
  const wisps = createWispPool();
  effectsRoot.add(effectMesh.root);
  // Status looks (`R-30.7`): the body tint rides the animator, the looping sprites are one mesh.
  const statusFx = createStatusFx(
    animator,
    (meshKind) => VISUALS[visualIndexForMeshKind(meshKind)]!.heightM,
  );
  effectsRoot.add(statusFx.root);
  // R-30.10: the status layers draw into the skill effects' meshes.
  const statusLayers = lowEffects
    ? null
    : createStatusLayers(
        statusFx,
        (meshKind) => VISUALS[visualIndexForMeshKind(meshKind)]!.heightM,
      );
  const statusShells = createStatusShells();
  effectsRoot.add(statusShells.mesh);
  const poisonBit = 1 << STATUS_KINDS.indexOf("Poison");
  const freezeBit = 1 << STATUS_KINDS.indexOf("Freeze");
  const playerGlow = { r: 0, g: 0, b: 0, amount: 0 };
  const stunTint = [1, 1, 1];
  const statusTick = new Float64Array(1);
  // R-28.14: the factor each body is cleared at, for what is drawn for it.
  const crowdClear = createCrowdClear();
  const layStatusLayers = (buffers: StatusLayerBuffers): void => {
    if (statusLayers === null || frameSnapshot === null) return;
    statusLayers.layout(
      frameSnapshot,
      clock[0]!,
      buffers,
      reducedMotion,
      crowdClear.scaleOf,
      statusShells,
      camera.position,
    );
  };
  // The attacker's tell (`R-30.6`): one callback for the renderer's life.
  animator.setTellTint(TELL_TINT_MULT[0], TELL_TINT_MULT[1], TELL_TINT_MULT[2]);
  const tellVisit = (handle: number, fraction: number): void => {
    animator.tell(handle, fraction);
  };
  // Loot beams, ground rings and heap sparkles (`09` §15.3, R-24.7, R-24.9).
  const loot = createLootActors();
  const lootMeshes = createLootMeshes(loot, effectsRoot);
  let frameSnapshot: Readonly<RenderSnapshot> | null = null;
  // The snapshot drawn last frame. A hit's target may already be gone from the snapshot about to
  // be drawn (a kill in the same tick batch), so a hit is anchored here first (R-24.1, R-24.3).
  let lastDrawn: Readonly<RenderSnapshot> | null = null;
  const hitHead: HeadPoint = { x: 0, y: 0, z: 0, index: 0 };
  const castTarget: HeadPoint = { x: 0, y: 0, z: 0, index: 0 };
  const castSocket = { x: 0, y: 0, z: 0 };
  // A hit's anchor: the target's head in `snap`, following the run-end clearing (R-24.1, R-28.14).
  const headIn = createHeadLookup(crowdClear);
  const headOf = (handle: number, out: HeadPoint): boolean =>
    frameSnapshot !== null && headIn(frameSnapshot, handle, out);

  const camera = new PerspectiveCamera(
    CAMERA_CONFIG.fovDeg,
    1,
    CAMERA_CONFIG.nearM,
    CAMERA_CONFIG.farM,
  );
  // R-29.1, R-29.7: the output pipeline. The chain is built once; with post off the scene draws
  // straight to the canvas with the renderer's tone mapping.
  camera.layers.mask = LAYERS_SCENE | LAYERS_NUMBERS;
  const post: PostChain | null = wantsPost ? createPostChain(renderer, scene, camera) : null;
  if (post !== null) renderer.info.autoReset = false;
  // The staged ultimates (`23`, R-25.14): the stage, and on the HIGH tier the depth pre-pass and the
  // shared distortion pass in the post chain.
  const ultimates = createUltimateRig({
    renderer,
    scene,
    camera,
    effectsRoot,
    post,
    sceneLayerMask: LAYERS_SCENE,
    lowEffects,
  });
  // The layered normal-skill effects (`23` §6, R-25.7): they share the ultimates' depth pre-pass and flipbook.
  const skills = createSkillRig({
    renderer,
    scene,
    camera,
    effectsRoot,
    post,
    ultimates,
    lowEffects,
  });
  let skillClockS = 0;
  // R-19.7: Star Fall's star falls while its telegraph winds up and lands as the circle bursts.
  const starFall = createStarFallWatch();
  const starGround = new Float64Array(1);
  const starGroundY = (x: number, z: number): number => {
    const grid = bridge.terrain.grid;
    if (grid === null) return world.region.floorY;
    sampleTerrainInto(grid, x, z, starGround, 0);
    return world.region.floorY + starGround[0]!;
  };
  const postStats: PostStats = {
    active: post !== null,
    msaaSamples: post === null ? 0 : POST_MSAA_SAMPLES,
    get bloomOn(): boolean {
      return post !== null && post.bloom.enabled;
    },
    gpuMs: -1,
    gpuFrames: 0,
  };
  // GPU timing is opt-in (`?gputime=1`): queries cost a little and only a real GPU has them.
  const gpuTimer: GpuTimer | null = wantsGpuTime ? createGpuTimer(renderer.getContext()) : null;
  const rig = createCameraRig();
  rig.setColliders(world.boxes, world.entries.length, world.region.floorY);
  rig.setTerrain(regionGround(world.region));
  const bossPoint: PlanarPoint = { x: 0, z: 0 };
  let reducedMotion = false;
  const applyMotionSettings = (): void => {
    shake.setEnabled(!reducedMotion && shakeIntensity > 0);
    shake.setScale(shakeIntensity);
    hitPause.setEnabled(!reducedMotion);
    rig.setMotion(!reducedMotion);
  };
  const deathRow = { x: 0, y: 0, z: 0, lane: 0 };
  /** Play a one-shot status moment (R-30.11) on the body of `handle`, if the last frame drew it. */
  const statusMoment = (moment: number, handle: number): void => {
    const snap = lastDrawn;
    if (snap === null || !rowIn(snap, handle)) return;
    const p = snap.player;
    playStatusMoment(effects, moment, handle, deathRow.x, deathRow.y, deathRow.z, p.x, p.z);
  };
  /** The row of `handle` in the snapshot drawn last: its lane and ground position (R-28.2). */
  const rowIn = (snap: Readonly<RenderSnapshot>, handle: number): boolean => {
    const handles = snap.entityHandles;
    for (let i = 0; i < handles.length; i += 1) {
      if (handles[i] !== handle) continue;
      const base = i * ENTITY_LANES;
      deathRow.lane = visualIndexForMeshKind(snap.entities[base + 5]!);
      deathRow.x = snap.entities[base + 1]!;
      deathRow.y = snap.entities[base + 2]!;
      deathRow.z = snap.entities[base + 3]!;
      return true;
    }
    return false;
  };
  const isBoss = (snap: Readonly<RenderSnapshot>, handle: number): boolean => {
    for (let i = 0; i < snap.bosses.length; i += 1)
      if (snap.bosses[i]!.handle === handle) return true;
    return false;
  };
  let aimYaw = 0;
  let presentationFrozen = false;
  let aimPitch: number = CAMERA_CONFIG.defaultPitchRad;

  // --- Sizing: the buffer follows the host and the device pixel ratio, capped at
  //     `PRES_MAX_DPR` (`09` §10.10). ---
  const size: DrawingBufferSize = { width: 1, height: 1, aspect: 1 };
  let appliedWidth = 0;
  let appliedHeight = 0;
  let disposed = false;

  const resize = (): void => {
    if (disposed) return;
    computeDrawingBuffer(
      host.clientWidth,
      host.clientHeight,
      view.devicePixelRatio,
      RESOLUTION_SCALE,
      size,
    );
    if (size.width === appliedWidth && size.height === appliedHeight) return;
    appliedWidth = size.width;
    appliedHeight = size.height;
    renderer.setSize(size.width, size.height, false);
    post?.setSize(size.width, size.height);
    ultimates.setSize(size.width, size.height);
    camera.aspect = size.aspect;
    camera.updateProjectionMatrix();
  };

  const observer = new view.ResizeObserver(resize);
  observer.observe(host);

  // A change of device pixel ratio (a window moved between screens, browser zoom) does not
  // always resize the host, so a resolution media query watches it. It fires once per
  // change and is re-armed for the new ratio.
  let ratioQuery: MediaQueryList | null = null;
  const onRatioChange = (): void => {
    resize();
    watchRatio();
  };
  const watchRatio = (): void => {
    if (disposed) return;
    ratioQuery?.removeEventListener("change", onRatioChange);
    ratioQuery = view.matchMedia(`(resolution: ${view.devicePixelRatio}dppx)`);
    ratioQuery.addEventListener("change", onRatioChange, { once: true });
  };
  watchRatio();

  host.appendChild(canvas);
  resize();
  // Last in the scene, so the roots and the models above keep their positions among its children.
  scene.add(shadowMesh.mesh);

  /** Hits whose feedback waits for the drawn effect to connect (`hit-lag`). */
  const heldHits = createHitLagQueue(HELD_HITS_CAPACITY);
  /** The impact effects one frame starts, thinned by the crowd on screen (`impact-budget`). */
  const impactBudget = createImpactBudget();
  const heldInfo = {
    amount: 0,
    wasCrit: false,
    self: false,
    evaded: false,
    element: "",
    abilityId: "",
    sourceHandle: -1,
  };
  function playHeldHit(hit: HeldHit): void {
    heldInfo.amount = hit.amount;
    heldInfo.wasCrit = hit.wasCrit;
    heldInfo.element = hit.element;
    heldInfo.abilityId = hit.abilityId;
    heldInfo.sourceHandle = hit.sourceHandle;
    applyHit(hit.handle, heldInfo);
  }

  function applyHit(handle: number, info: HitFlashInfo): void {
    const snap = lastDrawn;
    if (snap !== null && handle === snap.player.handle) characters.cueHit();
    const placed = snap !== null && headIn(snap, handle, hitHead);
    if (info.evaded) {
      if (placed) {
        numbers.spawn(
          hitHead.x,
          hitHead.y,
          hitHead.z,
          0,
          NUMBER_KIND.evade,
          jitterM(hitHead.index, snap.tick),
        );
      } else {
        numbers.enqueue(handle, 0, NUMBER_KIND.evade);
      }
      return;
    }
    // R-24.2, R-24.3: the hurt style on the player, the crit style on a crit, else plain.
    const kind = info.self
      ? NUMBER_KIND.hurt
      : info.wasCrit
        ? NUMBER_KIND.crit
        : NUMBER_KIND.normal;
    const tint = elementTint(info.element ?? "");
    const source = info.sourceHandle ?? -1;
    // R-24.11: a normal hit joins the live number of the same source and target.
    if (kind === NUMBER_KIND.normal && numbers.merge(handle, source, info.amount, tint)) {
      // merged into the number already showing
    } else if (placed) {
      numbers.spawn(
        hitHead.x,
        hitHead.y,
        hitHead.z,
        info.amount,
        kind,
        jitterM(hitHead.index, snap.tick),
        tint,
        handle,
        source,
      );
    } else {
      numbers.enqueue(handle, info.amount, kind, tint, source);
    }
    // R-30.11: damage with no ability, of Poison's element, on a poisoned body is its tick.
    if (info.abilityId === null && info.element === "Earth") {
      if ((statusFx.maskOf(handle) & poisonBit) !== 0) {
        statusMoment(STATUS_MOMENT.POISON_TICK, handle);
      }
    }
    if (placed && !info.self) {
      const ground = snap.player.y;
      if (info.wasCrit)
        playCritBurst(
          effects,
          colourTokenOfElement(info.element ?? ""),
          hitHead.x,
          ground,
          hitHead.z,
        );
      if (
        info.abilityId !== undefined &&
        info.abilityId !== null &&
        impactBudget.take(info.wasCrit || isBoss(snap, handle))
      ) {
        const yaw = Math.atan2(hitHead.x - snap.player.x, hitHead.z - snap.player.z);
        if (!skills.impact(info.abilityId, hitHead.x, ground, hitHead.z, yaw)) {
          playImpact(effects, info.abilityId, handle, hitHead.x, ground, hitHead.z, yaw);
          playMark(marks, info.abilityId, hitHead.x, ground, hitHead.z, yaw);
        }
      }
    }
    // R-28.4, R-28.8: the player hurt shakes by the hit; a critical hit the player lands shakes
    // a little, is remembered so a kill can pause the picture, and pauses it on a boss.
    if (info.self) {
      cues.playerHurt(info.amount, clock[0]!);
    } else if (info.wasCrit) {
      cues.crit(clock[0]!);
      critTargets[critNext] = handle;
      critNext = critNext + 1 >= critTargets.length ? 0 : critNext + 1;
      if (snap !== null && isBoss(snap, handle)) hitPause.request(HIT_PAUSE_BOSS_HIT_S);
    }
    // The tier of the cue: the player taking a hit ranks above a critical the player
    // dealt, which ranks above a plain hit (`09` §7.1, §7.3). The brightness of each tier
    // is render/models' own table.
    if (info.self) {
      animator.flash(handle, "self");
    } else if (info.wasCrit) {
      animator.flash(handle, "crit");
    } else {
      animator.flash(handle);
    }
  }

  return {
    canvas,

    resize,

    modelsLoaded(mapId: string): Promise<void> {
      return Promise.all([
        characters.loaded,
        bosses.loaded,
        enemies.loaded,
        natureProps.loaded(mapId),
        ultimates.loaded,
        goddessFigure?.catch(() => undefined),
      ]).then(() => undefined);
    },

    setReducedMotion(on: boolean): void {
      if (on === reducedMotion) return;
      reducedMotion = on;
      applyMotionSettings();
    },

    setLook(look: LookSettings): void {
      if (look.shakeIntensity !== shakeIntensity) {
        shakeIntensity = look.shakeIntensity;
        applyMotionSettings();
      }
      if (post !== null) {
        // D-666: the Low tier has no bloom, whatever the toggle says.
        post.bloom.enabled = look.bloom && !lowEffects;
      }
      damageNumbersOn = look.damageNumbers;
      rig.setDistanceScale(look.cameraDistance);
    },

    stats,

    post: postStats,

    ultimate: ultimates.stats,

    skills: skills.stats,

    impact(info: ImpactInfo): void {
      if (disposed) return;
      const snap = lastDrawn;
      switch (info.cause) {
        case IMPACT_KIND.DIED: {
          if (info.self) {
            characters.cueDeath();
            // R-28.14: the defeat beat starts on the tick the player dies, not `PLAYER_DEATH_LOCKOUT_S`
            // later when the session reaches `RUN_RESULTS` (R-7.8); `runEnded` then finds it running.
            beat.start(RUN_END_KIND.DEFEAT, reducedMotion);
            return;
          }
          if (snap === null || !rowIn(snap, info.handle)) return;
          const visual = VISUALS[deathRow.lane]!;
          if (visual.cls !== "enemy" || visual.boss) return;
          if (!ghosts.spawn(info.handle, deathRow.lane, bridge.pools, bridge.farPools)) return;
          // The sim keeps the body through its DYING window: only the ghost draws it from here.
          bridge.hide(info.handle);
          stats.ghostsSpawned = ghosts.spawned;
          playDeathPuff(effects, deathRow.x, deathRow.y, deathRow.z);
          stats.puffs += 1;
          for (let i = 0; i < critTargets.length; i += 1) {
            if (critTargets[i] === info.handle) {
              hitPause.request(HIT_PAUSE_CRIT_KILL_S);
              break;
            }
          }
          return;
        }
        case IMPACT_KIND.KNOCKBACK:
          if (info.self) cues.heavyHit(clock[0]!);
          return;
        case IMPACT_KIND.BOSS_DEFEATED:
          cues.bossDefeated();
          hitPause.request(HIT_PAUSE_BOSS_DEFEAT_S);
          return;
        case IMPACT_KIND.ULTIMATE:
          // A staged ultimate fires its camera cues on its impact (R-25.14), not on the cast.
          if (ultimates.stats.ready) return;
          cues.ultimate();
          // R-4.9, R-28.11: the field of view opens and the picture holds for a beat.
          rig.kickFov(CAM_FOV_KICK_ULT_DEG);
          hitPause.request(HIT_PAUSE_ULTIMATE_S);
          return;
      }
    },

    setEnemyScale(scale: number): void {
      applyEnemyScale(animator, scale);
    },

    setSkillMaxed(skillId: string, maxed: boolean): void {
      setSkillMaxed(skillId, maxed);
    },
    clearSkillsMaxed(): void {
      clearSkillsMaxed();
    },
    setPresentationFrozen(frozen: boolean): void {
      presentationFrozen = frozen;
    },

    resetView(): void {
      // The rig drops its smoothed pivot and blend, so the next `rig.update` snaps the
      // pose to its goal (`09` §5.2). The draw path smooths nothing else per frame.
      if (!disposed) {
        rig.resetPivot();
        dashLast[2] = 0;
        dashing = false;
        heldSpan = 0;
      }
    },

    reward(info: RewardInfo): void {
      const snap = lastDrawn;
      if (disposed || snap === null) return;
      const p = snap.player;
      const now = clock[0]!;
      switch (info.cause) {
        case REWARD_KIND.LEVEL_UP:
          // R-28.9: never limited; a level is rare and each one earns its burst.
          playLevelUpBurst(effects, p.x, p.y, p.z);
          cues.levelUp();
          rig.kickFov(CAM_FOV_KICK_LEVEL_DEG);
          stats.rewardCues += 1;
          return;
        case REWARD_KIND.XP_COLLECTED:
          if (!sparkleLimiter.take(now)) {
            stats.rewardRefused += 1;
            return;
          }
          playPickupSparkle(effects, xpOrbTier(info.value), p.x, p.y, p.z);
          stats.rewardCues += 1;
          return;
        case REWARD_KIND.LOOT_COLLECTED:
          if (!lootLimiter.take(now)) {
            stats.rewardRefused += 1;
            return;
          }
          playLootCollect(effects, p.x, p.y, p.z);
          stats.rewardCues += 1;
          return;
      }
    },

    runEnded(outcome: RunEndOutcome): void {
      if (disposed) return;
      beat.start(outcome === "victory" ? RUN_END_KIND.VICTORY : RUN_END_KIND.DEFEAT, reducedMotion);
    },

    flashHit(handle: number, info: HitFlashInfo): void {
      if (disposed) return;
      // A melee arc, ground line or ground zone deals its damage on the firing tick; its number,
      // flash and impact wait until the drawn effect reaches its impact (R-25.3).
      if (!info.evaded && !info.self && info.abilityId !== undefined && info.abilityId !== null) {
        const lag = hitLagOf(info.abilityId);
        if (lag > 0) {
          const early = heldHits.push(
            clock[0]! + lag,
            handle,
            info.amount,
            info.wasCrit,
            info.element ?? "",
            info.abilityId,
            info.sourceHandle ?? -1,
          );
          if (early !== null) playHeldHit(early);
          return;
        }
      }
      applyHit(handle, info);
    },

    essenceBanked(info: EssenceWispInfo): void {
      if (!disposed) wisps.spawn(info.x, info.z, info.amount);
    },

    statusChanged(info: StatusChangeInfo): void {
      if (disposed) return;
      if (!info.applied) {
        const frozen = (statusFx.maskOf(info.handle) & freezeBit) !== 0;
        statusFx.expired(info.handle, info.statusKind);
        // R-30.11: a Freeze that ends on a body still standing shatters.
        if (frozen && info.statusKind === "Freeze") {
          statusMoment(STATUS_MOMENT.SHATTER, info.handle);
        }
        return;
      }
      // R-30.9: a status the target did not carry lands with a burst, in range of the player.
      const snap = lastDrawn;
      if (!statusFx.applied(info.handle, info.statusKind) || snap === null) return;
      const p = snap.player;
      if (info.handle === p.handle) {
        playStatusBurst(effects, info.statusKind, info.handle, p.x, p.y, p.z);
        return;
      }
      if (!rowIn(snap, info.handle)) return;
      const dx = deathRow.x - p.x;
      const dz = deathRow.z - p.z;
      if (dx * dx + dz * dz > STATUS_FX_RANGE_M * STATUS_FX_RANGE_M) return;
      playStatusBurst(effects, info.statusKind, info.handle, deathRow.x, deathRow.y, deathRow.z);
    },

    skillCast(info: SkillCastInfo): void {
      if (disposed) return;
      const snap = lastDrawn;
      let dx = 0;
      let dz = 0;
      let hasTarget = false;
      let yaw = snap === null ? 0 : snap.player.rotY;
      if (snap !== null && headIn(snap, info.targetHandle, castTarget)) {
        hasTarget = true;
        dx = castTarget.x - info.x;
        dz = castTarget.z - info.z;
        yaw = Math.atan2(dx, dz);
      }
      // R-27.20: the model turns to a cast's target, or with none to the aim of a cast fired
      // along it; a radial cast with no target keeps its facing.
      const faces = hasTarget || (snap !== null && skillFiresAlongAim(info.skillId));
      characters.cueSkill(info.skillId, faces ? yaw : undefined);
      // D-651: a Mage's projectile leaves the staff hand, so its cast effect starts there too.
      let cx = info.x;
      let cy = info.y;
      let cz = info.z;
      if (
        characters.drawnFile === "mage" &&
        skillLaunchesProjectile(info.skillId) &&
        characters.castSocket(castSocket)
      ) {
        cx = castSocket.x;
        cy = castSocket.y;
        cz = castSocket.z;
      }
      if (
        skills.cast(
          info.skillId,
          cx,
          cy,
          cz,
          yaw,
          info.x + dx,
          info.z + dz,
          hasTarget,
          info.maxed === true,
          info.radiusM ?? 0,
        )
      ) {
        return;
      }
      playCast(effects, info.skillId, cx, cy, cz, dx, dz, yaw);
      ultimates.cast(info.skillId, info.x, info.y, info.z, yaw);
      playLingerAtCast(
        effects,
        info.skillId,
        info.x,
        info.y,
        info.z,
        info.x + dx,
        info.z + dz,
        hasTarget,
        yaw,
      );
    },

    draw(
      snapshot: Readonly<RenderSnapshot>,
      dtSeconds: number,
      input: Readonly<InputFrame> | null,
    ): void {
      if (disposed) return;
      if (input !== null) {
        aimYaw = input.aimYaw;
        aimPitch = input.aimPitch;
      }

      // R-28.8: a held frame draws the last frame's instances again, with every clock held; the
      // sim is not involved and the camera shake still runs on real time.
      // A menu that stops the sim (pause, the level-up offer) stops the picture's clocks too, so
      // a cast, a projectile's flight or a ground zone resumes where it stopped and never ages
      // out behind the overlay. Only the camera springs and the shake keep real time.
      if (!presentationFrozen) clock[0] = clock[0]! + (dtSeconds > 0 ? dtSeconds : 0);
      hitPause.advance(dtSeconds);
      const held = hitPause.held || presentationFrozen;
      if (held) stats.heldFrames += 1;
      const stepSpan = dtSeconds + heldSpan;
      heldSpan = held ? stepSpan : 0;
      // R-28.12: the run-end beat slows the presentation clock; the camera springs and the shake
      // keep real time, so the push-in stays smooth.
      beat.step(dtSeconds);
      const slow = beat.timeScale;
      stats.timeScale = slow;
      const clockDt = dtSeconds * slow;
      const animDt = held ? 0 : clockDt;
      shake.step(dtSeconds);

      animator.begin(animDt);
      // A tick that goes backwards is a new run: no status carries over (`R-30.7`).
      if (snapshot.tick < statusTick[0]!) {
        statusFx.reset();
        heldHits.clear();
      }
      statusTick[0] = snapshot.tick;
      forEachAttackTell(snapshot, tellVisit);
      if (!held) {
        // D-651: the Mage's shots are drawn from the staff hand's height above the feet.
        bridge.launch.liftM =
          characters.drawnFile === "mage" && characters.castSocket(castSocket)
            ? Math.max(0, castSocket.y - bridge.player.y)
            : 0;
        bridge.update(snapshot, RENDER_DISTANCE_M, dtSeconds);
        ghosts.step(dtSeconds);
        ghosts.emit(bridge.pools, bridge.farPools, enemies.baked);
        lastDrawn = snapshot;
        critTargets.fill(-1);
        critNext = 0;
      }
      shadowMesh.sync(bridge.shadows.live);
      stats.shadows = bridge.shadows.live;
      stats.arrowGlowing = bridge.stats.glowing;
      stats.arrowGlow = bridge.stats.glow >= 0 ? (ARROW_GLOW_HEX[bridge.stats.glow] ?? 0) : 0;
      stats.ghosts = ghosts.live;
      stats.shakeImpulses = shake.liveImpulses;
      // A held frame redraws rows the last bend already moved, so it must not bend them again.
      if (!held && !reducedMotion)
        bendXpOrbs(bridge.pools[XP_ORB_LANE]!, bridge.player.x, bridge.player.z);
      // R-28.14: the run-end beat shrinks the crowd out of the eye's line to the fallen player.
      // A held frame redraws rows already shrunk, so it must not shrink them again.
      if (!held && !(beat.pushIn > 0)) crowdClear.reset();
      if (!held && beat.pushIn > 0) {
        clearCrowdAround(
          bridge.pools,
          bridge.farPools,
          bridge.shadows,
          crowdClear,
          bridge.player.x,
          bridge.player.z,
          beat.pushIn,
        );
      }
      // A held frame redraws loot rows that already carry their bob, spin and pulse, and the
      // beams placed from them, so it must not apply them again (R-28.8).
      if (!held) loot.update(bridge.pools, animDt, reducedMotion);
      lootMeshes.sync();
      heldHits.drain(clock[0]!, playHeldHit);
      numbers.update(animDt);
      frameSnapshot = snapshot;
      numbers.flush(headOf, snapshot.tick);
      frameSnapshot = null;
      if (damageNumbersOn) numberMesh.update(numbers, reducedMotion);
      else numberMesh.mesh.visible = false;
      stats.numbersLive = numbers.live;
      stats.numbersDrawn = numberMesh.mesh.visible ? numbers.live : 0;
      effects.update(animDt);
      marks.update(animDt);
      wisps.update(animDt);
      statusFx.update(snapshot, clock[0]!, crowdClear.scaleOf, reducedMotion);
      starFall.step(snapshot);
      for (let i = 0; i < starFall.fellCount; i += 1) {
        const star = starFall.fell[i]!;
        const y = starGroundY(star.x, star.z);
        skills.cast(
          "star_fall",
          star.x,
          y,
          star.z,
          aimYaw,
          star.x,
          star.z,
          false,
          false,
          star.radiusM,
        );
      }
      for (let i = 0; i < starFall.landedCount; i += 1) {
        const star = starFall.landed[i]!;
        skills.impact("star_fall", star.x, starGroundY(star.x, star.z), star.z, 0);
      }
      skillClockS += animDt;
      skills.update(
        skillClockS,
        bridge.attached,
        snapshot.player.x,
        snapshot.player.y,
        snapshot.player.z,
        reducedMotion,
      );
      frameSnapshot = snapshot;
      statusShells.begin();
      effectMesh.update(
        effects,
        reducedMotion,
        wisps,
        snapshot.player,
        bridge.attached,
        clock[0]!,
        undefined,
        layStatusLayers,
      );
      statusShells.commit();
      frameSnapshot = null;
      const frame: WorldFrame = snapshot;
      // The stone boxes of the authored tree and rock obstacles give way once their models draw.
      world.setObstacleModelsDrawn(natureProps.obstaclesDrawn);
      if (world.update(frame, crowdClear.scaleOf)) {
        bindTerrain();
        applyMapLook(world.region.mapId);
        natureProps.setRegion(world.region);
        rig.setColliders(world.boxes, world.entries.length, world.region.floorY);
        rig.setTerrain(regionGround(world.region));
        bridge.terrain.grid = regionGround(world.region);
      }
      natureProps.update(snapshot.player.x, snapshot.player.z);
      const intro = frame.bossIntro;
      const framing =
        bossFramingActive(intro, reducedMotion) &&
        findEntityPosition(snapshot, intro.handle, bossPoint);
      rig.setBossFocus(framing, bossPoint.x, bossPoint.z);
      const player = bridge.player;
      // The lane's instanced model stays at zero size while its class model draws, and while
      // that model is still loading, so the procedural player is never seen first (`23` §8).
      // A held frame leaves the class and boss models where the last frame put them.
      if (!held) {
        drawnLane =
          (characters.ready &&
            characters.update(
              player.lane,
              player.x,
              player.y,
              player.z,
              player.rotY,
              clockDt,
              snapshot.player.grounded,
              stepSpan * slow,
            )) ||
          characters.awaiting(player.lane)
            ? player.lane
            : -1;
        stats.playerModel = characters.drawnFile ?? "";
        if (bosses.ready) bosses.update(snapshot, clockDt);
        if (statusFx.glowOf(snapshot.player.handle, playerGlow)) {
          characters.glow(playerGlow.r, playerGlow.g, playerGlow.b, playerGlow.amount);
        } else {
          characters.glow(0, 0, 0, 0);
        }
        // R-30.8: a stunned player's body is multiplied toward the stun tint, steady under reduceMotion.
        if (snapshot.player.stunned) {
          stunTintAt(snapshot.tick, reducedMotion, stunTint);
          characters.tint(stunTint[0]!, stunTint[1]!, stunTint[2]!);
        } else {
          characters.tint(1, 1, 1);
        }

        // R-28.10: a step the animation machine reads as a dash starts the dash cue once.
        const stepX = player.x - dashLast[0]!;
        const stepZ = player.z - dashLast[1]!;
        const flat = Math.sqrt(stepX * stepX + stepZ * stepZ);
        const dashLast0 = dashLast[2] === 1;
        const dashNow =
          dashLast[2] === 1 && flat <= ANIM_TELEPORT_STEP_M && isDashStep(flat, stepSpan);
        dashLast[0] = player.x;
        dashLast[1] = player.z;
        dashLast[2] = 1;
        // R-21.3: the Mage's blink moves the player in one tick, past the teleport cut-off of the dash
        // cue, so its own cue plays on that step: the Blink effect, from where the Mage left.
        const blinkNow =
          dashLast0 &&
          characters.drawnFile === "mage" &&
          flat > ANIM_TELEPORT_STEP_M &&
          flat <= DASH_DISTANCE_MAX_M + 0.5;
        if (blinkNow && dashLimiter.take(clock[0]!)) {
          skills.cast(
            "mage_blink",
            player.x - stepX,
            player.y,
            player.z - stepZ,
            Math.atan2(stepX, stepZ),
            player.x,
            player.z,
            true,
          );
          rig.kickFov(CAM_FOV_KICK_DASH_DEG);
          stats.dashCues += 1;
        } else if (dashNow && !dashing && dashLimiter.take(clock[0]!)) {
          playDashCue(effects, player.x, player.y, player.z, Math.atan2(stepX, stepZ));
          rig.kickFov(CAM_FOV_KICK_DASH_DEG);
          stats.dashCues += 1;
        }
        dashing = dashNow;

        rig.setDensity(crowdDensity(snapshot.entities, snapshot.entityHandles, player.x, player.z));
        // R-4.10, R-4.11: the crowd pulls the camera back; a living boss leans the pivot toward it.
        // The auto-target the abilities lock onto never moves the camera: it changes every few
        // frames in a fight, and the view drifting toward whichever monster was picked read as the
        // camera pointing at monsters by itself.
        const threat = cameraThreatHandle(snapshot.bosses);
        const threatOn = threat !== null && findEntityPosition(snapshot, threat, threatPoint);
        rig.setThreat(threatOn, threatPoint.x, threatPoint.z);
        if (
          snapshot.bosses.length > 0 &&
          findEntityPosition(snapshot, snapshot.bosses[0]!.handle, bossMemo)
        ) {
          bossMemoSet = true;
        }
      }
      rig.setRunEnd(
        beat.pushIn,
        beat.kind === RUN_END_KIND.VICTORY && bossMemoSet,
        bossMemo.x,
        bossMemo.z,
      );
      // D-706: a fallen hero's camera follows the teammate it watches.
      const watch = snapshot.defense;
      const pose =
        watch !== undefined && watch.watching >= 0
          ? rig.update(dtSeconds, watch.watchX, watch.watchY, watch.watchZ, aimYaw, aimPitch)
          : rig.update(dtSeconds, player.x, player.y, player.z, aimYaw, aimPitch);
      if (Math.abs(camera.fov - pose.fovDeg) > 1e-3) {
        camera.fov = pose.fovDeg;
        camera.updateProjectionMatrix();
      }
      stats.fovDeg = pose.fovDeg;
      stats.eyeDistance = pose.distance;
      // The shake rides a copy of the eye and yaw: the rig's pose is its own smoothed state.
      shakePose.eyeX = pose.eyeX;
      shakePose.eyeY = pose.eyeY;
      shakePose.eyeZ = pose.eyeZ;
      shakePose.yaw = pose.yaw;
      shake.apply(shakePose);
      camera.position.set(shakePose.eyeX, shakePose.eyeY, shakePose.eyeZ);
      camera.lookAt(pose.pivotX, pose.pivotY, pose.pivotZ);
      camera.rotateY(shakePose.yaw - pose.yaw);
      sky.mesh.position.set(camera.position.x, 0, camera.position.z);

      stats.enemiesDrawn = 0;
      for (let i = 0; i < meshes.length; i += 1) {
        // A lane whose rigged model is drawn keeps its instanced rows at zero size: nothing of
        // them shows, and the uploaded transforms still carry each row's position (`23` §8).
        const hide =
          i === drawnLane ||
          bosses.drawn(VISUALS[i]!.meshKind) ||
          bosses.awaiting(VISUALS[i]!.meshKind) ||
          enemies.awaiting(i);
        const live = bridge.pools[i]!.live;
        if (hide) collapseRows(bridge.pools[i]!.matrices, live);
        if (!hide && VISUALS[i]!.cls === "enemy") stats.enemiesDrawn += live;
        const mesh = meshes[i]!;
        mesh.count = live;
        mesh.visible = live > 0;
        if (live > 0) {
          markLiveUpload(matrixRanges[i]!, mesh.instanceMatrix, live, MATRIX_FLOATS);
          markLiveUpload(colorRanges[i]!, mesh.instanceColor!, live, COLOR_FLOATS);
          const poseAttr = poseAttrs[i];
          if (poseAttr !== null && poseAttr !== undefined) {
            markLiveUpload(poseRanges[i]!, poseAttr, live, POSE_FLOATS);
          }
          if (enemies.baked[i] === 1) markLiveUpload(actRanges[i]!, actAttrs[i]!, live, ACT_FLOATS);
        }
        const hull = outlines[i]!;
        if (hull !== null) {
          hull.count = live;
          hull.visible = live > 0;
        }
        const farMesh = farMeshes[i]!;
        if (farMesh !== null) {
          const farLive = hide ? 0 : bridge.farPools[i]!.live;
          if (VISUALS[i]!.cls === "enemy") stats.enemiesDrawn += farLive;
          farMesh.count = farLive;
          farMesh.visible = farLive > 0;
          if (farLive > 0) {
            markLiveUpload(farMatrixRanges[i]!, farMesh.instanceMatrix, farLive, MATRIX_FLOATS);
            markLiveUpload(farColorRanges[i]!, farMesh.instanceColor!, farLive, COLOR_FLOATS);
            const farPose = farPoseAttrs[i];
            if (farPose !== null && farPose !== undefined) {
              markLiveUpload(farPoseRanges[i]!, farPose, farLive, POSE_FLOATS);
            }
            if (enemies.baked[i] === 1) {
              markLiveUpload(farActRanges[i]!, farActAttrs[i]!, farLive, ACT_FLOATS);
            }
          }
        }
      }

      // The next frame's hits are drained before its draw, so its budget is set now.
      impactBudget.begin(stats.enemiesDrawn);
      // R-25.14: the shake, hit pause and field-of-view kick of a staged ultimate fire on its impact.
      if (ultimates.update(animDt, reducedMotion)) {
        // The weight (R-25.14) scales the pause and the field-of-view kick; a light one has no shake.
        const weight = ultimates.stats.impactWeight;
        if (weight >= 0.5) cues.ultimate();
        rig.kickFov(CAM_FOV_KICK_ULT_DEG * weight);
        hitPause.request(HIT_PAUSE_ULTIMATE_S * weight);
      }
      skills.applyDistortion();
      gpuTimer?.begin();
      if (post === null) {
        renderer.render(scene, camera);
      } else {
        // The info counters sum the chain's calls and the number pass: reset once a frame.
        renderer.info.reset();
        camera.layers.mask = LAYERS_SCENE;
        ultimates.beforeRender();
        post.render();
        // The numbers go straight onto the canvas, past tone mapping, bloom and the vignette.
        camera.layers.mask = LAYERS_NUMBERS;
        // A colour background clears the canvas even with `autoClear` off, so it is lifted for this pass.
        renderer.autoClear = false;
        scene.background = null;
        renderer.render(scene, camera);
        scene.background = horizon;
        renderer.autoClear = true;
        camera.layers.mask = LAYERS_SCENE | LAYERS_NUMBERS;
      }
      if (gpuTimer !== null) {
        gpuTimer.end();
        postStats.gpuMs = gpuTimer.lastMs;
        postStats.gpuFrames = gpuTimer.samples;
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      observer.disconnect();
      ratioQuery?.removeEventListener("change", onRatioChange);
      ratioQuery = null;
      for (let i = 0; i < meshes.length; i += 1) {
        meshes[i]!.dispose();
        outlines[i]?.dispose();
        farMeshes[i]?.dispose();
      }
      skills.dispose();
      ultimates.dispose();
      post?.dispose();
      gpuTimer?.dispose();
      characters.dispose();
      bosses.dispose();
      enemies.dispose();
      natureProps.dispose();
      for (let i = 0; i < props.meshes.length; i += 1) props.meshes[i]!.dispose();
      for (let i = 0; i < geometries.length; i += 1) geometries[i]!.dispose();
      for (let i = 0; i < props.geometries.length; i += 1) props.geometries[i]!.dispose();
      for (let i = 0; i < materials.length; i += 1) materials[i]!.dispose();
      world.dispose();
      numberMesh.dispose();
      effectMesh.dispose();
      statusFx.dispose();
      statusShells.dispose();
      shadowMesh.dispose();
      lootMeshes.dispose();
      library.dispose();
      gradientMap.dispose();
      canvas.remove();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
