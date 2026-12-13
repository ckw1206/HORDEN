/**
 * `sim/systems/movement-system` — the registered `PlayerMovementSystem`
 * (`02` §5.3 row 3, §5.4; `10` §3.1's `sim/systems`).
 *
 * One `SystemDef` whose body is the **only writer of the player position**:
 * `RunProgression.playerX/Y/Z` is hashed and read by `StageSystem`'s spatial gates, the
 * `R-9.2` orb magnet and the boss slam-zone placement, so a single writer must move it.
 *
 * The movement itself is the kinematic controller (`sim/player/kinematics`, `R-2.9`
 * amendment, `DECISIONS.md` D-90): jump, dash, gravity, step-up and swept collision, in
 * `R-3.14`'s order. This system supplies what the controller reads from the world — the
 * region's solids and bounds, the `R-3.1` speed cap, the freeze flag — and writes back what
 * the world owns: the `Player` row and the `R-7.5` dash i-frame window.
 *
 * ## Order — `100`
 *
 * `02` §5.3 places this system at rank 3: after `RunTimer` (50) and before `EnemyAISystem`
 * (200). Rank 3's arithmetic key `300` is `SpawnSystem`'s, so `100` sits strictly between the
 * two live neighbours. Phase mask: `RUN_ACTIVE` only (`R-14.3`).
 *
 * ## Stun (`R-8.9`)
 *
 * The `Player` row's `stunTicksLeft` counts a stun down. Each tick this system sets the
 * controller's stunned flag (`CONTROLLER_STUNNED`) while the count is above zero, then counts
 * it down by one, so a stun of `n` ticks blocks `n` controller steps; the ability system reads
 * the same flag on the same tick. A heavy boss move hit writes the count (`sim/boss`).
 *
 * ## Stun immunity (`R-8.12`)
 *
 * When the count reaches zero the `stunImmunityTicksLeft` column is set to `STUN_IMMUNITY_TICKS`
 * and counts down by one on each later tick; while it is above zero `PlayerStore.applyStun`
 * drops a new stun.
 *
 * ## Not wired
 *
 * No upgrade grants bonus dash charges (`R-3.9`'s `ΣbonusCharges` is 0).
 *
 * ## Determinism (`AGENTS.md` §4, R-16.3/R-16.6)
 *
 * Pure float arithmetic from the `InputFrame` and the world; no clock, no randomness, no
 * iteration-order dependence, no `Math.hypot`. Time is the tick counter.
 */

import { PLAYER_MAX_SPEED_CAP_MPS, PLAYER_MAX_SPEED_MPS } from "@/content/player";
import { LIVE_TUNING } from "@/content/tuning";
import { requireRegion } from "@/content/maps";
import { type RegionDef } from "@/content/maps/verdant_wilds";
import { STUN_IMMUNITY_TICKS, setInvulnerable } from "@/sim/combat";
import type { HealthStore, PlayerRow, PlayerStore, StatusStore } from "@/sim/combat";
import {
  CONTROLLER_STUNNED,
  DASH_ENDED,
  DASH_STARTED,
  DASH_STYLES,
  solidsFor,
  stepPlayerKinematics,
  PLAYER_LIMIT,
  isPlayerDown,
  type KinematicBody,
  type KinematicEnv,
} from "@/sim/player";
import { resolveLandingStrike } from "@/sim/player/dash-styles/landing-strike";
import type { InputFrame } from "@/core/input";
import type { Sim } from "../bootstrap";
import { runDashDistanceMult, runDashRechargePct, runMoveSpeedFactor } from "../progression";
import { inLevelUpGrace, phaseMask, type SystemDef } from "./system-def";

export { PLAYER_MAX_SPEED_CAP_MPS, PLAYER_MAX_SPEED_MPS };

/** The `Player` row, copied out of the store by `visitPlayerRow` (reused, never allocated). */
const rowScratch: PlayerRow = {
  controllerState: 0,
  dashTicksLeft: 0,
  dashDirX: 0,
  dashDirZ: 0,
  dashCharges: 0,
  dashRechargeTicks: 0,
  coyoteTicks: 0,
  jumpBufferTicks: 0,
  stunTicksLeft: 0,
  stunImmunityTicksLeft: 0,
};
/** The `Player` row slots in ascending order: slot `k` is player `k` (D-680). */
const playerSlots: number[] = [];

/** The rows as the walk saw them, parallel to {@link playerSlots} (at most `PLAYER_LIMIT`). */
const rowSnapshots: PlayerRow[] = [];

function collectSlot(index: number, row: PlayerRow): void {
  const n = playerSlots.length;
  if (n >= PLAYER_LIMIT) return;
  playerSlots.push(index);
  let snap = rowSnapshots[n];
  if (snap === undefined) {
    snap = { ...rowScratch };
    rowSnapshots[n] = snap;
  }
  Object.assign(snap, row);
}

/** Copy a `Player` row into `rowScratch`. */
function loadRow(row: PlayerRow): void {
  rowScratch.controllerState = row.controllerState;
  rowScratch.dashTicksLeft = row.dashTicksLeft;
  rowScratch.dashDirX = row.dashDirX;
  rowScratch.dashDirZ = row.dashDirZ;
  rowScratch.dashCharges = row.dashCharges;
  rowScratch.dashRechargeTicks = row.dashRechargeTicks;
  rowScratch.coyoteTicks = row.coyoteTicks;
  rowScratch.jumpBufferTicks = row.jumpBufferTicks;
  rowScratch.stunTicksLeft = row.stunTicksLeft;
  rowScratch.stunImmunityTicksLeft = row.stunImmunityTicksLeft;
}

/** What a co-op player receives when the sim holds its input back (level-up grace, missing frame). */
const NEUTRAL_CO_INPUT: InputFrame = {
  move: { x: 0, y: 0 },
  aimYaw: 0,
  aimPitch: 0,
  buttons: 0,
  pressed: 0,
  seq: 0,
};

/** The controller's world inputs; its fields are rewritten each tick. */
const env: KinematicEnv = {
  solids: { floorY: 0, boxes: [] },
  bounds: { minX: 0, maxX: 0, minZ: 0, maxZ: 0 },
  maxSpeed: LIVE_TUNING.playerMaxSpeedMps,
  bonusCharges: 0,
  dashRechargePct: 0,
  dashDistanceMult: 1,
  frozen: false,
  desired: { x: 0, y: 0, z: 0 },
  probe: { x: 0, y: 0, z: 0 },
};

/** The region the run is in, for its `R-2.4` bounds and `R-2.5`/`R-2.13` solids. */
function currentRegion(id: RegionDef["id"] | string): RegionDef {
  return requireRegion(id as RegionDef["id"]);
}

/**
 * The `PlayerMovementSystem` descriptor (`02` §5.1/§5.3 row 3).
 *
 * Its `run` resolves the `R-3.1` speed cap, steps the kinematic controller and writes the
 * result to `world.progression.playerX/Y/Z` (the run's canonical player position) and the
 * `Player` row.
 */
export const PlayerMovementSystem: SystemDef = {
  id: "PlayerMovementSystem",
  order: 100,
  phaseMask: phaseMask("RUN_ACTIVE"), // R-14.3 / 02 §5.4: RUN_ACTIVE only
  needsRender: false,
  run(sim: Sim, input): void {
    const { world } = sim;
    const run = world.progression;
    const players = world.stores.byName.get("Player") as PlayerStore | undefined;
    if (players === undefined) return;
    playerSlots.length = 0;
    players.forEachRow(collectSlot);
    if (playerSlots.length === 0) return;

    const region = currentRegion(world.stage.regionId);
    // The direction and clamp scratch are this sim's own (`02` §2.3), never shared at module scope.
    env.desired = sim.systemScratch.movement.desiredDir;
    env.probe = sim.systemScratch.movement.position;
    env.solids = solidsFor(region);
    // The player's step goes through the installed mover, which answers it on the rulebook's contact (D-550).
    env.region = region;
    env.bounds = region.bounds;
    // R-3.1, R-20.2: the class's base multiplier scales the reference speed.
    const playerClass = world.playerClass;
    env.maxSpeed = Math.min(
      LIVE_TUNING.playerMaxSpeedMps * (playerClass?.moveSpeedMult ?? 1) * runMoveSpeedFactor(run),
      PLAYER_MAX_SPEED_CAP_MPS,
    );
    // R-21.2: the dash input runs the class's dash style.
    const styleKey = playerClass?.dashStyle ?? "dash";
    const style = DASH_STYLES[styleKey];
    env.dashStyle = style;
    env.dashRechargePct = runDashRechargePct(run);
    env.dashDistanceMult = runDashDistanceMult(run);

    // Player 0 steps the run's own mirror; players 1..N-1 step their `coPlayers` bodies through
    // the same controller, in player order (D-680).
    const held = inLevelUpGrace(sim);
    for (let k = 0; k < playerSlots.length; k += 1) {
      const slot = playerSlots[k]!;
      const body = k === 0 ? run : run.coPlayers[k - 1];
      if (body === undefined) break;
      // A downed player (D-680) stands still; so does any co-op player during level-up grace.
      const down = isPlayerDown(run, k);
      const frame = down
        ? NEUTRAL_CO_INPUT
        : k === 0
          ? input
          : held
            ? NEUTRAL_CO_INPUT
            : (sim.coInputs[k - 1] ?? NEUTRAL_CO_INPUT);
      stepOnePlayer(sim, players, slot, rowSnapshots[k]!, body, frame, styleKey, style);
    }
  },
};

/** One player's controller step and the writes the world owns (the former body of `run`). */
function stepOnePlayer(
  sim: Sim,
  players: PlayerStore,
  rowSlot: number,
  row: PlayerRow,
  body: KinematicBody,
  input: InputFrame,
  styleKey: keyof typeof DASH_STYLES,
  style: (typeof DASH_STYLES)[keyof typeof DASH_STYLES],
): void {
  const { world } = sim;
  loadRow(row);
  {
    const statuses = world.stores.byName.get("StatusEffects") as StatusStore | undefined;
    const container = statuses?.peek(rowSlot as Parameters<StatusStore["peek"]>[0]);
    env.frozen = container !== undefined && container.countOf("Freeze") > 0;

    // R-8.9: the flag is this tick's stun; the count runs down whether or not the player moves.
    const stunned = rowScratch.stunTicksLeft > 0;
    const flags = rowScratch.controllerState % 2;
    rowScratch.controllerState += (stunned ? CONTROLLER_STUNNED : 0) - flags;
    if (stunned) {
      rowScratch.stunTicksLeft -= 1;
      // R-8.12: the tick the stun runs out starts the immunity window.
      if (rowScratch.stunTicksLeft === 0) rowScratch.stunImmunityTicksLeft = STUN_IMMUNITY_TICKS;
    } else if (rowScratch.stunImmunityTicksLeft > 0) {
      rowScratch.stunImmunityTicksLeft -= 1;
    }

    const dash = stepPlayerKinematics(body, rowScratch, input, env);
    players.set(rowSlot, rowScratch);

    if ((dash & DASH_STARTED) !== 0) {
      // R-7.5: invulnerable for the style's i-frame window, ticks `[tick, tick + window)`.
      const health = world.stores.byName.get("Health") as HealthStore | undefined;
      if (health !== undefined) {
        setInvulnerable(
          health.recordFor(rowSlot as Parameters<HealthStore["recordFor"]>[0]),
          world.tick + style.iframeTicks,
        );
      }
    }
    if ((dash & DASH_ENDED) !== 0 && style.landingStrike) {
      // R-21.4: the landing strike resolves on the leap's last tick, at the player.
      resolveLandingStrike(
        sim,
        rowSlot as Parameters<HealthStore["recordFor"]>[0],
        styleKey,
        body.playerX,
        body.playerZ,
      );
    }
  }
}
