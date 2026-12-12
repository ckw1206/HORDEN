// HORDEN leaderboard verifier worker (docs/design/17-backend-and-services.md §15.4, D-653).
//
//   node backend/verifier/worker.mjs            run forever: claim, replay, report
//   node backend/verifier/worker.mjs --once     drain the queue, then exit
//   node backend/verifier/worker.mjs --self-test  record a bot run, replay it, print the verdict (no network)
//
// Environment (never commit these):
//   SUPABASE_URL                the project URL
//   SUPABASE_SERVICE_ROLE_KEY   the service-role key; it can write verdicts, so it stays on this machine
//   BUILD_ID                    the git SHA this image was built from; must equal the client's VITE_BUILD_ID
//   WORKER_ID                   a label for the lease (default: hostname)
//   POLL_SECONDS                idle poll interval (default 5)
//   MAX_REPLAY_SECONDS          wall-clock budget for one replay (default 300)
//
// The sim is loaded through Vite's SSR loader, like tools/balance-probe.mjs, so the `@/` alias and
// TypeScript resolve exactly as they do in the game and the tests.

import { hostname } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { createServer } from "vite";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const args = new Set(process.argv.slice(2));
const log = (entry) => console.log(JSON.stringify({ t: new Date().toISOString(), ...entry }));

const BUILD_ID = process.env.BUILD_ID || "dev";
const WORKER_ID = process.env.WORKER_ID || hostname();
const POLL_MS = Number(process.env.POLL_SECONDS || 5) * 1000;
const MAX_REPLAY_MS = Number(process.env.MAX_REPLAY_SECONDS || 300) * 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function loadSim() {
  const server = await createServer({
    root: REPO,
    configFile: resolve(REPO, "vite.config.ts"),
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    logLevel: "error",
  });
  // A run always resolves through the physics engine's mover (D-529), as in every headless test file.
  const { initPhysics } = await server.ssrLoadModule("/src/sim/physics/index.ts");
  await initPhysics();
  const verify = await server.ssrLoadModule("/backend/verifier/verify.ts");
  return { server, verify };
}

async function selfTest({ server, verify }) {
  const { recordSelfTestRun } = await server.ssrLoadModule("/backend/verifier/self-test.ts");
  const { tapeBase64, claim } = await recordSelfTestRun(BUILD_ID);
  const started = Date.now();
  const out = await verify.verifySubmission(tapeBase64, claim, { build: BUILD_ID });
  log({ selfTest: out.verdict, reason: out.reason, ms: Date.now() - started, result: out.result });
  // The self-test run is abandoned, which is never ranked; getting that far means the hash matched.
  return out.verdict === "verified" || out.reason === "not-ranked";
}

async function main() {
  const sim = await loadSim();
  let stop = false;
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => (stop = true));
  try {
    if (args.has("--self-test")) {
      process.exitCode = (await selfTest(sim)) ? 0 : 1;
      return;
    }
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required");
    const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    log({ started: WORKER_ID, build: BUILD_ID });
    let backoff = POLL_MS;
    while (!stop) {
      try {
        const { data, error } = await sb.rpc("run_claim_next", {
          p_worker: WORKER_ID,
          p_lease_seconds: Math.ceil(MAX_REPLAY_MS / 1000) + 120,
        });
        if (error) throw new Error(error.message);
        backoff = POLL_MS;
        const job = Array.isArray(data) ? data[0] : data;
        if (!job) {
          if (args.has("--once")) break;
          await sleep(POLL_MS);
          continue;
        }
        const started = Date.now();
        const out = await sim.verify.verifySubmission(job.tape_b64, job.claim, {
          build: BUILD_ID,
          deadlineMs: started + MAX_REPLAY_MS,
        });
        const { error: completeError } = await sb.rpc("run_complete", {
          p_id: job.id,
          p_verdict: out.verdict,
          p_reason: out.reason,
          p_result: out.result,
        });
        if (completeError) throw new Error(completeError.message);
        log({ job: job.id, verdict: out.verdict, reason: out.reason, ms: Date.now() - started });
      } catch (error) {
        // The lease expires and the job is retried (three attempts), so a crash loses nothing.
        log({ error: String(error?.message ?? error), retryInMs: backoff });
        await sleep(backoff);
        backoff = Math.min(backoff * 2, 60_000);
      }
    }
    log({ stopped: WORKER_ID });
  } finally {
    await sim.server.close();
  }
}

main().catch((error) => {
  log({ fatal: String(error?.stack ?? error) });
  process.exit(1);
});
