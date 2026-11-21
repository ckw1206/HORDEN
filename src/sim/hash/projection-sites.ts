/**
 * `sim/hash/projection-sites` — the **enumeration of every field-wise projection
 * the `R-16.5` fold performs**, each with a verdict.
 *
 * **The defect this exists to prevent.** A public field added to
 * `AbilityInstance` (the class the slot fold reads by hand) or to `RunState` (the
 * `world.run` member folded by a list of path **strings**) would produce zero
 * typecheck errors unless a manifest keyed by the record type exists. The common
 * cause: if nothing enumerates the set of field-wise projections, a *new* one can
 * be added with no manifest and no check.
 *
 * **What this file is, and is not.** It is an **enumeration with verdicts**: every
 * projection the fold performs is a row here, and a row's `verdict` is `"typed"`
 * (a manifest keyed by the record type makes a new field a compile error) or
 * `"exception"` (it genuinely cannot be typed today; `detail` says which and
 * why). It is deliberately **not** a mechanism that derives the set of projections
 * from code — a compiler cannot see "a field list I did not write a manifest for".
 * The store set *is* closed structurally ({@link STORE_ROW_SITES} is `satisfies
 * Record<StoreName, …>`, so a new store forces a verdict), and the non-store set
 * is closed as a **named union** (`satisfies Record<ProjectionSiteName, …>`) whose manifest-bearing entries are pinned to the identifiers the fold
 * imports by {@link PROJECTION_MANIFESTS} and a source-scan test
 * (`projection-coverage.test.ts`). The `02` §2.2 `World` members are
 * closed by `WORLD_FIELD_PLACEMENT`'s own `satisfies Record<keyof World, …>`, so a
 * new member is a compile error there rather than a row here.
 *
 * **What remains open (named, not hidden).** The checks close the set of **named
 * sites** and tie the manifest-bearing ones to the fold's imports. They do **not**
 * close a projection that reads named fields inside a file the fold never routes
 * through a manifest and that no exception row names — the compiler cannot see
 * "some code reads named fields", and only the store design list and the fold's
 * own imports are independently enumerated. A projection added inside a reader
 * (for example a sub-projection computed in `RUN_PROGRESSION_PLACEMENT`'s reader)
 * is therefore visible to review, not to the build unless it is given a manifest
 * or an exception row. This is the residual `AGENTS.md` §6 requires be stated.
 *
 * **Why the store rows are mostly exceptions.** 19 of the 21 `02` §4.4 store rows
 * have **no interface in the codebase** at M3 (the stores are not built);
 * declaring them would be a placeholder module for the future (`AGENTS.md` §5).
 * `Health`/`Summon` *are* typed (`HealthRow`/`SummonRow`, guarded by
 * `store-row-coverage`). The verdict rows below make every store's status explicit
 * rather than silently absent.
 */

import type { StoreName } from "@/sim/ecs";

/** The verdict for one projection site. */
export interface ProjectionVerdict {
  /** `"typed"` = a manifest keyed by the record type; `"exception"` = noun, with a reason. */
  readonly verdict: "typed" | "exception";
  /** The projection (what it folds). */
  readonly description: string;
  /** Why it is typed, or which projection cannot be typed and why. Never empty. */
  readonly detail: string;
}

/**
 * The verdict for every `02` §4.4 store row — **exhaustive over `StoreName`**
 * (`satisfies`), so a store added to §4.4/`STORE_STORAGE_SIDE` without a verdict
 * is a compile error. The store's field names remain in `HASHED_FIELDS`
 * (`02` §7.4.1's transcription); this map adds the per-row verdict. The typed rows are guarded by `store-row-coverage.ts`.
 */
export const STORE_ROW_SITES = {
  Transform: {
    verdict: "typed",
    description:
      "02 §4.4 Transform row, flat (x, y, z, rotY, facingX, facingZ, prevX, prevZ, prevRotY)",
    detail:
      "TransformRow's hashed fields (x/y/z/rotY) are proven classified against " +
      "HASHED_FIELDS.Transform by TRANSFORM_ROW_FULLY_CLASSIFIED, with the R-2.12 " +
      "interpolation buffers and the R-11.7 facing mirror as declared exclusions " +
      "(store-row-coverage)",
  },
  Velocity: {
    verdict: "typed",
    description: "02 §4.4 Velocity row (vx, vy, vz, grounded)",
    detail:
      "VelocityRow's four columns are proven fully hashed against HASHED_FIELDS.Velocity " +
      "by VELOCITY_ROW_FULLY_HASHED (store-row-coverage)",
  },
  Health: {
    verdict: "typed",
    description: "02 §4.4 Health row (HealthRow)",
    detail:
      "HealthRow's fields are proven fully classified by HEALTH_ROW_FULLY_HASHED (store-row-coverage)",
  },
  Player: {
    verdict: "exception",
    description:
      "02 §4.4 Player row (controllerState, dashTicksLeft, dashDirX, dashDirZ, dashCharges, dashRechargeTicks, coyoteTicks, jumpBufferTicks, stunTicksLeft, stunImmunityTicksLeft)",
    detail: "no PlayerRow interface exists at M3 (store not built)",
  },
  Enemy: {
    verdict: "exception",
    description: "02 §4.4 Enemy row (archetypeId, faction, spawnAnchorIdx, tier)",
    detail: "no EnemyRow interface exists at M3 (store not built)",
  },
  Boss: {
    verdict: "exception",
    description: "02 §4.4 Boss row (phaseFsmState, phaseIndex, moveIndex, telegraphPhase)",
    detail: "no BossRow interface exists at M3 (store not built)",
  },
  Target: {
    verdict: "exception",
    description: "02 §4.4 Target row (targetHandle, lockedAt, lastThinkTick)",
    detail: "no TargetRow interface exists at M3 (store not built)",
  },
  Movement: {
    verdict: "exception",
    description: "02 §4.4 Movement row (desiredDir, accel-model ref)",
    detail: "no MovementRow interface exists at M3 (store not built)",
  },
  AbilityInstance: {
    verdict: "exception",
    description:
      "02 §4.4 AbilityInstance STORE row (ownerHandle, abilityId, cooldownLeft, triggerKind, slotIndex)",
    detail:
      "no store-row interface at M3 (store not built); the distinct runtime class AbilityInstance " +
      "folded by the slot path IS typed — see NON_STORE_PROJECTION_SITES.abilityInstance",
  },
  Projectile: {
    verdict: "exception",
    description:
      "02 §4.4 Projectile row (pos, vel, lifetime, pierceRem, homingTarget, behaviorKind, ballistic)",
    detail: "no ProjectileRow interface exists at M3; ProjectileStore exposes no typed row getter",
  },
  Lifetime: {
    verdict: "exception",
    description: "02 §4.4 Lifetime row (remainingTicks)",
    detail: "no LifetimeRow interface exists at M3 (store not built)",
  },
  ExperiencePickup: {
    verdict: "exception",
    description: "02 §4.4 ExperiencePickup row (xpValue, magnetTarget)",
    detail: "no ExperiencePickupRow interface exists at M3 (store not built)",
  },
  StatusEffects: {
    verdict: "exception",
    description:
      "02 §4.4 StatusEffects row (StatusEffectsRow: flattened instances, count, stunUntilTick, freezeImmunityUntil)",
    detail:
      "the row is a projection built by StatusStore.get, not a stored record; its per-instance " +
      "field order is STATUS_INSTANCE_FOLD_FIELDS, and the fold-coverage test pins every " +
      "StatusInstance field as folded or excluded",
  },
  RenderReference: {
    verdict: "exception",
    description: "02 §4.4 RenderReference row (meshKindId, poolSlot, tint)",
    detail: "no RenderReferenceRow interface exists at M3; 02 §7.4.1 marks the store No",
  },
  SpawnAnchorRef: {
    verdict: "exception",
    description: "02 §4.4 SpawnAnchorRef row (anchorIdx)",
    detail: "no SpawnAnchorRefRow interface exists at M3; 02 §7.4.1 marks the store No",
  },
  HazardVolume: {
    verdict: "exception",
    description: "02 §4.4 HazardVolume row (aabb, kind, tickTimer)",
    detail: "no HazardVolumeRow interface exists at M3 (store not built)",
  },
  Portal: {
    verdict: "exception",
    description: "02 §4.4 Portal row (activationRadius, chargeTicks)",
    detail: "no PortalRow interface exists at M3 (store not built)",
  },
  Summon: {
    verdict: "typed",
    description: "02 §4.4 Summon row (SummonRow: ownerHandle, purpose, lifetimeRemainingTicks)",
    detail:
      "SummonRow's fields are proven fully classified by SUMMON_ROW_FULLY_CLASSIFIED " +
      "(store-row-coverage)",
  },
  Invulnerability: {
    verdict: "exception",
    description: "02 §4.4 Invulnerability row (untilTick, reason)",
    detail: "no InvulnerabilityRow interface exists at M3 (store not built)",
  },
  KnockbackState: {
    verdict: "exception",
    description: "02 §4.4 KnockbackState row (immunityUntilTick)",
    detail: "KnockbackStateRow is the one-field SoA row KNOCKBACK_STATE_FIELDS declares",
  },
  RewardTag: {
    verdict: "exception",
    description: "02 §4.4 RewardTag row (essenceValue, xpValue, tier)",
    detail: "no RewardTagRow interface exists at M3 (store not built)",
  },
} as const satisfies Record<StoreName, ProjectionVerdict>;

/**
 * The **closed name set** of {@link NON_STORE_PROJECTION_SITES}.
 *
 * `Record<string, …>` accepts any key, so a row could be deleted or invented
 * with `typecheck` green, defeating the aim of closing the class "a field-wise
 * projection was added and nothing noticed".
 * Naming the sites as a **union** makes the map exhaustive: deleting a row is a
 * compile error (a required key is missing) and a row for a name not in the union
 * is a compile error (an excess property). That is a *closed list*, not a class
 * closure — the compiler cannot derive "some code reads named fields" — so the
 * set is additionally pinned to the manifests the fold actually consumes by
 * {@link PROJECTION_MANIFESTS} and the source-scan test in
 * `projection-coverage.test.ts` (see the file docstring for what stays open).
 */
export type ProjectionSiteName =
  | "statModifier"
  | "appliedCount"
  | "orb"
  | "abilityInstance"
  | "runState"
  | "roundState"
  | "worldMembers"
  | "runProgression"
  | "abilitySlots"
  | "levelUpSelection"
  | "appliedSelections"
  | "banished"
  | "enemyAiTable"
  | "enemyAiRecord"
  | "unstickState"
  | "behaviourIntent"
  | "attackRequest"
  | "vec3"
  | "neighbour"
  | "spawnRequestBuffer";

/**
 * The non-store field-wise projections the fold performs, keyed by
 * {@link ProjectionSiteName} — **exhaustive over the union** (`satisfies`), so a
 * row deleted, or added under a name not in the union, fails to compile. A site
 * that claims a manifest maps to it in {@link PROJECTION_MANIFESTS}; a site with
 * no manifest carries an `"exception"` verdict with its reason.
 */
export const NON_STORE_PROJECTION_SITES = {
  statModifier: {
    verdict: "typed",
    description: "RunProgression.modifiers, folded by STAT_MODIFIER_FOLD (03 §4)",
    detail: "keyed by StatModifier (record-folds.ts); a new field is a compile error",
  },
  appliedCount: {
    verdict: "typed",
    description: "RunProgression.appliedCounts, folded by APPLIED_COUNT_FOLD (R-10.11)",
    detail: "keyed by AppliedUpgradeCount (record-folds.ts)",
  },
  orb: {
    verdict: "typed",
    description: "RunProgression.orbs, folded by ORB_FOLD (R-9.2)",
    detail: "keyed by OrbState (record-folds.ts)",
  },
  abilityInstance: {
    verdict: "typed",
    description: "world.slots instances, folded by ABILITY_INSTANCE_FOLD (04 §1672)",
    detail: "keyed by the runtime AbilityInstance class (record-folds.ts)",
  },
  runState: {
    verdict: "typed",
    description: "world.run sub-fields, keyed by RUN_STATE_PLACEMENT (R-16.5 step 3)",
    detail: "satisfies Record<keyof RunState, …> (a path-string list has no per-field check)",
  },
  roundState: {
    verdict: "typed",
    description: "world.round fields, keyed by ROUND_STATE_PLACEMENT (R-19.3, 02 §7.4 step 3c)",
    detail: "satisfies Record<keyof RoundState, …> (a path-string list has no per-field check)",
  },
  worldMembers: {
    verdict: "typed",
    description: "World members, keyed by WORLD_FIELD_PLACEMENT (02 §2.2)",
    detail: "satisfies Record<keyof World, …>",
  },
  runProgression: {
    verdict: "typed",
    description: "world.progression fields, keyed by RUN_PROGRESSION_PLACEMENT (02 §7.4 step 4)",
    detail: "satisfies Record<keyof RunProgression, …>",
  },
  abilitySlots: {
    verdict: "typed",
    description: "world.slots layout, keyed by ABILITY_SLOTS_PLACEMENT (04 §5.3)",
    detail: "satisfies Record<keyof AbilitySlots, …>",
  },
  levelUpSelection: {
    verdict: "exception",
    description: "RunProgression.pendingLevelUpSelection, a computed discriminator projection",
    detail:
      "a LevelUpSelection | null union folded as [kind, upgradeDefId?: null, replaceSlot?] " +
      "(replaceSlot only when present); the union has no " +
      "declared interface, so the projection is computed in the reader, not manifest-typed",
  },
  appliedSelections: {
    verdict: "exception",
    description: "RunProgression.appliedSelections (number[])",
    detail: "a primitive array: no inner record field to classify, so no manifest applies",
  },
  banished: {
    verdict: "exception",
    description: "RunProgression.banished (string[])",
    detail: "a primitive array: no inner record field to classify, so no manifest applies",
  },
  enemyAiTable: {
    verdict: "typed",
    description: "world.enemyAi, folded by ENEMY_AI_TABLE_FOLD (R-16.5 step 2b)",
    detail: "keyed by EnemyAiTable (record-folds.ts); behaviours is a declared exclusion",
  },
  enemyAiRecord: {
    verdict: "typed",
    description: "world.enemyAi.records, per occupied slot, folded by ENEMY_AI_RECORD_FOLD",
    detail: "keyed by EnemyAiRecord (record-folds.ts); a new field is a compile error",
  },
  unstickState: {
    verdict: "typed",
    description: "EnemyAiRecord.unstick, folded by UNSTICK_STATE_FOLD (06 §4.5)",
    detail: "keyed by UnstickState (record-folds.ts)",
  },
  behaviourIntent: {
    verdict: "typed",
    description: "EnemyAiRecord.intent, folded by BEHAVIOUR_INTENT_FOLD (06 §3.1)",
    detail: "keyed by BehaviourIntent (record-folds.ts); absent optionals fold a null marker",
  },
  attackRequest: {
    verdict: "typed",
    description: "BehaviourIntent.attack, folded by ATTACK_REQUEST_FOLD (06 §3.1)",
    detail: "keyed by AttackRequest (record-folds.ts)",
  },
  vec3: {
    verdict: "typed",
    description: "the intent's desiredVelocity/facing and an attack's aim, folded by VEC3_FOLD",
    detail: "keyed by Vec3 (record-folds.ts)",
  },
  neighbour: {
    verdict: "typed",
    description: "EnemyAiRecord.neighbours, each folded by NEIGHBOUR_FOLD (06 §3.1, R-11.8)",
    detail: "keyed by Neighbour (record-folds.ts)",
  },
  spawnRequestBuffer: {
    verdict: "typed",
    description: "world.spawnRequests, folded by SPAWN_REQUEST_BUFFER_FOLD (R-16.5 step 2b)",
    detail: "keyed by SpawnRequestBuffer (record-folds.ts); only the count live rows fold",
  },
} as const satisfies Record<ProjectionSiteName, ProjectionVerdict>;

/**
 * The manifest that closes each **manifest-bearing** site: the site name mapped
 * to the exported manifest identifier `hashed-fields.ts`/`state-hash.ts` folds.
 * This is the bridge between the site names (stable strings) and the identifiers
 * the fold actually imports.
 *
 * It is deliberately keyed by {@link ProjectionSiteName}, so a row here for a
 * site that does not exist is a compile error. The **other** direction — a
 * manifest that exists in the fold but has no site row — is the hole `satisfies`
 * cannot see, and is closed by the source-scan test: it reads the manifests the
 * fold's own modules name on disk and asserts set equality with this map's values
 * (`projection-coverage.test.ts`).
 *
 * A `"typed"` verdict with no entry here is a compile error
 * ({@link TYPED_SITES_HAVE_MANIFESTS}); a `"typed"` row therefore names a real
 * manifest, never a bare claim.
 */
export const PROJECTION_MANIFESTS = {
  statModifier: "STAT_MODIFIER_FOLD",
  appliedCount: "APPLIED_COUNT_FOLD",
  orb: "ORB_FOLD",
  abilityInstance: "ABILITY_INSTANCE_FOLD",
  runState: "RUN_STATE_PLACEMENT",
  roundState: "ROUND_STATE_PLACEMENT",
  worldMembers: "WORLD_FIELD_PLACEMENT",
  runProgression: "RUN_PROGRESSION_PLACEMENT",
  abilitySlots: "ABILITY_SLOTS_PLACEMENT",
  enemyAiTable: "ENEMY_AI_TABLE_FOLD",
  enemyAiRecord: "ENEMY_AI_RECORD_FOLD",
  unstickState: "UNSTICK_STATE_FOLD",
  behaviourIntent: "BEHAVIOUR_INTENT_FOLD",
  attackRequest: "ATTACK_REQUEST_FOLD",
  vec3: "VEC3_FOLD",
  neighbour: "NEIGHBOUR_FOLD",
  spawnRequestBuffer: "SPAWN_REQUEST_BUFFER_FOLD",
} as const satisfies Partial<Record<ProjectionSiteName, string>>;

/** The sites that claim a typed manifest (`keyof PROJECTION_MANIFESTS`). */
export type ManifestProjectionSite = keyof typeof PROJECTION_MANIFESTS;

/**
 * The sites whose `verdict` is `"typed"`, derived from the map. A
 * `"typed"` row must be a {@link ManifestProjectionSite}; the binding below
 * asserts the two sets are equal both ways, so a verdict the code does not
 * support (`"typed"` with no manifest, or a manifest with an `"exception"`
 * verdict) is a compile error.
 */
type TypedProjectionSite = {
  [K in ProjectionSiteName]: (typeof NON_STORE_PROJECTION_SITES)[K]["verdict"] extends "typed"
    ? K
    : never;
}[ProjectionSiteName];

/** `true` only while the `"typed"` verdicts are exactly the manifest-bearing sites. */
type TypedSitesHaveManifests = TypedProjectionSite extends ManifestProjectionSite
  ? ManifestProjectionSite extends TypedProjectionSite
    ? true
    : never
  : never;

/**
 * A consumed binding making {@link TypedSitesHaveManifests} load-bearing: it
 * fails to compile if a site is marked `"typed"` without a manifest, or has a
 * manifest but is marked `"exception"`.
 */
export const TYPED_SITES_HAVE_MANIFESTS: TypedSitesHaveManifests = true;
