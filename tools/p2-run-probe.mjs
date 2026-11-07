// P2 whole-run probe: drives the play bot through a Classic or Survival run and prints the
// measured trace (D, HP, level and kills at each stage gate; the end tick and outcome).
//
//   node tools/p2-run-probe.mjs [--mode classic|survival] [--seed N] [--ticks N] [--difficulty Easy] [--json]
//
// Loaded through Vite's SSR loader so `@/` and TypeScript resolve as they do in the tests.
// Set PROBE_TRACE=1 for a progress line every 600 ticks on stderr.

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const out = { mode: "classic", seed: 1, ticks: 120000, difficulty: "Easy", json: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--mode") out.mode = String(argv[++i]);
    else if (a === "--seed") out.seed = Number(argv[++i]);
    else if (a === "--ticks") out.ticks = Number(argv[++i]);
    else if (a === "--difficulty") out.difficulty = String(argv[++i]);
    else throw new Error(`p2-run-probe: unknown argument ${a}`);
  }
  return out;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const server = await createServer({
    root: REPO,
    configFile: resolve(REPO, "vite.config.ts"),
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const { createRunSim, loadRunContent } = await server.ssrLoadModule(
      "/src/app/run/create-run-sim.ts",
    );
    const { stepSimulation } = await server.ssrLoadModule("/src/sim/index.ts");
    const { PlayBot, driveRun } = await server.ssrLoadModule("/tests/harness/play-bot.ts");
    const sim = createRunSim({
      runSeed: args.seed,
      mode: args.mode,
      creatureId: "emberling",
      difficulty: args.difficulty,
    });
    const bot = new PlayBot(sim, loadRunContent(), args.difficulty.toLowerCase());
    const out = driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), {
      maxTicks: args.ticks,
      onTick: (s) => {
        if (process.env.PROBE_TRACE && s.world.tick % 600 === 0) {
          const hp = bot.playerHealth();
          console.error(
            s.world.tick,
            `R${s.world.stage.regionIndex}`,
            s.world.stage.state,
            `w${s.world.stage.waveIndex}`,
            s.world.run.phase,
            `lvl ${s.world.progression.level}`,
            `hp ${hp?.health.toFixed(0)}/${hp?.maxHealth.toFixed(0)}`,
            `boss ${bot.bossCount()}`,
            `D ${bot.currentD().toFixed(2)}`,
          );
        }
        if (process.env.PROBE_BOSS && s.world.tick % 60 === 0 && bot.bossCount() > 0) {
          const hp = bot.playerHealth();
          const b = bot.bossPosition() ?? { x: NaN, z: NaN };
          const bs = s.world.stores.byName.get("Boss");
          let row = null;
          for (const sl of bs.slots()) row = bs.get(sl);
          console.error(
            s.world.tick,
            `hp ${hp?.health.toFixed(0)}`,
            `dist ${Math.hypot(b.x - s.world.progression.playerX, b.z - s.world.progression.playerZ).toFixed(1)}`,
            row?.state,
            `ph${row?.phaseIndex}`,
            `bhp ${row?.health.toFixed(0)}/${row?.maxHealth.toFixed(0)}`,
            row?.currentMoveId,
            row?.movePhase,
            `lvl ${s.world.progression.level}`,
          );
        }
        return false;
      },
    });
    const result = sim.terminationScratch.result;
    const report = {
      ticks: out.ticks,
      ended: out.ended,
      outcome: result?.outcome ?? null,
      stats: bot.stats,
      result,
    };
    console.log(JSON.stringify(report, null, args.json ? 2 : 0));
  } finally {
    await server.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
