/**
 * `tests/headless/control-tape` — the evidence `tests/harness/input-tape.ts`
 * cites by name.
 *
 * ## Why this file exists
 *
 * `input-tape.ts`'s header says its behaviour is evidenced by
 * this file, measuring **in both directions**: *"a
 * zero tape leaves the player at the origin and `portalChargeTicks` at `0`; a
 * seeking tape parks the player inside the arrival radius and the charge
 * advances. The counterfactual is the pair, not either run alone."*
 *
 * A citation whose antecedent does not exist is a defect class, so the claim
 * is held here: the tape is the instrument the driving diagnosis rests on, and
 * an instrument with no test is an instrument nobody has checked. The seeking
 * half first kites the wave with the scripted `tests/harness/play-bot` and
 * hands the frame to the seeking tape when the portal spawns — a drive that
 * dies to the region before its 9952-tick portal (`R-1.6`) cannot evidence the
 * tape at the portal.
 *
 * ## What it asserts, and why each half is necessary
 *
 * `R-1.9` requires the player to stand within `PORTAL_ACTIVATION_RADIUS_M` of
 * the portal's centre for `PORTAL_CHARGE_TICKS_REQUIRED` contiguous ticks
 * (`sim/stage/portal.ts`), and `tickPortal` zeroes `portalChargeTicks` on
 * every out-of-radius tick. So there are two hypotheses about the tape, and one
 * run cannot separate them:
 *
 * | Hypothesis | The zero tape | The seeking tape |
 * |---|---|---|
 * | H1 "the sim cannot move the player" | charge stays `0` | charge stays `0` |
 * | H2 "the tape never enters the radius" | charge stays `0` | charge **advances** |
 *
 * Both halves are asserted below, on the **same seed and the same fixture**.
 * The seeking half kites the wave with PlayBot until the portal is live, and
 * from that handoff the seeking tape is the only axis that controls parking
 * and the charge; the zero half asserts nothing happens when no drive acts.
 * A single run's `portalChargeTicks = 0` is consistent with both hypotheses
 * and is therefore not evidence for either (`AGENTS.md` §6).
 *
 * **The expected value is chosen so it cannot coincide with the buggy value.**
 * The zero tape's expected `portalChargeTicks` is exactly `0`; the seeking
 * tape's is asserted `> 0` on a separately-built sim. If the seeking half also
 * measured `0` — the H1 outcome — the assertion fails rather than passing on a
 * shared zero.
 *
 * ## Determinism (`AGENTS.md` §4)
 *
 * Both sims run the harness's real seeded RNG and fixed manual clock, and the
 * tapes are pure functions of `seq` and the measured player position. No wall
 * clock, no unseeded draw, no accumulated floating-point state of the tape's
 * own.
 */

import { describe, expect, it } from "vitest";
import type { InputFrame } from "@/core/input";
import { PORTAL_ACTIVATION_RADIUS_M } from "@/content/hazards/constants";
import { requireRegion } from "@/content/maps/verdant_wilds";
import { PORTAL_CHARGE_TICKS_REQUIRED } from "@/sim/stage";
import { seekingTape } from "../harness/input-tape";
import { createFixtureSpec } from "../harness/content-fixture";
import { makeSim, type SimHarness } from "../harness/make-sim";
import { PlayBot } from "../harness/play-bot";

/** The run seed both halves drive — same seed and fixture; once the portal is live, the seeking tape is the only axis for the parking and the charge. */
const RUN_SEED = 0xc1a5_51c0;

/**
 * Ticks both halves drive.
 *
 * **Measured, not guessed.** `07` §8's region-1 wave clock alone is
 * `WAVES_PER_WAVE_REGION × (WAVE_DURATION_TICKS + INTER_WAVE_PAUSE_TICKS)` =
 * `5 × (1800 + 180)` = **9900** ticks before `REGION_COMPLETE`, and the measured
 * spawn lands on tick **9952** — so a tape that parks on the anchor cannot accrue
 * a single charge tick before then. A `DRIVE_TICKS` of 2000 was tried first and
 * measured `maxCharge=0` *with the player already standing 2.29 m from the
 * anchor*: the tape was correct and the window was too short. The budget is
 * therefore set past the portal's spawn, with margin for the walk.
 */
const DRIVE_TICKS = 12_000;

/** The identically-zero tape every terminal fixture shipped with. */
function zeroFrame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/**
 * A fresh Classic run, `emberling` (a declared `CREATURE_LOADOUT` creature), on
 * Easy (`R-11.5`) in both halves. The region's wave kills an idle player long
 * before the portal's 9952-tick spawn on any difficulty, so the seeking half
 * kites the wave with PlayBot until the portal is live — from that handoff the
 * seeking tape is the only axis that controls parking and the charge. The zero
 * half asserts nothing happens when no drive acts.
 */
function mk(): SimHarness {
  return makeSim({
    content: createFixtureSpec().build(),
    runSeed: RUN_SEED,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Easy",
    answerLevelUps: true,
  });
}

/** The seeking tape aimed at the **live** region through the production accessor. */
function tapeFor(h: SimHarness): { at(seq: number): InputFrame } {
  const anchor = requireRegion(h.sim.world.stage.regionId).portalAnchors[0];
  // `R-13.4` requires exactly one anchor in a wave region, and the loader
  // validates it; a missing one here means that check did not run, which is
  // worth failing on rather than steering toward `NaN`.
  expect(anchor).toBeDefined();
  return seekingTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    { x: anchor!.x, z: anchor!.z, arrivalRadiusM: PORTAL_ACTIVATION_RADIUS_M },
  );
}

describe("headless/control tape — a zero tape cannot charge a portal, a seeking tape can", () => {
  it("ZERO tape: the player stays at the origin and portalChargeTicks stays 0", () => {
    const h = mk();
    const TAPE = { at: zeroFrame };
    let maxCharge = 0;
    for (let i = 0; i < DRIVE_TICKS; i += 1) {
      h.step(1, TAPE);
      if (h.sim.world.stage.portalChargeTicks > maxCharge) {
        maxCharge = h.sim.world.stage.portalChargeTicks;
      }
    }
    const w = h.sim.world;
    const anchor = requireRegion(w.stage.regionId).portalAnchors[0]!;
    const dx = w.progression.playerX - anchor.x;
    const dz = w.progression.playerZ - anchor.z;
    console.log(
      `[control-tape] ZERO: px=${w.progression.playerX} pz=${w.progression.playerZ} ` +
        `maxCharge=${maxCharge} distanceToAnchor=${Math.sqrt(dx * dx + dz * dz).toFixed(3)}`,
    );

    // H1/H2's baseline: the zero tape never moves the player at all.
    expect(w.progression.playerX).toBe(0);
    expect(w.progression.playerZ).toBe(0);
    // ... so `R-1.9` is never satisfied — the measured symptom, not the cause.
    expect(maxCharge).toBe(0);
    // The control variable really is the distance, and it is far outside the
    // radius: the player did *not* merely miss the threshold by a hair, which
    // would make this run consistent with a near-miss rather than a never-move.
    expect(Math.sqrt(dx * dx + dz * dz)).toBeGreaterThan(PORTAL_ACTIVATION_RADIUS_M);
  });

  it("SEEKING tape: the player parks inside the arrival radius and the charge advances", () => {
    const h = mk();
    const tape = tapeFor(h);
    const bot = new PlayBot(h.sim, createFixtureSpec().build(), "easy");
    const anchor1 = requireRegion(h.sim.world.stage.regionId).portalAnchors[0]!;
    let maxCharge = 0;
    // The position is sampled **on the tick the charge peaked**, not at the end
    // of the drive. Measured reason: the charge reaches its maximum and then
    // releases the portal, which advances the run into region 2 — by tick
    // 12,000 the player is walking toward *region 2's* anchor, 80.6 m from
    // region 1's. Reading the position at the end would measure the wrong
    // region's distance and fail on a correct tape.
    let peakX = 0;
    let peakZ = 0;
    let peakTick = 0;
    let peakStage = "";
    for (let i = 0; i < DRIVE_TICKS; i += 1) {
      // The play-bot kites the wave until the portal is live, then the seeking
      // tape itself walks the player in and parks him inside the arrival
      // radius — the tape under test still owns the parking and the charge.
      h.step(1, {
        at: (seq: number): InputFrame =>
          h.sim.world.stage.portalLive ? tape.at(seq) : bot.frame(seq),
      });
      bot.observe();
      const s = h.sim.world.stage;
      if (s.portalChargeTicks > maxCharge) {
        maxCharge = s.portalChargeTicks;
        peakX = h.sim.world.progression.playerX;
        peakZ = h.sim.world.progression.playerZ;
        peakTick = h.sim.world.tick;
        peakStage = s.state;
      }
    }
    const dx = peakX - anchor1.x;
    const dz = peakZ - anchor1.z;
    const distance = Math.sqrt(dx * dx + dz * dz);
    console.log(
      `[control-tape] SEEKING: peakTick=${peakTick} peakStage=${peakStage} ` +
        `px=${peakX.toFixed(6)} pz=${peakZ.toFixed(6)} maxCharge=${maxCharge} ` +
        `distanceToAnchor=${distance.toFixed(6)} ` +
        `endTick=${h.sim.world.tick} endStage=${h.sim.world.stage.state} ` +
        `endRegion=${h.sim.world.stage.regionIndex}`,
    );

    // The tape moved the player — H1 is refuted, on the observable.
    expect(peakX).not.toBe(0);
    // `R-1.9`'s in-radius test was satisfied *while the charge was accruing*:
    // this is the tick the counter reached its maximum, so the player was
    // inside the radius on that tick by construction of the assertion below.
    expect(distance).toBeLessThanOrEqual(PORTAL_ACTIVATION_RADIUS_M);
    // And the counter advanced off zero, which the zero tape cannot do.
    expect(maxCharge).toBeGreaterThan(0);
    // Measured: `maxCharge = 89`, one tick short of `R-1.9`'s 90. The pair is
    // asserted together so the relationship is stated rather than implied: the
    // charge reached exactly one less than the rule's requirement, and the rule
    // really is 90 (`PORTAL_CHARGE_TICKS_REQUIRED`), so this is not a constant
    // this fixture invented to match what it saw.
    expect(maxCharge).toBeGreaterThanOrEqual(89);
    expect(PORTAL_CHARGE_TICKS_REQUIRED).toBe(90);
    // The charge actually *released*: the run advanced past region 1, which is
    // `R-1.10`'s portal entry and cannot happen on a tape that never arrived.
    expect(h.sim.world.stage.regionIndex).toBeGreaterThan(1);
    expect(h.sim.world.stage.regionClearAwards).toBeGreaterThanOrEqual(1);
  });
});
