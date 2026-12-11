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
    "4000:c29754a8e6aa0efb",
    "8000:84c9d9628af3e31f",
    "12000:dae6920fe4567f01",
    "16000:90ea9bc284d86b43",
    "20000:a939ff3ab85ea3cd",
    "24000:bb7be50565cda138",
    "end 24000:bb7be50565cda138",
  ],
  7: [
    "4000:df2d17e63de62392",
    "8000:aadc58e5d27def2",
    "12000:f1854f71a619d26",
    "16000:9d0f7a7a47ca3803",
    "20000:75c929773f5cd562",
    "end 22326:7786c5898f78c337",
  ],
  8: [
    "4000:2fa02eb43abfaa41",
    "8000:486ac34dbd151e61",
    "12000:48aa4ae0d6546ae5",
    "16000:c75f13b8dca60ec7",
    "20000:5ffe4017f20c25a8",
    "24000:93808ae5c8d72fe0",
    "end 24000:93808ae5c8d72fe0",
  ],
  10: [
    "4000:ace2d5cc5ae29b4b",
    "8000:e30209e3949ce8d9",
    "12000:42fb4c445910ef90",
    "16000:2a826beea1047aa3",
    "end 19146:184c3f8dc58eed88",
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
