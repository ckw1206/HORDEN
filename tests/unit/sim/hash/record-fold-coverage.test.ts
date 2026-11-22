/**
 * `tests/unit/sim/hash/record-fold-coverage` — checks that a
 * record folded field-wise cannot gain a field unfolded.
 *
 * **The defect guarded.** A hand-written field list for `RunProgression.modifiers`
 * would leave a field nested inside an already-folded record invisible to both
 * `typecheck` and the coverage test — two worlds differing only in it would hash
 * identically. These tests pair with the compile-time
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
  ABILITY_INSTANCE_FOLD,
  ABILITY_SLOTS_FOLD_ORDER,
  ABILITY_SLOTS_ORDER_COMPLETE,
  ABILITY_SLOTS_PLACEMENT,
  APPLIED_COUNT_FOLD,
  HASHED_FIELDS,
  HEALTH_ROW_FULLY_HASHED,
  ORB_FOLD,
  RUN_PROGRESSION_FOLD_ORDER,
  RUN_PROGRESSION_ORDER_COMPLETE,
  RUN_PROGRESSION_PLACEMENT,
  RUN_STATE_PLACEMENT,
  RUN_STATE_PLACEMENT_COMPLETE,
  STAT_MODIFIER_FOLD,
  STORE_ROW_EXCLUSIONS,
  SUMMON_ROW_FULLY_CLASSIFIED,
  WORLD_FIELD_FOLD_ORDER,
  WORLD_FIELD_ORDER_COMPLETE,
  WORLD_FIELD_PLACEMENT,
  foldRecordFields,
} from "@/sim/hash";

describe("R-16.5: record folds are keyed by the record type", () => {
  it("R-16.5: the compile-time row guards are live bindings (a deleted guard would break this import)", () => {
    // These consts only type-check while HealthRow/SummonRow are fully
    // classified. Asserting them true makes the import load-bearing: removing the
    // guard is a compile error, and this test fails if the binding is dropped.
    expect(HEALTH_ROW_FULLY_HASHED).toBe(true);
    expect(SUMMON_ROW_FULLY_CLASSIFIED).toBe(true);
  });

  it("R-16.5: STAT_MODIFIER_FOLD classifies every key of StatModifier (no hand-written list)", () => {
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

  it("R-16.5: STAT_MODIFIER_FOLD folds the same values, in the same order, as the old hand-written list", () => {
    // The projection must be byte-identical to the hand-written `flatMap` list, or every hash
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

  it("R-16.5: appliedCounts and orbs folds cover every key of their records", () => {
    expect(Object.keys(APPLIED_COUNT_FOLD.fields).sort()).toEqual(["count", "id"]);
    // `healAmount` is hashed (R-9.2): a heal globe differs from an XP orb in state.
    expect(Object.keys(ORB_FOLD.fields).sort()).toEqual([
      "healAmount",
      "magnetState",
      "value",
      "x",
      "y",
      "z",
    ]);
  });

  it("R-16.5: ABILITY_INSTANCE_FOLD classifies every key of the AbilityInstance class", () => {
    // The class fold: every key of the runtime class, including its
    // methods, is classified; the hashed fields are exactly the five the old
    // hand-written foldSlot read, in the same order, so the fold is unchanged.
    expect(Object.keys(ABILITY_INSTANCE_FOLD.fields).sort()).toEqual(
      [...ABILITY_INSTANCE_FOLD.order].sort(),
    );
    expect(
      ABILITY_INSTANCE_FOLD.order.filter((f) => ABILITY_INSTANCE_FOLD.fields[f].hashed),
    ).toEqual(["defId", "slotIndex", "level", "evolved", "cooldownRemainingTicks"]);
  });

  it("R-16.5: RUN_STATE_PLACEMENT's hashed fields plus the declared projections equal WORLD_FIELD_PLACEMENT.run.paths' tails", () => {
    // The compile-time binding RUN_STATE_PLACEMENT_COMPLETE asserts this; the
    // runtime half pins it to the fold's actual input. A hashed field the run fold
    // does not name (or a path that is neither a hashed `RunState` field nor a
    // declared projection) fails here.
    //
    // `regionIndex` is the one projected path: `02` §7.4 step 3 names it
    // on the run group, and its owner is `StageFsm` — `RunState`'s duplicate was
    // deleted, so the fold reads the owner through `run`'s reader. The projection
    // set is a named literal, not a wildcard: a path added here without either a
    // `RunState` field or an entry in the union is still a compile error.
    const hashed = Object.entries(RUN_STATE_PLACEMENT)
      .filter(([, placement]) => placement.hashed)
      .map(([field]) => field)
      .sort();
    const pathTails = WORLD_FIELD_PLACEMENT.run.paths
      .map((path) => path[path.length - 1]!)
      .filter((tail) => tail !== "regionIndex")
      .sort();
    expect(hashed).toEqual(pathTails);
    // And the projection itself is named in the manifest, so the check above
    // cannot pass by the path having silently disappeared.
    expect(WORLD_FIELD_PLACEMENT.run.paths.map((path) => path[path.length - 1])).toContain(
      "regionIndex",
    );
    expect(RUN_STATE_PLACEMENT_COMPLETE).toBe(true);
  });

  it("R-16.5: the Summon row's hashed fields equal 02 §7.4.1's transcription (the exclusion is the difference)", () => {
    // The typed guard splits SummonRow into hashed (HASHED_FIELDS) + excluded
    // (STORE_ROW_EXCLUSIONS). This asserts the excluded set is exactly
    // lifetimeRemainingTicks, so no other row field is silently excluded.
    expect(Object.keys(STORE_ROW_EXCLUSIONS.Summon)).toEqual(["lifetimeRemainingTicks"]);
    expect([...HASHED_FIELDS.Summon]).toEqual(["ownerHandle", "purpose"]);
  });
});

describe("R-16.5: the fold order is an explicit list, never Object.keys", () => {
  it("R-16.5: the completeness guards are live bindings (removing a field from the order breaks the build)", () => {
    // Each `*_ORDER_COMPLETE` is `true` only while its ordered list names every
    // key of the manifest. Importing and asserting them makes the compile-time
    // guard load-bearing: drop a field from `RUN_PROGRESSION_FOLD_ORDER` and the
    // build fails here.
    expect(RUN_PROGRESSION_ORDER_COMPLETE).toBe(true);
    expect(WORLD_FIELD_ORDER_COMPLETE).toBe(true);
    expect(ABILITY_SLOTS_ORDER_COMPLETE).toBe(true);
  });

  it("R-16.5: RUN_PROGRESSION_FOLD_ORDER names every classified field, order preserved", () => {
    // Set equality with the manifest keys (a field the order omits would be
    // unfolded); the tuple's own order is the fold order.
    expect([...RUN_PROGRESSION_FOLD_ORDER].sort()).toEqual(
      Object.keys(RUN_PROGRESSION_PLACEMENT).sort(),
    );
    // The first and last entries pin the tuple as a literal in declaration order,
    // so a reordering that changed every hash is a deliberate, visible edit.
    expect(RUN_PROGRESSION_FOLD_ORDER[0]).toBe("level");
    expect(RUN_PROGRESSION_FOLD_ORDER[RUN_PROGRESSION_FOLD_ORDER.length - 1]).toBe(
      "goldRewardRemainder",
    );
  });

  it("R-16.5: WORLD_FIELD_FOLD_ORDER and ABILITY_SLOTS_FOLD_ORDER cover their manifests", () => {
    expect([...WORLD_FIELD_FOLD_ORDER].sort()).toEqual(Object.keys(WORLD_FIELD_PLACEMENT).sort());
    expect([...ABILITY_SLOTS_FOLD_ORDER].sort()).toEqual(
      Object.keys(ABILITY_SLOTS_PLACEMENT).sort(),
    );
  });
});
