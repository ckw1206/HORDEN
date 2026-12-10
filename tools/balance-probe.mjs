// Balance probe: headless seeded Classic runs on real content, for an idle player and for a
// kiting bot, reporting time-to-death, round reached, first level-up offer time, kills and
// kills per second (no per-hit damage event is emitted, so kills/s stands in for output).
//
//   node tools/balance-probe.mjs [--seeds 10] [--ticks 18000] [--stop-round 5] [--mode idle|kite] [--difficulty Easy|Normal|Hard] [--creature emberling] [--json]
//
// `--mode bot` plays whole Classic runs with the P2 gate's play bot (`tests/harness/play-bot.ts`
// `driveRun`, up to 100,000 ticks unless `--ticks`) and reports, per seed and in aggregate, the
// outcome, whether the run reached the final boss, `D` at each boss start and the share of ticks
// where `D` is clamped at `DIFFICULTY_MAX` (R-11.5, R-11.25):
//
//   node tools/balance-probe.mjs --mode bot [--seeds N] [--ticks 100000] [--difficulty Easy|Normal|Hard] [--build none|mid] [--creature emberling] [--challenge <id>] [--diag] [--json]
//
// `--seeds` defaults to 10 in every mode; R-11.25 measures 80 (`--seeds 80`).
// `--build mid` starts each run with `tests/harness/mid-build.ts`'s tree points and gear for the
// creature's class; `--build none` (the default) with neither.
//
// `--diag` (bot mode) adds, per segment (each region, split into its waves and its boss fight):
// the health the player lost, the shield absorbed and the healing received (regen apart, R-7.2,
// R-7.10), the lowest health fraction, incoming and outgoing damage per second, kills and spawns
// per second, the live-enemy count against `MAX_ENEMIES_ALIVE` (R-11.14), the mean `D` with
// R-11.6's health and damage scales at that `D` and R-12.11's boss scales, the player's level,
// and the damage the player took by source: base archetype, elite and elite modifier (R-11.3),
// boss move (R-12.14), or no source (hazards and damage over time). The probe reads the damage
// queue's instances as they drain (the player's health before and after each), and writes nothing.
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
    seedFrom: 1,
    ticks: null,
    stopRound: 5,
    difficulty: "Normal",
    json: false,
    modes: ["idle", "kite"],
    build: "none",
    creature: "emberling",
    challenge: undefined,
    diag: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === "--json") out.json = true;
    else if (a === "--seeds") out.seeds = Number(argv[++i]);
    else if (a === "--seed-from") out.seedFrom = Number(argv[++i]);
    else if (a === "--ticks") out.ticks = Number(argv[++i]);
    else if (a === "--stop-round") out.stopRound = Number(argv[++i]);
    else if (a === "--mode") out.modes = [String(argv[++i])];
    else if (a === "--difficulty") out.difficulty = String(argv[++i]);
    else if (a === "--build") out.build = String(argv[++i]);
    else if (a === "--creature") out.creature = String(argv[++i]);
    else if (a === "--challenge") out.challenge = String(argv[++i]);
    else if (a === "--diag") out.diag = true;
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

/** A run segment: the region, and whether a boss is on the field (`r1`, `r1:boss`, ...). */
const segmentOf = (region, bosses) => `r${region}${bosses > 0 ? ":boss" : ""}`;

const SEGMENT_ORDER = ["r1", "r1:boss", "r2", "r2:boss", "r3", "r3:boss"];

/** The sim and content modules `--diag` reads, each through its entrypoint where it has one. */
async function loadDiagModules(server) {
  const load = (path) => server.ssrLoadModule(path);
  const [enemies, combat, ecs, player, progression, scaling, balance, bosses, time] = await Promise.all([
    load("/src/content/enemies/index.ts"),
    load("/src/sim/combat/index.ts"),
    load("/src/core/ecs/index.ts"),
    load("/src/sim/player/index.ts"),
    load("/src/sim/progression/index.ts"),
    load("/src/sim/spawn/difficulty.ts"),
    load("/src/content/balance/index.ts"),
    load("/src/content/bosses/index.ts"),
    load("/src/core/time/index.ts"),
  ]);
  return {
    ENEMY_DEFS: enemies.ENEMY_DEFS,
    baseArchetypeCode: combat.baseArchetypeCode,
    eliteDefForArchetypeCode: combat.eliteDefForArchetypeCode,
    eliteModifierForArchetypeCode: combat.eliteModifierForArchetypeCode,
    idx: ecs.idx,
    playerHandleOf: player.playerHandleOf,
    runHealthRegenPerSecond: progression.runHealthRegenPerSecond,
    healthScaleOf: scaling.healthScaleOf,
    damageScaleOf: scaling.damageScaleOf,
    MAX_ENEMIES_ALIVE: balance.MAX_ENEMIES_ALIVE,
    DIFFICULTY_MAX: balance.DIFFICULTY_MAX,
    BOSS_HEALTH_SCALE_COEF: bosses.BOSS_HEALTH_SCALE_COEF,
    BOSS_DAMAGE_SCALE_COEF: bosses.BOSS_DAMAGE_SCALE_COEF,
    TICKS_PER_SECOND: time.TICKS_PER_SECOND,
  };
}

/**
 * Per-run segment tallies. The damage queue's `drain` is wrapped on this world's queue instance:
 * each instance aimed at the player is visited as before, and the player's health and shield are
 * read before and after it, so the loss is attributed to that instance's source exactly. Nothing
 * the sim reads is written.
 */
function createDiag(m, sim) {
  const w = sim.world;
  const stores = w.stores.byName;
  const enemyStore = stores.get("Enemy");
  const healthStore = stores.get("Health");
  const playerStore = stores.get("Player");
  const dt = 1 / m.TICKS_PER_SECOND;
  const playerRecord = () => {
    for (const slot of playerStore.slots()) return healthStore.get(slot);
    return undefined;
  };
  const sourceLabel = (inst, playerHandle) => {
    const src = inst.sourceHandle;
    if (src === null) return `${inst.bypassShield ? "dot" : "hazard"} ${inst.element}`;
    if (src === playerHandle) return "self";
    const code = enemyStore.archetypeCodeAt(m.idx(src));
    if (code === undefined || code < 0) return `boss ${inst.abilityId ?? "?"}`;
    const base = m.ENEMY_DEFS[m.baseArchetypeCode(code)]?.id ?? `code${code}`;
    const elite = m.eliteDefForArchetypeCode(code);
    if (elite === undefined) return base;
    const mod = m.eliteModifierForArchetypeCode(code);
    return `${elite.id}(${base}) ${mod?.id ?? "no modifier"}`;
  };
  const pending = new Map();
  let pendingLost = 0;
  const queue = w.queues.damage;
  const drain = queue.drain.bind(queue);
  queue.drain = (visitor) =>
    drain((inst) => {
      const playerHandle = m.playerHandleOf(w);
      const before = inst.targetHandle === playerHandle ? playerRecord() : undefined;
      if (before === undefined) {
        visitor(inst);
        return;
      }
      const h0 = before.health;
      const s0 = before.shield;
      visitor(inst);
      const after = playerRecord();
      const lost = h0 - after.health;
      const absorbed = s0 - after.shield;
      if (lost + absorbed <= 0) return;
      const label = sourceLabel(inst, playerHandle);
      const row = pending.get(label) ?? { lost: 0, absorbed: 0, hits: 0 };
      row.lost += lost;
      row.absorbed += absorbed;
      row.hits += 1;
      pending.set(label, row);
      pendingLost += lost;
    });

  const segs = {};
  let prevHealth = null;
  let prevAlive = 0;
  let prevKills = 0;
  let prevDealt = 0;
  const totalKills = () => {
    let k = 0;
    for (const v of Object.values(w.progression.killsByTier)) k += v;
    return k;
  };
  return {
    tick(segment, d, raw) {
      let seg = segs[segment];
      if (seg === undefined) {
        seg = segs[segment] = {
          ticks: 0, lost: 0, absorbed: 0, healed: 0, regen: 0, minFrac: 1, dSum: 0, clampTicks: 0,
          dStart: d, kills: 0, spawned: 0, aliveSum: 0, aliveMax: 0, capTicks: 0, dealt: 0,
          levelStart: w.progression.level, levelEnd: w.progression.level, maxHealth: 0, sources: {},
        };
      }
      seg.ticks += 1;
      seg.dSum += d;
      if (raw >= m.DIFFICULTY_MAX) seg.clampTicks += 1;
      const alive = Array.from(enemyStore.slots()).length;
      const kills = totalKills();
      seg.kills += kills - prevKills;
      seg.spawned += Math.max(0, alive - prevAlive + (kills - prevKills));
      seg.aliveSum += alive;
      if (alive > seg.aliveMax) seg.aliveMax = alive;
      if (alive >= m.MAX_ENEMIES_ALIVE) seg.capTicks += 1;
      prevAlive = alive;
      prevKills = kills;
      seg.dealt += w.progression.damageDealt - prevDealt;
      prevDealt = w.progression.damageDealt;
      seg.levelEnd = w.progression.level;
      const hp = playerRecord();
      if (hp !== undefined) {
        seg.maxHealth = hp.maxHealth;
        const frac = hp.maxHealth > 0 ? hp.health / hp.maxHealth : 1;
        if (frac < seg.minFrac) seg.minFrac = frac;
        if (prevHealth !== null) {
          const healed = hp.health - prevHealth + pendingLost;
          if (healed > 1e-9) {
            seg.healed += healed;
            seg.regen += Math.min(healed, m.runHealthRegenPerSecond(w.progression) * dt);
          }
        }
        prevHealth = hp.health;
      }
      for (const [label, row] of pending) {
        const into = seg.sources[label] ?? (seg.sources[label] = { lost: 0, absorbed: 0, hits: 0 });
        into.lost += row.lost;
        into.absorbed += row.absorbed;
        into.hits += row.hits;
        seg.lost += row.lost;
        seg.absorbed += row.absorbed;
      }
      pending.clear();
      pendingLost = 0;
    },
    result: () => segs,
  };
}

const cloneSeg = (s) => ({
  ...s,
  sources: Object.fromEntries(Object.entries(s.sources).map(([k, v]) => [k, { ...v }])),
});

/** `a` with the later segment `b` of the same run folded in. */
function mergeSeg(a, b) {
  for (const k of ["ticks", "lost", "absorbed", "healed", "regen", "dSum", "clampTicks", "kills", "spawned", "aliveSum", "capTicks", "dealt"]) {
    a[k] += b[k];
  }
  a.minFrac = Math.min(a.minFrac, b.minFrac);
  a.aliveMax = Math.max(a.aliveMax, b.aliveMax);
  a.levelEnd = b.levelEnd;
  a.maxHealth = b.maxHealth;
  for (const [label, row] of Object.entries(b.sources)) {
    const into = a.sources[label] ?? (a.sources[label] = { lost: 0, absorbed: 0, hits: 0 });
    into.lost += row.lost;
    into.absorbed += row.absorbed;
    into.hits += row.hits;
  }
  return a;
}

/** The `--diag` tables: per segment over every run that entered it, then its damage sources. */
function printDiag(m, rows) {
  const f = (v, n = 2) => (v === null || !Number.isFinite(v) ? "-" : v.toFixed(n));
  // Each region-and-boss segment, then its stage states (R-1.6), in the order runs entered them.
  const fineKeys = [];
  for (const r of rows) for (const k of Object.keys(r.diag)) if (!fineKeys.includes(k)) fineKeys.push(k);
  const keys = SEGMENT_ORDER.flatMap((c) => [c, ...fineKeys.filter((k) => k.split(" ")[0] === c)]);
  for (const r of rows) {
    for (const [k, s] of Object.entries(r.diag)) {
      const c = k.split(" ")[0];
      r.diag[c] = r.diag[c] === undefined ? cloneSeg(s) : mergeSeg(r.diag[c], s);
    }
  }
  console.log("\n== diag: per segment, summed over the runs that entered it ==");
  console.log(
    "segment  runs deaths  seconds/run  lost/run  absorbed/run  healed/run (regen)  minHP med/min  in dps  out dps  kills/s  spawns/s  alive mean/max  cap share  D mean (start)  clamp share  hpScale dmgScale  bossHp bossDmg  level start>end  maxHP",
  );
  for (const key of keys) {
    const entered = rows.filter((r) => r.diag[key] !== undefined);
    if (entered.length === 0) continue;
    const segs = entered.map((r) => r.diag[key]);
    const sum = (fn) => segs.reduce((a, s) => a + fn(s), 0);
    const ticks = sum((s) => s.ticks);
    const secs = ticks / m.TICKS_PER_SECOND;
    const n = entered.length;
    const deaths = entered.filter((r) => r.outcome === "failure" && (r.endSegment === key || r.endFine === key)).length;
    const dMean = sum((s) => s.dSum) / ticks;
    const dStart = median(segs.map((s) => s.dStart));
    console.log(
      [
        key.padEnd(8),
        String(n).padStart(4),
        String(deaths).padStart(6),
        f(secs / n, 1).padStart(12),
        f(sum((s) => s.lost) / n, 1).padStart(9),
        f(sum((s) => s.absorbed) / n, 1).padStart(13),
        `${f(sum((s) => s.healed) / n, 1)} (${f(sum((s) => s.regen) / n, 1)})`.padStart(19),
        `${f(median(segs.map((s) => s.minFrac)))}/${f(Math.min(...segs.map((s) => s.minFrac)))}`.padStart(14),
        f(sum((s) => s.lost + s.absorbed) / secs).padStart(7),
        f(sum((s) => s.dealt) / secs, 0).padStart(8),
        f(sum((s) => s.kills) / secs).padStart(8),
        f(sum((s) => s.spawned) / secs).padStart(9),
        `${f(sum((s) => s.aliveSum) / ticks, 1)}/${Math.max(...segs.map((s) => s.aliveMax))}`.padStart(15),
        f(sum((s) => s.capTicks) / ticks, 3).padStart(10),
        `${f(dMean, 2)} (${f(dStart, 2)})`.padStart(15),
        f(sum((s) => s.clampTicks) / ticks, 3).padStart(12),
        `${f(m.healthScaleOf(dMean))} ${f(m.damageScaleOf(dMean))}`.padStart(17),
        `${f(1 + m.BOSS_HEALTH_SCALE_COEF * (dStart - 1))} ${f(1 + m.BOSS_DAMAGE_SCALE_COEF * (dStart - 1))}`.padStart(15),
        `${median(segs.map((s) => s.levelStart))}>${median(segs.map((s) => s.levelEnd))}`.padStart(16),
        f(median(segs.map((s) => s.maxHealth)), 0).padStart(6),
      ].join(" "),
    );
  }
  console.log("\n== diag: damage taken by source, per segment (health lost + shield absorbed, share, hits, mean hit) ==");
  for (const key of keys) {
    const entered = rows.filter((r) => r.diag[key] !== undefined);
    if (entered.length === 0) continue;
    const bySource = {};
    for (const r of entered) {
      for (const [label, row] of Object.entries(r.diag[key].sources)) {
        const into = bySource[label] ?? (bySource[label] = { dmg: 0, hits: 0 });
        into.dmg += row.lost + row.absorbed;
        into.hits += row.hits;
      }
    }
    const total = Object.values(bySource).reduce((a, b) => a + b.dmg, 0);
    const ranked = Object.entries(bySource).sort((a, b) => b[1].dmg - a[1].dmg || (a[0] < b[0] ? -1 : 1));
    console.log(`${key}: total ${f(total, 0)} over ${entered.length} runs`);
    for (const [label, row] of ranked) {
      console.log(
        `  ${label.padEnd(44)} ${f(row.dmg, 0).padStart(8)}  ${f(row.dmg / total, 3)}  hits ${String(row.hits).padStart(6)}  mean ${f(row.dmg / row.hits, 2)}`,
      );
    }
  }
}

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
  const diagModules = args.diag ? await loadDiagModules(server) : null;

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
    let endSegment = "r1";
    let endFine = "";
    const diag = diagModules === null ? null : createDiag(diagModules, sim);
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
        endSegment = segmentOf(w.stage.regionIndex, bosses);
        endFine = `${endSegment} ${w.stage.state}`;
        diag?.tick(endFine, d, raw);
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
      endSegment,
      endFine,
      ...(diag === null ? {} : { diag: diag.result() }),
    };
  };

  const rows = [];
  for (let s = args.seedFrom; s < args.seedFrom + args.seeds; s += 1) rows.push(runOne(s));
  const label = `${args.difficulty}, build ${args.build}, ${args.creature}, challenge ${args.challenge ?? "none"}, seeds ${args.seedFrom}-${args.seedFrom + args.seeds - 1}`;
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
  const lost = rows.filter((r) => r.outcome !== "victory");
  const bySegment = {};
  for (const r of lost) {
    const key = `${r.endSegment}${r.outcome === "cap" ? " (cap)" : ""}`;
    bySegment[key] = (bySegment[key] ?? 0) + 1;
  }
  const segText = Object.keys(bySegment).sort().map((k) => `${k} ${bySegment[k]}`).join(", ");
  console.log(`losses by segment: ${lost.length === 0 ? "none" : segText}`);
  if (diagModules !== null) printDiag(diagModules, rows);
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
