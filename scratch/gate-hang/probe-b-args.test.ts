/**
 * Probe B — argument-level trace inside TargetingSystem, on the hang tick.
 *
 * Same replay as probe A (seed 0x0f0f0f0f, Normal, re-clocked tape -> tick 19,891),
 * then instruments the OBJECT instances TargetingSystem reaches for (grid methods,
 * store methods) with enter/exit + argument logs, and runs the next steps.
 * The last log line names the call that never returns and its arguments.
 * Never commit.
 */
import { it } from "vitest";
import { appendFileSync, writeFileSync } from "node:fs";
import { makeSim, type SimHarness } from "../../tests/harness/make-sim";
import { createFixtureSpec } from "../../tests/harness/content-fixture";
import { campaignTape } from "../../tests/harness/driving-tape";
import { REGISTRY } from "@/sim/systems/registry";

const OUT = "/Users/kylewang/projects/HORDEN/scratch/gate-hang/trace-b.log";
const STOP_TICK = 19_891;

function fmt(v: unknown): string {
  return typeof v === "number" ? String(v) : JSON.stringify(v);
}

// Committed as diagnostic evidence; vitest collects scratch/**, so this runs
// ONLY with HANG_PROBE=1. Without it the suite skips (the probe takes minutes).
const RUN_PROBE = process.env.HANG_PROBE === "1";

(RUN_PROBE ? it : it.skip)("probe B: argument-level trace of the gate-entry tick", () => {
  writeFileSync(OUT, `--- start ${new Date().toISOString()}\n`);
  const h: SimHarness = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0x0f0f_0f0f,
    mode: "classic",
    creatureId: "emberling",
    difficulty: "Normal",
  });
  const tape = campaignTape(
    () => ({ x: h.sim.world.progression.playerX, z: h.sim.world.progression.playerZ }),
    h.sim,
  );

  // Fast-forward to the edge.
  for (let remaining = STOP_TICK; remaining > 0; remaining -= 1000) {
    h.step(Math.min(1000, remaining), tape);
  }
  const w = h.sim.world;
  appendFileSync(
    OUT,
    `SNAPSHOT tick=${w.tick} stage=${w.stage.state} region=${w.stage.regionIndex} ` +
      `player=(${w.progression.playerX.toFixed(2)},${w.progression.playerZ.toFixed(2)})\n`,
  );

  // ---- Instrument the objects TargetingSystem touches -------------------------
  let tracing = false;
  const log = (line: string): void => {
    if (tracing) appendFileSync(OUT, `tick=${w.tick} ${line}\n`);
  };

  const grid = w.spatialHash as unknown as {
    queryRadius(x: number, z: number, r: number, out: { length: number }): unknown;
    insert(h: unknown, x: number, z: number): unknown;
    clear(): unknown;
  };
  const origQR = grid.queryRadius;
  const origInsert = grid.insert;
  const origClear = grid.clear;
  let insertN = 0;
  grid.queryRadius = function (x: number, z: number, r: number, out: { length: number }): unknown {
    const minCell = Math.floor((x - r) / 4);
    const cellSpan = Math.floor((x + r) / 4) - minCell + 1;
    log(`QR-ENTER x=${fmt(x)} z=${fmt(z)} r=${fmt(r)} cellSpan=${cellSpan}`);
    const res = origQR.call(this, x, z, r, out);
    log(`QR-EXIT  len=${out.length}`);
    return res;
  };
  grid.insert = function (hh: unknown, x: number, z: number): unknown {
    insertN += 1;
    if (tracing && (insertN === 1 || insertN % 50 === 0)) {
      log(`INSERT#${insertN} h=${fmt(hh)} x=${fmt(x)} z=${fmt(z)}`);
    }
    if (tracing && insertN === 1) log(`(insert logging active)`);
    return origInsert.call(this, hh, x, z);
  };
  grid.clear = function (): unknown {
    log(`GRID-CLEAR n_prev=${insertN}`);
    insertN = 0;
    return origClear.call(this);
  };

  // The Transform store whose forEachRow rebuildSpatialHash sweeps.
  const transform = w.stores.byName.get("Transform") as unknown as {
    forEachRow(fn: (i: number, row: Record<string, number>) => void): void;
    place(i: number, p: { x: number; z: number }, rotY: number): void;
  };
  const origFor = transform.forEachRow;
  const origPlace = transform.place;
  transform.forEachRow = function (fn: (i: number, row: Record<string, number>) => void): void {
    log("FOR-ENTER");
    origFor.call(this, (i, row) => {
      if (tracing && (i === 0 || i > 251)) log(`FOR row i=${i} x=${fmt(row.x)} z=${fmt(row.z)}`);
      fn(i, row);
    });
    log("FOR-EXIT");
  };
  transform.place = function (i: number, p: { x: number; z: number }, rotY: number): void {
    log(`T-PLACE i=${i} x=${fmt(p.x)} z=${fmt(p.z)}`);
    return origPlace.call(this, i, p, rotY);
  };

  // The Enemy store used by matchesFilter + buildCandidates filters.
  const enemy = w.stores.byName.get("Enemy") as unknown as {
    get(i: number): Record<string, number> | undefined;
  };
  const origEnemyGet = enemy.get;
  enemy.get = function (i: number): Record<string, number> | undefined {
    return origEnemyGet.call(this, i);
  };

  // The Target store write side.
  const target = w.stores.byName.get("Target") as unknown as {
    setTarget(i: number, t: number, l: number): void;
  };
  const origSetTarget = target.setTarget;
  target.setTarget = function (i: number, t: number, l: number): void {
    log(`TGT-SET req=${i} handle=${t}`);
    return origSetTarget.call(this, i, t, l);
  };

  // The target-requests channel.
  const requests = h.sim.targetRequests;
  appendFileSync(OUT, `requests_len_at_stop=${requests.length}\n`);

  // System-level trace.
  let tickTrace = true;
  for (const def of REGISTRY.defs) {
    const d = def as unknown as {
      id: string;
      order: number;
      run: (sim: never, input: never) => void;
    };
    const orig = d.run;
    d.run = function (sim: never, input: never): void {
      if (tickTrace) appendFileSync(OUT, `ENTER ${d.id}\n`);
      orig.call(this, sim, input);
      if (tickTrace) appendFileSync(OUT, `EXIT  ${d.id}\n`);
    };
  }

  tickTrace = tracing; // system-level trace on during hang steps only
  tracing = true;
  for (let k = 0; k < 10; k += 1) {
    tracing = true;
    appendFileSync(OUT, `--- step from tick=${w.tick} state=${w.stage.state} ---\n`);
    h.step(1, tape);
    tracing = false;
    appendFileSync(OUT, `--- returned tick=${w.tick} state=${w.stage.state} ---\n`);
  }
}, 290_000);
