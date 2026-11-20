// R-33.15 / gamepad design §3.2: the share of directional casts that find no target, for a
// mouse-like and a pad-like look device over the same seeds. The test reports the gap against
// PAD_ASSIST_TRIGGER_GAP_PP; it does not assert the gap is small. Aim assist is not built.
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PAD_ASSIST_TRIGGER_GAP_PP, PAD_LOOK_RATE_RAD_S } from "@/services/input";
import { aggregate, runAimTrial, type AimModel, type AimTrial } from "../harness/aim-noise-bot";

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const TICKS = 12000;
const MIN_ATTEMPTS = 40;

function play(model: AimModel): AimTrial[] {
  return SEEDS.map((seed) => runAimTrial(seed, model, TICKS));
}

const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

describe("R-33.15 aim measurement: directional casts that find no target, pad against mouse", () => {
  it("R-33.15 reports both shares over the same seeds, deterministically, and writes the report", () => {
    const mouse = play("mouse");
    const pad = play("pad");
    const again = play("pad");
    expect(again, "the same seeds give identical numbers").toEqual(pad);

    const m = aggregate(mouse);
    const p = aggregate(pad);
    expect(m.attempts, "mouse run has enough directional attempts").toBeGreaterThanOrEqual(
      MIN_ATTEMPTS,
    );
    expect(p.attempts, "pad run has enough directional attempts").toBeGreaterThanOrEqual(
      MIN_ATTEMPTS,
    );
    for (const t of [...mouse, ...pad]) {
      expect(t.misses).toBeLessThanOrEqual(t.attempts);
    }
    // The cone test must predict the sim's own casts (a read-only cross-check): the casts the
    // sim made are close to the attempts whose cone held a demon.
    const hits = m.attempts - m.misses + (p.attempts - p.misses);
    const fires = [...mouse, ...pad].reduce((n, t) => n + t.fires, 0);
    expect(fires / hits, "sim casts per cone-found attempt").toBeGreaterThan(0.5);
    expect(fires / hits, "sim casts per cone-found attempt").toBeLessThan(1.5);

    const gapPp = (p.share - m.share) * 100;
    const verdict = gapPp > PAD_ASSIST_TRIGGER_GAP_PP;
    const tickGapPp = (p.tickShare - m.tickShare) * 100;
    const rows = SEEDS.map((seed, i) => {
      const a = mouse[i]!;
      const b = pad[i]!;
      return `| ${seed} | ${a.attempts} | ${a.misses} | ${pct(a.attempts === 0 ? 0 : a.misses / a.attempts)} | ${b.attempts} | ${b.misses} | ${pct(b.attempts === 0 ? 0 : b.misses / b.attempts)} |`;
    });
    const report = [
      "# Aim measurement (gamepad design §3.2, R-33.15)",
      "",
      "Share of `directional` casts that find no target, mouse-like against pad-like look noise, same seeds.",
      `Class: Warrior (\`thornback\`, \`cleave\`), classic, Normal, ${TICKS} ticks per seed, seeds ${SEEDS.join(", ")}.`,
      "",
      "| seed | mouse attempts | mouse misses | mouse miss share | pad attempts | pad misses | pad miss share |",
      "|---|---|---|---|---|---|---|",
      ...rows,
      `| all | ${m.attempts} | ${m.misses} | ${pct(m.share)} | ${p.attempts} | ${p.misses} | ${pct(p.share)} |`,
      "",
      `- Attempt-level miss share: mouse ${pct(m.share)}, pad ${pct(p.share)}; gap ${gapPp.toFixed(1)} percentage points (pad minus mouse).`,
      `- Tick-weighted miss share (ready ticks with a demon in reach and an empty cone): mouse ${pct(m.tickShare)}, pad ${pct(p.tickShare)}; gap ${((p.tickShare - m.tickShare) * 100).toFixed(1)} points.`,
      `- Trigger: \`PAD_ASSIST_TRIGGER_GAP_PP\` = ${PAD_ASSIST_TRIGGER_GAP_PP} percentage points.`,
      `- **Verdict (attempt-level, the design's measure):** the pad is ${verdict ? "MORE" : "NOT more"} than ${PAD_ASSIST_TRIGGER_GAP_PP} points worse than the mouse (${gapPp.toFixed(1)} points), so P3 ${verdict ? "builds" : "does not build"} the aim assist of design §3.3.`,
      `- Caveat: the tick-weighted gap is ${tickGapPp.toFixed(1)} points, which is ${tickGapPp > PAD_ASSIST_TRIGGER_GAP_PP ? "MORE" : "NOT more"} than the trigger. The pad's first look misses no more often, but when it does miss it takes longer to bring a demon into the cone. The owner may weigh that when ruling on P3.`,
      "",
      "Command: `pnpm exec vitest run tests/headless/aim-assist-gap.test.ts --maxWorkers=1`",
      "",
      "## Model and limits",
      "",
      "- The shipped `PlayBot` supplies movement and buttons; `tests/harness/aim-noise-bot.ts` replaces only `aimYaw`, steering at the nearest demon after a 10-tick reaction delay.",
      `- Mouse model: closes 0.3 of the yaw error per tick, plus 0.02 rad of jitter per tick.`,
      `- Pad model: stick = 2.0 per radian of error plus 0.03 tremor, shaped by the R-33.3 deadzone and curve, turning at most ${PAD_LOOK_RATE_RAD_S} rad/s (R-33.4).`,
      "- The noise is modelled, not recorded from people; a real player aims ahead of a moving demon and may do better or worse. The gap measures the pad's slower turn and deadzone against this model only.",
      "- An attempt opens when a ready directional ability first has a demon in reach and is a miss when the 45° cone holds no demon at that moment. The cone test is the resolver's arithmetic, read-only, and is cross-checked against the number of casts the sim made.",
      "",
    ].join("\n");
    mkdirSync("artifacts/gamepad-p1", { recursive: true });
    writeFileSync("artifacts/gamepad-p1/AIM-MEASUREMENT.md", report);
    console.log(report);
  }, 600_000);

  it("R-33.15 vacuity control: a bot that turns its back on the crowd misses most casts", () => {
    const away = aggregate(SEEDS.slice(0, 4).map((seed) => runAimTrial(seed, "away", TICKS)));
    expect(away.attempts).toBeGreaterThanOrEqual(MIN_ATTEMPTS / 2);
    expect(away.share).toBeGreaterThan(0.7);
  }, 600_000);
});
