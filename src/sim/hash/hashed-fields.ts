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

import type { StoreName } from "@/sim/ecs";
import type { World } from "@/sim/bootstrap";

/**
 * The store order the hash folds in: `02` §4.4's declaration order, top to
 * bottom. A literal array rather than a map's key order, because plain-object
 * key order is banned for order-sensitive results (`AGENTS.md` §4).
 */
export const HASH_STORE_ORDER: readonly StoreName[] = [
  "Transform",
  "Velocity",
  "Health",
  "Player",
  "Enemy",
  "Boss",
  "Target",
  "Movement",
  "AbilityInstance",
  "Projectile",
  "Lifetime",
  "ExperiencePickup",
  "StatusEffects",
  "RenderReference",
  "SpawnAnchorRef",
  "HazardVolume",
  "Portal",
  "Summon",
  "Invulnerability",
  "KnockbackState",
  "RewardTag",
];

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
  Transform: ["pos", "rotY"],
  Velocity: ["vx", "vy", "vz", "grounded"],
  // `02` §7.4.1 declares `Health` "Yes — all fields". The five scalars alone are
  // not all fields: `invulnerableUntilTick` (`R-7.5`) and `dyingUntilTick`
  // (`R-7.6`) each decide a future tick (i-frame eligibility, despawn timing), so
  // leaving them out let two worlds with different death/i-frame timing hash
  // identically (review finding 91-2). They are folded here, from `HealthRow`.
  Health: [
    "health",
    "maxHealth",
    "shield",
    "shieldMax",
    "regen",
    "invulnerableUntilTick",
    "dyingUntilTick",
  ],
  Player: ["controllerState", "dashState", "coyote", "buffer"],
  Enemy: ["archetypeId", "faction", "spawnAnchorIdx", "tier"],
  Boss: ["phaseFsmState", "phaseIndex", "moveIndex", "telegraphPhase"],
  Target: ["targetHandle", "lockedAt"],
  Movement: ["desiredDir"],
  AbilityInstance: ["cooldownLeft", "triggerKind"],
  Projectile: ["pos", "vel", "lifetime", "pierceRem", "homingTarget", "behaviorKind", "ballistic"],
  Lifetime: ["remainingTicks"],
  ExperiencePickup: ["xpValue"],
  // `StatusEffects` hashes the inline instance array and its count (02 §7.4).
  StatusEffects: ["instances", "count"],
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
       * folded iff it is declared — the property F-3 asks for.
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
 * The `R-16.5` fold steps, in the order the hash folds them. `R-16.8` folds the
 * content version as the hash *seed* first; the stores block is step 2; the
 * budget accumulator has no home in the run-state enum so folds immediately
 * after the store block (step 2b, `02` §7.4); the run FSM state folds at step 3
 * (`R-16.5` step 3's enum plus the fields `02` §7.4 lists beside it); the run's
 * progression (`world.progression`) folds at step 4 (`R-16.5` step 4); the run's
 * ability slot arrays (`world.slots`) fold immediately after, at the step-4 tail
 * (`04` §1672 groups the slot arrays with the applied-count map, which is part of
 * step 4's progression); the four gameplay stream states fold last (step 5).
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
 * (`R-11.12`) and folds at `"after-stores"` (`02` §7.4 step 2b).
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
      ["run", "regionIndex"],
    ],
  },
  stores: { hashed: true, step: "stores", paths: [] },
  handles: {
    hashed: false,
    excluded:
      "handle index/generation table. Deliberately not a hash input, and Q-21 is now CLOSED " +
      "as 'do not fold' against the design, not left as an open blind spot: R-16.5 enumerates " +
      "the hash inputs (tick, =hashed store fields, run state, level/XP, RNG streams) and " +
      "`handles` is not among them; 02 §7.4's authoritative =hashed table lists 21 stores and " +
      "omits it; 02 §7.4's placement note explicitly declines to add a sixth step; and R-16.7 " +
      "makes the omission safe — allocation is monotonic with a free-list, so the entity id " +
      "sequence is reproducible and cannot diverge between two runs of one tape. The store fold " +
      "covers each occupied row's slot index, so entity placement still diverges through the " +
      "store rows. RESIDUAL (recorded, not hidden): this holds only while the free-list is " +
      "deterministic — a system releasing entities in non-deterministic order could diverge " +
      "generations with every store row identical, and the hash would not notice. Guarded by " +
      "the free-list invariant + LIFO-order tests, not by the hash. See docs/plans/" +
      "M0.5-followups.md Q-21.",
  },
  rng: {
    hashed: true,
    step: "stream",
    // The four gameplay stream states (indices 0-3); STREAM_COSMETIC (index 4)
    // is excluded (R-16.1). RNG_STREAM_NAMES is the R-16.1 ordered list.
    paths: [["STREAM_SIM"], ["STREAM_COMBAT"], ["STREAM_LOOT"], ["STREAM_CHOICE"]],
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
  progression: {
    hashed: true,
    step: "step4-progression",
    // Folded by `stateHash`'s own step-4 block, not by `foldWorldStep` (the row
    // is a `RunProgression` whose hashed leaves are `level`, `xpTotal` and the
    // `appliedCounts` map — `04` §1672). No declared paths, mirroring `stores`.
    paths: [],
  },
  slots: {
    hashed: true,
    step: "step4-abilities",
    // The run's ability slot arrays (`world.slots`, `04` §5.3). Folded by
    // `stateHash`'s own step-4-abilities block, not by `foldWorldStep`: the row is
    // an `AbilitySlots | null`, and `04` §1672 groups the slot arrays with the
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
  contentVersion: { hashed: true, step: "seed", paths: [["contentVersion"]] },
} as const satisfies Record<keyof World, WorldMemberPlacement>;

/** The `World` member names this classification covers. Exhaustive over `World`. */
export type ClassifiedWorldField = keyof typeof WORLD_FIELD_PLACEMENT;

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
 * The field names that must be `=hashed` for a store, or `undefined` if the
 * store has no manifest row (which cannot happen for a `StoreName`; the
 * signature keeps a string-keyed lookup honest).
 */
export function hashedFieldsFor(store: StoreName): readonly string[] {
  return HASHED_FIELDS[store];
}
