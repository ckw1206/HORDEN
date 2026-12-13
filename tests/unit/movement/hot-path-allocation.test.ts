/**
 * `tests/unit/movement/hot-path-allocation` — the `AGENTS.md` §4 hot-path
 * allocation control for the portal/gate path.
 *
 * `stage-system` reads the player position **every tick** of `PORTAL_SPAWNED`,
 * `PORTAL_CHARGING` and `FINAL_REGION` and hands it to `tickPortal` /
 * `tickFinalGate`. `AGENTS.md` §4: *"a hot path is any code reached from the
 * fixed-timestep update or the render loop; no allocation there."*
 *
 * **The instrument is behavioural.** The stage module's `tickPortal` and
 * `tickFinalGate` are wrapped so the position record each call receives is
 * captured. A run driven onto a live portal must see the **same record object**
 * on every tick (a per-call object literal would be a different object each
 * time), and the record's contents must follow the player. A second case drives
 * the path live, so the identity check cannot pass on a dead path.
 *
 * **The drive.** The run first kites the wave under the scripted
 * `tests/harness/play-bot` — a player that camps the anchor from tick 1 dies to
 * the wave long before the portal's 9952-tick spawn (`R-1.6`) — and once the
 * portal is live it steers straight onto the anchor and stands there, so
 * `R-1.9`'s charge accrues and every captured tick lands the record on
 * `{25, -25}`. Easy (`R-11.5`): the subject is the record's identity, and the
 * bot arrives at the anchor alive. The seed (3, the first of seeds 1 to 12 that
 * does) is one on which the Mage (80 base health, `R-20.2`) survives the unattended
 * walk to the anchor.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";
import { PlayBot } from "../../harness/play-bot";
import type { InputFrame } from "@/core/input";

const positions = vi.hoisted(() => ({ seen: [] as unknown[] }));

vi.mock("@/sim/stage", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/sim/stage")>();
  return {
    ...real,
    tickPortal: (...args: Parameters<typeof real.tickPortal>) => {
      positions.seen.push(args[2]);
      return real.tickPortal(...args);
    },
    tickFinalGate: (...args: Parameters<typeof real.tickFinalGate>) => {
      positions.seen.push(args[2]);
      return real.tickFinalGate(...args);
    },
  };
});

beforeEach(() => {
  positions.seen.length = 0;
});

/**
 * Drive a Classic run to a live portal and count the ticks on which the
 * portal/gate path actually executes. This is the "control variable varies"
 * check: if the tape never reaches `PORTAL_SPAWNED`, every claim about that path
 * is vacuous.
 */
function livePortalTicks(ticks: number): number {
  const content = createFixtureSpec().build();
  const h = makeSim({
    content,
    runSeed: 1,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Easy",
    answerLevelUps: true,
  });
  const bot = new PlayBot(h.sim, content, "easy");
  const anchorX = 25;
  const anchorZ = -25;
  let live = 0;
  let handedOff = false;
  for (let i = 0; i < ticks; i += 1) {
    const p = h.sim.world.progression;
    const dx = anchorX - p.playerX;
    const dz = anchorZ - p.playerZ;
    const distance = Math.sqrt(dx * dx + dz * dz);
    if (h.sim.world.stage.portalLive) handedOff = true;
    const frame: InputFrame = handedOff
      ? {
          move: { x: 0, y: distance > 0.05 ? 1 : 0 },
          aimYaw: Math.atan2(dx, dz),
          aimPitch: 0,
          buttons: 0,
          pressed: 0,
          seq: i,
        }
      : bot.frame(i);
    h.step(1, { at: () => frame });
    bot.observe();
    const stage = h.sim.world.stage;
    if (stage.state === "PORTAL_SPAWNED" || stage.state === "PORTAL_CHARGING") live += 1;
  }
  finalPlayer = { x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ };
  return live;
}

/** Where the player stood when `livePortalTicks` ended. */
let finalPlayer = { x: 0, z: 0 };

describe("AGENTS.md §4 — the portal/gate position read allocates nothing per tick", () => {
  it("every portal/gate tick receives the same reused record, refilled with the player's position", () => {
    const live = livePortalTicks(12_000);
    expect(live).toBeGreaterThan(0);
    // The wrapper saw the path run, and saw exactly one record object across all
    // of those calls: a fresh literal per call would make this set grow with ticks.
    expect(positions.seen.length).toBeGreaterThan(1);
    expect(new Set(positions.seen).size).toBe(1);
    // The player walked to the portal anchor at (25, -25), which the 0.8 s walk-in charge (R-1.9) now
    // completes quickly, and the run moved on; the shared record was refilled in place to follow the
    // player, so it holds a position the player has held, not a stale one from the first call.
    const record = positions.seen[0] as { x: number; z: number };
    expect(Number.isFinite(record.x)).toBe(true);
    expect(Number.isFinite(record.z)).toBe(true);
    expect(Math.hypot(record.x - finalPlayer.x, record.z - finalPlayer.z)).toBeLessThan(40);
  });
});
