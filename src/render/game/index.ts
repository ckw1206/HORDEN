// `render/game` module barrel (10-modules.md §4.1: a module's entrypoint is the
// `index.ts` at its directory root, and `IA-1` requires every cross-module import
// to terminate here). The M7 game renderer: the `RenderSnapshot` → WebGL2 path for
// a real run, beside the M2 lab renderer in `render/harness`.
//
// Re-exports by name only, never `export *` (§4.1), and carries no logic.
//
// **Scope note.** `render/game` is the *renderer* half of M7's gate. The other half
// — the fixed-timestep driver and the throttled `UiProjection` producer — is
// `ui/sim-bridge` (L5), which does not exist yet. This module therefore draws a
// snapshot but does **not** yet drive a sim: nothing in `src/` calls
// `createGameRenderer` today, because the only caller would be the app-level run
// mount, which is `src/app/**` and outside this task's write scope.

export {
  createGameRenderer,
  GAME_CANVAS_WIDTH,
  GAME_CANVAS_HEIGHT,
  GAME_RENDERER_MARKER,
  MAX_INSTANCE_ROWS,
  RENDER_DISTANCE_M,
} from "./renderer";
export type { GameRenderer, GameDrawStats } from "./renderer";

export { createGameCamera, CAM_PITCH_DEFAULT_RAD } from "./camera";
export type { GameCamera, CameraView } from "./camera";

export { createInterpolator, ENTITY_LANES } from "./interpolate";
export type { SnapshotInterpolator, InterpolatedFrame, InterpolatedRow } from "./interpolate";

export {
  PALETTE,
  PALETTE_LENGTH,
  MESH_KIND_SIZE,
  PRES_SPAWN_FADE_S,
  sizeForMeshKind,
  colorForTint,
} from "./palette";

export { CAMERA_CONSTANTS, DEG_TO_RAD } from "./constants";

export {
  angleLerp,
  at,
  composeGroundQuad,
  eyeFromPivot,
  lerp,
  lookAt,
  multiply,
  perspective,
} from "./render-math";
