// Phase-1 gate for the physics engine (`DECISIONS.md` D-527, spike doc §7): the 3000-tick stress
// scene state hash plus the seeded engine workload hash, native and on linux/amd64 in docker, diffed.
//
//   node tools/physics-hash-check.mjs                    run natively, write artifacts/physics-hash/hash-<platform>-<arch>.txt
//   node tools/physics-hash-check.mjs --docker           run natively AND in one container, diff the two, exit 1 on any difference
//   node tools/physics-hash-check.mjs --docker --suite   also run `pnpm run test:determinism` in the container
//   node tools/physics-hash-check.mjs --ticks <n>        ticks per run (default 3000)
//   node tools/physics-hash-check.mjs --diff <a> <b>     diff two hash files; exit 1 on any difference (the gate's own control)
//
// One line per tick: `<tick> <sim stateHash> <engine world hash> <engine snapshot hash or ->`.
// The simulation does not use the engine in phase 1: column 2 is the unmodified sim, column 3 the
// engine world driven by its own seeded inputs (tests/fixtures/physics/engine-scenario.ts).
// Docker: node:26.13.0-slim, pnpm 10.33.0, `--rm`, one container at a time. The linux/amd64 image
// runs under emulation on an arm64 host; a native amd64 run is not covered by this script.

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { arch, platform, tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const IMAGE = "node:26.13.0-slim";
const CONTAINER = "horden-phase1";
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const ticks = args.includes("--ticks") ? Number(args[args.indexOf("--ticks") + 1]) : 3000;
const outDir = resolve(
  args.includes("--out") ? args[args.indexOf("--out") + 1] : join(REPO, "artifacts/physics-hash"),
);

async function runNative(out, n) {
  const server = await createServer({
    root: REPO,
    configFile: resolve(REPO, "vite.config.ts"),
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
    optimizeDeps: { noDiscovery: true },
  });
  try {
    const stress = await server.ssrLoadModule("/tests/fixtures/replays/stress.scene.ts");
    const { stateHash } = await server.ssrLoadModule("/src/sim/hash/index.ts");
    const eng = await server.ssrLoadModule("/tests/fixtures/physics/engine-scenario.ts");
    // Loads the engine and installs the enemy mover, so the sim column below runs on the engine (D-529).
    await eng.initEngine();
    const { tape } = stress.loadStressTape();
    const sc = stress.buildStressScene(stress.STRESS_LOAD_ON);
    const scenario = eng.createEngineScenario(12345);
    const lines = [];
    for (let t = 0; t < n; t += 1) {
      stress.stepStress(sc, tape);
      const e = scenario.step();
      lines.push(`${t} ${stateHash(sc.sim.world).toString(16)} ${e.hash} ${e.snapshot ?? "-"}`);
    }
    scenario.free();
    // Vacuity control: a different engine seed must give a different hash from the first tick.
    const other = eng.createEngineScenario(54321);
    const control = other.step().hash;
    other.free();
    if (control === lines[0].split(" ")[2]) throw new Error("physics-hash: the seed control did not change the hash");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, `${lines.join("\n")}\n`);
    const distinct = new Set(lines.map((l) => l.split(" ").slice(1, 3).join(" "))).size;
    if (distinct !== n) throw new Error(`physics-hash: only ${distinct} distinct per-tick hashes in ${n} ticks`);
  } finally {
    await server.close();
  }
}

function diffFiles(a, b) {
  const la = readFileSync(a, "utf8").trimEnd().split("\n");
  const lb = readFileSync(b, "utf8").trimEnd().split("\n");
  const rows = Math.max(la.length, lb.length);
  const bad = [];
  for (let i = 0; i < rows; i += 1) if (la[i] !== lb[i]) bad.push(i);
  return { rows, bad, first: bad[0] === undefined ? null : { tick: bad[0], a: la[bad[0]], b: lb[bad[0]] } };
}

function sh(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} exited ${r.status}`);
}

async function main() {
  if (flag("--diff")) {
    const [a, b] = args.slice(args.indexOf("--diff") + 1);
    const d = diffFiles(a, b);
    if (d.bad.length > 0) {
      console.error(`physics-hash: ${d.bad.length} of ${d.rows} ticks differ; first tick ${d.first.tick}`);
      process.exit(1);
    }
    console.log(`physics-hash: ${d.rows} ticks identical`);
    return;
  }
  const tag = `${platform()}-${arch()}`;
  const native = join(outDir, `hash-${tag}.txt`);
  await runNative(native, ticks);
  console.log(`physics-hash: native ${tag}: ${ticks} ticks, ${native}`);
  if (!flag("--docker")) return;

  const work = mkdtempSync(join(tmpdir(), "horden-phase1-"));
  try {
    cpSync(REPO, work, {
      recursive: true,
      filter: (src) => !/[\\/](node_modules|\.git|dist|artifacts|\.vite)([\\/]|$)/.test(src.slice(REPO.length)),
    });
    const inner = [
      "set -e",
      "npm i -g pnpm@10.33.0 >/dev/null 2>&1",
      "cd /work",
      "pnpm install --frozen-lockfile >/dev/null",
      `node tools/physics-hash-check.mjs --ticks ${ticks} --out /work/out`,
      ...(flag("--suite") ? ["pnpm run test:determinism"] : []),
    ].join("\n");
    sh("docker", ["run", "--rm", "--name", CONTAINER, "-v", `${work}:/work`, IMAGE, "sh", "-c", inner]);
    const linux = join(work, "out/hash-linux-x64.txt");
    const d = diffFiles(native, linux);
    mkdirSync(outDir, { recursive: true });
    cpSync(linux, join(outDir, "hash-linux-x64.txt"));
    if (d.bad.length > 0) {
      console.error(`physics-hash: FAIL ${d.bad.length} of ${d.rows} ticks differ; first tick ${d.first.tick}\n  ${tag}:      ${d.first.a}\n  linux-x64: ${d.first.b}`);
      process.exit(1);
    }
    console.log(`physics-hash: OK ${d.rows} ticks identical, ${tag} vs linux-x64 (container ${IMAGE}, emulated if the host is not amd64)`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
