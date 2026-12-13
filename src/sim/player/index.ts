/**
 * `sim/player` module barrel (`10-modules.md` §4.1: a module's entrypoint is the
 * `index.ts` at its directory root; `no-deep-import-into-sim` requires a
 * cross-module import to terminate here). Re-exports by name only, never
 * `export *`, and carries no logic.
 *
 * This subtree owns the player's entity and its health row. Its
 * single export today is the allocation writer; the damage path reaches the
 * player through the world handle, not through this barrel.
 */

export { PLAYER_INITIAL_ROW, allocatePlayerEntity, playerHandleOf } from "./player-entity";
export type { PlayerWorldSlice } from "./player-entity";
export {
  CO_PLAYER_START_SPACING_M,
  LIVING_PLAYER_SCRATCH,
  coPlayerCount,
  collectLivingPlayers,
  isPlayerDown,
  PLAYER_LIMIT,
  createCoPlayers,
  nearestPlayer,
  placeCoPlayers,
  playerCount,
  readPlayerPosition,
} from "./roster";
export type { CoPlayerPosition, PlayerView } from "./roster";
export { healPlayer, playerIsDowned, syncPlayerMaxHealth } from "./player-stats";
export { DASH_STYLES, validateDashStyle } from "./dash-styles";
export type { DashStyle } from "./dash-styles";
export type { RunClass } from "./run-class";
export {
  CONTROLLER_STUNNED,
  COYOTE_TICKS,
  DASH_DURATION_TICKS,
  DASH_ENDED,
  DASH_RECHARGE_MIN_TICKS,
  DASH_RECHARGE_TICKS,
  DASH_SPEED_MPS,
  DASH_STARTED,
  JUMP_BUFFER_TICKS,
  KINEMATICS_DT_S,
  solidsFor,
  stepPlayerKinematics,
} from "./kinematics";
export type { KinematicBody, KinematicEnv, KinematicRow } from "./kinematics";
