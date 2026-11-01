/**
 * `sim/hash/record-folds` — the concrete {@link RecordFold} specs for every
 * record the `R-16.5` fold projects field-wise (task 55, Fix 2).
 *
 * Three records are folded this way, all nested inside `world.progression`
 * (`RUN_PROGRESSION_PLACEMENT`): `StatModifier` (`run.modifiers`),
 * `AppliedUpgradeCount` (`run.appliedCounts`) and `OrbState` (`run.orbs`). Each
 * previously used a hand-written field list, so a field added to the record was
 * invisible to both the fold and the build. Each now has a manifest keyed by its
 * record type: adding a field to the record is a **compile error** until it is
 * classified (`defineRecordFold`'s exhaustiveness check) and, once classified
 * hashed, the fold reads it (`state-hash` walks the same manifest).
 *
 * The `order` tuple reproduces the projection the old hand-written lists
 * produced — same fields, same order — so the fold's contribution for existing
 * state is byte-identical (`R-16.5`; the golden tape is unchanged by this task's
 * Fix 2).
 */

import type { StatModifier } from "@/sim/combat";
import type { AppliedUpgradeCount, OrbState } from "@/sim/progression";
import { recordFoldFor } from "./record-fold";

/**
 * The `StatModifier` fold (`03` §4). `id` is folded first because it is the
 * accumulation order (`R-16.4`); every field is hashed — the modifier list
 * decides the next damage resolution, and an optional field folds a `null`
 * marker (`?? null`) so its presence/absence is visible. There is no
 * `hashed: false` row: a new field defaults to a decision, and today every field
 * is future-tick input.
 */
export const STAT_MODIFIER_FOLD = recordFoldFor<StatModifier>()(
  ["id", "sourceKind", "sourceId", "stat", "element", "op", "value", "stackGroup", "expiresAtTick"],
  {
    id: { hashed: true, read: (m: StatModifier) => m.id },
    sourceKind: { hashed: true, read: (m: StatModifier) => m.sourceKind },
    sourceId: { hashed: true, read: (m: StatModifier) => m.sourceId },
    stat: { hashed: true, read: (m: StatModifier) => m.stat },
    element: { hashed: true, read: (m: StatModifier) => m.element ?? null },
    op: { hashed: true, read: (m: StatModifier) => m.op },
    value: { hashed: true, read: (m: StatModifier) => m.value },
    stackGroup: { hashed: true, read: (m: StatModifier) => m.stackGroup ?? null },
    expiresAtTick: { hashed: true, read: (m: StatModifier) => m.expiresAtTick ?? null },
  },
);

/**
 * The `AppliedUpgradeCount` fold (`R-10.11`): `id`, then `count`, matching the
 * old hand-written list. Both are run state that gates future offers.
 */
export const APPLIED_COUNT_FOLD = recordFoldFor<AppliedUpgradeCount>()(["id", "count"], {
  id: { hashed: true, read: (entry: AppliedUpgradeCount) => entry.id },
  count: { hashed: true, read: (entry: AppliedUpgradeCount) => entry.count },
});

/**
 * The `OrbState` fold (`R-9.2`): `value`, `magnetState`, `x`, `y`, `z`, matching
 * the old hand-written list. The orb list decides the next tick's collection.
 */
export const ORB_FOLD = recordFoldFor<OrbState>()(["value", "magnetState", "x", "y", "z"], {
  value: { hashed: true, read: (orb: OrbState) => orb.value },
  magnetState: { hashed: true, read: (orb: OrbState) => orb.magnetState },
  x: { hashed: true, read: (orb: OrbState) => orb.x },
  y: { hashed: true, read: (orb: OrbState) => orb.y },
  z: { hashed: true, read: (orb: OrbState) => orb.z },
});
