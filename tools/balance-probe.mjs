// Balance probe: headless seeded Classic runs on real content, for an idle player and for a
// kiting bot, reporting time-to-death, round reached, first level-up offer time, kills and
// kills per second (no per-hit damage event is emitted, so kills/s stands in for output).
//
//   node tools/balance-probe.mjs [--seeds 10] [--ticks 18000] [--stop-round 5] [--mode idle|kite] [--difficulty Normal] [--json]
//
// `--mode bot` plays whole Classic runs with the P2 gate's play bot (`tests/harness/play-bot.ts`
// `driveRun`, up to 100,000 ticks unless `--ticks`) and reports, per seed and in aggregate, the
// outcome, whether the run reached the final boss, `D` at each boss start and the share of ticks
// where `D` is clamped at `DIFFICULTY_MAX` (R-11.5, R-11.26):
//
//   node tools/balance-probe.mjs --mode bot [--seeds 80] [--difficulty Normal] [--build none|mid] [--creature emberling] [--challenge <id>] [--json]
//
// `--build mid` starts each run with `tests/harness/mid-build.ts`'s tree points and gear for the
// creature's class; `--build none` (the default) with neither.
//
// The sim is loaded through Vite's SSR loader so the `@/` alias and TypeScript resolve exactly as
// they do in the tests. The probe only presses keys: it reads positions and writes an
// `InputFrame`, never sim state. Level-up and round-choice screens are answered with Skip so a
// run's combat stays the starting kit's. Seeds are 1..N; two runs of one seed are identical.

import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parseArgs(argv) {
  const out = {
    seeds: 10,
    ticks: null,
    stopRound: 5,
    difficulty: "Normal",
    json: false,
    modes: ["idle", "kite"],
    build: "none",
    creature: "emberling",
    challenge: undefined,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--seeds") out.seeds = Number(argv[++i]);
    else if (a === "--ticks") out.ticks = Number(argv[++i]);
    else if (a === "--stop-round") out.stopRound = Number(argv[++i]);
    else if (a === "--mode") out.modes = [String(argv[++i])];
    else if (a === "--difficulty") out.difficulty = String(argv[++i]);
    else if (a === "--build") out.build = String(argv[++i]);
    else if (a === "--creature") out.creature = String(argv[++i]);
    else if (a === "--challenge") out.challenge = String(argv[++i]);
    else throw new Error(`balance-probe: unknown argument ${a}`);
  }
  if (out.build !== "none" && out.build !== "mid") {
    throw new Error(`balance-probe: --build must be none or mid, not ${out.build}`);
  }
  return out;
}

/** Bot mode's tick cap: the P2 Classic gate's. */
const BOT_MAX_TICKS = 100_000;

/** Demons within this distance push the kiting bot, metres. */
const THREAT_RADIUS_M = 6;
/** With nothing close, the bot collects an XP orb inside this distance, metres. */
const ORB_SEEK_M = 8;
/** With nothing close and no orb, it closes on the nearest demon until it is this near, metres. */
const ENGAGE_M = 1e9;
/** Inside this fraction of the arena half extent the walls exert nothing. */
const WALL_FREE_FRACTION = 0.6;
const HALF_EXTENT_M = 70;

/** The P1.5 gate driver's flee direction: inverse-square push from every near demon. */
function fleeVector(player, enemies) {
  let x = 0;
  let z = 0;
  for (const e of enemies) {
    const dx = player.x - e.x;
    const dz = player.z - e.z;
    const d2 = Math.max(dx * dx + dz * dz, 0.25);
    if (d2 > THREAT_RADIUS_M * THREAT_RADIUS_M) continue;
    x += dx / d2;
    z += dz / d2;
  }
  const reach = Math.max(Math.abs(player.x), Math.abs(player.z));
  const free = HALF_EXTENT_M * WALL_FREE_FRACTION;
  if (reach > free) {
    const pull = (reach - free) / (HALF_EXTENT_M - free);
    const length = Math.hypot(player.x, player.z);
    x -= (player.x / length) * pull * 2;
    z -= (player.z / length) * pull * 2;
  }
  return Math.hypot(x, z) < 1e-6 ? null : { x, z };
}

/** Nothing threatens: walk to the nearest orb, else toward the nearest demon until in range. */
function approachVector(player, orbs, enemies) {
  const nearest = (list) => {
    let best = null;
    let bestD = Infinity;
    for (const p of list) {
      const d = Math.hypot(p.x - player.x, p.z - player.z);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return { best, bestD };
  };
  const orb = nearest(orbs);
  if (orb.best !== null && orb.bestD <= ORB_SEEK_M && orb.bestD > 0.3) {
    return { x: orb.best.x - player.x, z: orb.best.z - player.z };
  }
  const enemy = nearest(enemies);
  if (enemy.best !== null && enemy.bestD > ENGAGE_M) {
    return { x: enemy.best.x - player.x, z: enemy.best.z - player.z };
  }
  return null;
}

const median = (xs) => {
  const s = xs.filter((v) => v !== null).sort((a, b) => a - b);
  return s.length === 0 ? null : s[Math.floor(s.length / 2)];
};

/**
 * `--mode bot`: whole Classic runs played by the gate's bot. A boss start is a tick on which the
 * bot sees a boss and saw none on the tick before; it is labelled with its region. `rawD` is
 * R-11.5's product before the clamp, so `D` is clamped at the maximum where `rawD ≥ DIFFICULTY_MAX`.
 */
async function runBotMode(server, args) {
  const { createRunSim, loadRunContent } = await server.ssrLoadModule("/src/app/run/create-run-sim.ts");
  const { stepSimulation } = await server.ssrLoadModule("/src/sim/index.ts");
  const spawn = await server.ssrLoadModule("/src/sim/spawn/index.ts");
  const { DIFFICULTY_MAX, DIFFICULTY_MIN, SPAWN_RAMP_TIME_S } = await server.ssrLoadModule(
    "/src/content/balance/index.ts",
  );
  const { CHARACTER_DEFS } = await server.ssrLoadModule("/src/content/creatures/index.ts");
  const { PlayBot, driveRun } = await server.ssrLoadModule("/tests/harness/play-bot.ts");
  const { midBuild } = await server.ssrLoadModule("/tests/harness/mid-build.ts");

  const setting = args.difficulty.toLowerCase();
  const classId = CHARACTER_DEFS.find((c) => c.id === args.creature)?.classId;
  if (classId === undefined) throw new Error(`balance-probe: unknown creature ${args.creature}`);
  const build = args.build === "mid" ? midBuild(classId) : null;
  const content = loadRunContent();

  // R-11.5's factors from `sim/spawn`, multiplied without the clamp. Each tick checks that the
  // clamped product equals `difficulty()`, so this cannot drift from the one declaration of `D`.
  const rawD = (w) =>
    (1 + w.run.runTimeS / SPAWN_RAMP_TIME_S) *
    spawn.regionMult(w.stage.regionIndex) *
    spawn.roundMult(spawn.roundWaveOf(w.budget.mode, w.stage.state, w.stage.waveIndex)) *
    spawn.levelMult(w.progression.level) *
    spawn.settingMult(setting);

  const runOne = (seed) => {
    const sim = createRunSim(
      {
        runSeed: seed,
        mode: "classic",
        creatureId: args.creature,
        difficulty: args.difficulty,
        ...(args.challenge === undefined ? {} : { challengeId: args.challenge }),
      },
      content,
      undefined,
      build === null ? {} : { allocatedNodes: build.allocatedNodes, equippedGear: build.equippedGear },
    );
    const bot = new PlayBot(sim, content, setting);
    const w = sim.world;
    const bossStarts = [];
    let bossesBefore = 0;
    let clampedTicks = 0;
    let finalBoss = false;
    const out = driveRun(sim, bot, (f) => stepSimulation(sim, 1, f), {
      maxTicks: args.ticks ?? BOT_MAX_TICKS,
      onTick: () => {
        const raw = rawD(w);
        const d = bot.currentD();
        if (Math.min(Math.max(raw, DIFFICULTY_MIN), DIFFICULTY_MAX) !== d) {
          throw new Error(`balance-probe: raw D ${raw} disagrees with difficulty() ${d} at tick ${w.tick}`);
        }
        if (raw >= DIFFICULTY_MAX) clampedTicks += 1;
        const bosses = bot.bossCount();
        if (bosses > 0 && bossesBefore === 0) {
          bossStarts.push({ region: w.stage.regionIndex, d, rawD: raw });
        }
        bossesBefore = bosses;
        if (w.stage.regionIndex === 3 && w.stage.state === "GATE_ENCOUNTER" && bosses > 0) finalBoss = true;
        return false;
      },
    });
    const result = sim.terminationScratch.result;
    return {
      seed,
      outcome: out.ended ? (result?.outcome ?? w.run.phase) : "cap",
      reachedFinalBoss: finalBoss,
      ticks: w.tick,
      regionIndex: w.stage.regionIndex,
      bossStarts,
      clampedShare: clampedTicks / Math.max(out.ticks, 1),
    };
  };

  const rows = [];
  for (let s = 1; s <= args.seeds; s += 1) rows.push(runOne(s));
  const label = `${args.difficulty}, build ${args.build}, ${args.creature}, challenge ${args.challenge ?? "none"}, seeds 1-${args.seeds}`;
  if (args.json) {
    console.log(JSON.stringify({ label, rows }, null, 2));
    return;
  }
  console.log(`== bot (${label}) ==`);
  for (const r of rows) {
    const starts = r.bossStarts.map((b) => `r${b.region}:${b.d.toFixed(3)}/${b.rawD.toFixed(3)}`).join(" ");
    console.log(
      `seed ${String(r.seed).padStart(3)}  ${r.outcome.padEnd(11)} finalBoss ${String(r.reachedFinalBoss).padEnd(5)} ticks ${String(r.ticks).padStart(6)} region ${r.regionIndex}  clamped ${r.clampedShare.toFixed(3)}  bossD(D/raw) ${starts}`,
    );
  }
  const wins = rows.filter((r) => r.outcome === "victory").length;
  const reach = rows.filter((r) => r.reachedFinalBoss).length;
  console.log(`victories ${wins}/${rows.length} (${(wins / rows.length).toFixed(3)})`);
  console.log(`reached final boss ${reach}/${rows.length} (${(reach / rows.length).toFixed(3)})`);
  const regions = [...new Set(rows.flatMap((r) => r.bossStarts.map((b) => b.region)))].sort((a, b) => a - b);
  for (const region of regions) {
    const firsts = rows.map((r) => r.bossStarts.find((b) => b.region === region)).filter((b) => b !== undefined);
    console.log(
      `boss start, region ${region}: ${firsts.length} runs, median D ${median(firsts.map((b) => b.d)).toFixed(3)}, median raw D ${median(firsts.map((b) => b.rawD)).toFixed(3)}`,
    );
  }
  const shares = rows.map((r) => r.clampedShare);
  console.log(
    `clamped-tick share: median ${median(shares).toFixed(3)}, mean ${(shares.reduce((a, b) => a + b, 0) / shares.length).toFixed(3)}`,
  );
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
    // A run always resolves through the physics engine's mover (D-529), as in every headless
    // test file (`tests/setup/physics.ts`); without it enemies move by the stock slide.
    const { initPhysics } = await server.ssrLoadModule("/src/sim/physics/index.ts");
    await initPhysics();
    if (args.modes.length === 1 && args.modes[0] === "bot") {
      await runBotMode(server, args);
      return;
    }
    const { createRunSim } = await server.ssrLoadModule("/src/app/run/create-run-sim.ts");
    const { stepSimulation } = await server.ssrLoadModule("/src/sim/index.ts");
    const { deliverLevelUpSelection } = await server.ssrLoadModule("/src/sim/progression/index.ts");
    const { TICKS_PER_SECOND } = await server.ssrLoadModule("/src/core/time/index.ts");

    const runOne = (seed, mode) => {
      const events = [];
      const sim = createRunSim(
        { runSeed: seed, mode: "classic", creatureId: args.creature, difficulty: args.difficulty },
        undefined,
        { emit: (e) => events.push(e) },
      );
      const w = sim.world;
      const enemies = w.stores.byName.get("Enemy");
      const transforms = w.stores.byName.get("Transform");
      let firstOfferTick = null;
      let deathTick = null;
      const skip = { kind: "skip" };
      let seq = 0;
      for (let t = 0; t < (args.ticks ?? 18000); t += 1) {
        let move = { x: 0, y: 0 };
        if (mode === "kite") {
          const here = { x: w.progression.playerX, z: w.progression.playerZ };
          const near = [];
          for (const slot of enemies.slots()) {
            if ((enemies.get(slot)?.faction ?? 0) !== 0) continue;
            const p = transforms.positionOf(slot);
            if (p !== undefined) near.push({ x: p.x, z: p.z });
          }
          let v = fleeVector(here, near);
          if (v === null) v = approachVector(here, w.progression.orbs, near);
          if (v !== null) {
            const len = Math.hypot(v.x, v.z);
            move = { x: v.x / len, y: v.z / len };
          }
        }
        if (process.env.PROBE_TRACE && t % 300 === 0) console.error(t, "lvl", w.progression.level, "xp", w.progression.xpTotal, "orbs", w.progression.orbs.length, "at", w.progression.playerX.toFixed(0), w.progression.playerZ.toFixed(0), "phase", w.run.phase, "ls", w.progression.levelUpState);
        seq += 1;
        stepSimulation(sim, 1, { move, aimYaw: 0, aimPitch: 0, buttons: 0, pressed: 0, seq });
        for (const e of events) {
          if (e.kind === "LevelUpOffered" && firstOfferTick === null) firstOfferTick = e.tick;
        }
        events.length = 0;
        if (w.progression.levelUpState === "LU_PRESENT") deliverLevelUpSelection(w.progression, skip);
        if (w.round.roundIndex >= args.stopRound) break;
        if (w.run.phase === "RUN_RESULTS") {
          deathTick = w.tick;
          break;
        }
      }
      const kills = Object.values(w.progression.killsByTier).reduce((a, b) => a + b, 0);
      const end = deathTick ?? w.tick;
      return {
        seed,
        died: deathTick !== null,
        seconds: end / TICKS_PER_SECOND,
        round: w.round.roundIndex,
        firstOfferS: firstOfferTick === null ? null : firstOfferTick / TICKS_PER_SECOND,
        kills,
        level: w.progression.level,
        kps: kills / (end / TICKS_PER_SECOND),
      };
    };

    const report = {};
    for (const mode of args.modes) {
      const rows = [];
      for (let s = 1; s <= args.seeds; s += 1) rows.push(runOne(s, mode));
      report[mode] = rows;
    }
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    for (const mode of args.modes) {
      console.log(`\n== ${mode} (${args.difficulty}, ${args.seeds} seeds) ==`);
      console.log("seed  died  time_s  round  firstOffer_s  kills  level    kps");
      for (const r of report[mode]) {
        console.log(
          `${String(r.seed).padStart(4)}  ${String(r.died).padEnd(5)} ${r.seconds.toFixed(1).padStart(6)}  ${String(r.round).padStart(5)}  ${(r.firstOfferS === null ? "-" : r.firstOfferS.toFixed(1)).padStart(12)}  ${String(r.kills).padStart(5)}  ${String(r.level).padStart(5)}  ${r.kps.toFixed(2).padStart(6)}`,
        );
      }
      const rows = report[mode];
      console.log(
        `median: time ${median(rows.map((r) => r.seconds))?.toFixed(1)} s, round ${median(rows.map((r) => r.round))}, first offer ${median(rows.map((r) => r.firstOfferS))?.toFixed?.(1) ?? "-"} s, kills ${median(rows.map((r) => r.kills))}, kills per s ${median(rows.map((r) => r.kps))?.toFixed(2)}`,
      );
      const idleOk = rows.filter((r) => r.seconds >= 30).length;
      const r4 = rows.filter((r) => r.round >= 4).length;
      const offer20 = rows.filter((r) => r.firstOfferS !== null && r.firstOfferS < 20).length;
      console.log(
        `targets: survived>=30s ${idleOk}/${rows.length}, round>=4 ${r4}/${rows.length}, first offer <20s ${offer20}/${rows.length}`,
      );
    }
  } finally {
    await server.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
