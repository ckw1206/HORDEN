/**
 * `tests/unit/movement/portal-charge` — the **end-to-end** probe (`R-1.9`,
 * `R-13.4`, `R-13.5`, `R-1.10`).
 *
 * **Why this file exists separately from the movement unit suite.** The unit
 * suite proves the position *moves*. It cannot prove the move is *load-bearing* —
 * a system could write a plausible position that no gate ever consults. This probe
 * drives a real Classic run through the production `REGISTRY` with the harness's
 * scripted player (`tests/harness/play-bot`), which kites the wave and walks onto
 * the authored portal anchor once the portal spawns, and asserts the consequence
 * the defect actually caused: `world.stage.portalChargeTicks` leaving zero.
 *
 * **What it measures.** Without a position writer, `StageSystem`'s `R-1.9`
 * distance test (`src/sim/systems/stage-system.ts`) would be measured from a
 * permanent origin. Region 1's anchor `{25, 0, -25}` (`region-verdant-outer.ts`)
 * is 35.36 m from the origin against `PORTAL_ACTIVATION_RADIUS_M = 3.0`, so the
 * portal would accrue **zero** charge ticks.
 *
 * **What the probe measures**, printed by the test itself: the portal spawns at
 * tick 9952, the bot walks onto the anchor, the first charge tick lands at
 * **10350** at `{27.79, 0.00, -24.17}` — 2.91 m from the anchor, inside
 * `R-1.9`'s 3.0 m radius (the below-3.0 distance the test asserts) — and the
 * run **advances to region 2** at 10439 with `regionClearAwards = 1`,
 * `regionIndex = 2`, `stageState = REGION_ENTER`: the state read at the loop's
 * break point, the first tick on which the advance is observed. The printed
 * charge peak is `maxChargeTicks = 89` — the last value sampled before the
 * activation tick, which consumes the portal and loads the next region inside
 * one step, and the region load clears the counter, so the 90th tick itself is
 * never sampled. The advance is the fact that matters: it is `R-1.10`'s award,
 * the consequence a missing position writer would make unreachable, and no
 * amount of unit-level position testing would have shown it.
 *
 * The run plays on **Easy** (`R-11.5`): the probe's subject is `R-1.9`'s charge
 * loop, and a camping run dies to the wave long before the portal's 9952-tick
 * spawn on any difficulty — only a kiting drive survives the region, and on
 * Easy the bot arrives at the anchor alive.
 *
 * **The drive is not tuned to pass.** It is the same scripted player the P2
 * victory gate uses, and the assertions are on the *rule's* consequences
 * (`R-1.9`'s charge, `R-1.10`'s award), not on a magic tick number. The recorded
 * tick values appear only in the logged measurement and in comments.
 *
 * Determinism (`AGENTS.md` §4): the drive is a pure function of the world's own
 * state and `seq`, the content is the fixed-version stub, and the clock is
 * manual. No wall clock, no unseeded RNG.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";
import { PlayBot } from "../../harness/play-bot";

/** The run seed the probe drives (`R-1.2`, `R-16.1`); the first of seeds 1 to 12 whose bot reaches the portal once the world pass added props (D-554). */
const RUN_SEED = 1;

/**
 * Region 1's authored portal anchor, `{25, 0, -25}`
 * (`src/content/maps/verdant_wilds/region-verdant-outer.ts`).
 */
const ANCHOR_X = 25;
const ANCHOR_Z = -25;

describe("e2e — a Classic run reaches the portal and charges it (R-1.9)", () => {
  it("portalChargeTicks becomes > 0, and the run carries into region 2 (R-1.10)", () => {
    const content = createFixtureSpec().build();
    const h = makeSim({
      content,
      runSeed: RUN_SEED,
      mode: "classic",
      creatureId: "emberling",
      difficulty: "Easy",
      answerLevelUps: true,
    });
    const bot = new PlayBot(h.sim, content, "easy");

    let portalSpawnTick = -1;
    let firstChargeTick = -1;
    let posAtFirstCharge = "";
    let chargeX = Number.NaN;
    let chargeZ = Number.NaN;
    let maxCharge = 0;
    let advancedToRegion2At = -1;

    for (let i = 0; i < 40_000; i += 1) {
      h.step(1, { at: (seq: number): InputFrame => bot.frame(seq) });
      bot.observe();

      const stage = h.sim.world.stage;
      const now = h.sim.world.progression;

      if (stage.portalLive && portalSpawnTick < 0) portalSpawnTick = h.sim.world.tick;
      if (stage.portalChargeTicks > maxCharge) {
        maxCharge = stage.portalChargeTicks;
        if (firstChargeTick < 0) {
          firstChargeTick = h.sim.world.tick;
          posAtFirstCharge = `${now.playerX.toFixed(2)},${now.playerY.toFixed(2)},${now.playerZ.toFixed(2)}`;
          chargeX = now.playerX;
          chargeZ = now.playerZ;
        }
      }
      if (stage.regionIndex >= 2 && advancedToRegion2At < 0) {
        advancedToRegion2At = h.sim.world.tick;
      }
      // Stop once the rule's consequence is established, so the probe does not
      // spend the budget on regions 2 and 3.
      if (advancedToRegion2At > 0) break;
    }

    const stage = h.sim.world.stage;
    // Printed unconditionally, so the measurement travels with the result even
    // when a reporter truncates the assertion message.
    console.log(
      `[portal-probe] portalSpawnTick=${portalSpawnTick} firstChargeTick=${firstChargeTick} ` +
        `posAtFirstCharge={${posAtFirstCharge}} maxChargeTicks=${maxCharge} ` +
        `advancedToRegion2At=${advancedToRegion2Ticks(advancedToRegion2At)} ` +
        `regionClearAwards=${stage.regionClearAwards} regionIndex=${stage.regionIndex} ` +
        `stageState=${stage.state}`,
    );

    // `R-1.9`: the portal exists and the player's proximity accrued charge. Without a
    // position writer this stays 0 forever, and the assertion below is the falsifier.
    expect(portalSpawnTick).toBeGreaterThan(0);
    expect(firstChargeTick).toBeGreaterThan(0);
    expect(maxCharge).toBeGreaterThan(0);

    // The charge happened where `R-1.9` says it must: inside the 3.0 m radius of
    // the authored anchor. This is what ties the charge to the *movement* rather
    // than to some other route to the same counter.
    // Measured from the unrounded position: the printed one is rounded to 2 decimals, which
    // can carry a point on the boundary past it. `R-1.9`'s radius is inclusive (`<=`).
    const distanceToAnchor = Math.sqrt((chargeX - ANCHOR_X) ** 2 + (chargeZ - ANCHOR_Z) ** 2);
    expect(distanceToAnchor).toBeLessThanOrEqual(3.0);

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
