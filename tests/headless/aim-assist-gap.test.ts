// R-33.15 / gamepad design §3.2: directional casts per minute (fires/min) for a mouse-like and
// a pad-like look device over the same seeds. The test reports the pad's shortfall against
// PAD_ASSIST_TRIGGER_GAP_PCT; it does not assert the gap is small. Aim assist is not built.
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAD_ASSIST_TRIGGER_GAP_PCT, PAD_LOOK_RATE_RAD_S } from "@/services/input";
import { aggregate, runAimTrial, type AimModel, type AimTrial } from "../harness/aim-noise-bot";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const TICKS = 12000;
const MIN_FIRES = 20;

function play(model: AimModel): AimTrial[] {
  return SEEDS.map((seed) => runAimTrial(seed, model, TICKS));
}

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;
const perMin = (t: AimTrial): string => (t.fires / t.minutes).toFixed(1);

describe("R-33.15 aim measurement: directional casts per minute, pad against mouse", () => {
  it("R-33.15 reports both rates over the same seeds, deterministically, and writes the report", () => {
    const mouse = play("mouse");
    const pad = play("pad");
    const again = play("pad");
    expect(again, "the same seeds give identical numbers").toEqual(pad);

    const m = aggregate(mouse);
    const p = aggregate(pad);
    expect(m.fires, "mouse run has enough directional casts").toBeGreaterThanOrEqual(MIN_FIRES);
    expect(p.fires, "pad run has enough directional casts").toBeGreaterThanOrEqual(MIN_FIRES);

    // The gap is the pad's shortfall as a share of the mouse's rate; a pad that casts more is a
    // negative gap.
    const gapPct = ((m.firesPerMin - p.firesPerMin) / m.firesPerMin) * 100;
    const verdict = gapPct > PAD_ASSIST_TRIGGER_GAP_PCT;
    const rows = SEEDS.map((seed, i) => {
      const a = mouse[i]!;
      const b = pad[i]!;
      return `| ${seed} | ${a.fires} | ${perMin(a)} | ${b.fires} | ${perMin(b)} |`;
    });
    const report = [
      "# Aim measurement (gamepad design §3.2, R-33.15)",
      "",
      "Directional casts per minute (fires/min), mouse-like against pad-like look noise, same seeds.",
      `Class: Warrior (\`thornback\`, \`cleave\`), classic, Normal, ${TICKS} ticks per seed, seeds ${SEEDS.join(", ")}.`,
      "",
      "| seed | mouse fires | mouse fires/min | pad fires | pad fires/min |",
      "|---|---|---|---|---|",
      ...rows,
      `| all | ${m.fires} | ${m.firesPerMin.toFixed(1)} | ${p.fires} | ${p.firesPerMin.toFixed(1)} |`,
      "",
      `- Mouse ${m.firesPerMin.toFixed(1)} fires/min, pad ${p.firesPerMin.toFixed(1)} fires/min; the pad is ${gapPct.toFixed(1)}% below the mouse (negative means above).`,
      `- Trigger: \`PAD_ASSIST_TRIGGER_GAP_PCT\` = ${PAD_ASSIST_TRIGGER_GAP_PCT} percent.`,
      `- **Verdict:** the pad is ${verdict ? "MORE" : "NOT more"} than ${PAD_ASSIST_TRIGGER_GAP_PCT}% below the mouse, so P3 ${verdict ? "builds" : "does not build"} the aim assist of design §3.3.`,
      `- Diagnostic (not the trigger): cone-miss share per attempt, mouse ${pct(m.share)}, pad ${pct(p.share)}; per ready tick, mouse ${pct(m.tickShare)}, pad ${pct(p.tickShare)}.`,
      "",
      "Command: `pnpm exec vitest run tests/headless/aim-assist-gap.test.ts --maxWorkers=1`",
      "",
      "## Model and limits",
      "",
      "- The shipped `PlayBot` supplies movement and buttons; `tests/harness/aim-noise-bot.ts` replaces only `aimYaw`, steering at the nearest demon after a 10-tick reaction delay.",
      `- Mouse model: closes 0.3 of the yaw error per tick, plus 0.02 rad of jitter per tick.`,
      `- Pad model: stick = 2.0 per radian of error plus 0.03 tremor, shaped by the R-33.3 deadzone and curve, turning at most ${PAD_LOOK_RATE_RAD_S} rad/s (R-33.4).`,
      "- The noise is modelled, not recorded from people; a real player aims ahead of a moving demon and may do better or worse. The rate gap measures the pad's slower turn and deadzone against this model only.",
      "- The sim waits rather than casting at nothing, so a share of casts that find no target is degenerate; the count of casts the sim actually makes is the measure. A fire is a directional ability's cooldown starting.",
      "",
    ].join("\n");
    mkdirSync("artifacts/gamepad-p1", { recursive: true });
    writeFileSync("artifacts/gamepad-p1/AIM-MEASUREMENT.md", report);
    console.log(report);
  }, 600_000);

  it("R-33.15 vacuity control: a bot that turns its back on the crowd casts far less", () => {
    const away = aggregate(SEEDS.slice(0, 4).map((seed) => runAimTrial(seed, "away", TICKS)));
    const mouse = aggregate(SEEDS.slice(0, 4).map((seed) => runAimTrial(seed, "mouse", TICKS)));
    expect(mouse.firesPerMin).toBeGreaterThan(0);
    expect(away.firesPerMin, "turning away casts far less than aiming").toBeLessThan(
      mouse.firesPerMin * 0.5,
    );
  }, 600_000);
});
