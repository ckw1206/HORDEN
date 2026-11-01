/**
 * `tests/unit/movement/portal-charge` — the M6 B1 **end-to-end** probe (`R-1.9`,
 * `R-13.4`, `R-13.5`, `R-1.10`).
 *
 * **Why this file exists separately from the movement unit suite.** The unit
 * suite proves the position *moves*. It cannot prove the move is *load-bearing* —
 * a system could write a plausible position that no gate ever consults. This probe
 * drives a real Classic run through the production `REGISTRY`, with a tape that
 * steers the player to the authored portal anchor, and asserts the consequence the
 * defect actually caused: `world.stage.portalChargeTicks` leaving zero.
 *
 * **The defect this measures (B1).** `RunProgression.playerX/playerZ` had no
 * writer, so `StageSystem`'s `R-1.9` distance test
 * (`src/sim/systems/stage-system.ts:248`) was measured from a permanent origin.
 * Region 1's anchor `{25, 0, -25}` (`region-verdant-outer.ts:309`) is 35.36 m from
 * the origin against `PORTAL_ACTIVATION_RADIUS_M = 3.0`, so the portal accrued
 * **zero** charge ticks — measured at tick 9901 with the run then frozen for
 * 30,099 further ticks.
 *
 * **What the probe measured after the fix**, printed by the test itself:
 * the portal spawns at tick 9901, the first charge tick lands at **9902** with the
 * player at `24.86, 0.00, -24.86` (0.20 m from the anchor, inside R-1.9's 3.0 m),
 * the charge reaches its 90-tick requirement, and the run **advances to region 2**
 * — `regionClearAwards = 1`, `regionIndex = 2`, `stage.state = GATE_ENCOUNTER`.
 * That last fact is the one that matters: it is the state transition B1 made
 * unreachable, and no amount of unit-level position testing would have shown it.
 *
 * **The tape is not tuned to pass.** The steering is a plain proportional pursuit
 * of the authored anchor — the same shape any player's input has — and the
 * assertions are on the *rule's* consequences (`R-1.9`'s charge, `R-1.10`'s award),
 * not on a magic tick number. The recorded tick values appear only in the logged
 * measurement and in comments.
 *
 * Determinism (`AGENTS.md` §4): the tape is a pure function of the world's own
 * position and `seq`, the content is the fixed-version stub, and the clock is
 * manual. No wall clock, no unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

/** The run seed the probe drives (`R-1.2`, `R-16.1`). */
const RUN_SEED = 0xc1a5_51c0;

/**
 * Region 1's authored portal anchor, `{25, 0, -25}`
 * (`src/content/maps/verdant_wilds/region-verdant-outer.ts:309`).
 */
const ANCHOR_X = 25;
const ANCHOR_Z = -25;

/**
 * A frame steering toward the anchor, camera-relative per `R-3.3`.
 *
 * `move.y` is the forward component and the frame's `aimYaw` is set to the bearing
 * to the anchor, so `R-14.7`'s aim direction `(sin yaw, 0, cos yaw)` points
 * straight at it and `move.y = 1` is a full-speed walk toward the target. Input
 * stops within 0.05 m so the player *stands* on the anchor rather than jittering
 * across it — `R-1.9` requires continuous presence in the radius.
 */
function steerToAnchor(px: number, pz: number, seq: number): InputFrame {
  const dx = ANCHOR_X - px;
  const dz = ANCHOR_Z - pz;
  const distance = Math.sqrt(dx * dx + dz * dz);
  return {
    move: { x: 0, y: distance > 0.05 ? 1 : 0 },
    aimYaw: Math.atan2(dx, dz),
    aimPitch: 0,
    buttons: 0,
    pressed: 0,
    seq,
  };
}

describe("B1 e2e — a Classic run reaches the portal and charges it (R-1.9)", () => {
  it("portalChargeTicks becomes > 0, and the run carries into region 2 (R-1.10)", () => {
    const h = makeSim({
      content: createFixtureSpec().build(),
      runSeed: RUN_SEED,
      mode: "classic",
      creatureId: "fix_creature",
      difficulty: "Normal",
    });

    let portalSpawnTick = -1;
    let firstChargeTick = -1;
    let posAtFirstCharge = "";
    let maxCharge = 0;
    let advancedToRegion2At = -1;

    for (let i = 0; i < 40_000; i += 1) {
      const before = h.sim.world.progression;
      h.step(1, { at: () => steerToAnchor(before.playerX, before.playerZ, i) });

      const stage = h.sim.world.stage;
      const now = h.sim.world.progression;

      if (stage.portalLive && portalSpawnTick < 0) portalSpawnTick = h.sim.world.tick;
      if (stage.portalChargeTicks > maxCharge) {
        maxCharge = stage.portalChargeTicks;
        if (firstChargeTick < 0) {
          firstChargeTick = h.sim.world.tick;
          posAtFirstCharge = `${now.playerX.toFixed(2)},${now.playerY.toFixed(2)},${now.playerZ.toFixed(2)}`;
        }
      }
      if (stage.regionIndex >= 2 && advancedToRegion2At < 0) {
        advancedToRegion2At = h.sim.world.tick;
      }
      // Stop once the rule's consequence is established, so the probe does not
      // spend the budget on regions 2 and 3 (B2/B3's blockers, not B1's).
      if (advancedToRegion2At > 0) break;
    }

    const stage = h.sim.world.stage;
    // Printed unconditionally, so the measurement travels with the result even
    // when a reporter truncates the assertion message.
    console.log(
      `[B1-probe] portalSpawnTick=${portalSpawnTick} firstChargeTick=${firstChargeTick} ` +
        `posAtFirstCharge={${posAtFirstCharge}} maxChargeTicks=${maxCharge} ` +
        `advancedToRegion2At=${advancedToRegion2Ticks(advancedToRegion2At)} ` +
        `regionClearAwards=${stage.regionClearAwards} regionIndex=${stage.regionIndex} ` +
        `stageState=${stage.state}`,
    );

    // `R-1.9`: the portal exists and the player's proximity accrued charge. Before
    // B1's fix this was 0 forever, and the assertion below is the falsifier.
    expect(portalSpawnTick).toBeGreaterThan(0);
    expect(firstChargeTick).toBeGreaterThan(0);
    expect(maxCharge).toBeGreaterThan(0);

    // The charge happened where `R-1.9` says it must: inside the 3.0 m radius of
    // the authored anchor. This is what ties the charge to the *movement* rather
    // than to some other route to the same counter.
    const [cx, , cz] = posAtFirstCharge.split(",").map(Number) as [number, number, number];
    const distanceToAnchor = Math.sqrt((cx - ANCHOR_X) ** 2 + (cz - ANCHOR_Z) ** 2);
    expect(distanceToAnchor).toBeLessThan(3.0);

    // The consequence the defect made unreachable: `R-1.9`'s activation consumes
    // the portal and `R-13.5` loads the next region, which `R-1.10` counts as the
    // run's first region-clear award.
    expect(advancedToRegion2At).toBeGreaterThan(0);
    expect(stage.regionIndex).toBeGreaterThanOrEqual(2);
    expect(stage.regionClearAwards).toBeGreaterThanOrEqual(1);
  });
});

/** Render the region-advance tick for the log, tolerating `-1` (not reached). */
function advancedToRegion2Ticks(tick: number): string {
  return tick < 0 ? "never" : String(tick);
}
