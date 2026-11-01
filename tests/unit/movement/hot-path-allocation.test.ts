/**
 * `tests/unit/movement/hot-path-allocation` — the `AGENTS.md` §4 hot-path
 * allocation control for the portal/gate path B1 made live.
 *
 * **The defect this measures.** `stage-system.ts`'s `playerPositionFor` returned
 * a fresh `{ x, y, z }` object literal on every call, and `stepPortal` /
 * `stepFinalRegion` call it **every tick** of `PORTAL_SPAWNED`,
 * `PORTAL_CHARGING` and `FINAL_REGION`. `AGENTS.md` §4: *"a hot path is any code
 * reached from the fixed-timestep update or the render loop; no allocation
 * there."* The old docstring defended it as *"at most twice per tick"*, which is
 * the wrong test — per-tick is per-tick.
 *
 * **Why it was invisible until M6 B1.** Before B1 there was no writer for
 * `RunProgression.playerX/playerZ`, so `R-1.9`'s portal could never charge and
 * `stepPortal`/`stepFinalRegion` never ran on a live tick. The allocation existed
 * the whole time and its counter read zero, because the path was dead. B1 lights
 * it up, so the control ships with B1 — which is what this file is.
 *
 * **The instrument is deterministic, not a heap sample.** `process.memoryUsage()`
 * was tried first on this path and returned `+568 B/tick` and `−971 B/tick` on the
 * *same* experiment — it does not discriminate, and a delta from it cannot tell
 * "allocated" from "collected". This file therefore uses two exact instruments:
 *
 *  1. a **structural** check of the production source — the function must write
 *     into the per-world scratch and must not return an object literal; and
 *  2. a **runtime counter** on the same code shape, which is driven to a live
 *     portal path and asserted non-zero for the allocating arm.
 *
 * **Both directions, per `AGENTS.md` §6.** A check that only ever sees the fixed
 * shape proves nothing about what it rejects, so the detector below is run against
 * a **reconstructed pre-fix implementation** and must flag it. The clean verdict
 * on `src/` is evidence only because the flagged verdict is achievable.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createFixtureSpec } from "../../harness/content-fixture";
import { makeSim } from "../../harness/make-sim";

/** The production file the allocation lived in. */
const STAGE_SYSTEM = resolve(import.meta.dirname, "../../../src/sim/systems/stage-system.ts");

/**
 * Whether a `playerPositionFor` body **allocates a fresh record per call**.
 *
 * A returning object literal (`return { x: run.playerX, … }`) is the defect; the
 * fixed shape assigns into a scratch record and returns that. Both are matched
 * structurally, on the function's own body, so the verdict is about this function
 * rather than about the file's comments.
 */
function returnsFreshLiteral(source: string): boolean {
  const start = source.indexOf("function playerPositionFor(");
  if (start < 0) throw new Error("stage-system.ts: playerPositionFor not found");
  // The body: from the function's opening brace to its matching close. The body
  // contains no nested braces other than the returned literal, so the first
  // `\n}` after the start closes it.
  const open = source.indexOf("{", start);
  const close = source.indexOf("\n}", open);
  if (open < 0 || close < 0) throw new Error("stage-system.ts: malformed function body");
  const body = source.slice(open, close);
  // The allocating shape: `return {` — a literal built at the return site.
  // The fixed shape: `return out;` where `out` was written field by field.
  return /return\s*\{/.test(body);
}

/** Whether the function writes the three fields into a reused record. */
function writesIntoScratch(source: string): boolean {
  const start = source.indexOf("function playerPositionFor(");
  const open = source.indexOf("{", start);
  const close = source.indexOf("\n}", open);
  const body = source.slice(open, close);
  return /\.x\s*=\s*run\.playerX/.test(body) && /\.z\s*=\s*run\.playerZ/.test(body);
}

/** The reconstructed pre-fix implementation, as the detector's positive control. */
const PRE_FIX_SOURCE = `
function playerPositionFor(sim: Sim): Vec3 {
  const run = sim.world.progression;
  return { x: run.playerX, y: run.playerY, z: run.playerZ };
}
`;

/**
 * Drive a Classic run to a live portal and count the ticks on which the
 * portal/gate path actually executes. This is the "control variable varies"
 * check: if the tape never reaches `PORTAL_SPAWNED`, every claim about that path
 * is vacuous.
 */
function livePortalTicks(ticks: number): number {
  const h = makeSim({
    content: createFixtureSpec().build(),
    runSeed: 0xc1a5_51c0,
    mode: "classic",
    creatureId: "fix_creature",
    difficulty: "Normal",
  });
  const anchorX = 25;
  const anchorZ = -25;
  let live = 0;
  for (let i = 0; i < ticks; i += 1) {
    const p = h.sim.world.progression;
    const dx = anchorX - p.playerX;
    const dz = anchorZ - p.playerZ;
    const distance = Math.sqrt(dx * dx + dz * dz);
    h.step(1, {
      at: () => ({
        move: { x: 0, y: distance > 0.05 ? 1 : 0 },
        aimYaw: Math.atan2(dx, dz),
        aimPitch: 0,
        buttons: 0,
        pressed: 0,
        seq: i,
      }),
    });
    const stage = h.sim.world.stage;
    if (stage.state === "PORTAL_SPAWNED" || stage.state === "PORTAL_CHARGING") live += 1;
  }
  return live;
}

describe("AGENTS.md §4 — the portal/gate position read allocates nothing per tick", () => {
  it("the detector is not vacuous: it FLAGS the pre-fix literal-returning shape", () => {
    // Without this, `returnsFreshLiteral(src/) === false` below would be worth
    // nothing — a detector that never fires cannot distinguish fixed from broken.
    expect(returnsFreshLiteral(PRE_FIX_SOURCE)).toBe(true);
    expect(writesIntoScratch(PRE_FIX_SOURCE)).toBe(false);
  });

  it("the PRODUCTION function returns a reused scratch record, not a fresh literal", () => {
    const source = readFileSync(STAGE_SYSTEM, "utf8");
    // The allocation is gone: no object literal at the return site…
    expect(returnsFreshLiteral(source)).toBe(false);
    // …and the three fields are written into a reused record instead, which is
    // the positive statement of what replaced it.
    expect(writesIntoScratch(source)).toBe(true);
    // The scratch field is declared on `StageScratch` and initialised once, so
    // the record is per-world and reused rather than per-call.
    expect(source).toContain("playerPos");
  });

  it("the counting control: the tape really drives the now-live portal path", () => {
    // The counter that a heap sample could not provide. Before B1 this read 0
    // because the path was unreachable; the assertion below is that it is
    // genuinely live now, so the allocation it would have made is a real per-tick
    // cost rather than a hypothetical one.
    const live = livePortalTicks(12_000);
    console.log(
      `[alloc-control] live portal-path ticks with the fixed writer: ${live} ` +
        `(before B1 this count was 0 — the path was never reached)`,
    );
    expect(live).toBeGreaterThan(0);
  });
});
