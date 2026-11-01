# 04 — Abilities and Upgrades (the HORDEN build system)

**Status:** authoritative for build math; complete for MVP.
**Owner layer(s):** L1 `content` (all ability/upgrade/evolution definitions, the registry table) and L2 `sim` (ability instances, behaviour factories, offer generation, evolution resolution). Nothing here is `render`, `ui`, or `services`.
**Depends on:** `DESIGN-CHARTER.md` (binding — layer model, §2.4 extensibility contract, §2.6 test seams), `01-core-rules.md` (all numbers, all formulas, all caps — this document cites rule IDs and never restates a value), `docs/horden_spec_and_development_plan_init.md` v1.1 (intent; §4, §5, §17, §20).
**Referenced by:** `03-combat.md` (damage packets and status application produced by abilities), `08-ui-ux.md` (upgrade cards, ability HUD, evolution reveal), `11-content-schemas.md` (the schema + validator for every record in §3, §7, §9, §10), `14-testing.md` (offer-generation and evolution unit tests), `15-roadmap.md` (Phase 2/3 acceptance).
**Rule IDs owned:** none. Every number lives in `01-core-rules.md` (R-5.*, R-9.*, R-10.*, R-16.*). This document implements them and cites them.

Anything marked `[DEFAULT]` is a decision this document made where the rulebook and init brief are both silent; the rationale is the minimal-MVP choice. Items deliberately left open appear in `## Deferred (needs a decision)` at the bottom.

Contents: §1 purpose and the layer split · §2 ability definition model · §3 the eight standard abilities + three ultimates · §4 behaviour registry · §5 runtime ability instance · §6 leveling and the upgrade track · §7 upgrade model + catalogue · §8 rarity and offer generation · §9 evolution · §10 synergy tags · §11 build archetypes · **§11A per-character build identity — the mechanism check · §11B the three creature build identities · §11C the pairwise difference test · §11D fallback-domination check (R-9.11) · §11E hand-offs and escalations** · §12 determinism · §13 traceability · §14 what this doc does not own.

---

## 1. Purpose and the two-layer split

This document is the authoritative specification for **how a build is constructed, offered, applied, and resolved at runtime**: how an ability is defined as data, how it becomes a live instance, how an upgrade offer is generated, how an upgrade mutates the build, and how an evolution rewrites it. It fixes the *shape* of every record and the *algorithm* that consumes them; `11-content-schemas.md` fixes the wire format and validator, `01-core-rules.md` fixes every value.

The design obeys one structural rule that keeps "adding an ability" a **data-only change** (charter §2.4, R-10.14). It splits cleanly into two layers:

| Layer | What it is | Where it lives | Changes when… |
|---|---|---|---|
| **L1 `content`** | *Data definitions.* `AbilityDef`, `UpgradeDef`, `EvolutionDef`, `SummonDef` records, and the `BEHAVIOR_REGISTRY` key table. Plain data + a key→factory map. No control flow beyond the registry dispatch. | `content/abilities/`, `content/upgrades/`, `content/evolutions/` | a designer tunes numbers or authors a new ability/upgrade **using an existing behaviour kind** |
| **L2 `sim`** | *Runtime.* The `AbilityInstance` component, `BehaviorFactory` implementations behind the registry, the `AbilitySystem` / `UpgradeSystem` / offer generator / evolution resolver. | `sim/abilities/`, `sim/upgrades/` | a **new behaviour kind** (a new delivery model) is needed, or a system rule changes |

The consequence, stated as the contract: **authoring a new ability is a data-only change as long as it reuses an existing behaviour kind.** Adding a genuinely new delivery model is one new behaviour file + one registry entry (§4), never an edit to `AbilitySystem` or to any existing ability.

`L1` never imports `L2`. `L1` records reference behaviour kinds by string key; `L2` resolves those keys through the registry. `L2` reads `L1` records through the content registry snapshot handed to `createSim(deps)` (charter §2.6). Neither imports `render`/`ui`.

---

## 2. Ability definition model

Every ability — standard, starting, or ultimate — fills exactly this abstract shape. A `AbilityDef` is one JSON/TS record validated at content load (`11-content-schemas.md`). Fields marked *required* have no default and fail validation when absent.

### 2.1 Identity and presentation

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `id` | string (slug) | — | required | stable unique id; the sort tie-break key (R-5.5) |
| `name` | string | — | required | display name (original IP; init brief §1.2) |
| `description` | string | — | required | shown on the upgrade/ability card (08-ui-ux) |
| `iconId` | string | — | required | presentation key, resolved by `render` |
| `element` | `Physical\|Fire\|Water\|Lightning\|Earth\|Shadow` | — | `Physical` | one element per instance (R-6.6) |
| `category` | `projectile\|aoe\|summon\|melee\|defensive` | — | required | the init-brief §4.2 categories |
| `synergyTags` | string[] | — | `[]` | §10; does not gate eligibility (R-10.13) |
| `rarity` | `Common\|Rare\|Epic\|Legendary` | — | `Common` | authored rarity of the ability as an offer (R-10.2) |

### 2.2 Trigger semantics

Exactly one of `attackIntervalS` / `cooldownS` / `ultimateCooldownS` is present (R-5.3, R-5.15).

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `trigger` | `"interval"\|"cooldown"\|"manual"` | — | required | `manual` is reserved for the creature ultimate (R-5.15) |
| `attackIntervalS` | number | s | — | required when `trigger="interval"` |
| `cooldownS` | number | s | — | required when `trigger="cooldown"` |
| `ultimateCooldownS` | number | s | — | required when `trigger="manual"`; MVP reference R-5.15 |
| `castTimeS` | number | s | `0` | windup before the packet resolves; abilities never root movement (R-3.13) |
| `charges` | integer | count | `1` | charged-cooldown abilities `[DEFAULT]` (minimal; MVP uses 1) |

### 2.3 Targeting

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `targetStrategy` | one of the seven (R-5.6) | — | required | resolved against the spatial hash (R-2.10) |
| `targetFilter` | `"enemy"\|"player"` | — | `"enemy"` | player abilities filter `enemy` (R-5.6) |
| `range` | number | m | required | candidate radius, `RANGE_EPSILON_M` added at check (R-5.7) |
| `requireLineOfSight` | boolean | — | `false` | evaluated at fire time only (R-5.7) |
| `aimInherit` | boolean | — | `false` | when true, `directional` fires along player aim (R-14.7) |

### 2.4 Geometry

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `shape` | `point\|cone\|circle\|sphere\|arc` | — | `point` | `cone`/`arc` use `angleDeg`; `circle`/`sphere` use `radiusM` (R-5.13) |
| `radiusM` | number | m | `0` | for `circle` (XZ) / `sphere` (3D) |
| `angleDeg` | number | deg | `DIRECTIONAL_CONE_DEG` | half-angle for `cone`/`arc` (R-5.6) |
| `areaDurationS` | number | s | `0` | `>0` makes the shape a persistent zone (aura/ground-zone behaviour) |
| `areaTickIntervalS` | number | s | `0.5` | zone damage cadence; zone ticks are separate instances (R-5.13, R-18.13) |

### 2.5 Delivery and motion

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `deliveryKind` | registry key (§4) | — | required | the dispatch key; no code outside the registry switches on it (R-10.14) |
| `motion` | `straight\|homing\|ballistic` | — | `straight` | projectile motion model (R-5.8) |
| `homingTurnRateRadPerS` | number | rad/s | `0` | required when `motion="homing"` (R-5.8) |
| `ballistic` | boolean | — | `false` | applies `GRAVITY_MPSS` (R-5.8) |
| `projectileSpeed` | number | m/s | required for projectile delivery | R-5.9 |
| `lifetimeS` | number | s | `DEFAULT_PROJECTILE_LIFETIME_S` | hard-capped by `DEFAULT_PROJECTILE_MAX_LIFETIME_S` (R-5.9) |

### 2.6 Damage packet

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `baseDamage` | number | damage | required | step-1 input to the pipeline (R-6.1) |
| `critEligible` | boolean | — | `true` | crit rolled per instance (R-6.3) |
| `critChanceBonus` | number | fraction | `0` | added to player crit before clamping (R-6.3) |
| `critMultOverride` | number | × | `null` | overrides player crit multiplier when set |
| `damageScalingPerLevel` | number[] | multiplier | `[1,1,1,1,1]` | per-level `baseDamage` multiplier (§6) |

The packet is the ability's contribution to the pipeline; all mitigation, resistance, shields, and trigger ordering are `03-combat.md` (`R-6`, `R-5.14`) and are **not** re-specified here.

### 2.7 Status application, multi-hit, pierce, spread

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `statusApplications` | `{ kind, chance, magnitudeOverride?, durationS?, stacks? }[]` | — | `[]` | `chance` rolled from `STREAM_COMBAT` (R-8) |
| `multiHitTicks` | integer | count | `1` | `>1` spaces instances by `multiHitIntervalS` (R-5.12) |
| `multiHitIntervalS` | number | s | `0` | R-5.12 |
| `piercing` | integer | count | `0` | `pierceRemaining` init; one hit per unit (R-5.11, R-18.1) |
| `projectileCount` | integer | count | `1` | fan angles by `SPREAD_PER_EXTRA_PROJECTILE_DEG` (R-5.10) |
| `spreadJitterDeg` | number | deg | `SPREAD_JITTER_DEG` | drawn from `STREAM_COMBAT` (R-5.10) |
| `bounceCount` | integer | count | `0` | projectile retarget to nearest unhit enemy on hit `[DEFAULT]`; MVP uses 0 unless authored |

### 2.8 Summon

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `summon` | `SummonDef?` | — | `null` | present iff `deliveryKind="summon"` |
| `summon.summonEnemyDefId` | string | — | required | the enemy record the summon instantiates |
| `summon.count` | integer | count | `1` | capped globally by `SUMMON_MAX_ACTIVE` (R-5.16) |
| `summon.lifetimeS` | number | s | required | summon despawns at zero |
| `summon.replacesOldest` | boolean | — | `true` | R-5.16 |

### 2.9 Upgrade track and evolution participation

| Field | Type | Unit | Default | Notes |
|---|---|---|---|---|
| `levelDescriptions` | `{ level: 1..6, effectText: string }[]` | — | `[]` | UI copy per level (08-ui-ux) |
| `upgradeTrack` | `UpgradeTrackEntry[]` | — | required | the per-level delta table (§6); level 1 is the base |
| `levelMax` | integer | level | `ABILITY_LEVEL_MAX` (evolved: `ABILITY_LEVEL_MAX_EVOLVED`) | cap (R-10.8, R-10.12) |
| `evolutionIngredientOf` | string[] | — | `[]` | ids of evolutions this ability can feed (derived at load; §9) |
| `isUltimate` | boolean | — | `false` | ultimates occupy the single ultimate slot (R-5.1) |

`UpgradeTrackEntry` (the authoring unit for §6):

```ts
interface UpgradeTrackEntry {
  level: number;              // 2..levelMax (level 1 = base fields above)
  baseDamageMult?: number;    // multiplies baseDamage
  attackIntervalMult?: number;// multiplies trigger cadence (shorter = faster)
  cooldownMult?: number;
  rangeAdd?: number;          // metres
  radiusAdd?: number;         // metres
  projectileCountAdd?: number;
  piercingAdd?: number;
  multiHitTicksAdd?: number;
  critChanceAdd?: number;     // fraction
  statusChanceAdd?: number;   // per statusApplication index, parallel array
  effectText: string;         // card copy for this level
}
```

Everything absent from a track entry is **unchanged** at that level. The track is declarative, additive-within-a-field, and never rewrites the base record.

---

## 3. MVP ability catalogue

Eight standard abilities are authored (init brief §20.1). Three of them are the creatures' **starting abilities** (one per creature, occupying slot 1 and unremovable, R-5.1/R-5.2); the other five enter the pool as `NewAbility` upgrades. Each creature additionally owns one **ultimate** (R-5.15). Element names follow the rulebook scheme (R-6.5). All records below are examples that validate against §2 and fill the MVP floor.

### 3.1 The eight standard abilities

**1. `cinder_bolt` — Emberling starting ability.** *Fire · projectile · interval.*
```
trigger: "interval", attackIntervalS: 1.10
targetStrategy: "nearest", targetFilter: "enemy", range: 16
deliveryKind: "projectile", motion: "straight", projectileSpeed: 14
baseDamage: 12, element: "Fire", critEligible: true
statusApplications: [{ kind: "Burn", chance: 0.35 }]
projectileCount: 1, piercing: 0, multiHitTicks: 1
synergyTags: ["element:fire", "dot"]
upgradeTrack: L2 dmg×1.20 · L3 +Burn chance · L4 projectileCount+1 · L5 dmg×1.35
```

**2. `tide_lance` — Aquafin starting ability.** *Water · projectile · interval.*
```
trigger: "interval", attackIntervalS: 1.25
targetStrategy: "lowest_health", range: 15
deliveryKind: "projectile", motion: "straight", projectileSpeed: 12
baseDamage: 10, element: "Water"
statusApplications: [{ kind: "Slow", chance: 0.40, magnitudeOverride: 0.30 }]
piercing: 2                    // pierceRemaining init (R-5.11)
synergyTags: ["multiElement", "sustain"]   // R-10.13 members only; element stays "Water" (R-6.5/R-6.6)
upgradeTrack: L2 dmg×1.20 · L3 piercing+1 · L4 Slow chance · L5 dmg×1.35
```

**3. `bramble_sweep` — Thornback starting ability.** *Physical · melee · interval.*
```
trigger: "interval", attackIntervalS: 1.40
targetStrategy: "directional", aimInherit: true, range: 2.6
shape: "arc", angleDeg: 70
deliveryKind: "melee_arc"
baseDamage: 18, element: "Physical"
knockback: 6.0, stunChance: 0.25   // stun per R-8.9
synergyTags: ["area", "sustain"]
upgradeTrack: L2 dmg×1.25 · L3 angleDeg+15 · L4 knockback+2 · L5 dmg×1.40
```

**4. `flame_nova` — pool ability (area).** *Fire · aoe · cooldown.*
```
trigger: "cooldown", cooldownS: 6.0
targetStrategy: "self_centered", range: 0
shape: "circle", radiusM: 6.0
deliveryKind: "aoe_burst"
baseDamage: 26, element: "Fire", multiHitTicks: 1
statusApplications: [{ kind: "Burn", chance: 0.60 }]
synergyTags: ["element:fire", "area", "dot"]
upgradeTrack: L2 dmg×1.20 · L3 radius+1.0 · L4 cooldown×0.85 · L5 dmg×1.35
```

**5. `frost_shard` — pool ability (control).** *Water · projectile · interval.*
```
trigger: "interval", attackIntervalS: 1.60
targetStrategy: "nearest", range: 15
deliveryKind: "projectile", motion: "homing", homingTurnRateRadPerS: 3.5, projectileSpeed: 11
baseDamage: 15, element: "Water"
statusApplications: [{ kind: "Freeze", chance: 0.20 }]   // R-8.6 immunity applies
synergyTags: ["multiElement", "sustain"]   // R-10.13 members only; element stays "Water" (R-6.5/R-6.6)
upgradeTrack: L2 dmg×1.20 · L3 Freeze chance · L4 homingTurnRate+1.0 · L5 dmg×1.35
```

**6. `voltaic_arc` — pool ability (chain / multi-element).** *Lightning · aoe/chain · interval.*
```
trigger: "interval", attackIntervalS: 1.80
targetStrategy: "nearest", range: 13
deliveryKind: "chain", chainCount: 3, chainRangeM: 5.0
baseDamage: 13, element: "Lightning"
statusApplications: [{ kind: "Shock", chance: 0.50 }]     // R-8.3 arc on apply
synergyTags: ["multiElement", "dot"]
upgradeTrack: L2 dmg×1.20 · L3 chainCount+1 · L4 chainRangeM+1.5 · L5 dmg×1.35
```

**7. `stone_eruption` — pool ability (ground area).** *Earth · aoe · cooldown.*
```
trigger: "cooldown", cooldownS: 7.0
targetStrategy: "ground_targeted", range: 14
shape: "circle", radiusM: 3.5
deliveryKind: "ground_zone", areaDurationS: 3.0, areaTickIntervalS: 0.5
baseDamagePerTick: 7, element: "Earth"
statusApplications: [{ kind: "Slow", chance: 0.30 }]
synergyTags: ["area", "dot"]
upgradeTrack: L2 tick dmg×1.20 · L3 radius+0.75 · L4 areaDurationS+1.0 · L5 tick dmg×1.35
```

**8. `umbral_darts` — pool ability (spread / multi-element).** *Shadow · projectile · interval.*
```
trigger: "interval", attackIntervalS: 1.50
targetStrategy: "random_valid", range: 14
deliveryKind: "projectile", motion: "straight", projectileSpeed: 18
baseDamage: 9, element: "Shadow"
projectileCount: 3            // fan per R-5.10
synergyTags: ["multiElement", "crit"]
upgradeTrack: L2 dmg×1.15 · L3 projectileCount+1 · L4 critChance+0.05 · L5 dmg×1.35
```

### 3.2 The three ultimates

| id | creature | element | delivery | shape | behaviour override (satisfies R-10.12 "not just damage") |
|---|---|---|---|---|---|
| `pyre_cataclysm` | `emberling` | Fire | `aoe_burst` | circle r=10, `multiHitTicks=3` | 3 spaced Fire waves, each applies Burn; boss CC immunity per R-12.10 declared |
| `bulwark_tide` | `aquafin` | Water | `aura` | sphere r=5, `areaDurationS=4` | self defensive state: grants shield + slow aura around player for 4 s |
| `verdant_maw` | `thornback` | Earth | `summon` | — | summons a guardian entity that taunts and cleaves for its lifetime |

All three use `trigger:"manual"`, `ultimateCooldownS` (R-5.15 reference value), are blocked while `FROZEN`/`STUNNED`/in `BOSS_INTRO`/`LEVEL_UP`/`PAUSED` (R-5.15), and occupy the single ultimate slot (R-5.1). Their effects are content; §1 keeps them data-only.

---

## 4. Behaviour registry

The registry is what makes a new behaviour an **additive change** (charter §2.4, R-10.14). It is a table of `kind → factory(ctx)`. Nothing outside the registry may branch on a content kind.

### 4.1 The registry key set in the MVP

| `deliveryKind` | Factory produces | Resolves as |
|---|---|---|
| `projectile` | projectile emission (straight / homing / ballistic via `motion`) | spawns projectile entities that steer and collide per R-5.8–R-5.11 |
| `melee_arc` | instantaneous cone/arc sweep at origin | one damage instance per swept unit, ascending id (R-5.6, R-5.12) |
| `aoe_burst` | instantaneous AoE at origin / ground point | one instance per intersecting unit (R-5.13) |
| `aura` | persistent self-centered zone for `areaDurationS` | zone ticks on `areaTickIntervalS` (R-5.13) |
| `ground_zone` | persistent zone at the ground-targeted point | zone ticks on `areaTickIntervalS` |
| `chain` | chained instant hits across nearest neighbours | `chainCount` jumps within `chainRangeM`, ascending id |
| `summon` | instantiates summon entity (R-5.16) | summon owns its own ability instance |

These seven keys are the complete MVP set. A future behaviour adds a row + a file; it never edits the systems.

### 4.2 Factory context

Every factory is called once per `AbilityInstance` creation and returns a `Behavior`:

```ts
interface BehaviorFactoryCtx {
  def: AbilityDef;                       // the immutable content record (L1)
  instance: AbilityInstance;             // the live runtime state (§5)
  world: World;                          // read/write handles, component stores
  spatial: SpatialHash;                  // R-2.10 broad phase
  rng: { combat: Rng; sim: Rng };        // named streams only (R-16.1/16.2)
  content: ContentRegistry;              // read-only content snapshot
  tick: number;                          // current tick (no wall clock, R-16.3)
}
type BehaviorFactory = (ctx: BehaviorFactoryCtx) => Behavior;
```

### 4.3 Behaviour interface and per-tick contract

```ts
interface Behavior {
  /** True when the trigger condition is met this tick:
   *  interval → attackIntervalTicks elapsed AND a valid target exists;
   *  cooldown → cooldownTicks elapsed AND a valid target exists;
   *  manual   → caller passes fire=true.                     (R-5.3, R-5.15) */
  isReady(s: SimState): boolean;

  /** Called at most once per tick when isReady() is true.
   *  Emits entities/damage instances; must NOT recurse (R-18.6).
   *  Returns the ticks to set on the instance cooldown anchor. */
  fire(s: SimState, target: TargetSelection | null): number;

  /** Advance any internal state (projectile steers itself; zones tick).
   *  Called every tick the AbilitySystem runs, ready or not (R-14.3). */
  tick(s: SimState): void;

  /** Optional: released on evolution/despawn so pooled resources return. */
  teardown?(s: SimState): void;
}
```

Contract rules (each enforced by a unit test):
1. `fire()` resolves **at most one** damage instance cluster per call; queued follow-ups (on-kill chains) go to the next tick (R-18.6).
2. Area ticks resolve in ascending target id; projectile hits in ascending id; fan emission in ascending projectile index (R-2.11, R-5.10, R-5.12).
3. No behaviour calls another behaviour directly — cross-behaviour effects are **events** (charter §2.4), consumed by `AbilitySystem` on the next tick.
4. A behaviour never reads wall clock or `Math.random`; every random draw names a stream (R-16.3).

### 4.4 The no-switch rule

**No module outside `sim/abilities/behaviors/registry.ts` may write a `switch`/`if` chain on `deliveryKind`, `category`, or any other content-kind string** (charter §2.4, R-10.14). `AbilitySystem` looks up `BEHAVIOR_REGISTRY[def.deliveryKind]` once and calls the interface. A content `kind` string that appears outside the registry is caught by the architecture test (`14-testing.md`) and by a lint rule. This is the enforcement that keeps §1's "data-only change" promise true.

### 4.5 Recipe: adding a new behaviour

| Step | File | Changes |
|---|---|---|
| 1 | `sim/abilities/behaviors/<kind>.ts` | **new** — implement `BehaviorFactory` |
| 2 | `sim/abilities/behaviors/registry.ts` | **one line** — import + register |
| 3 | content data | **new/changed** — abilities referencing the new kind |
| — | `AbilitySystem`, `UpgradeSystem`, any existing ability | **unchanged** |

If step 3 (or any existing file) must change for a new ability, the design is wrong. Adding an *ability* that reuses a kind touches **only** content (steps 3). Adding a *kind* touches steps 1–2.

---

## 5. Runtime ability instance

### 5.1 Where it lives

An ability instance is a component on the **player entity** (and on summon entities, which each own their own instance, R-5.16). Instances live in the sim's component store keyed by player/summon handle. They are *runtime* state (L2); the `AbilityDef` they were built from is *content* (L1) and is never mutated.

### 5.2 Component shape

```ts
interface AbilityInstance {
  defId: string;              // -> AbilityDef in the content snapshot
  slotIndex: number;          // 0 = starting (unremovable), 1..3 = active, -1 = passive slot,
                              // -2 = ultimate slot. (R-5.1)
  level: number;              // 1..levelMax (R-10.8)
  cooldownRemainingTicks: number; // counts down only while RUN_ACTIVE/BOSS_INTRO (R-5.17, R-14.3)
  intervalAnchorTick: number; // tick of last fire, for interval triggers (R-5.3)
  evolved: boolean;           // set on evolution; unlocks level max (R-10.12)
  evolutionOverrides: Partial<AbilityDef> | null; // behaviour deltas from EvolutionDef
  modifiers: BehaviorModifiers;                      // accumulated in-run deltas (§6)
  behavior: Behavior;         // the live factory product (not serialised to save)
  appliedUpgradeCounts: Record<string, number>;      // per-run applied guard (R-10.11)
  hitSet?: never;             // per-projectile hit-sets live on projectile entities, not here (R-18.1)
}
interface BehaviorModifiers {     // the resolved sum of all in-run sources, computed on apply (R-10.7)
  baseDamageAdd: number;
  baseDamageMult: number;         // folded into the attacker multiplicative pool (R-6.2)
  attackIntervalMult: number;
  cooldownMult: number;
  rangeAdd: number;
  radiusAdd: number;
  projectileCountAdd: number;
  piercingAdd: number;
  multiHitTicksAdd: number;
  critChanceAdd: number;
  statusChanceAdd: number[];
}
```

`behavior`, `hitSet` and any pooled handles are **not** hashed/saved; everything else (`defId`, `slotIndex`, `level`, `evolved`, `modifiers`, anchors) is deterministic run state and is included in the replay hash (R-16.5).

### 5.3 Creation

- **At run start.** For the chosen creature: one instance for its starting ability (slot 0, level 1), one for its ultimate (slot −2, level 1), both with cooldowns ready (R-5.2, R-5.17). The creature's passive trait is an always-on passive instance (slot −1) sourced from the creature record (R-15.8).
- **On level-up / `NewAbility` apply.** A new instance is constructed from the drawn `AbilityDef` at **level 1**, filling the **lowest free active (`slotIndex` 1..3) or passive slot** (R-10.9). Slot assignment is by ascending free index — deterministic, no RNG.
- **On evolution apply.** Ingredient instances are torn down (their `behavior.teardown()` returns pooled resources) and the output instance is constructed at `evolutionDef.outputStartLevel` in the lowest freed slot, `evolved=true` (R-10.12, §9).

Creation order is exactly: construct → assign slot → build modifiers → resolve `Behavior` via registry (an internal creation step, not a catalogued event; the new instance is published to consumers through the UI projection, `02-simulation.md` §9.2). All in the same tick, before the next damage resolution (R-10.7).

---

## 6. Ability leveling and the upgrade track

### 6.1 Declaration

An ability declares progression through `upgradeTrack` (§2.9): an array of `UpgradeTrackEntry`, one per level `2..levelMax`. Level 1 is the base record. Levels are cumulative — a value present at level 3 persists into level 4 unless a later entry restates it. What scales and what does not:

| Scales with level | Does not scale with level |
|---|---|
| `baseDamage`, cadence multipliers (`attackIntervalS`/`cooldownS`), `range`, `radiusM`, `projectileCount`, `piercing`, `multiHitTicks`, `critChanceBonus`, status `chance` | `trigger` kind, `targetStrategy`, `element`, `deliveryKind`, `synergyTags`, `id` |

Behaviour-changing level deltas (e.g. `projectileCount +1`, `multiHitTicks +1`) are legal because they are **authored per level in the track**, not switched on a kind at runtime — the behaviour reads `modifiers`, whose field set is fixed (§4.3). A track entry that would need a new *kind* is a content bug, not a system change.

### 6.2 Level cap

`levelMax` defaults to `ABILITY_LEVEL_MAX`; an evolved ability uses `ABILITY_LEVEL_MAX_EVOLVED` (R-10.8, R-10.12). At cap the ability's `AbilityUpgrade` offer becomes ineligible (R-10.6) — the generator falls to the next eligible upgrade.

### 6.3 Applying a level

Leveling an owned ability is an `AbilityUpgrade` (category, R-10.1). On apply (R-10.7, R-10.11):

1. `instance.level += 1`.
2. Recompute `instance.modifiers` = sum of base (level 1) + every track entry up to the new level + any passive/upgrade/evolution contributions.
3. Recompute derived player stats (damage pools, crit, DR, max health, speed) **before** the next damage resolution (R-10.6/R-10.7).
4. If the new level completes an evolution recipe, mark the recipe armed (§9) and let the evolution `Special` offer enter the pool on the *next* generation.
5. Emit `UpgradeApplied { upgradeId, abilityId, newLevel }`.

### 6.4 Ability-upgrade offer generation

An `AbilityUpgrade` offer for ability `A` is generated when `A` is owned, `A.level < A.levelMax`, and (per R-10.6) category prerequisites hold. The offered card's "new level" is `A.level + 1`; the "actual effect" copy is `A.upgradeTrack[A.level]` `effectText` verbatim (08-ui-ux). One `AbilityUpgrade` upgrade record per (ability, level) delta is **not** how this is authored — instead one generic per-ability upgrade record parameterised by `AbilityUpgradeEffect { abilityId }` is drawn, and the level is read at apply time. This keeps the catalogue to eight ability-upgrade records (one per standard ability), not 5×8.

---

## 7. Upgrade model and catalogue structure

### 7.1 Upgrade definition shape

```ts
interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  iconId: string;
  category: "NewAbility" | "AbilityUpgrade" | "Attribute" | "Passive" | "Special"; // R-10.1
  rarity: "Common" | "Rare" | "Epic" | "Legendary";                                 // R-10.2
  maxLevel: number;                 // R-10.8 caps apply by category
  compatibleTags: string[];         // characterCompatibility (R-10.6); ["any"] = all creatures
  synergyTags: string[];            // §10; weights the offer, never gates it (R-10.13)
  prerequisites: Prerequisite[];    // R-10.10
  excludes: string[];               // ids that cannot coexist with this one (§7.5)
  uniquePerRun: boolean;            // if true, offered at most once per run (§7.5)
  effects: UpgradeEffect[];         // one or more effect records (§7.3)
  fallback: boolean;                // true for R-9.11 fallback pool members only
}
interface Prerequisite {            // R-10.10
  kind: "abilityOwned" | "abilityLevel" | "upgradeCount" | "playerLevel";
  ref: string;                      // abilityId / upgradeId
  value: number;
}
```

### 7.2 The five categories and how each applies

| Category | Slot accounting (R-10.9) | Effect target | Applied by |
|---|---|---|---|
| `NewAbility` | consumes one active slot; skipped if `SLOTS_ACTIVE_MAX` full | creates an `AbilityInstance` (§5.3) | `UpgradeSystem` |
| `AbilityUpgrade` | none — upgrades an owned instance | bumps `instance.level` (§6.3) | `UpgradeSystem` |
| `Attribute` | none | mutates a core stat pool (R-6.2) | `UpgradeSystem` |
| `Passive` | consumes one passive slot; skipped if `SLOTS_PASSIVE_MAX` full | creates an always-on passive instance | `UpgradeSystem` |
| `Special` | none (evolutions free slots net, R-10.12) | runs a recipe (§9) or grants a trigger/flag | `UpgradeSystem` / evolution resolver |

### 7.3 Effect encoding

An `UpgradeEffect` is a tagged union. The set below is the **complete** expressive surface for the MVP; a new effect kind is a new union member handled by one `applyEffect` switch in `UpgradeSystem` (effects are small and closed, unlike content kinds — this switch is allowed because it branches on *system semantics*, not on a content `kind`).

```ts
type UpgradeEffect =
  | { kind: "statModifier"; stat: StatKey; mode: "flat" | "pct"; value: number }
  | { kind: "abilityUpgrade"; abilityId: string }            // level +1 (implicit level read)
  | { kind: "grantAbility"; abilityId: string }              // NewAbility
  | { kind: "grantPassive"; passiveId: string }
  | { kind: "behaviourOverride"; abilityId: string; patch: Partial<AbilityDef> } // §10.12 evolution output
  | { kind: "grantTrigger"; on: "onHit" | "onKill" | "onDamaged" | "onLevelUp"; effect: TriggerEffect }
  | { kind: "evolution"; evolutionId: string };              // resolved by §9
```

| Effect | Canonical use | Rule |
|---|---|---|
| `statModifier` | attribute + passive + permanent-upgrade contributions | feeds the attacker flat pool / multiplicative pool (R-6.2) |
| `abilityUpgrade` | the generic ability-upgrade record (§6.4) | R-10.9 (no slot cost) |
| `grantAbility` | `NewAbility` upgrades | R-10.9 slot check |
| `grantPassive` | `Passive` upgrades | R-10.9 passive slot check |
| `behaviourOverride` | evolution output deltas | R-10.12 "not just damage" |
| `grantTrigger` | on-hit burns, on-kill chains, on-damaged shields | R-5.14 ordering; queued next tick |
| `evolution` | `Special` evolution entries | §9, R-10.12 |

### 7.4 Slot manager

```
AbilitySlotManager {
  active:  (AbilityInstance | null)[SLOTS_ACTIVE_MAX]   // index 0 = creature starting ability (locked)
  passive: (AbilityInstance | null)[SLOTS_PASSIVE_MAX]
  ultimate: AbilityInstance                              // always the creature ultimate (R-5.1)
  freeActiveSlot(): number | null   // lowest null index ≥ 1, or null
  freePassiveSlot(): number | null
  occupy(category, instance): void  // R-10.9
}
```

**When slots are full** (R-5.1, R-10.9): a `NewAbility` draw is **ineligible and skipped — never offered**. The generator may instead surface `AbilityUpgrade` offers for owned abilities. `Passive` offers behave identically against `SLOTS_PASSIVE_MAX`. There is no swap UI in the MVP (R-10.9).

### 7.5 Prerequisites, exclusions, uniqueness

- **Prerequisites** (R-10.10): all must hold. `abilityOwned`/`abilityLevel` read the slot manager; `upgradeCount(ref,value)` reads the per-run applied-count map; `playerLevel` reads the run level (R-9.x).
- **Exclusions** `excludes[]`: an upgrade is ineligible if any id in `excludes` is already owned/applied this run. `[DEFAULT]` — used for mutually exclusive evolutions of the same base ability and for redundant Specials.
- **Per-run uniqueness** `uniquePerRun: true`: once applied, the upgrade is removed from eligibility for the whole run (not per screen). Evolution `Special` records and summon passives are `uniquePerRun`.

### 7.6 MVP catalogue checklist (implementation acceptance)

The implementation phase is complete for §7 when **every** row below exists as a validated record and passes its eligibility test.

**Abilities — 8 standard + 3 ultimates (init brief §20.1)**
- [ ] `cinder_bolt` (Emberling starting, Fire projectile)
- [ ] `tide_lance` (Aquafin starting, Water projectile, pierce)
- [ ] `bramble_sweep` (Thornback starting, Physical melee arc)
- [ ] `flame_nova` (Fire self-AoE)
- [ ] `frost_shard` (Water homing projectile, Freeze)
- [ ] `voltaic_arc` (Lightning chain, Shock)
- [ ] `stone_eruption` (Earth ground zone)
- [ ] `umbral_darts` (Shadow spread projectiles)
- [ ] `pyre_cataclysm` (Emberling ultimate)
- [ ] `bulwark_tide` (Aquafin ultimate)
- [ ] `verdant_maw` (Thornback ultimate)

**Passives — 5 (init brief §20.1)**
- [ ] `flame_core` (Fire / DoT — burn-on-hit, fire damage%)
- [ ] `keen_edge` (crit chance + crit multiplier)
- [ ] `swift_stride` (mobility — move speed%, dash recharge%)
- [ ] `stone_skin` (sustain — DR flat, HP regen)
- [ ] `broodroot` (summoner — periodic summon, `summon` tag)

**Other required records**
- [ ] One `AbilityUpgrade` record per standard/starting ability (parameterised, §6.4) — 8 records
- [ ] Attribute upgrades for the five base stats (damage, maxHP, moveSpeed, crit, area) — `ATTRIBUTE_LEVEL_MAX` cap (R-10.8)
- [ ] ≥ 1 `Special` evolution entry (§9)
- [ ] Fallback pool (`fallback_heal`, `fallback_essence`) — R-9.11
- [ ] Creature records binding starting ability + ultimate + passive trait for `emberling`, `aquafin`, `thornback` (R-15.8)

The catalogue must support all eight build archetypes of §11.

---

## 8. Rarity and offer generation

### 8.1 Rarity tier table

Tiers and their base drop weights, adjusted by player level `L`, are fixed by the rulebook (R-10.3); the `fortune` multiplier on non-common tiers is R-10.4. This document consumes them and adds nothing numeric. The effective weight of tier `t`:

```
w_raw(Common)    = w_c
w_raw(t≠Common)  = (w_t + levelTerm_t × L) × (1 + FORTUNE_WEIGHT_COEF × fortune)
w_raw(t)         = max(0, w_raw(t))                 // clamp ≥ 0, R-10.4
p(t)             = w_raw(t) / Σ_t w_raw(t)          // normalised
```

| Tier | Base weight | Level term | Fortune-applied |
|---|---|---|---|
| Common | `w_c` (R-10.3) | constant | no (R-10.4) |
| Rare | `w_r` (R-10.3) | + per R-10.3 | yes |
| Epic | `w_e` (R-10.3) | + per R-10.3 | yes |
| Legendary | `w_l` (R-10.3) | + per R-10.3 | yes |

### 8.2 The offer generation algorithm

Written as a **pure function** so it is directly unit-testable and replay-deterministic. Signature:

```ts
function generateOffers(
  input: OfferInput,          // immutable: player build, level, run applied-counts, flags
  rng: ChoiceRng,             // a *copy* of the run's STREAM_CHOICE state
  content: ContentRegistry,   // read-only
): OfferResult;               // { offers, streamAfter, shortfallFilled }
```

`generateOffers` draws **only** from `STREAM_CHOICE` and touches no other stream (R-16.1/16.2). Steps, in order:

1. **Build the eligible pool.** For each `UpgradeDef` in the catalogue, evaluate `isEligible(input)` = the conjunction of R-10.6 predicates: prerequisites (R-10.10) · `requiredAbility` owned at `≥ level` · slot category free *or* upgrade-to-owned · not at level cap (R-10.8) · not banished (R-9.10) · `characterCompatible` (`compatibleTags ∩ creature.tags ≠ ∅` or `["any"]`) · not excluded (§7.5) · not applied-if-`uniquePerRun` · not already offered this screen (R-9.9).
2. **Apply synergy weighting (before normalisation).** For each eligible upgrade, if any of its `synergyTags` intersects the multiset of tags already present on the player's owned abilities/upgrades, multiply its **within-tier weight** by `SYNERGY_WEIGHT_MULT` (R-10.13). Implemented as a per-upgrade weight scalar `s(u) ∈ {1, SYNERGY_WEIGHT_MULT}`, applied in step 4c — **not** to the tier probability `p(t)`, which `R-10.4` already governs through fortune. *(Amended M3: the phrase "tier weight contribution" previously read as a second, tier-level multiplication, which would have weighted a synergy-tagged upgrade twice — once in `p(t)` and once in the within-tier draw. Step 2 defines `s(u)`; step 4c consumes it. Raised by an independent reviewer, who demonstrated a card divergence at `u = 0.96`.)*
3. **Partition by tier.** Group eligible upgrades by `rarity`. Compute tier probability vector `p(t)` per §8.1 over **tiers that have ≥1 eligible member** (empty tiers drop out and the rest renormalise).
4. **Draw `CHOICE_COUNT` times without replacement** (R-9.8, R-10.5): for draw `i`:
   a. draw `u ∈ [0,1)` from `STREAM_CHOICE`;
   b. walk tiers in **ascending tier order** (Common→Rare→Epic→Legendary) accumulating `p(t)` until cumulative ≥ `u` (a tier with zero eligible members is skipped and contributes 0 width);
   c. within the chosen tier, build its eligible members sorted by ascending `upgradeDefId`, weight each by `s(u)` (default 1), draw uniformly over that sub-vector using the **next** `STREAM_CHOICE` value on the weighted walk in ascending id order (R-10.5, R-16.4);
   d. **remove** the drawn upgrade from the pool and from its tier; if its tier is now empty, recompute the normalised `p(t)` over remaining tiers.
   Ties in weight are broken by ascending `upgradeDefId` (R-9.9).
5. **Degenerate case — fewer valid offers than `CHOICE_COUNT`** (R-9.11). If the eligible pool is exhausted before `CHOICE_COUNT` draws, fill the shortfall from the **fallback pool** in strict order: (1) any `Attribute` upgrade not at `ATTRIBUTE_LEVEL_MAX`, drawn by the same weight walk; (2) else `fallback_heal`; (3) else `fallback_essence`. `fallback_essence` has no cap and no eligibility constraint, so a shortfall is always fillable to exactly `CHOICE_COUNT`. Each fill consumes one `STREAM_CHOICE` draw in the same manner.
6. **Order the result.** Candidate order in the output is **ascending drawn index** (R-9.9) — the UI renders in list order; the sim does not re-sort.
7. **Return `streamAfter`** — the advanced `STREAM_CHOICE` state — so the caller writes it back to the run stream. This makes the whole screen reproducible from `(runSeed, input, drawsSoFar)`. *(Amended M3: the implementation **advances the live `sim.world.rng.STREAM_CHOICE` in place** and `OfferResult` carries no `streamAfter` field, so this step describes a contract the code does not honour. The observable result is equivalent today — the advance **is** folded by `R-16.5`, verified with a same-seed level-up-vs-not control — so this is a doc-vs-reality divergence, not a determinism defect. **It is owed, not cancelled:** the copy-and-return shape is what makes a *reroll* able to discard a draw, so whichever milestone lands `R-9.10`'s reroll must restore either the field or this step's wording. Raised by an independent reviewer, M3 round 2.)*

### 8.3 Rerolls and banishes

- **Reroll** (R-9.10): decrement `rerolls`; call `generateOffers` again with `drawnThisScreen = []` (a reroll is a **fresh draw**, nothing excluded) and the current stream state; the previous candidates are discarded.
- **Banish** (R-9.10): permanently add the chosen id to `input.banished`; it is excluded from all future screens this run via step 1's banished predicate.
- **Skip** (R-9.10): banks `SKIP_REFUND_XP` (no refund) and grants `SKIP_ESSENCE`; no upgrade applied. Reroll/banish counts are per-run.
- **Reroll with empty pool** (R-18.20): if eligibility is empty, refund the reroll and fall through to R-9.11.

### 8.4 Determinism of the screen

`(runSeed, playerBuild, level, appliedCounts, banished, rerollsUsed, drawsWithinScreen)` fully determines the offered set and its order. Two runs with the same tape offer the same cards on the same screen. This is asserted by the offer-generation unit tests in `14-testing.md`.

---

## 9. Evolution system

### 9.1 Recipe shape

An evolution is a `Special` upgrade carrying a recipe (R-10.12). It is declared **as data**, one `EvolutionDef` record per entry:

```ts
interface EvolutionDef {
  id: string;
  name: string;
  description: string;
  iconId: string;
  rarity: "Epic" | "Legendary";        // evolutions are authored Epic+ [DEFAULT]
  recipe: {
    outputAbilityDefId: string;
    ingredients: { abilityDefId: string; minLevel: number }[];
    requiredPassives: string[];        // passiveDefId[] owned at ≥ 1
  };
  outputStartLevel: number;            // default 1 (R-10.12)
  overrides: Partial<AbilityDef>;      // behaviour deltas — must be non-empty (R-10.12)
  priority: number;                    // tie-break when several resolve (§9.4)
}
```

`outputAbilityDefId` must reference an ability that either already exists or is an evolution-exclusive output; its `deliveryKind` must be a registered key (§4). The schema validator (`11-content-schemas.md`) **rejects** an evolution whose `overrides` is empty or contains only numeric-damage fields — enforcing R-10.12's "meaningfully alters behavior, targeting, area, status effects, or visuals" rule.

**Ownership (binding — added 2026-10-30, G1).** This section **owns** the `EvolutionDef` record shape. `11-content-schemas.md` §5.5 is the *consumer*: it fixes the wire format, the JSON-Schema and the validator, and it conforms to the field names and types below. Where `11` and this section disagree on a field of `EvolutionDef`, **this section wins** and `11` is corrected (`AGENTS.md` §1). The defect this note closes: `11` §5.5 landed a record that renamed or dropped four fields of the shape above, so a build satisfying one failed the other's worked example.

**The four `11`-invented names are rejected — do not author them.** `11` §5.5 introduced `ingredientAbilityIds`, `output.baseAbilityId`, `output.outputPatch` and `output.newName`/`output.newIconId`. None is required: `ingredients[]` already carries every ingredient with its per-ingredient `minLevel` (`ingredientAbilityIds: string[]` cannot express `minLevel` at all, so it is strictly *less* expressive than what R-10.12 requires); `outputAbilityDefId` already names the output; and `overrides` already carries the behavioural deltas. Adding a second name for the same concept is the duplicate-field defect `AGENTS.md` §1 forbids, and it splits the recipe's authority in two. `11` conforms to the names above.

### 9.2 Matching against the current build

A recipe is **armed** iff: every `ingredients[i].abilityDefId` is owned at `level ≥ minLevel`, and every `requiredPassives[j]` is owned at level ≥ 1. Arming is recomputed on every stats recompute (§6.3 step 4) and after every apply. Armed evolutions become eligible `Special` offers through the R-10.6 predicate path (their prerequisites are the recipe itself). Nothing about evolution is special-cased in the offer algorithm beyond being eligible.

### 9.3 Applying an evolution

On apply (R-10.12), atomically in one tick:

1. **Consume** every ingredient instance; free their slot indices.
2. **Construct** the output instance at `recipe.outputStartLevel` in the **lowest freed slot**, `evolved = true`.
3. **Apply overrides** from `EvolutionDef.overrides` into `instance.evolutionOverrides`, merged over the base def; `evolved=true` lifts the cap to `ABILITY_LEVEL_MAX_EVOLVED` (R-10.12).
4. **Cooldown reset.** The output's cooldown/interval anchor is reset to ready (R-5.17: cooldowns reset to ready on evolution).
5. Emit `AbilityEvolved { outputId, consumed[] }` (drives the reveal VFX/audio, 09-presentation).
6. Net slot usage **strictly decreases by (ingredients − 1)** (R-10.12), so an evolution can never exceed `SLOTS_ACTIVE_MAX`.
7. Recompute derived stats; re-arm recipes (an output may itself be an ingredient of a later evolution).

### 9.4 Resolution order when several recipes arm on the same level-up

Multiple recipes can become armed on one level-up. Deterministic order:

1. **Eligibility filter** — only recipes not blocked by `excludes` (§7.5) or `uniquePerRun` are considered.
2. Sort armed evolutions by **descending `priority`**, then by **ascending `EvolutionDef.id`** (stable, no RNG — R-16.4).
3. The **highest-priority armed evolution** is offered as a `Special` candidate and, if drawn and selected, applied first. On apply, **re-evaluate arming**: an evolution that lost an ingredient to a lower-priority recipe becomes ineligible and is dropped; the remaining set re-sorts.
4. If two recipes of equal priority and different ids are both still armed, they are both **offered** as separate `Special` cards (the player chooses); no automatic selection occurs. Only the drawn-selected one is applied; the other stays armed for the next screen.
5. No RNG is consumed by evolution resolution — it is pure function of `(build, recipes)`.

### 9.5 MVP evolution entry (concrete)

Exactly one evolution is required for the MVP (init brief §20.1 "basic ability evolution"); the rulebook fixes the recipe *shape* and one worked example (R-10.12). This document fills the MVP entry with original IP, mirroring that shape:

```ts
{
  id: "evo_inferno_maelstrom",
  name: "Inferno Maelstrom",
  rarity: "Legendary",
  recipe: {
    outputAbilityDefId: "inferno_maelstrom",
    ingredients: [{ abilityDefId: "cinder_bolt", minLevel: 5 }],
    requiredPassives: ["flame_core"],
  },
  outputStartLevel: 1,
  overrides: {
    // behaviour change, not a number tweak (R-10.12):
    deliveryKind: "aura",              // was projectile -> orbiting persistent fire storm
    shape: "circle", radiusM: 5.0,
    areaDurationS: 4.0, areaTickIntervalS: 0.5,
    statusApplications: [{ kind: "Burn", chance: 1.0 }],
    targetStrategy: "self_centered",
  },
  priority: 0,
}
```

This satisfies R-10.12's worked example pattern (`fireball + flame_core + fireball@5 → inferno_storm`): one ingredient ability at level 5, one required passive, an output that changes delivery/targeting/area/status. Additional recipes are content and deferred (§14).

### 9.5.1 The evolution-exclusive output `inferno_maelstrom` (added 2026-10-30, G4)

§9.5's `recipe.outputAbilityDefId` must resolve to an `AbilityDef` (`11` §5.5, `Must resolve`); no
document defined one, so the MVP evolution could not load (§9.6, `11` §5.5's open question). This
subsection authors that record. It is **not new scope**: the design already asserts the record
exists — §9.5 names it as the output, and `10` §3.1's directory tree declares `content/abilities/`
holds the `AbilityDef` records. What was missing was the record itself, not the decision to have
one.

**Category: an evolution-exclusive output ability** — neither one of §3.1's eight standard
abilities nor one of §3.2's three ultimates. It is not offered as a `NewAbility`; it exists only as
an evolution result (R-10.12 step 2). Its `isUltimate` is therefore `false` and it carries no
`trigger: "manual"`.

**How every field derives.** The recipe's `overrides` (§9.5) is a `Partial<AbilityDef>` that
`11` §5.5's `EvolutionDef` applies *over* a base def (§9.3 step 3 merges over the base), so the
output's full record is `cinder_bolt` (§3.1 #1, quoted verbatim in `11` §5.2's example) with the
five authored overrides applied. Nothing below is invented: each field is either the ingredient's
inherited value, one of §9.5's five overrides, or a field the schema defaults.

```ts
{
  id: "inferno_maelstrom", name: "Inferno Maelstrom",
  description: "A whirling storm of fire that follows you and scorches everything near it.",
  iconId: "ico_inferno_maelstrom",
  element: "Fire",                   // inherited from cinder_bolt (§3.1 #1); R-6.5's damage type
  category: "aoe",                   // overrides' deliveryKind="aura" is a persistent zone (§4.1)
  synergyTags: ["element:fire", "area", "dot"],   // R-10.13 members only (§10.1)
  rarity: "Legendary",               // matches its evolution (R-10.2); §9.5 rarity: "Legendary"

  trigger: "interval", attackIntervalS: 1.10,     // inherited from cinder_bolt (§3.1 #1)
  castTimeS: 0, charges: 1,

  targetStrategy: "self_centered",   // override (§9.5); origin = caster, no target id (R-5.6)
  targetFilter: "enemy", range: 5.0, // range = the aura radius below; R-5.6/R-5.7
  requireLineOfSight: false, aimInherit: false,

  shape: "circle", radiusM: 5.0,     // override (§9.5); circle radius on XZ (R-5.13)
  angleDeg: 45,                      // schema default DIRECTIONAL_CONE_DEG; unused by "circle"
  areaDurationS: 4.0, areaTickIntervalS: 0.5,     // override (§9.5); R-5.13 zone cadence

  deliveryKind: "aura",              // override (§9.5); §4.1's aura = persistent self-centered zone
  motion: "straight", homingTurnRateRadPerS: 0, ballistic: false,
  projectileSpeed: 0, lifetimeS: 0,  // aura delivery emits no projectile (R-5.9 is projectile-only)

  baseDamage: 0, baseDamagePerTick: 7,   // zone-tick input (`11` §5.2 [NEW]); mirrors
                                         // stone_eruption's per-tick shape (§3.1 #7)
  critEligible: true, critChanceBonus: 0, critMultOverride: null,
  damageScalingPerLevel: [1, 1, 1, 1, 1, 1],

  statusApplications: [{ kind: "Burn", chance: 1.0 }],   // override (§9.5); kind → StatusDef (R-8.3)
  multiHitTicks: 1, multiHitIntervalS: 0, piercing: 0, projectileCount: 1,
  spreadJitterDeg: 0, bounceCount: 0, knockback: 0, stunChance: 0, chainCount: 0, chainRangeM: 0,
  summon: null,
  levelDescriptions: [],
  upgradeTrack: [
    { level: 2, baseDamageMult: 1.20, effectText: "Inferno Maelstrom damage +20%." },
    { level: 3, radiusAdd: 1.0, effectText: "Storm radius +1.0 m." },
    { level: 4, baseDamageMult: 1.20, effectText: "Inferno Maelstrom damage +20%." },
    { level: 5, baseDamageMult: 1.35, effectText: "Inferno Maelstrom damage +35%." },
    { level: 6, radiusAdd: 1.0, effectText: "Storm radius +1.0 m." },
  ],
  levelMax: 6,                       // ABILITY_LEVEL_MAX_EVOLVED (R-10.12 step 3; R-10.8)
  evolutionIngredientOf: [],         // derived at load (§5.2); an output is nobody's ingredient
  isUltimate: false,                 // an evolution output, not an ultimate (§3.2, R-5.15)
}
```

**Field-by-field derivation, against §9.5's `overrides`.**

| Field | Source | Derivation |
|---|---|---|
| `deliveryKind: "aura"` | override | §9.5 `deliveryKind: "aura", // was projectile -> orbiting persistent fire storm`. Registered key per §4.1. |
| `shape: "circle"` | override | §9.5 `shape: "circle", radiusM: 5.0`. |
| `radiusM: 5.0` | override | same line. R-5.13's circle radius. |
| `areaDurationS: 4.0` | override | §9.5 `areaDurationS: 4.0, areaTickIntervalS: 0.5`. |
| `areaTickIntervalS: 0.5` | override | same line; also the schema default. |
| `statusApplications` | override | §9.5 `statusApplications: [{ kind: "Burn", chance: 1.0 }]` — guaranteed Burn; `kind` resolves to a `StatusDef` (`11` §5.2 `Must resolve`, R-8.3). |
| `targetStrategy: "self_centered"` | override | §9.5 `targetStrategy: "self_centered"`; R-5.6 strategy 7. |
| `range: 5.0` | derived | An aura is self-centered with no target search; `range` is a required field (`11` §5.2) and the only coherent value is the zone's own reach, so it equals `radiusM`. §3.2's `bulwark_tide` is the same delivery+shape. |
| `trigger`, `attackIntervalS`, `castTimeS`, `charges` | inherited | From `cinder_bolt` (§3.1 #1); §9.5 changes targeting/area/status, not cadence. |
| `element: "Fire"` | inherited | §3.1 #1; R-6.5/R-6.6. Consistent with §11B.5's Emberling row. |
| `category: "aoe"` | derived | `aura` is a persistent zone, which is `aoe` in the §2.1 taxonomy; §3.2's `bulwark_tide` (also `aura`) is rowed as an AoE-style self state. |
| `synergyTags` | derived | Must contain only R-10.13 members (§10.1). `element:fire` from the element, `dot` from Burn, `area` from the zone. |
| `rarity: "Legendary"` | inherited | §9.5 `rarity: "Legendary"` (R-10.2). |
| `levelMax: 6` | rule | R-10.12 step 3 — `evolved = true` unlocks `ABILITY_LEVEL_MAX_EVOLVED`; the value lives in `01` (R-10.8/R-10.12). |
| `upgradeTrack` levels 2–6 | derived | Required field (`11` §5.2). Levels 2–5 mirror `cinder_bolt`'s own track (§3.1 #1) as damage/radius deltas; level 6 exists because `levelMax` is 6 and `upgradeTrack[].level` must lie in `2..levelMax`. Magnitudes are content within the R-10.8 cap. |
| `baseDamagePerTick: 7`, `baseDamage: 0` | **rulebook gap — flagged** | No `R-*` ID fixes an evolution output's per-tick damage. See the gap note below. |
| `projectileSpeed: 0`, `lifetimeS: 0` | derived | `aura` spawns no projectile entity; R-5.9 governs projectiles only, so both are inert. Setting them avoids `11` §5.2's `projectileSpeed`-absent-while-`deliveryKind="projectile"` failure case. |

**Rulebook gap — the output's damage numbers have no ID.** `R-6.1` fixes the damage *pipeline* and
`R-5.13` fixes how zone ticks *resolve*, but no `R-*` ID fixes what an evolution-exclusive output's
`baseDamagePerTick` (or its per-level multipliers) must be. §3.1's eight standard abilities inline
their own damage as content, and `11` §5.2 treats damage as a per-record authored value, so this
record does the same — but the *evolution* case is worth stating because §9.5 gives the overrides
**no damage value at all**, and §9.3 step 3 merges the overrides over a base def. What supplies
`baseDamagePerTick` is therefore a design gap, not a formatting one: §9.5 named the output's
behaviour but never its damage. Flagged rather than silently resolved — the values above are
authored as content, consistent with §3.1, and are **not** proposed as a rulebook number.

### 9.6 M3 implementability of each recipe field (added 2026-10-30, G1)

Appended, not inserted (`AGENTS.md` §1). For every field of §9.1, the answer to "can the M3 build-system milestone (`15-roadmap.md` §M3) actually implement it?", checked against M3's deliverable `evolution resolution` and its exit gate `offer-generation reproducibility from (runSeed, drawsSoFar)`.

| Field (§9.1) | Verdict | Basis |
|---|---|---|
| `recipe.outputAbilityDefId` | **Implementable — keep.** | M3's write scope includes `src/content/evolutions/**` and the registry resolves ids at load (§11.2 in `11`). One string, one lookup. |
| `recipe.ingredients[].abilityDefId` | **Implementable — keep.** | Matched against owned ability instances, which M3 builds (§5). |
| `recipe.ingredients[].minLevel` | **Implementable — keep.** | A comparison against `AbilityInstance.level` (§6.2). Required by R-10.12 (`owned at ≥ its minLevel`). |
| `recipe.requiredPassives[]` | **Implementable — keep.** | A comparison against owned passive instances (§7.2). Required by R-10.12 (`owned at ≥ 1`). Without it the MVP example is not the example R-10.12 states. |
| `outputStartLevel` | **Implementable — keep.** | §9.3 step 2 places the output at this level; R-10.12 step 2 fixes the default of 1. |
| `overrides` | **Implementable — keep.** | §9.3 step 3 merges into `instance.evolutionOverrides`; R-10.12 step 3 mandates the replacement. |
| `priority` | **Implementable — keep.** | §9.4 step 2 sorts on it with no RNG, so it costs M3 nothing and cannot desync the replay. |
| `description`, `iconId` | **Implementable — keep.** | Load-time data for the reveal (`09-presentation.md`); no runtime cost. |
| `rarity` | **Implementable — keep.** | Consumed by the ordinary rarity walk (§8.1); an evolution is offered through the same path (§9.2). |

**Output-ability identity gap — CLOSED 2026-10-30 (G4) by §9.5.1.** The record now has a definition
site: §9.5.1 authors `inferno_maelstrom` as an evolution-exclusive `AbilityDef` (`id:
"inferno_maelstrom"`), which is §9.6's option **(a)** — the option this section already marked
preferred, for the reason it gave (`overrides` is only a delta over a base def, so option (b) would
leave `areaDurationS`/`areaTickIntervalS`/`targetStrategy` with no definition site). The text below
is retained as the record of the defect; the defect itself no longer stands, and `11` §5.5's
`Must resolve` row for `recipe.outputAbilityDefId` is now satisfiable. **What was escalated, and
why the escalation was correct at the time:** `outputAbilityDefId: "inferno_maelstrom"` (§9.5)
named an ability that **no document defined as an `AbilityDef` record**: `grep -rn
"inferno_maelstrom" docs/design/` returned this section, `11:105/336/461/465/484/490/514/518/525`
and `10:306` — all of them *references*, none a definition. §9.1's own sentence anticipates the case (`must reference an ability that either already exists or is an evolution-exclusive output`), so the shape is not violated, but the MVP was **not authorable as written**: M3's registry load would fail `Must resolve` (`11` §5.5) with no `AbilityDef` to resolve to. Two ways to close it were stated, and this document did not presume the owner's choice: **(a)** author `inferno_maelstrom` as a real evolution-exclusive `AbilityDef` in `content/abilities/` — preferred, because `overrides` is only a *delta* over a base def (§9.3 step 3 merges over the base) and an absent base leaves `areaDurationS`/`areaTickIntervalS`/`targetStrategy` without a definition site; or (b) let the evolution output be a synthetic instance built from the ingredient's base def plus `overrides` alone, in which case §9.3 step 3 must say so and every field the overrides omit needs a stated default. **Escalated as an open question** (`AGENTS.md` §8 — a worker that hits silence stops and returns it), because it is an MVP-reachability defect, not a formatting one: as it stood the single required evolution could not be loaded. **Resolution (G4): option (a), authored in §9.5.1.** It was not a scope addition — `10` already declares `content/abilities/` holds these records and §9.5 already named this one as the output, so the design had committed to the record and only the record was missing. Option (a) was chosen over (b) on this section's own stated reason: it gives every overridden field a definition site rather than requiring a stated default for each omitted field.

---

## 10. Synergy tags

### 10.1 Vocabulary

The tag vocabulary is **closed by R-10.13 and contains exactly eight members**. Nothing outside this
set may be authored:

```
element tags : element:fire
mechanic tags: crit, summon, sustain, mobility, area, dot, multiElement
```

**`R-10.13` contains one element tag, not six.** `R-6.5` (`01:286`) declares six *damage* elements
(`Physical`, `Fire`, `Water`, `Lightning`, `Earth`, `Shadow`), and it is tempting to read those six
as six tag names. They are not: `R-6.5` owns resistance, `R-10.13` owns `synergyTags`, and the two
sets have different cardinality and different membership. Only `element:fire` crosses between them.
`element:water`, `element:earth`, `element:lightning` and `element:shadow` are **not members of
`R-10.13`** and may not be authored: `11` §4.6 (*"Tag arrays"*) closes the set (`element:*` + the seven
mechanics), and `11` §5.1's validation rules make a `tags` member outside that closed vocabulary a **load error** on
`CharacterDef`. An `element:*` tag is therefore **not** how this document expresses per-creature build
identity; §10.4.1 states what it uses instead, and §11E.4 E5 raises the rulebook gap that creates.

`Physical` abilities carry no element tag (Physical is the untyped default, R-6.6).

### 10.2 Declaration

- On an `AbilityDef`: `synergyTags` (§2.1).
- On an `UpgradeDef`: `synergyTags` (§7.1).
- The player's **active tag set** = the union (multiset) of `synergyTags` across all owned ability instances and applied upgrades.

### 10.3 How tags drive weighting and evolution

- **Weighting (only):** if an upgrade's tags intersect the active tag set, its weight scalar is `SYNERGY_WEIGHT_MULT` (R-10.13), applied **before** normalisation in §8.2 step 2. Tags **never gate eligibility** (R-10.13) — they only tilt the draw toward the build the player is already on.
- **Evolution eligibility** is driven by the recipe (§9.2), not by tags directly; tags make the required passives more likely to appear, which is the intended coupling.

### 10.4 MVP tag assignment

| Ability / passive | Tags |
|---|---|
| `cinder_bolt` | `element:fire`, `dot` |
| `tide_lance` | `multiElement`, `sustain` |
| `bramble_sweep` | `area`, `sustain` |
| `flame_nova` | `element:fire`, `area`, `dot` |
| `frost_shard` | `multiElement`, `sustain` |
| `voltaic_arc` | `multiElement`, `dot` |
| `stone_eruption` | `area`, `dot` |
| `umbral_darts` | `multiElement`, `crit` |
| `flame_core` (passive) | `element:fire`, `dot` |
| `keen_edge` (passive) | `crit` |
| `swift_stride` (passive) | `mobility` |
| `stone_skin` (passive) | `sustain` |
| `broodroot` (passive) | `summon` |

Every tag in the vocabulary is carried by at least one MVP record, so every archetype in §11 has a
feeder. **This sentence is now true of the whole `R-10.13` vocabulary**, where before 2026-10-30 it
was true only of the mechanic tags — the table above no longer authors any tag outside `R-10.13`.

### 10.4.1 Per-creature identity uses mechanic tags, not `element:*`

`R-10.13` has exactly one element tag, so "three creatures with distinct *element* identity" is **not
expressible** in the vocabulary as written. This document does not mint a tag to make it expressible
(`AGENTS.md` §1 — `01` owns the vocabulary; §11E.4 E5 raises the gap instead). Identity is expressed
with the eight **mechanic** tags, partitioned by the four-rule model in §10.4.2:

| Creature | Identity tags (`R-10.13` members) | Feeder records |
|---|---|---|
| **Emberling** | `element:fire`, `dot`, `area` | `cinder_bolt`, `flame_nova`, `flame_core`, `pyre_cataclysm` |
| **Aquafin** | `multiElement`, `sustain`, `mobility` | `tide_lance`, `frost_shard`, `stone_skin`, `bulwark_tide` |
| **Thornback** | `summon`, `area`, `dot` | `broodroot`, `stone_eruption`, `bramble_sweep`, `verdant_maw` |

Every tag above is an `R-10.13` member and is carried by a real MVP record, so no creature declares a
tag that a record cannot match. `element:fire` is retained on Emberling alone, because it is the one
element tag that exists **and** has a feeder; the other two creatures take no element tag at all,
which is the honest consequence of a one-element vocabulary rather than a cosmetic rename.

> **Why `element:*` cannot be used as the identity key.** Under §11A's P-2 an upgrade is offered to a
> creature when its `compatibleTags` intersects that creature's `tags` (`R-10.6`, `01:458` — a hard
> gate). A creature declaring `element:water` would intersect **zero** records: `grep -c 'element:water'
> docs/design/11-content-schemas.md` returns `0`. Its entire distinctive pool would be empty and it
> could never be offered an element-keyed upgrade — the identity would be **inert**, not merely
> unreachable. Mechanic tags do not have this failure mode, because §10.4's table already carries
> every one of them.

### 10.4.2 The partition model

Three creature identities have to be pairwise distinct over a shared eight-tag vocabulary. These four
authoring rules make that checkable rather than hopeful:

| Rule | Statement | Basis |
|---|---|---|
| **T-1** | Every creature tag set is drawn **only** from `R-10.13`'s eight members. | `R-10.13`, `11` §4.6 |
| **T-2** | Every creature tag is carried by **≥ 1 MVP record**, so no creature holds a tag that matches nothing. | `R-10.6`, `01:458` |
| **T-3** | Each creature's primary identity tag is fed by a **creature-bound** record (its ultimate and/or trait), so the tag is reachable even before any pool upgrade is drawn. | §11E.2, §11E.3 |
| **T-4** | The three sets are **pairwise distinct** on their first two tags. | §11C.1, §11C.3 |

**The T-4 pairing check.** Emberling `{element:fire, dot}`, Aquafin `{multiElement, sustain}`,
Thornback `{summon, area}` — no two share either leading tag, and no two share a whole tuple. The
separating axes are `element:fire`/`dot` vs `multiElement`/`sustain` vs `summon`/`area`. §11C.3
carries the mechanical difference proof; §11C.1's axis table is unchanged by this retagging because
none of its seven axes is a tag.

> **Rejected alternative, recorded (`AGENTS.md` §8).** Dropping `element:fire` from every creature for
> symmetry was considered and rejected: it would make `cinder_bolt`, `flame_nova` and `flame_core`
> reachable by Aquafin and Thornback, which **widens every pool and collapses identity** — the exact
> concern §11A.2 raises about `["any"]` flooding. Keeping the one legal element tag on the one creature
> that owns the Fire kit is both legal (`R-10.13`) and identity-preserving.

> **Correction (2026-10-30, G2; re-measured and re-stated G3).** An earlier revision of this note
> described the problem as **missing *content*** — that `element:earth`, `element:lightning` and
> `element:shadow` were part of `R-10.13`'s vocabulary but carried by no record. **That framing was
> wrong, and the measurement is worse.** Those three are not `R-10.13` vocabulary terms at all, so
> the problem was never a gap in the content table: it was a **vocabulary term that does not exist**.
> Retagging records could not have fixed it; only `01` can, and `01` has not.
>
> **The measurement.** `R-10.13` (`01:477`) defines **exactly eight** tags, verbatim: `element:fire`,
> `crit`, `summon`, `sustain`, `mobility`, `area`, `dot`, `multiElement`. Of the five element-style
> tags that appeared in this document, **only `element:fire` is in that list**:
>
> | tag | in `R-10.13`? | `grep -c` in `11-content-schemas.md` |
> |---|---|---|
> | `element:fire` | **yes** | **8** |
> | `element:water` | **no — invented** | **0** |
> | `element:earth` | **no — invented** | **0** |
> | `element:lightning` | **no — invented** | **0** |
> | `element:shadow` | **no — invented** | **0** |
>
> `grep -rn 'element:lightning\|element:shadow' docs/design/` returned this document's own note and
> `OWNER-REQUIREMENTS.md` — **no content record anywhere**, and the same is true of `element:water`
> and `element:earth`. `element:` occurs **exactly once** in the entire rulebook (`01:477`), and it
> is `element:fire`.
>
> **The consequence, which is what makes this a defect and not a nitpick.** `R-10.6` (`01:458`) makes
> `characterCompatible` a **hard eligibility gate** — an upgrade is offered only if its
> `compatibleTags` intersects the creature's `tags`. `R-10.9` (`01:464`) builds the offered pool from
> the eligible set. So a creature whose identity tag matched zero records could **never** be offered
> an element-keyed upgrade: the identity the earlier revision was written to create was **inert**, and
> `11` §5.1's validation rules would additionally have failed the record at **load** (`tags` member outside the closed
> vocabulary). Both halves are now fixed: §10.4's table and §11B's identity sets author only
> `R-10.13` members, and §10.4.1 states the identity model that replaces the element-keyed one.
>
> **What is escalated rather than fixed.** The underlying limit is not in this document: `R-10.13`'s
> vocabulary contains **one** element tag, which cannot express three creatures' distinct element
> identity. §11E.4 **E5** raises that as a rulebook gap with options and proposes no `R-*` ID and no
> tag name. The design proceeds on the **mechanic-tag** resolution, which is legal today and
> reversible; if `01` later widens the vocabulary, only the `tags` / `compatibleTags` tokens in
> §11E.2 and §11E.3 change, and §11B's playstyle, axis and evolution tables survive unchanged.

---

## 11. Build archetypes

The eight archetypes of init brief §5.5, mapped to the MVP pool. Each is the design target that makes the upgrade pool meaningful (R-10.13).

| # | Archetype | Defining tags / abilities | Upgrades that feed it | How it plays differently |
|---|---|---|---|---|
| 1 | **Single-element damage (Fire)** | `element:fire` — `cinder_bolt`, `flame_nova`, `flame_core` | fire ability-upgrades, fire% attributes, `flame_core` levels | everything burns; scales one multiplier pool hard, ignores resistances of non-Fire enemies |
| 2 | **Multi-element** | `multiElement` — `voltaic_arc`, `umbral_darts` + a single-element core | `umbral_darts`/`voltaic_arc` + swapping elements so no enemy fully resists | requires target-reading; no single resist wall, but no single synergy spike |
| 3 | **Critical damage** | `crit` — `umbral_darts`, `keen_edge` | `keen_edge` levels, crit-chance attributes, mult-projectile ups | high variance bursts; depends on instance count to roll crits often |
| 4 | **Summoner** | `summon` — `broodroot`, `verdant_maw` | `broodroot` levels, summon-damage attributes | player becomes a director; damage is delayed and positional, capped by R-5.16 |
| 5 | **Defensive sustain** | `sustain` — `tide_lance`, `stone_skin`, `bulwark_tide` | `stone_skin` levels, DR/max-HP attributes, regen | outlasts density; low burst, wins long waves and boss phases |
| 6 | **Mobility** | `mobility` — `swift_stride` + dash | `swift_stride` levels, move-speed & dash-recharge attributes | kites elite/boss telegraphs (R-12.6); damage comes while repositioning |
| 7 | **Area damage** | `area` — `flame_nova`, `stone_eruption`, `bramble_sweep` | area/radius attributes, AoE ability-ups | clears packs; weak to spread-out ranged (R-11) and single elites |
| 8 | **Damage-over-time** | `dot` — Burn/Poison/Shock appliers | status-chance attributes, `flame_core`, multi-hit ups | ramps on long-lived targets; front-loads against bosses and tanks |

Archetypes 1 and 8 overlap on Fire; the distinguishing axis is *instant burst vs. stacked instances*, which is why `flame_core` gives burn-on-hit (dot) while fire attributes give flat damage (single-element). No archetype requires a rulebook capability beyond R-5, R-8, R-10.

---

## 11A. Per-character build identity — the mechanism check

> **Added 2026-10-30 (G2, owner instruction "each character has different skill tree … each has
> different style of the skill series").** Owner scope: **(a) per-character build identity —
> distinct pools, tags, evolutions**, not a persistent node tree; **(b) author all three creatures
> fully**. This section is the mechanism verification the instruction requires before any creature
> is authored. Everything below is the *existing* build system read through R-10.6; **no second
> progression system is introduced** (`AGENTS.md` §5), and this document still owns no rule ID.

### 11A.1 What was checked, and on what lines

| # | Question | Rule / line read | Verdict |
|---|---|---|---|
| 1 | Does an upgrade gate on the creature? | `R-10.6` (`01:458`): *"it is `characterCompatible` with the current creature (`compatibleTags` intersects the creature's tags or is `["any"]`)"* | **Yes — it is a hard gate**, one of seven conjunctive predicates |
| 2 | Where does the creature's tag set come from? | `11` §5.1: *"`tags: string[];` — the creature's own tag set; the universe compatibleTags resolve against"* | One `tags` array per creature |
| 3 | What is the closed membership? | `R-10.13` (`01:477`) + `11:163`: `element:*` + `crit｜summon｜sustain｜mobility｜area｜dot｜multiElement` | Eleven-member vocabulary |
| 4 | Do tags *gate* or only *weight*? | `R-10.13` (`01:477`): *"Synergy tags drive eligibility weighting … **Tags do not gate eligibility**."* | `synergyTags` weight only; **`compatibleTags` is the gate** |
| 5 | Is the filter coarse? | `R-9.9` (`01:417`) builds from *"all upgrades where `isEligible(playerState)` holds (R-10.6)"* | The gate is applied **before** the draw, so it really partitions the pool |
| 6 | Does a filtered pool still produce three cards? | `R-9.11` (`01:425`), fallback ladder | Only if the filtered pool ≥ `CHOICE_COUNT`; see §11A.3 |

**Conclusion — the mechanism suffices, and it is the only mechanism needed.** `R-10.6`'s
`characterCompatible` predicate is a genuine **hard partition** of the offer pool, evaluated before
weighting and before the draw (R-9.9). Because `R-10.13` keeps `synergyTags` non-gating, the two tag
arrays do not collide: `compatibleTags` decides *whether a creature may ever see an upgrade*,
`synergyTags` decides *how strongly a seen upgrade is weighted toward the build already in progress*.
Per-character build identity is therefore achievable **through `compatibleTags` alone**, with no
node tree, no per-creature system branch, and no new rule.

### 11A.2 The gap that blocks it today — the `["any"]` flood

The predicate is necessary but **not sufficient at the current catalogue's authoring density**. The
MVP catalogue authors `compatibleTags` per record, and the dominant authored value is `["any"]`:

- `04` §7.6 requires **8 standard abilities, 5 passives, 1 `AbilityUpgrade` per ability, 5 attribute
  upgrades, ≥1 `Special` evolution, and the fallback pair** — and §7.6's own *first* line for
  attributes reads *"Attribute upgrades for the five base stats"*.
- `11` §5.4's worked records write `compatibleTags: ["any"]` for the attribute row (`up_attr_damage`), the
  `AbilityUpgrade` row (`up_cinder_bolt`), and the fallback row (`fallback_heal`); `04` §7.6 does not contradict it.
- Nothing in `01` or `11` requires any record to carry a *narrow* `compatibleTags`. `["any"]` passes
  every validator (`11` §5.4 rejects only *"a `compatibleTags` entry outside the vocabulary or `"any"`
  mixed with other members"*), so a fully-`["any"]` catalogue is **legal and indistinguishable
  between creatures**.

So the mechanism is correct but **inert unless the catalogue is authored to use it**. The partition
model in §11A.3 is what makes it bite; the hand-off in §19.H1 is what makes `11` enforce it.

A second, independent defect sits in the *same* predicate's vocabulary. Taking `11` §4.6 literally —
*"`compatibleTags: string[]` — the character-compatibility vocabulary … Validated for membership
against the creature tag set declared in §5.1"* — the members of `compatibleTags` and of
`CharacterDef.tags` are **one and the same vocabulary**. Under that reading `compatibleTags` is
merely *a second copy of the creature's own tag set*, and the predicate degenerates to
"does the creature carry a tag that this upgrade also names". That is a usable partition (§11A.3),
but it collides with the tag's *other* job: `voltaic_arc` is `synergyTags: ["multiElement","dot"]`
(§3.1 entry 6), and an upgrade whose `compatibleTags` is `["dot"]` is then offered to **every** creature
that runs a DoT build, not to the creature it was authored for. The two arrays are
**semantically crossed** and the design needs one bit more: see §11A.4.

### 11A.3 The partition model (what creates identity)

Three rules govern every record this document authors from here on. They are authoring rules on top
of existing content, not new capability:

| Rule | Statement | Basis |
|---|---|---|
| **P-1** | A creature's `tags` are its **identity set**, authored to describe the creature — not copied from its starter ability. | `11` §5.1 |
| **P-2** | An upgrade that is meant to be exclusive to one creature authors a `compatibleTags` containing **that creature's identity tag**; the attribute/fallback tier stays `["any"]`. | `R-10.6`, `11` §5.4 |
| **P-3** | A creature's **pool** = the records whose `compatibleTags` intersects its `tags`, plus the `["any"]` tier. **Every creature always keeps the `["any"]` tier.** | `R-10.6` |

**P-3 is the load-bearing one, and it is why the exclusions in §11B are *lossy* rather than total.**
`["any"]` records are never excluded, so no creature can be starved to the point where `R-9.11`
dominates — but a creature's *distinctive* offers are exactly its non-`["any"]` ones. Identity lives
in the intersection, and the attribute tier is the common floor every creature shares.

### 11A.4 Escalation E1 — the two tag arrays are semantically crossed

**What was found.** `compatibleTags` and `synergyTags` draw on the same vocabulary (`11` §4.6 vs
`01:477`), so a tag cannot mean "this creature's identity" and "this build's theme"
at the same time. `04` §10.4 already authors `voltaic_arc` as `multiElement`, `umbral_darts` as
`multiElement`+`crit`, and `broodroot` as `summon`, while `11`'s creature example
(`11:194`) authors `emberling` as `["element:fire","dot"]`.

**Why it matters.** A record cannot express *"offered only to Thornback"* distinctly from
*"offered to anyone whose build is a DoT build"*, because the token is the same token. The
practical consequence is that the three creatures' pools **overlap on every mechanic tag**, and
there is **no** set of tags that partitions cleanly — the earlier revision claimed the elemental tags
were that set, but `R-10.13` has only one of them (§10.4.1). Identity therefore has to be built, not
inherited: §10.4.2's T-1…T-4 rules are that construction.

**Escalation to `01`'s owner (rulebook gap — no new `R-*` ID proposed here).** Per `AGENTS.md` §8 and
this document's rule-ownership note (preamble — *"Rule IDs owned: none"*), this document does not
invent a rule to fix it. Three candidate resolutions, all requiring an owner decision:

- **(a)** Keep one vocabulary and express creature identity with the **eight mechanic tags only**
  (`element:fire` where it is the creature's actual theme). Legal **today**, needs no rulebook
  change, fully reversible. Cost: no creature can be identified *by element*, and the three sets must
  be kept pairwise distinct by authoring discipline rather than by vocabulary structure.
- **(b)** Widen `R-10.13` with one tag per `R-6.5` damage element. This is `01`'s call, not this
  document's; it is the only option under which "three creatures with distinct *element* identity" is
  expressible at all. Cost: enlarges a closed vocabulary and needs a decision on whether
  `element:*` tags mirror `R-6.5`'s six exactly.
- **(c)** Split the vocabularies: `compatibleTags` resolves against a **per-creature identity tag**
  namespace distinct from the eight build-archetype tags. This is a rulebook change (`R-10.13`'s
  membership is closed) and is the owner's call, not this document's.

**This document's design proceeds on (a)** — because (a) needs no rulebook change, is reversible,
**and is the minimal option (`AGENTS.md` §8: *"choose the smallest reversible option"*). §11B
therefore builds each creature's identity from mechanic tags (`§10.4.2`), retaining `element:fire` on
Emberling alone as the one element tag that exists **and** has a feeder, and gives Aquafin and
Thornback **no** element tag rather than an invented one. If the owner rules (b) or (c), §11B's
playstyle, axis and evolution tables survive unchanged; only the `tags`/`compatibleTags` tokens
change. Recorded as an open question, not silently decided. **The previous revision of this section
asserted the design already proceeded on (a) while its tables authored (b)-style invented tags** —
that inconsistency is what §10.4.1's measurement fixes.

---

## 11B. The three creature build identities

> **Added 2026-10-30 (G2).** All three records are authored **fully** (owner scope (b)). The
> `CharacterDef` **record shape is `11` §5.1's** and the `modelId`/object spec is `16`'s; unlocks are
> `05` §10.6's. This section owns **which abilities exist, what tags they carry, which creatures can
> draw them, and how evolutions gate** — nothing else. §19 lists exactly what each owner must add.

Each creature is described by five things: its **theme** (an element from `R-6.5`), its **identity
tag set** (`R-10.13` vocabulary, per P-1), its **starting kit** (starting ability slot 0 + passive
trait + ultimate, `R-5.1`/`R-5.2`/`R-5.15`), its **axis** (§17), and its **pool exclusions** (what
`compatibleTags` keeps out — the exclusions are the identity).

### 11B.1 Summary table

| | **Emberling** (`emberling`) | **Aquafin** (`aquafin`) | **Thornback** (`thornback`) |
|---|---|---|---|
| **Theme / element** | Fire (`R-6.5` Fire) — cinder and spread | Water (`R-6.5` Water) — depth and rebound | Earth (`R-6.5` Earth) — rooted bulk |
| **Identity tags** (P-1, T-1/T-2) | `element:fire`, `dot`, `area` | `multiElement`, `sustain`, `mobility` | `summon`, `area`, `dot` |
| **Starting ability** (slot 0, `R-5.1`/`R-5.2`) | `cinder_bolt` (§3.1 #1) | `tide_lance` (§3.1 #2) | `bramble_sweep` (§3.1 #3) |
| **Passive trait** (`04` §5.3, slot −1) | `ember_attunement` | `tide_attunement` | `root_attunement` |
| **Ultimate** (`R-5.15`) | `pyre_cataclysm` (§3.2) | `bulwark_tide` (§3.2) | `verdant_maw` (§3.2) |
| **Axis (one sentence)** | *Fires many small burning things at everything, and wins by stacking instances on the whole screen rather than by hitting any one target hard.* | *Never out-damages anything; out-lasts it — every shot slows, every resource returns, and the run is won by not dying while the field wears down.* | *Plants a standing force and fights beside it — the player is a slow anchor whose damage arrives from elsewhere and from the ground, not from the swing.* |
| **Exclusions** (what it never sees) | No `sustain`, no `summon`, no `mobility`-keyed records; cannot reach `tide_lance`/`frost_shard`/`stone_skin`; no single-target burst line | No `summon`, no `crit`, no `area`-keyed records; cannot reach `flame_nova`/`stone_eruption`/`bramble_sweep`; no burst line | No `mobility`, no `crit`, no `element:fire`-keyed records; cannot reach `cinder_bolt`/`flame_nova`/`flame_core`; no ranged burst line |
| **Evolution path** (§11B.5) | `evo_inferno_maelstrom` (existing, §9.5) + `evo_cinderstorm` | `evo_deep_current` | `evo_rootnetwork` |

**Every creature keeps the `["any"]` tier** (P-3): all five attribute upgrades and the `R-9.11`
fallback pair are common to all three and are **not** part of any identity. The exclusions above
govern the *distinctive* records only.

### 11B.2 Emberling — spread-and-burn

**Playstyle, one sentence.** The player throws volume, not weight: several low-damage burning
projectiles into the densest part of the screen, and lets stacked Burn instances — not any single
hit — do the killing, so positioning is about *clumping enemies* rather than about aiming.

- **Starting ability** — `cinder_bolt` (§3.1 #1: Fire projectile, interval, Burn). *Unchanged*;
  this is the record the owner's design already fixed.
- **Passive trait** — `ember_attunement` (`11` §5.1's example names it; no record exists). Authored in §11B.6.
- **Ultimate** — `pyre_cataclysm` (§3.2: three spaced Fire waves, each applies Burn).
- **Why it is different.** Emberling is the **only** creature whose pool contains both a
  `projectileCount`-scaling line and an `area` line, so it is the only one that can reach the
  §11 archetype 7 (*Area damage*) and archetype 8 (*DoT*) *at the same time*. Its damage is
  **low-variance and wide**: many instances means many crit rolls and many status rolls, so it
  averages out rather than spiking.

**Emberling's pool (non-`["any"]` records it may draw).** `up_new_flame_nova`, `up_new_umbral_darts`
(via `multiElement`? **no** — excluded, §11B.1), `up_flame_core`, `up_evo_inferno_maelstrom`.
Precisely:

| Record | `compatibleTags` | Why Emberling has it |
|---|---|---|
| `flame_nova` (NewAbility) | `element:fire`, `area` | the area line |
| `flame_core` (Passive) | `element:fire`, `dot` | the Burn seed |
| `pyre_cataclysm` (Ultimate) | `element:fire` | creature-bound |
| `up_ember_spread` (NewAbility, new §11B.6) | `element:fire`, `area` | the multi-instance line |
| `up_ember_attunement` (Passive trait) | `element:fire`, `dot` | creature-bound |
| `up_evo_inferno_maelstrom` (Special) | `element:fire` | §9.5 |
| `up_evo_cinderstorm` (Special, new §11B.5) | `element:fire`, `area` | second evolution |

**What Emberling never sees, and why that is the identity:** `stone_skin` (`sustain`), `broodroot`
(`summon`), `swift_stride` (`mobility`), `tide_lance`/`frost_shard` (`multiElement`), and
`umbral_darts`/`keen_edge` (`crit`) — it has **no crit line and no defensive line**, so it dies to
the same pressure it applies. That asymmetry (highest theoretical clear, lowest margin for error)
is the axis, not a flavour.

### 11B.3 Aquafin — attrition and rebound

**Playstyle, one sentence.** The player is never the biggest number on the field: every hit slows,
every resource comes back, and the run is won by *never leaving* — sustained damage plus a
defensive floor that turns a long fight into a won fight.

- **Starting ability** — `tide_lance` (§3.1 #2: Water projectile, `piercing: 2`, Slow). **Note the
  existing record's tag.** §3.1 #2 authors it `synergyTags: ["element:water","sustain"]` and §10.4
  repeated that, but `element:water` is **not an `R-10.13` member** (§10.4.1) and its *mechanic* is
  pierce-through-lines, which is not `sustain`. §11B.6/§10.4 correct the `synergyTags` to
  `["multiElement","sustain"]`, which both feeds Aquafin's declared identity tag **and** is a legal
  vocabulary member. **This is an internal consistency fix to `04`'s own §10.4 table, not a rulebook
  change** — `synergyTags` is weighting-only (`R-10.13`), so it alters no eligibility.
- **Passive trait** — `tide_attunement` (§11B.6, new).
- **Ultimate** — `bulwark_tide` (§3.2: shield + slow aura).
- **Why it is different.** Aquafin is the **only** creature whose pool contains a `sustain` line
  *and* a pierce line, so it is the only one that reaches §11 archetype 5 (*Defensive sustain*) and
  archetype 2 (*Multi-element*) together. Its damage is **steady and penetrative** — it wins by
  lining enemies up, not by clearing them.

| Record | `compatibleTags` | Why Aquafin has it |
|---|---|---|
| `frost_shard` (NewAbility) | `multiElement`, `sustain` | the control/Freeze line |
| `stone_skin` (Passive) | `sustain` | the defensive floor |
| `swift_stride` (Passive) | `mobility` | the escape/reposition line — Aquafin's identity tag, see below |
| `bulwark_tide` (Ultimate) | `multiElement` | creature-bound |
| `up_aqua_current` (NewAbility, new §11B.6) | `multiElement`, `sustain` | the pierce/line line |
| `up_tide_attunement` (Passive trait) | `multiElement`, `sustain` | creature-bound |
| `up_evo_deep_current` (Special, new §11B.5) | `multiElement` | evolution |

> **Why `swift_stride` is in Aquafin's pool and not Emberling's.** Aquafin's third identity tag is
> `mobility`, which needs a feeder (§10.4.2 **T-2**). `swift_stride` is the MVP record carrying
> `mobility`, and — unlike `element:water` — it **exists**, so it is what makes the tag non-inert.
> The cost is stated honestly: `mobility` is the least load-bearing of Aquafin's three tags, and
> `swift_stride` is a *generic* MVP record rather than a creature-bound one, so this is the weakest
> link in the identity partition and the first thing to revisit if `01` rules (b) in §11A.4.
> Thornback still never sees it (§11B.4), which is what keeps the Aquafin/Thornback pair distinct.

**What Aquafin never sees, and why that is the identity:** no `summon` (`broodroot`), no `crit`
(`keen_edge`, `umbral_darts`), no `area` (`flame_nova`, `stone_eruption`) and no `element:fire`
(`cinder_bolt`, `flame_core`). It has **no burst line and no screen-clear line** — it cannot delete a
pack, so it must survive one.

### 11B.4 Thornback — the anchored force

**Playstyle, one sentence.** The player does not out-fight anything: they plant a standing ally,
hold ground, and let the fight come to them — damage arrives from the summon and the ground, and
the player's own swing is a deterrent rather than a kill.

- **Starting ability** — `bramble_sweep` (§3.1 #3: Physical melee arc, knockback, stun).
  **The tag gap, re-stated.** The earlier revision read this as *"Thornback's theme is `element:earth`,
  so no Earth-keyed record could be offered to it"*, and closed it by tagging the new Thornback
  records `element:earth`. **That tag does not exist** (§10.4.1): `element:earth` is not an `R-10.13`
  member, so it would have matched **zero** records and `11` §5.1's validation rules would have rejected the record at
  load. Thornback's identity tag is now `summon`, fed by `broodroot` and by the two creature-bound
  records in §11B.6 — legal vocabulary, real feeders, and no dependence on a rulebook change.
  `bramble_sweep` keeps `synergyTags: ["area","sustain"]` and its **damage element Physical**
  (`R-6.6`, unchanged); the `synergyTags`/`element` split is what §10.1 already permits — the tag is a
  build-archetype label, the element is the damage type.
- **Passive trait** — `root_attunement` (§11B.6, new).
- **Ultimate** — `verdant_maw` (§3.2: summons a taunting, cleaving guardian).
- **Why it is different.** Thornback is the **only** creature whose pool contains a `summon` line,
  so it is the only one that reaches §11 archetype 4 (*Summoner*). Its damage is **delayed and
  positional** and is capped by `R-5.16` — the player is a director, and the cap is the balance.

| Record | `compatibleTags` | Why Thornback has it |
|---|---|---|
| `broodroot` (Passive) | `summon` | the summon line — the identity key |
| `stone_skin` (Passive) | `sustain` | the anchor floor |
| `stone_eruption` (NewAbility) | `area`, `dot` | the ground-denial line — Thornback's `area` tag |
| `verdant_maw` (Ultimate) | `summon` | creature-bound |
| `up_thorn_quagmire` (NewAbility, new §11B.6) | `area`, `summon` | the ground-denial line |
| `up_root_attunement` (Passive trait) | `summon` | creature-bound |
| `up_evo_rootnetwork` (Special, new §11B.5) | `summon` | evolution |

> **Two consequences of dropping `element:earth`, stated rather than buried.** (i) `stone_eruption`
> joins Thornback's pool, because its `compatibleTags` is `area`, `dot` — both of which are now
> Thornback identity tags. That is *correct* on the merits (an Earth-damage ground zone belongs to the
> anchored-force creature) but it is a **real pool widening**, and it is why §11B.1 no longer lists
> `stone_eruption` among Thornback's exclusions. (ii) The three new §11B.6 records carry fewer tags
> than before, so §11D's `≥` counts are re-measured there rather than assumed unchanged.

**What Thornback never sees, and why that is the identity:** no `mobility` (`swift_stride`), no
`crit` (`keen_edge`, `umbral_darts`), no `multiElement`-keyed records, and no Water or Lightning. It
has **no escape line and no ranged burst line** — it wins by never having to run. `bramble_sweep`'s
melee range and knockback are that same thesis at ability level.

---

### 11B.5 Evolution paths (recipes are `04` §9-owned; `R-10.12` gates them)

Each creature reaches **two** evolutions, and the pairs are disjoint across creatures — no evolution
is reachable by two creatures, because each recipe's `requiredPassives` names a **creature-bound**
passive trait whose `compatibleTags` is that creature's identity tag (§11B.2–§11B.4). That is how
`R-10.12`'s *"every `requiredPassives` entry is owned at ≥ 1"* gate becomes a **per-creature gate**
without any creature-specific system branch.

| Creature | Recipe id | `ingredients` (`abilityDefId @ minLevel`) | `requiredPassives` | Behavioural override (satisfies `R-10.12` "not simply damage") |
|---|---|---|---|---|
| Emberling | `evo_inferno_maelstrom` *(exists, §9.5)* | `cinder_bolt @ 5` | `flame_core` | `projectile → aura`, `self_centered`, Burn 1.0 |
| Emberling | `evo_cinderstorm` | `up_ember_spread→ember_spread @ 5` | `up_ember_attunement` | `projectile → ground_zone`, `areaDurationS > 0`, Burn |
| Aquafin | `evo_deep_current` | `tide_lance @ 5` | `up_tide_attunement` | `projectile → aura`, Slow magnitude up + Freeze, `piercing → 0`, `self_centered` |
| Thornback | `evo_rootnetwork` | `bramble_sweep @ 5` | `up_root_attunement` | `melee_arc → ground_zone`, `summon` rider, Earth element |

`evo_inferno_maelstrom` is the **only** entry that exists today (§9.5), and it is now **fully
loadable**: its output ability is authored in §9.5.1, so its `recipe.outputAbilityDefId` resolves
(`11` §5.5). The other three are specified here, each still needs an output `AbilityDef` no document
defines, and they remain design-only per §11E.5. Each satisfies `R-10.12`'s shape (ingredients with
`minLevel`, a required passive, non-empty behaviour `overrides`), and each changes `deliveryKind`,
so none is a
numbers-only evolution — the `11` §5.5 validator rule (*"`changedDimensions` empty (a magnitude-only
evolution violates R-10.12)"*) is satisfiable for all four.

### 11B.6 The new records — design only (`04`-owned fields; `11` authors the records)

Only the fields `04` owns are given. **No `01`-owned number is invented here** (E2); damage, cadence
and radius values are authored in content within the `R-10.8`/`R-15.8` caps.

| id | kind | `element` (damage, `R-6.5`) | `synergyTags` | `compatibleTags` | Design intent |
|---|---|---|---|---|---|
| `up_ember_attunement` | `Passive` (trait) | Fire | `element:fire`, `dot` | `element:fire`, `dot` | Emberling's slot −1 trait: Fire damage% + Burn-on-hit seed (`11` §5.1's example comment, authored as a record) |
| `up_tide_attunement` | `Passive` (trait) | Water | `multiElement`, `sustain` | `multiElement`, `sustain` | Aquafin's trait: DR or regen floor + Slow magnitude on hit |
| `up_root_attunement` | `Passive` (trait) | Earth | `summon` | `summon` | Thornback's trait: summon lifetime/damage% + player max-HP |
| `ember_spread` | `AbilityDef` | Fire | `element:fire`, `area`, `dot` | — (granted via `up_ember_spread`) | multi-instance burning projectile line; `projectileCount > 1` |
| `aqua_current` | `AbilityDef` | Water | `multiElement`, `sustain` | — | piercing line shot; high `piercing`, Slow |
| `thorn_quagmire` | `AbilityDef` | Earth | `area`, `summon` | — | ground-denial zone at the melee anchor |

**Every tag in this table is an `R-10.13` member** (`element:fire`, `crit`, `summon`, `sustain`,
`mobility`, `area`, `dot`, `multiElement`) — checkable by reading `01:477`. **The `element` column is
the `R-6.5` damage type and is not a tag**; it never appears in `synergyTags` or `compatibleTags`
unless the damage element is Fire, which is the one value the two vocabularies share. `11` must not
derive a `synergyTags` entry from the `element` column.

**Two corrections to `04`'s own §10.4 table** (internal consistency, not a rulebook change):

1. `tide_lance` and `frost_shard` are authored `synergyTags: ["element:water","sustain"]` (§3.1 #2,
   §3.1 #5, and the §10.4 table before this correction). `element:water` is **not an `R-10.13`
   member** — it was the defect. Corrected
   to `["multiElement","sustain"]` in §10.4 and §3.1, which also makes true the earlier note that
   Aquafin's starter should feed its declared identity tag.
2. `sustain` is not a mechanic either ability has (`R-10.13`'s `sustain` is the defensive-sustain
   archetype, §11 #5). It is **kept**, deliberately: `R-10.13` makes `synergyTags` non-gating and
   weighting-only, so it changes no eligibility, and a Slow-on-hit ability plausibly seeds the
   defensive-sustain build. Recorded here so a reviewer does not read the mismatch as a behavioural
   bug — this half of the earlier note was correct and stands.

---

## 11C. The pairwise difference test

The test the instruction demands: **if two creatures' pools were swapped, would a player notice?**
And, more searchingly: **do two creatures share an axis combination?** A pair fails only if the
answer to the first is *no* **or** their axis tuples coincide.

### 11C.1 Axis table (no two rows share a tuple)

| Creature | Range band | Damage shape | Time-to-kill | Primary resource pressure | Defensive mode | Positional demand |
|---|---|---|---|---|---|---|
| **Emberling** | ranged (16 m, §3.1 #1) | **wide burst** — many low-value instances | **fast clear, thin margin** | none (no cost line) | **none** — must not be hit | clump enemies; stay moving |
| **Aquafin** | ranged (15 m, §3.1 #2) | **narrow steady** — few penetrative instances | **slow, unlosable** | **cooldown/uptime** (pierce lines + sustained zone) | **highest** — `sustain` + Slow floor | line enemies up; hold the line |
| **Thornback** | **melee** (2.6 m, §3.1 #3) | **deferred/positional** — summon + ground | **slowest, safest** | **`SUMMON_MAX_ACTIVE` (R-5.16) is the binding cap** | **high** — bulwark body + taunt | place the ally; hold ground |

**No two rows share an axis tuple.** Emberling vs Aquafin differ on *damage shape* and *defensive
mode* while both being ranged; Aquafin vs Thornback differ on *range band* and *resource pressure*;
Emberling vs Thornback differ on *range band*, *damage shape* and *positional demand*. The only
axis any two share is Aquafin/Thornback both being defensively strong — and they get there by
different mechanics (`sustain`/Slow vs summon taunt), which is a distinction *within* an axis, not
a shared tuple.

### 11C.2 Per-pair noticeability

**Emberling ↔ Aquafin.** A player notices **on the first screen**. Emberling's pool offers
`flame_nova` and its Burn multi-instance line and never offers `stone_skin`; Aquafin's offers
`frost_shard` and `stone_skin` and never offers `flame_nova`. Swapping them hands Emberling a
defensive floor it has no way to use (its kit has no mitigation synergy) and hands Aquafin a
screen-clear tool that trivialises the attrition fantasy. The **mechanical** tell is that Emberling's
clear rate rises with enemy *density* while Aquafin's rises with enemy *lining up* — different
positioning verb, different felt loop. **Not cosmetic.**

**Emberling ↔ Thornback.** A player notices **immediately and physically**: Thornback's starter is a
2.6 m melee arc (`§3.1` #3, `range: 2.6`) and Emberling's is a 16 m projectile (`§3.1` #1). Swapping
pools would put a summoner's kit on a character whose basic attack cannot reach anything the summon
is fighting — `R-5.16`'s cap and the summon's positional AI assume the player is *in* the fight.
Conversely Thornback with Emberling's pool is a melee character with no defensive line, which is not
a build but a death. **Not cosmetic.**

**Aquafin ↔ Thornback.** A player notices **within one wave**. Both are defensive, but one defends by
*not dying* (`stone_skin`, Slow, shield ultimate) and the other by *not being targeted* (`verdant_maw`'s
taunt, held ground). Swapping pools gives Aquafin no summon line at all — `broodroot` is
`compatibleTags: ["summon"]` and Aquafin's tags contain no `summon` — and gives Thornback a Freeze/Slow
line it cannot exploit from 2.6 m of melee range. The felt difference is *"I out-sustain it"* vs
*"my ally out-sustains it for me"*. **Not cosmetic.**

**Verdict: all three pairs pass.** Every pair is separated by at least two axes (§11C.1), and the
swap test fails in the direction of *the kit becoming unusable*, not merely *suboptimal* — which is
the strongest form of the test.

### 11C.3 Identity survival after the tag correction (the (a)-vs-(b) decision evidence)

The question the correction had to answer: **does expressing identity through mechanic tags alone
still yield three distinct identities, or does (a) collapse two creatures together?** The axis table
(§11C.1) is unchanged — none of its seven axes is a tag — so the separation above survives by
construction. What had to be re-checked is the *tag* partition, which is what P-2's predicate reads.

| Creature | Identity tags (§10.4.2) | Distinct? | Creature-bound feeder for the primary tag (T-3) | Pairwise distinct on leading two tags? |
|---|---|---|---|---|
| **Emberling** | `element:fire`, `dot`, `area` | yes | `pyre_cataclysm` (`element:fire`), `up_ember_attunement` | vs Aquafin ✅ / vs Thornback ✅ |
| **Aquafin** | `multiElement`, `sustain`, `mobility` | yes | `bulwark_tide` (`multiElement`), `up_tide_attunement` | vs Emberling ✅ / vs Thornback ✅ |
| **Thornback** | `summon`, `area`, `dot` | yes | `verdant_maw` (`summon`), `up_root_attunement` | vs Emberling ✅ / vs Aquafin ✅ |

**Three distinct identities survive (a).** The evidence, in three parts:

1. **No two sets are equal**, and no two share a leading pair — `{element:fire, dot}` vs
   `{multiElement, sustain}` vs `{summon, area}`. Under `R-10.6`'s intersection test this means each
   creature's distinctive pool differs from both others'.
2. **Partial overlap is retained, not eliminated.** Emberling and Thornback share `dot` + `area`;
   Aquafin and Thornback share `sustain`. This overlap is *legal* and *intended* — `R-10.6` reads
   intersection, not equality, so a shared tag means a shared offer line, not a shared identity. The
   earlier revision treated overlap as failure; it is not, and eliminating it entirely would require
   the very vocabulary split §11A.4 escalation (c) asks `01` to consider.
3. **The exclusivity that matters is the creature-bound one.** Each creature's *primary* tag
   (`element:fire` / `multiElement` / `summon`) is carried by its ultimate and its trait — both
   creature-bound records — so each creature can always reach a record naming its own primary tag even
   before drawing any pool upgrade. That is **T-3**, and it is what makes the partition bite in play
   rather than only on paper.

**What (a) costs, stated honestly.** Two things, neither fatal:

- **`element:*` is not an identity axis.** Only Emberling has one. A player cannot say "the Water
  character" and have it mean a tag — they say "the sustain/pierce character". The theme is still in
  the fiction (`R-6.5` damage) and in the design (§11B.1's Theme row), just not in the tag set.
- **Aquafin's `mobility` tag is the weak link.** Its feeder is `swift_stride`, a generic MVP record
  rather than a creature-bound one, so that third tag is the least distinctive of the nine. It does
  not break the partition — `mobility` still separates Aquafin from both others — but it is the first
  element to revisit if `01` rules (b) in §11A.4.

**Conclusion: (a) is sufficient, so (b) is not taken.** Per the dispatch, (b) is used only if (a)
collapses two creatures into the same identity; it does not. The `01` escalation (§11E.4 E5) is
therefore raised as a **rulebook gap to record**, not as a blocker this document waits on — the design
is authorable and loadable today.

---

## 11D. Fallback-domination check (R-9.11)

`R-9.11` (`01:425`) fills any shortfall below `CHOICE_COUNT` from a ladder: *(1) any attribute upgrade
not yet at max level; (2) `fallback_heal`; (3) `fallback_essence`.* A pool smaller than three would
mean **the fallback is on every screen**, and the creature's identity would be invisible in play.
The check below counts the **non-`["any"]` eligible** records per creature, then the **full** eligible
pool including the `["any"]` tier, at the point where the run has the fewest options (run start,
before any level-up).

| Creature | Identity-tagged records (from §11B) | `["any"]` tier (P-3) | **Total eligible at run start** | Fallback slots per screen | Verdict |
|---|---|---|---|---|---|
| **Emberling** | 7 (§11B.2 table) | 5 attribute + 8 `AbilityUpgrade` + 2 fallback | **≥ 20** | **0** | ✅ no domination |
| **Aquafin** | 7 (§11B.3 table) | same | **≥ 20** | **0** | ✅ no domination |
| **Thornback** | 7 (§11B.4 table) | same | **≥ 20** | **0** | ✅ no domination |

> **Re-measured 2026-10-30 (G3) after the tag correction; before/after reported.** The tag correction
> changed these counts, and pretending otherwise would be the exact dishonesty `AGENTS.md` §6 forbids.
>
> | Creature | non-`["any"]` records **before** | **after** | Total **before** | **after** | Δ cause |
> |---|---|---|---|---|---|
> | Emberling | 7 | **7** | **≥ 20** | **≥ 20** | no tag change (Emberling's set was already legal) |
> | Aquafin | 6 | **7** | **≥ 19** | **≥ 20** | `swift_stride` enters via the new `mobility` identity tag |
> | Thornback | 6 | **7** | **≥ 19** | **≥ 20** | `stone_eruption` enters via its `area`,`dot` tags |
>
> **Neither count moved down.** Both moved up by one, so the conclusion (zero fallback slots, no
> domination) is unchanged and the `≥` honesty marker is retained for the same reason as before — the
> `["any"]` tier's per-record `compatibleTags` is still checklist-authored, not record-authored. The
> widening is a **consequence** of `element:water`/`element:earth` matching nothing: replacing an inert
> tag with a real one necessarily admits the records that carry the real tag. §11B.3 and §11B.4 each
> state their widening in place rather than leaving it to be discovered here.

**Why the `["any"]` tier may be counted, by citation.** `R-10.6` (`01:458`) makes an upgrade eligible
when its `compatibleTags` *"intersects the creature's tags **or is `["any"]`**"* — the disjunction is
explicit, so a `["any"]` record is eligible for **every** creature. `04` §7.6 requires the attribute
upgrades and the `R-9.11` fallback pair to exist, and `11` §5.4's worked rows author them
`compatibleTags: ["any"]` (`up_attr_damage`, `fallback_heal` in `11` §5.4). Counting them is therefore not an optimistic
assumption; it is what the predicate says. **P-3 restates it deliberately.**

**The measurement, stated honestly.** The counts above are **≥** counts, not exact ones, because
`04` §7.6 fixes the *roster* while the per-record `compatibleTags` for the attribute upgrades
and the per-ability `AbilityUpgrade` records are **not yet authored as records** — §7.6 lists them as
checklist rows. The margin is not close: even if **every** new record in §11B.6 were excluded and the
`["any"]` tier were the *only* thing left, `5 attribute + 2 fallback = 7 ≥ CHOICE_COUNT = 3`, so the
fallback ladder fills **zero** slots and cannot dominate **by construction**. The identity records
only widen the pool.

**The one creature that would have failed, recorded for the reviewer.** Under the naive reading
checked in §11A — a creature whose `tags` are copied from its starter's `synergyTags`, with **no**
`["any"]` tier authored — **Aquafin's non-`any` eligible pool is 2** (`frost_shard`, `stone_skin`),
which is **below `CHOICE_COUNT = 3`**, so `R-9.11` would fill **1 of 3 slots on every single level-up
screen (33%)**. That is exactly the invisible-identity failure the instruction asks to check for, and
it is why P-3 (every creature keeps the `["any"]` tier) and the §11E.1 hand-off are **required**, not
optional. Emberling's would have been 4 and Thornback's 4.

**And the failure that was actually shipped, recorded beside it.** There was a second way to starve a
creature, and the earlier revision did not check for it: a creature whose identity tag is **not in the
vocabulary at all**. `element:water` and `element:earth` match **zero** records
(`grep -c 'element:water' docs/design/11-content-schemas.md` → `0`; same for `element:earth`), so
Aquafin's and Thornback's distinctive pools were **0**, not 2 and 4 — and the record would have failed
`11` §5.1's membership check at load before any of it mattered. The P-3 `["any"]` floor would still have
prevented `R-9.11` domination, which is why this defect was **invisible in the fallback arithmetic**:
the numbers looked healthy (`≥ 19`) while the identity was empty. **A pool-size check alone cannot
detect an inert tag** — §10.4.2's **T-2** (every creature tag is carried by ≥ 1 MVP record) is the
check that can, and it is now an authoring rule rather than an unstated hope.

---

## 11E. Hand-offs and escalations

### 11E.1 Hand-off to `11` (content schemas) — `compatibleTags` authoring rule

**`11` must add, as a validator rule on `UpgradeDef` (`11` §5.4) and `EvolutionDef` (`11` §5.5):**

1. **No `["any"]` on identity records.** A new validation rule: a record in the `NewAbility` or
   `Passive` category **may** author `["any"]`, but the registry reports a **content warning** when
   *every* non-attribute, non-fallback record is `["any"]`, because that state makes `R-10.6`'s
   `characterCompatible` predicate inert and the three creatures indistinguishable (§11A.2). This
   mirrors the existing warning style at `11` §5.3 (*"this is not a hard error but is reported as a
   content warning"*).
2. **The creature-tag universe assertion already exists** (`11` §5.1 — *"every `compatibleTags` entry
   across the whole registry must be a member of some character's `tags` (or `"any"`)"*) — it must be
   run against the **authored** tag sets in `11E.2`, or a tag authored here with no creature carrying
   it becomes a load error.
3. **`11` §5.1's closed-vocabulary check must be run on `synergyTags` too, not only on `tags`.**
   `11` §5.1 currently fails a `CharacterDef` whose `tags` contain *"a member outside the closed
   R-10.13 vocabulary"*, and `11` §4.6 states the closure for `synergyTags` — but §11B.6's corrections
   show the failure mode landed in **both** arrays (`tide_lance`'s and `frost_shard`'s `synergyTags`
   carried the invented `element:water`). `11` §4.6 should assert the same membership check on
   `AbilityDef.synergyTags` and `UpgradeDef.synergyTags` as a **load error**, so a non-member tag
   cannot be authored here again. This is the check that would have caught this defect at load time;
   without it the defect is only catchable by reading, which is how it survived a review round.

### 11E.2 Hand-off to `11` — the three `CharacterDef` records

`11` §5.1 owns the record shape. **Add these three records** (`content/creatures/data/`); only the
fields `04` owns are given here. `baseMaxHealth`, `baseMoveSpeedMult` and `statModifiers` are
**`01`-owned numbers this document must not invent** — they are left to `11`/`01` (§11E.4, E2).

| Field (`11` §5.1) | `emberling` | `aquafin` | `thornback` |
|---|---|---|---|
| `id` | `emberling` *(exists, `11` §5.1's example record)* | `aquafin` | `thornback` |
| `tags` | `["element:fire","dot","area"]` | `["multiElement","sustain","mobility"]` | `["summon","area","dot"]` |
| `startingAbilityId` | `cinder_bolt` *(exists)* | `tide_lance` *(exists)* | `bramble_sweep` *(exists)* |
| `passiveTraitId` | `ember_attunement` *(exists as a name, `11` §5.1's example — record missing)* | `tide_attunement` | `root_attunement` |
| `ultimateId` | `pyre_cataclysm` *(exists)* | `bulwark_tide` *(exists)* | `verdant_maw` *(exists)* |
| `unlockRequirementId` | `unlock_emberling` *(exists)* | `unlock_aquafin` | `unlock_thornback` |
| `modelId` | `mdl_emberling` *(exists, `11` §5.1.1's example record)* | **`16`'s call** (`16` §4.1 marks it `TBD`) | **`16`'s call** |

> **Note for `11`:** `11` §5.1's example currently sets `passiveTraitId: "ember_attunement"` on the Emberling
> example, but **no `UpgradeDef` of category `Passive` with that id exists in any document**
> (`grep -rn "ember_attunement" docs/design/` → `11` §5.1's example only). `11` §5.1 requires
> *"`passiveTraitId` → an `UpgradeDef` of category `Passive`"*, so the existing example **does not
> load**. §11B.6 authors the record.

> **Note for `11` — the `tags` row is the corrected one.** Every member above is an `R-10.13` tag
> (`01:477`). The previous values — `element:water` and `element:earth` — are **not** `R-10.13`
> members, would have matched **zero** records under `R-10.6`'s intersection gate, and would have
> failed `11` §5.1's closed-vocabulary check at load. `11` §5.1's universe assertion must be run against
> **these** sets: see §11E.1 item 3, and note that the assertion is bidirectional — a creature tag no
> record carries is now a design error (**T-2**, §10.4.2), not merely a dead entry.

### 11E.3 Hand-off to `11` — the six new records `04` §11B authors

| id | category | `synergyTags` | `compatibleTags` | Owner of the *design* | `11` must add |
|---|---|---|---|---|---|
| `up_ember_spread` | `NewAbility` | `["element:fire","area","dot"]` | `["element:fire","area"]` | `04` §11B.2 | the `UpgradeDef` row + its `AbilityDef` |
| `up_aqua_current` | `NewAbility` | `["multiElement","sustain"]` | `["multiElement","sustain"]` | `04` §11B.3 | idem |
| `up_thorn_quagmire` | `NewAbility` | `["area","summon"]` | `["area","summon"]` | `04` §11B.4 | idem |
| `up_ember_attunement` | `Passive` | `["element:fire","dot"]` | `["element:fire","dot"]` | `04` §11B.2, §11B.6 | idem (satisfies `11` §5.1's example) |
| `up_tide_attunement` | `Passive` | `["multiElement","sustain"]` | `["multiElement","sustain"]` | `04` §11B.3, §11B.6 | idem |
| `up_root_attunement` | `Passive` | `["summon"]` | `["summon"]` | `04` §11B.4, §11B.6 | idem |

Every array above contains only `R-10.13` members. `compatibleTags` is given separately from
`synergyTags` where the two differ, because `11` §4.6 distinguishes them and `up_ember_spread`'s two
arrays are deliberately not identical (it weights toward `dot` as well as gating on `area`).

The three evolution `Special` carriers and `EvolutionDef` records (`evo_cinderstorm`,
`evo_deep_current`, `evo_rootnetwork`) are `04` §9-owned; §11B.5 specifies their recipes and
`11E.5` is the escalation that must clear before they can be authored.

### 11E.4 Escalations to `01` (rulebook gaps — **no new `R-*` ID is proposed by this document**)

**E1 — `compatibleTags` and `synergyTags` share one vocabulary.** Full statement in §11A.4.
Quoted line: `01:477` *"The upgrade pool must support the eight archetypes in init brief §5.5 via
`synergyTags` on upgrades (`element:fire`, `crit`, `summon`, …)"* against `11` §4.6
*"`synergyTags: string[]` — the `04` §10 offer-weighting vocabulary. Closed set (`element:*` +
`crit|summon|sustain|mobility|area|dot|multiElement`, R-10.13)."* Two arrays, one token space.
**Design proceeds on resolution (a)** — mechanic tags as the identity key; see E5, which is the
sharper form of the same gap.

**E2 — no `01`-owned number exists for the three creatures' base stats.** `R-15.8` (`01:756`) fixes
the *shape* and the cap (`CREATURE_STAT_MULT_MAX`, `01:1025`) but the per-creature values are content.
`11` §5.1 authors Emberling's as *example* values (`baseMaxHealth: 100`,
`baseMoveSpeedMult: 1.05`). §11B deliberately **inlines no number** for `aquafin`/`thornback`.
**Requested of `01`:** confirm whether `11`'s Emberling values are normative or illustrative, and
whether Aquafin/Thornback base stats are `01`'s numbers or free content within `R-15.8`'s cap.

**E3 — `passiveTraitId` has no definition site for any creature.** `11` §5.1 requires
*"`passiveTraitId` → an `UpgradeDef` of category `Passive`"*; `11` §5.1's example names `ember_attunement`;
no such record exists (`grep` above). §11B.6 authors the **design**; `11` must author the **record**
(`11E.3`). Flagged rather than papered over.

**E4 — `UnlockDef` ids for `aquafin`/`thornback`.** `05` §10.6 fixes the
unlock *triggers* (`bossDefeat guardian_rootbeast`, `stageCompletion classic`) but the `UnlockDef`
**ids** are `05`'s/`11` §5.16's. §11E.2 uses `unlock_aquafin`/`unlock_thornback` as placeholders
pending `05`'s confirmation.

**E5 — `R-10.13`'s tag vocabulary contains one element tag, which cannot express multi-creature
element identity.** *(Raised 2026-10-30, G3. This is the rulebook gap behind the defect §10.4.1
measures.)* **No `R-*` ID is proposed and no tag name is invented here** (`AGENTS.md` §1 — `01` owns
the vocabulary).

*The gap.* `R-10.13` (`01:477`) defines **exactly eight** tags, verbatim: `element:fire`, `crit`,
`summon`, `sustain`, `mobility`, `area`, `dot`, `multiElement`. `element:` occurs **once** in the
whole rulebook, and it is `element:fire`. `R-6.5` (`01:286`) declares **six** damage elements
(`Physical`, `Fire`, `Water`, `Lightning`, `Earth`, `Shadow`), and the brief requires **three**
creatures (`R-15.7`) with distinct build identities. A one-member element vocabulary cannot
name three distinct element identities, and `R-10.6` (`01:458`) makes `characterCompatible` a **hard
gate** built from those tags — so a creature declaring an element tag outside the eight matches
**zero** records (`R-10.9`, `01:464`) and can **never** be offered an element-keyed upgrade.

*The measured failure.* `element:water` (Aquafin) and `element:earth` (Thornback) were authored in an
earlier revision of this document. `grep -c 'element:water' docs/design/11-content-schemas.md` → **0**;
same for `element:earth`; `grep -rn 'element:lightning\|element:shadow' docs/design/` → this document
and `OWNER-REQUIREMENTS.md` only, **no content record anywhere**. Their distinctive pools were empty
and `11` §5.1's validation rules would have rejected the records at load.

*Why this is `01`'s decision and not this document's.* This document owns no rule ID (preamble:
*"Rule IDs owned: none"*) and may not enlarge a closed vocabulary. `AGENTS.md` §1's rule for a missing
**number** — *"If prose needs a value that has no ID, that is a rulebook gap — raise it"* — applies
identically to a missing **term**.

*Options for `01`'s owner. This document takes none of them; it proceeds on (a), which needs no
decision.*

| # | Option | Consequence | This document's status |
|---|---|---|---|
| **(a)** | Do nothing; express creature identity with the eight **mechanic** tags, and accept that only `Fire` has a tag | Legal today, no rulebook change, fully reversible. Cost: `element:*` is not an identity axis, so a creature cannot be identified *by element* in tags — only in fiction (`R-6.5` damage) | **Taken.** §10.4.1/§10.4.2, §11B; three distinct identities verified in §11C.3 |
| **(b)** | Widen `R-10.13` with one tag per `R-6.5` damage element (or per element the owner wants nameable) | Makes multi-creature element identity expressible. Needs a decision on whether `element:*` mirrors `R-6.5` exactly, including `Physical` (which §10.1 treats as the untyped default carrying **no** tag) | **Escalated.** If ruled, only §11E.2/§11E.3 token arrays change; §11B's playstyle, axis and evolution tables survive unchanged |
| **(c)** | Split the vocabularies — a per-creature identity namespace distinct from the eight archetype tags | Resolves §11A.4's crossed-arrays problem at the root (`R-10.13`'s membership is closed, so this is a rulebook change). Larger change surface: touches `11` §5.1/§5.4/§5.5 validators | **Escalated.** Not needed for the MVP to load; the identity partition holds without it |

*What `04` asks of `01`, concretely:* rule on (a)/(b)/(c). **(a) is already implemented and the MVP
loads under it**, so this escalation is **not** a blocker and `04` does not wait on it. If (b) or (c)
is ruled, `04` §10.4.1/§10.4.2 are the sections to amend, and §11E.1's membership assertion is the
check that must be updated with them.

> **A meta-finding for the reviewer, recorded because it is the reason this defect shipped.** The
> earlier revision **read `R-6.5`'s six damage elements as if they were `R-10.13`'s tag vocabulary** —
> a plausible inference, since both are closed sets of element names in the same rulebook, and the
> only signal against it is that `R-10.13`'s list happens not to contain them. Nothing in `01` states
> the relation between the two sets. **Requested of `01`, alongside the options above: state the
> relation explicitly** — that `R-6.5`'s `Element` enum (`11` §4.5) is a *damage* type and `R-10.13`'s
> `synergyTags` is a *build-archetype* vocabulary, and that `element:fire` is a coincidental
> one-member overlap rather than a naming convention. That sentence, wherever `01` chooses to put it,
> is what makes this class of error a load failure (`11E.1` item 3) instead of a design surprise.

### 11E.5 Escalation that already exists and now blocks §11B.5 — the evolution output gap

`04` §9.6 already raises that `recipe.outputAbilityDefId: "inferno_maelstrom"` has **no
`AbilityDef` definition site** and that the MVP evolution therefore **cannot load**.

**Resolved for the MVP entry, still open for the other three (G4, 2026-10-30).** §9.5.1 now authors
`inferno_maelstrom` as an evolution-exclusive `AbilityDef`, so the **one required MVP evolution**
(§9.5, init brief §20.1) loads and M3's `Must resolve` (`11` §5.5) is satisfiable. That closes the
MVP-reachability half of this escalation and **only** that half: §11B.5's `evo_cinderstorm`,
`evo_deep_current` and `evo_rootnetwork` each still name an output `AbilityDef` that no document
defines, and §11B.5 already marks them design-only pending §11E.5 and defer them as Phase-3 content
(§14). Authoring those three outputs now would be **new scope** (`R-10.15` bounds the MVP's ability
count and §11B.5 defers them), so this document does not author them; the escalation stands for
them, narrowed to Phase-3 recipes.

---

## 12. Determinism

All randomness in this document draws from **named streams** of R-16.1, never a shared source (R-16.2, R-16.3). This document introduces **no new stream**. Stream names are reused verbatim from `01-core-rules.md` (R-16.1) — `02-simulation.md` does not yet exist; when it is written it must not renumber these.

| Operation | Stream | Rule | Notes |
|---|---|---|---|
| Rarity walk + within-tier draw | `STREAM_CHOICE` | R-10.5, R-16.1 | the offer generator's only draw source |
| Offer generation / reroll | `STREAM_CHOICE` | R-9.9, R-9.10 | reroll is a fresh draw from current state |
| Fallback shortfall fills | `STREAM_CHOICE` | R-9.11 | same walk |
| Evolution resolution | **none** | §9.4 | pure function of `(build, recipes)`; order by priority then id |
| Status-proc rolls inside abilities | `STREAM_COMBAT` | R-8, R-16.1 | ability `statusApplications[].chance` |
| Crit rolls inside abilities | `STREAM_COMBAT` | R-6.3 | per damage instance |
| Projectile spread/jitter | `STREAM_COMBAT` | R-5.10 | per projectile emission |
| Summon spawn placement | `STREAM_SIM` | R-5.16, R-16.1 | via the spawn placement path |

Determinism guarantees this document must uphold:
- `generateOffers` is a pure function of `(input, STREAM_CHOICE copy, content)`; it returns the advanced stream state (§8.2 step 7).
- Slot assignment, evolution resolution, and upgrade application are RNG-free and iterate in ascending id order (R-16.4).
- The replay hash covers `AbilityInstance` deterministic fields, the slot arrays, and the per-run applied-count map (`world.progression.appliedCounts`, `R-16.5` step 4). **Satisfied (task 49):** the slot arrays live on `world.slots` (`02` §2.2) and fold at the `R-16.5` step-4 tail (`02` §7.4 step 4b), alongside the applied-count map; the `AbilityInstance` `defId`, slot index, level (R-10.8), evolved flag (R-10.12) and persisted cooldown (R-5.17) each fold.
- Content version is folded into the hash seed (R-16.8), so a catalogue change invalidates old replays deliberately.

---

## 13. Traceability

Each in-scope rule ID → the section of this document that implements it → the module/file that will own the code (module names per the charter §2.3 layer model; physical paths follow init brief §19, mapped to layers).

| Rule ID | Subject | Section | Owning module / file |
|---|---|---|---|
| R-5.1 | ability slots | §5.2, §7.4 | `sim/upgrades/slot-manager.ts` |
| R-5.2 | starting loadout | §5.3, §11B | `sim/abilities/instance-factory.ts` |
| R-5.1 | ability slots (per-creature kit) | §5.2, §7.4, §11B.1 | `sim/upgrades/slot-manager.ts` |
| R-5.3 | interval vs cooldown triggers | §2.2, §4.3 | `sim/abilities/behaviors/*` (per factory) |
| R-5.4 | no global cooldown | §5.2 | `sim/abilities/ability-system.ts` |
| R-5.5 | fire ordering | §4.3 (contract r2) | `sim/abilities/ability-system.ts` |
| R-5.6 | targeting strategies | §2.3 | `sim/abilities/targeting.ts` (+ `03-combat.md` owns the strategies) |
| R-5.7 | range / LoS | §2.3 | `sim/abilities/targeting.ts` |
| R-5.8 | projectile motion | §2.5, §4.1 | `sim/abilities/behaviors/projectile.ts` |
| R-5.9 | projectile speed / lifetime | §2.5 | `sim/abilities/behaviors/projectile.ts` |
| R-5.10 | spread / count | §2.7, §4.1 | `sim/abilities/behaviors/projectile.ts` |
| R-5.11 | pierce / collision | §2.7, §5.2 | `sim/abilities/behaviors/projectile.ts` |
| R-5.12 | multi-hit | §2.7, §4.1 | `sim/abilities/behaviors/*` |
| R-5.13 | area of effect | §2.4, §4.1 | `sim/abilities/behaviors/{aoe_burst,aura,ground_zone}.ts` |
| R-5.14 | trigger ordering | §4.3 (contract r1) | `sim/abilities/ability-system.ts` (events; `03-combat.md` owns pipeline) |
| R-5.15 | ultimates | §2.2, §3.2 | `sim/abilities/ability-system.ts` |
| R-5.16 | summons | §2.8, §4.1 | `sim/abilities/behaviors/summon.ts` |
| R-5.17 | cooldown persistence | §5.2, §9.3 | `sim/abilities/ability-system.ts` |
| R-9.6 | level cap (XP context) | §6.2 (ability cap only) | `sim/upgrades/level-cap.ts` |
| R-9.8 | level-up choice gen (trigger) | §8.2 | `sim/upgrades/offer-generator.ts` |
| R-9.9 | choice generation | §8.2 | `sim/upgrades/offer-generator.ts` |
| R-9.10 | rerolls / banishes / skips | §8.3 | `sim/upgrades/offer-generator.ts` |
| R-9.11 | fewer than three valid choices | §8.2 step 5 | `sim/upgrades/offer-generator.ts` |
| R-10.1 | upgrade categories | §7.2 | `content/upgrades/`, `sim/upgrades/upgrade-system.ts` |
| R-10.2 | rarity tiers | §8.1 | `content/upgrades/` |
| R-10.3 | rarity weights | §8.1 | `sim/upgrades/rarity.ts` |
| R-10.4 | fortune modifier | §8.1 | `sim/upgrades/rarity.ts` |
| R-10.5 | draw algorithm | §8.2 | `sim/upgrades/offer-generator.ts` |
| R-10.6 | eligibility predicates | §8.2 step 1, §7.5 | `sim/upgrades/eligibility.ts` |
| R-10.7 | apply semantics | §6.3, §7.3 | `sim/upgrades/upgrade-system.ts` |
| R-10.8 | level caps | §2.9, §6.2 | `content/`, `sim/upgrades/level-cap.ts` |
| R-10.9 | slot-limit behaviour | §5.3, §7.4 | `sim/upgrades/slot-manager.ts` |
| R-10.10 | prerequisites | §7.1, §7.5 | `sim/upgrades/eligibility.ts` |
| R-10.11 | application | §6.3, §7.3 | `sim/upgrades/upgrade-system.ts` |
| R-10.12 | evolution system | §9 | `sim/upgrades/evolution-resolver.ts` |
| R-10.13 | build archetypes / tags | §10, §10.4.1, §10.4.2, §11, §11A, §11B, §11C.3 | `sim/upgrades/offer-generator.ts` (weighting) |
| R-10.14 | data-driven requirement | §1, §4.4 | `sim/abilities/behaviors/registry.ts` (enforcement) |
| R-16.1/16.2 | RNG streams | §12 | `core/rng` (owned elsewhere; consumed here) |
| R-16.4/16.5 | iteration order / hash | §12 | `sim/` state hash (owned by `02-simulation.md`) |

> **Retired row: a duplicate `R-10.6` entry (removed 2026-10-30).** This table previously carried a
> **second** `R-10.6` row — `| R-10.6 | character compatibility (per-creature pools) | §11A.1, §11A.3 (P-1…P-3), §11B, §11C.3, §11D | sim/upgrades/eligibility.ts |` —
> sitting between `R-10.13` and `R-10.14`, with a subject label that disagreed with the real one. **It
> was a duplicate, not a rulebook gap**, and it is deleted rather than renumbered (`AGENTS.md` §1: a
> rule ID is never reused and never renumbered).
>
> **Evidence for the decision (duplicate row, not a missing rule).** The audit flagged this as needing
> a decision because `01` §10 has no *standalone* per-creature-compatibility rule. It does not need
> one: per-creature compatibility is **already inside `R-10.6`'s body**. `01:452`–`458` defines
> `R-10.6` as *"Eligibility predicates. An upgrade is eligible iff **all** hold:"* followed by six
> bullets, the last of which is *"it is `characterCompatible` with the current creature
> (`compatibleTags` intersects the creature's tags or is `["any"]`)"* (`01:458`). So the concept the
> duplicate row named is **defined**, by the same rule ID it duplicated — which is precisely why the
> two rows collided on one ID. The correct row in §13 (*"`R-10.6` | eligibility predicates |
> §8.2 step 1, §7.5"*) already points at `§7.5`, the section that specifies the compatibility
> predicate in this document; `§11A.3`'s P-1…P-3 and `§11B` **refine** that predicate's authoring
> without adding a rule. Two rows, one ID, one subject: a duplicate.
>
> **Why the row is not evidence of a gap.** A rulebook gap is *silence* (`AGENTS.md` §8). Here `01` §10
> is **not** silent — it names `characterCompatible` and `compatibleTags` and makes compatibility a
> hard gate inside `R-10.6`. What that gate cannot express is *element* identity across three
> creatures, and **that** gap is already escalated, in the right place, as **§11A.4 E1** and
> **§11E.4 E5** (which requests only that `01` state the relation between `R-6.5`'s `Element` enum and
> `R-10.13`'s `synergyTags`). **No new `R-*` ID is proposed here and none is needed.** Deleting the
> duplicate loses nothing: every section it cited (`§11A.1`, `§11A.3`, `§11B`, `§11C.3`, `§11D`) is
> still reachable from this document's own §11 headings, and the surviving `R-10.6` row keeps
> `sim/upgrades/eligibility.ts` as the owning module.
>
> **The defect class, recorded where it happened.** The duplicate survived because a second row was
> **appended with the wrong subject** rather than merged into the first — and because a count that
> says *"14 of 14"* over a table that happens to hold 15 physical rows never fails a *grep*. A
> duplicate row is invisible to ID-coverage counting (the ID resolves) and visible only to a
> **row-count-vs-distinct-ID** check, which is why the fix above states both figures.

Coverage: **17 of 17 R-5.\* rules**, **5 of the in-scope R-9.\* rules** (9.6, 9.8, 9.9, 9.10, 9.11), and **14 of the 15 R-10.\* rules** (`R-10.1`–`R-10.14`). Every row names a file; no rule this document claims is unimplemented by it.

**`R-10.15` (MVP content counts) is covered in prose, not by a row — deliberately.** `01` §10 defines **15** `R-10.*` rules as of 2026-10-30; this table carries **14** distinct rows. The missing one is `R-10.15` — *"**MVP content counts.** The MVP ships exactly `MVP_STANDARD_ABILITY_COUNT = 8` standard abilities and `MVP_PASSIVE_UPGRADE_COUNT = 5` passive upgrades"* (`01:481`). That rule is a **scope ceiling, not behaviour** (`01:481`: *"These are **scope ceilings, not behaviour**"*), so it has no implementation site in this document's two layers and correctly has no row here: the counts it bounds are the content-authoring budget §7.6's checklist consumes, and the catalogue size it fixes is checked at the Phase-2/3 exit gates, not in a module. If those counts are ever enforced in code, the owning module is `content/` validation (`11-content-schemas.md`), not `sim/`.

> **Why this line was stale — the defect class, recorded where it happened.** The earlier revision of this sentence read *"**14 of 14** R-10.\* rules"* and *"**4** of the in-scope R-9.\* rules (9.6, 9.8, 9.9, 9.10, 9.11 — **5**)"*. Both figures were wrong, and both failed **silently**. `R-10.15` was **appended to `01` §10 after this document was written** — `AGENTS.md` §1 requires new rules to append (*"New rules append to the end of their section"*), so appending never breaks a *citation*, but it does invalidate a **hard-coded count** that a consumer keeps. The `R-9.*` figure contradicted its own enumerated list **on the same line**. And the sentence closed with *"no rule is unimplemented by this document"* — it **self-certified**, which is exactly why no reader re-checked it by inspection. Two lessons, both applied here: a count of another document's rules is a **derived** figure that must be re-measured whenever the owner changes, and a completeness claim must never be stated in a form that discourages the check that would falsify it (`07-ARCHITECTURE-REVIEW.md` §3a: cite by ID, never by a number you copied).

---

## 14. What this document does not own

- **Combat math.** The damage pipeline (additive → multiplicative → crit → DR → resistance → shield → apply → events), status-effect stacking/immunity, targeting strategy *semantics*, projectile collision, and trigger ordering **resolution** live in `03-combat.md` (R-6, R-8, R-5.7, R-5.14). This document specifies what an ability's packet *is* and when it fires; it does not compute the number.
- **Schemas and validation.** The JSON/TS wire format, JSON-Schema, versioning, and load-time validation of every record in §2, §7, §9 are `11-content-schemas.md`. This document fixes the *shape*; that document fixes the *format* and the validator that rejects malformed evolutions (R-10.12) and unknown behaviour kinds (R-18.16).
- **Sim architecture.** Tick loop, ECS storage, the state hash, and the stream seeding are `02-simulation.md` and the charter §2.6. This document consumes those seams and adds none.
- **Presentation.** Ability VFX, evolution reveal, card layout, and the level-up overlay are `09-presentation.md` and `08-ui-ux.md`. This document emits the events they consume (`UpgradeApplied`, `AbilityEvolved`).
- **Meta progression.** Permanent upgrades and creature unlocks are `05-progression-meta.md` (R-15); this document only reads the `fortune` stat (R-10.4) and the creature `compatibleTags`.

---

## Deferred (needs a decision)

1. **Full evolution recipe list beyond the MVP entry.** The shape (R-10.12) and one entry (§9.5) are fixed. Additional recipes (e.g. `voltaic_arc` chain, `stone_eruption` zone evolutions) are content. Minimal default: ship the single `evo_inferno_maelstrom` entry for MVP.
2. **Attribute upgrade roster and exact magnitudes.** Five base-stat attribute upgrades are required (§7.6) but their per-level values are not frozen here; they live in content and are capped by R-10.8. Needs the content pass to match `01-core-rules.md`'s scaling pools (R-6.2).
3. **Per-ability `levelDescriptions` copy.** The `upgradeTrack` `effectText` strings are authored per ability; only the mechanism is specified (§2.9). Minimal default: generated from the track deltas.
4. **`bounceCount` behaviour semantics.** The field exists (§2.7) with an MVP default of 0 (unused). Retarget rule for bouncing projectiles is deferred; needs a decision if a bouncing ability is added.
5. **Charged-cooldown abilities.** `charges` is declared (default 1) but the MVP does not author an ability using >1 (R-5.3 defines single cooldown). Needs a decision before a charged ability ships.
6. **Per-creature `compatibleTags`.** **Closed 2026-10-30 (G2), corrected 2026-10-30 (G3) — see
   §11A–§11E.** The three MVP creatures' full identity tag sets, pools, exclusions, evolution paths
   and pairwise difference test are now specified in §11B–§11C; the `CharacterDef` records are handed
   to `11` (§11E.2) and the `compatibleTags` authoring rule to `11`'s validator (§11E.1). **The G2
   tag sets were not loadable** — they authored `element:water`/`element:earth`, which are not
   `R-10.13` members (§10.4.1); G3 replaced them with mechanic tags and added §10.4.2's T-1…T-4
   authoring rules. What remains open is not this document's: **E1** (§11A.4, the crossed tag
   vocabularies), **E2** (no `01`-owned base-stat numbers for `aquafin`/`thornback`), **E3**
   (`passiveTraitId` records undefined), **E4** (unlock ids), and **E5** (`R-10.13`'s one-element tag
   vocabulary cannot express multi-creature element identity — raised, with options, and **not**
   blocking: the design proceeds on option (a), which needs no rulebook change). The former text —
   *"the creature tag lists … are content and not enumerated here beyond the three MVP creatures'
   element leanings"* — is superseded.
7. **Second evolution per creature.** §11B.5 specifies four evolution recipes (one existing, three
   new). `04` §9.6's output-`AbilityDef` gap (§11E.5) blocks all three new ones. Minimal default:
   ship `evo_inferno_maelstrom` only, per §9.5, and treat the other three as Phase-3 content.
7. **Evolution offer rarity policy.** §9.1 marks evolutions Epic+ `[DEFAULT]`; whether an armed evolution is *guaranteed* on the next screen or merely weighted is not fixed by the rulebook. Minimal default: weighted like any `Special`.