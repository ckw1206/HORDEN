// R-16.5, R-16.6 (platform-safe set, D-581): the Normal Survival bot runs on seeds 4, 7, 8 and 10
// compute sines, cosines and arctangents in the sim (hazard rain, loot scatter, projectile fans and
// homing, ability aim). With `Math.sin`, `Math.cos` and `Math.atan2` those values differ by an ulp
// between darwin arm64 and linux/amd64 and the runs part. The hashes below
// were recorded on linux/amd64 (the CI platform, charter §6) and must hold on every platform.
import { describe, expect, it } from "vitest";
import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { stateHash } from "@/sim/hash";
import { PlayBot, driveRun } from "../harness/play-bot";

const MAX_TICKS = 24_000;

/** Seed → `stateHash` at every 4,000th tick and at the end, as hex, recorded on linux/amd64. */
const PINNED: Readonly<Record<number, readonly string[]>> = {
  4: [
    "4000:8570a7b90a75eb53",
    "8000:c94d47598fe39814",
    "12000:8a09daacc7e5ad0d",
    "end 13164:edf2d09f4c1c6af1",
  ],
  7: [
    "4000:dba056793a68586",
    "8000:40af3fa89ab3aff9",
    "12000:87ee80b95c100576",
    "16000:9d8d00d5836030af",
    "20000:b8c5b8348a192745",
    "end 21819:24c170999a700f0d",
  ],
  8: [
    "4000:33d5f4507ab2fa6b",
    "8000:9789c1122fcfbb83",
    "12000:e9a22cff0cb6a212",
    "end 12292:e7cea4fe6408f99f",
  ],
  10: [
    "4000:9d596eea505c9277",
    "8000:fdc4c32169e6d4a5",
    "12000:a34de921c2b22583",
    "end 12502:d03ebbe6a24f98fa",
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
  // Measured: 4 runs take about 6 s on darwin arm64 and 20 s under emulated linux/amd64.
  it("seeds 4, 7, 8 and 10 give the hashes recorded on linux/amd64", { timeout: 200_000 }, () => {
    const got: Record<number, string[]> = {};
    for (const seed of [4, 7, 8, 10]) got[seed] = run(seed);
    expect(got).toEqual(PINNED);
  });
});
