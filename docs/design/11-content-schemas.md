# 11 — Content schemas, validation and versioning

**Status:** authoritative for content data — the schema of every content type, how it is loaded and validated, how it is versioned, and what happens when it is wrong. Complete for the MVP; a faithful, superset-free echo of `04`, `05`, `06`, and `07`.
**Owner layer(s):** L1 `content` (all definitions, schemas, validators, balance tables). Consumed **read-only** by L2 `sim` through `ContentRegistry` (charter §2.3, `02-simulation.md` §2.3); never imported by L3/L4/L5 except as the frozen registry handoff.
**Depends on:** `DESIGN-CHARTER.md` (binding — §2.1 units/time, §2.3 layer model, §2.4 extensibility, §2.6 test seams), `01-core-rules.md` (every number; cited by ID, never restated), `02-simulation.md` (§2.3 `ContentRegistry` DI seam, §7.2 content-version seed, §10.2 fixture content), `03-combat.md` (status and modifier semantics), `04-abilities-upgrades.md` (§2 ability model, §4 behaviour registry, §7 upgrade model, §9 evolution recipe), `05-progression-meta.md` (§9 permanent upgrade, §10 unlock), `06-enemies-bosses.md` (§2 enemy, §6 elite, §7 spawn director, §8 wave, §9–10 boss + phase script), `07-world-stages.md` (§2 map/region, §3 arena authority split, §6 hazard), and `docs/horden_spec_and_development_plan_init.md` v1.1 (§17 data-driven content, §20 MVP ceiling).
**Referenced by:** `12-save.md` (content-version ↔ save-version contract), `13-performance.md` (pool capacities derived from validated content), `14-testing.md` (the content-validation CI gate and the fixture registry), `15-roadmap.md` (the Phase 2 content-pipeline tasks).
**Rule IDs owned:** none. Every number belongs to `01-core-rules.md` and is cited by ID. This document owns the *wire format*, the *validator*, the *registry*, and the *versioning* of content data.

Contents: §1 purpose · §2 the load-time contract · §3 schema authoring approach and file layout · §4 cross-cutting conventions · §5 the content types (17) · §6 the content registry · §7 content versioning and migration · §8 validation failure policy · §9 balance values separate from logic · §10 authoring workflow · §11 traceability · §12 what this document does not own · `## Deferred (needs a decision)`.

---

## 1. Purpose

`01-core-rules.md` says **what the numbers are**. `02`–`07` say **what each record means** and fix every record's field set. Init brief §17 requires that characters, enemies, abilities, upgrades, stages, and bosses be *data rather than bespoke code*, and that balance values be kept separate from system logic (§9 below). This document is the missing middle: it fixes the **wire format** of every content record, the **validator** that rejects a malformed one, the **registry** the sim reads, and the **versioning** that keeps a stale save honest.

It is authoritative for exactly four things:

1. **Shape and types.** For each of the 17 content types: the TypeScript interface, every field typed, every unit and default stated. Where a sibling doc names a field, this document uses the same name and type; it never renames and never silently drops a field.
2. **Validation.** The load-time checks that must fail a bad record, and the cross-references that must resolve.
3. **Loading and the registry.** How records are collected, ordered, keyed, frozen, and handed to the sim.
4. **Versioning.** The content-version scheme, the stability rule for ids, and the contract with the save schema.

Nothing here invents a mechanic. If a design change requires a new field, it is proposed as a schema addition and flagged in `## Deferred` for the owning sibling to adopt — the schema expresses the siblings, it does not lead them.

---

## 2. The load-time contract

**11.2.1 — Content is validated before a run starts.** The full content set is parsed, validated, cross-referenced, and frozen **once**, at application bootstrap, before any `World` is created and before the first run tick. `createSim(deps)` (`02-simulation.md` §2.1) receives an already-built `ContentRegistry`; it never loads or validates content itself.

**11.2.2 — Invalid content fails fast and loudly.** A single invalid record aborts the load with a structured, multi-error report (every failure, not the first) naming the record id, the field path, the expected shape, and the offending value. It never falls back to a default for a malformed record and never continues with the bad record dropped. R-18.16 states the principle for the specific case of a missing behaviour module ("a content validation error caught at load, not a runtime branch"); this document generalises it to every content type.

**11.2.3 — The sim may assume its inputs are already valid.** Because validation happened at load, the simulation is written against the *validated* types and performs only the defensive checks the rulebook itself mandates at runtime — pool-exhaustion drop (R-18.17), spawn-placement failure (R-18.3), arena saturation (R-18.4), NaN guards on zero-length vectors (R-18.18). It does **not** re-check that `range > 0`, that an id exists, or that an enum member is known; those are load-time facts.

**11.2.4 — The validation / runtime-check boundary.** The split is a rule, not a preference:

| Concern | When checked | Owner | On failure |
|---|---|---|---|
| Field presence, type, range, enum membership, unit sanity | load (before a run) | L1 `content` validator | abort load, loud report |
| Cross-reference resolution (every id points at a real record) | load (after all records are parsed) | L1 registry builder | abort load, loud report |
| Profile/scene preconditions (a `portalAnchor` is on walkable ground, a spawn anchor lies inside `bounds`) | load | L1 registry builder + `07`'s collider generator | abort load, loud report |
| Rulebook-mandated sim-time safety valves (pool/cap/placement/NaN) | per tick | L2 `sim` | drop-and-count, never abort |
| Defensive re-validation of an already-validated field | never | — | a defect if found |

**11.2.5 — No content is read at runtime that was not validated.** A record may not be loaded lazily after the run begins. If a future feature needs runtime-supplied data (a live-ops table, a remote catalogue), it is a *different* mechanism with its own validation and versioning, and it must not enter `ContentRegistry` un-validated.

---

## 3. Schema authoring approach and file layout

### 3.1 The decision

**Approach chosen: TypeScript types as the single source of truth, plus a hand-written runtime validator per type, with the validator bound to the type by a compile-time completeness assertion and by CI round-tripping every shipped record.**

*Why, in two lines.* A schema library (`zod` and friends) would generate both, but the charter pins the runtime stack (§2.5) and forbids adding an unlisted runtime dependency for the MVP; a hand-written validator keeps L1 free of third-party code and gives error messages phrased for designers, not for a parser. The drift risk of "types and validators written twice" is closed mechanically: each type's validator must satisfy `ValidatorOf<T>`, and a Vitest test asserts that every field declared on `T` is produced by the validator (see §3.3), so a type-only change cannot compile-and-pass without the validator following.

*Rejected alternatives, one line each.*

| Option | Why rejected |
|---|---|
| `zod` (or equivalent) generating both type and validator | A new runtime dependency outside the pinned stack (charter §2.5); schema-lib output types are structurally opaque and drift from the hand-authored doc interfaces; heavier cold-start parse for a catalogue that is validated once. |
| Types only, validation by `as` casts | No runtime safety at all; a malformed TS data file compiles and corrupts a run. Defeats §2.2. |
| JSON Schema as the source, types generated by codegen | A build step and a generator to maintain, for a benefit (external tooling) the MVP does not need; the validator would still be a second implementation. |
| Validators only, types by inference | Erases the documented interfaces the sibling docs reference by name; the sim loses its compile-time field guarantees. |

### 3.2 File layout

One directory per content type under `src/content/`, each holding three concerns separately:

```
src/content/
├── registry.ts                  # builds + freezes ContentRegistry (§6)
├── validate/
│   ├── validate.ts              # the shared ValidatorOf<T> contract + error types (§3.3)
│   ├── refs.ts                  # cross-reference resolver (§6.3)
│   └── profile.ts               # scene/arena precondition checks (§2.4 row 3)
└── <type>/                      # one dir per content type (17 total)
    ├── types.ts                 # the TypeScript interface(s) — SOURCE OF TRUTH
    ├── schema.ts                # validate<Type>(record, path): Result — the runtime validator
    ├── index.ts                 # barrel: re-exports types + validator (the module's public surface)
    └── data/                    # the shipped records (§10.1)
        ├── <id>.ts              # one file per record
        └── index.ts             # the collection: exports the record array
```

Naming follows the sibling docs' content directories where they name them (`content/abilities/`, `content/upgrades/`, `content/evolutions/` in `04` §1; `content/enemies/` in `06` §12; `content/maps/verdant_wilds/` in `07` §3.1). The generic `<type>/` above is the *pattern*; the concrete directory names are: `characters/`, `abilities/`, `ultimates/`, `upgrades/`, `evolutions/`, `statuses/`, `enemies/`, `elite-modifiers/`, `bosses/`, `boss-phases/` (§5.10 — phase scripts live with their boss's `data/`), `regions/`, `waves/`, `hazards/`, `drops/`, `meta-upgrades/`, `unlocks/`, `maps/`.

### 3.3 Keeping the two in sync

Three mechanisms, all required:

1. **The constructor is the only path to a value.** Code never writes `const a: AbilityDef = {...}` from raw data. Every record crosses `validateAbilityDef(raw): Result<AbilityDef>` (or throws, §8). Because the only way to *obtain* an `AbilityDef` is through the validator, a field the validator does not know about can never reach the sim, even if it exists on the data file.
2. **A compile-time completeness assertion.** `validate.ts` exports `type ValidatorOf<T> = (raw: unknown, path: string) => Result<T>`. Each `schema.ts` exports `export const validateAbilityDef: ValidatorOf<AbilityDef> = ...`. `ValidatorOf<T>`'s result type is `T`, so if the interface gains a required field the validator's declared return type no longer satisfies it and the build fails — a *type-only* change is a compile error until the validator is updated.
3. **A CI round-trip test.** A Vitest test loads every shipped record, runs its validator, and asserts **zero errors** and **zero unknown keys** (the validator rejects excess properties, §8 class "unknown field"). A second test asserts that removing any single required field from a fixture produces exactly one error at the expected path, so a field cannot be silently ignored. This is the test named in `14-testing.md`'s content-validation gate.

Additionally, each `schema.ts` emits a JSON Schema fragment from the same field table it walks, written to `content-json-schema.json` in CI and diffed; a drifted fragment fails the build. The JSON Schema is a **reporting artefact** for editor autocomplete and external review — the TypeScript validator remains the runtime authority.

---

## 4. Cross-cutting conventions

Every schema shares the conventions below. They are not repeated per type.

**11.4.1 — Ids and namespacing.** Every record has a `id: string` that is a lowercase `snake_case` slug, globally unique, and namespaced by role prefix where the sibling docs already do so: abilities use a free slug (`cinder_bolt`), evolutions `evo_` (`evo_inferno_maelstrom`, `04` §9.5), regions `region_` (`region_verdant_outer`, R-13.1), maps `map_` (`map_verdant_wilds`, `07` §2.1), bosses `guardian_`/`finalboss_` (`06` §2.3). The id is the record's identity, the sort tie-break key (R-5.5, R-9.9), and the reference target. Ids are validated unique across the whole registry (§6.2).

**11.4.2 — The `version` field.** Two levels, both strings:
- Each *data collection file* carries `schemaVersion: string` (§7.1) — the contract version the records were authored against.
- The *registry* carries one `contentVersion: string` (§7.2) — the frozen, sorted, hashed fingerprint of the whole content set, folded into the replay hash seed (R-16.8, `02-simulation.md` §7.2).

Individual records do **not** carry their own `version`; they are versioned by the collection's `schemaVersion` and by the registry's `contentVersion`. Per-record versioning would multiply migration surface for zero benefit at MVP scale.

**11.4.3 — Units.** All authored numbers use **seconds** and **metres** and are never ticks (charter §2.1, R-1.1); `secondsToTicks()` is applied at load. Field names carry the unit as a suffix, and every interface comment states it: `_s` seconds, `_m` metres, `_mps` metres/second, `_mpss` m/s², `_rad` radians, `_deg` degrees, `_mps` for speed, `_mult` dimensionless multiplier, `_frac`/`_pct` fraction (0–1), `_tick` counts of ticks (only in runtime state, never in content), `_hp`/`_damage`/`_essence`/`_xp` the game's scalar resources. Angles are radians in fields the sim reads and degrees only in fields the UI renders (charter §2.1); where a sibling doc authors degrees (`angleDeg`, `SPREAD_PER_EXTRA_PROJECTILE_DEG`) the field name says so and the sim converts.

**11.4.4 — Optional versus required, and the default policy.** The rule is from `04` §2 ("Fields marked *required* have no default and fail validation when absent"). Concretely:
- A field with **no sensible universal default is required**; its absence is a load error.
- A field with a **rulebook-fixed default** (e.g. `targetFilter` defaulting to `"enemy"`, R-5.6; `element` defaulting to `Physical`, R-6.6) is **optional in the record** and the validator injects the cited default on parse, so the sim always reads a fully-populated value. The default is written in the interface comment and is **never re-derived inside a system**.
- A field whose default is an `[06-*]`-style advisory content default (`06` §3.3) is required in the record and authored explicitly; the advisory value is a starting point, not a hidden default.
- Optional fields are declared `field?: T`; the validator's output type still has them present when a default applies, and the sim type uses the non-optional form.

**11.4.5 — Enumerations live in one place.** Every closed set is a TypeScript string-literal union declared once in its owning type file and re-exported from `content/<type>/index.ts`. The sets that recur across types are declared in `core/content-enums` (L0) and imported, never re-declared: `Element` (R-6.5/R-6.6: `Physical|Fire|Water|Lightning|Earth|Shadow`, default `Physical`), `Rarity` (R-10.2: `Common|Rare|Epic|Legendary`), `EnemyTier` (R-9.1: `basic|fast|tank|ranged|explosive|elite|miniboss|guardian|finalboss`), `TargetStrategy` (R-5.6: the seven), `UpgradeCategory` (R-10.1: the five), `StatusKind` (R-8.3: the six), `DeliveryKind` (R-5 delivery + `04` §4.1: the seven registry keys), `RunMode` (R-1.3). A field whose type is an enum is validated for membership; an unknown member is a load error, never a silent fallthrough.

**11.4.6 — Tag arrays.** Two array-valued conventions, distinguished by name and never conflated:
- **`synergyTags: string[]`** — the `04` §10 offer-weighting vocabulary. Closed set (`element:*` + `crit|summon|sustain|mobility|area|dot|multiElement`, R-10.13). Validated for membership; default `[]`. Weighting only, never gates eligibility (R-10.13).
- **`compatibleTags: string[]`** — the character-compatibility vocabulary read by R-10.6. A record that is compatible with every creature authors `["any"]`. Validated for membership against the creature tag set declared in §5.1.
Both are validated as **sets** (duplicate members are a load error) and are order-insensitive.

**11.4.7 — Referring to another record.** A reference is a bare `id` string field (`abilityId`, `enemyDefId`, `bossId`, …). Every reference is **resolved at load** by the registry's reference pass (§6.3): a reference that names no record in the active registry is a load error. References are validated in both directions where the schema can: the registry builds a reverse index so an orphan record (one nothing references and that is not reachable from the shipped entry set) is reported as a warning, and the specific required references each type declares (§5, per type, "must resolve") are hard errors when unresolved. There are no hidden references and no string-keyed lookups at runtime.

**11.4.8 — Immutability after load.** The registry and every record in it are deeply frozen (`Object.freeze`, recursively) at the end of the load pass. The sim holds a `Readonly<ContentRegistry>`; the L1↔L2 boundary is a read (charter §2.3). A record is never mutated at runtime; per-instance runtime state lives on components (`02-simulation.md` §4.4), never on content.

---

## 5. The content types

One subsection per type. Each gives **the TypeScript interface** (every field typed; every unit and default commented), **a filled-in example record**, **the validation rules that must fail a bad record**, and **the cross-references that must resolve**. Field names and types are taken verbatim from the owning sibling; where a sibling used a field in an example but never named it in its field table, the field is marked `[NEW — see Deferred]` and listed in `## Deferred` for that sibling to adopt.

Every interface shown is the `types.ts` of its directory (§3.2); the validator in `schema.ts` enforces exactly the stated types, ranges, and defaults.

### 5.1 Character (`characters/`)

Owned by R-15.8 (`01` §15) and filled in by `05` §5.4, `05` §10.5, and `04` §7.1's `compatibleTags` read path. A character is the player creature record: base stats, starting ability, passive trait, ultimate, and unlock requirement.

```ts
interface CharacterDef {
  id: string;                       // slug; "emberling" | "aquafin" | "thornback" (R-15.7)
  displayName: string;              // original IP (init brief §1.2)
  description: string;              // character-select copy (init brief §12.2)
  modelId: string;                  // presentation key (09-presentation)

  // --- base stats (reference profile "kinematics_default", R-3.1, R-15.8) ---
  baseMaxHealth: number;            // HP; R-15.8 "base max health"
  baseMoveSpeedMult: number;        // ×; R-15.8 "base move speed modifier"; default 1.0
  statModifiers: StatModifier[];    // additive-% per statistic; each within CREATURE_STAT_MULT_MAX (R-15.8)

  // --- build identity (R-15.8) ---
  startingAbilityId: AbilityDefId;  // occupies active slot 0, unremovable (R-5.1, R-5.2)
  passiveTraitId:string;            // always-on passive instance, slot -1 (04 §5.3)
  ultimateId: AbilityDefId;         // the creature's single ultimate (R-5.1, R-5.15)

  // --- compatibility (R-10.6) ---
  tags: string[];                   // the creature's own tag set; the universe compatibleTags resolve against
                                    // membership: element:* + crit|summon|sustain|mobility|area|dot|multiElement (R-10.13)

  // --- unlock (R-15.7; the requirement is also expressed as an UnlockDef, §5.16) ---
  unlockRequirementId: UnlockId;    // the UnlockDef that grants this creature
}

interface StatModifier {            // R-15.8 modifiers; same pools as upgrades (R-6.2)
  stat: StatKey;                    // e.g. "maxHealth", "damage", "moveSpeed", "critChance", "pickupRadius"
  mode: "flat" | "pct";             // pct = additive percentage into the stat's pool (R-6.2)
  value: number;                    // flat: resource units; pct: fraction (0.04 = +4%)
}
```

**Example record** — `characters/data/emberling.ts`:

```ts
{
  id: "emberling",
  displayName: "Emberling",
  description: "A cinder-quick spark that burns what it cannot outrun.",
  modelId: "mdl_emberling",
  baseMaxHealth: 100,
  baseMoveSpeedMult: 1.05,
  statModifiers: [{ stat: "damage", mode: "pct", value: 0.05 }],
  startingAbilityId: "cinder_bolt",
  passiveTraitId: "ember_attunement",   // fire damage% + burn-on-hit seed
  ultimateId: "pyre_cataclysm",
  tags: ["element:fire", "dot"],
  unlockRequirementId: "unlock_emberling",
}
```

**Validation rules that must fail.** Missing any required id/name; `baseMaxHealth <= 0`; `baseMoveSpeedMult <= 0`; a `statModifiers[].value` that makes any single derived stat exceed `CREATURE_STAT_MULT_MAX` (R-15.8, checked by the profile validator against `kinematics_default`); `tags` containing a member outside the closed R-10.13 vocabulary; duplicate `tags`; a `statModifiers[].mode` of `"pct"` with a value whose magnitude is ≥ 1 when the target stat is not a fraction stat.

**Must resolve.** `startingAbilityId` and `ultimateId` → `AbilityDef` (§5.2/§5.3); `ultimateId`'s def must have `isUltimate: true`; `passiveTraitId` → an `UpgradeDef` of category `Passive` (§5.4); `unlockRequirementId` → an `UnlockDef` (§5.16); every `compatibleTags` entry across the whole registry must be a member of some character's `tags` (or `"any"`).

### 5.2 Ability (`abilities/`)

The authoritative field set is `04` §2 (2.1 identity, 2.2 trigger, 2.3 targeting, 2.4 geometry, 2.5 delivery/motion, 2.6 damage packet, 2.7 status/multi-hit/pierce/spread, 2.8 summon, 2.9 upgrade track + evolution participation). The interface below is that model made concrete. Fields marked `[NEW]` appear in `04` §3's worked examples but not in its §2 tables; they are required by the examples to validate and are flagged for `04` to adopt.

```ts
interface AbilityDef {
  // --- 2.1 identity and presentation ---
  id: string;                        // stable unique slug; the R-5.5 sort tie-break key
  name: string;
  description: string;
  iconId: string;
  element: Element;                  // default "Physical" (R-6.6); one per instance
  category: "projectile" | "aoe" | "summon" | "melee" | "defensive";  // init brief §4.2
  synergyTags: string[];             // default []; §4.6; weight only, never gates (R-10.13)
  rarity: Rarity;                    // default "Common" (04 §2.1)

  // --- 2.2 trigger (exactly one of the three, R-5.3 / R-5.15) ---
  trigger: "interval" | "cooldown" | "manual";
  attackIntervalS?: number;          // s; required when trigger="interval"
  cooldownS?: number;                // s; required when trigger="cooldown"
  ultimateCooldownS?: number;        // s; required when trigger="manual" (ref ULTIMATE_COOLDOWN_S, R-5.15)
  castTimeS: number;                 // s; default 0; windup before the packet resolves (R-3.13: never roots)
  charges: number;                   // count; default 1; [DEFAULT] per 04 §2.2 / Deferred 5

  // --- 2.3 targeting ---
  targetStrategy: TargetStrategy;    // one of the seven (R-5.6)
  targetFilter: "enemy" | "player";  // default "enemy" (R-5.6)
  range: number;                     // m; required; RANGE_EPSILON_M added at check (R-5.7)
  requireLineOfSight: boolean;       // default false; fire-time only (R-5.7)
  aimInherit: boolean;               // default false; directional uses player aim (R-14.7)

  // --- 2.4 geometry ---
  shape: "point" | "cone" | "circle" | "sphere" | "arc";  // default "point"
  radiusM: number;                   // m; default 0; circle(XZ)/sphere(3D) (R-5.13)
  angleDeg: number;                  // deg; default DIRECTIONAL_CONE_DEG; cone/arc half-angle (R-5.6)
  areaDurationS: number;             // s; default 0; >0 makes the shape a persistent zone
  areaTickIntervalS: number;         // s; default 0.5; zone tick cadence (R-5.13)

  // --- 2.5 delivery and motion ---
  deliveryKind: DeliveryKind;        // registry key (§4.1 of 04); no switch outside the registry (R-10.14)
  motion: "straight" | "homing" | "ballistic";  // default "straight" (R-5.8)
  homingTurnRateRadPerS: number;     // rad/s; default 0; required when motion="homing" (R-5.8)
  ballistic: boolean;                // default false; applies GRAVITY_MPSS (R-5.8)
  projectileSpeed: number;           // m/s; required for projectile delivery (R-5.9)
  lifetimeS: number;                 // s; default DEFAULT_PROJECTILE_LIFETIME_S; hard cap by max (R-5.9)

  // --- 2.6 damage packet ---
  baseDamage: number;                // damage; required; step-1 input (R-6.1)
  baseDamagePerTick?: number;        // [NEW] damage; zone-tick input for ground_zone/aura (04 §3 stone_eruption)
  critEligible: boolean;             // default true; rolled per instance (R-6.3)
  critChanceBonus: number;           // fraction; default 0; added before clamp (R-6.3)
  critMultOverride: number | null;   // ×; default null; overrides player crit multiplier when set
  damageScalingPerLevel: number[];   // × per level; default [1,1,1,1,1] (04 §6)

  // --- 2.7 status, multi-hit, pierce, spread ---
  statusApplications: StatusApplication[];  // default []; chance rolled from STREAM_COMBAT (R-8)
  multiHitTicks: number;             // count; default 1; spaces instances by multiHitIntervalS (R-5.12)
  multiHitIntervalS: number;         // s; default 0 (R-5.12)
  piercing: number;                  // count; default 0; pierceRemaining init (R-5.11, R-18.1)
  projectileCount: number;           // count; default 1; fan by SPREAD_PER_EXTRA_PROJECTILE_DEG (R-5.10)
  spreadJitterDeg: number;           // deg; default SPREAD_JITTER_DEG (R-5.10)
  bounceCount: number;               // count; default 0; [DEFAULT] unused in MVP (04 §2.7 / Deferred 4)
  knockback: number;                 // [NEW] m/s; default 0; impulse via R-3.12 (04 §3 bramble_sweep)
  stunChance: number;                // [NEW] fraction; default 0; stun per R-8.9 (04 §3 bramble_sweep)
  chainCount: number;                // [NEW] count; default 0; jumps for deliveryKind="chain" (04 §3 voltaic_arc)
  chainRangeM: number;               // [NEW] m; default 0; max jump distance for "chain" (04 §3 voltaic_arc)

  // --- 2.8 summon ---
  summon: SummonDef | null;          // default null; present iff deliveryKind="summon"

  // --- 2.9 upgrade track and evolution participation ---
  levelDescriptions: { level: number; effectText: string }[];  // default []; UI copy
  upgradeTrack: UpgradeTrackEntry[]; // required; per-level delta table (04 §6); level 1 is the base
  levelMax: number;                  // level; default ABILITY_LEVEL_MAX (evolved: ABILITY_LEVEL_MAX_EVOLVED)
  evolutionIngredientOf: string[];   // default []; derived at load from EvolutionDefs (§5.5)
  isUltimate: boolean;               // default false; true only for §5.3 records
}

interface StatusApplication {        // R-8
  kind: StatusKind;                  // the six (R-8.3)
  chance: number;                    // fraction 0..1; rolled from STREAM_COMBAT
  magnitudeOverride?: number;        // e.g. Slow magnitude (R-8.3); default = the status default
  durationS?: number;                // s; default = the StatusDef base duration (§5.6)
  stacks?: number;                   // count; default 1
}

interface SummonDef {                // R-5.16
  summonEnemyDefId: EnemyDefId;      // the enemy record the summon instantiates
  count: number;                     // default 1; globally capped by SUMMON_MAX_ACTIVE (R-5.16)
  lifetimeS: number;                 // s; required; summon despawns at zero
  replacesOldest: boolean;           // default true (R-5.16)
}

interface UpgradeTrackEntry {        // 04 §2.9, verbatim field set
  level: number;                     // 2..levelMax (level 1 = base fields)
  baseDamageMult?: number;           // × baseDamage
  attackIntervalMult?: number;       // × cadence (shorter = faster)
  cooldownMult?: number;             // × cooldown
  rangeAdd?: number;                 // m
  radiusAdd?: number;                // m
  projectileCountAdd?: number;       // count
  piercingAdd?: number;              // count
  multiHitTicksAdd?: number;         // count
  critChanceAdd?: number;            // fraction
  statusChanceAdd?: number[];        // parallel to statusApplications by index
  effectText: string;                // card copy for this level
}
```

**Example record** — `abilities/data/cinder_bolt.ts` (from `04` §3.1):

```ts
{
  id: "cinder_bolt", name: "Cinder Bolt",
  description: "Hurls a burning spark at the nearest foe.",
  iconId: "ico_cinder_bolt",
  element: "Fire", category: "projectile",
  synergyTags: ["element:fire", "dot"], rarity: "Common",
  trigger: "interval", attackIntervalS: 1.10, castTimeS: 0, charges: 1,
  targetStrategy: "nearest", targetFilter: "enemy", range: 16,
  requireLineOfSight: false, aimInherit: false,
  shape: "point", radiusM: 0, angleDeg: 45, areaDurationS: 0, areaTickIntervalS: 0.5,
  deliveryKind: "projectile", motion: "straight", homingTurnRateRadPerS: 0,
  ballistic: false, projectileSpeed: 14, lifetimeS: 3.0,
  baseDamage: 12, critEligible: true, critChanceBonus: 0, critMultOverride: null,
  damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],
  statusApplications: [{ kind: "Burn", chance: 0.35 }],
  multiHitTicks: 1, multiHitIntervalS: 0, piercing: 0, projectileCount: 1,
  spreadJitterDeg: 2, bounceCount: 0, knockback: 0, stunChance: 0,
  chainCount: 0, chainRangeM: 0, summon: null,
  levelDescriptions: [],
  upgradeTrack: [
    { level: 2, baseDamageMult: 1.20, effectText: "Cinder Bolt damage +20%." },
    { level: 3, statusChanceAdd: [0.15], effectText: "Burn chance +15%." },
    { level: 4, projectileCountAdd: 1, effectText: "Fires one extra bolt." },
    { level: 5, baseDamageMult: 1.35, effectText: "Cinder Bolt damage +35%." },
  ],
  levelMax: 5, evolutionIngredientOf: ["evo_inferno_maelstrom"], isUltimate: false,
}
```

**Validation rules that must fail.** `trigger` present but not exactly one matching trigger field; both `attackIntervalS` and `cooldownS` set; `trigger="manual"` with `isUltimate:false`; `isUltimate:true` with `trigger≠"manual"`; `range < 0`; `projectileSpeed` absent while `deliveryKind="projectile"`; `motion="homing"` with `homingTurnRateRadPerS ≤ 0`; `shape="circle"|"sphere"` with `radiusM ≤ 0`; `shape="cone"|"arc"` with `angleDeg ≤ 0` or `> 180`; `deliveryKind` not a registered key (R-18.16); `summon` present with `deliveryKind≠"summon"`, or absent with `deliveryKind="summon"`; a `statusApplications[].chance` outside `[0,1]`; an `upgradeTrack[].level` outside `2..levelMax` or duplicated; `statusChanceAdd.length ≠ statusApplications.length`; `levelMax > ABILITY_LEVEL_MAX_EVOLVED`; a `damageScalingPerLevel` whose length exceeds `levelMax`; `piercing < 0` or `projectileCount < 1`; a `deliveryKind="chain"` with `chainCount ≤ 0`.

**Must resolve.** `summon.summonEnemyDefId` → `EnemyDef` (§5.7); every `statusApplications[].kind` → a `StatusDef` (§5.6); the declared `deliveryKind` → a registered behaviour factory (`04` §4.1, R-18.16); every id in `evolutionIngredientOf` → an `EvolutionDef` whose recipe lists this ability as an ingredient (§5.5, and the registry recomputes this field rather than trusting it).

### 5.3 Ultimate (`ultimates/`)

Ultimates are **not a separate wire shape**: `04` §2 and `01` R-5.15 make an ultimate an `AbilityDef` with `isUltimate:true`, `trigger:"manual"`, and an `ultimateCooldownS`. To keep the task's type list explicit without forking the schema, `Ultimate` is declared as a **constrained alias** and its own validator:

```ts
type UltimateDef = AbilityDef & {
  isUltimate: true;
  trigger: "manual";
  ultimateCooldownS: number;         // s; ref ULTIMATE_COOLDOWN_S (R-5.15)
};
```

`ultimates/schema.ts` runs the `AbilityDef` validator and then asserts the three constraints plus the R-5.15 CC rules: the def must declare its boss-CC interaction by carrying an `overrides`-compatible `deliveryKind`/`shape` and, where it applies a status, the status must be one a boss may receive (R-12.10) or the def must set a `bossCcImmuneSafe` flag. `[NEW — see Deferred]` `bossCcImmuneSafe: boolean` is added to `UltimateDef` (default `true`) so R-5.15's "ultimates declare their interaction with boss CC immunity" is expressible.

**Example record** — `ultimates/data/pyre_cataclysm.ts` (from `04` §3.2):

```ts
{
  id: "pyre_cataclysm", name: "Pyre Cataclysm",
  description: "Three rising waves of fire scorch everything near you.",
  iconId: "ico_pyre_cataclysm",
  element: "Fire", category: "aoe", synergyTags: ["element:fire", "area", "dot"], rarity: "Epic",
  trigger: "manual", ultimateCooldownS: 30.0, castTimeS: 0.4, charges: 1,
  targetStrategy: "self_centered", targetFilter: "enemy", range: 0,
  requireLineOfSight: false, aimInherit: false,
  shape: "circle", radiusM: 10.0, angleDeg: 45, areaDurationS: 0, areaTickIntervalS: 0.5,
  deliveryKind: "aoe_burst", motion: "straight", homingTurnRateRadPerS: 0, ballistic: false,
  projectileSpeed: 0, lifetimeS: 0,
  baseDamage: 40, critEligible: true, critChanceBonus: 0, critMultOverride: null,
  damageScalingPerLevel: [1, 1, 1, 1, 1],
  statusApplications: [{ kind: "Burn", chance: 1.0 }],
  multiHitTicks: 3, multiHitIntervalS: 0.5, piercing: 0, projectileCount: 1,
  spreadJitterDeg: 0, bounceCount: 0, knockback: 0, stunChance: 0, chainCount: 0, chainRangeM: 0,
  summon: null, levelDescriptions: [], upgradeTrack: [], levelMax: 1,
  evolutionIngredientOf: [], isUltimate: true, bossCcImmuneSafe: true,
}
```

**Validation rules that must fail.** Any `UltimateDef` failing the `AbilityDef` rules; `isUltimate` not `true`; `trigger` not `"manual"`; missing `ultimateCooldownS` or `≤ 0`; a status application whose kind is one a boss is immune to (Freeze, Slow) without `bossCcImmuneSafe:false` and a documented interaction (R-12.10); an ultimate whose only difference from an existing ability is numeric (this is not a hard error but is reported as a content warning, since R-10.12's "not simply damage" rule governs evolutions, and an ultimate that duplicates its creature's starting ability is a readability defect).

**Must resolve.** As `AbilityDef`; additionally the registry asserts exactly one ultimate per `CharacterDef` and that the character's `ultimateId` equals it.

### 5.4 Upgrade (`upgrades/`)

The authoritative field set is `04` §7.1. The `UpgradeEffect` tagged union is `04` §7.3 (the complete MVP expressive surface), and `Prerequisite` is `04` §7.1 / R-10.10.

```ts
interface UpgradeDef {
  id: string;
  name: string;
  description: string;
  iconId: string;
  category: UpgradeCategory;          // NewAbility|AbilityUpgrade|Attribute|Passive|Special (R-10.1)
  rarity: Rarity;                     // R-10.2; scales magnitude and eligibility weight
  maxLevel: number;                   // R-10.8 caps apply by category
  compatibleTags: string[];           // R-10.6; ["any"] = all creatures
  synergyTags: string[];              // §4.6; weights the offer, never gates (R-10.13)
  prerequisites: Prerequisite[];      // R-10.10; all must hold
  excludes: string[];                 // ids that cannot coexist (04 §7.5)
  uniquePerRun: boolean;              // true => offered at most once per run (04 §7.5)
  effects: UpgradeEffect[];           // one or more effect records (04 §7.3)
  fallback: boolean;                  // true for R-9.11 fallback pool members only
}

interface Prerequisite {              // R-10.10
  kind: "abilityOwned" | "abilityLevel" | "upgradeCount" | "playerLevel";
  ref: string;                        // abilityId or upgradeId (empty for playerLevel)
  value: number;                      // level / count / player level
}

type UpgradeEffect =                  // 04 §7.3, complete for MVP
  | { kind: "statModifier"; stat: StatKey; mode: "flat" | "pct"; value: number }
  | { kind: "abilityUpgrade"; abilityId: AbilityDefId }             // level +1, implicit read
  | { kind: "grantAbility"; abilityId: AbilityDefId }               // NewAbility
  | { kind: "grantPassive"; passiveId: string }
  | { kind: "behaviourOverride"; abilityId: AbilityDefId; patch: Partial<AbilityDef> }  // R-10.12 output
  | { kind: "grantTrigger"; on: "onHit" | "onKill" | "onDamaged" | "onLevelUp"; effect: TriggerEffect }
  | { kind: "evolution"; evolutionId: EvolutionIdId };              // resolved by §5.5
```

`TriggerEffect` is the data payload of a `grantTrigger`; it is a closed union mirroring R-5.14's trigger kinds and carries no logic (`04` §7.3): `{ kind: "dealDamage"; baseDamage; element; chance }`, `{ kind: "applyStatus"; statusKind; chance; durationS? }`, `{ kind: "grantShield"; amount; durationS }`, `{ kind: "heal"; amount }`. `[NEW — see Deferred]` the `TriggerEffect` member set is named here because `04` §7.3 references `TriggerEffect` as a type but does not enumerate it.

**Example records** — one per category (`upgrades/data/`):

```ts
// NewAbility (from 04 §7.6)
{ id: "up_new_flame_nova", name: "Flame Nova", description: "A ring of fire erupts around you.",
  iconId: "ico_flame_nova", category: "NewAbility", rarity: "Rare", maxLevel: 1,
  compatibleTags: ["element:fire", "any"], synergyTags: ["area", "dot"],
  prerequisites: [], excludes: [], uniquePerRun: false,
  effects: [{ kind: "grantAbility", abilityId: "flame_nova" }], fallback: false }

// AbilityUpgrade (the generic per-ability record, 04 §6.4)
{ id: "up_cinder_bolt", name: "Cinder Bolt +", description: "Improves Cinder Bolt.",
  iconId: "ico_cinder_bolt", category: "AbilityUpgrade", rarity: "Common", maxLevel: 5,
  compatibleTags: ["any"], synergyTags: ["element:fire", "dot"],
  prerequisites: [{ kind: "abilityOwned", ref: "cinder_bolt", value: 1 }],
  excludes: [], uniquePerRun: false,
  effects: [{ kind: "abilityUpgrade", abilityId: "cinder_bolt" }], fallback: false }

// Attribute
{ id: "up_attr_damage", name: "Tempered Force", description: "+6% damage.",
  iconId: "ico_attr_damage", category: "Attribute", rarity: "Common", maxLevel: 10,
  compatibleTags: ["any"], synergyTags: [], prerequisites: [], excludes: [], uniquePerRun: false,
  effects: [{ kind: "statModifier", stat: "damage", mode: "pct", value: 0.06 }], fallback: false }

// Passive (from 04 §7.6)
{ id: "flame_core", name: "Flame Core", description: "Your hits set foes alight; +8% Fire damage.",
  iconId: "ico_flame_core", category: "Passive", rarity: "Epic", maxLevel: 8,
  compatibleTags: ["element:fire", "any"], synergyTags: ["element:fire", "dot"],
  prerequisites: [], excludes: [], uniquePerRun: false,
  effects: [
    { kind: "statModifier", stat: "elementPct:Fire", mode: "pct", value: 0.08 },
    { kind: "grantTrigger", on: "onHit", effect: { kind: "applyStatus", statusKind: "Burn", chance: 0.20 } },
  ], fallback: false }

// Special — evolution carrier (from 04 §9.5)
{ id: "up_evo_inferno_maelstrom", name: "Inferno Maelstrom", description: "Cinder Bolt becomes a raging storm.",
  iconId: "ico_inferno", category: "Special", rarity: "Legendary", maxLevel: 1,
  compatibleTags: ["element:fire", "any"], synergyTags: ["element:fire", "area", "dot"],
  prerequisites: [], excludes: [], uniquePerRun: true,
  effects: [{ kind: "evolution", evolutionId: "evo_inferno_maelstrom" }], fallback: false }

// Fallback (R-9.11)
{ id: "fallback_heal", name: "Field Ration", description: "Restore health.",
  iconId: "ico_heal", category: "Attribute", rarity: "Common", maxLevel: 999,
  compatibleTags: ["any"], synergyTags: [], prerequisites: [], excludes: [], uniquePerRun: false,
  effects: [{ kind: "grantTrigger", on: "onLevelUp", effect: { kind: "heal", amount: 20 } }], fallback: true }
```

**Validation rules that must fail.** `category` outside the five; `maxLevel` exceeding the R-10.8 cap for its category (`ABILITY_LEVEL_MAX` for ability-tied, `ATTRIBUTE_LEVEL_MAX`, `PASSIVE_LEVEL_MAX`, `1` for `Special` unless overridden); empty `effects`; a `NewAbility` whose sole effect is not `grantAbility`; an `AbilityUpgrade` whose effect's `abilityId` names an ability that no `CharacterDef` can ever start with and that is not granted by any `NewAbility`; a `Passive` whose effect is not `grantPassive` or `statModifier`/`grantTrigger`; `compatibleTags` entry outside the vocabulary or `"any"` mixed with other members; `fallback:true` on any record whose id is not in the R-9.11 fallback pool; a `statModifier.value` that is `≤ 0`; `prerequisites` naming a `kind:"upgradeCount"` with an empty `ref`.

**Must resolve.** Every `effects[].abilityId`/`passiveId`/`evolutionId` in the union → the matching record (§5.2/§5.3/§5.4/§5.5); every `prerequisites[].ref` → an ability or upgrade; every `excludes[]` id → an upgrade; a `grantPassive.passiveId` → an upgrade of category `Passive`; a `Special` carrying an `evolution` effect → an `EvolutionDef` whose `id` matches (§5.5). The registry also asserts the R-9.11 invariants: at least one uncapped `Attribute`-category fallback and the two named fallbacks (`fallback_heal`, `fallback_essence`, the latter granting `FALLBACK_ESSENCE_AMOUNT` via a `statModifier` on the Essence run ledger — expressed as `{ kind: "grantTrigger", on: "onLevelUp", effect: { kind: "heal", amount: 10 } }` is **wrong**; the correct expression is a dedicated `essence` effect member added to §5.4's union `[NEW — see Deferred]`).

### 5.5 EvolutionRecipe (`evolutions/`)

Owned by `04` §9 (the recipe shape and the R-10.12 "not simply damage" rule). An evolution is data only; the recipe's `outputPatch` is applied by the evolution system to derive the evolved ability at run time — no bespoke code per evolution (R-10.14).

```ts
interface EvolutionDef {
  id: string;                        // "evo_" prefix, e.g. evo_inferno_maelstrom
  name: string;
  description: string;
  iconId: string;
  rarity: Rarity;                    // always "Legendary" in MVP (04 §9.5)
  ingredientAbilityIds: AbilityDefId[];   // R-10.12; each must be at ABILITY_LEVEL_MAX
  ingredientUpgradeIds: string[];          // the Special carrier upgrade(s), e.g. up_evo_inferno_maelstrom
  compatibleTags: string[];          // R-10.6

  output: {
    baseAbilityId: AbilityDefId;     // the ability the evolution transforms
    outputPatch: Partial<AbilityDef>;// the derived field overrides — the recipe's whole payload
    newName: string;
    newIconId: string;
    levelMax: number;                // default ABILITY_LEVEL_MAX_EVOLVED (R-10.12)
    damageScalingPerLevel: number[]; // length == levelMax
  };

  // R-10.12 expressiveness: the recipe must change a behaviour dimension, not only magnitude.
  changedDimensions: ("deliveryKind" | "shape" | "motion" | "status" | "projectileCount"
                    | "area" | "trigger" | "summon" | "element")[];   // ≥1 required
  creditsRefundedLevels: number;     // levels returned to the pool on evolve (04 §9.5)
  effectText: string;                // UI copy for the evolution card
}
```

**Example record** — `evolutions/data/evo_inferno_maelstrom.ts` (from `04` §9.5):

```ts
{
  id: "evo_inferno_maelstrom", name: "Inferno Maelstrom",
  description: "Cinder Bolt detonates into a whirling firestorm.",
  iconId: "ico_inferno", rarity: "Legendary",
  ingredientAbilityIds: ["cinder_bolt"],
  ingredientUpgradeIds: ["up_evo_inferno_maelstrom"],
  compatibleTags: ["element:fire", "any"],
  output: {
    baseAbilityId: "cinder_bolt",
    outputPatch: { deliveryKind: "ground_zone", shape: "circle", radiusM: 4.5,
                   statusApplications: [{ kind: "Burn", chance: 0.6 }],
                   projectileCount: 3, baseDamage: 18 },
    newName: "Inferno Maelstrom", newIconId: "ico_inferno_maelstrom",
    levelMax: 5, damageScalingPerLevel: [1, 1.2, 1.2, 1.2, 1.62],
  },
  changedDimensions: ["deliveryKind", "shape", "status", "projectileCount"],
  creditsRefundedLevels: 5,
  effectText: "Cinder Bolt becomes Inferno Maelstrom: a burning zone that also fans three bolts.",
}
```

**Validation rules that must fail.** Empty `ingredientAbilityIds`; an ingredient ability whose `levelMax < ABILITY_LEVEL_MAX` (it could never satisfy R-10.12); empty `outputPatch`; `changedDimensions` empty (a magnitude-only evolution violates R-10.12); `damageScalingPerLevel.length ≠ output.levelMax`; `baseAbilityId` not among `ingredientAbilityIds`; `outputPatch` containing the key `id` (the id is immutable — evolution never renames the wire id, only `newName`); an `outputPatch.baseDamage` that is the only changed field and no dimension listed.

**Must resolve.** `ingredientAbilityIds` → `AbilityDef`s; `ingredientUpgradeIds` → `UpgradeDef`s of category `Special`; `output.baseAbilityId` → an ingredient; the registry asserts a bijection: an ability is an `evolutionIngredientOf` an evolution iff the evolution lists it (so §5.2's `evolutionIngredientOf` is recomputed, not trusted); each `Special` upgrade's `evolution` effect → this record, and this record's `ingredientUpgradeIds` ⊇ that set.

### 5.6 StatusEffect definition (`statuses/`)

Owned by `01` §8 (R-8.1–R-8.15) and `02` §4/§6 and `03` §7. `statuses/` is a **definition** directory (the status roster is closed at six, R-8.3); the per-instance stack state lives in sim components, not here.

```ts
interface StatusDef {
  id: StatusKind;                    // exactly one of the six R-8.3 ids: Burn|Slow|Stun|Weaken|Shock|Freeze
  displayName: string;
  element: Element;                  // the element whose damage applies it by default (R-6.7)
  stackingModel: "stack_magnitude" | "stack_duration" | "refresh" | "set_stacks"
               | "refresh_no_extra";  // R-8.4 mapping, per status
  maxStacks: number;                 // R-8.4; 1 for refresh models
  baseDurationS: number;             // s; the default a StatusApplication inherits (§5.2)
  magnitudeDefault: number;          // status-specific: Slow speed ×, Weaken damage frac, Shock amp frac

  // per-status behaviour knobs (all default 0 / false unless the rulebook says otherwise)
  tickIntervalS: number;             // s; default 0; >0 only for statuses that tick
  tickFraction: number;              // fraction of a base value per tick; default 0
  damageTakenPct: number;            // frac added to incoming damage; Weaken/Burn use it (R-8.x); default 0
  aoeOnApply: { radiusM: number; damage: number; element: Element } | null;  // default null (Shock chain, R-8)
  onExpire: "none" | "freeze_immunity" | "burn_burst";   // default "none"; Freeze -> freeze_immunity (R-8)
  freezeImmunityS?: number;          // s; required when onExpire="freeze_immunity"
  cleanseable: boolean;              // default true; false for statuses the rulebook makes uncleansable
  bossReceivable: boolean;           // R-12.10 — false for Freeze and Slow
}
```

**Example record** — `statuses/data/burn.ts` (R-8.6):

```ts
{
  id: "Burn", displayName: "Burn", element: "Fire",
  stackingModel: "refresh", maxStacks: 1, baseDurationS: 4.0, magnitudeDefault: 0.15,
  tickIntervalS: 0.5, tickFraction: 0.15, damageTakenPct: 0,
  aoeOnApply: null, onExpire: "none", cleanseable: true, bossReceivable: true,
}
```

**Validation rules that must fail.** `id` not one of the six; `stackingModel` inconsistent with `maxStacks` (a `refresh` model with `maxStacks > 1`); `tickIntervalS > 0` with `tickFraction ≤ 0`; `onExpire="freeze_immunity"` with no `freezeImmunityS`; `aoeOnApply` with `radiusM ≤ 0`; `bossReceivable:true` for `id` `Freeze` or `Slow` (R-12.10 is fixed). The roster itself is validated for completeness: **exactly the six** R-8.3 records must be present.

**Must resolve.** Every `StatusApplication.kind` (§5.2) and every ability/upgrade `applyStatus` target → a `StatusDef`; a status that applies `aoeOnApply` with a `damage` must name a valid `Element`.

### 5.7 Enemy (`enemies/`)

The authoritative field set is `06` §2.1 (identity, statistics, behaviour module stack, attack, reward, presentation tags). Behaviour is a **stack of named modules** resolved from the behaviour registry (`04` §4.1 / R-18.16); the record never carries logic.

```ts
interface EnemyDef {
  id: string;
  name: string;
  modelId: string;                   // presentation key (09-presentation)
  tier: EnemyTier;                   // R-9.1: basic|fast|tank|ranged|explosive|elite|miniboss|guardian|finalboss

  // --- statistics (06 §2.1; defaults are the 06 §3.3 advisory table unless noted) ---
  maxHealth: number;                 // HP; required
  moveSpeed: number;                 // m/s; required (R-3.2 base move elsewhere for the player)
  contactDamage: number;             // damage; contact hit per R-3.12; default 0 for non-melee
  radiusM: number;                   // m; collision radius; required (R-3.4)
  mass: number;                      // arbitrary unit; knockback resistance (R-3.12)

  // --- behaviour module stack (06 §2.2 / behaviour registry) ---
  behaviours: BehaviourModule[];     // order is deterministic; each resolved by key at load
  // --- attack (present iff the enemy attacks) ---
  attack: EnemyAttack | null;        // default null

  // --- reward and drops (R-9.3) ---
  xpValue: number;                   // XP; R-9.3
  essenceValue: number;              // Essence; R-9.4 (no Essence drop when 0)
  dropTableId: DropTableId | null;   // default null (uses the region default); §5.14

  // --- presentation / classification ---
  element: Element;                  // default "Physical" (R-6.6)
  tags: string[];                    // e.g. ["undead","flier"], read by target filters (R-5.6)
  isFlier: boolean;                  // default false; R-5.6 target filter "flier" reads it
  eliteTierGate?: EnemyTier;         // [NEW] the min tier at which this def may be elite-promoted (§5.8)
  spawnWeight: number;               // default 1.0; the spawn director's weighting input (06 §7)
}

interface BehaviourModule {          // keys resolve to the behaviour registry (R-18.16)
  key: string;                       // e.g. "seek_player", "ranged_kite", "explode_on_death"
  params: Record<string, number | string | boolean>;   // module-specific; validated by the module's schema
}

interface EnemyAttack {
  kind: "melee" | "projectile" | "aoe" | "explosive";
  damage: number;                    // damage
  cadence: number;                   // s; seconds between attacks (06 §2.4)
  rangeM: number;                    // m
  projectileSpeed?: number;          // m/s; required for kind="projectile"
  telegraphS: number;                // s; default 0; windup before the hit resolves (R-3.13)
  knockback: number;                 // m/s; default 0
  statusApplications: StatusApplication[];   // default []
}
```

**Example record** — `enemies/data/grunt_melee.ts` (from `06` §3.x example):

```ts
{
  id: "grunt_melee", name: "Husk", modelId: "mdl_husk", tier: "basic",
  maxHealth: 24, moveSpeed: 3.0, contactDamage: 6, radiusM: 0.4, mass: 1.0,
  behaviours: [
    { key: "seek_player", params: {} },
    { key: "contact_damage", params: { cooldownS: 0.8 } },
  ],
  attack: null,
  xpValue: 3, essenceValue: 1, dropTableId: null,
  element: "Physical", tags: ["ground"], isFlier: false, spawnWeight: 1.0,
}
```

**Validation rules that must fail.** Missing required stats; `maxHealth ≤ 0`; `moveSpeed < 0`; `radiusM ≤ 0`; an unknown `behaviours[].key` (R-18.16); a `behaviours[]` entry whose `params` fail that module's own schema; `attack` present with `cadence ≤ 0` or `rangeM ≤ 0`; `attack.kind="projectile"` without `projectileSpeed`; `attack` absent while a `contact_damage` module is present *and* `contactDamage` is 0 (a contact module that can never deal damage); `tier="elite"|"guardian"|"finalboss"` on an `EnemyDef` (those tiers are produced by §5.8/§5.9, not authored here — the record's tier is its **base** tier); `mass < 0`.

**Must resolve.** Every `behaviours[].key` → a registered behaviour module; `dropTableId` → a `DropTable` (§5.14); `attack.statusApplications[].kind` → a `StatusDef` (§5.6); the enemy id → every reference in `SummonDef.summonEnemyDefId` (§5.2) and every spawn-director pool (§5.12 / `06` §7).

### 5.8 EliteModifier (`elite-modifiers/`)

Owned by `06` §6 (R-12.3 elite promotion, R-12.4 elite modifiers). An elite modifier **composes** onto a base `EnemyDef`; elites are not authored as enemy records. The modifier is a stat multiplier plus an optional added behaviour and drop escalation.

```ts
interface EliteModifierDef {
  id: string;                        // e.g. "elite_swift", "elite_armored", "elite_volatile"
  name: string;                      // UI: the prefix shown on the elite's name
  modelTintOverride: string | null;  // presentation; default null
  scaleMult: number;                 // default 1.15; presentation size (10-presentation)
  statMultipliers: {                 // applied to the base def's stats (R-12.3)
    maxHealth?: number;              // × ; default ELITE_HEALTH_MULT
    moveSpeed?: number;              // × ; default 1
    contactDamage?: number;          // × ; default ELITE_DAMAGE_MULT
    mass?: number;                   // × ; default 1
  };
  addedBehaviours: BehaviourModule[];// default []; appended to the base stack
  addedStatusApplications: StatusApplication[];  // default []; e.g. shock on hit
  dropEscalation: {                  // R-12.4 / R-9.3 reward bump
    xpMultiplier: number;            // × ; default ELITE_XP_MULT
    essenceMultiplier: number;       // × ; default ELITE_ESSENCE_MULT
    guaranteedDropTableId: DropTableId | null;   // default null
  };
  minSpawnTier: EnemyTier;           // the earliest tier a modifier may appear on (06 §6.3)
  exclusiveTags: string[];           // modifiers that cannot co-occur (pairwise exclusion) (06 §6.4)
}
```

**Example record** — `elite-modifiers/data/elite_volatile.ts`:

```ts
{
  id: "elite_volatile", name: "Volatile", modelTintOverride: "tint_ember",
  scaleMult: 1.2,
  statMultipliers: { maxHealth: 2.5, moveSpeed: 1.05, contactDamage: 1.4, mass: 1.3 },
  addedBehaviours: [{ key: "explode_on_death", params: { radiusM: 2.5, damage: 18 } }],
  addedStatusApplications: [],
  dropEscalation: { xpMultiplier: 3, essenceMultiplier: 2, guaranteedDropTableId: "dt_elite_common" },
  minSpawnTier: "basic", exclusiveTags: ["elite_static"],
}
```

**Validation rules that must fail.** Any `statMultipliers` value `≤ 0`; `scaleMult ≤ 0`; an unknown `addedBehaviours[].key`; `dropEscalation.xpMultiplier < 1`; `minSpawnTier` one of the spawn-only tiers `elite|guardian|finalboss` (a modifier cannot require a tier that only modifiers produce); a modifier whose `exclusiveTags` names itself.

**Must resolve.** `addedBehaviours[].key` → a behaviour module; `guaranteedDropTableId` → a `DropTable`; `addedStatusApplications[].kind` → a `StatusDef`; every `exclusiveTags` member → another `EliteModifierDef`; the spawn director (`06` §7) asserts at least one modifier whose `minSpawnTier` permits the region's first elite.

### 5.9 Boss (`bosses/`)

Owned by `06` §9 (R-12.5–R-12.10) and `07` §5 (arena binding). A boss is a specialised `EnemyDef` whose health is phase-gated, whose move set is a ring of named `BossMoveDef`s, and whose phases are §5.10 scripts. Bosses are **not** spawned from the region's ordinary enemy pool; they bind to an arena (`07` §5.1).

```ts
interface BossDef {
  id: string;                        // "guardian_" or "finalboss_" prefix (06 §2.3)
  name: string;
  modelId: string;
  class: "guardian" | "finalboss";   // R-12.5 (guardian = region gate; finalboss = run end)
  baseMaxHealth: number;             // HP; required; phase thresholds are fractions of this

  radiusM: number;                   // m; required
  mass: number;                      // knockback resistance (R-12.10: bosses are CC-immune to Freeze/Slow)
  moveSpeed: number;                 // m/s; base traversal speed between scripted actions

  element: Element;                  // default "Physical"
  tags: string[];

  moves: BossMoveDef[];              // the ring of moves the phase scripts select from (06 §9.2)
  phases: BossPhaseScriptId[];       // ordered; §5.10
  arenaId: string;                   // the arena this boss occupies (07 §5.1)
  ccImmuneStatusKinds: StatusKind[]; // R-12.10; must include Freeze and Slow (#5.6 bossReceivable)

  xpValue: number;                   // XP; R-9.3
  essenceValue: number;              // Essence; R-9.4
  dropTableId: DropTableId;          // required for a boss (guaranteed reward); §5.14
}

interface BossMoveDef {              // 06 §9.2 — one named action a phase may script
  id: string;                        // unique within the boss, e.g. "move_slam"
  telegraphS: number;                // s; windup (R-3.13, readable tell)
  recoveryS: number;                 // s; punish window after the move
  damage: number;                    // damage; default 0 for pure-movement moves
  shape: "point" | "cone" | "circle" | "sphere";  // hit shape (R-5.13)
  radiusM: number;                   // m; required for circle/sphere
  angleDeg: number;                  // deg; required for cone; default DIRECTIONAL_CONE_DEG
  offsetM: number;                   // m; forward offset of the shape from the boss origin; default 0
  knockback: number;                 // m/s; default 0
  statusApplications: StatusApplication[];   // default []; must respect R-12.10 immunity
  spawnsEnemies: { enemyDefId: EnemyDefId; count: number }[];  // default []; summon adds (R-9.x pool)
  spawnsHazardId?: HazardId | null;  // [NEW — see Deferred] default null; a move may drop a §5.13 hazard
  projectileSpeed?: number;          // m/s; required when the move emits projectiles
  projectiles: number;               // count; default 0; >0 makes the move ranged
}
```

**Example record** — `bosses/data/guardian_verdant.ts` (from `06` §9.x):

```ts
{
  id: "guardian_verdant", name: "The Rootbound",

  modelId: "mdl_rootbound", class: "guardian", baseMaxHealth: 2600,
  radiusM: 2.2, mass: 12, moveSpeed: 2.4,
  element: "Earth", tags: ["boss", "rooted"],
  moves: [
    { id: "move_sweep", telegraphS: 0.8, recoveryS: 1.2, damage: 18, shape: "cone",
      radiusM: 0, angleDeg: 90, offsetM: 0, knockback: 6, statusApplications: [], spawnsEnemies: [], projectiles: 0 },
    { id: "move_thorn_volley", telegraphS: 0.6, recoveryS: 0.9, damage: 12, shape: "point",
      radiusM: 0, angleDeg: 45, offsetM: 0, knockback: 0,
      statusApplications: [{ kind: "Weaken", chance: 0.3 }], spawnsEnemies: [], projectiles: 7, projectileSpeed: 10 },
  ],
  phases: ["phase_guardian_p1", "phase_guardian_p2", "phase_guardian_p3"],
  arenaId: "arena_verdant_gate",
  ccImmuneStatusKinds: ["Freeze", "Slow"],
  xpValue: 400, essenceValue: 120, dropTableId: "dt_boss_guardian",
}
```

**Validation rules that must fail.** Missing `baseMaxHealth`/`radiusM`; `moves` empty; a duplicate `moves[].id`; a move with `shape="circle"|"sphere"` and `radiusM ≤ 0`; a move with `shape="cone"` and `angleDeg` outside `(0,180]`; a move with `projectiles > 0` but no `projectileSpeed`; a move applying a status in `ccImmuneStatusKinds` (R-12.10); `phases` empty or lengths not matching the phase thresholds' chain (each phase's exit threshold must descend to 0 exactly once, checked against §5.10); `arenaId` not matching any arena the referenced region declares (`07` §5.1); `dropTableId` absent (a boss must guarantee a reward).

**Must resolve.** `moves[].spawnsEnemies[].enemyDefId` → `EnemyDef`s; `moves[].spawnsHazardId` → a `Hazard` (§5.13); `arenaId` → an arena declared by a `RegionDef` (§5.11) or `MapDef` (§5.17); every `phases[]` id → a `BossPhaseScript` (§5.10); every `spawnsEnemies` enemy must not itself be tier `guardian|finalboss`.

### 5.10 BossPhaseScript (`boss-phases/`, data co-located with the boss)

Owned by `06` §10. A phase script is a **data record**: a health-band entry condition, an ordered move-selection plan, and an exit transition. It contains no imperative logic — the boss system reads the plan and drives the ring of `BossMoveDef`s (R-12.7).

```ts
interface BossPhaseScript {
  id: string;                        // "phase_<boss>_pN"
  bossId: BossId;                    // the owning BossDef
  index: number;                     // 0-based phase order
  entersAtHealthFrac: number;        // fraction of baseMaxHealth at which this phase becomes active
                                     //   (phase 0 = 1.0; each later phase strictly lower; last is > 0)
  onEnter: PhaseAction[];            // ordered actions applied on entering the phase
  movePlan: PhaseMoveStep[];         // the ordered/cyclic move selection (R-12.7)
  loop: boolean;                     // default true; when step list ends, restart
  exitCondition: PhaseExitCondition; // what advances to the next phase (R-12.8)
  invulnWindows: InvulnWindow[];     // default []; timed immunity sub-phases (R-12.9)
  isFinal: boolean;                  // true for the last phase; there is no phase after it
}

type PhaseAction =
  | { kind: "shout"; text: string }
  | { kind: "grantShield"; amount: number }                 // absorb HP
  | { kind: "clearStatuses"; which: "self" | "player" }
  | { kind: "spawnEnemies"; enemyDefId: EnemyDefId; count: number }
  | { kind: "spawnHazard"; hazardId: HazardId }
  | { kind: "setMoveSpeedMult"; value: number };

interface PhaseMoveStep {            // one entry in the plan
  moveId: string;                    // a moves[].id of the owner
  repeat: number;                    // default 1
  gapS: number;                      // s; pause before the next step; default 0
}

type PhaseExitCondition =            // R-12.8 — data, not code
  | { kind: "healthBelowFrac"; value: number }
  | { kind: "timer"; seconds: number }
  | { kind: "addsCleared" }          // all enemies this phase spawned are dead
  | { kind: "moveSequenceComplete" };

interface InvulnWindow {             // R-12.9
  atMoveStepIndex: number;           // the plan step after which immunity begins
  durationS: number;                 // s
}
```

**Example record** — `bosses/data/guardian_verdant.data/phase_guardian_p2.ts`:

```ts
{
  id: "phase_guardian_p2", bossId: "guardian_verdant", index: 1,
  entersAtHealthFrac: 0.66,
  onEnter: [{ kind: "shout", text: "The grove answers." },
            { kind: "spawnEnemies", enemyDefId: "grunt_melee", count: 4 }],
  movePlan: [
    { moveId: "move_thorn_volley", repeat: 2, gapS: 0.5 },
    { moveId: "move_sweep", repeat: 1, gapS: 0.8 },
  ],
  loop: true,
  exitCondition: { kind: "addsCleared" },
  invulnWindows: [{ atMoveStepIndex: 0, durationS: 1.5 }],
  isFinal: false,
}
```

**Validation rules that must fail.** `bossId` naming no boss; `index` not contiguous from 0 within the boss's phase list; `entersAtHealthFrac` outside `(0,1]`, or a later phase whose fraction is **not** strictly less than the previous phase's (the chain must descend); `isFinal` true on a non-last phase or false on the last; `movePlan` empty; a `movePlan[].moveId` not among the owner's `moves[]`; a `repeat` `< 1` or `gapS < 0`; an `invulnWindows[].atMoveStepIndex` outside `[0, movePlan.length)`; a `PhaseAction` of kind `spawnHazard` whose hazard is authored region-local and not declared for this boss's region; `onEnter` containing a `setMoveSpeedMult` with `value ≤ 0`.

**Must resolve.** `bossId` → `BossDef`; every `movePlan[].moveId` → a `BossMoveDef.id` of that boss; `spawnEnemies.enemyDefId` → `EnemyDef`; `spawnHazard.hazardId` → `Hazard`; the registry asserts each `BossDef.phases` is exactly the set of scripts whose `bossId` matches, sorted by `index`, and that exactly one of them has `isFinal:true`.

### 5.11 Region (`regions/`)

Owned by `07` §2 (the map/region model, R-13.1) with wave linkage from `06` §8 and `06` §7. A region is a named slice of a map with a bounding volume, a hazard set, a spawn plan for its wave sequence, and a gate to the next region.

```ts
interface RegionDef {
  id: string;                        // "region_" prefix (R-13.1)
  displayName: string;
  mapId: MapId;                      // the owning map (07 §2.1)
  bounds: { min: Vec3; max: Vec3 };  // m; the world-space AABB of the playable region (R-13.2)

  entryProfile: {                    // R-13.6 / R-15.6 per-region scaling
    playerLevelTarget: number;       // the intended player level on entry
    enemyStatScale: number;          // × ; multiplies every pooled enemy's stats
    eliteChanceBonus: number;        // frac; added to the region's elite chance (R-12.3)
  };

  waveSetId: WaveSetId;              // the ordered wave sequence for this region (§5.12); required
  enemyPool: { enemyDefId: EnemyDefId; weight: number }[];  // the spawn director's roster (06 §7.2)
  eliteModifierPool: string[];       // EliteModifierDef ids eligible here (R-12.4)
  hazardIds: HazardId[];             // hazards that may appear (07 §6, §5.13)
  dropTableId: DropTableId | null;   // the region default drop table (§5.14); default null

  gate: {                            // the region exit (R-12.6, 07 §5.2)
    kind: "exit" | "boss" | "none";
    bossId?: BossId | null;          // required when kind="boss"
    nextRegionId?: RegionId | null;  // required when kind="exit"; null = run ends (finalboss region)
  };
  kind: "normal" | "boss" | "safe";  // spawn behaviour (07 §2); default "normal"
  clearCondition: "waveSetComplete" | "bossDead";  // R-12.6; "bossDead" required when gate.kind="boss"
}
```

**Example record** — `regions/data/region_verdant_outer.ts` (from `07` §2.x):

```ts
{
  id: "region_verdant_outer", displayName: "Thornwild Verge",
  mapId: "map_verdant_wilds",
  bounds: { min: [-40, 0, -40], max: [40, 8, 40] },
  entryProfile: { playerLevelTarget: 1, enemyStatScale: 1.0, eliteChanceBonus: 0.0 },
  waveSetId: "waves_verdant_outer",
  enemyPool: [
    { enemyDefId: "grunt_melee", weight: 3 },
    { enemyDefId: "ranged_spitter", weight: 1 },
  ],
  eliteModifierPool: ["elite_swift", "elite_volatile"],
  hazardIds: ["hazard_thorn_patch"],
  dropTableId: "dt_region_verdant",
  gate: { kind: "boss", bossId: "guardian_verdant", nextRegionId: null },
  kind: "normal", clearCondition: "bossDead",
}
```

**Validation rules that must fail.** `bounds.min` not component-wise `< bounds.max`; a negative `bounds` size below `MIN_REGION_EXTENT_M`; `entryProfile.enemyStatScale ≤ 0` or `playerLevelTarget < 1`; `eliteChanceBonus` outside `[0,1]`; `enemyPool` empty; a pool `weight ≤ 0`; a pool `duplicate` `enemyDefId`; `hazardIds` naming a hazard not declared for the owning map; `gate.kind="boss"` without `bossId`, or `gate.kind="exit"` without `nextRegionId` on a non-final region; `clearCondition="bossDead"` with `gate.kind≠"boss"`; a region whose `bounds` does not intersect the map's own bounds and lie within its walkable volume (`07` §3, profile validator).

**Must resolve.** `mapId` → `MapDef` (§5.17); `waveSetId` → a `WaveSet` whose waves' `regionId` all equal this region (§5.12); every `enemyPool[].enemyDefId` → `EnemyDef` (§5.7); every `eliteModifierPool` id → `EliteModifierDef` (§5.8); every `hazardIds` member → a `Hazard` (§5.13); `dropTableId` → `DropTable`; `gate.bossId` → `BossDef`; `gate.nextRegionId` → a `RegionDef`; the registry asserts the region graph is acyclic and reachable from the run's start region.

### 5.12 Wave and WaveSet (`waves/`)

Owned by `06` §8 (the wave definition) and `06` §7 (the spawn director's data inputs). A `Wave` is one timed spawn block; a `WaveSet` is the ordered collection a region plays. Both are data; the director reads them and contains no wave-specific code.

```ts
interface WaveSet {
  id: string;                        // "waves_<region>"
  regionId: RegionId;                // the region that plays this set
  waves: WaveDef[];                  // ordered; at least one
  interWaveDelayS: number;           // s; quiet time between waves (06 §8.3); default 3
  hordeBudgetCurve: number[];        // per-wave spawn-budget multiplier; length == waves.length
}

interface WaveDef {
  id: string;                        // "wave_<region>_<n>"
  regionId: RegionId;                // must equal the owner set's regionId
  index: number;                     // 0-based order within the set
  durationS: number;                 // s; how long spawning continues (06 §8.2)
  spawnBudget: number;               // director budget for the wave (06 §7.3)
  spawnPattern: "ring" | "edge_cluster" | "corners" | "random_in_bounds";  // 06 §7.4
  composition: {                     // which enemies, weighted, drawn from the region pool
    enemyDefId: EnemyDefId;
    weight: number;                  // relative share of the budget
    minCount?: number;               // default 0; guaranteed floor
    maxCount?: number;               // default unbounded
  }[];
  eliteBudget: number;               // fraction of the wave's budget reserved for elites; default 0
  hazardHooks: HazardHook[];         // default []; timed hazard activations (07 §6, §5.13)
  isMinibossWave: boolean;           // default false; a lone miniboss-tier entry
  minibossDefId?: EnemyDefId | null; // required when isMinibossWave
  completion: "duration" | "cleared";// 06 §8.4; "cleared" requires all spawned enemies dead
}
```

**Example record** — `waves/data/waves_verdant_outer.ts`:

```ts
{
  id: "waves_verdant_outer", regionId: "region_verdant_outer",
  interWaveDelayS: 3,
  hordeBudgetCurve: [1.0, 1.15, 1.3, 1.5],
  waves: [
    { id: "wave_verdant_outer_0", regionId: "region_verdant_outer", index: 0,
      durationS: 30, spawnBudget: 20, spawnPattern: "ring",
      composition: [{ enemyDefId: "grunt_melee", weight: 3, minCount: 1 }],
      eliteBudget: 0, hazardHooks: [], isMinibossWave: false, completion: "duration" },
    { id: "wave_verdant_outer_1", regionId: "region_verdant_outer", index: 1,
      durationS: 35, spawnBudget: 30, spawnPattern: "edge_cluster",
      composition: [{ enemyDefId: "grunt_melee", weight: 2 },
                    { enemyDefId: "ranged_spitter", weight: 1 }],
      eliteBudget: 0.15,
      hazardHooks: [{ atWaveTimeS: 10, hazardId: "hazard_thorn_patch", durationS: 8, placement: "random_in_bounds" }],
      isMinibossWave: false, completion: "cleared" },
  ],
}
```

**Validation rules that must fail.** `waves` empty; `hordeBudgetCurve.length ≠ waves.length`; a `waves[].regionId` differing from the set's; `index` not contiguous from 0; `durationS ≤ 0`; `spawnBudget ≤ 0`; `eliteBudget` outside `[0,1]`; empty `composition`; a composition `weight ≤ 0`; `minCount > maxCount` when both present; `isMinibossWave` without `minibossDefId`, or `minibossDefId` whose tier is not `miniboss`; a `hazardHooks[].atWaveTimeS > durationS`; `interWaveDelayS < 0`.

**Must resolve.** `regionId` → `RegionDef`, and reciprocally `RegionDef.waveSetId` → this set; every composition/`minibossDefId` enemy → `EnemyDef`; every `hazardHooks[].hazardId` → a `Hazard` and one declared in the region's `hazardIds`; the registry asserts every region has exactly one `WaveSet`.

### 5.13 Hazard (`hazards/`)

Owned by `07` §6 (R-13.6 environment hazards) and consumed by regions/waves/bosses. A hazard is an authored environment volume with a periodic effect; it is activated by data (`WaveDef.hazardHooks`, `RegionDef.hazardIds`, `BossMoveDef.spawnsHazardId`, `PhaseAction.spawnHazard`) and contains no logic.

```ts
interface HazardDef {
  id: string;                        // "hazard_" prefix
  displayName: string;
  mapId: MapId;                      // the map this hazard is authored for (regional scope)
  kind: "damage_zone" | "slow_field" | "moving_hazard" | "collapsing_ground";   // 07 §6.2
  shape: "circle" | "rect" | "capsule";  // footprint (07 §6.3)
  size: { radiusM?: number; halfExtentsM?: [number, number]; lengthM?: number };
  placement: "fixed" | "random_in_bounds" | "along_path";  // 07 §6.4
  activeDurationS: number;           // s; how long the hazard persists; 0 = permanent
  telegraphS: number;                // s; warning before activation; default HAZARD_TELEGRAPH_S
  tickIntervalS: number;             // s; default 0.5; cadence while active
  damagePerTick: number;             // damage; default 0
  statusApplied: StatusApplication | null;  // default null (e.g. Slow field)
  affects: "player" | "enemy" | "both";     // default "player" (07 §6.5)
  movement?: {                       // required when kind="moving_hazard"
    pattern: "linear" | "orbit";
    speed: number;                   // m/s
    axis?: Vec3;                     // orbit axis (orbit only)
  } | null;
}
```

**Example record** — `hazards/data/hazard_thorn_patch.ts`:

```ts
{
  id: "hazard_thorn_patch", displayName: "Thorn Patch", mapId: "map_verdant_wilds",
  kind: "slow_field", shape: "circle", size: { radiusM: 3.0 },
  placement: "random_in_bounds", activeDurationS: 8.0, telegraphS: 1.0,
  tickIntervalS: 0.5, damagePerTick: 0,
  statusApplied: { kind: "Slow", chance: 1.0, magnitudeOverride: 0.6, durationS: 0.6 },
  affects: "player", movement: null,
}
```

**Validation rules that must fail.** `size` inconsistent with `shape` (a `circle` with no `radiusM`; a `rect` without two `halfExtentsM`; a `capsule` without `lengthM`); `damagePerTick < 0`; `activeDurationS < 0`; `tickIntervalS ≤ 0`; `kind="moving_hazard"` without a `movement` block or with `speed ≤ 0`; `movement.axis` absent for an `orbit` pattern; `statusApplied.kind` unresolvable; `affects="enemy"` on a hazard that also applies a status (a status on enemies is not expressible at MVP — reported as an error, listed in Deferred).

**Must resolve.** `mapId` → `MapDef`; `statusApplied.kind` → a `StatusDef`; the hazard id → every `RegionDef.hazardIds`, `WaveDef.hazardHooks[].hazardId`, `BossMoveDef.spawnsHazardId`, and `PhaseAction.spawnHazard`; a hazard referenced by a region must have a `mapId` equal to that region's map.

### 5.14 DropTable (`drops/`)

Owned by `01` §9 (R-9.3 pickup spawning) — the rulebook names heal orbs, Essence, and XP but does not name the *table* type, so the container is defined here and flagged `[NEW — see Deferred]` for `06`/`01` to adopt the name. A `DropTable` is a weighted, guaranteed-floor list of drops resolved by `STREAM_LOOT` (R-16.x).

```ts
interface DropTableDef {
  id: string;                        // "dt_" prefix
  entries: DropEntry[];              // at least one
  guaranteed: DropEntry[];           // default []; always dropped (no roll)
  rollCount: number;                 // count; default 1; independent rolls over `entries`
  emptyWeight: number;               // default 0; weight of "nothing drops"
}

interface DropEntry {
  kind: "heal_orb" | "essence" | "xp" | "item";  // R-9.3 vocabulary
  weight: number;                    // relative weight within `entries` (>0)
  amount: number;                    // resource units / orb count
  rarity?: Rarity;                   // item-only; default "Common"
  pickupRadiusM?: number;            // m; magnet radius for the drop; default from the player stat
}
```

**Example record** — `drops/data/dt_elite_common.ts`:

```ts
{
  id: "dt_elite_common",
  entries: [
    { kind: "heal_orb", weight: 5, amount: 1 },
    { kind: "item",     weight: 3, amount: 1, rarity: "Rare" },
    { kind: "item",     weight: 1, amount: 1, rarity: "Epic" },
  ],
  guaranteed: [{ kind: "essence", weight: 1, amount: 8 }],
  rollCount: 1, emptyWeight: 2,
}
```

**Validation rules that must fail.** Empty `entries`; `rollCount < 1`; `emptyWeight < 0`; any `weight ≤ 0`; `amount ≤ 0`; an `item` entry without a `rarity` outside the four; `emptyWeight` present alongside `guaranteed` (a guaranteed table with a "nothing" weight is contradictory — reported as an error).

**Must resolve.** The table id → every `EnemyDef.dropTableId`, `EliteModifierDef.dropEscalation.guaranteedDropTableId`, `BossDef.dropTableId`, `RegionDef.dropTableId`. Every `item` rarity → the four-member set; a drop table is reachable iff at least one record references it (an orphan table is a warning).

### 5.15 PermanentUpgrade (`meta-upgrades/`)

Owned by `05` §9 (R-15.5 permanent upgrades) and R-15.4 (Essence spent between runs). These are the meta-progression records: they are **not** in-run picks and are never offered mid-run; they are purchased in the hub with Essence and persist.

```ts
interface MetaUpgradeDef {
  id: string;
  name: string;
  description: string;
  iconId: string;

  category: "global_stat" | "utility" | "starting_loadout" | "character_specific";  // R-15.5
  maxLevel: number;                  // R-15.5; levels purchasable
  levels: MetaUpgradeLevel[];        // length == maxLevel; ascending cost

  effect: MetaUpgradeEffect;         // applied at run start, folded into the initial stat profile
  requiresUnlockId?: UnlockId | null;// default null; an unlock gate before it can be bought
  characterId?: CharacterId | null;  // required when category="character_specific"
}

interface MetaUpgradeLevel {
  level: number;                     // 1..maxLevel
  essenceCost: number;               // Essence; R-15.4; ascending with level
}

type MetaUpgradeEffect =             // additive into the run-start stat sheet (R-15.5)
  | { kind: "statModifier"; stat: StatKey; mode: "flat" | "pct"; valuePerLevel: number }
  | { kind: "startAbility"; abilityId: AbilityDefId }         // starting_loadout: extra slot
  | { kind: "startItem"; itemId: string }                     // starting_loadout: a guaranteed pickup
  | { kind: "currencyMult"; currency: "essence" | "xp"; valuePerLevel: number };
```

**Example record** — `meta-upgrades/data/meta_vitality.ts` (from `05` §9.x):

```ts
{
  id: "meta_vitality", name: "Hardened Vessel", description: "+5 max health per level.",
  iconId: "ico_meta_vitality", category: "global_stat", maxLevel: 5,
  levels: [
    { level: 1, essenceCost: 30 }, { level: 2, essenceCost: 70 },
    { level: 3, essenceCost: 130 }, { level: 4, essenceCost: 220 },
    { level: 5, essenceCost: 350 },
  ],
  effect: { kind: "statModifier", stat: "maxHealth", mode: "flat", valuePerLevel: 5 },
  requiresUnlockId: null, characterId: null,
}
```

**Validation rules that must fail.** Empty `levels`; `levels.length ≠ maxLevel`; a level index not contiguous from 1; `essenceCost < 0`; a later level whose cost is **not** greater than the previous (costs must ascend, R-15.4); `characterId` set while `category≠"character_specific"`, or absent while it is; `valuePerLevel ≤ 0` for a `statModifier`/`currencyMult`; a `statModifier` whose `stat` is not a purchasable meta stat (a per-run-only stat is rejected).

**Must resolve.** `effect.abilityId`/`itemId` → an ability/item; `characterId` → `CharacterDef`; `requiresUnlockId` → `UnlockDef`; the registry asserts each meta upgrade is reachable from the hub (it is always listed — no dependency graph among meta upgrades in the MVP).

### 5.16 Unlock (`unlocks/`)

Owned by `05` §10 (R-15.7 unlocks) and `01` §15. An `UnlockDef` is the *condition* record that grants a character, meta-upgrade, or difficulty; it is data, evaluated by the progression system, never by bespoke code.

```ts
interface UnlockDef {
  id: string;
  name: string;
  description: string;
  grants: UnlockGrant;               // what becomes available
  condition: UnlockCondition;        // the tagged condition — data, evaluated at the meta layer
  permanent: boolean;                // default true; R-15.7 unlocks persist
  hidden: boolean;                   // default false; a hidden unlock is not shown until met (05 §10.3)
}

type UnlockGrant =
  | { kind: "character"; characterId: CharacterId }
  | { kind: "metaUpgrade"; metaUpgradeId: string }
  | { kind: "difficulty"; difficulty: string }          // e.g. "hard" (R-1.3 run modes)
  | { kind: "ability"; abilityId: AbilityDefId };

type UnlockCondition =               // R-15.7 — the MVP condition vocabulary
  | { kind: "essenceTotal"; atLeast: number }
  | { kind: "runsCompleted"; atLeast: number }
  | { kind: "bossDefeated"; bossId: BossId }
  | { kind: "regionReached"; regionId: RegionId }
  | { kind: "always" };
```

**Example record** — `unlocks/data/unlock_thornback.ts`:

```ts
{
  id: "unlock_thornback", name: "Unlock: Thornback",
  description: "Complete the Thornwild Verge to awaken Thornback.",
  grants: { kind: "character", characterId: "thornback" },
  condition: { kind: "bossDefeated", bossId: "guardian_verdant" },
  permanent: true, hidden: false,
}
```

**Validation rules that must fail.** `grants` absent; a `condition` of kind `essenceTotal` with a negative threshold; a `bossDefeated`/`regionReached` condition whose reference does not resolve; `grants.kind="difficulty"` with a difficulty outside R-1.3's mode set; two unlock records granting the same target (a target may have at most one unlock — duplicates are an error).

**Must resolve.** `grants` target → `CharacterDef`/meta-upgrade/ability; `condition.bossId` → `BossDef`; `condition.regionId` → `RegionDef`; each `CharacterDef.unlockRequirementId` and `MetaUpgradeDef.requiresUnlockId` → an `UnlockDef` whose `grants` matches that record; the registry asserts every character and every gated meta-upgrade has exactly one unlock, or none if it is a starting default.

### 5.17 Map (`maps/`)

Owned by `07` §2.1 (the map/region model) and `07` §3 (the **authority split**: gameplay-authoritative JSON vs presentation-only GLB). A `MapDef` is the JSON authority for the map's walkable geometry, region list, arena list, spawn anchors, and portal anchors; the `.glb` carries only visual layers (charter §2.3, `07` §3.2). The GLB is never read by the sim.

```ts
interface MapDef {
  id: string;                        // "map_" prefix (07 §2.1)
  displayName: string;
  presentationGlbId: string;         // presentation-only mesh/visual key (07 §3.2); NOT sim-read

  bounds: { min: Vec3; max: Vec3 };  // m; the whole map's world-space AABB

  walkableGeometry: WalkableVolume[]; // the gameplay-authoritative collision/ground volumes (07 §3.3)
  regions: RegionId[];                // every region on this map (must be a partition of `bounds`)
  startRegionId: RegionId;            // the region a run begins in
  arenas: ArenaDef[];                 // boss-safe arenas referenced by BossDef.arenaId (07 §5.1)

  spawnAnchors: Vec3[];              // m; legal enemy spawn points, validated inside walkable volumes
  playerStart: { position: Vec3; facingRad: number };  // run start pose
  portalAnchors: { id: string; position: Vec3; targetRegionId: RegionId | null }[];  // R-13.x gates
  navGridCellM: number;              // m; nav-grid resolution (07 §4.x); default 0.5
  hazardIds: HazardId[];             // every hazard authored for this map (super-set of region sets)
}

interface WalkableVolume {           // a convex ground/collision volume (07 §3.3)
  shape: "box" | "cylinder";
  position: Vec3;                    // m; centre
  sizeM: Vec3;                       // m; half-extents (box) or (r, h, r) (cylinder)
  role: "floor" | "wall" | "ledge";  // "wall"/"ledge" occlude; "floor" is walkable
}

interface ArenaDef {                 // 07 §5.1
  id: string;                        // matches a BossDef.arenaId
  bounds: { min: Vec3; max: Vec3 };  // m; the arena's playable AABB
  entryGateIds: string[];            // portalAnchors[].id that lead into the arena
  sealOnBossFight: boolean;          // default true; R-12.6 the arena closes when the fight starts
}
```

**Example record** — `maps/data/map_verdant_wilds.ts` (from `07` §2.x):

```ts
{
  id: "map_verdant_wilds", displayName: "Verdant Wilds",
  presentationGlbId: "glb_verdant_wilds",
  bounds: { min: [-40, 0, -40], max: [40, 8, 40] },
  walkableGeometry: [
    { shape: "box", position: [0, 0, 0], sizeM: [40, 0.5, 40], role: "floor" },
    { shape: "box", position: [0, 4, 40], sizeM: [40, 4, 0.5], role: "wall" },
  ],
  regions: ["region_verdant_outer"], startRegionId: "region_verdant_outer",
  arenas: [{ id: "arena_verdant_gate", bounds: { min: [20, 0, 20], max: [36, 8, 36] },
             entryGateIds: ["portal_to_gate"], sealOnBossFight: true }],
  spawnAnchors: [[-30, 0, -30], [30, 0, -30], [-30, 0, 30], [30, 0, 30]],
  playerStart: { position: [0, 0, 0], facingRad: 0 },
  portalAnchors: [{ id: "portal_to_gate", position: [28, 0, 28], targetRegionId: null }],
  navGridCellM: 0.5,
  hazardIds: ["hazard_thorn_patch"],
}
```

**Validation rules that must fail.** `bounds.min` not component-wise `< bounds.max`; empty `walkableGeometry` or no volume with `role="floor"`; a `sizeM` component `≤ 0`; `regions` empty; `startRegionId` not in `regions`; a region whose `bounds` is not contained in the map's `bounds`; `arenas` empty when a boss on this map declares an `arenaId`; a duplicate `arenas[].id`; an `entryGateIds` member not in `portalAnchors`; a `spawnAnchors` point outside every `role="floor"` volume (profile validator, `07` §3); `playerStart.position` off the walkable floor; `portalAnchors[].targetRegionId` set to a region not on this map; `navGridCellM ≤ 0`; `hazardIds` naming a hazard whose own `mapId` differs.

**Must resolve.** Every `regions[]` id → `RegionDef`; `startRegionId` → a `RegionDef`; every arena → the `BossDef.arenaId`s that reference it; `portalAnchors[].targetRegionId` → a `RegionDef`; every `hazardIds` member → a `HazardDef`; the registry asserts the map's region list equals the set of regions whose `mapId` is this map (no orphan regions and no dangling ids), and that the region graph rooted at `startRegionId` reaches every region.

---

## 6. The content registry

### 6.1 Purpose

The `ContentRegistry` is the single, frozen, validated view of all content that the sim reads. It is the implementation of the L1→L2 seam named in `02-simulation.md` §2.3 and injected into `createSim(deps)`. There is exactly one registry per application instance. Nothing reads content except through it.

```ts
interface ContentRegistry {
  readonly contentVersion: string;            // §7.2
  readonly schemaVersion: string;             // §7.1

  readonly characters: ReadonlyMap<string, CharacterDef>;
  readonly abilities: ReadonlyMap<string, AbilityDef>;
  readonly ultimates: ReadonlyMap<string, UltimateDef>;   // a filtered view over abilities
  readonly upgrades: ReadonlyMap<string, UpgradeDef>;
  readonly evolutions: ReadonlyMap<string, EvolutionDef>;
  readonly statuses: ReadonlyMap<string, StatusDef>;
  readonly enemies: ReadonlyMap<string, EnemyDef>;
  readonly eliteModifiers: ReadonlyMap<string, EliteModifierDef>;
  readonly bosses: ReadonlyMap<string, BossDef>;
  readonly phases: ReadonlyMap<string, BossPhaseScript>;
  readonly regions: ReadonlyMap<string, RegionDef>;
  readonly waveSets: ReadonlyMap<string, WaveSet>;
  readonly hazards: ReadonlyMap<string, HazardDef>;
  readonly dropTables: ReadonlyMap<string, DropTableDef>;
  readonly metaUpgrades: ReadonlyMap<string, MetaUpgradeDef>;
  readonly unlocks: ReadonlyMap<string, UnlockDef>;
  readonly maps: ReadonlyMap<string, MapDef>;

  // derived / reverse indexes, computed at build time (never authored)
  readonly abilityBySpecialUpgrade: ReadonlyMap<string, string>;   // §5.5 bijection
  readonly behaviourKeys: ReadonlySet<string>;                     // R-18.16 registered keys
  readonly defaultRunSetup: { characterId: CharacterId; mapId: MapId };
}
```

### 6.2 Keying

Every map is keyed by the record's `id` (R-1.4 deterministic order is preserved separately — see §6.4). A `Map` guarantees unique keys; the builder inserts with an explicit duplicate check, so a duplicate id **aborts** (§8) rather than silently overwriting. The `ultimates` map is a **derived view**: every `AbilityDef` with `isUltimate:true`, re-keyed by the same id; it is not a separate collection and cannot contain records the `abilities` map does not.

### 6.3 Load order and the reference pass

The builder runs in four deterministic phases and aborts at the first phase that reports errors (after collecting *all* errors within that phase, §8).

1. **Parse and shape-validate** each collection independently. Records are authored as typed TypeScript modules (§10.1); parsing is a structural copy plus `schemaVersion` check. No cross-references are touched. Every field, range, enum, and unknown-key rule from §4 and §5 is enforced here.
2. **Index.** Insert every record into its map with duplicate detection. Build the set of behaviour keys and delivery kinds (R-18.16). No reference resolution yet.
3. **Resolve references.** Run the reference pass of §4.7 (implemented in `validate/refs.ts`) over every reference enumerated in §5's "Must resolve" lists, per type. This phase also computes the derived fields (e.g. `AbilityDef.evolutionIngredientOf`, reverse indexes) so authored values cannot disagree with structure.
4. **Profile validation.** Run `validate/profile.ts`: map/region bounds containment, spawn-anchor walkability, arena coverage, region-graph acyclicity and reachability from `startRegionId`, phase-threshold monotonicity, evolution bijections, ultimate-per-character cardinality, status-roster completeness. This is where the checks that need the *whole* set (not one record) live.

Only after all four phases succeed is the registry built, deep-frozen (§4.8), and handed to `createSim`. A failure in any phase means **no registry and no run** (§8).

The dependency order is the order of the "Must resolve" lists and is acyclic by construction: `StatusDef` and behaviour keys have no content dependencies; `AbilityDef` depends on `StatusDef`, behaviours, and `EnemyDef` (via summon); `EnemyDef` depends on behaviours, `StatusDef`, `DropTable`; `EvolutionDef` depends on abilities and `Special` upgrades; `BossPhaseScript` depends on `BossMoveDef`, `EnemyDef`, `HazardDef`; `RegionDef` depends on `MapDef`, waves, enemies, elites, hazards, bosses; `MapDef` depends on regions and hazards; `CharacterDef` depends on abilities, upgrades, and unlocks; `UnlockDef` depends on characters, boss, and region. Because resolution runs after every record is indexed, the builder does not need a topological sort — only the compile-time type graph does.

### 6.4 Determinism

Maps preserve insertion order for iteration where the sim relies on it (R-1.4), and the builder **sorts each collection by `id`** before freezing so iteration order is a function of content, not of file discovery order. Where a system needs the rulebook's explicit tie-break (R-5.5, R-9.9), it sorts the live set, not the registry.

### 6.5 The fixture-backed variant

Tests never load the shipped catalogue. `02-simulation.md` §10.2 requires a fixture-backed registry so a test can assert exact numbers. The builder is parameterised by a **source** — an object of record arrays — so the same code path builds both:

```ts
buildRegistry(source: ContentSource, schemaVersion: string): Result<ContentRegistry>
```

- **Production source** = the shipped collections under `content/*/data/`.
- **Fixture source** = a test-local object; `content/test-fixtures.ts` exports `emptySource()` and small named fixtures (`fixtureMinimal` — one of everything, `fixtureTwoCharacters`, `fixtureBroken*` — one deliberately invalid record per error class for §8's tests).
- The **same validators** run on both, so a fixture that passes proves the validators accept it and a test's numbers are guaranteed to be the numbers the sim will see.

The fixture registry is built once per test file (or per `beforeAll`) and passed to `createSim`; a test that needs a different content set builds its own. This keeps `14-testing.md`'s goal — tests that assert exact values against a known, small content set — achievable without shipping test content.

### 6.6 Read-only after load

**The registry is read-only after load.** It is deep-frozen; the type the sim imports is `Readonly<ContentRegistry>` and every record type is exposed through `Readonly<>`. There is no mutation API, no cache, no lazy field. A system that needs per-instance variation writes it to a component (`02-simulation.md` §4.4), never back onto the record. This is what makes a replay deterministic (R-16.8): given the same `contentVersion` and seed, the same registry is read.

---

## 7. Content versioning and migration

### 7.1 The scheme

Content versioning has two levels (§4.2):

- **`schemaVersion`** — a `major.minor` string per data collection, naming the *contract* the records were authored against (which fields exist, their types, their defaults). It changes when this document changes a record's shape. It is authored in each collection's `index.ts` and checked at parse time: a collection whose `schemaVersion` major differs from the validator's expected major fails load (§8).
- **`contentVersion`** — one string for the whole registry, the **fingerprint** of the validated content set. It is computed at build time as a stable hash over the sorted `(type, id, canonicalised-record)` tuples. Because the records are frozen and the collection sorted, the hash is a pure function of content. `contentVersion` is folded into the replay hash seed (R-16.8, `02-simulation.md` §7.2), so two runs with different content can never alias in a replay.

The two are independent: a value-only balance retune changes `contentVersion` but **not** `schemaVersion` (§9); a schema addition changes both.

### 7.2 What a save references

A save does **not** embed content records; it embeds the `contentVersion` string it was created under and the run's content-derived **ids** (the player's owned `abilityId`s, `upgradeId`s, the region, etc.). The save schema itself belongs to `12-save.md`; this document fixes only the contract:

- **On load, the save's `contentVersion` is compared to the running registry's.** A mismatch is *reported*, not fatal: the run resumes if every id it references still resolves.
- **Every content id in the save is resolved against the running registry at load time**, through the same reference pass (§6.3). A save that names an id the running registry no longer has cannot be resumed as-is.

### 7.3 Deleted or renamed content

The explicit rule:

- **Content ids are stable forever within a shipped build's lifetime.** A released id is never repurposed to mean a different thing, and is never silently reused for a new record. Renaming an id is a **delete + add**, and is treated as a save-breaking change.
- **Renaming is by `name`/`displayName`, not by `id`.** Display text is free to change; the id is identity. (The registry's canonicalisation for `contentVersion` hashes ids and structural fields, and includes display strings, so a display rename is still a content change and moves the fingerprint — but it does not break a save, because the save holds ids.)
- **A deleted or renamed id that a save references fails the resume**, and the save is offered the options `12-save.md` defines (resume-with-that-run-abandoned, or a best-effort migration table). This document does not own that UI decision; it owns the invariant that the *sim never invents a replacement*.

### 7.4 Migration

For an id that genuinely must change (a typo in a shipped slug, a forced re-namespace), the mechanism is a **content migration table**: a versioned list of `{ from: id, to: id }` applied at the save-load boundary, never inside the sim. The migration table is itself content-versioned and is consulted only when a save's `contentVersion` is older than the running one. The MVP ships an **empty** migration table (init brief §20: no live-ops); the mechanism is specified now so that adding a first migration entry is a data change, not a code change.

---

## 8. Validation failure policy

### 8.1 By error class

| Error class | Detection | Behaviour | Developer sees | Fails build/CI? |
|---|---|---|---|---|
| **Missing required field** | shape validator | abort load | path + field + "required" | yes |
| **Bad type** (string where number, etc.) | shape validator | abort load | path + expected type + received | yes |
| **Out-of-range value** (`≤ 0` where positive required, fraction outside `[0,1]`, level over cap) | shape validator | abort load | path + value + the range and the **R-ID** that fixes it | yes |
| **Unknown field** | shape validator (rejects excess keys) | abort load | path + the unknown key set | yes |
| **Duplicate id** | indexing phase §6.2 | abort load | both paths that declared the id | yes |
| **Unresolvable reference** | reference pass §6.3 | abort load | the reference path + the missing id + the record that owns it | yes |
| **Whole-set violation** (region graph cycle, roster incomplete, bijection broken, anchor off-floor) | profile pass | abort load | the rule and the participating ids | yes |
| **Warning-class** (orphan drop table, duplicated ultimate, evolution-magnitude-only) | any phase | **load succeeds**, warning recorded | path + message | no (reported) |

### 8.2 How it is reported

The validator collects **all** errors (do not stop at the first), each as `{ phase, contentType, recordPath, fieldPath, code, message, ruleId? }`, and renders them grouped by `recordPath`. A designer sees, per bad record, every problem at once — the cost of one load cycle, not one per field. The report names the file path of each record (the authoring file, §10.1), so the fix location is unambiguous.

### 8.3 Development versus production

**Development.** The report renders in the dev overlay and the console; the app refuses to start a run. A **partial-content dev mode** is deliberately *not* provided for shipped content: the rule (§2.2) is that invalid content fails loudly, and letting a developer run with a broken set masks exactly the error the policy exists to catch. Where a developer needs to iterate, they add a *deliberately small valid fixture* (§6.5), never a bypass. The one concession is that `fixtureBroken*` fixtures (§6.5) may be loaded by the validator unit tests, which assert the errors *are* produced.

**Production.** The shipped `contentVersion` is validated **at build time** (below), so production never meets invalid shipped content. If, despite that, a build-time or runtime validation error occurs (an unexpected state, a corrupted bundle), the app fails closed: it shows the error and does not start a run. It never defaults, never drops the record, and never continues with a partially-valid set.

### 8.4 The CI rule

**Content validation runs in CI against all shipped data.** A build step imports the full shipped catalogue, calls `buildRegistry` on it, and fails the build if any error of §8.1's abort classes is reported. This is the gate named in `14-testing.md`. The JSON-Schema diff (§3.3) and the fixture round-trip tests run in the same gate. A PR that adds a record with a dangling reference, a duplicate id, or an out-of-range value cannot merge. This is how §2.2's "fails fast and loudly" is enforced *before* a player ever runs the build.

---

## 9. Balance values separate from logic

### 9.1 The rule

Init brief §17 and charter §2.4 require that **balance values live in data and system logic never hard-codes them**. Concretely: a number that a designer may want to tune is a field in a §5 record; it is not a literal in a system. A system reads `ability.baseDamage`; it does not contain `12`. R-1.1's units rule and R-16.8's content fingerprint make the rule checkable — if a value were in code, changing it would not move `contentVersion`.

### 9.2 A worked change

**Task: retune `cinder_bolt` from 12 damage at a 1.10 s interval to 14 damage at a 0.95 s interval.**

Files that change:

| File | Change |
|---|---|
| `src/content/abilities/data/cinder_bolt.ts` | `baseDamage: 12 → 14`; `attackIntervalS: 1.10 → 0.95` |
| `src/content/abilities/data/cinder_bolt.ts` `upgradeTrack` | (optionally) the level multipliers, if the retune is meant to carry through levels |

That is the complete change. **No code file changes.** Specifically:

- No system file changes — the damage system reads `AbilityDef.baseDamage` (R-6.1) and the scheduler reads `AbilityDef.attackIntervalS` (R-5.3); neither contains the number.
- `schemaVersion` does **not** change (no field was added, removed, or retyped) — §7.1.
- `contentVersion` **does** change (the record's canonical form changed), so any replay recorded before the retune will correctly report a content mismatch — §7.2.
- The balance tables in `04` §3 (the design doc's example numbers) are *documentation*; they are updated in the same PR for consistency but the build does not read them.

The inverse test proves the rule: if retuning `cinder_bolt` required editing a file under `src/sim/`, the value was in the wrong place and the PR is wrong. The CI content gate (§8.4) does not catch this (both versions are valid); the review rule does, and the design docs state it so a reviewer knows to look.

---

## 10. Authoring workflow

### 10.1 Where data files live

Records live under `src/content/<type>/data/`, one directory per type (§3.2). The decision is **file-per-record**.

**File-per-record, not file-per-collection.** Justification: (1) a record is the unit of review — a PR that retunes one ability touches one file, so blame and diffs are per-record; (2) ids are stable and unique, so a filename equal to the id (`cinder_bolt.ts`) makes the record findable by `rg` and by the id alone; (3) the content validator reports *file paths*, which are then the exact fix location; (4) a merge conflict on two different records is impossible. The cost — many small files — is paid once by the `index.ts` barrel that collects them into an array; Vite tree-shakes and the collection is a static array, so there is no runtime cost. A large collection (e.g. a hundred attribute upgrades generated from a table) may use a single **generated** file-per-collection, provided the generator is itself deterministic and checked into the repo; the hand-authored default is file-per-record.

### 10.2 Naming conventions

- Record file: `<id>.ts` (the id slug).
- Boss phase scripts: co-located with the boss under `bosses/data/<boss_id>.data/phase_<boss>_pN.ts` (§5.10), because a phase is meaningless without its owner and co-location keeps the boss's whole definition in one directory.
- Collection barrel: `data/index.ts`, exporting `export const <collection>: <Type>[] = [...]` in a **sorted-by-id** order (the builder re-sorts, §6.4, but a sorted authored list keeps the file reviewable).
- Assets: icon and model keys (`iconId`, `modelId`, `presentationGlbId`) are strings resolved by the presentation layer (`10-presentation`); content never imports an asset, only names one.

### 10.3 Adding content without touching TypeScript

**Honest answer: a designer cannot add a *new kind of content* without touching TypeScript, but a designer can add a *record of an existing kind* with no TypeScript change only if the project adopts a data-only format. Within the MVP's TypeScript-as-source-of-truth decision (§3.1), adding a record means adding one `.ts` file whose content is a plain object literal — no code, no imports beyond the type — and one line in that collection's `data/index.ts`.**

The realistic MVP workflow is therefore:

1. A designer authors `src/content/abilities/data/new_ability.ts` as a typed object literal (§5.2's example is the template). Because the record is typed, the editor autocompletes every field and flags a wrong type before the build. This is the *only* TypeScript the designer writes: a data literal. No logic.
2. They add `import { NewAbility } from "./new_ability";` and append it to the array in `data/index.ts`.
3. They run the content gate (§8.4) locally — this is the feedback loop; it names any missing field, bad reference, or out-of-range value with a file path.
4. If the record needs a value with no default and the field does not yet exist, that **is** a schema change and requires the owning sibling doc + this document to add the field first (§3.3) — which is a deliberate gate, not an accident.

If a future milestone wants true "no TypeScript at all", the option is a JSON/JSON5 authoring format plus a generated typed wrapper, keeping the same validators; that would let a designer add records in a spreadsheet and export JSON. It is **not** in the MVP (init brief §20) and is recorded in `## Deferred`.

---

## 11. Traceability

Each in-scope R-ID maps to the section that expresses it and the module/file that owns the data side. "Owning module" is the L1 file that carries the schema; the rule's *behaviour* is owned by the sibling doc named in §5 and by the sim module cited there.

| Rule ID(s) | Expressed in | Owning content file |
|---|---|---|
| R-1.1 (seconds/metres, never ticks) | §4.3 | `validate/validate.ts` (unit check), every `types.ts` |
| R-1.3 (run modes) | §4.5, §5.16 | `unlocks/types.ts` (`UnlockGrant.difficulty`) |
| R-1.4 (deterministic iteration) | §6.4 | `registry.ts` (sort-before-freeze) |
| R-3.4 (collision radius), R-3.12 (knockback) | §5.2, §5.7, §5.9 | `abilities/types.ts`, `enemies/types.ts`, `bosses/types.ts` |
| R-3.13 (cast/telegraph never roots) | §5.2, §5.7 | `abilities/types.ts` (`castTimeS`), `enemies/types.ts` (`telegraphS`) |
| R-5.1–R-5.3 (slots, trigger, cadence) | §5.2, §5.1 | `abilities/types.ts`, `characters/types.ts` |
| R-5.5 (targeting tie-break) | §4.6, §5.2 | `abilities/types.ts` (`targetStrategy`) |
| R-5.6–R-5.7 (filters, range, LOS) | §5.2, §5.7 | `abilities/types.ts`, `enemies/types.ts` |
| R-5.8–R-5.9 (motion, lifetime, speed) | §5.2 | `abilities/types.ts` |
| R-5.10–R-5.13 (spread, pierce, multi-hit, geometry) | §5.2 | `abilities/types.ts` |
| R-5.14 (trigger kinds) | §5.4 | `upgrades/types.ts` (`TriggerEffect`) |
| R-5.15 (ultimates, cooldown, CC) | §5.3 | `ultimates/schema.ts` |
| R-5.16 (summon cap, replaces-oldest) | §5.2 | `abilities/types.ts` (`SummonDef`) |
| R-6.1–R-6.4 (damage packet, crit) | §5.2 | `abilities/types.ts` |
| R-6.5–R-6.7 (elements, default, status-by-element) | §4.5, §5.2, §5.6 | `core/content-enums`, `statuses/types.ts` |
| R-8.1–R-8.15 (status roster, stacking, tick, expiry, boss immunity) | §5.6 | `statuses/types.ts`, `statuses/schema.ts` |
| R-9.1 (enemy tiers) | §5.7 | `enemies/types.ts` (`tier`) |
| R-9.3 (pickup/drop spawning) | §5.14 | `drops/types.ts` |
| R-9.4 (Essence) | §5.7, §5.9, §5.15 | `enemies`, `bosses`, `meta-upgrades` types |
| R-9.9 (reward tie-break) | §6.4 | `registry.ts` |
| R-9.11 (fallback pool) | §5.4 | `upgrades/types.ts` (`fallback`) + registry invariant |
| R-10.1–R-10.2 (upgrade categories, rarity) | §4.5, §5.4 | `upgrades/types.ts`, `core/content-enums` |
| R-10.6 (compatibleTags) | §4.6, §5.4, §5.1 | `upgrades/types.ts`, `characters/types.ts` |
| R-10.8 (level caps) | §5.4, §5.2 | `upgrades/schema.ts`, `abilities/schema.ts` |
| R-10.10 (prerequisites) | §5.4 | `upgrades/types.ts` (`Prerequisite`) |
| R-10.12–R-10.14 (evolution expressiveness, registry dispatch) | §5.5, §5.2, §3.1 | `evolutions/schema.ts`, `abilities/schema.ts` |
| R-12.3–R-12.4 (elite promotion, modifiers) | §5.8 | `elite-modifiers/types.ts` |
| R-12.5–R-12.10 (boss classes, phases, moves, immunity) | §5.9, §5.10 | `bosses/types.ts`, `bosses/schema.ts` |
| R-12.6 (clear conditions, arena seal) | §5.11, §5.17 | `regions/types.ts`, `maps/types.ts` |
| R-13.1–R-13.2 (map/region ids, bounds) | §4.1, §5.11, §5.17 | `regions/types.ts`, `maps/types.ts` |
| R-13.6 (environment hazards) | §5.13 | `hazards/types.ts` |
| R-14.7 (aim inheritance) | §5.2 | `abilities/types.ts` (`aimInherit`) |
| R-15.4–R-15.5 (Essence cost, permanent upgrades) | §5.15 | `meta-upgrades/types.ts` |
| R-15.6 (per-region scaling) | §5.11 | `regions/types.ts` (`entryProfile`) |
| R-15.7–R-15.8 (unlocks, creature record) | §5.16, §5.1 | `unlocks/types.ts`, `characters/types.ts` |
| R-16.8 (content-version fingerprint) | §4.2, §7.1 | `registry.ts` (`contentVersion`) |
| R-18.3–R-18.4 (spawn placement, arena saturation) | §2.4 | `validate/profile.ts` (load), sim at runtime |
| R-18.16 (behaviour-registry dispatch) | §2.2, §5.7 | `registry.ts` (`behaviourKeys`), `enemies/types.ts` |
| R-18.17–R-18.18 (pool drop, NaN guard) | §2.4 | sim (not content; listed for boundary clarity) |

---

## 12. What this document does not own

- **The semantics of an ability's fields.** What `targetStrategy:"lowest_health"` *means* in the sim, how crit is rolled, how a damage packet folds — owned by `03-combat.md` and `04-abilities-upgrades.md`. This document fixes the *name and type* of `targetStrategy`, never its behaviour.
- **Enemy AI.** The behaviour modules' internal logic, the spawn director's algorithm, elite selection procedure — owned by `06-enemies-bosses.md`. This document fixes the *behaviour-module reference shape* and the *data inputs* the director reads (pools, budgets, curves), never the director itself.
- **Map layout and collision generation.** The nav grid, the collider build, the walkability rules, the GLB↔JSON boundary — owned by `07-world-stages.md` (§3, §4). This document fixes the `MapDef` shape and the load-time precondition checks; it does not define what "walkable" means geometrically beyond the AABB containment test.
- **Presentation.** Meshes, materials, VFX, HUD — owned by `09`/`10`. This document fixes the *string keys* (`modelId`, `iconId`, `presentationGlbId`) content uses, never how they resolve.
- **The save format.** `12-save.md` owns how a save is written; this document owns only the contract (§7.2): that ids and `contentVersion` are the interface, and that an unresolvable id is not silently replaced.
- **The sim's runtime state.** Components, pools, per-instance stacks — owned by `02-simulation.md`. This document fixes content definitions only.
- **Tooling and pipeline.** The CI gate is specified here (§8.4) as a *requirement*; its implementation (the script, the runner) is owned by `14-testing.md` and the build config.

---

## Deferred (needs a decision)

Each item below is a field or type this document had to name because a sibling doc's example or rule required it but the sibling's field table never named it. The fix is a one-line addition to the sibling, after which this document's definition is authoritative and needs no change.

1. **`AbilityDef.knockback`, `stunChance`, `chainCount`, `chainRangeM`** — used in `04` §3's worked examples (`bramble_sweep`, `voltaic_arc`) but absent from `04` §2's field tables. **Owner: `04`.** Also `attackIntervalS` vs `fireRateHz` naming must be reconciled (`04` uses `attackIntervalS` in §3.1; this doc follows it).
2. **`AbilityDef.baseDamagePerTick`** — needed to express `04` §3's `stone_eruption` ground zone, whose damage is per tick, not per cast. **Owner: `04`.**
3. **`TriggerEffect` member set** — `04` §7.3 names the type but does not enumerate its members. This document enumerates `dealDamage | applyStatus | grantShield | heal`. **Owner: `04`.**
4. **`UpgradeEffect.essence`** (a dedicated effect member) — the R-9.11 `fallback_essence` upgrade grants Essence, which the current `04` §7.3 union cannot express without overloading `heal`. **Owner: `04`.**
5. **`AbilityDef.charges`** — `04` §2.2/Deferred discusses charges; this document makes it a field with default 1. **Owner: `04`.**
6. **`UltimateDef.bossCcImmuneSafe`** — R-5.15 requires an ultimate to declare its boss-CC interaction, but no field expresses it. **Owner: `01`/`04`.**
7. **`EnemyDef.eliteTierGate`** — `06` §6 permits elite promotion per tier but the `EnemyDef` field that gates it is unnamed. **Owner: `06`.**
8. **`BossMoveDef.spawnsHazardId`** — `06` §9.2's moves can drop environmental hazards (boss summons the arena's hazard) but no field carries it. **Owner: `06`.**
9. **`DropTableDef` / `DropEntry`** — `01` §9 and `06` name drop behaviour but never name the *table* type; `dropTableId`/`dropEscalation` fields on enemies/elites/bosses/regions need a target. **Owner: `01`/`06`.** Also decide whether XP/Essence values stay on the enemy record (this document's assumption) or move into the drop table — they are currently duplicated conceptually.
10. **`RegionDef.entryProfile.enemyStatScale` / `playerLevelTarget`** — R-15.6 requires per-region scaling; `07` §2 names the region fields but not the scaling sub-object. **Owner: `07`.**
11. **`WaveSet.hordeBudgetCurve`** — `06` §7/§8 specifies a per-wave budget curve but does not name where it lives (region, set, or wave). This document puts it on the `WaveSet`. **Owner: `06`.**
12. **`HazardDef.affects == "enemy"` with a `statusApplied`** — the schema cannot currently express a hazard that debuffs enemies; either drop the combination from the MVP or add an enemy-status application path (a sim capability, not just a schema field). **Owner: `06`/`07`.**
13. **`StatusDef.cleanseable`** — R-8's cleanse rules exist but the per-status flag is unnamed; confirm which statuses are uncleansable. **Owner: `01`/`03`.**
14. **`MapDef.portalAnchors` shape** — `07` names portals/gates but the anchor record (`{id, position, targetRegionId}`) is invented here; reconcile with `07`'s gate model. **Owner: `07`.**
15. **`schemaVersion` string format** — whether content collections carry a `major.minor` (this document's assumption) or a semantic string shared with the save version. **Owner: `11`/`12`** — a joint decision with `12-save.md`.
16. **True code-free authoring format (JSON/JSON5 + generated types)** — deliberately out of MVP scope (init brief §20); recorded so the expansion path is known. **Owner: `15-roadmap`.**
17. **Content migration table** — specified (§7.4) but shipped empty; the first real entry is a future decision. **Owner: `12-save`/`15-roadmap`.**

<!-- END-OF-DOCUMENT -->