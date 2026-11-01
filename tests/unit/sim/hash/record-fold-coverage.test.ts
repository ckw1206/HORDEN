/**
 * `tests/unit/sim/hash/record-fold-coverage` — task 55 Fix 2's checks that a
 * record folded field-wise cannot gain a field unfolded.
 *
 * **The defect.** T54 folded `RunProgression.modifiers` with a hand-written field
 * list, so `StatModifier.probe98a` (a field nested inside an already-folded
 * record) was invisible to both `typecheck` and the coverage test — two worlds
 * differing only in it hashed identically. These tests pair with the compile-time
 * guards (`record-folds`' `recordFoldFor`; `store-row-coverage`'s
 * `RowFullyClassified`) and add the runtime half: the manifests' hashed field sets
 * agree with `HASHED_FIELDS` (the design transcription), and each fold is
 * non-vacuous.
 *
 * `AGENTS.md` §3: construction, not verification — the compile error is the
 * primary guard; these tests make the decision enumerated and pin the runtime
 * agreement.
 */

import { describe, expect, it } from "vitest";
import type { StatModifier } from "@/sim/combat";
import {
  APPLIED_COUNT_FOLD,
  HASHED_FIELDS,
  HEALTH_ROW_FULLY_HASHED,
  ORB_FOLD,
  STAT_MODIFIER_FOLD,
  STORE_ROW_EXCLUSIONS,
  SUMMON_ROW_FULLY_CLASSIFIED,
  foldRecordFields,
} from "@/sim/hash";

describe("R-16.5: record folds are keyed by the record type (task 55 Fix 2)", () => {
  it("the compile-time row guards are live bindings (a deleted guard would break this import)", () => {
    // These consts only type-check while HealthRow/SummonRow are fully
    // classified. Asserting them true makes the import load-bearing: removing the
    // guard is a compile error, and this test fails if the binding is dropped.
    expect(HEALTH_ROW_FULLY_HASHED).toBe(true);
    expect(SUMMON_ROW_FULLY_CLASSIFIED).toBe(true);
  });

  it("STAT_MODIFIER_FOLD classifies every key of StatModifier (no hand-written list)", () => {
    // Keyed by the record type: the manifest's `fields` covers every key, and its
    // `order` tuple names exactly those keys (the explicit fold order, never
    // Object.keys). A field added to StatModifier is a compile error
    // (`recordFoldFor`); this asserts the runtime agreement the type check
    // encodes — the field set and the order set coincide.
    const fieldKeys = Object.keys(STAT_MODIFIER_FOLD.fields).sort();
    const orderKeys = [...STAT_MODIFIER_FOLD.order].sort();
    expect(fieldKeys).toEqual(orderKeys);
    expect(fieldKeys).toEqual(
      [
        "element",
        "expiresAtTick",
        "id",
        "op",
        "sourceId",
        "sourceKind",
        "stackGroup",
        "stat",
        "value",
      ].sort(),
    );
  });

  it("STAT_MODIFIER_FOLD folds the same values, in the same order, as the old hand-written list", () => {
    // The projection must be byte-identical to T54's flatMap list, or every hash
    // changes. This pins the exact values and order.
    const m: StatModifier = {
      id: 7,
      sourceKind: "buff",
      sourceId: "src",
      stat: "damagePct",
      element: "Fire",
      op: "pctAdd",
      value: 0.25,
      stackGroup: "slow",
      expiresAtTick: 42,
    };
    expect(foldRecordFields(m, STAT_MODIFIER_FOLD)).toEqual([
      7,
      "buff",
      "src",
      "damagePct",
      "Fire",
      "pctAdd",
      0.25,
      "slow",
      42,
    ]);
    // Absent optionals fold a null marker (the old `?? null`).
    const bare: StatModifier = {
      id: 1,
      sourceKind: "runUpgrade",
      sourceId: "y",
      stat: "poise",
      op: "flat",
      value: 3,
    };
    expect(foldRecordFields(bare, STAT_MODIFIER_FOLD)).toEqual([
      1,
      "runUpgrade",
      "y",
      "poise",
      null,
      "flat",
      3,
      null,
      null,
    ]);
  });

  it("appliedCounts and orbs folds cover every key of their records", () => {
    expect(Object.keys(APPLIED_COUNT_FOLD.fields).sort()).toEqual(["count", "id"]);
    expect(Object.keys(ORB_FOLD.fields).sort()).toEqual([
      "magnetState",
      "value",
      "x",
      "y",
      "z",
    ]);
  });

  it("the Summon row's hashed fields equal 02 §7.4.1's transcription (the exclusion is the difference)", () => {
    // The typed guard splits SummonRow into hashed (HASHED_FIELDS) + excluded
    // (STORE_ROW_EXCLUSIONS). This asserts the excluded set is exactly
    // lifetimeRemainingTicks, so no other row field is silently excluded.
    expect(Object.keys(STORE_ROW_EXCLUSIONS.Summon)).toEqual(["lifetimeRemainingTicks"]);
    expect([...HASHED_FIELDS.Summon]).toEqual(["ownerHandle", "purpose"]);
  });
});