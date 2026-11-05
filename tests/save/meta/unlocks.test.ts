/**
 * `unlocks.ts` — the D3 merge invariant: "sorted, unique"
 * (`12-save.md:95`, §5.4 `:552`), starter present (§5.4 `:551`, R-15.7
 * `01-core-rules.md:815`), one-way never revoked (R-15.7 `:818`), idempotent
 * (merging the result again changes nothing). Determinism is asserted by
 * construction: two different insertion orders of the same SET must produce
 * byte-identical output (the default sort is UTF-16 code-unit order —
 * locale- and insertion-independent, the rationale recorded in
 * `validate.ts:529-531`).
 */

import { describe, expect, it } from "vitest";
import { mergeUnlocks, STARTER_CREATURE_ID } from "@/services/save/unlocks";
import { clone } from "./fixtures";

describe("mergeUnlocks — sorted + unique (12-save.md:95, §5.4 :552)", () => {
  it("merges, dedupes an id present on both sides, and sorts the result", () => {
    expect(mergeUnlocks(["brine", "emberling"], ["emberling", "aquafin"])).toEqual([
      "aquafin",
      "brine",
      "emberling",
    ]);
  });

  it("duplicates INSIDE owned are collapsed too (the merge re-canonicalises, not just appends)", () => {
    expect(mergeUnlocks(["emberling", "emberling", "zephyr"], [])).toEqual(["emberling", "zephyr"]);
  });

  it("sorts by UTF-16 code units — uppercase ids sort before lowercase (the invariant's own order)", () => {
    expect(mergeUnlocks(["zephyr", "Ember", "brine"], ["emberling"])).toEqual([
      "Ember",
      "brine",
      "emberling",
      "zephyr",
    ]);
  });

  it("determinism: two insertion orders of the same set merge to the same array", () => {
    const a = mergeUnlocks(["c", "a"], ["b", "emberling"]);
    const b = mergeUnlocks(["a", "b"], ["emberling", "c"]);
    expect(a).toEqual(b);
  });
});

describe("mergeUnlocks — the starter is never revocable (§5.4 :551; R-15.7 :815)", () => {
  it("the empty merge is exactly the starter", () => {
    expect(mergeUnlocks([], [])).toEqual([STARTER_CREATURE_ID]);
  });

  it("a merge over a list that LOST the starter adds it back, like the load repair", () => {
    expect(mergeUnlocks(["aquafin"], [])).toEqual(["aquafin", STARTER_CREATURE_ID]);
  });

  it("an earned copy of the starter never duplicates it", () => {
    expect(mergeUnlocks([STARTER_CREATURE_ID], [STARTER_CREATURE_ID])).toEqual([
      STARTER_CREATURE_ID,
    ]);
  });
});

describe("mergeUnlocks — one-way and idempotent (R-15.7 :818; the merge is a set union)", () => {
  it("every input id survives — the merge only ADDS", () => {
    const owned = ["emberling", "old_boss_creature", "zz"];
    const earned = ["aquafin", "thornback"];
    const merged = mergeUnlocks(owned, earned);
    for (const id of [...owned, ...earned]) {
      expect(merged).toContain(id);
    }
  });

  it("merging twice with the same payload equals merging once", () => {
    const once = mergeUnlocks(["emberling", "m"], ["n", "a"]);
    expect(mergeUnlocks(once, ["n", "a"])).toEqual(once);
  });

  it("merging the canonical result with nothing changes nothing", () => {
    const once = mergeUnlocks(["b"], ["a"]);
    expect(mergeUnlocks(once, [])).toEqual(once);
  });
});

describe("mergeUnlocks — purity", () => {
  it("input arrays are never mutated", () => {
    const owned = ["zeta", "beta"];
    const earned = ["alpha"];
    const ownedBefore = clone(owned);
    const earnedBefore = clone(earned);
    const merged = mergeUnlocks(owned, earned);
    expect(owned).toEqual(ownedBefore);
    expect(earned).toEqual(earnedBefore);
    expect(merged).not.toBe(owned);
  });
});
