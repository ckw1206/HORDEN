# 04 — Abilities and Upgrades (the HORDEN build system)

**Status:** authoritative for build math; complete for MVP.
**Owner layer(s):** L1 `content` (all ability/upgrade/evolution definitions, the registry table) and L2 `sim` (ability instances, behaviour factories, offer generation, evolution resolution). Nothing here is `render`, `ui`, or `services`.
**Depends on:** `DESIGN-CHARTER.md` (binding — layer model, §2.4 extensibility contract, §2.6 test seams), `01-core-rules.md` (all numbers, all formulas, all caps — this document cites rule IDs and never restates a value), `docs/horden_spec_and_development_plan_init.md` v1.1 (intent; §4, §5, §17, §20).
**Referenced by:** `03-combat.md` (damage packets and status application produced by abilities), `08-ui-ux.md` (upgrade cards, ability HUD, evolution reveal), `11-content-schemas.md` (the schema + validator for every record in §3, §7, §9, §10), `14-testing.md` (offer-generation and evolution unit tests), `15-roadmap.md` (Phase 2/3 acceptance).
**Rule IDs owned:** none. Every number lives in `01-core-rules.md` (R-5.*, R-9.*, R-10.*, R-16.*). This document implements them and cites them.

Anything marked `[DEFAULT]` is a decision this document made where the rulebook and init brief are both silent; the rationale is the minimal-MVP choice. Items deliberately left open appear in `## Deferred (needs a decision)` at the bottom.

Contents: §1 purpose and the layer split · §2 ability definition model · §3 the eight standard abilities + three ultimates · §4 behaviour registry · §5 runtime ability instance · §6 leveling and the upgrade track · §7 upgrade model + catalogue · §8 rarity and offer generation · §9 evolution · §10 synergy tags · §11 build archetypes · §12 determinism · §13 traceability · §14 what this doc does not own.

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
synergyTags: ["element:water", "sustain"]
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
synergyTags: ["element:water", "sustain"]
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
2. **Apply synergy weighting (before normalisation).** For each eligible upgrade, if any of its `synergyTags` intersects the multiset of tags already present on the player's owned abilities/upgrades, multiply its **tier weight contribution** by `SYNERGY_WEIGHT_MULT` (R-10.13). Implemented as a per-upgrade weight scalar `s(u) ∈ {1, SYNERGY_WEIGHT_MULT}`.
3. **Partition by tier.** Group eligible upgrades by `rarity`. Compute tier probability vector `p(t)` per §8.1 over **tiers that have ≥1 eligible member** (empty tiers drop out and the rest renormalise).
4. **Draw `CHOICE_COUNT` times without replacement** (R-9.8, R-10.5): for draw `i`:
   a. draw `u ∈ [0,1)` from `STREAM_CHOICE`;
   b. walk tiers in **ascending tier order** (Common→Rare→Epic→Legendary) accumulating `p(t)` until cumulative ≥ `u` (a tier with zero eligible members is skipped and contributes 0 width);
   c. within the chosen tier, build its eligible members sorted by ascending `upgradeDefId`, weight each by `s(u)` (default 1), draw uniformly over that sub-vector using the **next** `STREAM_CHOICE` value on the weighted walk in ascending id order (R-10.5, R-16.4);
   d. **remove** the drawn upgrade from the pool and from its tier; if its tier is now empty, recompute the normalised `p(t)` over remaining tiers.
   Ties in weight are broken by ascending `upgradeDefId` (R-9.9).
5. **Degenerate case — fewer valid offers than `CHOICE_COUNT`** (R-9.11). If the eligible pool is exhausted before `CHOICE_COUNT` draws, fill the shortfall from the **fallback pool** in strict order: (1) any `Attribute` upgrade not at `ATTRIBUTE_LEVEL_MAX`, drawn by the same weight walk; (2) else `fallback_heal`; (3) else `fallback_essence`. `fallback_essence` has no cap and no eligibility constraint, so a shortfall is always fillable to exactly `CHOICE_COUNT`. Each fill consumes one `STREAM_CHOICE` draw in the same manner.
6. **Order the result.** Candidate order in the output is **ascending drawn index** (R-9.9) — the UI renders in list order; the sim does not re-sort.
7. **Return `streamAfter`** — the advanced `STREAM_CHOICE` state — so the caller writes it back to the run stream. This makes the whole screen reproducible from `(runSeed, input, drawsSoFar)`.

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

---

## 10. Synergy tags

### 10.1 Vocabulary

The tag vocabulary is fixed by R-10.13 (eight tags) plus element tags. Nothing outside this set may be authored:

```
element tags : element:fire, element:water, element:lightning, element:earth, element:shadow
mechanic tags: crit, summon, sustain, mobility, area, dot, multiElement
```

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
| `tide_lance` | `element:water`, `sustain` |
| `bramble_sweep` | `area`, `sustain` |
| `flame_nova` | `element:fire`, `area`, `dot` |
| `frost_shard` | `element:water`, `sustain` |
| `voltaic_arc` | `multiElement`, `dot` |
| `stone_eruption` | `area`, `dot` |
| `umbral_darts` | `multiElement`, `crit` |
| `flame_core` (passive) | `element:fire`, `dot` |
| `keen_edge` (passive) | `crit` |
| `swift_stride` (passive) | `mobility` |
| `stone_skin` (passive) | `sustain` |
| `broodroot` (passive) | `summon` |

Every tag in the vocabulary is carried by at least one MVP record, so every archetype in §11 has a feeder.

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
- The replay hash covers `AbilityInstance` deterministic fields, the slot arrays, and the per-run applied-count map (R-16.5).
- Content version is folded into the hash seed (R-16.8), so a catalogue change invalidates old replays deliberately.

---

## 13. Traceability

Each in-scope rule ID → the section of this document that implements it → the module/file that will own the code (module names per the charter §2.3 layer model; physical paths follow init brief §19, mapped to layers).

| Rule ID | Subject | Section | Owning module / file |
|---|---|---|---|
| R-5.1 | ability slots | §5.2, §7.4 | `sim/upgrades/slot-manager.ts` |
| R-5.2 | starting loadout | §5.3 | `sim/abilities/instance-factory.ts` |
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
| R-10.13 | build archetypes / tags | §10, §11 | `sim/upgrades/offer-generator.ts` (weighting) |
| R-10.14 | data-driven requirement | §1, §4.4 | `sim/abilities/behaviors/registry.ts` (enforcement) |
| R-16.1/16.2 | RNG streams | §12 | `core/rng` (owned elsewhere; consumed here) |
| R-16.4/16.5 | iteration order / hash | §12 | `sim/` state hash (owned by `02-simulation.md`) |

Coverage: **17 of 17 R-5.* rules**, **4 of the in-scope R-9.* rules** (9.6, 9.8, 9.9, 9.10, 9.11 — 5), and **14 of 14 R-10.* rules**. Every row names a file; no rule is unimplemented by this document.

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
6. **Per-creature `compatibleTags`.** The creature tag lists (used by R-10.6 character compatibility) are content and not enumerated here beyond the three MVP creatures' element leanings.
7. **Evolution offer rarity policy.** §9.1 marks evolutions Epic+ `[DEFAULT]`; whether an armed evolution is *guaranteed* on the next screen or merely weighted is not fixed by the rulebook. Minimal default: weighted like any `Special`.