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
    "12000:d630077448737af3",
    "16000:b4f9a52ec521a0d5",
    "end 18634:5689d01e610c1cf3",
  ],
  7: [
    "4000:49f059720fcc7f6f",
    "8000:611cd74ad04e3bc9",
    "12000:e4b2b5cd5b894271",
    "16000:f8718e5885bb0fd",
    "end 18287:1b70c6119036efd0",
  ],
  8: [
    "4000:5899d905ab4e2aa8",
    "8000:82ec863b5317265f",
    "12000:ad1924c97f7d861e",
    "16000:1a922c6376ab91f9",
    "end 18746:82e0afe0249b3526",
  ],
  10: [
    "4000:9d4698c4ba2f0353",
    "8000:aaa92b11e83183d7",
    "12000:ec8b21c3d0136f51",
    "16000:15a37df4475aaa6d",
    "20000:13bce36412587add",
    "24000:b772ed62dba37123",
    "end 24000:b772ed62dba37123",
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
