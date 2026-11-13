/**
 * `sim/hash/record-folds` — the concrete {@link RecordFold} specs for every
 * record the `R-16.5` fold projects field-wise.
 *
 * Five records are folded this way. Three are nested inside `world.progression`
 * (`RUN_PROGRESSION_PLACEMENT`): `StatModifier` (`run.modifiers`),
 * `AppliedUpgradeCount` (`run.appliedCounts`) and `OrbState` (`run.orbs`). The
 * fourth and fifth are the runtime `AbilityInstance` class folded by the slot
 * path (`ABILITY_INSTANCE_FOLD`) and — through `hashed-fields`'
 * `RUN_STATE_PLACEMENT` — the `world.run` member. Two `World` members fold through
 * record folds too: `world.enemyAi` (`ENEMY_AI_TABLE_FOLD`, whose records fold
 * through `ENEMY_AI_RECORD_FOLD` and its nested `UNSTICK_STATE_FOLD`,
 * `BEHAVIOUR_INTENT_FOLD`, `ATTACK_REQUEST_FOLD`, `NEIGHBOUR_FOLD` and `VEC3_FOLD`) and
 * `world.spawnRequests` (`SPAWN_REQUEST_BUFFER_FOLD`). A hand-written field list (or,
 * for `AbilityInstance`, a hand-written sequence of property reads) would leave
 * a field added to the record invisible to both the fold and the build, so each
 * has a manifest keyed by its record type: adding a field to the record is a **compile error** until it is
 * classified (`defineRecordFold`'s exhaustiveness check) and, once classified
 * hashed, the fold reads it (`state-hash` walks the same manifest).
 *
 * The `order` tuple fixes the projection — same fields, same order — so the fold's contribution for existing
 * state is byte-identical (`R-16.5`; the golden tape is unchanged by tasks 55 and
 * 56).
 */

import type { Vec3 } from "@/core/math";
import type { AbilityInstance } from "@/sim/abilities";
import type { StatModifier } from "@/sim/combat";
import type { AppliedUpgradeCount, OrbState } from "@/sim/progression";
import type { AttackRequest, BehaviourIntent, Neighbour } from "@/sim/ai/behaviours/behaviour";
import type { EnemyAiRecord } from "@/sim/ai/enemy-ai-core";
import type { EnemyAiTable } from "@/sim/ai/enemy-ai-registry";
import type { UnstickState } from "@/sim/ai/steering";
import type { SpawnRequestBuffer } from "@/sim/spawn";
import { foldRecordFields, recordFoldFor } from "./record-fold";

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
 * The `OrbState` fold (`R-9.2`): `value`, `healAmount`, `magnetState`, `x`, `y`, `z`, in that
 * declared order. The orb list decides the next tick's collection.
 */
export const ORB_FOLD = recordFoldFor<OrbState>()(
  ["value", "healAmount", "magnetState", "x", "y", "z"],
  {
    value: { hashed: true, read: (orb: OrbState) => orb.value },
    healAmount: { hashed: true, read: (orb: OrbState) => orb.healAmount ?? 0 },
    magnetState: { hashed: true, read: (orb: OrbState) => orb.magnetState },
    x: { hashed: true, read: (orb: OrbState) => orb.x },
    y: { hashed: true, read: (orb: OrbState) => orb.y },
    z: { hashed: true, read: (orb: OrbState) => orb.z },
  },
);

/**
 * The `AbilityInstance` fold (`04` §12, `R-16.5` step 4b): the `AbilityDef` id,
 * the slot index, the level (`R-10.8`), the evolved flag (`R-10.12`) and the
 * persisted cooldown (`R-5.17`), in that order — the fields `stateHash`'s
 * `foldSlot` reads by hand today. Keyed by the runtime class `AbilityInstance`,
 * so a field added to the class is a **compile error** until it is classified
 * (a public field added to `AbilityInstance` would otherwise produce no
 * typecheck error at all).
 *
 * Each read goes through the class's public surface: `defId`/`slotIndex` are
 * `readonly` fields, `level`/`evolved`/`cooldownRemainingTicks` are getters over
 * `#`-private state. `foldSlot` folds the resulting values in `order`, so the
 * projection is byte-identical to reading each field directly.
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

/**
 * The `Vec3` fold: `x`, `y`, `z`. The AI record's intent carries three vectors
 * (`desiredVelocity`, `facing`, an attack's `aim`), each folded through this.
 */
export const VEC3_FOLD = recordFoldFor<Vec3>()(["x", "y", "z"], {
  x: { hashed: true, read: (v: Vec3) => v.x },
  y: { hashed: true, read: (v: Vec3) => v.y },
  z: { hashed: true, read: (v: Vec3) => v.z },
});

/**
 * The `AttackRequest` fold (`06` §3.1): the ability reference (`null` for a
 * melee request, which has none) and the aim. The executor resolves the request
 * a module returned, so both decide a later tick.
 */
export const ATTACK_REQUEST_FOLD = recordFoldFor<AttackRequest>()(["abilityRef", "aim"], {
  abilityRef: { hashed: true, read: (a: AttackRequest) => a.abilityRef ?? null },
  aim: { hashed: true, read: (a: AttackRequest) => foldRecordFields(a.aim, VEC3_FOLD) },
});

/**
 * The `Neighbour` fold (`06` §3.1): the handle and the position the think saw.
 * An enemy's separation on the ticks between its thinks is computed over these.
 */
export const NEIGHBOUR_FOLD = recordFoldFor<Neighbour>()(["handle", "position"], {
  handle: { hashed: true, read: (n: Neighbour) => n.handle },
  position: { hashed: true, read: (n: Neighbour) => foldRecordFields(n.position, VEC3_FOLD) },
});

/**
 * The `BehaviourIntent` fold (`06` §3.1): the last intent a module returned,
 * which the movement system applies on every tick until the next think and the
 * attack system reads. An absent optional folds a `null` marker, so presence is
 * visible.
 */
export const BEHAVIOUR_INTENT_FOLD = recordFoldFor<BehaviourIntent>()(
  ["desiredVelocity", "facing", "attack", "stateChange", "useSpecialAbilityId", "memory"],
  {
    desiredVelocity: {
      hashed: true,
      read: (i: BehaviourIntent) => foldRecordFields(i.desiredVelocity, VEC3_FOLD),
    },
    facing: { hashed: true, read: (i: BehaviourIntent) => foldRecordFields(i.facing, VEC3_FOLD) },
    attack: {
      hashed: true,
      read: (i: BehaviourIntent) =>
        i.attack === null ? null : foldRecordFields(i.attack, ATTACK_REQUEST_FOLD),
    },
    stateChange: { hashed: true, read: (i: BehaviourIntent) => i.stateChange ?? null },
    useSpecialAbilityId: {
      hashed: true,
      read: (i: BehaviourIntent) => i.useSpecialAbilityId ?? null,
    },
    memory: { hashed: true, read: (i: BehaviourIntent) => i.memory ?? null },
  },
);

/**
 * The `UnstickState` fold (`06` §4.5: *"Unstick state is per-entity and hashed,
 * so a replay reproduces it"*). Every field is a window or nudge timer or
 * position the next tick's `stepUnstick` reads.
 */
export const UNSTICK_STATE_FOLD = recordFoldFor<UnstickState>()(
  [
    "windowStartTick",
    "windowStartX",
    "windowStartZ",
    "nudgeTicksLeft",
    "nudgeX",
    "nudgeZ",
    "stuckSinceTick",
  ],
  {
    windowStartTick: { hashed: true, read: (u: UnstickState) => u.windowStartTick },
    windowStartX: { hashed: true, read: (u: UnstickState) => u.windowStartX },
    windowStartZ: { hashed: true, read: (u: UnstickState) => u.windowStartZ },
    nudgeTicksLeft: { hashed: true, read: (u: UnstickState) => u.nudgeTicksLeft },
    nudgeX: { hashed: true, read: (u: UnstickState) => u.nudgeX },
    nudgeZ: { hashed: true, read: (u: UnstickState) => u.nudgeZ },
    stuckSinceTick: { hashed: true, read: (u: UnstickState) => u.stuckSinceTick },
  },
);

/**
 * The `EnemyAiRecord` fold (`R-11.7`, `R-11.6`, `06` §4–§5): every field the AI,
 * attack and hit-reaction systems read on a later tick — the aggro FSM, the
 * spawn anchor, the scaled move speed and damage, the unstick state, the stored
 * intent, the module memory, the neighbours its last think found (steering reads
 * them on every tick until the next think), and the committed-attack timers.
 * `index` is excluded: it is `idx(handle)`, and `handle` is folded.
 */
export const ENEMY_AI_RECORD_FOLD = recordFoldFor<EnemyAiRecord>()(
  [
    "index",
    "handle",
    "aggro",
    "spawnAnchorX",
    "spawnAnchorZ",
    "moveSpeed",
    "damage",
    "capsuleRadiusM",
    "capsuleHeightM",
    "avoidBlocked",
    "avoidX",
    "avoidZ",
    "avoidLeftSide",
    "unstick",
    "lastTick",
    "returningHome",
    "stuckReleasePending",
    "intent",
    "behaviourMemory",
    "neighbours",
    "neighbourPool",
    "windupTicksLeft",
    "windupTicksTotal",
    "activeTicksLeft",
    "recoveryTicksLeft",
    "staggerTicksLeft",
    "cooldownTicksLeft",
    "fuseTicksLeft",
    "telegraphEmitted",
  ],
  {
    index: { hashed: false, excluded: "derived: idx(handle), and handle is folded" },
    handle: { hashed: true, read: (r: EnemyAiRecord) => r.handle },
    aggro: { hashed: true, read: (r: EnemyAiRecord) => r.aggro },
    spawnAnchorX: { hashed: true, read: (r: EnemyAiRecord) => r.spawnAnchorX },
    spawnAnchorZ: { hashed: true, read: (r: EnemyAiRecord) => r.spawnAnchorZ },
    moveSpeed: { hashed: true, read: (r: EnemyAiRecord) => r.moveSpeed },
    damage: { hashed: true, read: (r: EnemyAiRecord) => r.damage ?? null },
    capsuleRadiusM: {
      hashed: false,
      excluded: "static authored R-11.2 capsule — not run state",
    },
    capsuleHeightM: {
      hashed: false,
      excluded: "static authored R-11.2 capsule — not run state",
    },
    avoidBlocked: { hashed: true, read: (r: EnemyAiRecord) => r.avoidBlocked },
    avoidX: { hashed: true, read: (r: EnemyAiRecord) => r.avoidX },
    avoidZ: { hashed: true, read: (r: EnemyAiRecord) => r.avoidZ },
    avoidLeftSide: { hashed: true, read: (r: EnemyAiRecord) => r.avoidLeftSide },
    unstick: {
      hashed: true,
      read: (r: EnemyAiRecord) => foldRecordFields(r.unstick, UNSTICK_STATE_FOLD),
    },
    lastTick: { hashed: true, read: (r: EnemyAiRecord) => r.lastTick },
    returningHome: { hashed: true, read: (r: EnemyAiRecord) => r.returningHome },
    stuckReleasePending: { hashed: true, read: (r: EnemyAiRecord) => r.stuckReleasePending },
    intent: {
      hashed: true,
      read: (r: EnemyAiRecord) => foldRecordFields(r.intent, BEHAVIOUR_INTENT_FOLD),
    },
    behaviourMemory: { hashed: true, read: (r: EnemyAiRecord) => r.behaviourMemory },
    neighbours: {
      hashed: true,
      read: (r: EnemyAiRecord) => r.neighbours.map((n) => foldRecordFields(n, NEIGHBOUR_FOLD)),
    },
    neighbourPool: {
      hashed: false,
      excluded: "storage behind neighbours; every live neighbour is folded through neighbours",
    },
    windupTicksLeft: { hashed: true, read: (r: EnemyAiRecord) => r.windupTicksLeft },
    windupTicksTotal: { hashed: true, read: (r: EnemyAiRecord) => r.windupTicksTotal },
    activeTicksLeft: { hashed: true, read: (r: EnemyAiRecord) => r.activeTicksLeft },
    recoveryTicksLeft: { hashed: true, read: (r: EnemyAiRecord) => r.recoveryTicksLeft },
    staggerTicksLeft: { hashed: true, read: (r: EnemyAiRecord) => r.staggerTicksLeft },
    cooldownTicksLeft: { hashed: true, read: (r: EnemyAiRecord) => r.cooldownTicksLeft },
    fuseTicksLeft: { hashed: true, read: (r: EnemyAiRecord) => r.fuseTicksLeft },
    telegraphEmitted: { hashed: true, read: (r: EnemyAiRecord) => r.telegraphEmitted },
  },
);

/**
 * Project the AI record array: for every occupied slot in ascending slot order
 * (`R-2.11`, `R-16.4`), the slot index followed by the record's
 * {@link ENEMY_AI_RECORD_FOLD} projection. A hole contributes nothing, so a slot
 * with no record and a slot never used hash alike.
 */
function foldEnemyAiRecords(records: readonly (EnemyAiRecord | undefined)[]): unknown[] {
  const out: unknown[] = [];
  for (let slot = 0; slot < records.length; slot += 1) {
    const record = records[slot];
    if (record === undefined) continue;
    out.push(slot, foldRecordFields(record, ENEMY_AI_RECORD_FOLD));
  }
  return out;
}

/**
 * The `EnemyAiTable` fold (`World.enemyAi`, `R-16.5` step 2b). The records are
 * folded; the behaviour instances are not, because an instance carries only its
 * spawn-time parameters and its output scratch — its last output is the record's
 * folded `intent`, and its per-entity memory is the record's folded
 * `behaviourMemory`.
 */
export const ENEMY_AI_TABLE_FOLD = recordFoldFor<EnemyAiTable>()(["records", "behaviours"], {
  records: { hashed: true, read: (t: EnemyAiTable) => foldEnemyAiRecords(t.records) },
  behaviours: {
    hashed: false,
    excluded:
      "module instances hold spawn-time params and output scratch only; their output is " +
      "the folded record.intent and their per-entity memory is record.behaviourMemory",
  },
});

/**
 * The `SpawnRequestBuffer` fold (`World.spawnRequests`, `R-16.5` step 2b): the
 * row count, then every column for the first `count` rows, column by column in
 * the declared order. Rows past `count` are stale and never read, so they are not
 * folded. Every column is read by the drain when it realises the request on the
 * next tick — `ds` is the `R-11.5` `D` the enemy's `R-11.6` stats are scaled by.
 */
export const SPAWN_REQUEST_BUFFER_FOLD = recordFoldFor<SpawnRequestBuffer>()(
  ["count", "archetypeIds", "xs", "ys", "zs", "costs", "promotions", "usedAnchor", "ds"],
  {
    count: { hashed: true, read: (b: SpawnRequestBuffer) => b.count },
    archetypeIds: {
      hashed: true,
      read: (b: SpawnRequestBuffer) => b.archetypeIds.slice(0, b.count),
    },
    xs: { hashed: true, read: (b: SpawnRequestBuffer) => b.xs.slice(0, b.count) },
    ys: { hashed: true, read: (b: SpawnRequestBuffer) => b.ys.slice(0, b.count) },
    zs: { hashed: true, read: (b: SpawnRequestBuffer) => b.zs.slice(0, b.count) },
    costs: { hashed: true, read: (b: SpawnRequestBuffer) => b.costs.slice(0, b.count) },
    promotions: {
      hashed: true,
      read: (b: SpawnRequestBuffer) => b.promotions.slice(0, b.count),
    },
    usedAnchor: {
      hashed: true,
      read: (b: SpawnRequestBuffer) => b.usedAnchor.slice(0, b.count),
    },
    ds: { hashed: true, read: (b: SpawnRequestBuffer) => b.ds.slice(0, b.count) },
  },
);
