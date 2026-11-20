// R-33.15: the aim-assist verdict. Run on demand (it is long, about an hour of simulation):
//
//   pnpm run measure:aim
//
// It plays PAD_ASSIST_MEASURE_SEEDS paired seeds (mouse-like and pad-like look noise on the
// same seed), prints one row per seed, the mean gap, its standard error, the 95% paired
// t-interval and the verdict, and writes artifacts/gamepad-p1/AIM-MEASUREMENT.md. It is not in
// the default suite; `tests/headless/aim-assist-gap.test.ts` smoke-tests the same harness.
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, it } from "vitest";
import {
  PAD_ASSIST_MEASURE_SEEDS,
  PAD_ASSIST_TRIGGER_GAP_PCT,
  PAD_LOOK_RATE_RAD_S,
} from "@/services/input";
import { runAimTrial, type AimTrial } from "../harness/aim-noise-bot";
import { gapVerdict, pairedInterval, seedGapPct } from "../harness/paired-gap";

const TICKS = 12000;
const perMin = (t: AimTrial): number => t.fires / t.minutes;

describe("R-33.15 aim measurement over the paired seeds", () => {
  it("prints the per-seed rows, the interval and the verdict", () => {
    const rows: string[] = [];
    const gaps: number[] = [];
    for (let seed = 1; seed <= PAD_ASSIST_MEASURE_SEEDS; seed += 1) {
      const mouse = runAimTrial(seed, "mouse", TICKS);
      const pad = runAimTrial(seed, "pad", TICKS);
      const gap = seedGapPct(perMin(mouse), perMin(pad));
      gaps.push(gap);
      rows.push(
        `| ${seed} | ${mouse.fires} | ${perMin(mouse).toFixed(1)} | ${pad.fires} | ${perMin(pad).toFixed(1)} | ${gap.toFixed(2)} |`,
      );
      console.log(rows[rows.length - 1]);
    }
    const ci = pairedInterval(gaps);
    const verdict = gapVerdict(ci, PAD_ASSIST_TRIGGER_GAP_PCT);
    const report = [
      "# Aim measurement (gamepad design §3.2, R-33.15)",
      "",
      `Warrior (\`thornback\`), classic, Normal, ${TICKS} ticks per seed, paired seeds 1 to ${PAD_ASSIST_MEASURE_SEEDS}. Gap = (mouse - pad) / mouse fires per minute, per seed, in percent.`,
      `Pad turn limit ${PAD_LOOK_RATE_RAD_S} rad/s (R-33.4).`,
      "",
      "| seed | mouse fires | mouse fires/min | pad fires | pad fires/min | gap % |",
      "|---|---|---|---|---|---|",
      ...rows,
      "",
      `- n = ${ci.n}; mean gap ${ci.mean.toFixed(3)}%; standard error ${ci.se.toFixed(3)}%.`,
      `- 95% paired t-interval: [${ci.lower.toFixed(3)}%, ${ci.upper.toFixed(3)}%].`,
      `- Line: \`PAD_ASSIST_TRIGGER_GAP_PCT\` = ${PAD_ASSIST_TRIGGER_GAP_PCT}%. P3 builds assist iff the lower bound exceeds it.`,
      `- **Verdict: ${verdict}.**`,
      "",
    ].join("\n");
    mkdirSync("artifacts/gamepad-p1", { recursive: true });
    writeFileSync("artifacts/gamepad-p1/AIM-MEASUREMENT.md", report);
    console.log(report);
  }, 14_400_000);
});
