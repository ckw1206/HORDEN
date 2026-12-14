/**
 * `backend/verifier/self-test` — records a short bot run into a tape and claim, so a deployed worker
 * can prove its sim and the game's sim agree (`worker.mjs --self-test`). Uses the test harness's
 * play bot; nothing here ships to the browser.
 */

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { createRunUiBridge } from "@/app/run/run-ui-bridge";
import { createRunRecorder } from "@/app/replay";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import type { RunResult } from "@/sim";
import { PlayBot, driveRun } from "../../tests/harness/play-bot";
import type { Claim } from "./verify";

export interface RecordOptions {
  readonly build: string;
  /** Tick budget for the bot. */
  readonly ticks?: number;
  /** An idle player: no input at all, so the run ends when the player dies. */
  readonly idle?: boolean;
  /** End the run by abandoning it after the bot's ticks (never ranked). */
  readonly abandon?: boolean;
  readonly mode?: "classic" | "survival" | "defense";
}

/** Record a bot run into a tape and the claim an honest client would send with it. */
export async function recordBotTape(
  options: RecordOptions,
): Promise<{ tapeBase64: string; claim: Claim }> {
  const { build, ticks = 1200, idle = false, abandon = true, mode = "survival" } = options;
  const content = loadRunContent();
  const sim = createRunSim({
    runSeed: 7,
    mode,
    creatureId: "emberling",
    difficulty: "Normal",
  });
  const rec = createRunRecorder({
    contentVersion: content.contentVersion,
    build,
    runSeed: 7,
    mode,
    difficulty: "Normal",
    creatureId: "emberling",
    reduceMotion: false,
    gear: [],
    nodes: {},
  });
  const w = sim.world;
  const bot = new PlayBot(sim, content, "normal");
  let seq = 0;
  driveRun(
    sim,
    bot,
    (f) => {
      const frame = { ...f, move: { ...f.move }, seq: seq++ };
      rec.step(1, frame);
      stepSimulation(sim, 1, frame);
    },
    {
      maxTicks: ticks,
      emptyInput: idle,
      onTick: () => {
        const p = w.progression;
        const s = p.pendingLevelUpSelection;
        if (p.levelUpState === "LU_APPLY" && s !== null) {
          rec.command(
            s.kind === "apply"
              ? {
                  op: "select",
                  upgradeDefId: s.upgradeDefId,
                  ...(s.replaceSlot === undefined ? {} : { replaceSlot: s.replaceSlot }),
                }
              : { op: "skip" },
          );
        }
        return false;
      },
    },
  );
  if (abandon && w.run.phase !== "RUN_RESULTS") {
    rec.command({ op: "abandon" });
    createRunUiBridge({ sim: () => sim, onResumed: () => {}, restart: () => {} }).abandonRun();
  }
  const neutral = { move: { x: 0, y: 0 }, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0 };
  for (let i = 0; i < 4 && w.run.phase !== "RUN_RESULTS"; i += 1) {
    const frame = { ...neutral, seq: seq++ };
    rec.step(1, frame);
    stepSimulation(sim, 1, frame);
  }
  const finalHash = stateHash(w).toString(16).padStart(16, "0");
  rec.seal(finalHash);
  const done = await rec.finish();
  const result = sim.terminationScratch.result as RunResult | null;
  if (done === null || result === null) throw new Error("self-test: the run did not finish");
  return {
    tapeBase64: Buffer.from(done.blob).toString("base64"),
    claim: {
      mode,
      difficulty: "Normal",
      // An abandoned run is not ranked: the self-test checks the replay, so claim what the sim says.
      outcome: result.outcome,
      creature_id: "emberling",
      content_version: content.contentVersion,
      seed: "7",
      score: result.score,
      run_time_s: result.runTimeS,
      final_hash: finalHash,
    },
  };
}

/** The self-test run: short, abandoned, so never ranked. */
export function recordSelfTestRun(build: string): Promise<{ tapeBase64: string; claim: Claim }> {
  return recordBotTape({ build });
}
