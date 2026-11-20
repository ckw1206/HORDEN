/**
 * R-5.18 `LOS_QUERY_BUDGET_MS`: the cost of the line-of-sight query per tick, reported and never
 * gated (`13` §12). The scene is the R-11.14 stress load: 250 candidates within the longest
 * ability range of a caster, every one of the 4 active slots (R-5.1) asking about every one of
 * them on every tick, on the region with the most line-of-sight blockers. That is the most the
 * query can be asked per tick (it is 1,000 queries; a real tick asks a small share of them,
 * counted in `los-query-count.test.ts`, which gates the real load against the budget).
 */
import { describe, expect, it } from "vitest";
import { MAP_DEFS, requireRegion, type RegionKey } from "@/content/maps";
import { MAX_ENEMIES_ALIVE } from "@/content/balance";
import { SLOTS_ACTIVE_MAX } from "@/content/abilities";
import { PLAYER_CAPSULE_HEIGHT_M } from "@/content/player";
import { segmentBlocksLineOfSight, staticSetFor } from "@/sim/world";

const TICKS = 600;
const RANGE_M = 20;
const RAY_Y = PLAYER_CAPSULE_HEIGHT_M / 2;

describe("line-of-sight cost probe (R-5.18, reported not gated)", () => {
  it("measures ms per tick at 250 candidates and 4 slots", () => {
    let best: { id: string; blockers: number } | null = null;
    for (const map of MAP_DEFS) {
      for (const id of map.regions.keys()) {
        const set = staticSetFor(requireRegion(id as RegionKey));
        const blockers = set.volumes.filter((v) => v.blocksLineOfSight).length;
        if (best === null || blockers > best.blockers) best = { id, blockers };
      }
    }
    const region = requireRegion(best!.id as RegionKey);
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
      const r = rand() * RANGE_M;
      tx[i] = cx + Math.cos(a) * r;
      tz[i] = cz + Math.sin(a) * r;
    }
    const msPerTick = new Float64Array(TICKS);
    let blocked = 0;
    for (let t = 0; t < TICKS; t += 1) {
      const start = performance.now();
      for (let s = 0; s < SLOTS_ACTIVE_MAX; s += 1) {
        for (let i = 0; i < MAX_ENEMIES_ALIVE; i += 1) {
          if (segmentBlocksLineOfSight(set, cx, cz, tx[i]!, tz[i]!, RAY_Y)) blocked += 1;
        }
      }
      msPerTick[t] = performance.now() - start;
    }
    const sorted = Array.from(msPerTick).sort((a, b) => a - b);
    const mean = sorted.reduce((a, b) => a + b, 0) / TICKS;
    const p95 = sorted[Math.floor(TICKS * 0.95)]!;
    const per1000 = `${SLOTS_ACTIVE_MAX * MAX_ENEMIES_ALIVE} queries/tick`;
    console.log(
      `LOS_PROBE region=${best!.id} blockers=${best!.blockers} ${per1000} mean=${mean.toFixed(4)}ms p95=${p95.toFixed(4)}ms per-query=${((mean * 1000) / (SLOTS_ACTIVE_MAX * MAX_ENEMIES_ALIVE)).toFixed(3)}us budget=0.10ms`,
    );
    expect(blocked).toBeGreaterThan(0);
    expect(Number.isFinite(mean)).toBe(true);
  });
});
