/**
 * `R-11.25` — the difficulty calibration targets, asserted against whole Classic runs of the play
 * bot (`tests/harness/play-bot.ts`, `driveRun`) as the Emberling (`DECISIONS.md` D-569).
 *
 * Each count is over seeds 1 to 40, a contiguous range fixed before measuring (D-582's gate size;
 * R-11.25's own measure is the probe's seeds 1 to 80). Each asserted range is the target's range
 * in counts intersected with D-582's two-standard-deviation range around the count measured on
 * this build, identical on darwin arm64 and linux/amd64: a lower bound
 * `floor(n·p̂ − 2·sqrt(n·p̂·(1 − p̂)))`, an upper bound `ceil(n·p̂ + 2·sqrt(n·p̂·(1 − p̂)))`, and at
 * `p̂ = 0` the rule-of-three bound of 3. So a run of the target's range cannot pass when the target
 * is missed, and a shift the seed set cannot tell from luck does not fail it.
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import { stepSimulation } from "@/sim";
import { midBuildFor } from "../harness/mid-build";
import { PlayBot, driveRun } from "../harness/play-bot";

const SEEDS = Array.from({ length: 40 }, (_, i) => i + 1);
const MAX_TICKS = 100_000;

type Build = "none" | "mid";
type Setting = "Easy" | "Normal" | "Hard";

interface Range {
  readonly min: number;
  readonly max: number;
}

/**
 * The asserted victory counts of 40, with the arithmetic. Targets in counts: Normal no build at
 * most 0.10 × 40 = 4 (`DIFFICULTY_TARGET_NOBUILD_WIN_MAX`); Normal mid build and Easy no build
 * 0.25 × 40 = 10 to 0.50 × 40 = 20 (`DIFFICULTY_TARGET_MIDBUILD_WIN_*`,
 * `DIFFICULTY_TARGET_EASY_NOBUILD_WIN_*`). Measured (D-569), identical on darwin arm64 and
 * linux/amd64, run for run: Easy 17 without a build and 40 with it, Normal 1 and 19, Hard 1 and 9.
 * - Normal, no build: p̂ = 1/40, upper max(3, ceil(1 + 2·sqrt(0.975))) = max(3, ceil(2.97)) = 3,
 *   within the target's 4; lower floor(1 − 1.97) below 0, so 0.
 * - Normal, mid build: p̂ = 19/40, 2·sqrt(9.975) = 6.32, so floor(12.68) = 12 to ceil(25.32) = 26,
 *   cut to the target's 20.
 * - Easy, no build: p̂ = 17/40, 2·sqrt(9.775) = 6.25, so floor(10.75) = 10 to ceil(23.25) = 24,
 *   cut to the target's 20.
 * The order is asserted on the counts themselves, seed set against the same seed set.
 */
const BOUNDS: Readonly<Record<string, Range>> = {
  "Normal/none": { min: 0, max: 3 },
  "Normal/mid": { min: 12, max: 20 },
  "Easy/none": { min: 10, max: 20 },
};

function victories(setting: Setting, build: Build): { wins: number; lines: string[] } {
  const content = loadRunContent();
  let wins = 0;
  const lines: string[] = [];
  for (const seed of SEEDS) {
    const sim = createRunSim(
      { runSeed: seed, mode: "classic", creatureId: "emberling", difficulty: setting },
      content,
      undefined,
      build === "mid" ? midBuildFor("emberling") : {},
    );
    const bot = new PlayBot(sim, content, setting.toLowerCase() as "easy" | "normal" | "hard");
    driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), { maxTicks: MAX_TICKS });
    const outcome = (sim.terminationScratch.result as { outcome: string } | null)?.outcome ?? "cap";
    if (outcome === "victory") wins += 1;
    lines.push(`${setting}/${build} seed ${seed} ${outcome} ticks ${sim.world.tick}`);
  }
  return { wins, lines };
}

describe("R-11.25 difficulty calibration (bot, the Emberling, seeds 1-40)", () => {
  const wins: Record<string, number> = {};
  const settings: readonly Setting[] = ["Easy", "Normal", "Hard"];

  it(
    "plays every setting with and without the mid build and holds R-11.25's targets and order",
    // 240 whole runs: 473 s on darwin arm64 beside the other bot files. The Classic gate's runs
    // took 3.21 times as long in the CI unit job as on darwin (381.3 s against 118.7 s), so about
    // 3 times the expected CI duration is 473 s × 3.21 × 3 ≈ 4,555 s.
    { timeout: 4_555_000 },
    () => {
      for (const setting of settings) {
        for (const build of ["none", "mid"] as const) {
          const r = victories(setting, build);
          wins[`${setting}/${build}`] = r.wins;
          console.log(r.lines.join("\n"));
        }
      }
      console.log(JSON.stringify(wins));
      for (const [key, range] of Object.entries(BOUNDS)) {
        expect.soft(wins[key], `${key} victories of 40`).toBeGreaterThanOrEqual(range.min);
        expect.soft(wins[key], `${key} victories of 40`).toBeLessThanOrEqual(range.max);
      }
      for (const build of ["none", "mid"]) {
        expect
          .soft(wins[`Easy/${build}`], `Easy ≥ Normal, ${build}`)
          .toBeGreaterThanOrEqual(wins[`Normal/${build}`]!);
        expect
          .soft(wins[`Normal/${build}`], `Normal ≥ Hard, ${build}`)
          .toBeGreaterThanOrEqual(wins[`Hard/${build}`]!);
      }
    },
  );
});
