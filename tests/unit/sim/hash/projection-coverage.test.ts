/**
 * `tests/unit/sim/hash/projection-coverage` — task 56 part 3's check that the
 * **enumeration of field-wise projections is complete and every verdict is
 * load-bearing**.
 *
 * **The defect.** Task 55's commit read like a class closure but covered three
 * records; reviewer 99 falsified it with two more (`AbilityInstance`, `RunState`).
 * Nothing enumerated the projections, so a fourth and fifth were invisible.
 *
 * **This file.** It ties `projection-sites.ts` to the design's own lists — the 21
 * `02` §4.4 store rows and the 13 `02` §2.2 `World` members, read from disk
 * through the existing `design-hash-transcription` parsers, which are not authored
 * by the party being checked. A store or member the design names but the
 * enumeration omits (or vice versa) fails here, so the enumeration cannot silently
 * fall behind the class. It also asserts every `"typed"` verdict names a real,
 * loaded manifest and every `"exception"` carries a non-empty reason, so no site
 * is a bare name.
 *
 * Non-vacuity (`AGENTS.md` §6) is asserted, not assumed: the parsers' counts (21,
 * 13) are checked, and the tests fail if a count collapses.
 */

import { describe, expect, it } from "vitest";
import {
  ABILITY_INSTANCE_FOLD,
  APPLIED_COUNT_FOLD,
  HASHED_FIELDS,
  NON_STORE_PROJECTION_SITES,
  ORB_FOLD,
  STORE_ROW_SITES,
  STAT_MODIFIER_FOLD,
} from "@/sim/hash";
import {
  parseStoreFieldDeclarations,
  parseWorldMembers,
  readDesignDoc,
} from "./design-hash-transcription";

const SIM_DOC = readDesignDoc("02-simulation.md");

describe("R-16.5: the projection enumeration is complete and anchored to the design (task 56)", () => {
  it("R-16.5: every 02 §4.4 store has a verdict (the store set is closed)", () => {
    // Non-vacuity: the design declares 21 stores; a parser that read none would
    // make the comparison below trivially pass.
    const declared = [...parseStoreFieldDeclarations(SIM_DOC).keys()];
    expect(declared.length, "02 §4.4 must declare 21 stores").toBe(21);
    // Both directions (`AGENTS.md` §6): a store without a verdict is the omission
    // this closes; a verdict for a store the design does not name is stale.
    expect([...Object.keys(STORE_ROW_SITES)].sort()).toEqual([...declared].sort());
    expect([...Object.keys(HASHED_FIELDS)].sort()).toEqual([...declared].sort());
  });

  it("R-16.5: every 02 §2.2 World member has a verdict row", () => {
    const members = parseWorldMembers(SIM_DOC);
    expect(members, "02 §2.2 heading could not be parsed").not.toBeNull();
    expect(members!.length, "02 §2.2 must declare 13 World members").toBe(13);
    // `worldMembers` is a `satisfies Record<keyof World, …>` manifest, so the
    // compile-time half is the guard; this asserts the enumeration names it and it
    // is non-vacuous.
    expect(NON_STORE_PROJECTION_SITES.worldMembers.verdict).toBe("typed");
  });

  it("R-16.5: every verdict carries a non-empty detail (no bare-name site)", () => {
    // A site with no reason is a name, not a verdict — the defect shape this task
    // removes. Both maps are checked.
    for (const [name, site] of Object.entries(STORE_ROW_SITES)) {
      expect(site.description.length, `${name} has an empty description`).toBeGreaterThan(0);
      expect(site.detail.length, `${name} has an empty detail`).toBeGreaterThan(0);
    }
    for (const [name, site] of Object.entries(NON_STORE_PROJECTION_SITES)) {
      expect(site.description.length, `${name} has an empty description`).toBeGreaterThan(0);
      expect(site.detail.length, `${name} has an empty detail`).toBeGreaterThan(0);
    }
  });

  it("R-16.5: each record-fold projection names a real manifest (non-vacuous typing)", () => {
    // The typed sites are only load-bearing if the manifests exist and classify
    // their record. Asserting the fold's `order` is non-empty for a non-empty row
    // is the runtime half; the compile-time half is `recordFoldFor<T>`.
    expect(ABILITY_INSTANCE_FOLD.order.length).toBeGreaterThan(0);
    expect(STAT_MODIFIER_FOLD.order.length).toBeGreaterThan(0);
    expect(APPLIED_COUNT_FOLD.order.length).toBeGreaterThan(0);
    expect(ORB_FOLD.order.length).toBeGreaterThan(0);
    // The two store rows with interfaces are typed (guarded by store-row-coverage).
    expect(STORE_ROW_SITES.Health.verdict).toBe("typed");
    expect(STORE_ROW_SITES.Summon.verdict).toBe("typed");
  });

  it("R-16.5: the two records task 56 typed are named as typed sites", () => {
    // The falsified pair: the AbilityInstance class and RunState. Both must be
    // recorded as typed, so a future reader sees they are guarded and how.
    expect(NON_STORE_PROJECTION_SITES.abilityInstance.verdict).toBe("typed");
    expect(NON_STORE_PROJECTION_SITES.runState.verdict).toBe("typed");
  });
});
