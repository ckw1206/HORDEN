// Balance probe: headless seeded Classic runs on real content, for an idle player and for a
// kiting bot, reporting time-to-death, round reached, first level-up offer time, kills and
// kills per second (no per-hit damage event is emitted, so kills/s stands in for output).
//
//   node tools/balance-probe.mjs [--seeds 10] [--ticks 18000] [--stop-round 5] [--mode idle|kite] [--difficulty Normal] [--json]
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
  const out = { seeds: 10, ticks: 18000, stopRound: 5, difficulty: "Normal", json: false, modes: ["idle", "kite"] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--seeds") out.seeds = Number(argv[++i]);
    else if (a === "--ticks") out.ticks = Number(argv[++i]);
    else if (a === "--stop-round") out.stopRound = Number(argv[++i]);
    else if (a === "--mode") out.modes = [String(argv[++i])];
    else if (a === "--difficulty") out.difficulty = String(argv[++i]);
    else throw new Error(`balance-probe: unknown argument ${a}`);
  }
  return out;
}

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
    const { createRunSim } = await server.ssrLoadModule("/src/app/run/create-run-sim.ts");
    const { stepSimulation } = await server.ssrLoadModule("/src/sim/index.ts");
    const { deliverLevelUpSelection } = await server.ssrLoadModule("/src/sim/progression/index.ts");
    const { TICKS_PER_SECOND } = await server.ssrLoadModule("/src/core/time/index.ts");

    const runOne = (seed, mode) => {
      const events = [];
      const sim = createRunSim(
        { runSeed: seed, mode: "classic", creatureId: "emberling", difficulty: args.difficulty },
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
      for (let t = 0; t < args.ticks; t += 1) {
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
