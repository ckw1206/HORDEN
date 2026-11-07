/**
 * `content/enemies/types` — the `EnemyDef` content record and its nested shapes
 * (`06` §2.1, `10` §3.1's `content/enemies`, L1). An enemy is **content, not
 * code** (charter §2.4, `R-18.16`): one data record plus a stack of
 * behaviour-module references. No `switch` on enemy kind exists outside the
 * behaviour registry, and adding an archetype is a new file plus one catalogue
 * line (`10` §7.2) — never an edit to a system.
 *
 * **Owner.** `content/enemies` (`10` §3.1) owns `EnemyDef`/`EliteDef`
 * and `06` §2 is the owning design section, so this interface transcribes
 * **`06` §2.1**. `11` §5.7 restates the type and says so itself — *"the
 * authoritative field set is `06` §2.1"* — but its inline listing diverges from
 * that owner (`11` §5.7 models `behaviours[]` as `{key, params}` records and
 * flattens attack/stat fields that `06` §2.1 groups). Per `AGENTS.md` §1 the
 * owner wins and the consumer conforms, so `06` §2.1's shape is what is declared
 * here. The divergence is a doc conflict, not something to resolve by
 * editing either document from `src/`.
 *
 * **Numbers live in `01`.** The `stats` block is typed here, but every *value*
 * it carries at M4 comes from `R-11.2`'s row for the archetype, declared exactly
 * once in `./archetype-stats.ts` and read from there by both the record and the
 * engine. Nothing in this file restates a rulebook number (`AGENTS.md` §1).
 *
 * **Units** follow `11` §4 (11.4.3): `_s` seconds, `_m` metres, `_mps` m/s, `_mult`
 * dimensionless. The record never stores ticks — `secondsToTicks()` is applied
 * at load.
 *
 * This module is types only — no runtime value, no registry, no validator. The
 * load-time validator is a separate concern (`11` §2); the shape
 * and the records are trusted once it has run (`AGENTS.md` §4).
 */

import type { AbilityDefId, EnemyDefId } from "@/core/ids";
import type { Element, EnemyTier } from "@/core/content-enums";
import type { CcProfile, EnemyBehaviourId, RegionWeightKey } from "@/content/keys";

/**
 * A presentation asset key rendered by `09-presentation`. Declared as a branded
 * string for the same reason `core/ids` brands its ids: a raw `string` is not
 * assignable, so a model key can never be passed where a record id is expected.
 * Presentation has **no sim effect** (`06` §2.1) — nothing here is ever read on
 * a tick.
 */
export type ModelAssetId = string & { readonly __brand: "ModelAssetId" };

/** A `#rrggbb` presentation colour, e.g. `"#d94f3d"`. Presentation only. */
export type HexColor = string & { readonly __brand: "HexColor" };

/** A windup-telegraph look key consumed by `09-presentation` (`06` §5.2). */
export type TelegraphStyleId = string & { readonly __brand: "TelegraphStyleId" };

/** An audio profile key consumed by the audio layer (`09-presentation`). */
export type AudioProfileId = string & { readonly __brand: "AudioProfileId" };

/** A loot-table key consumed by the drop step (`R-9.3`, `11` §5.14). */
export type LootTableId = string & { readonly __brand: "LootTableId" };

/**
 * The presentation block (`06` §2.1 "presentation (consumed by 09-presentation;
 * no sim effect)"). Every field is a rendering hint; the sim reads none of them,
 * which is what keeps a visual change from being a gameplay change.
 */
export interface EnemyPresentation {
  /** The pooled instanced mesh key (`09-presentation`). */
  readonly modelId: ModelAssetId;
  /** Uniform scale; default 1 (`06` §2.1). */
  readonly scale: number;
  /** The flash colour applied on `DamageDealt` (`09-presentation`). */
  readonly hitFlashColor: HexColor;
  /** The windup indicator's look; optional (`06` §2.1). */
  readonly telegraphStyle?: TelegraphStyleId;
  /** The audio profile key; optional (`06` §2.1). */
  readonly audioProfileId?: AudioProfileId;
}

/** A vertical capsule, in metres (`R-2.7`). Enemy capsules are per-archetype. */
export interface EnemyCapsule {
  /** Capsule radius in metres (`R-2.7`). */
  readonly radius: number;
  /** Capsule height in metres (`R-2.7`). */
  readonly height: number;
}

/**
 * The stat block (`06` §2.1 "stats (block)"). Every value is the **base** value
 * at region index 1 with no scaling — `R-11.2`'s row for the archetype — and all
 * non-boss stats scale at spawn via `R-11.6` using `D` (`R-11.5`).
 *
 * The `resistances` record is keyed by `Element` (`R-6.5`), so its totality is a
 * type: a missing element is a compile error, not a runtime `undefined`.
 */
export interface EnemyStats {
  /** HP; scaled by `R-11.6` at spawn. */
  readonly maxHealth: number;
  /** Damage per hit; scaled by `R-11.6`. */
  readonly damage: number;
  /** Movement speed in m/s; scaled by `R-11.6` and capped there. */
  readonly moveSpeed: number;
  /** The collision capsule (`R-2.7`). */
  readonly capsule: EnemyCapsule;
  /** Contribution to `defenderDR` (`R-6.4`). */
  readonly armorDR: number;
  /** Per-element resistance (`R-6.5`), each within the rule's floor/cap. */
  readonly resistances: Readonly<Record<Element, number>>;
  /** `0` = staggers; `>= 1` ignores stagger (`R-11.11`). */
  readonly poise: number;
  /** Knockback resistance in `[0, 0.9]` (`R-11.2`'s scaling parity). */
  readonly knockbackResist: number;
}

/**
 * One entry in an archetype's ordered behaviour-module stack (`06` §2.1,
 * §3.3). `key` is the registry dispatch key; `params` are that module's own
 * authored parameters, validated against the module's schema at load.
 *
 * `params` is deliberately an open `Record` of scalars: the per-module parameter
 * shape is the module's to own (`06` §3.5 step 1), and typing it per key here
 * would make adding a behaviour an edit to this shared file — the exact coupling
 * `10` §7.2's recipe exists to prevent.
 */
export interface BehaviourRef {
  /** The behaviour-module key, resolved through `sim/ai/behaviours/registry` (`R-18.16`). */
  readonly key: EnemyBehaviourId;
  /** Module-specific parameters; validated against the module's own schema at load. */
  readonly params: Readonly<Record<string, number | string | boolean>>;
}

/**
 * The attack timing shared by every attack kind (`06` §2.1). `windupS` is the
 * committed wind-up window — `R-11.10` for melee, `R-12.6` for a boss.
 */
export interface EnemyAttackTiming {
  /** Wind-up before the damage resolves, in seconds (`R-11.10`). */
  readonly windupS: number;
  /** Active window in seconds, where the attack kind has one (`06` §2.1). */
  readonly activeS?: number;
  /** Recovery tail in seconds, where the attack kind has one (`06` §2.1). */
  readonly recoveryS?: number;
  /** When true, the telegraph must be visible for the whole wind-up (`06` §5.2). */
  readonly requiresTelegraph: boolean;
}

/** A melee attack: one instantaneous damage instance, no projectile (`R-11.10`). */
export interface MeleeAttack extends EnemyAttackTiming {
  readonly kind: "melee";
}

/** A ranged attack: spawns a projectile resolved through `R-5.8` (`06` §5.1). */
export interface RangedAttack extends EnemyAttackTiming {
  readonly kind: "ranged";
  /** The projectile ability resolved through `R-5.8` (`06` §2.1). */
  readonly projectile: AbilityDefId;
}

/** The `rush_detonate` explosive resolution (`R-11.10`). */
export interface DetonateAttack extends EnemyAttackTiming {
  readonly kind: "detonate";
  /** Fuse duration in seconds (`R-11.10`). */
  readonly fuseS: number;
  /** Detonation radius in metres (`R-11.10`). */
  readonly radius: number;
}

/**
 * The attack block (`06` §2.1), discriminated on `kind` so a resolver narrows to
 * the payload that kind actually carries. `EnemyAttackKind` (in `content/keys`)
 * is the matching discriminant union, letting a consumer key a resolution table
 * without restating payload shapes.
 */
export type EnemyAttack = MeleeAttack | RangedAttack | DetonateAttack;

/** The reward/drop block (`06` §2.1, `R-9.1`, `R-9.3`). */
export interface EnemyDrops {
  /** Orbs dropped per kill; default 1 (`R-9.1`). */
  readonly xpOrbCount: number;
  /** Probability in `[0,1]`; default 1.0 (`R-9.3`). */
  readonly essenceDropChance: number;
  /** The loot table, e.g. heal globes; optional (`R-9.3`). */
  readonly lootTableId?: LootTableId;
}

/**
 * The spawning block (`06` §2.1, `R-11.16`). `spawnWeight` is keyed by region
 * **column**; the numbers behind those columns are `R-11.16`'s and live in
 * `content/balance/spawn-weights.ts` (`10` §8 R12), never here.
 */
export interface EnemySpawnData {
  /** Budget unit cost (`R-11.13`'s unit), from `R-11.2`'s row. */
  readonly spawnCost: number;
  /**
   * The `R-11.16` weight column values, **when the record is the authoring site
   * for them**. Optional because `10` §7.2 splits the two: step 1 authors the
   * record, step 3 adds the weight to
   * `src/content/balance/spawn-weights.ts`, and `10` §8's R12 row names that
   * file — not this record — the **owner** of the weight data, with
   * `sim/spawn/archetype-table.ts` as its consumer. A record therefore may omit
   * this field; the director reads weights from their owner either way.
   *
   * Absent is **not** "weight 0" and must never be read as such: an absent field
   * means the weight lives in its owner's table, whereas a present field is a
   * value this record declares. M4's five records omit it for exactly that
   * reason — a zero-filled placeholder would be fabricated data (`AGENTS.md` §5).
   */
  readonly spawnWeight?: Readonly<Record<RegionWeightKey, number>>;
  /** Run-time unlock gate in seconds (`R-11.16`); 0 in the MVP. */
  readonly unlockAtRunTimeS: number;
  /** The round the archetype first enters the director's draw (`R-11.23`); `1` = from the first round. */
  readonly unlockRound: number;
  /** `false` = spawned only by a round event (`R-19.7`), never in the `R-11.16` draw. */
  readonly directorEligible: boolean;
  /** Optional minimum region index; MVP 0 = any (`06` §2.1). */
  readonly minRegionIndex?: number;
  /** Optional content-side concurrency guard per type (`06` §2.1). */
  readonly maxAliveOfType?: number;
}

/**
 * The rulebook- and system-required flags (`06` §2.1). Each is read by a named
 * consumer, so none is decorative: `contactDamage` by `R-3.10`, `selfDetonates`
 * by `R-11.10`, `elitePromotable` by `R-11.18`, `countsTowardConcurrency` by
 * `R-11.14`, `isBoss` by the `R-12.2` FSM, and `ccImmune` by `R-12.10`.
 */
export interface EnemyFlags {
  /** Deals tagged contact damage on overlap; explosive-type only (`R-3.10`). */
  readonly contactDamage: boolean;
  /** Self-detonates and dies; explosive-type only (`R-11.10`). */
  readonly selfDetonates: boolean;
  /** May be promoted to an elite (`R-11.18`). */
  readonly elitePromotable: boolean;
  /** Counts toward `MAX_ENEMIES_ALIVE`; false for player summons (`R-5.16`). */
  readonly countsTowardConcurrency: boolean;
  /** Uses the boss FSM instead of the ordinary AI path (`R-12.2`). */
  readonly isBoss: boolean;
  /** The crowd-control profile this entity obeys (`R-12.10`). */
  readonly ccImmune: CcProfile;
}

/**
 * An enemy archetype (`06` §2.1). `tier` drives the `R-9.1` XP/Essence/tier-score
 * table, so the validator rejects a record whose `xpValue`/`essenceValue`
 * disagree with its tier's row — which is what keeps the economy single-sourced
 * rather than restated per record.
 *
 * `tier` is `EnemyTier` **imported from `@/core/content-enums`**, never
 * re-declared (`11` §4 (11.4.5), the owner of the placement rule: *"the sets that recur
 * across types are declared in `core/content-enums` (L0) and imported, never
 * re-declared"*).
 */
export interface EnemyDef {
  /** Stable snake_case identity, e.g. `"basic_crawler"` (`11` §4 (11.4.1)). */
  readonly id: EnemyDefId;
  /** The original-IP, player-visible name (`06` §2.1). */
  readonly displayName: string;
  /** The base tier; drives the `R-9.1` row (`R-9.1`). */
  readonly tier: EnemyTier;

  /** Presentation hints; no sim effect (`06` §2.1). */
  readonly presentation: EnemyPresentation;

  /** The base stat block (`R-11.2`'s row, scaled at spawn by `R-11.6`). */
  readonly stats: EnemyStats;

  /** The ordered behaviour-module stack (`06` §3); first to claim the attack slot wins. */
  readonly behaviours: readonly BehaviourRef[];

  /** The attack, or `null` for an archetype that never attacks (`06` §2.1). */
  readonly attack: EnemyAttack | null;

  /** Reward and drop data (`R-9.1`, `R-9.3`). */
  readonly drops: EnemyDrops;

  /** Per-orb XP; must equal the `R-9.1` row for `tier`. */
  readonly xpValue: number;

  /** Per-kill Essence; must equal the `R-9.1` row for `tier`. */
  readonly essenceValue: number;

  /** Spawn cost, weights and gates (`R-11.16`). */
  readonly spawn: EnemySpawnData;

  /** The rulebook-required flags (`06` §2.1). */
  readonly flags: EnemyFlags;
}
