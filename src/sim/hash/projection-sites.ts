/**
 * `sim/hash/projection-sites` — the **enumeration of every field-wise projection
 * the `R-16.5` fold performs**, each with a verdict (task 56, part 3).
 *
 * **The defect this exists to prevent.** Task 55 typed three record folds and its
 * commit message read like a class closure; it was an instance closure. Reviewer
 * 99 then falsified the *class* with two more records — a public field added to
 * `AbilityInstance` (the class the slot fold read by hand) and to `RunState` (the
 * `world.run` member folded by a list of path **strings**) each produced zero
 * typecheck errors. The common cause: nothing enumerated the set of field-wise
 * projections, so a *new* one could be added with no manifest and no check.
 *
 * **What this file is, and is not.** It is an **enumeration with verdicts**: every
 * projection the fold performs is a row here, and a row's `verdict` is `"typed"`
 * (a manifest keyed by the record type makes a new field a compile error) or
 * `"exception"` (it genuinely cannot be typed today; `detail` says which and
 * why). It is deliberately **not** a mechanism that derives the set of projections
 * from code — a compiler cannot see "a field list I did not write a manifest for".
 * The store set *is* closed structurally ({@link STORE_ROW_SITES} is `satisfies
 * Record<StoreName, …>`, so a new store forces a verdict), and completeness of the
 * whole enumeration is anchored to the design's own lists — the 21 `02` §4.4
 * stores and the 13 `02` §2.2 `World` members — by
 * `tests/unit/sim/hash/projection-coverage.test.ts`, so a new store or member
 * cannot pass unclassified.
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
 * (`02` §7.4.1's transcription); this map adds the per-row verdict the store set
 * previously lacked. The typed rows are guarded by `store-row-coverage.ts`.
 */
export const STORE_ROW_SITES = {
  Transform: {
    verdict: "exception",
    description: "02 §4.4 Transform row (pos, prevPos, rotY, prevRotY)",
    detail: "no TransformRow interface exists at M3 (store not built)",
  },
  Velocity: {
    verdict: "exception",
    description: "02 §4.4 Velocity row (vx, vy, vz, grounded)",
    detail: "no VelocityRow interface exists at M3 (store not built)",
  },
  Health: {
    verdict: "typed",
    description: "02 §4.4 Health row (HealthRow)",
    detail:
      "HealthRow's fields are proven fully classified by HEALTH_ROW_FULLY_HASHED (store-row-coverage)",
  },
  Player: {
    verdict: "exception",
    description: "02 §4.4 Player row (controllerState, dashState, coyote, buffer)",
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
    description: "02 §4.4 StatusEffects row (inline instance array + count)",
    detail: "no StatusEffectsRow interface exists at M3; the row is an inline array plus a count",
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
    detail: "no KnockbackStateRow interface exists at M3 (store not built)",
  },
  RewardTag: {
    verdict: "exception",
    description: "02 §4.4 RewardTag row (essenceValue, xpValue, tier)",
    detail: "no RewardTagRow interface exists at M3 (store not built)",
  },
} as const satisfies Record<StoreName, ProjectionVerdict>;

/**
 * The non-store field-wise projections the fold performs, keyed by a stable name.
 * A projection absent here and absent from {@link STORE_ROW_SITES} is the omission
 * this file exists to surface; the coverage test asserts this set is exactly the
 * manifests the fold consumes.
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
    detail: "keyed by the runtime AbilityInstance class (record-folds.ts); task 56's first fix",
  },
  runState: {
    verdict: "typed",
    description: "world.run sub-fields, keyed by RUN_STATE_PLACEMENT (R-16.5 step 3)",
    detail: "satisfies Record<keyof RunState, …>; task 56's second fix (the path-list blind spot)",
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
      "a LevelUpSelection | null union folded as [kind, upgradeDefId?: null]; the union has no " +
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
} as const satisfies Record<string, ProjectionVerdict>;
