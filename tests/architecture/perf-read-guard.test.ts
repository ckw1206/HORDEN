import { describe, expect, it } from "vitest";
import { COMPILER_TEST_TIMEOUT_MS, compileEvasion, type Evasion } from "./perf-read-guard";

/**
 * The `PerfCounters` write-only rule, enforced **structurally** (`13` §11.2/§11.4,
 * `R-16.3`; `AGENTS.md` §3). T34 Fix 3 replaced the syntactic scan — which two
 * reviewers independently evaded — with a type-level guarantee: `Sim.perf` is a
 * {@link import("@/core/perf").PerfCounterSink}, whose only members are
 * `void`-returning set methods. No expression over a sink yields a counter value,
 * so a read cannot be written at all.
 *
 * **This test drives the real compiler.** Each named evasion is compiled as a
 * module importing the real `@/core/perf` and `@/sim` types; the assertion is
 * `tsc`'s verdict, not a regex. The six evasions the reviewers named, plus a
 * legal-write control proving the check is not over-broad, are all here.
 */
const SIX_EVASIONS: readonly Evasion[] = [
  {
    name: "destructuring",
    mustFail: true,
    source: `
      import type { PerfCounterSink } from "@/core/perf";
      export function tune(perf: PerfCounterSink): number {
        const { activeEntities } = perf;
        return activeEntities > 0 ? 60 : 30;
      }
    `,
  },
  {
    name: "computed non-literal key",
    mustFail: true,
    source: `
      import type { PerfCounterSink } from "@/core/perf";
      export function tune(perf: PerfCounterSink, key: string): number {
        const byLiteral = perf["hotPathAllocs"];
        const byVariable = perf[key];
        return byLiteral > 0 || byVariable > 0 ? 60 : 30;
      }
    `,
  },
  {
    name: "spread",
    mustFail: true,
    source: `
      import type { PerfCounterSink } from "@/core/perf";
      export function tune(perf: PerfCounterSink): number {
        const copy = { ...perf };
        return copy.hotPathAllocs > 0 ? 60 : 30;
      }
    `,
  },
  {
    name: "whole-object pass-through",
    mustFail: true,
    source: `
      import type { PerfCounterSink } from "@/core/perf";
      function tuned(perf: PerfCounterSink): number {
        return perf.activeEntities > 0 ? 60 : 30;
      }
      export function run(perf: PerfCounterSink): number {
        return tuned(perf);
      }
    `,
  },
  {
    name: "alias through a local",
    mustFail: true,
    source: `
      import type { PerfCounterSink } from "@/core/perf";
      export function tune(perf: PerfCounterSink): number {
        const alias = perf;
        return alias.activeProjectiles > 0 ? 60 : 30;
      }
    `,
  },
  {
    name: "read via a helper in another file",
    mustFail: true,
    source: `
      import type { PerfCounterSink } from "@/core/perf";
      // A helper in another file, typed to the sink — it can only call methods.
      function readCount(perf: PerfCounterSink): number {
        return perf.hotPathAllocs;
      }
      export function tune(perf: PerfCounterSink): number {
        return readCount(perf) > 0 ? 60 : 30;
      }
    `,
  },
];

const LEGAL_WRITE: Evasion = {
  name: "legal write through the sink (control)",
  mustFail: false,
  source: `
    import type { PerfCounterSink } from "@/core/perf";
    export function record(perf: PerfCounterSink, live: number): void {
      perf.setActiveEntities(live);
      perf.setActiveProjectiles(0);
      perf.setProjectileDroppedSpawns(1);
      perf.setPoolGrowthEvents(0);
      perf.setHotPathAllocs(0);
    }
  `,
};

describe("PerfCounters write-only — structural enforcement (13 §11.2, R-16.3)", () => {
  for (const evasion of SIX_EVASIONS) {
    it(
      `rejects the evasion: ${evasion.name}`,
      () => {
        const result = compileEvasion(evasion.source);
        expect(
          result.ok,
          `evasion "${evasion.name}" compiled clean — the sink did not stop it:\n${result.output}`,
        ).toBe(false);
      },
      COMPILER_TEST_TIMEOUT_MS,
    );
  }

  it(
    "does not reject the legitimate write path (the over-broad direction)",
    () => {
      const result = compileEvasion(LEGAL_WRITE.source);
      expect(result.ok, `a legal write was rejected:\n${result.output}`).toBe(true);
    },
    COMPILER_TEST_TIMEOUT_MS,
  );

  it(
    "pins the real Sim.perf to the write-only sink (the type Sim actually exposes)",
    () => {
      // `Sim["perf"]` is the sink, so a read through a real `Sim` is a type error —
      // this is the wiring check, not just the interface in isolation.
      const read = compileEvasion(`
      import type { Sim } from "@/sim";
      declare const sim: Sim;
      export function tune(): number {
        return sim.perf.activeEntities > 0 ? 60 : 30;
      }
    `);
      expect(read.ok, `Sim.perf allowed a read:\n${read.output}`).toBe(false);

      // And the legitimate write through a real Sim compiles.
      const write = compileEvasion(`
      import type { Sim } from "@/sim";
      declare const sim: Sim;
      export function record(live: number): void {
        sim.perf.setActiveEntities(live);
      }
    `);
      expect(write.ok, `Sim.perf rejected a legal write:\n${write.output}`).toBe(true);
    },
    COMPILER_TEST_TIMEOUT_MS,
  );
});
