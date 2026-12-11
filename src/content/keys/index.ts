/**
 * `content/keys` — the declared string-key unions and their registry maps
 * (`10-modules.md` §3.1, §8; L1). This is the *vocabulary*: the set of legal
 * `kind`s the sim and content agree on, declared once here so that a dispatch
 * table can key on it without a `switch` on a `kind` field (`10` §9, `AGENTS.md`
 * §3: *"No `switch` on a content `kind` outside its registry"*).
 *
 * **Append-only (`15` §5, `15` §6).** `content/keys` is shared with M3/M4, so a
 * milestone appends to a union and **never restructures it mid-flight**. Each
 * union is the declaration site the architecture test (`10` §9's "one consumer
 * map per union") holds to a single registry.
 *
 * Scope: this module declares the **status-effect key union** `EffectKind`,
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
export type BehaviorKey = "straight" | "homing" | "ballistic" | "returning";

/**
 * The behaviour keys as a runtime list, in `R-5.8`'s roster order. The
 * `Record<BehaviorKey, …>` key set is what makes the behaviour registry total (a
 * missing member is a compile error), and this list is the enumerable form a
 * test can iterate.
 */
export const BEHAVIOR_KEYS: readonly BehaviorKey[] = [
  "straight",
  "homing",
  "ballistic",
  "returning",
];

/**
 * The **ability delivery** key union (`04` §4.1, `R-10.14`, `R-18.16`). This is
 * the `deliveryKind` field's vocabulary: the seven MVP behaviour-registry keys,
 * each of which resolves to a `BehaviorFactory` in
 * `sim/abilities/behaviors/registry.ts`. The union is declared here, in the
 * vocabulary module (`10` §3.1: `content/keys` holds the closed key unions, so
 * sim and content agree on legal kinds), so the `AbilityDef`
 * record in `content/abilities` types its dispatch key without importing L2.
 *
 * **Append-only** (`15` §5, `15` §6). A new delivery kind appends a member here,
 * adds one factory file and one registry line — never an edit to an existing
 * system.
 *
 * Design note. `11` §4 (11.4.5) lists `DeliveryKind` among the sets it wants declared
 * in `core/content-enums` (L0); the member strings are the registry keys
 * `content/keys` already owns, so the declaration lives here.
 */
export type DeliveryKind =
  | "projectile"
  | "melee_arc"
  | "aoe_burst"
  | "aura"
  | "ground_zone"
  | "chain"
  | "summon"
  | "self_buff"
  | "ground_line"
  | "sky_strike";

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
  "self_buff",
  "ground_line",
  "sky_strike",
];

/**
 * `R-20.4` — which deliveries are area-flagged: `areaDamagePct` reaches the instances of
 * the deliveries flagged `true` (`04` §15.2). Declared with the key so the load-time class
 * validator (`R-20.9`) and the sim's damage stamp read one table; total over `DeliveryKind`,
 * so a new kind is a compile error until it declares its flag.
 */
export const DELIVERY_IS_AREA: Readonly<Record<DeliveryKind, boolean>> = {
  projectile: false,
  melee_arc: false,
  aoe_burst: true,
  aura: true,
  ground_zone: true,
  chain: false,
  summon: false,
  self_buff: false,
  ground_line: true,
  sky_strike: true,
};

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
 * same seven members as a local union. Two declarations of one closed set is the
 * duplication `11` §4 (11.4.5) warns about; reconciling them is left to the loader
 * work rather than edited here.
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
 * the duplication `11` §4 (11.4.5) warns about; reconciling them (moving the owner
 * to `core`) is left open, as for `TargetStrategy`.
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
  | "dashRechargePct"
  | "pickupRadiusPct"
  | "fortune"
  | "healingEffectiveness"
  | "statusResist"
  | "poise"
  | "basicAttackDamagePct"
  | "basicAttackSpeedPct"
  | "skillCooldownPct"
  | "areaDamagePct"
  | "evadeChance"
  | "dashDistancePct";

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
  "dashRechargePct",
  "pickupRadiusPct",
  "fortune",
  "healingEffectiveness",
  "statusResist",
  "poise",
  "basicAttackDamagePct",
  "basicAttackSpeedPct",
  "skillCooldownPct",
  "areaDamagePct",
  "evadeChance",
  "dashDistancePct",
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

// ---------------------------------------------------------------------------
// M4 — enemies, AI and spawning (`06` §2, §3; `01` R-11).
//
// APPENDED (`15` §5, `15` §6). `content/keys` is shared by M2, M3 and M4 and is
// serialized, so M4's unions sit **below** the M2/M3 ones and nothing above them
// moves. Touching an existing union here would silently break the M2/M3 code
// that consumes it.
// ---------------------------------------------------------------------------

/**
 * The enemy **behaviour-module** key union (`06` §3.2, `R-11.3`, `R-18.16`).
 * This is the `behaviours[].key` vocabulary: the dispatch key the behaviour
 * registry in `sim/ai/behaviours/registry.ts` is keyed on, declared here in the
 * vocabulary module (`10` §3.1) so a content record types its behaviour stack
 * without importing L2 (`AGENTS.md` §3: downward-only imports).
 *
 * **Membership is exactly the four modules `R-11.3` names**, and nothing more:
 * - `pursue_melee`, `kite_ranged`, `rush_detonate` — implemented at M4; each has
 *   a live consumer among the five basic archetypes (`06` §2.3).
 * - `pattern_scripted` — **declared but deliberately unregistered.** `R-11.3`
 *   and `R-11.19` scope it to mini-bosses, and no MVP encounter spawns a
 *   mini-boss, so M4 ships no factory for it. A record naming it therefore fails
 *   content validation **by name** at load (`R-18.16`), which is the required
 *   behaviour — not a runtime branch, and not a silent no-op.
 *
 * The other ids `06` §3.2 sketches (`charge`, `strafe`,
 * `summoner`) are **not declared here**: no MVP archetype consumes them, and
 * declaring a module nobody consumes is the placeholder scaffolding `AGENTS.md`
 * §5 forbids. They append to this union when a record first references them —
 * which, per `06` §3.5, is one new file plus one registry line and no edit to
 * any existing system.
 */
export type EnemyBehaviourId =
  "pursue_melee" | "kite_ranged" | "rush_detonate" | "flee_low_hp" | "pattern_scripted";

/**
 * The behaviour keys as a runtime list, in `R-11.3`'s order (the three MVP
 * modules first, the post-MVP `pattern_scripted` last). This is the enumerable
 * form a test iterates to prove the registry's coverage, and it is deliberately
 * **not** the registry's key set — `pattern_scripted` appears here while having
 * no registered factory, which is the asymmetry the load-time check reports.
 */
export const ENEMY_BEHAVIOUR_IDS: readonly EnemyBehaviourId[] = [
  "pursue_melee",
  "kite_ranged",
  "rush_detonate",
  "flee_low_hp",
  "pattern_scripted",
];

/**
 * The **region weight-column** key union (`R-11.16`'s table columns, `06` §2.1's
 * `spawnWeight` field). The five columns are the four Classic region rows plus
 * the Survival row; a record's `spawnWeight` is a `Record<RegionWeightKey, number>`
 * so the table's totality is a type, not a hope (a missing column is a compile
 * error).
 *
 * **This union is a column *address*, not the weight data.** `R-11.16`'s numbers
 * are owned by `src/content/balance/spawn-weights.ts` (`10` §8's R12 registry
 * row), with `sim/spawn/archetype-table.ts` as their consumer. Keys live here
 * because this module owns vocabulary; values do not, and M4's `sim` never
 * carries a copy (`AGENTS.md` §1, §3).
 */
export type RegionWeightKey = "region1" | "region2" | "region3" | "survival";

/**
 * The region weight keys as a runtime list, in `R-11.16`'s column order (the
 * three Classic region rows, then Survival). The **declaration order is not a
 * gameplay order** — archetype selection draws from the keyed column, never from
 * iteration over this list.
 */
export const REGION_WEIGHT_KEYS: readonly RegionWeightKey[] = [
  "region1",
  "region2",
  "region3",
  "survival",
];

/**
 * The **crowd-control profile** union (`06` §2.1's `flags.ccImmune`, `R-12.10`).
 * It records how much of the CC ruleset an entity is subject to: `"none"` for
 * ordinary trash, `"elite"` for promoted elites (which additionally carry the
 * `R-11.18` freeze immunity), and `"boss"` for the `R-12.10` windows a boss
 * obeys.
 *
 * The members are `06` §2.1's own three values. This is a closed set whose
 * membership is fixed by rule, so it is declared once here and imported.
 */
export type CcProfile = "none" | "elite" | "boss";

/** The CC profiles as a runtime list, in `06` §2.1's order. */
export const CC_PROFILES: readonly CcProfile[] = ["none", "elite", "boss"];

/**
 * The **attack-kind** discriminator union (`06` §2.1's `attack` field). Each
 * member names a distinct resolution path in `R-11.10` — melee is instantaneous,
 * ranged spawns a projectile per `R-5.8`, and detonate runs the `rush_detonate`
 * explosive resolution — so this is a genuine closed set and not a presentation
 * detail.
 *
 * `06` §2.1 carries each member's payload as a discriminated union; this type is
 * the discriminant alone, so a consumer can key a resolution table on it without
 * restating the payload shape.
 */
export type EnemyAttackKind = "melee" | "ranged" | "detonate";

/** The attack kinds as a runtime list, in `06` §2.1's order. */
export const ENEMY_ATTACK_KINDS: readonly EnemyAttackKind[] = ["melee", "ranged", "detonate"];

/**
 * The **elite modifier** key union (`06` §6.2, `R-11.3`, `R-11.20`). An elite is
 * `base archetype behaviour + one EliteModifier` (two from `DUAL_MODIFIER_REGION_MIN`
 * on, `R-11.26`); this union is the
 * `modifierId` vocabulary those records reference.
 *
 * **Declared empty-by-construction at M4.** `06` §6.2 owns the pool and no M4
 * deliverable authors an `EliteDef`, so there is no member yet — an elite
 * record cannot be written against a modifier id that does not exist, which is
 * the correct failure. The union is declared now because `10` §8's R11 row names
 * it as an owned key and the elite records (`06` §2.3's second elite,
 * `elite_stormshell`) are the next consumer; declaring it is what lets those
 * records append members without a shared-union restructure.
 *
 * A union with no members would make `string`-typed fields vacuously correct, so
 * it is modelled as a branded `string` until `06` §6.2's pool is authored — an
 * unbranded alias would silently accept any string and hide a typo.
 */
export type EliteModifierId = string & { readonly __brand: "EliteModifierId" };

// ---------------------------------------------------------------------------
// P1.5 — round events (`11` §5.21, `01` R-19.5–R-19.8). Appended below the M4
// unions; nothing above moves.
// ---------------------------------------------------------------------------

export {
  ROUND_EVENT_EFFECT_KEYS,
  ROUND_EVENT_IDS,
  type RoundEventDef,
  type RoundEventEffectKey,
  type RoundEventId,
  type RoundEventMode,
} from "./round-events";

/**
 * The class id union (`R-20.1`): the closed roster a creature record's `classId` and an
 * upgrade record's `classIds` name. Append-only.
 */
export type ClassId = "archer" | "mage" | "warrior";

/** The class ids as a runtime list, in `R-20.1`'s roster order. */
export const CLASS_IDS: readonly ClassId[] = ["archer", "mage", "warrior"];

/**
 * The dash-style key union (`R-21.2`): the registry key a class record's `dashStyle`
 * names and `sim/player/dash-styles` resolves. Append-only.
 */
export type DashStyleKey = "dash" | "blink" | "leap";

/** The dash-style keys as a runtime list, in `R-21.2`'s order. */
export const DASH_STYLE_KEYS: readonly DashStyleKey[] = ["dash", "blink", "leap"];

/**
 * The gear slot union (`R-23.1`): `gloves`, `earring` and `necklace` are open to every class;
 * `weapon`, `hat`, `top`, `pants` and `robe` are class slots. Append-only.
 */
export type GearSlot =
  "weapon" | "hat" | "top" | "pants" | "robe" | "gloves" | "earring" | "necklace";

/** The gear slots as a runtime list, in `R-23.1`'s order (class slots, then universal). */
export const GEAR_SLOTS: readonly GearSlot[] = [
  "weapon",
  "hat",
  "top",
  "pants",
  "robe",
  "gloves",
  "earring",
  "necklace",
];

/** `R-23.2` — the gear rarity tiers; not `R-10.2`'s upgrade rarities. Ascending quality. */
export type GearRarity = "common" | "rare" | "epic" | "ultimate";

/** The gear rarities as a runtime list, in ascending quality. */
export const GEAR_RARITIES: readonly GearRarity[] = ["common", "rare", "epic", "ultimate"];
