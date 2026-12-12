/**
 * `tests/unit/harness/play-bot-close-range` — the play bot's close-range branch.
 *
 * A run whose starting ability (`R-20.6`) delivers as a `melee_arc` swings a `directional`
 * arc along the aim (`R-5.6`), so the bot must aim at the demon it fights and close on it;
 * every other run keeps the ranged bot's frames (aim yaw 0, kiting). The class is read from
 * the ability data, never from a class id (`AGENTS.md` §3).
 */

import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import type { InputFrame } from "@/core/input";
import { TICKS_PER_SECOND } from "@/core/time";
import { PLAYER_MAX_SPEED_MPS } from "@/content/player";
import { MELEE_HOLD_M, PlayBot, type PlayBotOptions } from "../../harness/play-bot";

const TICKS = 1500;

interface Trace {
  readonly closeRange: boolean;
  /** Frames with a live demon whose aim points within 1e-6 of the nearest one. */
  readonly aimedAtNearest: number;
  /** Frames with a live demon. */
  readonly withDemon: number;
  /** Frames whose aim yaw is not 0. */
  readonly nonZeroYaw: number;
  /** Demons killed by the end of the trace. */
  readonly kills: number;
  /** Mean player displacement toward the nearest demon per tick, metres, over the frames
   * whose nearest demon is beyond {@link MELEE_HOLD_M}: positive closes, negative flees. */
  readonly approachPerTick: number;
  /** SHA-256 of every frame's fields, in tick order. */
  readonly framesSha256: string;
}

function trace(creatureId: string, options: PlayBotOptions = {}): Trace {
  const content = loadRunContent();
  const sim = createRunSim(
    { runSeed: 1, mode: "classic", creatureId, difficulty: "Normal" },
    content,
    { emit() {} },
  );
  const bot = new PlayBot(sim, content, "normal", options);
  const w = sim.world;
  const enemies = w.stores.byName.get("Enemy") as {
    slots(): Iterable<number>;
    get(i: number): { faction?: number } | undefined;
  };
  const transforms = w.stores.byName.get("Transform") as {
    positionOf(i: number): { x: number; z: number } | undefined;
  };
  let aimed = 0;
  let withDemon = 0;
  let nonZero = 0;
  let approach = 0;
  let farFrames = 0;
  const hash = createHash("sha256");
  for (let t = 0; t < TICKS; t += 1) {
    const px = w.progression.playerX;
    const pz = w.progression.playerZ;
    let nx = 0;
    let nz = 0;
    let nd = Infinity;
    for (const slot of enemies.slots()) {
      if ((enemies.get(slot)?.faction ?? 0) !== 0) continue;
      const p = transforms.positionOf(slot);
      if (p === undefined) continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < nd) {
        nd = d;
        nx = p.x;
        nz = p.z;
      }
    }
    const frame: InputFrame = bot.frame(w.tick);
    if (frame.aimYaw !== 0) nonZero += 1;
    if (nd < Infinity && nd > 1e-3) {
      withDemon += 1;
      const ax = Math.sin(frame.aimYaw);
      const az = Math.cos(frame.aimYaw);
      if (Math.abs(ax - (nx - px) / nd) < 1e-6 && Math.abs(az - (nz - pz) / nd) < 1e-6) {
        aimed += 1;
      }
    }
    hash.update(
      `${frame.move.x},${frame.move.y},${frame.aimYaw},${frame.aimPitch},${frame.buttons},${frame.pressed},${frame.seq};`,
    );
    stepSimulation(sim, 1, frame);
    if (nd < Infinity && nd > MELEE_HOLD_M) {
      approach +=
        ((w.progression.playerX - px) * (nx - px) + (w.progression.playerZ - pz) * (nz - pz)) / nd;
      farFrames += 1;
    }
    bot.answerChoice();
    bot.observe();
  }
  return {
    closeRange: bot.closeRange(),
    aimedAtNearest: aimed,
    withDemon,
    nonZeroYaw: nonZero,
    kills: Object.values(w.progression.killsByTier).reduce((a, b) => a + b, 0),
    approachPerTick: farFrames === 0 ? 0 : approach / farFrames,
    framesSha256: hash.digest("hex"),
  };
}

/** The player's top speed per tick, metres (`R-3.3`). */
const MAX_STEP_M = PLAYER_MAX_SPEED_MPS / TICKS_PER_SECOND;

/**
 * SHA-256 of the kiting bot's frames for a ranged run over {@link TICKS} ticks of seed 1,
 * Normal, no build (`DECISIONS.md` D-604). A shared-code change that moves those frames inside
 * this window fails here, such as the close-range branch resolving on for a ranged run or a
 * change to the yaw-0 move encoding. Ranged paths the window does not reach pass: among them
 * the retreat threshold, the dash when swarmed and the wall pull. The wider guard is
 * `tests/determinism/xplat-survival-bot.test.ts`: its Emberling Survival runs reach those paths
 * and move on many changes to them, though not on every one.
 */
const RANGED_FRAMES_SHA256: Readonly<Record<string, string>> = {
  aquafin: "908c9eb83c3bc0ba80534a1dc96694809bdba2e7339f583a2ebc3be0f78438bd",
  emberling: "3515675758c2a078aa16d0f71cf912564b55a9f5556c55118445b7b0e83b1f0d",
};

describe("play bot close range (R-5.6, R-20.6)", () => {
  it("a melee_arc starting ability fights in reach: it aims at the nearest demon and closes on it", () => {
    const melee = trace("thornback");
    const kiting = trace("thornback", { closeRange: false });
    expect(melee.closeRange).toBe(true);
    expect(kiting.closeRange).toBe(false);
    expect(melee.withDemon).toBeGreaterThan(TICKS / 2);
    expect(melee.aimedAtNearest).toBe(melee.withDemon);
    // The kiting bot keeps yaw 0, so its swing misses whatever is not ahead of it.
    expect(kiting.nonZeroYaw).toBe(0);
    // Beyond the hold distance the bot walks at the nearest demon. Standing still (no closing
    // move) gives about 0 and kiting less than 0; closing gives most of the top speed.
    expect(melee.approachPerTick).toBeGreaterThan(MAX_STEP_M / 4);
    console.log(`kills over ${TICKS} ticks: close range ${melee.kills}, kiting ${kiting.kills}`);
    // The aimed swing kills: at least 10 more demons than the yaw-0 kiting bot over the trace.
    expect(melee.kills).toBeGreaterThanOrEqual(kiting.kills + 10);
  });

  it("a ranged starting ability keeps the ranged bot's frames", () => {
    for (const creature of ["aquafin", "emberling"]) {
      const ranged = trace(creature);
      expect(ranged.closeRange).toBe(false);
      expect(ranged.nonZeroYaw).toBe(0);
      expect(ranged.framesSha256).toBe(RANGED_FRAMES_SHA256[creature]);
    }
  });
});
