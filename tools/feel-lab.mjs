// The headless `pnpm feel` driver (15 §11.3, 14 §15.2, 15 §11.5).
//
// Defect 1 of the T30 review: `pnpm feel` used to `exec vite --open "?feel=1"`,
// which launches a blocking dev server — it never exits, so it can be neither a
// CI gate nor evidence a reader re-runs. This script drives the lab **headlessly
// against the sim**: it starts a dev server only long enough to load the page,
// has headless Chromium run the real sim and the real WebGL2 lab render, reads
// the lab's measured numbers from the `window.__feelObservation` hook the harness
// publishes, captures the artifact, prints the numbers as text, and exits 0.
//
// It does not fake a pixel: every capture is a genuine Chromium capture of the
// WebGL2 lab, and the printed numbers come from `buildLabObservation` / the live
// M4 scene running the real sim in the page.
//
// ---------------------------------------------------------------------------
// THE SILENT-FALLBACK DEFECT THIS SCRIPT FIXED (M4, task-7)
// ---------------------------------------------------------------------------
// `docs/plans/M4-GATE-INPUT-playtest-harness-gap.md` §3 measured it: the old
// `parseLab` recognised **only** `--lab`, so `pnpm feel --fight` fell through to
// the `damage` default, exited **0**, and wrote an **M2** artifact to
// `docs/evidence/M2/`. A typo was indistinguishable from success, and a reviewer
// following `18-milestone-review.md` §332 verbatim would have filed an M2 PNG as
// M4's evidence.
//
// Two things are therefore structural here, not stylistic:
//   1. `parseArgs` is a **total parser that rejects** anything it does not
//      recognise, so an unknown flag exits non-zero with a message naming it.
//   2. Each subcommand names its **own** output directory and filenames, so an
//      M4 run cannot write into M2's evidence path (`docs/evidence/M2/`) and an
//      M2 run cannot write into `artifacts/playtest/`. `--lab damage|status`
//      keeps its historical path and its historical filenames unchanged,
//      because M2's and M3's committed evidence depends on them.

import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { get as httpGet } from "node:http";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Where the M2/M3 labs write. Defaults to the committed `docs/evidence/M2/` path
// (`14` §15); `FEEL_EVIDENCE_DIR` overrides it so a test can run the real driver
// against a temp copy without dirtying tracked files.
const LEGACY_EVIDENCE = process.env.FEEL_EVIDENCE_DIR
  ? resolve(process.env.FEEL_EVIDENCE_DIR)
  : resolve(REPO, "docs/evidence/M2");

// Where M4's two rows write (`15` §11.5's Artifact column, §1698/§1699). Build
// output, not source (`14` §15.5's retention note), and deliberately a different
// directory from the legacy one so neither can overwrite the other.
const PLAYTEST_EVIDENCE = process.env.FEEL_PLAYTEST_DIR
  ? resolve(process.env.FEEL_PLAYTEST_DIR)
  : resolve(REPO, "artifacts/playtest");

/** The subcommands this driver recognises. Anything else is an error. */
const LABS = new Set(["damage", "status"]);

/**
 * Parse the command line into one subcommand, **rejecting** anything unknown.
 *
 * Recognised forms:
 *   `--lab damage` | `--lab status`   → the M2 labs, legacy evidence path
 *   `--fight`                          → M4 `15` §1698 (30 s capture + caps JSON)
 *   `--stress`                         → M4 `15` §1699 (still + counter sample)
 *
 * The previous implementation defaulted to `damage` and ignored every other
 * token, which is the defect recorded at the top of this file. A parser that
 * cannot fail cannot gate.
 *
 * @param {string[]} argv the arguments after `node tools/feel-lab.mjs`
 * @returns {{kind: "lab"|"fight"|"stress", lab?: string}}
 */
function parseArgs(argv) {
  let kind;
  let lab;
  let revisionNote;
  let i = 0;
  while (i < argv.length) {
    const token = argv[i];
    if (token === "--lab") {
      const value = argv[i + 1];
      if (value === undefined) {
        throw new Error('feel: --lab requires a value (expected "damage" or "status")');
      }
      if (!LABS.has(value)) {
        throw new Error(`feel: unknown lab "${value}" (expected damage|status)`);
      }
      if (kind !== undefined) {
        throw new Error(`feel: --lab conflicts with --${kind}`);
      }
      kind = "lab";
      lab = value;
      i += 2;
      continue;
    }
    if (token === "--revision-note") {
      // Why this re-derivation moved the digests. Carried into the committed JSON
      // through the page's `?revisionNote=` query param, so provenance is part of
      // the generator's input instead of something a person re-adds by hand after
      // the tool has overwritten the file (M7 closing review F4 - M5 hand-added
      // such a note and the next regeneration deleted it silently).
      const value = argv[i + 1];
      if (value === undefined || value.startsWith("--")) {
        throw new Error("feel: --revision-note requires a value");
      }
      revisionNote = value;
      i += 2;
      continue;
    }
    if (token === "--fight" || token === "--stress") {
      const name = token.slice(2);
      if (kind !== undefined) {
        throw new Error(`feel: --${name} conflicts with ${kind === "lab" ? `--lab ${lab}` : `--${kind}`}`);
      }
      kind = name;
      i += 1;
      continue;
    }
    // Anything else — an unknown flag, a stray positional, a typo — is an error.
    // This is the whole point: silence here is what produced a false gate pass.
    throw new Error(
      `feel: unrecognised argument "${token}" (expected --lab damage|status, --fight, or --stress)`,
    );
  }
  if (kind === undefined) {
    throw new Error("feel: no subcommand given (expected --lab damage|status, --fight, or --stress)");
  }
  return { kind, lab, revisionNote };
}

/**
 * The recorded clip's length, decoded from the WebM's own `Duration` element so
 * the row's "30 seconds" is checkable from the file rather than from the run
 * that made it (`AGENTS.md` §6: read the artifact back).
 *
 * `Duration` is a float in `TimecodeScale` units (default 1 ms). Returns `null`
 * when the container does not state one, which is reported rather than guessed.
 *
 * @param {string} file absolute path to the recorded `.webm`
 * @returns {number | null} seconds, or `null` if the container omits it
 */
function webmDurationS(file) {
  const buf = readFileSync(file);
  const vintAt = (pos) => {
    if (pos >= buf.length) throw new RangeError("vint past end of buffer");
    const first = buf[pos];
    let length = 1;
    let mask = 0x80;
    while (length <= 8 && (first & mask) === 0) {
      mask >>= 1;
      length += 1;
    }
    if (pos + length > buf.length) throw new RangeError("vint truncated");
    let value = first & (mask - 1);
    for (let k = 1; k < length; k += 1) value = value * 256 + buf[pos + k];
    return { value, next: pos + length };
  };
  // A flat scan for each id is enough for two reads; a full EBML tree walk would
  // be far more machinery than the two elements this needs.
  const find = (id) => {
    for (let at = buf.indexOf(id); at >= 0; at = buf.indexOf(id, at + 1)) {
      try {
        const { value: size, next } = vintAt(at + id.length);
        if (size > 0 && size <= 8 && next + size <= buf.length) return buf.subarray(next, next + size);
      } catch {
        /* malformed here; keep scanning */
      }
    }
    return null;
  };
  const scaleBuf = find(Buffer.from([0x2a, 0xd7, 0xb1]));
  let scale = 1_000_000; // EBML's default TimecodeScale
  if (scaleBuf !== null && scaleBuf.length > 0 && scaleBuf.length <= 8) {
    // A big-endian unsigned int of *any* width up to 8 — `Duration` is a float
    // and `TimecodeScale` is commonly 3 bytes, so a fixed-width read is wrong.
    scale = 0;
    for (const byte of scaleBuf) scale = scale * 256 + byte;
  }
  const durBuf = find(Buffer.from([0x44, 0x89]));
  if (durBuf === null) return null;
  const raw = durBuf.length === 4 ? durBuf.readFloatBE() : durBuf.length === 8 ? durBuf.readDoubleBE() : null;
  return raw === null ? null : Math.round(((raw * scale) / 1e9) * 1000) / 1000;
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
    lines.push(
      `  tick=${tick.tick} kind=${tick.kind} targetIndex=${tick.targetIndex} amount=${tick.amount}`,
    );
  }
  if (obs.periodicTicks.length === 0) lines.push("  (none fired in the tape window)");
  return lines.join("\n");
}

/**
 * Print the M4 scene's counters — the entity/pool counts `13` §11.1 names, which
 * `15` §1698's `M4-caps.json` exists to carry.
 */
function printFightCounters(c) {
  return [
    `scene: mode=survival regionIndex=0 runSeed=1 (13 §10)`,
    `t=${c.runTimeS.toFixed(3)}s tick=${c.tick}`,
    `enemiesAlive=${c.enemiesAlive} / MAX_ENEMIES_ALIVE=${c.maxEnemiesAlive}`,
    `pooledAlive=${c.pooledAlive} (POOL_ENEMY_CAPACITY=320)`,
    `projectilesAlive=${c.projectilesAlive} (MAX_PROJECTILES_ALIVE=900)`,
    `accumulator=${c.accumulator} (SPAWN_BUDGET_BACKLOG_MAX=20)`,
    `atConcurrencyCap=${c.atConcurrencyCap} droppedByCap=${c.droppedByCap} bossLive=${c.bossLive}`,
    `R-11.16 survival weights: ${Object.entries(c.weights)
      .map(([k, v]) => `${k}=${v}`)
      .join(" ")}`,
  ].join("\n");
}

/**
 * The M2 lab path: navigate, read the observation and recording hooks, write the
 * PNG/JSON/TXT into `LEGACY_EVIDENCE` with the historical filenames.
 *
 * Unchanged from the pre-M4 behaviour on purpose — M2's and M3's committed
 * evidence names these files, and this task must not move them.
 */
/**
 * The `revisionNote` already committed beside a lab capture, or `null` if there is
 * none (no file yet, unparseable, or the field absent).
 *
 * Read before overwriting so an existing provenance note survives a regeneration
 * that was not told about it — see the call site. Never throws: a missing or
 * malformed file is the "no prior note" case, because this function's job is to
 * *preserve*, and failing the run here would be worse than writing a fresh file.
 */
function readPriorRevisionNote(jsonPath) {
  try {
    const prior = JSON.parse(readFileSync(jsonPath, "utf8"));
    const note = prior?.revisionNote;
    return typeof note === "string" && note.length > 0 ? note : null;
  } catch {
    return null;
  }
}

async function runLegacyLab(page, lab, consoleErrors, revisionNote) {
  // The revision note rides in the URL so the page's `recordLabRun` writes it into
  // the committed recording rather than the driver patching the file afterwards.
  const noteQuery =
    revisionNote === undefined ? "" : `&revisionNote=${encodeURIComponent(revisionNote)}`;
  await page.goto(`http://127.0.0.1:${page.__port}/?feel=1&lab=${lab}${noteQuery}`, {
    waitUntil: "load",
  });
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
  mkdirSync(LEGACY_EVIDENCE, { recursive: true });
  const png = resolve(LEGACY_EVIDENCE, `M2-${lab}-lab.png`);
  await page.screenshot({ path: png, fullPage: true });
  const size = statSync(png).size;
  if (size === 0) throw new Error(`feel: wrote a zero-byte PNG at ${png}`);

  const json = resolve(LEGACY_EVIDENCE, `M2-${lab}-lab.json`);
  // PROVENANCE IS CARRIED FORWARD OR THE WRITE IS REFUSED - never silently dropped.
  //
  // M5 hand-added a 1,390-char `revisionNote` explaining why the digests moved, and
  // the next regeneration deleted it because `LabRecording` had no field for it
  // (M7 closing review F4). Adding the field fixed *that* instance, but not the
  // class: a regeneration run WITHOUT `--revision-note` still wrote `null` over it,
  // because the generator had no idea a note was there. The guarding test stayed
  // green with the note nulled (re-review N4). A field that a routine command
  // silently empties is not provenance.
  //
  // So: if the file on disk has a note and this run was not told a new one, keep the
  // existing note and say so. Replacing a note requires passing `--revision-note`
  // deliberately.
  const priorNote = readPriorRevisionNote(json);
  const noteToWrite = revisionNote ?? priorNote;
  if (revisionNote === undefined && priorNote !== null) {
    console.log(
      `feel: preserving the existing revisionNote (${priorNote.length} chars) — ` +
        `pass --revision-note "<why>" to replace it deliberately`,
    );
  }
  writeFileSync(
    json,
    `${JSON.stringify({ ...recording, revisionNote: noteToWrite }, null, 2)}\n`,
    "utf8",
  );
  if (noteToWrite === null) {
    console.log("feel: this recording has no revisionNote (first capture, or none supplied)");
  }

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
  writeFileSync(resolve(LEGACY_EVIDENCE, `M2-${lab}-lab.txt`), `${text}\n`, "utf8");
  process.stdout.write(`${text}\n`);
}

/**
 * The M4 `--stress` path (`15` §1699): a still at the cap plus the counter
 * sample proving the scene was at load.
 *
 * The scene is `13` §10's, seeded at `MAX_ENEMIES_ALIVE`, and the counters are
 * read from the **live page** rather than recomputed here — so the PNG and the
 * counters describe one run, which is what makes the load proof mechanical.
 */
async function runStress(page, consoleErrors) {
  await page.goto(`http://127.0.0.1:${page.__port}/?feel=1&lab=stress`, { waitUntil: "load" });
  await page.locator("[data-harness-marker]").waitFor({ state: "attached" });
  // The condition `15` §1699's row actually needs: the scene **is at load**. That
// is `R-11.14`'s concurrency cap being held, which this scene reaches on its
// first frames (it is seeded at the cap), not the t = 60 s boss — waiting for the
// boss would make the still a 60-second wall-clock wait for a condition the row
// does not ask about. `bossLive` is still reported in the counters either way.
  await page.waitForFunction(
    () => {
      const read = window.__feelFightCounters;
      if (typeof read !== "function") return false;
      const c = read();
      return c.enemiesAlive >= c.maxEnemiesAlive;
    },
    null,
    { timeout: 30000 },
  );
  const counters = await page.evaluate(() => window.__feelFightCounters());
  if (consoleErrors.length > 0) {
    throw new Error(`feel: page errors: ${consoleErrors.join("; ")}`);
  }

  mkdirSync(PLAYTEST_EVIDENCE, { recursive: true });
  const png = resolve(PLAYTEST_EVIDENCE, "M4-stress.png");
  await page.screenshot({ path: png });
  const size = statSync(png).size;
  if (size === 0) throw new Error(`feel: wrote a zero-byte PNG at ${png}`);

  // `15` §1699's second half: "the counter sample proving the scene was at load".
  const json = resolve(PLAYTEST_EVIDENCE, "M4-stress-counters.json");
  writeFileSync(json, `${JSON.stringify(counters, null, 2)}\n`, "utf8");

  const text = [
    `lab: stress (15 §1699)`,
    printFightCounters(counters),
    ``,
    `png: ${relative(REPO, png)} (${size} bytes)`,
    `counters: ${relative(REPO, json)}`,
    `produced by: pnpm feel --stress`,
  ].join("\n");
  writeFileSync(resolve(PLAYTEST_EVIDENCE, "M4-stress.txt"), `${text}\n`, "utf8");
  process.stdout.write(`${text}\n`);
}

/**
 * The M4 `--fight` path (`15` §1698): a **30-second capture, unedited and
 * continuous**, plus `M4-caps.json`.
 *
 * "Unedited and continuous" is the row's own constraint — it is what makes "in
 * the first 30 seconds" checkable rather than a claim — so the recording is a
 * single uninterrupted Playwright video of one page session, and no trimming,
 * speed change or splice is applied afterwards.
 */
async function runFight(page, context, consoleErrors) {
  await page.goto(`http://127.0.0.1:${page.__port}/?feel=1&lab=fight`, { waitUntil: "load" });
  await page.locator("[data-harness-marker]").waitFor({ state: "attached" });
  await page.waitForFunction(() => typeof window.__feelFightCounters === "function", null, {
    timeout: 15000,
  });

  // 15 §1698: a 30-second capture. Waited out in real time on purpose — the row
  // asks for 30 seconds of the fight, and the harness's rAF loop is what a human
  // would be watching. The counters are sampled at the midpoint and at the end so
  // the JSON states the load the clip was taken at rather than a value from one
  // instant.
  //
  // The clock starts here, not before `goto`: page load and harness boot are not
  // fight footage, and including them pushed the recorded clip past the 30 s the
  // row names (measured: a 32.2 s webm when the clock included navigation).
  const samples = [];
  const sample = async () => {
    samples.push(await page.evaluate(() => window.__feelFightCounters()));
  };
  const captureStart = Date.now();
  await page.waitForTimeout(15000);
  await sample();
  await page.waitForTimeout(15000);
  await sample();
  const elapsedMs = Date.now() - captureStart;

  const counters = samples[samples.length - 1];
  if (consoleErrors.length > 0) {
    throw new Error(`feel: page errors: ${consoleErrors.join("; ")}`);
  }

  mkdirSync(PLAYTEST_EVIDENCE, { recursive: true });

  // Close the page to flush the video, then move it to the row's exact filename.
  const video = page.video();
  await page.close();
  await context.close();
  if (video === null) throw new Error("feel: no video was recorded — cannot produce M4-fight-30s.webm");
  const recordedTo = await video.path();
  const webm = resolve(PLAYTEST_EVIDENCE, "M4-fight-30s.webm");
  const { copyFileSync, rmSync } = await import("node:fs");
  copyFileSync(recordedTo, webm);
  const size = statSync(webm).size;
  if (size === 0) throw new Error(`feel: wrote a zero-byte webm at ${webm}`);
  // Playwright's raw capture is a scratch intermediate and the row names exactly
  // one file, so the scratch directory is removed rather than left beside the
  // artifact as litter a reviewer would have to explain.
  rmSync(resolve(PLAYTEST_EVIDENCE, ".video"), { recursive: true, force: true });
  const webmDuration = webmDurationS(webm);

  // `15` §1698's second artifact: the entity/pool counts `13` §11.1 names,
  // "proving the capture was taken at a stated load".
  //
  // The samples must be **strictly increasing**: `runTimeS` only ever advances
  // within a run, so a sample that failed to advance means the scene stalled, and
  // a sample that went backwards means the page reloaded mid-capture and the clip
  // covers two different scenes. Both are worth failing on rather than writing
  // out, because the JSON is the load proof for the video.
  //
  // A3: the comparison is `<=`, not `<`. With a strict `<` two **equal** samples
  // passed, so a stalled scene was accepted as monotonic — the guard caught the
  // backwards direction and silently allowed the stall direction.
  for (let i = 1; i < samples.length; i += 1) {
    if (samples[i].runTimeS <= samples[i - 1].runTimeS) {
      const previous = samples[i - 1].runTimeS.toFixed(2);
      const current = samples[i].runTimeS.toFixed(2);
      const reason =
        samples[i].runTimeS === samples[i - 1].runTimeS
          ? `the scene's clock did not advance (stalled at ${current}s), so the ` +
            `capture is shorter than the 30s the row requires`
          : `the scene's clock went backwards (${previous}s -> ${current}s) — the ` +
            `page reloaded mid-capture, so M4-fight-30s.webm covers two runs`;
      throw new Error(
        `feel: samples ${i - 1} and ${i} are not strictly increasing: ${reason}`,
      );
    }
  }

  const caps = {
    scene: "13 §10 stress scene (survival, region_verdant_outer, runSeed=1)",
    capturedAt: new Date().toISOString(),
    captureSeconds: 30,
    captureElapsedMs: elapsedMs,
    // The container's own stated length, decoded from the WebM's `Duration`
    // element. It exceeds `captureElapsedMs` by the encoder's tail flush after
    // the last frame (measured ~1.5 s), which is not fight footage — recording
    // both is what lets a reviewer see that the *scene* ran for the 30 s the row
    // names rather than having to trust the larger number or the smaller one.
    containerDurationS: webmDuration,
    samples,
  };
  const json = resolve(PLAYTEST_EVIDENCE, "M4-caps.json");
  writeFileSync(json, `${JSON.stringify(caps, null, 2)}\n`, "utf8");

  const text = [
    `lab: fight (15 §1698)`,
    printFightCounters(counters),
    `samples: ${samples.length} (midpoint + end)`,
    ``,
    `webm: ${relative(REPO, webm)} (${size} bytes)`,
    `capture window: ${(elapsedMs / 1000).toFixed(1)}s of scene time (15 §1698 asks for 30)`,
    `container duration: ${webmDuration === null ? "not stated" : `${webmDuration}s`} (includes the encoder's tail flush)`,
    `caps: ${relative(REPO, json)}`,
    `produced by: pnpm feel --fight`,
  ].join("\n");
  writeFileSync(resolve(PLAYTEST_EVIDENCE, "M4-fight.txt"), `${text}\n`, "utf8");
  process.stdout.write(`${text}\n`);
}

async function main() {
  const { kind, lab, revisionNote } = parseArgs(process.argv.slice(2));
  const { child, port } = await startDevServer();
  let browser;
  let context;
  try {
    browser = await chromium.launch();
    if (kind === "fight") {
      // `15` §1698 requires a continuous video, so the context is created with
      // video recording on and a viewport that matches the harness's own (1288 ×
      // 1500 would letterbox; the clip wants the fight, not the page furniture).
      context = await browser.newContext({
        viewport: { width: 1288, height: 900 },
        recordVideo: { dir: resolve(PLAYTEST_EVIDENCE, ".video"), size: { width: 1288, height: 900 } },
      });
    } else {
      context = await browser.newContext({ viewport: { width: 1288, height: 1500 } });
    }
    const page = await context.newPage();
    page.__port = port;
    const consoleErrors = [];
    page.on("pageerror", (err) => consoleErrors.push(String(err)));

    if (kind === "fight") {
      await runFight(page, context, consoleErrors);
      context = undefined; // closed inside runFight, after the video flushed
    } else if (kind === "stress") {
      await runStress(page, consoleErrors);
    } else {
      await runLegacyLab(page, lab, consoleErrors, revisionNote);
    }
  } finally {
    if (context) await context.close().catch(() => {});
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
    process.stderr.write(`${err instanceof Error ? err.message : `feel: ${String(err)}`}\n`);
    process.exit(1);
  },
);