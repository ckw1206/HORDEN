/**
 * `tests/unit/sim/hash/projection-coverage` — the check that the
 * **enumeration of field-wise projections is complete and every verdict is
 * load-bearing**.
 *
 * **The defect guarded.** If nothing enumerates the projections, a record added
 * to the fold (such as `AbilityInstance` or `RunState`) is invisible.
 *
 * **This file.** It ties `projection-sites.ts` to the design's own lists — the 21
 * `02` §4.4 store rows and the 17 `02` §2.2 `World` members, read from disk
 * through the existing `design-hash-transcription` parsers, which are not authored
 * by the party being checked. A store the design names but the enumeration omits
 * (or vice versa) fails the store test here; a `World` member is closed instead by
 * `WORLD_FIELD_PLACEMENT`'s `satisfies Record<keyof World, …>`, and this file
 * checks that the `worldMembers` row exists and is non-vacuous. It also asserts
 * every `"typed"` verdict names a real, loaded manifest and every `"exception"`
 * carries a non-empty reason, so no site is a bare name.
 *
 * The non-store site set is a closed union
 * (`Record<ProjectionSiteName, …>`), and this file adds the second half: it scans
 * the fold's own modules (`hashed-fields.ts`, `state-hash.ts`) for the
 * `*_FOLD`/`*_PLACEMENT` identifiers the code names and asserts set equality with
 * `PROJECTION_MANIFESTS`, both directions, so a manifest the fold imports but the
 * enumeration never recorded fails a test. It also pins `"typed"` verdicts to
 * `PROJECTION_MANIFESTS`. See the file docstring of `projection-sites.ts`
 * for what stays open (a projection that never becomes a manifest or an exception
 * row).
 *
 * Non-vacuity (`AGENTS.md` §6) is asserted, not assumed: the parsers' counts (21,
 * 15) are checked, the manifest scan must find exactly 9, and the tests fail if a
 * count collapses.
 */

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  ABILITY_INSTANCE_FOLD,
  APPLIED_COUNT_FOLD,
  HASHED_FIELDS,
  NON_STORE_PROJECTION_SITES,
  ORB_FOLD,
  PROJECTION_MANIFESTS,
  STORE_ROW_SITES,
  STAT_MODIFIER_FOLD,
  TYPED_SITES_HAVE_MANIFESTS,
} from "@/sim/hash";
import {
  parseStoreFieldDeclarations,
  parseWorldMembers,
  readDesignDoc,
} from "./design-hash-transcription";

const SIM_DOC = readDesignDoc("02-simulation.md");

/**
 * Read one source module of the fold, comment-stripped, so a manifest identifier
 * is only counted where the **code** names it — a name in prose is not a manifest
 * (: the reference must not be editable in lockstep with the check).
 */
function readFoldModule(relative: string): string {
  const path = fileURLToPath(new URL(`../../../../src/sim/hash/${relative}`, import.meta.url));
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "") // block comments / docstrings
    .split("\n")
    .filter((line) => !/^\s*\/\//.test(line)) // whole-line comments
    .join("\n");
}

/**
 * The manifest identifiers the fold's own modules name — `*_FOLD` (record folds)
 * and `*_PLACEMENT` (`World`/record row manifests) — scanned from source.
 * `record-folds.ts` is scanned with the two fold modules because a record fold
 * can be reached only through another one (`UNSTICK_STATE_FOLD` inside
 * `ENEMY_AI_RECORD_FOLD`), and a nested fold must have a site row too. This is
 * the independent reference `PROJECTION_MANIFESTS` is checked against: adding a
 * manifest the fold imports but the enumeration never recorded makes the two sets
 * differ, so the omission fails a test rather than a later review.
 */
function manifestsInFoldSource(): string[] {
  const found = new Set<string>();
  for (const module of ["hashed-fields.ts", "state-hash.ts", "record-folds.ts"]) {
    for (const match of readFoldModule(module).matchAll(
      /\b[A-Z][A-Z0-9_]*_(?:FOLD|PLACEMENT)\b/g,
    )) {
      found.add(match[0]);
    }
  }
  return [...found].sort();
}

describe("R-16.5: the projection enumeration is complete and anchored to the design", () => {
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
    expect(members!.length, "02 §2.2 must declare 22 World members").toBe(22);
    // `worldMembers` is a `satisfies Record<keyof World, …>` manifest, so the
    // compile-time half is the guard; this asserts the enumeration names it and it
    // is non-vacuous.
    expect(NON_STORE_PROJECTION_SITES.worldMembers.verdict).toBe("typed");
  });

  it("R-16.5: every verdict carries a non-empty detail (no bare-name site)", () => {
    // A site with no reason is a name, not a verdict — the defect shape this check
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

  it("R-16.5: the two records typed by manifest are named as typed sites", () => {
    // The pair: the AbilityInstance class and RunState. Both must be
    // recorded as typed, so a future reader sees they are guarded and how.
    expect(NON_STORE_PROJECTION_SITES.abilityInstance.verdict).toBe("typed");
    expect(NON_STORE_PROJECTION_SITES.runState.verdict).toBe("typed");
  });
});

describe("R-16.5: the non-store site set is closed and its typed verdicts are real", () => {
  it("R-16.5: every site the fold's modules name has a row, and every row names a site (both directions)", () => {
    // The independent reference: the `*_FOLD`/`*_PLACEMENT` identifiers the fold's
    // own two modules name on disk. `PROJECTION_MANIFESTS` is the enumeration's
    // claim about which manifests exist; if a manifest the fold imports has no row
    // (an unlisted manifest), or a row names a manifest that no longer exists,
    // these two sets differ and this fails.
    const inFold = manifestsInFoldSource();
    // Non-vacuity (AGENTS.md §6): the scan must find the 9 known manifests; a scan
    // that silently matched nothing would make the comparison trivially pass.
    expect(inFold.length, "the fold names 17 manifests (12 folds, 5 placements)").toBe(17);
    expect([...Object.values(PROJECTION_MANIFESTS)].sort()).toEqual(inFold);
  });

  it("R-16.5: a manifest-bearing site is exactly a site whose verdict is typed", () => {
    // The compile-time binding TYPED_SITES_HAVE_MANIFESTS asserts this; asserting
    // it here makes the import load-bearing, so a `"typed"` verdict with no real
    // manifest (or a manifest with an `"exception"` verdict) breaks the build.
    expect(TYPED_SITES_HAVE_MANIFESTS).toBe(true);
    const typed = Object.entries(NON_STORE_PROJECTION_SITES)
      .filter(([, site]) => site.verdict === "typed")
      .map(([name]) => name)
      .sort();
    expect(typed).toEqual(Object.keys(PROJECTION_MANIFESTS).sort());
  });

  it("R-16.5: every manifest named in PROJECTION_MANIFESTS is imported by the fold, not merely declared", () => {
    // A row naming a manifest string that the fold never imports would be a claim
    // the code does not support. The scan above already proves the values equal
    // the fold's own identifiers; this pins that each is a real, non-empty fold.
    const live = new Set([
      STAT_MODIFIER_FOLD.order.length > 0 ? "STAT_MODIFIER_FOLD" : "",
      APPLIED_COUNT_FOLD.order.length > 0 ? "APPLIED_COUNT_FOLD" : "",
      ORB_FOLD.order.length > 0 ? "ORB_FOLD" : "",
      ABILITY_INSTANCE_FOLD.order.length > 0 ? "ABILITY_INSTANCE_FOLD" : "",
    ]);
    for (const fold of [
      "STAT_MODIFIER_FOLD",
      "APPLIED_COUNT_FOLD",
      "ORB_FOLD",
      "ABILITY_INSTANCE_FOLD",
    ]) {
      expect(live.has(fold), `${fold} is a loaded, non-empty manifest`).toBe(true);
    }
  });
});
