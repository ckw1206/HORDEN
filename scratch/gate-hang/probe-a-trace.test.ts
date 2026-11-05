/**
 * Probe A — localize the GATE_ENCOUNTER-entry hang to one registered system.
 *
 * Replays test 1's exact config (seed 0x0f0f0f0f, Normal, re-clocked tape) to
 * tick 19,891, then runs ONE tick with per-system enter/exit file-appends.
 * The last "ENTER <id>" without its "EXIT" names the hung system. Never commit.
 */
import { it } from "vitest";
import { appendFileSync, writeFileSync } from "node:fs";
import { makeSim, type SimHarness } from "../../tests/harness/make-sim";
import { createFixtureSpec } from "../../tests/harness/content-fixture";
import { campaignTape } from "../../tests/harness/driving-tape";
import { REGISTRY } from "@/sim/systems/registry";

const OUT = "/Users/kylewang/projects/HORDEN/scratch/gate-hang/trace-a.log";
const STOP_TICK = 19_891; // run 19,891 plain steps; trace the 19,892nd

// Committed as diagnostic evidence; vitest collects scratch/**, so this runs
// ONLY with HANG_PROBE=1. Without it the suite skips (the probe takes minutes).
const RUN_PROBE = process.env.HANG_PROBE === "1";

(RUN_PROBE ? it : it.skip)("probe A: per-system trace of the gate-entry tick", () => {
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

  // Fast-forward without tracing: chunked h.step is internally 1 tick per call.
  const FF_CHUNKS: number[] = [];
  let left = STOP_TICK;
  for (const c of [1000, 1000]) {
    if (left >= c) {
      FF_CHUNKS.push(c);
      left -= c;
    }
  }
  FF_CHUNKS.push(left);
  for (const chunk of FF_CHUNKS) h.step(chunk, tape);
  appendFileSync(OUT, `fast-forwarded: tick=${h.sim.world.tick}\n`);

  // Snapshot the world state on the edge of the hang.
  const w = h.sim.world;
  const enemyStore = w.stores.byName.get("Enemy") as { slots(): Iterable<number> } | undefined;
  let enemyRows = 0;
  if (enemyStore !== undefined) for (const _ of enemyStore.slots()) enemyRows += 1;
  const bossStore = w.stores.byName.get("Boss") as { slots(): Iterable<number> } | undefined;
  let bossRows = 0;
  if (bossStore !== undefined) for (const _ of bossStore.slots()) bossRows += 1;
  appendFileSync(
    OUT,
    `SNAPSHOT tick=${w.tick} phase=${w.run.phase} stage=${w.stage.state} region=${w.stage.regionIndex} ` +
      `enemyRows=${enemyRows} bossRows=${bossRows} waveIdx=${w.stage.waveIndex} ` +
      `budget=${(w.budget as unknown as { budget: number }).budget} ` +
      `player=(${w.progression.playerX.toFixed(2)},${w.progression.playerZ.toFixed(2)}) ` +
      `alive=${w.handles.aliveCount}\n`,
  );

  // Install per-system enter/exit tracing.
  let tracing = true;
  const originals: Array<{ id: string; order: number; run: (sim: never, input: never) => void }> = [];
  for (const def of REGISTRY.defs) {
    const d = def as unknown as { id: string; order: number; run: (sim: never, input: never) => void };
    originals.push({ id: d.id, order: d.order, run: d.run });
    const orig = d.run;
    const id = d.id;
    d.run = function (sim: never, input: never): void {
      if (tracing) {
        appendFileSync(OUT, `ENTER ${id} order=${d.order}\n`);
        orig.call(this, sim, input);
        appendFileSync(OUT, `EXIT  ${id}\n`);
      } else {
        orig.call(this, sim, input);
      }
    };
  }

  for (let k = 0; k < 20; k += 1) {
    appendFileSync(
      OUT,
      `--- traced tick ${w.tick + 1} (state=${h.sim.world.stage.state} on entry)\n`,
    );
    h.step(1, tape); // <-- the GATE_ENCOUNTER-entry step: expected never to return
    appendFileSync(
      OUT,
      `--- traced step RETURNED tick=${h.sim.world.tick} state=${h.sim.world.stage.state}\n`,
    );
  }
  tracing = false;
  appendFileSync(OUT, `--- all traced steps returned tick=${h.sim.world.tick}\n`);
  for (let i = 0; i < originals.length; i += 1) {
    (REGISTRY.defs[i] as unknown as { run: unknown }).run = originals[i]!.run;
  }
}, 280_000);
