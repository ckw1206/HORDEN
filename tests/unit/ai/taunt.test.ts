/**
 * `sim/ai/taunt` (`04` §7.1, `DECISIONS.md` D-453): a summon whose record carries a cleave
 * taunts enemies within its `radiusM`; the nearest wins, ties by ascending entity index, and an
 * enemy out of every reach is not taunted.
 */
import { describe, expect, it } from "vitest";
import { cinderBolt, verdantMaw } from "@/content/abilities";
import { collectTaunters, tauntRadiusOf, tauntTargetInto } from "@/sim/ai/taunt";
import { SummonStore } from "@/sim/combat";
import { EntityTable, RELEASE_NO_STORES } from "@/sim/ecs";
import type { AbilityDefId } from "@/core/ids";

/** A world with `Summon` and `Transform` stubs; summons are `[slot, purpose, x, z]`. */
function world(summons: readonly (readonly [number, string, number, number])[]) {
  const sorted = [...summons].sort((a, b) => a[0] - b[0]);
  const byName = new Map<string, unknown>([
    [
      "Summon",
      {
        liveCount: () => sorted.length,
        slotAt: (rank: number) => sorted[rank]![0],
        get: (i: number) => {
          const s = sorted.find((r) => r[0] === i);
          return s === undefined ? undefined : { purpose: s[1] };
        },
      },
    ],
    [
      "Transform",
      {
        xzOf: (i: number, out: { x: number; z: number }) => {
          const s = sorted.find((r) => r[0] === i);
          if (s === undefined) return false;
          out.x = s[2];
          out.z = s[3];
          return true;
        },
      },
    ],
  ]);
  return { stores: { byName } };
}

const R = verdantMaw.radiusM;
const MAW = verdantMaw.id as string;

describe("guardian taunt (D-453)", () => {
  it("only a summon record with a cleave taunts, with the record's radiusM as its reach", () => {
    expect(R).toBeGreaterThan(0);
    expect(tauntRadiusOf(MAW)).toBe(R);
    expect(tauntRadiusOf(cinderBolt.id)).toBe(0);
    expect(tauntRadiusOf("no_such_ability")).toBe(0);
  });

  it("an enemy within reach is drawn to the guardian; one outside it is not", () => {
    const set = collectTaunters(world([[7, MAW, 10, 0]]));
    expect(set.count).toBe(1);
    const out = { x: -1, z: -1 };
    expect(tauntTargetInto(set, 10 + R * 0.9, 0, out)).toBe(true);
    expect(out).toEqual({ x: 10, z: 0 });
    const untouched = { x: -1, z: -1 };
    expect(tauntTargetInto(set, 10 + R * 1.1, 0, untouched)).toBe(false);
    expect(untouched).toEqual({ x: -1, z: -1 });
  });

  it("the nearest guardian in reach wins; an exact tie goes to the lower entity index", () => {
    const out = { x: 0, z: 0 };
    const near = collectTaunters(
      world([
        [9, MAW, 1, 0],
        [4, MAW, -0.5, 0],
      ]),
    );
    expect(tauntTargetInto(near, 0, 0, out)).toBe(true);
    expect(out.x).toBe(-0.5);

    const tie = collectTaunters(
      world([
        [9, MAW, 1, 0],
        [4, MAW, -1, 0],
      ]),
    );
    expect(tauntTargetInto(tie, 0, 0, out)).toBe(true);
    expect(out.x, "slot 4 sorts first").toBe(-1);
  });

  it("a summon without a cleave is skipped, and a world with no stores has no taunt", () => {
    const set = collectTaunters(world([[3, cinderBolt.id, 0, 0]]));
    expect(set.count).toBe(0);
    expect(tauntTargetInto(set, 0, 0, { x: 0, z: 0 })).toBe(false);
    expect(collectTaunters({ stores: { byName: new Map() } }).count).toBe(0);
  });

  it("AGENTS.md §4: with a guardian live, the walk reuses one set and never calls slots()", () => {
    const store = new SummonStore();
    const handles = new EntityTable(RELEASE_NO_STORES);
    const guardian = handles.alloc();
    store.spawn({
      ownerHandle: handles.alloc(),
      summonHandle: guardian,
      purpose: MAW as AbilityDefId,
      lifetimeTicks: 100,
    });
    store.slots = () => {
      throw new Error("slots() allocates an iterator on the tick path");
    };
    const live = {
      stores: {
        byName: new Map<string, unknown>([
          ["Summon", store],
          [
            "Transform",
            {
              xzOf: (_i: number, out: { x: number; z: number }) => {
                out.x = 2;
                out.z = 0;
                return true;
              },
            },
          ],
        ]),
      },
    };
    const first = collectTaunters(live);
    expect(first.count).toBe(1);
    expect(collectTaunters(live), "the per-world set is reused").toBe(first);
  });
});
