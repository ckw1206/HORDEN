/**
 * `app/run/hit-flash-sink` — the run's per-frame hit-flash queue (`09` §7.3). L6.
 *
 * The sim emits its events tick by tick. A flash cue is not one uniform thing: what a hit
 * is worth depends on how hard it landed, whether it was a critical hit and who took it
 * (`09` §7.1, §7.3), so the sink keeps those payload fields of each `DamageDealt` beside
 * its packed target handle (R-16.7) instead of dropping them at intake. Every field has its
 * own preallocated column, so a queued hit allocates nothing, and the drain hands the
 * consumer one reused record for the whole queue. A frame with more hits than the buffer
 * holds drops the surplus: a flash is cosmetic and never feeds back into sim state
 * (R-2.12).
 */

import type { EventKind, GameEvent } from "@/core/events";
import { isDamageDealt, isDamageEvaded, isStatusApplied, isStatusExpired } from "@/core/events";
import type { StatusKind } from "@/core/content-enums";
import type { EventSink } from "@/core/contracts";
import { IMPACT_KIND, REWARD_KIND } from "@/render/scene";

/** Hits one frame can queue; later hits in the same frame are not flashed. */
export const HIT_FLASH_QUEUE_CAPACITY = 1024;

/**
 * What one queued hit carries to the flash cue: the payload fields a cue is made of, not
 * the target (the drain passes the target handle on its own). One record serves a whole
 * drain, so it is only valid while the callback runs — copy anything kept past it.
 */
export interface HitFlashRecord {
  /** The damage the hit dealt (`DamageDealt.amount`). */
  amount: number;
  /** Whether the hit was a critical hit. */
  wasCrit: boolean;
  /** The packed handle of the entity that dealt the hit (R-16.7). */
  sourceHandle: number;
  /** The hit was evaded (`DamageEvaded`, R-21.5): `amount` is 0 and `wasCrit` false. */
  evaded: boolean;
  /** `DamageDealt.element` (`""` for an evaded hit), for R-24.1's tint. */
  element: string;
  /** `DamageEvaded.abilityId` / `DamageDealt.abilityId` (`null` for an enemy melee hit). */
  abilityId: string | null;
}

/** What one queued `EssenceBanked` with a position carries to the wisp (R-24.6). */
export interface WispRecord {
  amount: number;
  x: number;
  z: number;
}

/** What one queued `AbilityFired` carries to the skill cast effect (R-25.1). One reused record. */
export interface CastRecord {
  skillId: string;
  x: number;
  y: number;
  z: number;
  targetHandle: number;
  /** The skill is at its maximum level. */
  maxed: boolean;
  /** The cast's level-scaled radius, metres; `0` until the run driver fills it (D-652). */
  radiusM: number;
}

/** What one queued impact event carries to the renderer (`R-28`): its cause and the handle it is about. One reused record. */
export interface ImpactRecord {
  /** An `IMPACT_KIND` value. */
  cause: number;
  /** The dead unit, the knocked-back target, the defeated boss or the ultimate's caster. */
  handle: number;
}

/** What one queued `StatusApplied` or `StatusExpired` carries to the renderer (`R-30.7`). One reused record. */
export interface StatusRecord {
  /** The packed handle of the afflicted entity. */
  handle: number;
  statusKind: StatusKind;
  /** `true` for `StatusApplied`, `false` for `StatusExpired`. */
  applied: boolean;
}

/** What one queued reward event carries to the reward cue (`R-24.13`, `R-28.9`). One reused record. */
export interface RewardRecord {
  /** A `REWARD_KIND` value. */
  cause: number;
  /** The orb's value for an XP pickup, the level for a level-up, else 0. */
  value: number;
}

/** An event sink that queues `DamageDealt` and `DamageEvaded` hits until drained. */
export interface HitFlashSink extends EventSink {
  /** Pass every queued target and its hit record to `flash`, then empty the queue. */
  drain(flash: (handle: number, info: HitFlashRecord) => void): void;
  /** Pass every queued positioned `EssenceBanked` to `wisp`, then empty that queue. */
  drainWisps(wisp: (info: WispRecord) => void): void;
  /** Pass every queued `AbilityFired` to `cast`, then empty that queue. */
  drainCasts(cast: (info: CastRecord) => void): void;
  /** Pass every queued death, knockback, boss defeat and ultimate to `impact`, then empty that queue. */
  drainImpacts(impact: (info: ImpactRecord) => void): void;
  /** Pass every queued status applied or expired, in arrival order, to `status`, then empty that queue. */
  drainStatuses(status: (info: StatusRecord) => void): void;
  /** Pass every queued level-up, XP pickup and loot pickup to `reward`, then empty that queue. */
  drainRewards(reward: (info: RewardRecord) => void): void;
}

/**
 * Structural guard for an `EssenceBanked` that carries its world position (`02` §8.2's appended
 * `x`, `z`); one without a position is not a wisp (R-24.6).
 */
function isPositionedEssence(event: GameEvent): boolean {
  const e = event as { x?: unknown; z?: unknown; amount?: unknown; total?: unknown };
  return (
    typeof e.x === "number" &&
    typeof e.z === "number" &&
    typeof e.amount === "number" &&
    typeof e.total === "number"
  );
}

/** Structural guard for `AbilityFired` (the only event with an `origin`); `core/events` owns the kinds. */
function isAbilityFired(event: GameEvent): event is GameEvent<"AbilityFired"> {
  return "origin" in event && "ownerHandle" in event && "slotIndex" in event;
}

/**
 * Structural guards for the four impact events of `R-28`, like the guards above (NS-1: no
 * comparison on `.kind`). `EntityDied` is the one event with `handle` and `sourceHandle`;
 * `BossDefeated` the one with `handle` and `tier`; `KnockbackApplied` the one with `impulse`;
 * `UltimateUsed` carries `ownerHandle` and `abilityId` but, unlike `AbilityFired`, no `origin`.
 */
function impactOf(event: GameEvent): number {
  if ("handle" in event && "sourceHandle" in event) return IMPACT_KIND.DIED;
  if ("handle" in event && "tier" in event) return IMPACT_KIND.BOSS_DEFEATED;
  if ("impulse" in event) return IMPACT_KIND.KNOCKBACK;
  if ("ownerHandle" in event && "abilityId" in event && !("origin" in event)) {
    return IMPACT_KIND.ULTIMATE;
  }
  return -1;
}

/**
 * Structural guards for the three reward events (NS-1, like the guards above): `XpCollected` is the
 * one event with `orbValue`; `LevelReached` carries `level` and nothing that marks the other
 * level events (`candidates`, `orbValue`, `newLevel`); `LootCollected` is `lootIndex` alone.
 */
function rewardOf(event: GameEvent): number {
  if ("orbValue" in event) return REWARD_KIND.XP_COLLECTED;
  if ("level" in event && !("candidates" in event)) return REWARD_KIND.LEVEL_UP;
  if (
    "lootIndex" in event &&
    !("amount" in event) &&
    !("lootKind" in event) &&
    !("rarity" in event)
  ) {
    return REWARD_KIND.LOOT_COLLECTED;
  }
  return -1;
}

/** Build a sink with a fixed-capacity queue. */
export function createHitFlashSink(capacity: number = HIT_FLASH_QUEUE_CAPACITY): HitFlashSink {
  // One column per field: a hit goes in without allocating, and a drain reads the columns
  // back in arrival order.
  const targets = new Float64Array(capacity);
  const amounts = new Float64Array(capacity);
  const sources = new Float64Array(capacity);
  const crits = new Uint8Array(capacity);
  const evades = new Uint8Array(capacity);
  // Strings are held by reference: assigning one allocates nothing.
  const elements: string[] = new Array<string>(capacity).fill("");
  const abilities: (string | null)[] = new Array<string | null>(capacity).fill(null);
  const record: HitFlashRecord = {
    amount: 0,
    wasCrit: false,
    sourceHandle: 0,
    evaded: false,
    element: "",
    abilityId: null,
  };
  const castSkill: string[] = new Array<string>(capacity).fill("");
  const castPos = new Float64Array(capacity * 3);
  const castTarget = new Float64Array(capacity);
  const castMaxed = new Uint8Array(capacity);
  const castRecord: CastRecord = {
    skillId: "",
    x: 0,
    y: 0,
    z: 0,
    targetHandle: 0,
    maxed: false,
    radiusM: 0,
  };
  const impactKinds = new Uint8Array(capacity);
  const impactHandles = new Float64Array(capacity);
  const impactRecord: ImpactRecord = { cause: 0, handle: 0 };
  let impacts = 0;
  const rewardKinds = new Uint8Array(capacity);
  const rewardValues = new Float64Array(capacity);
  const rewardRecord: RewardRecord = { cause: 0, value: 0 };
  let rewards = 0;
  const wispAmount = new Float64Array(capacity);
  const wispX = new Float64Array(capacity);
  const wispZ = new Float64Array(capacity);
  const wispRecord: WispRecord = { amount: 0, x: 0, z: 0 };
  const statusHandles = new Float64Array(capacity);
  const statusKinds: StatusKind[] = new Array<StatusKind>(capacity).fill("Burn");
  const statusApplied = new Uint8Array(capacity);
  const statusRecord: StatusRecord = { handle: 0, statusKind: "Burn", applied: true };
  let statuses = 0;
  let wisps = 0;
  let casts = 0;
  let count = 0;
  return {
    emit<K extends EventKind>(event: GameEvent<K>): void {
      // The sanctioned structural narrowing (NS-1: no branch on `.kind` outside a registry).
      if (isPositionedEssence(event)) {
        if (wisps >= capacity) return;
        const e = event as unknown as { amount: number; x: number; z: number };
        wispAmount[wisps] = e.amount;
        wispX[wisps] = e.x;
        wispZ[wisps] = e.z;
        wisps += 1;
        return;
      }
      if (isAbilityFired(event)) {
        if (casts >= capacity) return;
        castSkill[casts] = event.abilityId;
        castPos[casts * 3] = event.origin.x;
        castPos[casts * 3 + 1] = event.origin.y;
        castPos[casts * 3 + 2] = event.origin.z;
        castTarget[casts] = event.targetHandle;
        castMaxed[casts] = event.maxed === true ? 1 : 0;
        casts += 1;
        return;
      }
      const reward = rewardOf(event);
      if (reward >= 0) {
        if (rewards >= capacity) return;
        const e = event as unknown as { orbValue?: number; level?: number };
        rewardKinds[rewards] = reward;
        rewardValues[rewards] = e.orbValue ?? e.level ?? 0;
        rewards += 1;
        return;
      }
      const impact = impactOf(event);
      if (impact >= 0) {
        if (impacts >= capacity) return;
        const e = event as unknown as {
          handle?: number;
          targetHandle?: number;
          ownerHandle?: number;
        };
        impactKinds[impacts] = impact;
        impactHandles[impacts] = e.handle ?? e.targetHandle ?? e.ownerHandle ?? -1;
        impacts += 1;
        return;
      }
      if (isStatusApplied(event) || isStatusExpired(event)) {
        if (statuses >= capacity) return;
        statusHandles[statuses] = event.targetHandle;
        statusKinds[statuses] = event.statusKind;
        statusApplied[statuses] = isStatusApplied(event) ? 1 : 0;
        statuses += 1;
        return;
      }
      if (count >= capacity) return;
      if (isDamageEvaded(event)) {
        targets[count] = event.targetHandle;
        amounts[count] = 0;
        sources[count] = event.sourceHandle;
        crits[count] = 0;
        evades[count] = 1;
        elements[count] = "";
        abilities[count] = event.abilityId;
        count += 1;
        return;
      }
      if (!isDamageDealt(event)) return;
      const i = count;
      evades[i] = 0;
      targets[i] = event.targetHandle;
      amounts[i] = event.amount;
      sources[i] = event.sourceHandle;
      crits[i] = event.wasCrit ? 1 : 0;
      elements[i] = event.element;
      abilities[i] = event.abilityId;
      count += 1;
    },
    drain(flash: (handle: number, info: HitFlashRecord) => void): void {
      for (let i = 0; i < count; i += 1) {
        record.amount = amounts[i]!;
        record.wasCrit = crits[i] === 1;
        record.sourceHandle = sources[i]!;
        record.evaded = evades[i] === 1;
        record.element = elements[i]!;
        record.abilityId = abilities[i]!;
        flash(targets[i]!, record);
      }
      count = 0;
    },
    drainWisps(wisp: (info: WispRecord) => void): void {
      for (let i = 0; i < wisps; i += 1) {
        wispRecord.amount = wispAmount[i]!;
        wispRecord.x = wispX[i]!;
        wispRecord.z = wispZ[i]!;
        wisp(wispRecord);
      }
      wisps = 0;
    },
    drainImpacts(impact: (info: ImpactRecord) => void): void {
      for (let i = 0; i < impacts; i += 1) {
        impactRecord.cause = impactKinds[i]!;
        impactRecord.handle = impactHandles[i]!;
        impact(impactRecord);
      }
      impacts = 0;
    },
    drainStatuses(status: (info: StatusRecord) => void): void {
      for (let i = 0; i < statuses; i += 1) {
        statusRecord.handle = statusHandles[i]!;
        statusRecord.statusKind = statusKinds[i]!;
        statusRecord.applied = statusApplied[i] === 1;
        status(statusRecord);
      }
      statuses = 0;
    },
    drainRewards(reward: (info: RewardRecord) => void): void {
      for (let i = 0; i < rewards; i += 1) {
        rewardRecord.cause = rewardKinds[i]!;
        rewardRecord.value = rewardValues[i]!;
        reward(rewardRecord);
      }
      rewards = 0;
    },
    drainCasts(cast: (info: CastRecord) => void): void {
      for (let i = 0; i < casts; i += 1) {
        castRecord.skillId = castSkill[i]!;
        castRecord.x = castPos[i * 3]!;
        castRecord.y = castPos[i * 3 + 1]!;
        castRecord.z = castPos[i * 3 + 2]!;
        castRecord.targetHandle = castTarget[i]!;
        castRecord.maxed = castMaxed[i] === 1;
        castRecord.radiusM = 0;
        cast(castRecord);
      }
      casts = 0;
    },
  };
}
