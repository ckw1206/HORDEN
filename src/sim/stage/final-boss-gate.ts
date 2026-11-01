/**
 * `sim/stage/final-boss-gate` — the final-boss trigger (`10` §3.2's
 * `sim/stage/final-boss-gate` row; `01` R-13.6; `07` §8.1's `FINAL_REGION` row).
 * Public export: {@link tickFinalGate}.
 *
 * **`R-13.6`, quoted.** *"The final boss encounter triggers only after the
 * region-3 arena is loaded and the player has passed the `BOSS_TRIGGER_RADIUS_M =
 * 25.0` m mark from `playerStart`. Killing the final boss sets run outcome
 * `victory` (R-1.11)."*
 *
 * Two conditions, **both** required, and the conjunction is the rule:
 * 1. the region-3 arena is loaded — that is {@link StageFsm.state} being
 *    `FINAL_REGION`, entered by `transitionRegion` after the load step; and
 * 2. the player has passed the trigger radius **from `playerStart`**, not from the
 *    arena centre and not from the boss.
 *
 * **Distance is from `playerStart` (`07` §2.4, `R-13.6`).** The region authors a
 * `BossArenaDef.triggerRadiusM` (`R-13.6`'s number, read from the L1 declaration
 * site) and `BossArenaDef.arenaCenter`; `R-13.6` measures from `playerStart`, so
 * that is what this does. Measuring from the authored `arenaCenter` instead would
 * be the plausible-looking defect here, which is why the test varies the two apart.
 *
 * **A distance test, not a volume query.** Same reasoning as `R-13.4`'s portal
 * activation (`07` §9.3): the trigger is a radius check on positions, so it needs
 * no physics body, no collider and no `LAYER_TRIGGER` mask.
 *
 * **No `sqrt` (`AGENTS.md` §4).** Squared distances are compared against the
 * squared radius, exactly as `sim/stage/portal` does, so no transcendental enters
 * a gameplay-affecting result.
 */

import { BOSS_TRIGGER_RADIUS_M } from "@/content/hazards";
import type { RegionDef, Vec3 } from "@/content/maps/verdant_wilds";

import type { StageFsm } from "./stage-fsm";

/**
 * `R-13.6` — `BOSS_TRIGGER_RADIUS_M`, re-exported from its L1 declaration site
 * (`@/content/hazards`) so a `sim` consumer needs one import for the final gate's
 * number and there is no second literal.
 */
export { BOSS_TRIGGER_RADIUS_M };

/**
 * `R-13.6` — the trigger radius a region declares, in metres.
 *
 * Reads the region's own `bossArena.triggerRadiusM` (`07` §2.4), because `07` §2.3
 * marks the boss arena gameplay-authoritative and authored per region: a future
 * region may author a different radius, and `R-13.6`'s constant is the value the
 * MVP region authors rather than a hardcoded behaviour.
 *
 * Falls back to `R-13.6`'s constant when the region declares no `bossArena` — and
 * that fallback is unreachable in a legal run, because only a `final_boss` region
 * has the field and only such a region reaches `FINAL_REGION`. It exists so the
 * function is total; the call-site condition (state `FINAL_REGION`) is what makes
 * a missing arena a real defect worth surfacing elsewhere.
 */
export function triggerRadiusFor(region: RegionDef): number {
  return region.bossArena?.triggerRadiusM ?? BOSS_TRIGGER_RADIUS_M;
}

/**
 * `R-13.6` — whether the player has passed the trigger radius from `playerStart`.
 *
 * XZ-plane distance, consistent with `R-2.1`'s Y-up world and with the portal's
 * radius test (`R-1.9`): the player *passing a mark* is a horizontal journey, and
 * a player standing on a platform above the start would otherwise fail to trigger.
 */
export function hasPassedTriggerRadius(playerStart: Vec3, player: Vec3, radiusM: number): boolean {
  const dx = player.x - playerStart.x;
  const dz = player.z - playerStart.z;
  return dx * dx + dz * dz > radiusM * radiusM;
}

/** The result of one final-gate tick, as plain data. */
export interface FinalGateResult {
  /**
   * `R-13.6` — whether the gate **fires** this tick: the arena is loaded *and* the
   * player has passed the radius. The caller moves the machine to
   * `GATE_ENCOUNTER` and the session to `BOSS_INTRO` (`R-12.9`, `07` §8.1).
   */
  readonly triggered: boolean;
  /** Which of `R-13.6`'s two conditions held, so a failed trigger is diagnosable. */
  readonly arenaLoaded: boolean;
  readonly radiusPassed: boolean;
  /** The measured squared XZ distance from `playerStart`, for diagnostics/tests. */
  readonly distanceSq: number;
}

/**
 * `R-13.6` — advance the final-boss gate by one tick.
 *
 * **Mutates only {@link StageFsm.finalGateTriggered}**, and only monotonic-ally:
 * once the player has passed the mark, moving back does **not** un-trigger the
 * encounter. That is not a rule stated in so many words, and it is the minimal
 * reversible choice (`AGENTS.md` §8): a gate that re-armed would let a player
 * cancel a boss intro by retreating, and `R-12.9` gives no cancel. It is set once
 * and read thereafter, which also makes the outcome stable across ticks. This
 * choice is recorded here because it is observable behaviour with no rule ID.
 *
 * **Both conditions are `R-13.6`'s conjunction.** The state check is what makes
 * "only after the region-3 arena is loaded" true; the radius check is the crossing.
 * Neither alone fires the gate, and the test asserts each alone does not.
 *
 * @param fsm the stage machine, mutated in place.
 * @param region the **loaded** region — read for its `bossArena` and `playerStart`.
 * @param player the player's current position, metres.
 * @param out a caller-owned result record, refilled here (`AGENTS.md` §4: no
 *   allocation on the tick path).
 */
export function tickFinalGate(
  fsm: StageFsm,
  region: RegionDef,
  player: Vec3,
  out: FinalGateResult,
): FinalGateResult {
  // `R-13.6` condition 1: the arena is loaded. `07` §8.2 puts region 3 in
  // `FINAL_REGION` on load, so that state *is* "loaded and waiting".
  const arenaLoaded = fsm.state === "FINAL_REGION";

  const radius = triggerRadiusFor(region);
  const dx = player.x - region.playerStart.x;
  const dz = player.z - region.playerStart.z;
  const distanceSq = dx * dx + dz * dz;

  // `R-13.6` condition 2: the player has passed the radius. Strictly greater, so
  // standing exactly at the mark is *at* the radius and not yet past it — the
  // boundary is unambiguous and the test pins it.
  const radiusPassed = hasPassedTriggerRadius(region.playerStart, player, radius);

  // Monotonic: once triggered, it stays triggered (no rule provides a cancel).
  const triggered = fsm.finalGateTriggered || (arenaLoaded && radiusPassed);
  if (triggered) fsm.finalGateTriggered = true;

  const writable = out as {
    triggered: boolean;
    arenaLoaded: boolean;
    radiusPassed: boolean;
    distanceSq: number;
  };
  writable.triggered = triggered;
  writable.arenaLoaded = arenaLoaded;
  writable.radiusPassed = radiusPassed;
  writable.distanceSq = distanceSq;
  return out;
}

/**
 * Allocate a reusable {@link FinalGateResult}.
 *
 * The `StageSystem` allocates one of these on entering `FINAL_REGION` and refills
 * it every tick, so the gate test allocates nothing per tick (`AGENTS.md` §4).
 */
export function createFinalGateResult(): FinalGateResult {
  return { triggered: false, arenaLoaded: false, radiusPassed: false, distanceSq: 0 };
}
