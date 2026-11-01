import { describe, expect, it } from "vitest";

/**
 * `R-11.16` — the weighted archetype draw — and `R-16.4` — its iteration-order
 * guarantee.
 *
 * Two properties matter and are asserted separately:
 * 1. **The walk is ascending id.** `R-16.4` requires weighted-table draws to walk
 *    in ascending id order; `AGENTS.md` §4 bans relying on `Map` or object-key
 *    order for a gameplay-affecting result.
 * 2. **The draw is reproducible.** Same seed ⇒ same picks, and the same number of
 *    `STREAM_SIM` draws per tick.
 *
 * The gating assertions cover `06` §7.2 step 1's **two** gates —
 * `unlockAtRunTimeS` and affordability — and each is tested **in both
 * directions**, because a one-directional test cannot find a rule that rejects
 * legal input (`AGENTS.md` §6).
 */

import {
  drawArchetype,
  drawsConsumed,
  isEligible,
  NULL_ARCHETYPE_ID,
  type ArchetypeCandidate,
} from "@/sim/spawn";
import { SPAWN_WEIGHT_ARCHETYPE_IDS, spawnWeightFor, spawnWeightTotal } from "@/content/balance";
import type { EnemyDefId } from "@/core/ids";
import { createRngStreams } from "@/core/rng";

/** The five MVP archetypes at their `R-11.2` costs, in ascending id order. */
const CANDIDATES: ArchetypeCandidate[] = [
  { id: "basic_crawler" as EnemyDefId, spawnCost: 1, unlockAtRunTimeS: 0 },
  { id: "explosive_bloom" as EnemyDefId, spawnCost: 2, unlockAtRunTimeS: 0 },
  { id: "fast_skitter" as EnemyDefId, spawnCost: 1, unlockAtRunTimeS: 0 },
  { id: "ranged_spitter" as EnemyDefId, spawnCost: 2, unlockAtRunTimeS: 0 },
  { id: "tank_bulwark" as EnemyDefId, spawnCost: 3, unlockAtRunTimeS: 0 },
];

function stream(seed: number) {
  return createRngStreams(seed).STREAM_SIM;
}

/** A scratch record, recreated per call so tests never share mutable state. */
function newDraw() {
  return { archetypeId: NULL_ARCHETYPE_ID, spawnCost: 0, empty: true };
}

describe("R-16.4 the weight table and its walk order", () => {
  it("R-16.4: SPAWN_WEIGHT_ARCHETYPE_IDS is in ascending id order", () => {
    // The walk order is the whole point of `R-16.4`. Compare against a sorted
    // copy of the ids themselves; a hand-edit that reorders the array fails.
    const ids = [...SPAWN_WEIGHT_ARCHETYPE_IDS];
    const sorted = [...ids].sort();
    expect(ids).toEqual(sorted);
  });

  it("R-11.16: the table's weights match the rulebook's columns", () => {
    // The four `R-11.16` rows, transcribed from the rule and compared to the
    // owner's data. A transcription error in `content/balance/spawn-weights.ts`
    // fails here rather than in review.
    expect(spawnWeightTotal("region1")).toBe(100);
    expect(spawnWeightTotal("region2")).toBe(100);
    expect(spawnWeightTotal("region3")).toBe(100);
    expect(spawnWeightTotal("survival")).toBe(100);

    // Spot-check each row's distinctive column, so a copy-paste of one row into
    // another is caught.
    expect(spawnWeightFor("region1", "basic_crawler" as EnemyDefId)).toBe(40);
    expect(spawnWeightFor("region2", "basic_crawler" as EnemyDefId)).toBe(30);
    expect(spawnWeightFor("region3", "basic_crawler" as EnemyDefId)).toBe(25);
    expect(spawnWeightFor("survival", "basic_crawler" as EnemyDefId)).toBe(35);
    expect(spawnWeightFor("survival", "explosive_bloom" as EnemyDefId)).toBe(10);
    expect(spawnWeightFor("region1", "explosive_bloom" as EnemyDefId)).toBe(5);
  });

  it("R-11.16: an archetype outside the table has weight 0", () => {
    // Elites are never drawn from this table (`06` §6.1 `promotionOnly`), so an
    // elite id must weigh 0 rather than throwing or defaulting to a real weight.
    expect(spawnWeightFor("region1", "elite_alpha" as EnemyDefId)).toBe(0);
    expect(spawnWeightFor("region1", "guardian_rootbeast" as EnemyDefId)).toBe(0);
  });
});

describe("R-11.16 the draw is reproducible", () => {
  it("R-11.16: the same seed produces the same pick", () => {
    // Two independent streams with one seed, drawing from identical inputs, must
    // agree. This is the reproducibility half of `R-16.2`.
    const a = newDraw();
    const b = newDraw();
    drawArchetype(a, CANDIDATES, "region1", 0, 20, stream(42));
    drawArchetype(b, CANDIDATES, "region1", 0, 20, stream(42));
    expect(a.archetypeId).toBe(b.archetypeId);
    expect(a.spawnCost).toBe(b.spawnCost);
    expect(a.empty).toBe(b.empty);
  });

  it("R-11.16/R-16.2: a full sequence of draws is identical seed-to-seed", () => {
    // Reproducibility over a *sequence*, which is what a replay depends on: the
    // stream advances one draw per call, so a divergence shows up as a later
    // pick differing.
    const runA = [];
    const runB = [];
    const rngA = stream(7);
    const rngB = stream(7);
    for (let i = 0; i < 200; i += 1) {
      const da = newDraw();
      const db = newDraw();
      drawArchetype(da, CANDIDATES, "region2", 0, 20, rngA);
      drawArchetype(db, CANDIDATES, "region2", 0, 20, rngB);
      runA.push(da.archetypeId);
      runB.push(db.archetypeId);
    }
    expect(runA).toEqual(runB);
    expect(runA.length).toBe(200);
  });

  it("R-11.16: a different seed produces a different sequence (the control)", () => {
    // The control for the two tests above: if the draw ignored the stream and
    // returned a constant, the same-seed tests would pass vacuously. This asserts
    // the stream actually varies the result.
    const runA = [];
    const runB = [];
    const rngA = stream(1);
    const rngB = stream(999);
    for (let i = 0; i < 200; i += 1) {
      const da = newDraw();
      const db = newDraw();
      drawArchetype(da, CANDIDATES, "region2", 0, 20, rngA);
      drawArchetype(db, CANDIDATES, "region2", 0, 20, rngB);
      runA.push(da.archetypeId);
      runB.push(db.archetypeId);
    }
    expect(runA).not.toEqual(runB);
  });

  it("R-11.16: the draw respects the weights over many samples", () => {
    // With 2000 draws from region 1, `basic_crawler` (weight 40 of 100) should
    // land near 40%. The band is wide enough to be a real assertion and narrow
    // enough that a uniform draw (20%) fails it.
    const rng = stream(2024);
    let basics = 0;
    const total = 2000;
    for (let i = 0; i < total; i += 1) {
      const d = newDraw();
      drawArchetype(d, CANDIDATES, "region1", 0, 20, rng);
      if (d.archetypeId === ("basic_crawler" as EnemyDefId)) basics += 1;
    }
    const frac = basics / total;
    expect(frac).toBeGreaterThan(0.32);
    expect(frac).toBeLessThan(0.48);
  });
});

describe("R-11.16 gating: unlockAtRunTimeS and affordability", () => {
  it("R-11.16: locked input FAILS the unlock gate (illegal direction)", () => {
    // A candidate unlocked at t=60 is not spawnable at t=0 — `06` §7.2 step 1's
    // `unlockAtRunTimeS` gate.
    const locked: ArchetypeCandidate = {
      id: "basic_crawler" as EnemyDefId,
      spawnCost: 1,
      unlockAtRunTimeS: 60,
    };
    expect(isEligible(locked, 0, 100)).toBe(false);
    expect(isEligible(locked, 59.9, 100)).toBe(false);
  });

  it("R-11.16: unlocked input PASSES the gate (sanctioned direction)", () => {
    // The other direction: at exactly the unlock time the candidate is legal.
    const locked: ArchetypeCandidate = {
      id: "basic_crawler" as EnemyDefId,
      spawnCost: 1,
      unlockAtRunTimeS: 60,
    };
    expect(isEligible(locked, 60, 100)).toBe(true);
    expect(isEligible(locked, 61, 100)).toBe(true);
  });

  it("R-11.16: an unaffordable candidate FAILS (illegal direction)", () => {
    const candidate: ArchetypeCandidate = {
      id: "tank_bulwark" as EnemyDefId,
      spawnCost: 3,
      unlockAtRunTimeS: 0,
    };
    expect(isEligible(candidate, 0, 2)).toBe(false);
  });

  it("R-11.16: exactly affordable PASSES; one point short FAILS", () => {
    // The boundary in both directions. `R-11.16` gates on
    // `spawnCost <= accumulator`, so equality is eligible.
    const candidate: ArchetypeCandidate = {
      id: "tank_bulwark" as EnemyDefId,
      spawnCost: 3,
      unlockAtRunTimeS: 0,
    };
    expect(isEligible(candidate, 0, 3)).toBe(true);
    expect(isEligible(candidate, 0, 2.999)).toBe(false);
  });

  it("R-11.16: a locked archetype is never drawn even when affordable", () => {
    // End-to-end through the draw: only the unlocked candidate may come out.
    const candidates: ArchetypeCandidate[] = [
      { id: "basic_crawler" as EnemyDefId, spawnCost: 1, unlockAtRunTimeS: 60 },
      { id: "fast_skitter" as EnemyDefId, spawnCost: 1, unlockAtRunTimeS: 0 },
    ];
    const rng = stream(5);
    for (let i = 0; i < 100; i += 1) {
      const d = newDraw();
      drawArchetype(d, candidates, "region1", 0, 20, rng);
      expect(d.archetypeId).toBe("fast_skitter" as EnemyDefId);
    }
  });

  it("R-11.16: a draw with nothing eligible reports empty and consumes NO draw", () => {
    // `R-16.2`'s reproducibility is over the number of draws a consumer makes. An
    // unaffordable tick must not advance the spawn stream, or the stream position
    // would depend on affordability noise no replay could reproduce.
    const rng = stream(3);
    const before = rng.nextU32();

    const rng2 = stream(3);
    const d = newDraw();
    drawArchetype(d, CANDIDATES, "region1", 0, 0, rng2);
    expect(d.empty).toBe(true);
    expect(d.archetypeId).toBe(NULL_ARCHETYPE_ID);
    // The first draw from the untouched stream must equal the first draw from a
    // stream that was asked to draw nothing.
    expect(rng2.nextU32()).toBe(before);
  });

  it("R-11.16: drawsConsumed reports 1 when eligible and 0 when not", () => {
    expect(drawsConsumed(CANDIDATES, "region1", 0, 20)).toBe(1);
    expect(drawsConsumed(CANDIDATES, "region1", 0, 0)).toBe(0);
    // All five cost >= 1, so an accumulator below the cheapest affords nothing.
    expect(drawsConsumed(CANDIDATES, "region1", 0, 0.5)).toBe(0);
  });

  it("R-11.16: only affordable archetypes are drawn when the budget is tight", () => {
    // With 2 points, `tank_bulwark` (cost 3) is unaffordable and must never
    // appear; the cheap ones must.
    const rng = stream(88);
    const seen = new Set<string>();
    for (let i = 0; i < 300; i += 1) {
      const d = newDraw();
      drawArchetype(d, CANDIDATES, "region1", 0, 2, rng);
      expect(d.empty).toBe(false);
      expect(d.spawnCost).toBeLessThanOrEqual(2);
      seen.add(d.archetypeId as string);
    }
    expect(seen.has("tank_bulwark")).toBe(false);
    expect(seen.size).toBeGreaterThan(0);
  });
});
