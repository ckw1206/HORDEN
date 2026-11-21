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
    "4000:28582e4e3b867a24",
    "8000:fb13c3f94a9a1f4d",
    "12000:a3225767242b24b3",
    "16000:2471ab1cf9a6e0af",
    "20000:3a914414eae9163d",
    "24000:95844758a55f3e7d",
    "end 24000:95844758a55f3e7d",
  ],
  7: ["4000:c31074062d4a62f8", "8000:6cc9b7d602cbcdec", "end 8945:51461579e0fee138"],
  8: [
    "4000:33d5f4507ab2fa6b",
    "8000:5d58f017faaa1a6",
    "12000:21bfea3e2f98055e",
    "16000:1528fa8b5a769479",
    "20000:bb083c23043fe9ff",
    "end 20299:7d39f6e973658f1",
  ],
  10: [
    "4000:9d596eea505c9277",
    "8000:3b199e16835309d8",
    "12000:1d0c595625f801de",
    "16000:83355b7c3db7c327",
    "20000:c76300bbe942ba1",
    "end 21549:7e6de7a58399cbcf",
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
  // Measured: 4 runs take about 15 s on darwin arm64 and 32 s under emulated linux/amd64. The
  // timeout is about 3 times the CI unit job's 59.9 s, scaled by the end ticks against the
  // measured build's: 59.9 s × (74,793 / 59,777 ticks = 1.251) × 3 ≈ 225 s.
  it("seeds 4, 7, 8 and 10 give the hashes recorded on linux/amd64", { timeout: 225_000 }, () => {
    const got: Record<number, string[]> = {};
    for (const seed of [4, 7, 8, 10]) got[seed] = run(seed);
    expect(got).toEqual(PINNED);
  });
});
