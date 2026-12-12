/**
 * `core/events` — the `EventKind` union and every payload type (10-modules.md
 * §3.1). This is the **single declaration site** (`02` §8.1, §8.5): the catalogue
 * in `02` §8.2 is the owner-of-record and this file is its transcription; no
 * second catalogue exists anywhere.
 *
 * Payload shapes are exactly `02` §8.2's rows. `DamageDealt`'s fields are fixed
 * by R-6.12. Lane membership (S vs D, `02` §8.1.1) is a property of the event,
 * carried in `EVENT_LANE` — not a choice a caller makes. Lane-D payloads carry
 * no `tick` (a commit has no tick order, §8.1.1).
 */

import type {
  Element,
  EnemyTier,
  EntityKind,
  EssenceReason,
  Rarity,
  RunMode,
  SessionPhase,
  StatusKind,
  UpgradeCategory,
} from "@/core/content-enums";
import type { EntityHandle, AbilityDefId, CreatureId, UpgradeDefId } from "@/core/ids";
import type { Vec3 } from "@/core/math";

/**
 * A candidate offered on the level-up overlay (`08` §7): the three fields of
 * `05` §4.2's `UpgradeChoice` plus the def lookup by `upgradeDefId`.
 */
export interface ChoiceCandidate {
  upgradeDefId: UpgradeDefId;
  rarity: Rarity;
  drawnIndex: number;
}

/** `R-23.12` — what a loot pickup holds (`02` §8.2); `R-23.29` and `R-23.31` add the last two. */
export type LootKind =
  "gear" | "ember_shard" | "aether_core" | "gold" | "lodestone" | "mending_sigil";

/** `R-23.2` — the gear rarity tiers, as the events name them. */
export type GearRarity = "common" | "rare" | "epic" | "ultimate";

/**
 * Every event in the catalogue (`02` §8.2). Appending a member here plus a
 * payload interface plus a `02` §8.2 row is the only way to add an event.
 */
export type EventKind =
  // Run lifecycle
  | "RunStarted"
  | "SessionPhaseChanged"
  | "RunEnded"
  // Entity lifecycle
  | "EntitySpawned"
  | "EntityDied"
  | "EntityDespawned"
  // Combat
  | "DamageDealt"
  | "DamageEvaded"
  | "KnockbackApplied"
  | "StatusApplied"
  | "StatusExpired"
  | "InvulnerabilityConsumed"
  // Abilities
  | "AbilityFired"
  | "AbilityEvolved"
  | "UltimateUsed"
  | "SummonCreated"
  // Progression
  | "XpCollected"
  | "LevelUpOffered"
  | "UpgradeApplied"
  | "RerollUsed"
  | "BanishUsed"
  | "LevelUpSkipped"
  | "XpAwarded"
  | "LevelReached"
  // Economy / meta
  | "EssenceBanked"
  | "RewardGranted"
  // World / stage
  | "WaveStarted"
  | "WaveCompleted"
  | "RegionCleared"
  | "PortalSpawned"
  | "PortalChargeChanged"
  | "RegionTransitionStarted"
  | "RegionTransitionCompleted"
  // Boss
  | "BossIntroStarted"
  | "TelegraphStarted"
  | "BossPhaseChanged"
  | "BossEnraged"
  | "BossDefeated"
  // Rounds (`02` §8.2, R-19.2)
  | "RoundStarted"
  | "RoundEventStarted"
  | "RoundEventEnded"
  | "RoundCleared"
  | "RoundChoiceOffered"
  // Loot (`02` §8.2, R-23.12, R-23.14, R-23.19)
  | "LootDropped"
  | "LootCollected"
  | "GoldMerged"
  // Durable outcomes (lane D)
  | "RunResultCommitted"
  | "CreatureUnlocked";

/**
 * The payload fields each event carries, exactly as `02` §8.2 lists them. The
 * `tick` field is added by `GameEvent`, not repeated here; lane-D payloads carry
 * no `tick` and are therefore keyed by the same map without one.
 *
 * Four payloads name their discriminator-adjacent field explicitly rather than
 * `kind` (`entityKind`, `statusKind`, `telegraphKind`): `GameEvent` intersects the
 * envelope's discriminant `kind` with the payload, so a payload that also declared
 * `kind` either failed to compile or — for `EntitySpawned`/`TelegraphStarted` —
 * silently widened the discriminant, defeating narrowing (`02` §8.2).
 */
export interface EventPayload {
  // Run lifecycle
  RunStarted: { runSeed: number; mode: RunMode; creatureId: CreatureId };
  SessionPhaseChanged: { from: SessionPhase; to: SessionPhase };
  RunEnded: { outcome: "victory" | "failure" | "abandoned"; runTimeS: number };
  // Entity lifecycle
  EntitySpawned: { handle: EntityHandle; entityKind: EntityKind };
  EntityDied: { handle: EntityHandle; sourceHandle: EntityHandle };
  EntityDespawned: { handle: EntityHandle };
  // Combat
  DamageDealt: {
    sourceHandle: EntityHandle;
    targetHandle: EntityHandle;
    amount: number;
    overkill: number;
    element: Element;
    wasCrit: boolean;
    /** `null` for an enemy hit (melee, detonation or ranged projectile), which carries no ability (`R-6.12`). */
    abilityId: AbilityDefId | null;
  };
  DamageEvaded: {
    sourceHandle: EntityHandle;
    targetHandle: EntityHandle;
    /** `null` for an enemy hit (melee, detonation or ranged projectile), which carries no ability (`R-21.5`). */
    abilityId: AbilityDefId | null;
  };
  KnockbackApplied: { targetHandle: EntityHandle; sourceHandle: EntityHandle; impulse: number };
  StatusApplied: {
    targetHandle: EntityHandle;
    statusKind: StatusKind;
    stacks: number;
    sourceHandle: EntityHandle;
  };
  StatusExpired: { targetHandle: EntityHandle; statusKind: StatusKind };
  InvulnerabilityConsumed: { handle: EntityHandle; reason: string };
  // Abilities
  AbilityFired: {
    ownerHandle: EntityHandle;
    abilityId: AbilityDefId;
    slotIndex: number;
    targetHandle: EntityHandle;
    origin: Vec3;
    /** The ability is at its maximum level: presentation draws its maximum-level look. */
    maxed?: boolean;
  };
  AbilityEvolved: { abilityDefId: AbilityDefId; ingredientIds: string[]; outputId: AbilityDefId };
  UltimateUsed: { ownerHandle: EntityHandle; abilityId: AbilityDefId };
  SummonCreated: { ownerHandle: EntityHandle; summonHandle: EntityHandle };
  // Progression
  XpCollected: { orbValue: number; totalXp: number; level: number };
  LevelUpOffered: { level: number; candidates: ChoiceCandidate[] };
  UpgradeApplied: { upgradeDefId: UpgradeDefId; newLevel: number; category: UpgradeCategory };
  RerollUsed: { remaining: number };
  BanishUsed: { upgradeDefId: UpgradeDefId; remaining: number };
  LevelUpSkipped: { essenceGained: number };
  XpAwarded: { amount: number; convertedToEssence: number };
  LevelReached: { level: number };
  // Economy / meta
  /** `x`, `z`: the world position of the award, the dead unit for a kill and the player otherwise (`R-24.6`). */
  EssenceBanked: {
    amount: number;
    reason: EssenceReason;
    total: number;
    x: number;
    z: number;
  };
  RewardGranted: { tier: EnemyTier; xpOrbs: number; essence: number };
  // World / stage
  WaveStarted: { regionIndex: number; waveIndex: number };
  WaveCompleted: { regionIndex: number; waveIndex: number };
  RegionCleared: { regionIndex: number };
  PortalSpawned: { handle: EntityHandle };
  PortalChargeChanged: { chargeTicks: number };
  RegionTransitionStarted: { fromRegion: number; toRegion: number };
  RegionTransitionCompleted: { regionIndex: number };
  // Boss
  BossIntroStarted: { handle: EntityHandle };
  TelegraphStarted: { handle: EntityHandle; telegraphKind: string; windupTicks: number };
  BossPhaseChanged: { handle: EntityHandle; phaseIndex: number };
  BossEnraged: { handle: EntityHandle };
  BossDefeated: { handle: EntityHandle; tier: EnemyTier };
  // Rounds (lane S, R-19.2, R-19.10)
  RoundStarted: { roundIndex: number };
  /** The banner trigger; `durationS` is the R-19.7 value, read from the event definition. */
  RoundEventStarted: { eventId: string; roundIndex: number; durationS: number };
  RoundEventEnded: { eventId: string };
  RoundCleared: { roundIndex: number };
  RoundChoiceOffered: { roundIndex: number; candidates: ChoiceCandidate[] };
  // Loot (lane S, R-23.12, R-23.14, R-23.19)
  LootDropped: {
    lootIndex: number;
    lootKind: LootKind;
    rarity: GearRarity | null;
    amount: number;
    x: number;
    z: number;
  };
  LootCollected: { lootIndex: number };
  GoldMerged: { lootIndex: number; amount: number };
  // Durable outcomes (lane D, §8.1.1) — no tick
  RunResultCommitted: { runId: number; essenceAdded: number; newBalance: number };
  CreatureUnlocked: { creatureId: CreatureId; runId: number };
}

/** The producer lane an event belongs to (`02` §8.1.1). */
export type EventLane = "S" | "D";

/** The two lane-D events, produced only by the L3 `SaveService` (`02` §8.1.1). */
export const LANE_D_EVENTS: readonly EventKind[] = ["RunResultCommitted", "CreatureUnlocked"];

/** A tick-stamped lane-S event; `tick` is added by the envelope, never by the payload. */
export type GameEvent<K extends EventKind = EventKind> = {
  kind: K;
  tick: number;
} & EventPayload[K];

/**
 * Narrow an event to `DamageDealt` so its payload fields type-check. The check is
 * **structural**, not a comparison on `.kind`: `10-modules.md` §9's NS-1 forbids
 * branching on a discriminator outside the registry that owns it, and the
 * sanctioned way to obtain one specific event kind is the `EventSource`
 * subscription (`core/contracts`). `DamageDealt` carries `amount` and `wasCrit`, which
 * no other event does (`02` §8.2).
 */
export function isDamageDealt(event: GameEvent): event is GameEvent<"DamageDealt"> {
  return "wasCrit" in event && "amount" in event;
}

/**
 * Narrow an event to `DamageEvaded` (R-21.5), structurally like {@link isDamageDealt}: it is the
 * only event carrying `sourceHandle` and `abilityId` but no `amount` (`02` §8.2).
 */
export function isDamageEvaded(event: GameEvent): event is GameEvent<"DamageEvaded"> {
  return "sourceHandle" in event && "abilityId" in event && !("amount" in event);
}

/**
 * Narrow an event to `StatusApplied`, structurally like {@link isDamageDealt}: it is the only
 * event carrying `statusKind` and `stacks` (`02` §8.2).
 */
export function isStatusApplied(event: GameEvent): event is GameEvent<"StatusApplied"> {
  return "statusKind" in event && "stacks" in event;
}

/** Narrow an event to `StatusExpired`: the only event carrying `statusKind` without `stacks` (`02` §8.2). */
export function isStatusExpired(event: GameEvent): event is GameEvent<"StatusExpired"> {
  return "statusKind" in event && !("stacks" in event);
}

/** Unsubscribe handle returned by `EventSource.subscribe` (`02` §8.1). */
export type Unsubscribe = () => void;
