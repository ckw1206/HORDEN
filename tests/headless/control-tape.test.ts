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
 * half first fights the region out with the scripted `tests/harness/play-bot`
 * and hands the frame to the seeking tape once the portal is live and no daemon
 * in the region is left alive — the tape zeroes its input inside the arrival
 * radius, and a daemon that reaches a stopped player resets the contiguous
 * charge (`R-1.9`), so the approach has to be uncontested for the charge to be
 * the tape's doing. A drive that dies to the region before its 9952-tick portal
 * (`R-1.6`) cannot evidence the tape at the portal either.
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
 * The seeking half fights the region out with PlayBot, and from that quiet
 * handoff the seeking tape is the only axis that controls parking and the
 * charge; the zero half asserts nothing happens when no drive acts.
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

/** The run seed both halves drive — same seed and fixture; once the region is quiet, the seeking tape is the only axis for the parking and the charge. */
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
 * anchor*: the tape was correct and the window was too short. The quiet
 * handoff lands far later: measured, the region's last daemon falls on tick
 * **16,227**, the tape takes the frame on tick **16,228** with the player
 * 46.8 m from the anchor, and the walk-in plus the 90-tick charge (`R-1.9`)
 * release the portal on tick **16,976**. The budget is set past that release,
 * with margin.
 */
const DRIVE_TICKS = 20_000;

/** The identically-zero tape every terminal fixture shipped with. */
function zeroFrame(seq: number): InputFrame {
  return { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq };
}

/**
 * A fresh Classic run, `emberling` (a declared `CREATURE_LOADOUT` creature), on
 * Easy (`R-11.5`) in both halves. The region's wave kills an idle player long
 * before the portal's 9952-tick spawn on any difficulty, so the seeking half
 * fights the region out with PlayBot — its portal hold off
 * (`PlayBotOptions.holdPortal`) so the bot cannot release the portal itself —
 * and hands the frame to the seeking tape once the portal is live and no daemon
 * in the region is left alive. From that handoff the seeking tape is the only
 * axis that controls parking and the charge. The zero half asserts nothing
 * happens when no drive acts.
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

/** Live daemon rows, read from the store the way `tests/harness/driving-tape.ts`
 * reads the boss store — the fixture's handoff gate. Dead rows are released, so
 * a live row is a live daemon. */
function liveDaemonCount(h: SimHarness): number {
  const store = h.sim.world.stores.byName.get("Enemy") as { slots(): Iterable<number> };
  // A one-off spread in fixture code — not a hot path.
  return Array.from(store.slots()).length;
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
    const bot = new PlayBot(h.sim, createFixtureSpec().build(), "easy", {
      holdPortal: false,
    });
    const anchor1 = requireRegion(h.sim.world.stage.regionId).portalAnchors[0]!;
    let maxCharge = 0;
    // The position is sampled **on the tick the charge peaked**, not at the end
    // of the drive. The release ends the charge, the run advances into region 2,
    // and the rest of the drive keeps moving the player under region 2's own
    // wave, so the end-of-drive position describes a post-release walk, not the
    // parking. The peak's tick is the one the in-radius assertion is about.
    let peakX = 0;
    let peakZ = 0;
    let peakTick = 0;
    let peakStage = "";
    // The handoff fires **once**, at the first tick the portal is live and the
    // region holds no live daemon: the tape stops its input inside the arrival
    // radius, and any daemon that reaches a stopped player resets the
    // contiguous charge (`R-1.9`) — with pursuers alive, the run would measure
    // the swarm's movement, not the tape's.
    let handedOff = false;
    for (let i = 0; i < DRIVE_TICKS; i += 1) {
      if (!handedOff && h.sim.world.stage.portalLive && liveDaemonCount(h) === 0) {
        handedOff = true;
      }
      h.step(1, {
        at: (seq: number): InputFrame => (handedOff ? tape.at(seq) : bot.frame(seq)),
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
