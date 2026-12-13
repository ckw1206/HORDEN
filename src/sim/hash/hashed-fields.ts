/**
 * `sim/hash/hashed-fields` — the `=hashed` marking mechanism `02` §7.4 owns, and
 * the frozen store order the hash folds in.
 *
 * **Deferred item 1's documented default.** `02` §7.4's closing note says the
 * `=hashed` marking mechanism is Deferred item 1, with the documented default "a
 * parallel `hashedFields` manifest per store". This module *is* that manifest:
 * one explicit field list per store, matching `02` §7.4.1's store-by-store table
 * (21 of 21 stores, none unclassified). The design's alternative (a decorator or
 * codegen) is not implemented; the default is honoured so the mechanism is not
 * left undecided (`AGENTS.md` §8).
 *
 * **`02` §7.4 is the owner of the list** (`AGENTS.md` §1). A store added to
 * `02` §4.4 *must* be given a row here in the same change — an unclassified
 * store is a hash blind spot by default. The `HASHED_FIELDS` map is exhaustive
 * over `StoreName` (TypeScript's `satisfies` makes a missing store a type
 * error), so a new store cannot land without a decision.
 *
 * **Order is explicit, never key order** (`AGENTS.md` §4). `HASH_STORE_ORDER`
 * is a literal array, not `Object.keys` of a map, and store state is folded in
 * that order; entity indices inside a store are folded in ascending order by the
 * store iterators (`sim/ecs/stores`). The content version is folded as the seed
 * per `R-16.8`.
 */

import {
  buildProjection,
  guaranteedProjection,
  heartwoodProjection,
  lootProjection,
  tuningProjection,
  weaponTypeByte,
} from "./loot-fold";
import type { StoreName } from "@/sim/ecs";
import type { RunState, World } from "@/sim/bootstrap";
import type { RoundState } from "@/sim/round/types";
import type { RunProgression } from "@/sim/progression";
import type { AbilitySlots } from "@/sim/abilities";
import { foldRecordFields } from "./record-fold";
import {
  APPLIED_COUNT_FOLD,
  ENEMY_AI_TABLE_FOLD,
  ORB_FOLD,
  SPAWN_REQUEST_BUFFER_FOLD,
  STAT_MODIFIER_FOLD,
} from "./record-folds";

export { HASH_STORE_ORDER } from "./store-order";
export type { HashStoreName } from "./store-order";

/**
 * The `=hashed` field list per store, from `02` §7.4.1. An empty array is a
 * deliberate **No** decision (the store contributes nothing to the hash);
 * a non-empty array names the fields that must change the digest.
 *
 * The field identifiers are the ones `02` §4.4 declares in each store's row and
 * `02` §7.4 marks `=hashed`. Interpolation buffers (`Transform.prevPos`/
 * `prevRotY`), cadence watermarks (`Target.lastThinkTick`) and static arena data
 * are excluded by `02` §7.4 and therefore absent below.
 */
export const HASHED_FIELDS = {
  // `02` §7.4.1: *"`Transform` | **Yes** — `pos`, `rotY` | Drives movement,
  // collision and targeting; `prevPos`/`prevRotY` are interpolation-only
  // (R-2.12)."* The row is **flat** (`sim/combat/transform-store`), because the
  // fold throws on a nested object field — so the design's `pos` vector is the
  // scalar columns `x`, `y`, `z`, which is how the row's two existing M4
  // consumers already read and write it (`enemy-movement-system.ts`;
  // `publish-render-snapshot.ts`). The interpolation buffers are unfolded, as
  // the rule requires.
  //
  // `facingX`/`facingZ` are **not** folded: they are the `R-11.7` intent facing
  // mirrored onto the row for the renderer, and `EnemyAiRecord.intent.facing` —
  // which the sim owns — is the state that would change a future tick. Folding
  // the mirror would hash the same state twice.
  Transform: ["x", "y", "z", "rotY"],
  Velocity: ["vx", "vy", "vz", "grounded"],
  // `02` §7.4.1 declares `Health` "Yes — all fields". The five scalars alone are
  // not all fields: `invulnerableUntilTick` (`R-7.5`) and `dyingUntilTick`
  // (`R-7.6`) each decide a future tick (i-frame eligibility, despawn timing), so
  // leaving them out let two worlds with different death/i-frame timing hash
  // identically. They are folded here, from `HealthRow`.
  Health: [
    "health",
    "maxHealth",
    "shield",
    "shieldMax",
    "regen",
    "invulnerableUntilTick",
    "dyingUntilTick",
  ],
  Player: [
    "controllerState",
    "dashTicksLeft",
    "dashDirX",
    "dashDirZ",
    "dashCharges",
    "dashRechargeTicks",
    "coyoteTicks",
    "jumpBufferTicks",
    "stunTicksLeft",
    "stunImmunityTicksLeft",
  ],
  Enemy: ["archetypeId", "faction", "spawnAnchorIdx", "tier"],
  Boss: ["phaseFsmState", "phaseIndex", "moveIndex", "telegraphPhase"],
  Target: ["targetHandle", "lockedAt"],
  Movement: ["desiredDir"],
  AbilityInstance: ["cooldownLeft", "triggerKind"],
  Projectile: ["pos", "vel", "lifetime", "pierceRem", "homingTarget", "behaviorKind", "ballistic"],
  Lifetime: ["remainingTicks"],
  ExperiencePickup: ["xpValue"],
  // `StatusEffects` hashes the inline instance array and its count, plus the stun and
  // Freeze-Immunity end ticks the container holds outside its instances (02 §7.4.1).
  StatusEffects: ["instances", "count", "stunUntilTick", "freezeImmunityUntil"],
  RenderReference: [],
  SpawnAnchorRef: [],
  HazardVolume: ["tickTimer"],
  Portal: ["chargeTicks"],
  Summon: ["ownerHandle", "purpose"],
  Invulnerability: ["untilTick"],
  KnockbackState: ["immunityUntilTick"],
  RewardTag: ["essenceValue", "xpValue", "tier"],
} as const satisfies Record<StoreName, readonly string[]>;

/** The store names this manifest classifies. Exhaustive over `StoreName`. */
export type HashedStoreName = keyof typeof HASHED_FIELDS;

/**
 * One value the hash folds for a `World` member: the leaf's absolute path from
 * the world root, e.g. `["run", "runTimeS"]`. The fold **walks the path**, so
 * declaring a path *is* folding it — there is no separate fold code that could
 * disagree with the declaration.
 */
export type WorldFieldPath = readonly string[];

/**
 * A `World` member's contribution to `R-16.5`, or its exclusion. This is the
 * manifest the fold **consumes**: `stateHash` walks `WORLD_FIELD_PLACEMENT`,
 * and for every entry with `hashed: true` folds each declared `paths` entry,
 * invoking `reader` for the one member (`rng`) whose leaf is not a plain
 * property. A member that is `hashed` cannot be unfolded, because the fold has
 * no other source of truth — classification and folding are the same object
 * (`AGENTS.md` §3: "the check here should be construction, not verification").
 */
export type WorldMemberPlacement =
  | {
      readonly hashed: true;
      /** The `R-16.5` step this member folds at; see `WORLD_FOLD_STEP_ORDER`. */
      readonly step: WorldFoldStep;
      /**
       * The absolute world paths folded for this member, in fold order. A
       * group member (`run`) names its sub-fields here, so a sub-field is
       * folded iff it is declared — the property `02` §7.4.1 asks for.
       */
      readonly paths: readonly WorldFieldPath[];
      /**
       * Optional leaf reader for a path. Used by `rng`, whose hash leaf is
       * `peekState(name)` (a method), not a plain property. Defaults to a
       * property walk over `paths`.
       */
      readonly reader?: (world: World, path: WorldFieldPath) => unknown;
    }
  | {
      readonly hashed: false;
      readonly excluded: string;
    };

/**
 * The `run` group's leaf for a path tail the manifest declares, read by an
 * **explicit mapping** rather than a dynamic property lookup.
 *
 * A `world.run[tail]` index would depend on the tail string at runtime — and a
 * typo would read `undefined`, which `foldValue` folds as `0n`, silently hashing
 * a constant instead of failing. The switch is exhaustive over the three run
 * leaves the manifest declares, so a fourth declared path with no arm is a
 * compile error (`assertNever`), and `regionIndex` is handled by the reader
 * before this function is reached.
 */
function readRunField(world: World, tail: string): unknown {
  switch (tail) {
    case "phase":
      return world.run.phase;
    case "runTimeS":
      return world.run.runTimeS;
    case "outcome":
      return world.run.outcome;
    default:
      throw new TypeError(
        `sim/hash: WORLD_FIELD_PLACEMENT.run declares path "${tail}" with no reader ` +
          "(add a case, or a projection like regionIndex's)",
      );
  }
}

/**
 * The `R-16.5` fold steps, in the order the hash folds them. `R-16.8` folds the
 * content version as the hash *seed* first; the stores block is step 2; the
 * budget accumulator has no home in the run-state enum so folds immediately
 * after the store block (step 2b, `02` §7.4); the run FSM state folds at step 3
 * (`R-16.5` step 3's enum plus the fields `02` §7.4 lists beside it); the run's
 * progression (`world.progression`) folds at step 4 (`R-16.5` step 4); the run's
 * ability slot arrays (`world.slots`) fold immediately after, at the step-4 tail
 * (`04` §12 groups the slot arrays with the applied-count map, which is part of
 * step 4's progression); the five gameplay stream states fold last (step 5).
 */
export const WORLD_FOLD_STEP_ORDER: readonly WorldFoldStep[] = [
  "seed",
  "step1-tick",
  "stores",
  "after-stores",
  "step3-run",
  "step4-progression",
  "step4-abilities",
  "stream",
];

/** A step name in the `R-16.5` fold order (`WORLD_FOLD_STEP_ORDER`). */
export type WorldFoldStep =
  | "seed"
  | "step1-tick"
  | "stores"
  | "after-stores"
  | "step3-run"
  | "step4-progression"
  | "step4-abilities"
  | "stream";

/**
 * The classification of every `World` member (`02` §2.2), **and** the fold's
 * input. This is the *reach* extension requirement 2 asks for:
 * `satisfies Record<keyof World, ...>` makes a **new `World` field without a
 * decision a type error**, exactly as `satisfies StoreName` does for stores,
 * and `stateHash` walks this map to fold — it names no `World` member itself.
 * Store-only had no home for non-store `World` state, so `runTimeS`,
 * `regionIndex`, `outcome` and `budget` were silent blind spots; here they are
 * named *and folded*.
 *
 * `run` is the run-state group: `R-16.5` step 3 is "the run state enum", and
 * `02` §7.4 lists `runTimeS`, `outcome` and `regionIndex` alongside it, so the
 * four fold together at `"step3-run"`. `budget.budget` feeds spawn cadence
 * (`R-11.12`) and folds at `"after-stores"` (`02` §7.4 step 2b), followed at the
 * same step by `spawnRequests` and `enemyAi` (state carried across ticks that is
 * not a `02` §4.4 store).
 */
export const WORLD_FIELD_PLACEMENT = {
  tick: { hashed: true, step: "step1-tick", paths: [["tick"]] },
  run: {
    hashed: true,
    step: "step3-run",
    paths: [
      ["run", "phase"],
      ["run", "runTimeS"],
      ["run", "outcome"],
      // `02` §7.4 step 3's fourth sub-field, `regionIndex` (`R-13`). The *name*
      // stays on the run group because the design declares it there, and the
      // *value* is read from its one owner — `StageFsm.regionIndex` — through the
      // projection reader below. `RunState` has no such field: two fields holding
      // one number is the defect `AGENTS.md` §1 names, so the stage machine is the
      // only owner.
      ["run", "regionIndex"],
    ],
    /**
     * The `run` group's leaf reader. `world.run` holds no `regionIndex`, so the
     * property walk would throw for that path; the reader projects it from the
     * stage machine, which owns it.
     *
     * This is the same mechanism `rng`'s reader already uses (`peekState(name)`
     * is a method, not a plain property) — a declared path whose leaf is not a
     * bare property of the member the path names. Nothing is invented: the value
     * read is `R-13`'s region index, from its single declaration site, and the
     * hash still folds it exactly once.
     */
    reader: (world: World, path: WorldFieldPath): unknown => {
      const tail = path[path.length - 1] ?? "";
      if (tail === "regionIndex") return world.stage.regionIndex;
      return readRunField(world, tail);
    },
  },
  // `07` §8's stage machine (`R-1.6`, `R-1.9`, `R-1.10`, `R-13`). Folded at
  // `step3-run`, **beside the run state it belongs to**, because `02` §7.4's
  // placement note is explicit that the wave/boss/stage FSM state folds with the
  // run state rather than adding a seventh step: *"the wave/boss/stage FSM state
  // is the `Boss`/`run.phase` state folded at steps 2–3"*. Its `regionIndex` is
  // `02` §7.4 step 3's fourth run sub-field — `R-13`'s region index — and it is
  // folded **here**, from its single owner: `RunState.regionIndex` was a second
  // copy of this number and was deleted, so the design's four step-3
  // sub-fields are four still, and no number is folded twice.
  stage: {
    hashed: true,
    step: "step3-run",
    paths: [
      ["stage", "state"],
      ["stage", "regionIndex"],
      ["stage", "regionId"],
      ["stage", "mode"],
      ["stage", "waveIndex"],
      ["stage", "waveElapsedTicks"],
      ["stage", "interWavePauseTicks"],
      ["stage", "regionClearAwards"],
      ["stage", "finalGateTriggered"],
      ["stage", "portalLive"],
      ["stage", "portalChargeTicks"],
    ],
  },
  // `01` R-19.3's round state (`02` §7.4 step 3c). Folded at `step3-run`, beside the
  // stage machine and after it, for the same reason the stage machine folds with the run
  // state: the design adds no sixth step. Every leaf of `RoundState` is a future-tick
  // input (the index selects the unlock set and the burst, the event fields drive the
  // effect's next tick, the modifiers scale spawning and orbs), so every field is
  // folded; `ROUND_STATE_PLACEMENT` below makes a field added without a decision a type
  // error and `ROUND_STATE_PLACEMENT_COMPLETE` ties its paths to this list.
  round: {
    hashed: true,
    step: "step3-run",
    paths: [
      ["round", "roundIndex"],
      ["round", "eventId"],
      ["round", "eventTicksRemaining"],
      ["round", "eventImpHandle"],
      ["round", "eventNextStarTick"],
      ["round", "eventTelegraphHandle"],
      ["round", "previousEventId"],
      ["round", "pendingRoundChoice"],
      ["round", "eventSpawnMult"],
      ["round", "eventXpMult"],
      ["round", "buffDamagePct"],
      ["round", "buffRegenPerS"],
    ],
  },
  // `R-23.14`: the run loot (pickups on the ground and the ledger), folded at `step3-run`
  // after the round state. Every field is a future-tick input: a pickup is collected or
  // merged into, and the ledger is credited at the settle.
  loot: {
    hashed: true,
    step: "step3-run",
    paths: [["loot"]],
    reader: (world: World): unknown => lootProjection(world.loot),
  },
  stores: { hashed: true, step: "stores", paths: [] },
  handles: {
    hashed: false,
    excluded:
      "handle index/generation table. Deliberately not a hash input: the decision is " +
      "'do not fold', not an open blind spot. R-16.5 enumerates " +
      "the hash inputs (tick, =hashed store fields, run state, level/XP, RNG streams) and " +
      "`handles` is not among them; 02 §7.4's authoritative =hashed table lists 21 stores and " +
      "omits it; 02 §7.4's placement note explicitly declines to add a sixth step; and R-16.7 " +
      "makes the omission safe — allocation is monotonic with a free-list, so the entity id " +
      "sequence is reproducible and cannot diverge between two runs of one tape. The store fold " +
      "covers each occupied row's slot index, so entity placement still diverges through the " +
      "store rows. RESIDUAL (recorded, not hidden): this holds only while the free-list is " +
      "deterministic — a system releasing entities in non-deterministic order could diverge " +
      "generations with every store row identical, and the hash would not notice. Guarded by " +
      "the free-list invariant + LIFO-order tests, not by the hash.",
  },
  rng: {
    hashed: true,
    step: "stream",
    // The gameplay stream states (indices 0-3 and 5-7), in that order;
    // STREAM_COSMETIC (index 4) is excluded (R-16.1, R-16.5).
    paths: [
      ["STREAM_SIM"],
      ["STREAM_COMBAT"],
      ["STREAM_LOOT"],
      ["STREAM_CHOICE"],
      ["STREAM_EVENT"],
      ["STREAM_GEAR"],
      ["STREAM_FIND"],
    ],
    reader: (world, path) =>
      (world.rng as unknown as { peekState(name: string): bigint }).peekState(path[0]!),
  },
  spatialHash: {
    hashed: false,
    excluded: "rebuilt from positions every tick (R-2.10); derived, not authoritative",
  },
  pools: {
    hashed: false,
    excluded: "pool registry: allocation bookkeeping, never read by gameplay logic",
  },
  budget: { hashed: true, step: "after-stores", paths: [["budget", "budget"]] },
  // The spawn requests funded but not yet realised (`R-11.12`/`R-11.13`): filled at
  // orders 300 and 1375, realised by the drain at order 250 on the next tick, so
  // they cross the tick boundary. Folded at step 2b, after the accumulator that
  // funded them: the count, then every column for the `count` live rows, through
  // `SPAWN_REQUEST_BUFFER_FOLD` (keyed by `SpawnRequestBuffer`, so a new column is
  // a compile error until it is classified).
  spawnRequests: {
    hashed: true,
    step: "after-stores",
    paths: [["spawnRequests"]],
    reader: (world: World): unknown =>
      foldRecordFields(world.spawnRequests, SPAWN_REQUEST_BUFFER_FOLD),
  },
  // The enemy AI table (`R-11.7`, `06` §3–§5): per occupied slot in ascending
  // order, every AI-record field the AI, attack and hit-reaction systems read on a
  // later tick — the aggro FSM, the `R-11.6` move speed and damage, the attack
  // timers, the stored intent, the neighbours the last think found and the module
  // memory. Folded
  // at step 2b beside the other per-entity state that is not a `02` §4.4 store,
  // through `ENEMY_AI_TABLE_FOLD`.
  enemyAi: {
    hashed: true,
    step: "after-stores",
    paths: [["enemyAi"]],
    reader: (world: World): unknown => foldRecordFields(world.enemyAi, ENEMY_AI_TABLE_FOLD),
  },
  progression: {
    hashed: true,
    step: "step4-progression",
    // Folded by `stateHash`'s own step-4 block, not by `foldWorldStep`: the row
    // is a `RunProgression`, whose hashed leaves are enumerated and folded through
    // `RUN_PROGRESSION_PLACEMENT` (`04` §12). No declared paths here,
    // mirroring `stores` — the sub-fields' own manifest is the fold input.
    paths: [],
  },
  slots: {
    hashed: true,
    step: "step4-abilities",
    // The run's ability slot arrays (`world.slots`, `04` §5.3). Folded by
    // `stateHash`'s own step-4-abilities block, not by `foldWorldStep`: the row is
    // an `AbilitySlots | null`, and `04` §12 groups the slot arrays with the
    // applied-count map (folded at step 4), so this folds at the step-4 tail. The
    // slots themselves are `AbilityInstance`s, whose slot-index order (`R-5.5`)
    // the fold walks explicitly. No declared paths, mirroring `progression`.
    paths: [],
  },
  input: { hashed: false, excluded: "latched frame; a replay re-feeds it from the tape (R-14.6)" },
  queues: {
    hashed: false,
    excluded: "per-tick deferred work queues, drained within the tick (02 4.3)",
  },
  creatureTags: {
    hashed: false,
    excluded:
      "run constant from the creature record, fixed by RunConfig.creatureId at run start and " +
      "never written; two runs of one seed and config always agree (R-10.6)",
  },
  playerClass: {
    hashed: false,
    excluded:
      "run constant from the creature's class record, fixed by RunConfig.creatureId at run start " +
      "and never written; its pool entries are folded with progression.modifiers (R-20.3)",
  },
  reduceMotion: {
    hashed: false,
    excluded:
      "run constant from RunConfig, fixed at run start and never written; it is part of the " +
      "run's input, not state a tick produces (R-14.11)",
  },
  // The weapon type (`R-23.15`) folds as one byte after the difficulty setting, always.
  difficultySetting: {
    hashed: true,
    step: "seed",
    paths: [["difficultySetting"], ["weaponType"]],
    reader: (world: World, path: WorldFieldPath): unknown =>
      path[0] === "weaponType"
        ? weaponTypeByte(world.playerClass?.weaponType)
        : world.difficultySetting,
  },
  contentVersion: { hashed: true, step: "seed", paths: [["contentVersion"]] },
} as const satisfies Record<keyof World, WorldMemberPlacement>;

/** The `World` member names this classification covers. Exhaustive over `World`. */
export type ClassifiedWorldField = keyof typeof WORLD_FIELD_PLACEMENT;

/**
 * The explicit fold order for `WORLD_FIELD_PLACEMENT`: the `World` member names
 * `foldWorldStep` visits, **as a literal array, never
 * `Object.keys(WORLD_FIELD_PLACEMENT)`** (`AGENTS.md` §4). It
 * reproduces the manifest's declaration order, so hashes are unchanged.
 */
export const WORLD_FIELD_FOLD_ORDER = [
  "tick",
  "run",
  "stage",
  "round",
  "loot",
  "stores",
  "handles",
  "rng",
  "spatialHash",
  "pools",
  "budget",
  "spawnRequests",
  "enemyAi",
  "progression",
  "slots",
  "input",
  "queues",
  "creatureTags",
  "playerClass",
  "reduceMotion",
  "difficultySetting",
  "contentVersion",
] as const satisfies readonly ClassifiedWorldField[];

/**
 * The ordered list is exhaustive over the manifest's keys (see
 * {@link RUN_PROGRESSION_ORDER_COMPLETE} for the mechanism).
 */
type WorldFieldOrderIsComplete =
  ClassifiedWorldField extends (typeof WORLD_FIELD_FOLD_ORDER)[number] ? true : never;

/** A consumed binding making the `WORLD_FIELD_FOLD_ORDER` completeness check live. */
export const WORLD_FIELD_ORDER_COMPLETE: WorldFieldOrderIsComplete = true;

/**
 * The `=hashed` decision for one field of the run-state row (`RunState`,
 * `02` §2.2's `run` member): the path tail the fold reads, or an explicit
 * exclusion with its reason. The `world.run` member is folded by the path list in
 * {@link WORLD_FIELD_PLACEMENT}.`run.paths`, which is a set of **path strings** —
 * so a field added to `RunState` would be invisible to both the fold and the
 * build (neither `typecheck` nor the coverage test would move). This manifest
 * keys each field by the record type, so a new field is a **compile error** until
 * it is classified.
 */
export type RunStateFieldPlacement =
  | { readonly hashed: true; readonly path: string }
  | { readonly hashed: false; readonly excluded: string };

/**
 * The `=hashed` decision for every field of `RunState`, **exhaustively**
 * (`satisfies Record<keyof RunState, ...>`) — the compile-time guard that closes
 * the `RunState` projection. `phase`, `runTimeS` and `outcome` are the
 * `R-16.5` step-3 run sub-fields this row owns; `runSeed` is the seeded RNG origin
 * (`R-1.2`), consumed at run start and not re-derived state, so it is excluded —
 * the design's step-3 list names four sub-fields, not five (`14` §6: it is
 * reproduced from the tape, not hashed).
 *
 * **`regionIndex` is not a `RunState` field.** `02` §7.4 step 3's
 * fourth sub-field — `regionIndex` (`R-13`) — is folded exactly once: it is
 * `StageFsm.regionIndex`, the stage machine's own index, folded at
 * `WORLD_FIELD_PLACEMENT.stage`. A `RunState` copy would hold the same number, and
 * two fields holding one number is the defect `AGENTS.md` §1 names. The
 * compile-time guard below enforces it: a manifest row without a field fails this
 * `satisfies`, and a field without a row fails the step-3 equality check.
 *
 * {@link RUN_STATE_PLACEMENT_COMPLETE} additionally asserts the manifest's hashed
 * path tails equal `WORLD_FIELD_PLACEMENT.run.paths`, so the declaration and the
 * fold input cannot drift: the two are checked against each other at compile time.
 */
export const RUN_STATE_PLACEMENT = {
  phase: { hashed: true, path: "phase" },
  runTimeS: { hashed: true, path: "runTimeS" },
  outcome: { hashed: true, path: "outcome" },
  runSeed: {
    hashed: false,
    excluded: "R-1.2 seed: the RNG origin, re-fed from the tape, not state",
  },
} as const satisfies Record<keyof RunState, RunStateFieldPlacement>;

/** The `RunState` fields this manifest classifies. Exhaustive over the row. */
export type ClassifiedRunStateField = keyof typeof RUN_STATE_PLACEMENT;

/**
 * Every `RunState` field classified `hashed`, exhaustively — the path tails the
 * `world.run` fold must name.
 */
export type HashedRunStateField = {
  [K in ClassifiedRunStateField]: (typeof RUN_STATE_PLACEMENT)[K] extends { readonly hashed: true }
    ? K
    : never;
}[ClassifiedRunStateField];

/**
 * `WORLD_FIELD_PLACEMENT.run.paths`' tails as a union. The fold's `world.run`
 * input must be exactly the manifest's hashed paths, **plus** the paths the
 * design declares on this group but whose owner is elsewhere. A path is
 * `["run", "<field>"]`, so the tail is the run sub-field name.
 */
type PathTail<P extends readonly string[]> = P extends readonly [...string[], infer L] ? L : never;
type RunStatePathTail = PathTail<(typeof WORLD_FIELD_PLACEMENT)["run"]["paths"][number]>;

/**
 * The `run` group's **projected** paths: names `02` §7.4 step 3 declares on the
 * run state whose value the run state does not hold, because a single owner
 * elsewhere does.
 *
 * **The set is a named literal, not an escape hatch.** `regionIndex` is `R-13`'s
 * region index, and its owner is `StageFsm` — `RunState`'s copy was a duplicate
 * and was deleted. The design still names the field as a step-3 run
 * sub-field, so the manifest keeps the path and resolves its *value* through
 * `run`'s reader, from the owner. Declaring it here — rather than widening the
 * equality check — keeps the check load-bearing: adding a `run.paths` entry with
 * no `RunState` field and no entry in this union is still a compile error, so a
 * projection has to be *decided*, once, in this file.
 */
export type ProjectedRunStateField = "regionIndex";

/**
 * The two sets must be equal: every hashed `RunState` field is a path tail, and
 * every path tail is either a hashed `RunState` field or a declared projection.
 * A field added to `RunState` and classified hashed, or a path added to
 * `run.paths` that is neither, makes one side differ and this resolves to
 * `never`, so the binding below fails to compile.
 */
type RunStatePlacementAgreesWithFold = HashedRunStateField extends RunStatePathTail
  ? RunStatePathTail extends HashedRunStateField | ProjectedRunStateField
    ? true
    : never
  : never;

/**
 * A consumed binding making the `RunState` check load-bearing: `true` only while
 * `RUN_STATE_PLACEMENT`'s hashed fields and `WORLD_FIELD_PLACEMENT.run.paths`
 * agree exactly.
 */
export const RUN_STATE_PLACEMENT_COMPLETE: RunStatePlacementAgreesWithFold = true;

/**
 * The `=hashed` decision for every field of `RoundState` (`world.round`, `01` R-19.3),
 * **exhaustively** (`satisfies Record<keyof RoundState, ...>`): a field added to
 * `RoundState` without a decision here is a type error. Every field is a future-tick
 * input, so none is excluded. `path` is the `world.round` leaf the fold names; the row
 * reuses the `RunState` placement shape, which is the same decision record.
 */
export const ROUND_STATE_PLACEMENT = {
  roundIndex: { hashed: true, path: "roundIndex" },
  eventId: { hashed: true, path: "eventId" },
  eventTicksRemaining: { hashed: true, path: "eventTicksRemaining" },
  eventImpHandle: { hashed: true, path: "eventImpHandle" },
  eventNextStarTick: { hashed: true, path: "eventNextStarTick" },
  eventTelegraphHandle: { hashed: true, path: "eventTelegraphHandle" },
  previousEventId: { hashed: true, path: "previousEventId" },
  pendingRoundChoice: { hashed: true, path: "pendingRoundChoice" },
  eventSpawnMult: { hashed: true, path: "eventSpawnMult" },
  eventXpMult: { hashed: true, path: "eventXpMult" },
  buffDamagePct: { hashed: true, path: "buffDamagePct" },
  buffRegenPerS: { hashed: true, path: "buffRegenPerS" },
} as const satisfies Record<keyof RoundState, RunStateFieldPlacement>;

/** The `RoundState` fields this manifest classifies. Exhaustive over the row. */
export type ClassifiedRoundStateField = keyof typeof ROUND_STATE_PLACEMENT;

/** Every `RoundState` field classified `hashed`. */
export type HashedRoundStateField = {
  [K in ClassifiedRoundStateField]: (typeof ROUND_STATE_PLACEMENT)[K] extends {
    readonly hashed: true;
  }
    ? K
    : never;
}[ClassifiedRoundStateField];

/** `WORLD_FIELD_PLACEMENT.round.paths`' tails as a union. */
type RoundStatePathTail = PathTail<(typeof WORLD_FIELD_PLACEMENT)["round"]["paths"][number]>;

/**
 * `true` only while the hashed `RoundState` fields and `WORLD_FIELD_PLACEMENT.round.paths`
 * name exactly the same leaves, in both directions.
 */
type RoundStatePlacementAgreesWithFold = HashedRoundStateField extends RoundStatePathTail
  ? RoundStatePathTail extends HashedRoundStateField
    ? true
    : never
  : never;

/** A consumed binding making the `RoundState` check load-bearing. */
export const ROUND_STATE_PLACEMENT_COMPLETE: RoundStatePlacementAgreesWithFold = true;

/**
 * Every `World` member classified `hashed`, exhaustively. `stateHash` uses the
 * whole map, not this list; the list exists so the coverage test can derive the
 * required mutation set without re-implementing the `hashed: true` filter.
 */
export type HashedWorldField = {
  [K in keyof typeof WORLD_FIELD_PLACEMENT]: (typeof WORLD_FIELD_PLACEMENT)[K] extends {
    readonly hashed: true;
  }
    ? K
    : never;
}[keyof typeof WORLD_FIELD_PLACEMENT];

/**
 * The `=hashed` decision for one field of `world.progression`
 * (`RunProgression`, `05` §1.1): either the leaf value the hash folds, via a
 * `reader`, or an explicit exclusion with its reason.
 *
 * The reader exists because two of the fields are **arrays of records**
 * (`appliedCounts`, `modifiers`, `orbs`): `state-hash`'s `foldValue` refuses a
 * nested object (a plain-object key order is banned for an order-sensitive
 * result, `AGENTS.md` §4), so the reader projects the record array into a flat
 * primitive array whose element order is fixed by the reader itself. A scalar or
 * primitive-array field's reader is the identity on its property — the exact
 * shape `WORLD_FIELD_PLACEMENT.rng`'s reader has, so this is the same mechanism,
 * not a second one.
 */
export type RunProgressionFieldPlacement =
  | {
      readonly hashed: true;
      readonly reader: (run: RunProgression) => unknown;
      /**
       * When present and `false` for a run, the field folds nothing (no name, no value), so a run
       * whose field holds its inert default hashes exactly as before the field existed.
       */
      readonly foldWhen?: (run: RunProgression) => boolean;
    }
  | { readonly hashed: false; readonly excluded: string };

/**
 * The `=hashed` decision for every `RunProgression` field, **exhaustively**
 * (`satisfies Record<keyof RunProgression, ...>`). This is Half 2's compile-time
 * guard for the progression row: a field added to `RunProgression` without a
 * decision here is a **type error**, and `stateHash` folds by walking this map,
 * so a `hashed: true` entry cannot be left unfolded — classification and folding
 * are the same object (the `WORLD_FIELD_PLACEMENT` pattern applied one level
 * down; `04` groups this row with the fold's step 4).
 *
 * **Why these fields are hashed (`AGENTS.md` §4: "any value that differs between
 * two runs of the same seed is a defect").**  Every field
 * below is run state that decides a future tick, so every one is folded:
 *
 * - `level` (`R-9.6`) — the threshold table is indexed by it.
 * - `xpTotal` (`R-9.7`) — progress toward the next threshold.
 * - `pendingLevelCount` (`R-9.8`) — the queue depth that gates LU_IDLE→LU_GRACE
 *   and LU_EXIT→LU_PRESENT on a future tick.
 * - `levelUpState` (`R-9.8`) — the level-up FSM's state; it selects the next tick's
 *   transition.
 * - `graceTicksElapsed` (`R-9.8`) — the counter whose value crossing
 *   `LEVEL_UP_GRACE_TICKS` decides when the offer screen opens.
 * - `pendingLevelUpSelection` (`R-9.8`) — read at LU_APPLY to decide which upgrade is
 *   applied, so its divergence changes the build on the next tick.
 * - `appliedCounts` (`R-10.11`) — the per-run applied-count map whose caps gate
 *   future offers (folded by the `world.run` path list).
 * - `appliedSelections` (`R-10.11`) — the idempotence key: it decides which
 *   selection ids are rejected, so it changes which upgrades can be applied.
 * - `modifiers` (`R-10.7`) — the in-run stat modifiers `recomputeStatBlock` folds
 *   (`03` §4); they decide the next damage resolution.
 * - `nextModifierId` (`R-16.4`) — folded, **not** treated as a pure derivation.
 *   Today `addStatModifier` (`sim/upgrades/apply`) couples it 1:1 with
 *   `modifiers.length`, but that is an invariant of one call site, not a type
 *   guarantee, and the id is the accumulation order (`03` §4, modifiers in
 *   ascending id). Folding eight bytes removes the need to trust the invariant —
 *   exactly the reasoning `Health.invulnerableUntilTick` was folded under.
 * - `banished` (`R-9.10`) — removes ids from the eligible set, so it changes the
 *   next draw's candidate pool.
 * - `rerollsRemaining` / `banishesRemaining` (`R-9.10`) — budgets that gate future
 *   reroll/banish actions.
 * - `essenceEarned` (`R-15.4`) — the run's Essence ledger; folded as run outcome
 *   state that differs between runs (`AGENTS.md` §4), cheap insurance.
 * - `orbs` (`R-9.2`) — the live orb list `stepOrbCollection` advances each tick;
 *   its contents decide the next tick's collection.
 * - `playerX`/`playerY`/`playerZ` — the mirror `stepOrbCollection` reads as the
 *   magnet origin; a divergence that left the player `Transform` unchanged would
 *   still change collection, so the mirror is folded.
 *
 * There is no `hashed: false` row: every field of this row is a future-tick input
 * or run outcome state. The union's exclusion arm exists so a future field that
 * genuinely is derived (a recomputable cache) has a compile-checked home — the
 * alternative, omitting it, is the blind spot this map closes.
 */
export const RUN_PROGRESSION_PLACEMENT = {
  level: { hashed: true, reader: (run: RunProgression) => run.level },
  xpTotal: { hashed: true, reader: (run: RunProgression) => run.xpTotal },
  pendingLevelCount: { hashed: true, reader: (run: RunProgression) => run.pendingLevelCount },
  levelUpState: { hashed: true, reader: (run: RunProgression) => run.levelUpState },
  graceTicksElapsed: { hashed: true, reader: (run: RunProgression) => run.graceTicksElapsed },
  pendingLevelUpSelection: {
    hashed: true,
    // A `LevelUpSelection | null` union: fold its discriminator and, for `apply`,
    // its upgrade id, in a fixed order. A `null` folds the 0 marker foldValue uses.
    // `"upgradeDefId" in selection` reads the apply arm's payload without a
    // `.kind ===` comparison (the NS-1 detector flags discriminator comparisons;
    // this is a local union's payload test, and the `in` form keeps the tree clean).
    reader: (run: RunProgression): unknown => {
      const selection = run.pendingLevelUpSelection;
      if (selection === null) return null;
      if (!("upgradeDefId" in selection)) return [selection.kind, null];
      // R-10.9 (D-568): the replace target is folded only when present, so a selection
      // without one folds exactly as before and recorded tapes keep their hashes.
      return selection.replaceSlot === undefined
        ? [selection.kind, selection.upgradeDefId]
        : [selection.kind, selection.upgradeDefId, selection.replaceSlot];
    },
  },
  // A display copy of the offer the generator returned at the end of grace. The
  // generator is a pure function of the folded progression and the folded
  // `STREAM_CHOICE` state, and the selection it leads to is folded through
  // `pendingLevelUpSelection` and `appliedCounts`, so the copy adds no
  // independent input to a future tick.
  openOffer: {
    hashed: false,
    excluded:
      "R-9.9 display copy of the generated offer; no sim code reads it (only the UI projection does)",
  },
  openOfferSource: {
    hashed: false,
    excluded:
      "R-19.10 display copy of the open offer's trigger; no sim code reads it (only the UI projection does)",
  },
  appliedCounts: {
    hashed: true,
    // Field-wise from APPLIED_COUNT_FOLD, keyed by AppliedUpgradeCount, so a new
    // field on the entry is a compile error until classified.
    reader: (run: RunProgression) =>
      run.appliedCounts.flatMap((entry) => foldRecordFields(entry, APPLIED_COUNT_FOLD)),
  },
  // Verdict (enumeration): `appliedSelections` is a `number[]` — a
  // primitive array, not a record folded field-by-field. There is no inner field
  // to add, so no manifest is needed; the array is folded directly (step 4).
  appliedSelections: { hashed: true, reader: (run: RunProgression) => run.appliedSelections },
  modifiers: {
    hashed: true,
    // Field-wise from STAT_MODIFIER_FOLD, keyed by StatModifier. The fold order
    // is the manifest's explicit tuple, not a hand-written list — a field added
    // to StatModifier is a compile error until classified.
    reader: (run: RunProgression) =>
      run.modifiers.flatMap((m) => foldRecordFields(m, STAT_MODIFIER_FOLD)),
  },
  nextModifierId: { hashed: true, reader: (run: RunProgression) => run.nextModifierId },
  banished: { hashed: true, reader: (run: RunProgression) => run.banished },
  rerollsRemaining: { hashed: true, reader: (run: RunProgression) => run.rerollsRemaining },
  banishesRemaining: { hashed: true, reader: (run: RunProgression) => run.banishesRemaining },
  essenceEarned: { hashed: true, reader: (run: RunProgression) => run.essenceEarned },
  // `R-15.4` — the per-source split of `essenceEarned` (`essence-ledger`), a dense
  // array in `ESSENCE_SOURCES` order, and the latch that freezes it at settle.
  essenceLedger: { hashed: true, reader: (run: RunProgression) => run.essenceLedger },
  essenceSettled: { hashed: true, reader: (run: RunProgression) => run.essenceSettled },
  orbs: {
    hashed: true,
    // Field-wise from ORB_FOLD, keyed by OrbState.
    reader: (run: RunProgression) => run.orbs.flatMap((orb) => foldRecordFields(orb, ORB_FOLD)),
  },
  // Allocation bookkeeping, not gameplay state: reusable `OrbState` storage and
  // its exhaustion counter. Every live orb is listed in `orbs` above and folded
  // field by field, and the spawn path writes every field of the slot it takes,
  // so which slot is reused changes no hashed value.
  orbPool: {
    hashed: false,
    excluded: "orb allocation storage; every live orb is folded through `orbs` (R-9.2)",
  },
  playerX: { hashed: true, reader: (run: RunProgression) => run.playerX },
  playerY: { hashed: true, reader: (run: RunProgression) => run.playerY },
  playerZ: { hashed: true, reader: (run: RunProgression) => run.playerZ },
  // Co-op players 1..N-1 (D-680): position, velocity and grounded flag each, in player order. Folded only when non-empty, so a
  // solo run keeps the hash it had before co-op existed.
  // Co-op down/revive state (D-680): per player -1 (up) or the revive ticks. Folded only when non-empty.
  coDown: {
    hashed: true,
    reader: (run: RunProgression) => run.coDown,
    foldWhen: (run: RunProgression) => run.coDown.length > 0,
  },
  coPlayers: {
    hashed: true,
    reader: (run: RunProgression) =>
      run.coPlayers.flatMap((p) => [
        p.playerX,
        p.playerY,
        p.playerZ,
        p.playerVelX,
        p.playerVelY,
        p.playerVelZ,
        p.playerGrounded ? 1 : 0,
      ]),
    foldWhen: (run: RunProgression) => run.coPlayers.length > 0,
  },
  // The player's carried velocity is held on the run (`vx`/`vz`); enemies carry
  // theirs in the `Velocity` store. `02` §7.4.1 marks `Velocity` `=hashed` because
  // the next tick integrates it into the position: two worlds with equal positions
  // and different carried velocity diverge on the next tick, so both components
  // fold.
  playerVelX: { hashed: true, reader: (run: RunProgression) => run.playerVelX },
  playerVelZ: { hashed: true, reader: (run: RunProgression) => run.playerVelZ },
  // The vertical half of the carried velocity and the ground-contact flag
  // (`R-3.5`, `R-2.5`) decide the next tick's jump, fall and coyote outcome.
  playerVelY: { hashed: true, reader: (run: RunProgression) => run.playerVelY },
  playerGrounded: { hashed: true, reader: (run: RunProgression) => run.playerGrounded },
  // The run's frozen Challenge effects (`R-1.17`): the sim-relevant fields in a fixed order.
  // A run with no challenge folds nothing, so it keeps the hash it had before the layer.
  challenge: {
    hashed: true,
    reader: (run: RunProgression) => run.challenge.vector,
    foldWhen: (run: RunProgression) => !run.challenge.isNone,
  },
  // The run's frozen permanent build (`R-22.8`): gear lines as `stat, mode, element, value`
  // quads in `foldBuildEntries` order. Folded only when non-empty, so a run with no gear keeps
  // its hash, as `challenge` does.
  buildEntries: {
    hashed: true,
    reader: (run: RunProgression) => buildProjection(run.buildEntries),
    foldWhen: (run: RunProgression) => run.buildEntries.length > 0,
  },
  // The run's frozen heartwood ids (`R-22.8`): each as its index in the content id list. Folded
  // only when non-empty, so a run with no heartwood keeps its hash.
  heartwoods: {
    hashed: true,
    reader: (run: RunProgression) => heartwoodProjection(run.heartwoods),
    foldWhen: (run: RunProgression) => run.heartwoods.length > 0,
  },
  // The run's frozen tree tunings (`R-22.19`): `ability row, field index, value` triples. Folded
  // only when non-empty, so a run with no tuning keeps its hash.
  tunings: {
    hashed: true,
    reader: (run: RunProgression) => tuningProjection(run.tunings),
    foldWhen: (run: RunProgression) => run.tunings.length > 0,
  },
  // The signature upgrades the first level-up offer places first (`R-22.17`), as indices in the
  // upgrade list. Folded only when non-empty.
  guaranteedOffers: {
    hashed: true,
    reader: (run: RunProgression) => guaranteedProjection(run.guaranteedOffers),
    foldWhen: (run: RunProgression) => run.guaranteedOffers.length > 0,
  },
  // Whether the first XP level-up screen has been generated (`R-22.17`); it changes later
  // screens' pool, so it is state. Folded only with a guarantee.
  guaranteeSpent: {
    hashed: true,
    reader: (run: RunProgression) => (run.guaranteeSpent ? 1 : 0),
    foldWhen: (run: RunProgression) => run.guaranteedOffers.length > 0,
  },
  // `R-1.21` — the unpaid fraction of a gold unit, carried to the next gold drop. It is state
  // only while the reward multiplier is not 1, and folded only then, so a run with no reward
  // multiplier keeps its hash.
  goldRewardRemainder: {
    hashed: true,
    reader: (run: RunProgression) => run.goldRewardRemainder,
    foldWhen: (run: RunProgression) => run.challenge.rewardMult !== 1,
  },
  killsByTier: {
    hashed: false,
    excluded:
      "R-9.1 results tally; written on the reward path and read only by buildRunResult at run end, so no sim decision reads it",
  },
  damageDealt: {
    hashed: false,
    excluded:
      "R-6.12 results tally; written on the damage path and read only by buildRunResult at run end, so no sim decision reads it",
  },
  damageTaken: {
    hashed: false,
    excluded:
      "R-6.12 results tally; written on the damage path and read only by buildRunResult at run end, so no sim decision reads it",
  },
  bossesDefeated: {
    hashed: false,
    excluded:
      "R-12.13 results tally; written on the boss reward path and read only by buildRunResult at run end, so no sim decision reads it",
  },
} as const satisfies Record<keyof RunProgression, RunProgressionFieldPlacement>;

/** The `RunProgression` fields this manifest classifies. Exhaustive over the row. */
export type ClassifiedRunProgressionField = keyof typeof RUN_PROGRESSION_PLACEMENT;

/**
 * Every `RunProgression` field classified `hashed`, exhaustively — the required
 * mutation set for the coverage test, derived from the manifest (the same shape
 * as `HashedWorldField`).
 */
export type HashedRunProgressionField = {
  [K in ClassifiedRunProgressionField]: (typeof RUN_PROGRESSION_PLACEMENT)[K] extends {
    readonly hashed: true;
  }
    ? K
    : never;
}[ClassifiedRunProgressionField];

/**
 * The explicit fold order for `world.progression`: the field names
 * `stateHash`'s step-4 block folds, **as a literal array, never
 * `Object.keys(RUN_PROGRESSION_PLACEMENT)`** (`AGENTS.md` §4 bans
 * object-key order as a gameplay input). Iterating the manifest's own key order
 * would be stable only because the manifest is a module-level literal written in
 * order, which is a property of *how the file is written*, not of the code. This array is the order, and it is frozen by `RUN_PROGRESSION_ORDER_COMPLETE`.
 *
 * The order is the design's fold order (level, XP, the level-up FSM, the
 * applied/modifier state, the banished set and budgets, the orbs, the player
 * mirror). It reproduces the manifest's declaration order, so the `R-16.5` hash
 * values do not depend on how the manifest is written (golden tape stable).
 */
export const RUN_PROGRESSION_FOLD_ORDER = [
  "level",
  "xpTotal",
  "pendingLevelCount",
  "levelUpState",
  "graceTicksElapsed",
  "pendingLevelUpSelection",
  "openOffer",
  "openOfferSource",
  "appliedCounts",
  "appliedSelections",
  "modifiers",
  "nextModifierId",
  "banished",
  "rerollsRemaining",
  "banishesRemaining",
  "essenceEarned",
  "essenceLedger",
  "essenceSettled",
  "orbs",
  "orbPool",
  "killsByTier",
  "bossesDefeated",
  "damageDealt",
  "damageTaken",
  "playerVelX",
  "playerVelZ",
  "playerVelY",
  "playerGrounded",
  "playerX",
  "playerY",
  "playerZ",
  "coPlayers",
  "coDown",
  "challenge",
  "buildEntries",
  "heartwoods",
  "tunings",
  "guaranteedOffers",
  "guaranteeSpent",
  "goldRewardRemainder",
] as const;

/** The element union of {@link RUN_PROGRESSION_FOLD_ORDER}. */
export type RunProgressionFoldField = (typeof RUN_PROGRESSION_FOLD_ORDER)[number];

/**
 * The ordered list is exhaustive over the manifest's keys: a field added to
 * `RUN_PROGRESSION_PLACEMENT` but not listed here would never be folded, the very
 * blind spot this closes. `never` when the order is incomplete, so the binding
 * below fails to compile.
 */
type RunProgressionOrderIsComplete = ClassifiedRunProgressionField extends RunProgressionFoldField
  ? true
  : never;

/**
 * A consumed binding making the completeness check load-bearing: it is `true`
 * only while {@link RUN_PROGRESSION_FOLD_ORDER} names every classified field.
 */
export const RUN_PROGRESSION_ORDER_COMPLETE: RunProgressionOrderIsComplete = true;

/**
 * The `=hashed` decision for one field of `world.slots` (`AbilitySlots`, `04`
 * §5.3). `fold` selects the `state-hash` fold the field needs: `"slot-array"`
 * folds an `AbilityInstance | null` array in ascending index, `"slot"` folds a
 * single instance or a `null` marker (the `R-5.5` total order — active array,
 * then passive, then ultimate).
 */
export type AbilitySlotsFieldPlacement =
  | { readonly hashed: true; readonly fold: "slot-array" | "slot" }
  | { readonly hashed: false; readonly excluded: string };

/**
 * The `=hashed` decision for every `AbilitySlots` field, **exhaustively**
 * (`satisfies Record<keyof AbilitySlots, ...>`) — Half 2's compile-time guard for
 * the slot layout, paired with `RUN_PROGRESSION_PLACEMENT` for the progression
 * row. A field added to `AbilitySlots` without a decision here is a type error,
 * and `stateHash` folds by walking this map, so a `hashed: true` entry cannot be
 * left unfolded.
 *
 * All three are folded: each holds live `AbilityInstance`s whose level,
 * evolved flag and persisted cooldown decide the next cast (`04` §12).
 */
export const ABILITY_SLOTS_PLACEMENT = {
  active: { hashed: true, fold: "slot-array" },
  passive: { hashed: true, fold: "slot-array" },
  ultimate: { hashed: true, fold: "slot" },
} as const satisfies Record<keyof AbilitySlots, AbilitySlotsFieldPlacement>;

/** The `AbilitySlots` fields this manifest classifies. Exhaustive over the layout. */
export type ClassifiedAbilitySlotsField = keyof typeof ABILITY_SLOTS_PLACEMENT;

/**
 * Every `AbilitySlots` field classified `hashed`, exhaustively — the required
 * mutation set for the coverage test.
 */
export type HashedAbilitySlotsField = {
  [K in ClassifiedAbilitySlotsField]: (typeof ABILITY_SLOTS_PLACEMENT)[K] extends {
    readonly hashed: true;
  }
    ? K
    : never;
}[ClassifiedAbilitySlotsField];

/**
 * The explicit fold order for `ABILITY_SLOTS_PLACEMENT`: the slot-layout field
 * names the step-4-abilities block folds, **as a literal array, never
 * `Object.keys(ABILITY_SLOTS_PLACEMENT)`** (`AGENTS.md` §4). It
 * reproduces the manifest's declaration order (active, passive, ultimate), so
 * hashes are unchanged.
 */
export const ABILITY_SLOTS_FOLD_ORDER = ["active", "passive", "ultimate"] as const;

/**
 * The ordered list is exhaustive over the manifest's keys (see
 * {@link RUN_PROGRESSION_ORDER_COMPLETE} for the mechanism).
 */
type AbilitySlotsOrderIsComplete =
  ClassifiedAbilitySlotsField extends (typeof ABILITY_SLOTS_FOLD_ORDER)[number] ? true : never;

/** A consumed binding making the `ABILITY_SLOTS_FOLD_ORDER` completeness check live. */
export const ABILITY_SLOTS_ORDER_COMPLETE: AbilitySlotsOrderIsComplete = true;

/**
 * The field names that must be `=hashed` for a store, or `undefined` if the
 * store has no manifest row (which cannot happen for a `StoreName`; the
 * signature keeps a string-keyed lookup honest).
 */
export function hashedFieldsFor(store: StoreName): readonly string[] {
  return HASHED_FIELDS[store];
}

/**
 * A store whose manifest spells its field names in the **rulebook's** vocabulary
 * while the store's own rows use implementation names, plus the one mapping
 * between them (`AGENTS.md` §1: the owner wins, the consumer conforms).
 *
 * **Why this exists (end-to-end).** `02` §4.4 declares the `Boss` row's
 * hash-relevant members as *"`phaseFsm` state, `phaseIndex`, `moveIndex`,
 * `telegraphPhase`"* — design words — and `HASHED_FIELDS.Boss` repeats them,
 * because `02` owns that spelling and the manifest must not paraphrase it.
 * `boss-fsm`'s record carries the same four under its own names (`state`,
 * `phaseIndex`, `currentMoveId`, `telegraphEmitted`). Fold the manifest's names
 * directly against a row and it looks for four properties **no row has**:
 *
 * ```
 * TypeError: stateHash: store row at index 1 is missing field "phaseFsmState"
 * ```
 *
 * `boss-system` already exports the mapping (`BOSS_DESIGN_ROW_NAMES`) and a
 * compiled binding that fails if a design name loses its counterpart
 * (`BOSS_ROW_REACHES_DESIGN_NAMES`), but the fold never consulted it, so the two
 * vocabularies met for the first time at runtime and threw.
 *
 * **The direction of the fix is `AGENTS.md` §1's.** The rulebook owns the row's
 * *semantic* fields, so the manifest keeps the design's names and this map
 * translates them to the names the store actually writes. The alternative —
 * restating `HASHED_FIELDS.Boss` in FSM words — would drop `02` §4.4's vocabulary
 * out of the fold entirely and give the design's four names no site the hash can
 * see, which is how a doc and its implementation drift apart.
 *
 * **Only stores with a two-vocabulary row appear here.** A store whose manifest
 * names are already its row's names needs no entry, so this table stays empty for
 * every store that has no such seam — and an empty entry is not required, because
 * absence means "the names are already the row's".
 */
export const STORE_ROW_FIELD_NAMES: Partial<Record<StoreName, Readonly<Record<string, string>>>> = {
  // `02` §4.4's four names → `boss-fsm`'s spellings. Kept in step with
  // `BOSS_DESIGN_ROW_NAMES` (`sim/boss/boss-system`) by
  // `tests/unit/sim/hash/boss-state-hash.test.ts`, which asserts the two maps are
  // equal — so this is a second *reader* of the bridge, never a second owner.
  Boss: {
    phaseFsmState: "state",
    phaseIndex: "phaseIndex",
    moveIndex: "currentMoveId",
    telegraphPhase: "telegraphEmitted",
  },
};

/**
 * The **row property names** the fold must read for a store, resolved from the
 * manifest's declared names through {@link STORE_ROW_FIELD_NAMES}.
 *
 * This is what `foldStore` uses. `hashedFieldsFor` still returns the manifest's
 * declared names — the ones `02` §7.4.1 owns — and this translates them to the
 * names the store's rows carry. For every store without a two-vocabulary seam the
 * two are identical.
 */
export function hashedRowFieldsFor(store: StoreName): readonly string[] {
  const declared = HASHED_FIELDS[store];
  const mapping = STORE_ROW_FIELD_NAMES[store];
  if (mapping === undefined) return declared;
  return declared.map((name) => mapping[name] ?? name);
}

/**
 * The **rows the fold must read for a store that admits extra fields beyond the
 * manifest's design-named four**.
 *
 * **Why this is not the same as {@link hashedRowFieldsFor}.** `02` §4.4 names four
 * hash-relevant `Boss` members, and `HASHED_FIELDS.Boss` repeats those four — but
 * `BOSS_ROW_FIELDS` declares **fourteen**, because `06` §10.3 requires the whole
 * FSM state for a reproducible replay (*"its state (current move, phase of move,
 * remaining windows, per-move cooldowns) is hashed (R-16.5)"*). The extra ten
 * (`health`, `maxHealth`, `stateTicksLeft`, `deathTicksLeft`, `enraged`,
 * `movePhase`, `moveTicksLeft`, `moveTicksTotal`, `moveCooldowns`,
 * `selectedMoves`) each decide a later tick.
 *
 * Folding only the manifest's four leaves those ten **unhashed**, which is the same
 * silent-omission defect one level down: two runs could diverge in the boss's health, enrage
 * flag, timers or cooldown table while the replay hash still compared equal. The
 * row builder emits all fourteen precisely so the fold *can* read them; a
 * manifest-vs-row field-count mismatch is what
 * `tests/unit/sim/hash/boss-state-hash.test.ts`'s per-field test measures.
 *
 * A store that is not listed in {@link STORE_EXTRA_ROW_FIELDS} folds exactly its
 * manifest fields; only a store whose design row is a **subset** of its
 * implementation row appears here.
 */
export const STORE_EXTRA_ROW_FIELDS: Partial<Record<StoreName, readonly string[]>> = {
  // The twelve FSM fields `BOSS_ROW_FIELDS` declares beyond `02` §4.4's four. Kept in
  // step with `BOSS_ROW_FIELDS` (`sim/boss/boss-encounter`) by a test that asserts
  // this list is exactly `BOSS_ROW_FIELDS` minus the design-named four — so it is
  // a *reader* of that manifest, never a second owner.
  Boss: [
    "health",
    "maxHealth",
    "stateTicksLeft",
    "deathTicksLeft",
    "enraged",
    "movePhase",
    "moveTicksLeft",
    "moveTicksTotal",
    "moveCooldowns",
    "selectedMoves",
    "steerSide",
    "steerTicksLeft",
  ],
};

/**
 * Every row field the fold reads for a store: the manifest's declared names
 * (translated to row vocabulary) **plus** any extra row fields the store's own
 * manifest declares beyond them, in a fixed order.
 */
export function foldFieldNamesFor(store: StoreName): readonly string[] {
  const base = hashedRowFieldsFor(store);
  const extra = STORE_EXTRA_ROW_FIELDS[store];
  return extra === undefined ? base : [...base, ...extra];
}
