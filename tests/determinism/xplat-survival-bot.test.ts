// R-16.5, R-16.6 (platform-safe set, D-581): the Normal Survival bot runs on seeds 4, 7, 8 and 10
// compute sines, cosines and arctangents in the sim (hazard rain, loot scatter, projectile fans and
// homing, ability aim). With `Math.sin`, `Math.cos` and `Math.atan2` those values differ by an ulp
// between darwin arm64 and linux/amd64 and the runs part. The hashes below
// were recorded on linux/amd64 (the CI platform, charter §6) and must hold on every platform.
//
// What this guards: that these four runs give the recorded bits on the platform running the test.
// It is not the guard against a reintroduced `Math.sin`, `Math.cos` or `Math.atan2`: a converted
// call site that these runs do not reach, or whose changed low bits never reach a hashed value,
// moves no pin, and swapping a single site back moved the pins at one of the eight converted sites.
// That guard is the lint rule `horden/math-allow-list` and
// `tests/architecture/engine-input-math.test.ts` (R-16.6 amendment, D-581).
import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { PlayBot, driveRun } from "../harness/play-bot";

const MAX_TICKS = 24_000;

/** Seed → `stateHash` at every 4,000th tick and at the end, as hex, recorded on linux/amd64. */
const PINNED: Readonly<Record<number, readonly string[]>> = {
  4: [
    "4000:1e96975bd7998e95",
    "8000:c3bf8034f7a78e59",
    "12000:695de623beaec2d3",
    "16000:88815626d240484c",
    "end 18882:bf9cf4356144e0f0",
  ],
  7: [
    "4000:3c969b25f0225d1a",
    "8000:1bed1f3ddd63c5ab",
    "12000:1cffb228ea49eaab",
    "16000:76d4cf237a85ef27",
    "end 18655:611073b7ddf71dd6",
  ],
  8: ["4000:a4e3558a6cb37f19", "8000:c2e216c9d2d6fbd", "end 8096:84b4955c05f405ce"],
  10: [
    "4000:24c6c64114c9c545",
    "8000:7b10b930ec7eba11",
    "12000:438ceb288d4c9370",
    "16000:f546dcea524b532b",
    "20000:1fc7f8306eeabca4",
    "end 21891:d74fb94220f4bd9d",
  ],
};

function run(seed: number): string[] {
  const sim = createRunSim({
    runSeed: seed,
    mode: "survival",
    creatureId: "emberling",
    difficulty: "Normal",
  });
  const bot = new PlayBot(sim, loadRunContent(), "normal");
  const w = sim.world;
  const out: string[] = [];
  driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), {
    maxTicks: MAX_TICKS,
    onTick: () => {
      if (w.tick % 4_000 === 0) out.push(`${w.tick}:${stateHash(w).toString(16)}`);
      return false;
    },
  });
  out.push(`end ${w.tick}:${stateHash(w).toString(16)}`);
  return out;
}

describe("cross-platform Survival bot hashes (R-16.5, R-16.6, D-581)", () => {
  // Measured: 4 runs take about 59 s under emulated linux/amd64 beside the probe runs. The
  // timeout is about 3 times the CI unit job's 59.9 s, scaled by the end ticks against the
  // measured build's: 59.9 s × (82,961 / 59,777 ticks = 1.388) × 3 ≈ 250 s.
  it("seeds 4, 7, 8 and 10 give the hashes recorded on linux/amd64", { timeout: 250_000 }, () => {
    const got: Record<number, string[]> = {};
    for (const seed of [4, 7, 8, 10]) got[seed] = run(seed);
    // `RECORD_XPLAT=1` prints the hashes, to re-pin them from a linux/amd64 run.
    if (process.env["RECORD_XPLAT"] === "1") console.log(JSON.stringify(got));
    expect(got).toEqual(PINNED);
  });
});
