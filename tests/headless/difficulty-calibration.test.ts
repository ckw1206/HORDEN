/**
 * `R-11.25` — the difficulty calibration targets, asserted against whole Classic runs of the play
 * bot (`tests/harness/play-bot.ts`, `driveRun`) as the Emberling (`DECISIONS.md` D-569).
 *
 * Each count is over seeds 1 to 40, a contiguous range fixed before measuring (D-582's gate size;
 * R-11.25's own measure is the probe's seeds 1 to 80). Each asserted range is the target's range
 * in counts intersected with D-582's two-standard-deviation range around the count measured on
 * this build, identical on darwin arm64 and linux/amd64 ({@link MEASURED}). So a run of the
 * target's range cannot pass when the target is missed, and a shift the seed set cannot tell from
 * luck does not fail it.
 *
 * Each setting, build and challenge is its own test with its own timeout. The runs are cached by
 * key, so the Normal mid-build runs the challenge tests pair against are played once.
 */

import { describe, expect, it } from "vitest";

import { createRunSim, loadRunContent } from "@/app/run/create-run-sim";
import {
  CHALLENGE_WIN_DROP_MIN,
  DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MAX,
  DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MIN,
  DIFFICULTY_TARGET_MIDBUILD_WIN_MAX,
  DIFFICULTY_TARGET_MIDBUILD_WIN_MIN,
  DIFFICULTY_TARGET_NOBUILD_WIN_MAX,
} from "@/content/balance";
import { stepSimulation } from "@/sim";
import { midBuildFor } from "../harness/mid-build";
import { PlayBot, driveRun } from "../harness/play-bot";

const N = 40;
const SEEDS = Array.from({ length: N }, (_, i) => i + 1);
const MAX_TICKS = 100_000;

type Build = "none" | "mid";
type Setting = "Easy" | "Normal" | "Hard";
type Challenge = "brutal" | "swarm";

interface Range {
  readonly min: number;
  readonly max: number;
}

/**
 * Victories of 40 measured on this build (D-569), identical on darwin arm64 and linux/amd64, run
 * for run. A challenge row is the Normal mid build with that challenge; its paired flips against
 * the Normal mid row are in {@link MEASURED_FLIPS}.
 */
const MEASURED: Readonly<Record<string, number>> = {
  "Easy/none": 17,
  "Easy/mid": 40,
  "Normal/none": 1,
  "Normal/mid": 19,
  "Hard/none": 1,
  "Hard/mid": 9,
  "Normal/mid/brutal": 6,
  "Normal/mid/swarm": 5,
};

/** Seeds that win on the Normal mid build and lose with the challenge, and the reverse (D-569). */
const MEASURED_FLIPS: Readonly<Record<Challenge, { winToLoss: number; lossToWin: number }>> = {
  brutal: { winToLoss: 14, lossToWin: 1 },
  swarm: { winToLoss: 14, lossToWin: 0 },
};

/** A target rate range as whole counts of `N`: the counts whose rate lies in it. */
function targetCounts(minRate: number, maxRate: number): Range {
  return { min: Math.ceil(N * minRate - 1e-9), max: Math.floor(N * maxRate + 1e-9) };
}

/**
 * D-582's two-standard-deviation range around a count `k` of `N` with standard deviation `sd`:
 * `floor(k − 2·sd)` to `ceil(k + 2·sd)`, kept within `[0, N]`.
 */
function twoSigma(k: number, sd: number): Range {
  return { min: Math.max(0, Math.floor(k - 2 * sd)), max: Math.min(N, Math.ceil(k + 2 * sd)) };
}

/**
 * D-582's range for a binomial count: `sd = sqrt(N·p̂·(1 − p̂))`, and at a degenerate `p̂` the
 * rule-of-three bound (at most 3 at `p̂ = 0`, at least `N − 3` at `p̂ = 1`).
 */
function countBand(k: number): Range {
  if (k === 0) return { min: 0, max: 3 };
  if (k === N) return { min: N - 3, max: N };
  const p = k / N;
  return twoSigma(k, Math.sqrt(N * p * (1 - p)));
}

/**
 * D-582's range for a paired drop `d = winToLoss − lossToWin`: the standard deviation of a paired
 * difference, `sqrt(N·(p₊ + p₋ − (p₊ − p₋)²))` with `p₊`, `p₋` the two flip shares. With no
 * reverse flip it is the binomial one.
 */
function dropBand(winToLoss: number, lossToWin: number): Range {
  const up = winToLoss / N;
  const down = lossToWin / N;
  return twoSigma(winToLoss - lossToWin, Math.sqrt(N * (up + down - (up - down) ** 2)));
}

function intersect(a: Range, b: Range): Range {
  return { min: Math.max(a.min, b.min), max: Math.min(a.max, b.max) };
}

/** R-11.25's targets in counts, each cut to D-582's range around its measured count. */
const BOUNDS: Readonly<Record<string, Range>> = {
  "Normal/none": intersect(
    targetCounts(0, DIFFICULTY_TARGET_NOBUILD_WIN_MAX),
    countBand(MEASURED["Normal/none"]!),
  ),
  "Normal/mid": intersect(
    targetCounts(DIFFICULTY_TARGET_MIDBUILD_WIN_MIN, DIFFICULTY_TARGET_MIDBUILD_WIN_MAX),
    countBand(MEASURED["Normal/mid"]!),
  ),
  "Easy/none": intersect(
    targetCounts(DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MIN, DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MAX),
    countBand(MEASURED["Easy/none"]!),
  ),
};

/** R-11.25's challenge drop in counts, cut to D-582's range around the measured paired drop. */
function dropBounds(challenge: Challenge): Range {
  const f = MEASURED_FLIPS[challenge];
  return intersect(targetCounts(CHALLENGE_WIN_DROP_MIN, 1), dropBand(f.winToLoss, f.lossToWin));
}

const runs = new Map<string, readonly boolean[]>();

/** Per-seed victories of one configuration, played once and cached by key. */
function victories(setting: Setting, build: Build, challenge?: Challenge): readonly boolean[] {
  const key = [setting, build, challenge].filter((s) => s !== undefined).join("/");
  const cached = runs.get(key);
  if (cached !== undefined) return cached;
  const content = loadRunContent();
  const won: boolean[] = [];
  const lines: string[] = [];
  for (const seed of SEEDS) {
    const sim = createRunSim(
      {
        runSeed: seed,
        mode: "classic",
        creatureId: "emberling",
        difficulty: setting,
        ...(challenge === undefined ? {} : { challengeId: challenge }),
      },
      content,
      undefined,
      build === "mid" ? midBuildFor("emberling") : {},
    );
    const bot = new PlayBot(sim, content, setting.toLowerCase() as "easy" | "normal" | "hard");
    driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), { maxTicks: MAX_TICKS });
    const outcome = (sim.terminationScratch.result as { outcome: string } | null)?.outcome ?? "cap";
    won.push(outcome === "victory");
    lines.push(`${key} seed ${seed} ${outcome} ticks ${sim.world.tick}`);
  }
  console.log(lines.join("\n"));
  console.log(`${key} victories ${won.filter(Boolean).length} of ${N}`);
  runs.set(key, won);
  return won;
}

const wins = (won: readonly boolean[]): number => won.filter(Boolean).length;

/**
 * Timeouts. The CI unit job played the six setting runs in 1,480.5 s, 2.026 times their 730.7 s
 * on darwin arm64 beside the other bot files, so no setting test is expected to take more than
 * about 470 s there; under emulated linux/amd64 one took 625 s. Each setting test gets 1,800 s and
 * each challenge test 2,400 s, which also covers the Normal mid-build runs it pairs against if it
 * runs alone; both stay below the unit job's 3,600 s (D-582 (e)).
 */
const SETTING_TIMEOUT_MS = 1_800_000;
const CHALLENGE_TIMEOUT_MS = 2_400_000;

describe("R-11.25 difficulty calibration (bot, the Emberling, seeds 1-40)", () => {
  for (const setting of ["Easy", "Normal", "Hard"] as const) {
    for (const build of ["none", "mid"] as const) {
      const key = `${setting}/${build}`;
      const range = BOUNDS[key];
      it(
        range === undefined
          ? `${key}: plays seeds 1-40 for R-11.25's order`
          : `${key}: wins ${range.min} to ${range.max} of 40 (R-11.25)`,
        { timeout: SETTING_TIMEOUT_MS },
        () => {
          const w = wins(victories(setting, build));
          if (range === undefined) return;
          expect.soft(w, `${key} victories of 40`).toBeGreaterThanOrEqual(range.min);
          expect.soft(w, `${key} victories of 40`).toBeLessThanOrEqual(range.max);
        },
      );
    }
  }

  it("Easy ≥ Normal ≥ Hard for each build, seed set against the same seed set (R-11.25)", () => {
    for (const build of ["none", "mid"] as const) {
      const easy = runs.get(`Easy/${build}`);
      const normal = runs.get(`Normal/${build}`);
      const hard = runs.get(`Hard/${build}`);
      expect(easy && normal && hard, `the ${build} runs were played`).toBeTruthy();
      expect.soft(wins(easy!), `Easy ≥ Normal, ${build}`).toBeGreaterThanOrEqual(wins(normal!));
      expect.soft(wins(normal!), `Normal ≥ Hard, ${build}`).toBeGreaterThanOrEqual(wins(hard!));
    }
  });

  for (const challenge of ["brutal", "swarm"] as const) {
    const range = dropBounds(challenge);
    it(
      `${challenge} cuts the Normal mid build's wins by ${range.min} to ${range.max} of 40, paired by seed (R-11.25 CHALLENGE_WIN_DROP_MIN)`,
      { timeout: CHALLENGE_TIMEOUT_MS },
      () => {
        const base = victories("Normal", "mid");
        const withIt = victories("Normal", "mid", challenge);
        let winToLoss = 0;
        let lossToWin = 0;
        for (let i = 0; i < N; i += 1) {
          if (base[i] && !withIt[i]) winToLoss += 1;
          if (!base[i] && withIt[i]) lossToWin += 1;
        }
        const drop = winToLoss - lossToWin;
        console.log(`${challenge} drop ${drop} (win→loss ${winToLoss}, loss→win ${lossToWin})`);
        expect.soft(drop, `${challenge} paired drop of 40`).toBeGreaterThanOrEqual(range.min);
        expect.soft(drop, `${challenge} paired drop of 40`).toBeLessThanOrEqual(range.max);
      },
    );
  }
});
