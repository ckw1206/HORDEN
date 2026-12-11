// `sim/combat` module barrel (`10-modules.md` §4.1: a module's entrypoint is the
// `index.ts` at its directory root; `no-deep-import-into-sim` requires a
// cross-module import to terminate here). Re-exports by name only, never
// `export *` (§4.1), and carries no logic.
export {
  DamageInstancePool,
  DAMAGE_INSTANCE_POOL_CAPACITY,
  createDamageInstance,
  resetDamageInstance,
} from "./damage-instance";
export type { DamageInstance } from "./damage-instance";

export { DamageQueue } from "./damage-queue";

export {
  FREEZE_IMMUNITY_TICKS,
  STATUS_MAX_INSTANCES,
  STUN_BASE_DURATION_TICKS,
  StatusContainer,
  StunState,
  STUN_BASE_DURATION_S,
  STUN_IMMUNITY_S,
  STUN_IMMUNITY_TICKS,
  playerStunTicks,
  canReceiveStatus,
  cleanse,
  instanceAppliesStatus,
  slowMagnitude,
} from "./status";
export type { StatusInstance, StatusSource, StatusWorldHooks } from "./status";
export { STATUS_INSTANCE_FOLD_FIELDS, StatusStore } from "./status-store";
export type { StatusEffectsRow } from "./status-store";
export { STATUS_EFFECT_REGISTRY, statusEffectDef } from "./status-effects/registry";
export type { StatusEffectDef } from "./status-effects/def";
export {
  SHOCK_ARC_DAMAGE_FRACTION,
  SHOCK_ARC_RANGE_M,
  SHOCK_PARALYSIS_ACTION_RATE,
  SHOCK_PARALYSIS_TICKS_ON,
  SHOCK_PARALYSIS_TICKS_PERIOD,
  selectShockArcTarget,
} from "./status-effects/shock";
export type { ShockArcGrid } from "./status-effects/shock";
export { ENEMY_FACTION_HOSTILE } from "./enemy-store";

export {
  DASH_IFRAME_WINDOW_S,
  DASH_IFRAME_WINDOW_TICKS,
  DEATH_DURATION_S,
  DEATH_DURATION_TICKS,
  NO_TICK,
  PLAYER_BASE_HEALTH,
  PLAYER_BASE_REGEN_PER_S,
  SPAWN_IFRAME_S,
  SPAWN_IFRAME_TICKS,
  absorbShield,
  applyHeal,
  applyRegen,
  computeMaxHealth,
  createHealth,
  deathWindowElapsed,
  enterDying,
  grantShield,
  isActive,
  isDying,
  isInvulnerable,
  resetHealth,
  setInvulnerable,
  shouldEnterDying,
} from "./health";
export { HealthPool } from "./health";
export type { HealthRecord } from "./health";
export { HealthStore } from "./health-store";
export type { HealthRow } from "./health-store";
// The `Player` store `02` §4.4 declares and §7.4.1 marks `=hashed`.
export { PLAYER_STORE_FIELDS, PlayerStore } from "./player-store";
export type { PlayerRow } from "./player-store";
export { TARGET_STORE_FIELDS, TargetStore } from "./target-store";
export { KNOCKBACK_STATE_FIELDS, KnockbackStateStore } from "./knockback-store";
export type { KnockbackStateRow } from "./knockback-store";
export type { TargetRow } from "./target-store";
// The `Transform` store `02` §4.4 declares and §7.4.1 marks
// `=hashed`. Its row is flat (`x`/`y`/`z`/`rotY`, plus the `R-2.12` `prev*`
// buffers and the `R-11.7` facing mirrors) because the `R-16.5` fold throws on a
// nested object field — which is why `pos` is declared as its sub-fields rather
// than as one column (`02` §7.4.1).
export { TRANSFORM_STORE_FIELDS, TransformStore } from "./transform-store";
export type { TransformPosition, TransformRow } from "./transform-store";
// How an elite rides in the `Enemy` row's `archetypeId` column, and its stats.
export {
  NOT_ELITE,
  baseArchetypeCode,
  eliteDamage,
  eliteDefForArchetypeCode,
  eliteIndexOfCode,
  eliteMaxHealth,
  eliteModifierForArchetypeCode,
  eliteModifierIndexOfCode,
  NO_MODIFIER,
  eliteMoveSpeed,
  encodeArchetypeCode,
} from "./elite-codes";
export {
  enemyArmorDR,
  enemyResistance,
  enemyAttackIntervalS,
  enemyModifierSpeedMult,
  enemyPoise,
} from "./enemy-defence";
// The `Velocity` store `02` §4.4 declares and §7.4.1 marks `=hashed`.
export { VELOCITY_STORE_FIELDS, VelocityStore } from "./velocity-store";
export type { VelocityRow } from "./velocity-store";
export { createM2ComponentStores, M2_STORE_KEYING } from "./component-stores";
export { BUILT_STORES_ARE_FOLD_ORDERED } from "./component-stores";
export {
  PER_ENTITY_STORES,
  releaseEntityStores,
  STATUS_EFFECTS_STORE,
  storeReleaseForWorld,
} from "./component-stores";
export type { PerEntityStore, StoreHost, StoreKeying } from "./component-stores";

export { SUMMON_FACTION, SUMMON_TARGET_FILTER, SummonStore, expireSummons } from "./summon-store";
export type {
  SummonDestroySink,
  SummonFaction,
  SummonRow,
  SummonSpec,
  SummonTargetFilter,
} from "./summon-store";

export {
  MIN_DAMAGE,
  SHOCK_DAMAGE_TAKEN_PCT,
  VULN_DAMAGE_TAKEN_PCT,
  incomingMultiplier,
  rollEvasion,
  runPipeline,
} from "./damage-pipeline";

export {
  CRIT_CHANCE_CAP,
  CRIT_MULT_CAP,
  DR_CAP,
  ELEMENTS,
  RESIST_CAP,
  RESIST_FLOOR,
  recomputeStatBlock,
} from "./stats";
export type { StatBase, StatBlock, StatKey, StatModifier, StatSourceKind } from "./stats";

export {
  DIRECTIONAL_CONE_DEG,
  DIRECTIONAL_CONE_RAD,
  RANGE_EPSILON_M,
  buildCandidates,
  createTargetResult,
  resolvers,
  selectTargets,
} from "./targeting";
export type {
  MutableTargetResult,
  TargetFilter,
  TargetResult,
  TargetStrategy,
  TargetingQuery,
  TargetingWorld,
} from "./targeting";

export {
  ARENA_WALL_HEIGHT_M,
  COLLISION_LAYER,
  ENEMY_MOVEMENT_MASK,
  PLAYER_MOVEMENT_MASK,
  capsulesOverlapXZ,
  circleOverlapsAabbXZ,
  clampToBounds,
  layersOverlap,
  projectileHitMask,
  sphereOverlapsCapsuleXZ,
  withinBounds,
} from "./collision";
export type { AabbXZ, Bounds, CapsuleXZ, CollisionLayer } from "./collision";

export {
  DEFAULT_PROJECTILE_LIFETIME_S,
  DEFAULT_PROJECTILE_MAX_LIFETIME_S,
  GRAVITY_MPSS,
  HARD_MAX_LIFETIME_TICKS,
  HOMING_TURN_RATE_RAD_PER_S,
  MAX_PROJECTILES_ALIVE,
  PROJECTILE_PROBE_RADIUS_M,
  ProjectilePool,
  SPREAD_JITTER_DEG,
  SPREAD_PER_EXTRA_PROJECTILE_DEG,
  createProjectile,
  emitSpread,
  lifetimeSecondsToTicks,
  projectileLayer,
  resetProjectile,
  stepProjectile,
} from "./projectiles";
export type {
  Projectile,
  ProjectileDamage,
  ProjectileDespawn,
  ProjectileState,
  ProjectileStepContext,
} from "./projectiles";

export { ProjectileStore, createSpawnTemplate } from "./projectile-store";
export type { MutableProjectileSpawn, ProjectileSpawn } from "./projectile-store";

export {
  AO_EPSILON_M,
  ZonePool,
  advanceZoneCadence,
  aoeHitAppliesPierce,
  aoeIntersectsCapsule,
  aoePointInside,
  createZone,
  resetZone,
  zoneTickDue,
} from "./zones";
export type { AoeShape, Capsule3, Zone, ZoneShape } from "./zones";

export { TriggerBus, runTriggerOrder } from "./triggers";
export type {
  TriggerHandler,
  TriggerKind,
  TriggerOrderContext,
  TriggerRegistration,
} from "./triggers";
