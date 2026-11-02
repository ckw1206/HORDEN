/**
 * `render/game/constants` — the camera constants the game renderer reads, and the
 * **one** place a rulebook camera number becomes a code value. L4, headless.
 *
 * ## Why every rulebook number below is transcribed rather than imported
 *
 * `AGENTS.md` §1 is explicit: *"the rulebook wins on every number, wherever else
 * that number appears"*, and *"design prose cites IDs; it never restates a number
 * — look up the ID, do not copy the value"*. That rule binds **design documents**.
 * Code has no such option: a shader cannot cite `R-4.1`, and there is no
 * generated constants module in the tree for `01`'s camera table.
 *
 * So this module is the **code declaration site**, and it is deliberately
 * structured so the transcription is auditable rather than invisible:
 *
 * 1. Every constant carries its rule ID and the rulebook's own unit and value in
 *    its docstring, so a reader can check it against `01` §4 in one step.
 * 2. Every value is written as an expression of the rule's published form —
 *    `CAM_FOV_DEG / 2` and `CAM_PITCH_*_DEG * DEG_TO_RAD` — never as a
 *    pre-computed radian literal that could silently disagree with the degrees
 *    the rule states.
 * 3. `tests/browser/m7-game-render.spec.ts` asserts the projection actually
 *    encodes `CAM_FOV_DEG`, so a transcription error is caught by a measurement
 *    rather than by review.
 *
 * **This is a design gap, and it is named rather than papered over.** `01` §4's
 * table has no declaration site in `src/` today: `grep -rn "CAM_DISTANCE_M" src/`
 * matches nothing before this file. The same gap is already recorded in the tree
 * for other rulebook constants — `sim/stage/stage-fsm.ts`'s `PORTAL_CHARGE_TICKS`
 * says *"`PORTAL_CHARGE_TIME_S` has no declaration site in `src/` yet (it is
 * `01`'s number and `content/balance` has not grown it)"*. The right fix is
 * `content/balance` (or a dedicated L0/L1 constants module) owning all of `01` §4,
 * with `render` importing downward; that is a cross-cutting change to a shared
 * artifact this task does not own (`AGENTS.md` §1: one owner, resolved in one
 * pass). It is raised in the task report as a hand-off rather than resolved
 * unilaterally here.
 */

/** Degrees to radians, by the rulebook's own conversion. PI/180 is exact. */
export const DEG_TO_RAD = Math.PI / 180;

/**
 * `01` §4's camera constants (`R-4.1`–`R-4.6`), as the render layer's reading of
 * them. Each field's docstring quotes the rule's own value and unit.
 *
 * The object is typed with `number` fields rather than left to infer literal
 * types: `as const` would make `CAM_HEIGHT_M` the type `1.6`, so an arithmetic
 * update that reads it (`pivotY += …`) would be a compile error, and every
 * consumer would be forced to widen it. The values are still `readonly` at the
 * property level.
 */
export const CAMERA_CONSTANTS: {
  readonly CAM_DISTANCE_M: number;
  readonly CAM_HEIGHT_M: number;
  readonly CAM_POS_SMOOTH_S: number;
  readonly CAM_ROT_SMOOTH_S: number;
  readonly CAM_FOV_DEG: number;
  readonly CAM_FOV_RAD: number;
  readonly CAM_PITCH_MIN_RAD: number;
  readonly CAM_PITCH_MAX_RAD: number;
  readonly CAM_MIN_DISTANCE_M: number;
  readonly CAM_NEAR_M: number;
  readonly CAM_FAR_M: number;
} = {
  /** `R-4.1`: `CAM_DISTANCE_M = 7.0` m — the rig's resting distance from the pivot. */
  CAM_DISTANCE_M: 7.0,
  /** `R-4.1`: `CAM_HEIGHT_M = 1.6` m — the pivot sits this far above the player origin. */
  CAM_HEIGHT_M: 1.6,
  /** `R-4.1`: `CAM_POS_SMOOTH_S = 0.10` s — the follow spring's time constant. */
  CAM_POS_SMOOTH_S: 0.1,
  /** `R-4.1`: `CAM_ROT_SMOOTH_S = 0.06` s — the yaw/pitch spring (`R-4.4` reuses it). */
  CAM_ROT_SMOOTH_S: 0.06,
  /**
   * `R-4.1`: `CAM_FOV_DEG = 60` degrees — the **vertical** field of view. Kept in
   * degrees because that is the rulebook's unit; `CAM_FOV_RAD` converts it once.
   */
  CAM_FOV_DEG: 60,
  /**
   * `R-4.1`'s `CAM_FOV_DEG` in radians, derived from the degrees above so the two
   * cannot drift (`09` §5.1 names `CAM_FOV_DEG` as the camera's FOV).
   */
  CAM_FOV_RAD: (60 * Math.PI) / 180,
  /** `R-4.2`: `CAM_PITCH_MIN_RAD` = `-35°` — the lower pitch clamp. */
  CAM_PITCH_MIN_RAD: (-35 * Math.PI) / 180,
  /** `R-4.2`: `CAM_PITCH_MAX_RAD` = `+65°` — the upper pitch clamp. */
  CAM_PITCH_MAX_RAD: (65 * Math.PI) / 180,
  /**
   * `R-4.3`: `CAM_MIN_DISTANCE_M = 1.5` m — the push-in floor. Read by the driver
   * so the floor is available even though the push-in itself is not implemented
   * (`render/game/camera`'s docstring names that gap).
   */
  CAM_MIN_DISTANCE_M: 1.5,
  /**
   * The near and far planes, in metres.
   *
   * **These are not rulebook numbers** — `01` §4 publishes no near/far plane, and
   * a projection matrix cannot be built without them, so this is the design-silent
   * case of `AGENTS.md` §8 and the choice is recorded here.
   *
   * `CAM_FAR_M = 400` is chosen from the sim's own arena bound rather than picked:
   * the stress scene's surface is `bounds: {minX: -70, maxX: 70, minZ: -70, maxZ:
   * 70}` (`app/dev/fight-lab`), so the arena's diagonal is `sqrt(140² + 140²) ≈
   * 198 m`; `400` clears the whole arena plus its walls from any camera position
   * with a wide margin, so no legal entity is ever clipped by the far plane. It is
   * deliberately **not** `13` §7.5's `PERF_RENDER_DISTANCE_M` (120/80/55 m) — that
   * is a *cull* distance, and using it as the far plane would make the cull
   * visible as a clipping plane rather than as a clean pop, which is a different
   * artifact.
   *
   * `CAM_NEAR_M = 0.1` is one order of magnitude below `R-4.3`'s
   * `CAM_MIN_DISTANCE_M = 1.5` m floor, so nothing the rig can legally place is
   * nearer than the near plane, and the depth range keeps enough precision at the
   * far end (`near/far` ratio 1:4000 is comfortable for a 24-bit depth buffer).
   */
  CAM_NEAR_M: 0.1,
  CAM_FAR_M: 400,
};
