// The headless `pnpm feel --lab damage|status` driver (15 §11.3, 14 §15.2).
//
// Defect 1 of the T30 review: `pnpm feel` used to `exec vite --open "?feel=1"`,
// which launches a blocking dev server — it never exits, so it can be neither a
// CI gate nor evidence a reader re-runs. This script drives the lab **headlessly
// against the sim**: it starts a dev server only long enough to load the page,
// has headless Chromium run the real sim and the real WebGL2 lab render, reads
// the lab's measured numbers from the `window.__feelObservation` hook the harness
// publishes, captures a PNG to `docs/evidence/M2/`, prints the numbers as text,
// and exits 0.
//
// It does not fake a pixel: the PNG is a genuine Chromium capture of the WebGL2
// lab, and the printed numbers come from `buildLabObservation` running the real
// sim in the page.

import { spawn } from "node:child_process";
import { mkdirSync, statSync, writeFileSync } from "node:fs";
import { get as httpGet } from "node:http";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Where the PNG/JSON/TXT evidence is written. Defaults to the committed
// `docs/evidence/M2/` path (`14` §15); `FEEL_EVIDENCE_DIR` overrides it so a test
// can run the real driver against a temp copy without dirtying tracked files.
const EVIDENCE = process.env.FEEL_EVIDENCE_DIR
  ? resolve(process.env.FEEL_EVIDENCE_DIR)
  : resolve(REPO, "docs/evidence/M2");

/** Parse `--lab <kind>`; default to `damage`. */
function parseLab(argv) {
  let lab = "damage";
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--lab") {
      lab = argv[i + 1] ?? lab;
      i += 1;
    }
  }
  if (lab !== "damage" && lab !== "status") {
    throw new Error(`feel: unknown lab "${lab}" (expected damage|status)`);
  }
  return lab;
}

/** Start `pnpm exec vite` (no `--open`) and resolve once it accepts HTTP. */
function startDevServer() {
  const port = 5199;
  const child = spawn(
    "pnpm",
    ["exec", "vite", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    {
      cwd: REPO,
      stdio: ["ignore", "pipe", "pipe"],
      // Own process group: `pnpm` spawns vite as a child, so killing only `pnpm`
      // leaves the dev server holding the port.
      detached: true,
    },
  );
  return new Promise((resolvePromise, reject) => {
    child.on("error", reject);
    child.on("exit", (code) => reject(new Error(`feel: vite exited early (code ${code})`)));
    // The server is ready when an HTTP request succeeds, not when its banner is
    // printed — waiting on the first of those is what keeps a fast follow-up
    // navigation from racing the listener.
    const deadline = Date.now() + 60000;
    const poll = () => {
      const req = httpGet({ host: "127.0.0.1", port, path: "/" }, (res) => {
        res.resume();
        resolvePromise({ child, port });
      });
      req.on("error", () => {
        if (Date.now() > deadline) {
          reject(new Error("feel: timed out waiting for the dev server"));
          return;
        }
        setTimeout(poll, 150);
      });
    };
    poll();
  });
}

/** Print the damage lab's measured numbers (`R-6.13`). */
function printDamage(obs) {
  const lines = [
    `lab: damage`,
    `R-6.13 hit — inputs: baseDamage=${obs.baseDamage} crit=${obs.crit} element=${obs.element}`,
    `  dealt: amount=${obs.dealtAmount ?? "none"} overkill=${obs.dealtOverkill ?? "none"}`,
    `  target health ${obs.healthBefore} -> ${obs.healthAfter} (delta ${obs.healthAfter - obs.healthBefore})`,
    `  target shield ${obs.shieldBefore} -> ${obs.shieldAfter} (delta ${obs.shieldAfter - obs.shieldBefore})`,
    `frame: quads=${obs.quads} damageNumbers=${obs.damageNumbers} flashedQuads=${obs.flashedQuads}`,
  ];
  return lines.join("\n");
}

/** Print the status lab's measured numbers (`R-8.4`, `R-8.5`). */
function printStatus(obs) {
  const lines = [`lab: status`, `R-8.4 stacking per kind:`];
  for (const s of obs.stacks) {
    lines.push(`  ${s.kind}: applied=${s.applied} stacks=${s.stacks}`);
  }
  lines.push(`remaining ticks (countdown, ${obs.remainingTicks.length} live instances):`);
  for (const inst of obs.remainingTicks) {
    lines.push(`  ${inst.kind}: ${inst.remainingTicks} ticks left`);
  }
  lines.push(`periodic ticks (R-8.5) — who received each:`);
  for (const tick of obs.periodicTicks) {
    lines.push(`  tick=${tick.tick} kind=${tick.kind} targetIndex=${tick.targetIndex} amount=${tick.amount}`);
  }
  if (obs.periodicTicks.length === 0) lines.push("  (none fired in the tape window)");
  return lines.join("\n");
}

async function main() {
  const lab = parseLab(process.argv.slice(2));
  const { child, port } = await startDevServer();
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 1288, height: 1500 } });
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));
    await page.goto(`http://127.0.0.1:${port}/?feel=1&lab=${lab}`, { waitUntil: "load" });
    await page.locator("[data-harness-marker]").waitFor({ state: "attached" });
    // Let the rAF loop draw and the window hook populate.
    await page.waitForFunction(() => window.__feelObservation !== undefined, null, {
      timeout: 15000,
    });
    await page.waitForTimeout(500);

    const observation = await page.evaluate(() => window.__feelObservation);
    // The reproducible half of the §11.5 evidence: the tape id, seed and the
    // R-16.5 state hash at each `14` checkpoint. Read from the same page run and
    // written beside the PNG, so the two artifacts describe one capture.
    const recording = await page.evaluate(() => window.__feelRecording);
    if (recording === undefined) {
      throw new Error(
        `feel: the page published no __feelRecording (15 §11.5's JSON half)` +
          (consoleErrors.length > 0 ? ` — page errors: ${consoleErrors.join("; ")}` : ""),
      );
    }
    mkdirSync(EVIDENCE, { recursive: true });
    const png = resolve(EVIDENCE, `M2-${lab}-lab.png`);
    await page.screenshot({ path: png, fullPage: true });
    const size = statSync(png).size;
    if (size === 0) throw new Error(`feel: wrote a zero-byte PNG at ${png}`);

    const json = resolve(EVIDENCE, `M2-${lab}-lab.json`);
    writeFileSync(json, `${JSON.stringify(recording, null, 2)}\n`, "utf8");

    if (consoleErrors.length > 0) {
      throw new Error(`feel: page errors: ${consoleErrors.join("; ")}`);
    }

    const body = observation.kind === "status" ? printStatus(observation) : printDamage(observation);
    const text = [
      body,
      ``,
      // No byte size here: the PNG's rasterisation is not byte-reproducible
      // (docs/evidence/M2/README.md), so a size on this line would make the
      // .txt vary run to run and break its byte-stability claim (T38 Fix 3).
      `png: ${relative(REPO, png)}`,
      `json: ${relative(REPO, json)} (tapeId=${recording.tapeId} seed=${recording.seed} checkpoints=${recording.checkpoints.length})`,
      `produced by: pnpm feel --lab ${lab}`,
    ].join("\n");
    // A text record beside the PNG so the artifact carries its producing command
    // (14 §15: a named artifact with the exact command that produced it).
    writeFileSync(resolve(EVIDENCE, `M2-${lab}-lab.txt`), `${text}\n`, "utf8");
    process.stdout.write(`${text}\n`);
  } finally {
    if (browser) await browser.close();
    // Kill the whole process group: the detached group holds vite, which `pnpm`
    // spawned as its own child.
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      child.kill("SIGTERM");
    }
  }
}

main().then(
  () => process.exit(0),
  (err) => {
    process.stderr.write(`feel: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
  },
);