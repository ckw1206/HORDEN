/**
 * `sim/hash/record-folds` — the concrete {@link RecordFold} specs for every
 * record the `R-16.5` fold projects field-wise (task 55, Fix 2; extended by
 * task 56).
 *
 * Five records are folded this way. Three are nested inside `world.progression`
 * (`RUN_PROGRESSION_PLACEMENT`): `StatModifier` (`run.modifiers`),
 * `AppliedUpgradeCount` (`run.appliedCounts`) and `OrbState` (`run.orbs`); task
 * 55 gave them manifests. Task 56 added the fourth and fifth: the runtime
 * `AbilityInstance` class folded by the slot path (`ABILITY_INSTANCE_FOLD`) and —
 * through `hashed-fields`' `RUN_STATE_PLACEMENT` — the `world.run` member. Each
 * previously used a hand-written field list (or, for `AbilityInstance`, a
 * hand-written sequence of property reads), so a field added to the record was
 * invisible to both the fold and the build. Each now has a manifest keyed by its
 * record type: adding a field to the record is a **compile error** until it is
 * classified (`defineRecordFold`'s exhaustiveness check) and, once classified
 * hashed, the fold reads it (`state-hash` walks the same manifest).
 *
 * The `order` tuple reproduces the projection the old hand-written lists
 * produced — same fields, same order — so the fold's contribution for existing
 * state is byte-identical (`R-16.5`; the golden tape is unchanged by tasks 55 and
 * 56).
 */

import type { AbilityInstance } from "@/sim/abilities";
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

/**
 * The `AbilityInstance` fold (`04` §1672, `R-16.5` step 4b): the `AbilityDef` id,
 * the slot index, the level (`R-10.8`), the evolved flag (`R-10.12`) and the
 * persisted cooldown (`R-5.17`), in that order — the fields `stateHash`'s
 * `foldSlot` reads by hand today. Keyed by the runtime class `AbilityInstance`,
 * so a field added to the class is a **compile error** until it is classified
 * (task 56; the class projection reviewer 99's search found — before this, a
 * public field added to `AbilityInstance` produced no typecheck error at all).
 *
 * Each read goes through the class's public surface: `defId`/`slotIndex` are
 * `readonly` fields, `level`/`evolved`/`cooldownRemainingTicks` are getters over
 * `#`-private state. `foldSlot` folds the resulting values in `order`, so the
 * projection is byte-identical to the old hand-written reads.
 *
 * **Every key of the class is classified** (`keyof AbilityInstance` includes its
 * methods, so they carry an exclusion with a reason rather than being silently
 * absent). The four def-derived fields (`trigger`, `firesAutomatically`,
 * `cadenceTicks`, `levelMax`) are fixed at creation from the immutable `AbilityDef`
 * (which `defId` + the `R-16.8` content-version seed already cover), so they hold
 * no independent run state and are excluded; the five mutating methods
 * (`tickCooldown`, `startCooldown`, `resetCooldown`, `applyLevel`, `markEvolved`)
 * are operations on the `#`-private state folded above, not state themselves.
 */
export const ABILITY_INSTANCE_FOLD = recordFoldFor<AbilityInstance>()(
  [
    "defId",
    "slotIndex",
    "level",
    "evolved",
    "cooldownRemainingTicks",
    "trigger",
    "firesAutomatically",
    "cadenceTicks",
    "levelMax",
    "tickCooldown",
    "startCooldown",
    "resetCooldown",
    "applyLevel",
    "markEvolved",
  ],
  {
    defId: { hashed: true, read: (instance: AbilityInstance) => instance.defId },
    slotIndex: { hashed: true, read: (instance: AbilityInstance) => instance.slotIndex },
    level: { hashed: true, read: (instance: AbilityInstance) => instance.level },
    evolved: { hashed: true, read: (instance: AbilityInstance) => instance.evolved },
    cooldownRemainingTicks: {
      hashed: true,
      read: (instance: AbilityInstance) => instance.cooldownRemainingTicks,
    },
    trigger: { hashed: false, excluded: "def-derived: fixed at creation from the immutable def" },
    firesAutomatically: {
      hashed: false,
      excluded: "def-derived: fixed at creation from the def's trigger",
    },
    cadenceTicks: {
      hashed: false,
      excluded: "def-derived: derived from the def at creation (R-5.3/R-5.15)",
    },
    levelMax: { hashed: false, excluded: "def-derived: the def's level cap (R-10.8)" },
    tickCooldown: { hashed: false, excluded: "method: mutates the folded cooldown (R-5.17)" },
    startCooldown: { hashed: false, excluded: "method: sets the folded cooldown (R-5.17)" },
    resetCooldown: { hashed: false, excluded: "method: sets the folded cooldown (R-5.17)" },
    applyLevel: { hashed: false, excluded: "method: sets the folded level (R-10.8)" },
    markEvolved: { hashed: false, excluded: "method: sets the folded evolved flag (R-10.12)" },
  },
);
