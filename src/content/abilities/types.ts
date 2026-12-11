/**
 * `content/abilities/types` — the `AbilityDef` content record and its nested
 * shapes (`04` §2, `11` §5.2, L1). An ability is a **content record, not a code
 * branch** (`R-10.14`): every field here is data a designer authors, and the
 * only code an ability reaches is the behaviour factory its `deliveryKind`
 * names (`04` §4.1, `R-18.16`).
 *
 * **Why one `AbilityDef` and not one per delivery.** A standard ability, a
 * starting ability and a creature ultimate are the same wire shape (`11` §5.2);
 * `isUltimate: true` plus `trigger: "manual"` distinguishes the third. Forking
 * the interface per delivery kind would make "add an ability" an edit to a
 * shared type, breaking `04` §1's data-only promise.
 *
 * **Units are seconds, converted to ticks at load** (`R-5.3`): `attackIntervalS`
 * and `cooldownS` are authored in seconds and the runtime instance stores
 * anchors in ticks. The record never stores a tick count.
 *
 * This module is types only — no runtime value, no registry, no validation.
 * The loader/validator (`11` §2's load-time contract) is separate; the
 * shape and the records are trusted once it has run (`AGENTS.md` §4).
 */

import type { AbilityDefId, EnemyDefId } from "@/core/ids";
import type { Element, Rarity, StatusKind } from "@/core/content-enums";
import type {
  AbilityCategory,
  AbilityTrigger,
  DeliveryKind,
  TargetStrategy,
  UpgradeStatKey,
} from "@/content/keys";

/** The two targeting factions of `R-5.6`. */
export type TargetFilter = "enemy" | "player";

/** Shape kinds of `R-5.13` (`04` §2.4). */
export type AbilityShape = "point" | "cone" | "circle" | "sphere" | "arc";

/** Projectile motion models of `R-5.8` (`04` §2.5). */
export type ProjectileMotion = "straight" | "homing" | "ballistic" | "returning";

/** A single status application (`04` §2.7, `R-8`). */
export interface StatusApplication {
  /** The status applied (`R-8.3`'s roster). */
  readonly kind: StatusKind;
  /** Probability `[0,1]`; rolled from `STREAM_COMBAT` (`R-8`, `R-16.1`). */
  readonly chance: number;
  /** Overrides the status default magnitude (e.g. Slow magnitude, `R-8.3`). */
  readonly magnitudeOverride?: number;
  /** Overrides the `StatusDef` base duration, in seconds (`11` §5.6). */
  readonly durationS?: number;
  /** Stack count; default 1 (`R-8.2`). */
  readonly stacks?: number;
  /** `R-21.10`: the instance spreads to nearby enemies when its bearer dies. */
  readonly contagion?: boolean;
}

/** The summon configuration (`04` §2.8, `R-5.16`); present iff `deliveryKind="summon"`. */
export interface SummonDef {
  /** The enemy record the summon instantiates (`R-5.16`). */
  readonly summonEnemyDefId: EnemyDefId;
  /** How many are summoned at once; globally capped by `SUMMON_MAX_ACTIVE` (`R-5.16`). */
  readonly count: number;
  /** Despawns at zero, in seconds (`R-5.16`). */
  readonly lifetimeS: number;
  /** Spawning beyond the cap replaces the oldest summon (`R-5.16`). */
  readonly replacesOldest: boolean;
}

/**
 * One level's delta on an ability's upgrade track (`04` §2.9, §6). Level 1 is the
 * base record; each entry is level `2..levelMax`. Every field is optional — an
 * entry restates only what that level changes, and values are cumulative (`04`
 * §6.1: a value present at level 3 persists into level 4).
 */
export interface UpgradeTrackEntry {
  /** The level this entry applies to (`2..levelMax`). */
  readonly level: number;
  /** Multiplies `baseDamage`. */
  readonly baseDamageMult?: number;
  /** Multiplies cadence (a value `< 1` fires faster). */
  readonly attackIntervalMult?: number;
  /** Multiplies the cooldown. */
  readonly cooldownMult?: number;
  /** Adds metres to `range`. */
  readonly rangeAdd?: number;
  /** Adds metres to the AoE radius. */
  readonly radiusAdd?: number;
  /** Adds to `projectileCount`. */
  readonly projectileCountAdd?: number;
  /** Adds to `piercing`. */
  readonly piercingAdd?: number;
  /** Adds to `multiHitTicks`. */
  readonly multiHitTicksAdd?: number;
  /** Adds to `critChanceBonus`. */
  readonly critChanceAdd?: number;
  /** Adds to the arc's total `angleDeg` (`04` §3.1 #3). */
  readonly angleDegAdd?: number;
  /** Adds to `knockback` (`04` §3.1 #3). */
  readonly knockbackAdd?: number;
  /** Adds to `chainCount` (`04` §3.1 #6). */
  readonly chainCountAdd?: number;
  /**
   * D-651 / `R-5.13`: lifts the target-count limit of a counted area skill (a chain's jumps) at this
   * level. The skill then hits every hostile inside its effective range; the radius or range stays.
   */
  readonly unlimitedTargets?: boolean;
  /** Adds to `bounceCount` (`R-21.6`, `04` §15.3). */
  readonly bounceCountAdd?: number;
  /** Adds to `lineCount` (`R-21.8`, `04` §15.3). */
  readonly lineCountAdd?: number;
  /** Adds to `chainRangeM`, metres (`04` §3.1 #6). */
  readonly chainRangeAddM?: number;
  /** Adds to `areaDurationS`, seconds (`04` §3.1 #7). */
  readonly areaDurationAddS?: number;
  /** Parallel to `statusApplications` by index; adds to each `chance`. */
  readonly statusChanceAdd?: readonly number[];
  /** Card copy for this level (`08-ui-ux`). */
  readonly effectText: string;
  /** `zh-Hant-TW` card copy; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly effectTextZhHant?: string;
}

/**
 * The ability content record (`04` §2, `11` §5.2). Required fields have no
 * default and are rejected by the validator when absent; records are
 * authored complete rather than relying on defaults (`AGENTS.md` §4: validated at load, then trusted).
 */
export interface AbilityDef {
  // --- 2.1 identity and presentation ---
  /** Stable unique slug; the `R-5.5` sort tie-break key. */
  readonly id: AbilityDefId;
  /** Display name (original IP, init brief §1.2). */
  readonly name: string;
  /** Card copy (`08-ui-ux`). */
  readonly description: string;
  /** `zh-Hant-TW` display name; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly nameZhHant?: string;
  /** `zh-Hant-TW` card copy; display-only, excluded from `contentVersion` canonicalisation (`11` §4 (11.4.9)). */
  readonly descriptionZhHant?: string;
  /** Presentation key, resolved by `render`. */
  readonly iconId: string;
  /** One element per instance (`R-6.6`). */
  readonly element: Element;
  /** Authoring category (init brief §4.2). */
  readonly category: AbilityCategory;
  /** Weighting tags (`R-10.13`); does not gate eligibility. */
  readonly synergyTags: readonly string[];
  /** Authored rarity as an offer (`R-10.2`). */
  readonly rarity: Rarity;

  // --- 2.2 trigger (exactly one, R-5.3 / R-5.15) ---
  /** `interval`, `cooldown` or `manual` (the ultimate). */
  readonly trigger: AbilityTrigger;
  /** Seconds between automatic fires; present iff `trigger="interval"` (`R-5.3`). */
  readonly attackIntervalS?: number;
  /** Seconds between fires; present iff `trigger="cooldown"` (`R-5.3`). */
  readonly cooldownS?: number;
  /** Ultimate cooldown in seconds; present iff `trigger="manual"` (`R-5.15`). */
  readonly ultimateCooldownS?: number;
  /** Windup before the packet resolves; never roots movement (`R-3.13`). */
  readonly castTimeS: number;
  /** Charged-cooldown count (`04` §2.2, MVP uses 1). */
  readonly charges: number;

  // --- 2.3 targeting ---
  /** One of the seven strategies (`R-5.6`). */
  readonly targetStrategy: TargetStrategy;
  /** Which faction is selected (`R-5.6`). */
  readonly targetFilter: TargetFilter;
  /** Candidate radius in metres; `RANGE_EPSILON_M` is added at check (`R-5.7`). */
  readonly range: number;
  /** Evaluated at fire time only (`R-5.7`). */
  readonly requireLineOfSight: boolean;
  /** When true, `directional` fires along player aim (`R-14.7`). */
  readonly aimInherit: boolean;

  // --- 2.4 geometry ---
  /** The AoE/cone shape (`R-5.13`). */
  readonly shape: AbilityShape;
  /** `circle` (XZ) / `sphere` (3D) radius, in metres. */
  readonly radiusM: number;
  /** Half-angle for `cone`/`arc`, in degrees (`R-5.6`). */
  readonly angleDeg: number;
  /** `> 0` makes the shape a persistent zone, in seconds. */
  readonly areaDurationS: number;
  /** Zone damage cadence, in seconds (`R-5.13`). */
  readonly areaTickIntervalS: number;
  /**
   * D-651: an `aoe_burst` with `areaDurationS > 0` leaves a ground zone after the burst that ticks
   * every `areaTickIntervalS`, each tick dealing this fraction of the burst's damage. Absent: none.
   */
  readonly lingerDamageMult?: number;

  // --- 2.5 delivery and motion ---
  /** The behaviour-registry dispatch key (`R-10.14`, `R-18.16`). */
  readonly deliveryKind: DeliveryKind;
  /** The projectile motion model (`R-5.8`). */
  readonly motion: ProjectileMotion;
  /** Required when `motion="homing"`, in rad/s (`R-5.8`). */
  readonly homingTurnRateRadPerS: number;
  /** Applies `GRAVITY_MPSS` (`R-5.8`). */
  readonly ballistic: boolean;
  /** Emission speed, in m/s (`R-5.9`). */
  readonly projectileSpeed: number;
  /** Hard-capped by `DEFAULT_PROJECTILE_MAX_LIFETIME_S` (`R-5.9`). */
  readonly lifetimeS: number;

  // --- 2.6 damage packet ---
  /** Step-1 input to the pipeline (`R-6.1`). */
  readonly baseDamage: number;
  /** Crit is rolled per instance (`R-6.3`). */
  readonly critEligible: boolean;
  /** Added to player crit before clamping (`R-6.3`). */
  readonly critChanceBonus: number;
  /** Overrides the player crit multiplier when set. */
  readonly critMultOverride: number | null;
  /** Per-level `baseDamage` multiplier (`04` §6). */
  readonly damageScalingPerLevel: readonly number[];

  // --- 2.7 status, multi-hit, pierce, spread ---
  /** Statuses rolled per hit (`R-8`). */
  readonly statusApplications: readonly StatusApplication[];
  /** `> 1` spaces instances by `multiHitIntervalS` (`R-5.12`). */
  readonly multiHitTicks: number;
  /** Spacing between multi-hit instances, in seconds (`R-5.12`). */
  readonly multiHitIntervalS: number;
  /** An `aoe_burst`'s first wave lands this many seconds after the cast (`R-5.19`); absent: on the cast tick. */
  readonly impactDelayS?: number;
  /** `pierceRemaining` init; one hit per unit (`R-5.11`, `R-18.1`). */
  readonly piercing: number;
  /** Fan count (`R-5.10`). */
  readonly projectileCount: number;
  /** Per-projectile jitter bound, in degrees (`R-5.10`). */
  readonly spreadJitterDeg: number;
  /** Retarget count on hit (`04` §2.7, MVP uses 0). */
  readonly bounceCount: number;
  /** Impulse applied on hit, in m/s (`R-3.12`; `04` §3 `bramble_sweep`). */
  readonly knockback: number;
  /** Probability of a stun on hit (`R-8.9`; `04` §3 `bramble_sweep`). */
  readonly stunChance: number;
  /** Jump count for `deliveryKind="chain"` (`04` §3 `voltaic_arc`). */
  readonly chainCount: number;
  /** Maximum chain jump distance, in metres (`04` §3 `voltaic_arc`). */
  readonly chainRangeM: number;

  // --- 2.8 summon ---
  /** Present iff `deliveryKind="summon"` (`R-5.16`). */
  readonly summon: SummonDef | null;

  // --- 2.8b self buff (`self_buff`, `R-21.9`) ---
  /** The entries a `self_buff` adds to the caster's in-run pools while it is active. */
  readonly buffEntries?: readonly {
    readonly stat: UpgradeStatKey;
    readonly mode: "flat" | "pct";
    readonly value: number;
  }[];
  /** How long the `buffEntries` stay, seconds. */
  readonly buffDurationS?: number;

  // --- 2.8c ground line (`ground_line`, `R-21.8`) ---
  /** Circles placed along the aim; present iff `deliveryKind="ground_line"`. */
  readonly lineCount?: number;
  /** Distance between circle centres and from the caster to the first, metres. */
  readonly lineSpacingM?: number;
  /** Delay between one circle resolving and the next, seconds. */
  readonly lineStepS?: number;

  // --- 2.9 upgrade track and evolution participation ---
  /** UI copy per level (`08-ui-ux`); `effectTextZhHant` follows `11` §4 (11.4.9). */
  readonly levelDescriptions: readonly {
    readonly level: number;
    readonly effectText: string;
    readonly effectTextZhHant?: string;
  }[];
  /** The per-level delta table (`04` §6); level 1 is the base. */
  readonly upgradeTrack: readonly UpgradeTrackEntry[];
  /** Cap; `ABILITY_LEVEL_MAX`, or `ABILITY_LEVEL_MAX_EVOLVED` when evolved (`R-10.8`, `R-10.12`). */
  readonly levelMax: number;
  /** Evolutions this ability feeds; derived at load (`04` §9). */
  readonly evolutionIngredientOf: readonly string[];
  /** True only for the creature ultimate; occupies the single ultimate slot (`R-5.1`). */
  readonly isUltimate: boolean;
}
