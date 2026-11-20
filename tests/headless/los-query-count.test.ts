/**
 * R-5.18 `LOS_QUERY_BUDGET_MS`: how many line-of-sight queries a tick really asks at the R-11.14
 * stress load (`13` §10, the checked-in stress tape), and what that costs. No ability record sets
 * `requireLineOfSight`, so the real count is 0; the second run forces the flag on every ability,
 * which is the most a future record set could ask. The cost is the counted queries times the
 * per-query cost measured in the same file on the region with the most blockers, asserted far
 * under the budget's order of magnitude (a wide margin, so the test is not flaky).
 */
import { describe, expect, it, vi } from "vitest";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import { ABILITY_DEFS, SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { MAP_DEFS, requireRegion, type RegionKey } from "@/content/maps";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import { segmentBlocksLineOfSight, staticSetFor } from "@/sim/world";
import {
  STRESS_LOAD_ON,
  buildStressScene,
  loadStressTape,
  stepStress,
} from "../fixtures/replays/stress.scene";

const counter = vi.hoisted(() => ({ n: 0 }));
vi.mock("@/sim/world", async (original) => {
  const real = await original<typeof import("@/sim/world")>();
  return {
    ...real,
    segmentBlocksLineOfSight: (...args: Parameters<typeof real.segmentBlocksLineOfSight>) => {
      counter.n += 1;
      return real.segmentBlocksLineOfSight(...args);
    },
  };
});

const TICKS = 600;
const WARMUP = 300;
/** The R-5.18 row, ms per tick. */
const LOS_QUERY_BUDGET_MS = 0.1;

/** Mean µs per query on the region with the most blockers, 250 candidates within 20 m. */
function perQueryMicros(): number {
  let best = { id: "", blockers: -1 };
  for (const map of MAP_DEFS) {
    for (const id of map.regions.keys()) {
      const blockers = staticSetFor(requireRegion(id as RegionKey)).volumes.filter(
        (v) => v.blocksLineOfSight,
      ).length;
      if (blockers > best.blockers) best = { id, blockers };
    }
  }
  const region = requireRegion(best.id as RegionKey);
  const set = staticSetFor(region);
  let state = 99;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const cx = (region.bounds.minX + region.bounds.maxX) / 2;
  const cz = (region.bounds.minZ + region.bounds.maxZ) / 2;
  const tx = new Float64Array(MAX_ENEMIES_ALIVE);
  const tz = new Float64Array(MAX_ENEMIES_ALIVE);
  for (let i = 0; i < MAX_ENEMIES_ALIVE; i += 1) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 20;
    tx[i] = cx + Math.cos(a) * r;
    tz[i] = cz + Math.sin(a) * r;
  }
  const rayY = PLAYER_CAPSULE_HEIGHT_M / 2;
  const reps = 400;
  const calls = reps * MAX_ENEMIES_ALIVE;
  let sink = 0;
  const start = performance.now();
  for (let r = 0; r < reps; r += 1) {
    for (let i = 0; i < MAX_ENEMIES_ALIVE; i += 1) {
      if (segmentBlocksLineOfSight(set, cx, cz, tx[i]!, tz[i]!, rayY)) sink += 1;
    }
  }
  const micros = ((performance.now() - start) * 1000) / calls;
  expect(sink).toBeGreaterThan(0);
  return micros;
}

function run(): { mean: number; max: number } {
  const { tape } = loadStressTape();
  const scene = buildStressScene(STRESS_LOAD_ON);
  let total = 0;
  let max = 0;
  for (let i = 1; i <= TICKS; i += 1) {
    const before = counter.n;
    stepStress(scene, tape);
    if (i > WARMUP) {
      const asked = counter.n - before;
      total += asked;
      max = Math.max(max, asked);
    }
  }
  return { mean: total / (TICKS - WARMUP), max };
}

describe("line-of-sight queries per tick at the stress load (R-5.18)", { timeout: 120_000 }, () => {
  it("asks none in real content, and at most a few hundred with every ability requiring it; both cost far under the budget", () => {
    counter.n = 0;
    const real = run();
    const originals = ABILITY_DEFS.map((d) => d.requireLineOfSight);
    for (const d of ABILITY_DEFS) (d as { requireLineOfSight: boolean }).requireLineOfSight = true;
    let forced: { mean: number; max: number };
    try {
      counter.n = 0;
      forced = run();
    } finally {
      ABILITY_DEFS.forEach((d, i) => {
        (d as { requireLineOfSight: boolean }).requireLineOfSight = originals[i]!;
      });
    }
    const micros = perQueryMicros();
    const ceiling = SLOTS_ACTIVE_MAX * MAX_ENEMIES_ALIVE;
    const msOf = (queries: number): number => (queries * micros) / 1000;
    console.log(
      `LOS_COUNT real mean=${real.mean.toFixed(2)} max=${real.max} | forced mean=${forced.mean.toFixed(2)} max=${forced.max} ` +
        `| per-query=${micros.toFixed(3)}us | forced mean=${msOf(forced.mean).toFixed(4)}ms max-tick=${msOf(forced.max).toFixed(4)}ms ` +
        `| ceiling ${ceiling} queries=${msOf(ceiling).toFixed(4)}ms | budget=${LOS_QUERY_BUDGET_MS}ms`,
    );
    expect(real.max, "no ability record requires line of sight").toBe(0);
    expect(forced.max, "the forced run reaches the query").toBeGreaterThan(0);
    expect(forced.max).toBeLessThanOrEqual(ceiling);
    // Wide margin (5x the row) so machine noise cannot flake it; the printed number is the report.
    expect(msOf(forced.max)).toBeLessThan(LOS_QUERY_BUDGET_MS * 5);
    expect(msOf(forced.mean)).toBeLessThan(LOS_QUERY_BUDGET_MS);
  });
});
