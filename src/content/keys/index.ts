/**
 * `content/keys` — the declared string-key unions and their registry maps
 * (`10-modules.md` §3.2, §8; L1). This is the *vocabulary*: the set of legal
 * `kind`s the sim and content agree on, declared once here so that a dispatch
 * table can key on it without a `switch` on a `kind` field (`10` §9, `AGENTS.md`
 * §3: *"No `switch` on a content `kind` outside its registry"*).
 *
 * **Append-only (`15` §5, `15` §6).** `content/keys` is shared with M3/M4, so a
 * milestone appends to a union and **never restructures it mid-flight**. Each
 * union is the declaration site the architecture test (`10` §9's "one consumer
 * map per union") holds to a single registry.
 *
 * Scope (task 24): this task adds the **status-effect key union** `EffectKind`,
 * the vocabulary the status effect dispatch table keys on
 * (`10` §8 R3, `10` §7.6's add-a-status-effect recipe step 3). The design names
 * the other key unions (`BehaviorKey`, `HazardKind`, `EVOLUTION_OVERRIDE_KEYS`)
 * but they belong to the milestones that first need them, and declaring them
 * here now would be the placeholder-module scaffolding `AGENTS.md` §5 forbids.
 */

/**
 * The status-effect key union (R-8.3's roster). Adding a status is a **new
 * effect module plus one registry entry plus one member here** — never an edit
 * to an existing system (`10` §7.6, `10` §8 R3). The members are the rulebook's
 * own effect names, not new vocabulary; they are identical to
 * `core/content-enums`' `StatusKind`, which the event payloads use, and this
 * union is the *dispatch* key the effect registry is keyed on.
 */
export type EffectKind = "Burn" | "Slow" | "Shock" | "Poison" | "Freeze" | "Vulnerability";

/**
 * The status-effect keys as a runtime list, in `R-8.3`'s roster order. A
 * `Record<EffectKind, …>`'s key set is what makes a registry total (a missing
 * member is a compile error, `10` §9 E2's spirit), and this list is the
 * enumerable form a test can iterate.
 */
export const EFFECT_KINDS: readonly EffectKind[] = [
  "Burn",
  "Slow",
  "Shock",
  "Poison",
  "Freeze",
  "Vulnerability",
];

/**
 * The projectile behaviour key union (`R-5.8`'s `behaviorKind`; `03` §7's
 * `ProjectileBehaviorKind`). The motion model is **registry-keyed factories** —
 * `straight`, `homing` and `ballistic` share one update family (`03` §7) and a
 * new motion kind is a new factory plus one entry, never a `switch` on the kind
 * outside the registry (`10` §9, `AGENTS.md` §3). The members are the rulebook's
 * own motion names (`04` §2.5's `motion` field values), not new vocabulary.
 *
 * Appended to this union rather than restructuring it (`15` §5, `15` §6,
 * "append-only"): M3/M4 share `content/keys`, so the projectile key is added at
 * the end and nothing above it moves.
 */
export type BehaviorKey = "straight" | "homing" | "ballistic";

/**
 * The behaviour keys as a runtime list, in `R-5.8`'s roster order. The
 * `Record<BehaviorKey, …>` key set is what makes the behaviour registry total (a
 * missing member is a compile error), and this list is the enumerable form a
 * test can iterate.
 */
export const BEHAVIOR_KEYS: readonly BehaviorKey[] = ["straight", "homing", "ballistic"];

/**
 * The **ability delivery** key union (`04` §4.1, `R-10.14`, `R-18.16`). This is
 * the `deliveryKind` field's vocabulary: the seven MVP behaviour-registry keys,
 * each of which resolves to a `BehaviorFactory` in
 * `sim/abilities/behaviors/registry.ts`. The union is declared here, in the
 * vocabulary module (`10` §3.2: *"the declared string-key unions … the
 * vocabulary, so sim and content agree on legal kinds"*), so the `AbilityDef`
 * record in `content/abilities` types its dispatch key without importing L2.
 *
 * **Append-only** (`15` §5, `15` §6). A new delivery kind appends a member here,
 * adds one factory file and one registry line — never an edit to an existing
 * system.
 *
 * Design note. `11` §11.4.5 lists `DeliveryKind` among the sets it wants declared
 * in `core/content-enums` (L0); this task's write scope is `content/keys/**`, not
 * `core`, and the member strings are the registry keys `content/keys` already
 * owns, so the declaration lands here. Recorded as a concern in the task report.
 */
export type DeliveryKind =
  "projectile" | "melee_arc" | "aoe_burst" | "aura" | "ground_zone" | "chain" | "summon";

/**
 * The delivery keys as a runtime list, in `04` §4.1's table order. The
 * `Record<DeliveryKind, …>` key set is what makes the behaviour registry total
 * (a missing member is a compile error, `10` §9 E2), and this list is the
 * enumerable form a test iterates to prove the registry is complete.
 */
export const DELIVERY_KINDS: readonly DeliveryKind[] = [
  "projectile",
  "melee_arc",
  "aoe_burst",
  "aura",
  "ground_zone",
  "chain",
  "summon",
];

/**
 * The ability **trigger** union (`R-5.3`, `R-5.15`): exactly one of `interval`,
 * `cooldown` or `manual` per ability. Interval and cooldown are both authored in
 * seconds and converted to ticks at load; `manual` is the creature ultimate.
 */
export type AbilityTrigger = "interval" | "cooldown" | "manual";

/**
 * The ability **category** union (init brief §4.2, `11` §5.2's `category`). It
 * is the authoring classification, distinct from `deliveryKind` (the dispatch
 * key): two abilities may share a category and differ in delivery.
 */
export type AbilityCategory = "projectile" | "aoe" | "summon" | "melee" | "defensive";

/**
 * The seven targeting strategies of `R-5.6` — the `targetStrategy` field's
 * vocabulary. `sim/combat/targeting` holds the resolver for each; this is the
 * L1 declaration the `AbilityDef` record types against, so `content/abilities`
 * does not import L2.
 *
 * Design note. The resolver module at `sim/combat/targeting.ts` declares the
 * same seven members as a local union (it predates this task and is outside T41's
 * write scope). Two declarations of one closed set is the duplication `11`
 * §11.4.5 warns about; reconciling them is a later task (T43's loader) and is
 * recorded as a concern rather than edited here.
 */
export type TargetStrategy =
  | "nearest"
  | "lowest_health"
  | "highest_health"
  | "random_valid"
  | "directional"
  | "ground_targeted"
  | "self_centered";

/**
 * The **upgrade effect** key union (`04` §7.3, `R-10.14`). Each member is one
 * arm of the `UpgradeEffect` tagged union; the union itself lives in
 * `content/upgrades` because each arm carries a different payload, and this
 * list is the enumerable form a test iterates to prove the validator covers
 * every arm.
 *
 * **Append-only** (`15` §5, `15` §6). A new effect kind appends a member here
 * and an arm to `UpgradeEffect` — never an edit to an existing effect's payload.
 */
export type UpgradeEffectKind =
  | "statModifier"
  | "abilityUpgrade"
  | "grantAbility"
  | "grantPassive"
  | "behaviourOverride"
  | "grantTrigger"
  | "evolution";

/** The upgrade effect kinds as a runtime list, in `04` §7.3's table order. */
export const UPGRADE_EFFECT_KINDS: readonly UpgradeEffectKind[] = [
  "statModifier",
  "abilityUpgrade",
  "grantAbility",
  "grantPassive",
  "behaviourOverride",
  "grantTrigger",
  "evolution",
];

/**
 * The **`grantTrigger` hook** union (`04` §7.3, `R-5.14`). A passive/upgrade
 * attaches a `TriggerEffect` to one of these gameplay hooks; the sim resolves
 * each hook at its `R-5.14` step. The member strings are the rulebook's own
 * hook names, not new vocabulary.
 */
export type TriggerOn = "onHit" | "onKill" | "onDamaged" | "onLevelUp";

/** The trigger hooks as a runtime list, in the order `04` §7.3 names them. */
export const TRIGGER_HOOKS: readonly TriggerOn[] = ["onHit", "onKill", "onDamaged", "onLevelUp"];

/**
 * The **`statModifier.stat` key** union (`03` §4's stat-key table, `R-6.2`).
 * The member strings are the exact `03` §4 keys a `StatModifier` feeds.
 *
 * **Design note — a duplicated declaration, recorded as a concern.** The same
 * closed set is declared as `StatKey` in `sim/combat/stats.ts` (L2). A
 * `content` record may not import L2 (`AGENTS.md` §3: downward-only), so the
 * upgrade record's `statModifier.stat` cannot use that declaration, and this is
 * the L1 declaration it types against. Two declarations of one closed set is
 * the duplication `11` §11.4.5 warns about; reconciling them (moving the owner
 * to `core`) is out of this task's write scope. T41 recorded the identical
 * concern for `TargetStrategy`, and this task's report carries it forward.
 */
export type UpgradeStatKey =
  | "maxHealthFlat"
  | "maxHealthPct"
  | "healthRegenPerSecond"
  | "shieldMax"
  | "shieldRegenPerSecond"
  | "damageFlat"
  | "damagePct"
  | "elementPct"
  | "abilityPct"
  | "evolutionPct"
  | "critChance"
  | "critMultiplier"
  | "damageReduction"
  | "resistance"
  | "moveSpeedPct"
  | "pickupRadiusPct"
  | "fortune"
  | "healingEffectiveness"
  | "statusResist"
  | "poise";

/** The `StatModifier` stat keys as a runtime list, in `03` §4's table order. */
export const UPGRADE_STAT_KEYS: readonly UpgradeStatKey[] = [
  "maxHealthFlat",
  "maxHealthPct",
  "healthRegenPerSecond",
  "shieldMax",
  "shieldRegenPerSecond",
  "damageFlat",
  "damagePct",
  "elementPct",
  "abilityPct",
  "evolutionPct",
  "critChance",
  "critMultiplier",
  "damageReduction",
  "resistance",
  "moveSpeedPct",
  "pickupRadiusPct",
  "fortune",
  "healingEffectiveness",
  "statusResist",
  "poise",
];

/**
 * The **evolution override dimension** union (`04` §9, `R-10.12`'s *"not simply
 * damage"* rule). `11` §5.5's `changedDimensions` field machine-checks that an
 * evolution overrides at least one of these behavioural dimensions — an
 * evolution that changes only `baseDamage` is rejected. The members are `11`
 * §5.5's own list.
 */
export type EvolutionDimension =
  | "deliveryKind"
  | "shape"
  | "motion"
  | "status"
  | "projectileCount"
  | "area"
  | "trigger"
  | "summon"
  | "element";

/** The evolution dimensions as a runtime list, in `11` §5.5's order. */
export const EVOLUTION_DIMENSIONS: readonly EvolutionDimension[] = [
  "deliveryKind",
  "shape",
  "motion",
  "status",
  "projectileCount",
  "area",
  "trigger",
  "summon",
  "element",
];

/**
 * The **synergy tag** vocabulary (`R-10.13`, `04` §10.1). The eight build
 * archetypes' tags; `synergyTags` on an upgrade must be a subset of these (or
 * empty), and they weight an offer without ever gating eligibility.
 */
export type SynergyTag =
  | "element:fire"
  | "element:water"
  | "element:lightning"
  | "element:earth"
  | "element:shadow"
  | "element:physical"
  | "crit"
  | "summon"
  | "sustain"
  | "mobility"
  | "area"
  | "dot"
  | "multiElement";

/** The synergy tags as a runtime list, in `04` §10.1's order. */
export const SYNERGY_TAGS: readonly SynergyTag[] = [
  "element:fire",
  "element:water",
  "element:lightning",
  "element:earth",
  "element:shadow",
  "element:physical",
  "crit",
  "summon",
  "sustain",
  "mobility",
  "area",
  "dot",
  "multiElement",
];
