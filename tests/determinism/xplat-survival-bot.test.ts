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
    "4000:de7f8b4365ce4f0b",
    "8000:a8109a4a138073dc",
    "12000:574ec6b264ea7e6e",
    "16000:cea74582ce9b64c5",
    "end 18871:915e3d7069025813",
  ],
  7: [
    "4000:49f059720fcc7f6f",
    "8000:fa21296f01d1935b",
    "12000:b92aae18613df8d7",
    "16000:1f415c37fefbc05f",
    "end 18981:d55747ea0293d125",
  ],
  8: [
    "4000:7b6821e6f1d27659",
    "8000:645e809231f855e4",
    "12000:3c204d3018f59141",
    "16000:a00eb165583950f5",
    "20000:a5ebd4e42fd1d6d6",
    "24000:983f56dd1bbbde15",
    "end 24000:983f56dd1bbbde15",
  ],
  10: [
    "4000:fe6e80e9f72ad587",
    "8000:9ffc8ccb4753d431",
    "12000:76d97d5476795d1c",
    "16000:5f49a51d0d6339d7",
    "20000:983f8eefa7579c1b",
    "24000:7610f5b94ac82ddc",
    "end 24000:7610f5b94ac82ddc",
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
