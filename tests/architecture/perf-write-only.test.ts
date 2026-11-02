import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { relative } from "node:path";
import { sourceFiles } from "./import-graph";
import { detectCounterReads, detectReadSideEscapes } from "./perf-write-only";

/**
 * The `PerfCounters` write-only rule (`13` §11.2/§11.4, `R-16.3`; `AGENTS.md`
 * §3: *"if a check does not exist yet, writing it is part of the change that
 * needs it"*). T30's review proved the rule had no check by inserting a sim
 * function that **read** a counter and branched on it, with every architecture
 * test still green.
 *
 * **Both directions are asserted** (`AGENTS.md` §6):
 *  - the real `src/sim/**` tree must contain **no** counter read (green);
 *  - a planted read must be **found** (red) — a check that never fails is the
 *    defect this replaces;
 *  - the legitimate write path must **not** be flagged (the over-broad failure
 *    direction).
 */
describe("PerfCounters write-only (13 §11.2, R-16.3)", () => {
  it("no src/sim source reads a perf counter", () => {
    const violations = sourceFiles("src")
      .filter((f) => f.startsWith("src/sim/"))
      .flatMap((f) => detectCounterReads(f, readFileSync(f, "utf8")));

    expect(
      violations.map((v) => `${v.file}:${v.line} ${v.text}`),
      "sim systems increment counters; they never read one (R-16.3)",
    ).toEqual([]);
  });

  it("finds a planted counter READ used in a branch (the red direction)", () => {
    // `poolGrowthEvents` rather than the deleted `hotPathAllocs` (M7.5 Job 3):
    // the fixture must plant a read of a counter that still exists, or it stops
    // proving the detector works. The detector's key list is now derived from
    // `core/perf`'s owner (`perf-write-only.ts`), so this fixture and that list
    // cannot drift apart unnoticed again.
    const source = `
      export function tuned(perf: PerfCounters): number {
        if (perf.poolGrowthEvents > 0) return 60;
        return 30;
      }
    `;
    const reads = detectCounterReads("src/sim/systems/planted.ts", source);
    expect(reads.length).toBeGreaterThan(0);
    expect(reads[0]!.text).toContain("perf.poolGrowthEvents");
  });

  it("does not flag the legitimate write path (the over-broad direction)", () => {
    const source = `
      export function record(perf: PerfCounters, live: number): void {
        perf.activeEntities = live;
        perf.activeProjectiles = 0;
        perf.projectileDroppedSpawns += 1;
        perf.poolGrowthEvents = perf.poolGrowthEvents;
      }
    `;
    const reads = detectCounterReads("src/sim/systems/writer.ts", source);
    // `perf.poolGrowthEvents = perf.poolGrowthEvents` is a self-assignment whose
    // LEFT side is a write; the RIGHT side is a read and IS flagged — a write
    // that reads its own value is still a read. So exactly one read is expected,
    // and none of the plain writes are.
    expect(reads.map((r) => r.text)).toEqual(["perf.poolGrowthEvents"]);
  });

  it("the write only source in the tree is the snapshot producer's refresh", () => {
    const file = sourceFiles("src").find((f) => f.endsWith("publish-render-snapshot.ts"));
    expect(file, "the sim's write side lives in publish-render-snapshot.ts").toBeDefined();
    const text = readFileSync(file!, "utf8");
    // The write side is present (assignments to counters) and reads none.
    expect(detectCounterReads(relative(".", file!), text)).toEqual([]);
  });

  // T34 Fix 3: the structural guarantee is the type (`Sim.perf` is a
  // `PerfCounterSink`); this is the backstop for the one residual class — an
  // explicit cast or a direct import of the read-capable shape.
  it("no src/sim source reaches the profiler's read side", () => {
    const escapes = sourceFiles("src")
      .filter((f) => f.startsWith("src/sim/"))
      .flatMap((f) => detectReadSideEscapes(f, readFileSync(f, "utf8")));
    expect(
      escapes.map((e) => `${e.file}:${e.line} ${e.text}`),
      "sim code writes through the sink; it never reaches the read side (13 §11.4)",
    ).toEqual([]);
  });

  it("finds a read-side escape in the backstop scan (the red direction)", () => {
    const source = `
      const snap = (sim.perf as unknown as PerfCountersStore).snapshot();
      if (snap.activeEntities > 0) return 60;
    `;
    const escapes = detectReadSideEscapes("src/sim/systems/planted.ts", source);
    expect(escapes.length).toBeGreaterThan(0);
  });

  it("does not flag the legal write surface in the backstop scan", () => {
    const source = `
      import { createPerfCountersStore, type PerfCounterSink } from "@/core/perf";
      const sink: PerfCounterSink = createPerfCountersStore();
      sink.setActiveEntities(3);
    `;
    expect(detectReadSideEscapes("src/sim/bootstrap.ts", source)).toEqual([]);
  });
});
