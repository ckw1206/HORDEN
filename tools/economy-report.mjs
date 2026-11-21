// Economy pacing report: prints the Essence-per-run distribution and the pacing verdict
// that `tests/headless/economy-pacing.test.ts` writes to `artifacts/playtest/P3-economy.json`.
//
//   node tools/economy-report.mjs [--run] [--seeds 10]
//
// With `--run` (or when the JSON does not exist) the test is run first, headless, through
// vitest; `--seeds` sets `ECONOMY_SEEDS`. The report applies no threshold; the test asserts
// R-22.22's band, so `--run` stops with its failure when a class falls outside it.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = resolve(REPO, "artifacts/playtest/P3-economy.json");

function parseArgs(argv) {
  const out = { run: false, seeds: undefined };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--run") out.run = true;
    else if (a === "--seeds") out.seeds = String(Number(argv[++i]));
    else throw new Error(`economy-report: unknown argument ${a}`);
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
if (args.run || !existsSync(OUT)) {
  const env = { ...process.env, ...(args.seeds === undefined ? {} : { ECONOMY_SEEDS: args.seeds }) };
  const r = spawnSync("npx", ["vitest", "run", "tests/headless/economy-pacing.test.ts"], {
    cwd: REPO,
    env,
    stdio: "inherit",
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const report = JSON.parse(readFileSync(OUT, "utf8"));
const fmt = (n) => (n === null || n === undefined ? "-" : Number.isInteger(n) ? String(n) : n.toFixed(1));
const rows = [["scenario", "n", "p10", "median", "p90", "deaths", "runs to 1st buy (median)", "(p10)"]];
for (const [name, d] of Object.entries(report.distribution)) {
  rows.push([
    name,
    fmt(d.n),
    fmt(d.p10),
    fmt(d.median),
    fmt(d.p90),
    fmt(d.deaths),
    fmt(d.runsToFirstPurchaseAtMedian),
    fmt(d.runsToFirstPurchaseAtP10),
  ]);
}
const widths = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)));
for (const r of rows) console.log(r.map((v, c) => v.padEnd(widths[c])).join("  "));
console.log("");
console.log(`target: ${report.verdict.target}`);
console.log(`first tree point price (R-22.14): ${report.verdict.cheapestPrice}`);
console.log(
  `bot to region-1 end or death: median ${fmt(report.verdict.botRegion1EndOrDeathMedian)} -> ${
    report.verdict.botRegion1EndOrDeathHolds ? "HOLDS" : "DOES NOT HOLD"
  }`,
);
console.log(
  `bot early quit: median ${fmt(report.verdict.botEarlyQuitMedian)} (min ${fmt(report.verdict.botEarlyQuitMin)}) -> ${
    report.verdict.botEarlyQuitHolds ? "HOLDS" : "DOES NOT HOLD"
  }`,
);
if (report.gold !== undefined) {
  const g = report.gold;
  console.log("");
  console.log(`gold target: ${g.target}`);
  console.log(
    `classic full bot: median ${fmt(g.classicFullGoldMedian)} gold per victory (p90 ${fmt(g.classicFullGoldP90)}, ${fmt(g.classicFullVictories)} victories of ${fmt(g.classicFullAttempts)} runs); ` +
      `one Ultimate to +10 costs ${fmt(g.ultimateMaxGold)} -> ${fmt(g.runsToMaxAtMedian)} runs -> ${g.runsToMaxInBand ? "IN BAND" : "OUT OF BAND"}`,
  );
}
if (report.tree !== undefined) {
  const t = report.tree;
  console.log("");
  console.log(`tree target: ${t.target}`);
  for (const c of t.byClass) {
    console.log(
      `${c.classId}: lowest-cost order found ${fmt(c.capCost)} Essence to the cap / ${fmt(t.classicFullEssenceMedian)} per full clear -> ` +
        `${fmt(c.runsToCap)} runs -> ${c.inBand ? "IN BAND" : "OUT OF BAND"}`,
    );
  }
}
console.log(
  `idle to death: median ${fmt(report.verdict.idleToDeathMedian)} (min ${fmt(report.verdict.idleToDeathMin)}) -> ${
    report.verdict.idleToDeathHolds ? "HOLDS" : "DOES NOT HOLD"
  }`,
);
