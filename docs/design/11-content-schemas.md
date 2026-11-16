# 11 — Content schemas, validation and versioning

**Status:** authoritative for content data — the schema of every content type, how it is loaded and validated, how it is versioned, and what happens when it is wrong. Complete for the MVP; a faithful, superset-free echo of `04`, `05`, `06`, and `07`.
**Owner layer(s):** L1 `content` (all definitions, schemas, validators, balance tables). Consumed **read-only** by L2 `sim` through `ContentRegistry` (charter §2.3, `02-simulation.md` §2.3); never imported by L3/L4/L5 except as the frozen registry handoff.
**Depends on:** `DESIGN-CHARTER.md` (binding — §2.1 units/time, §2.3 layer model, §2.4 extensibility, §2.6 test seams), `01-core-rules.md` (every number; cited by ID, never restated), `02-simulation.md` (§2.3 `ContentRegistry` DI seam, §7.2 content-version seed, §10.2 fixture content), `03-combat.md` (status and modifier semantics), `04-abilities-upgrades.md` (§2 ability model, §4 behaviour registry, §7 upgrade model, §9 evolution recipe), `05-progression-meta.md` (§9 permanent upgrade, §10 unlock), `06-enemies-bosses.md` (§2 enemy, §6 elite, §7 spawn director, §8 wave, §9–10 boss + phase script), `07-world-stages.md` (§2 map/region, §3 arena authority split, §6 hazard), and `docs/horden_spec_and_development_plan_init.md` v1.1 (§17 data-driven content, §20 MVP ceiling).
**Rule IDs owned:** none. Every number belongs to `01-core-rules.md` and is cited by ID. This document owns the *wire format*, the *validator*, the *registry*, and the *versioning* of content data.

Contents: §1 purpose · §2 the load-time contract · §3 schema authoring approach and file layout · §4 cross-cutting conventions · §5 the content types (22) · §6 the content registry · §7 content versioning and migration · §8 validation failure policy · §9 balance values separate from logic · §10 authoring workflow · §11 traceability · §12 what this document does not own · `## Deferred (needs a decision)`.

---

## 1. Purpose

`01-core-rules.md` says **what the numbers are**. `02`–`07` say **what each record means** and fix every record's field set. Init brief §17 requires that characters, enemies, abilities, upgrades, stages, and bosses be *data rather than bespoke code*, and that balance values be kept separate from system logic (§9 below). This document is the missing middle: it fixes the **wire format** of every content record, the **validator** that rejects a malformed one, the **registry** the sim reads, and the **versioning** that keeps a stale save honest.

It is authoritative for exactly four things:

1. **Shape and types.** For each of the 21 content types: the TypeScript interface, every field typed, every unit and default stated. Where a sibling doc names a field, this document uses the same name and type; it never renames and never silently drops a field.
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
└── <type>/                      # one dir per content type (22 total)
    ├── types.ts                 # the TypeScript interface(s) — SOURCE OF TRUTH
    ├── schema.ts                # validate<Type>(record, path): Result — the runtime validator
    ├── index.ts                 # barrel: re-exports types + validator (the module's public surface)
    └── data/                    # the shipped records (§10.1)
        ├── <id>.ts              # one file per record
        └── index.ts             # the collection: exports the record array
```

**Implementation status.** The shipped tree is flatter than this target pattern: `src/content/{abilities,balance,bosses,enemies,evolutions,hazards,keys,maps,player,registry,upgrades}/` hold kebab-case record files (e.g. `src/content/abilities/cinder-bolt.ts`) directly, with `types.ts`, `constants.ts` and an `index.ts` barrel beside them and no `schema.ts` / `data/` split. The `data/` layout, and the `creatures/`, `objects/`, `equipment/` and `skins/` directories, are the planned shape; paths in this document that name them are planned unless stated otherwise.

Naming follows the sibling docs' content directories where they name them (`content/abilities/`, `content/upgrades/`, `content/evolutions/` in `04` §1; `content/enemies/` in `06` §12; `content/maps/verdant_wilds/` in `07` §3.1). The generic `<type>/` above is the *pattern*; the concrete directory names are: `creatures/`, `abilities/`, `ultimates/`, `upgrades/`, `evolutions/`, `statuses/`, `enemies/`, `elite-modifiers/`, `elites/` (§5.8a), `bosses/`, `boss-phases/` (§5.10 — phase scripts live with their boss's `data/`), `regions/`, `waves/`, `hazards/`, `drops/`, `meta/upgrades/` (§5.15), `meta/unlocks/` (§5.16), `maps/`, `objects/` (§5.18), `equipment/` (§5.19), `skins/` (§5.20).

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

**11.4.9 — Localized display fields.** A record may carry an optional Traditional Chinese counterpart to any of its display fields, named after the field's role with the locale suffix: `nameZhHant?`, `descriptionZhHant?`, `effectTextZhHant?`, `requirementTextZhHant?`. A record whose English display name is spelled `displayName` still spells the counterpart `nameZhHant` — the name follows the field's role, not the English spelling. These fields are presentation-only: the sim never reads them, they never enter an offer, a gate, run state or a view-model field the sim consumes, and — unlike the English display strings — they are **excluded from the registry's canonicalisation for `contentVersion`** (§7.3), so translating text never moves the content fingerprint or invalidates a recorded replay. A display site resolves the localized value with the English field as fallback, so an absent counterpart renders exactly as no counterpart at all. Where present each is a non-empty string; the orthography rules of `localization-zh-hant.md` bind these fields as they bind any UI string, and its CI gate scans them.

---

## 5. The content types

One subsection per type. Each gives **the TypeScript interface** (every field typed; every unit and default commented), **a filled-in example record**, **the validation rules that must fail a bad record**, and **the cross-references that must resolve**. Field names and types are taken verbatim from the owning sibling; where a sibling used a field in an example but never named it in its field table, the field is marked `[NEW — see Deferred]` and listed in `## Deferred` for that sibling to adopt.

**Two types are appended, and one type is conspicuously absent.** §5.19 and §5.20 add `EquipmentAppearanceDef` and `SkinDef` (the cosmetic layer: player-selectable appearance and skin), and both are appended as `5.19`/`5.20` for the reason §5.18.5 gives — inserting them beside the records they join would renumber `5.8`–`5.18` and break every existing citation to them. **There is deliberately no `EquipmentDef`**: §5.19.1 tests "equipment" against `04` §7's existing upgrade system and finds it is that system under a different name, so designing a record for it would be the duplicate-definition defect `AGENTS.md` §1 forbids. That finding is the substance of §5.19, not an omission from it.

Every interface shown is the `types.ts` of its directory (§3.2); the validator in `schema.ts` enforces exactly the stated types, ranges, and defaults.

### 5.1 Character (`creatures/`)

Owned by R-15.8 (`01` §15) and filled in by `05` §5.4, `05` §10.5, and `04` §7.1's `compatibleTags` read path. A character is the player creature record: base stats, starting ability, passive trait, ultimate, and unlock requirement.

> *(Corrected: this section named the directory `characters/`, and named it so at §3.2, §5.1's heading, its example-record path, and three §11 traceability rows. `10-modules.md` is authoritative for the module map (`AGENTS.md` §1) and names it `content/creatures/` at `10`:70 and `10`:115; R-15.8 likewise says "**Creature** stat schema" and "each **creature** record". The directory is `creatures/`. **The type is deliberately still `CharacterDef`/`CharacterId`** — see §5.1.1's type-name ruling.)*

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
  passiveTraitId: string | null;    // always-on passive instance, slot -1 (04 §5.3); null = no passive (R-15.8's amendment, D-91)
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

**Example record** — `creatures/emberling/emberling.ts` (§5.1.1's directory-per-creature layout):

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

**Must resolve.** `startingAbilityId` and `ultimateId` → `AbilityDef` (§5.2/§5.3); `ultimateId`'s def must have `isUltimate: true`; a **non-null** `passiveTraitId` → an `UpgradeDef` of category `Passive` (§5.4), and a null one resolves to nothing and is valid; `unlockRequirementId` → an `UnlockDef` (§5.16); every `compatibleTags` entry across the whole registry must be a member of some character's `tags` (or `"any"`).

**P2 records (`DECISIONS.md` D-91).** The three MVP records carry equal `baseMaxHealth`, `baseMoveSpeedMult`, `statModifiers` and `tags` (`R-15.8`'s amendment) and differ only in `startingAbilityId` and `ultimateId`; each sets `passiveTraitId: null`, which `08` §2.4 shows as "not in this phase". The example above shows a record with a passive, as the schema allows; it is not a P2 record. The validator accepts a null passive and still rejects an empty string. A content test (not the validator, so a later record may differ) asserts that the three shipped records are equal in every field except `id`, `displayName`, `description`, `modelId`, `startingAbilityId`, `ultimateId` and `unlockRequirementId`.

#### 5.1.1 Directory-per-creature: the `creatures/` layout

**The decision.** A creature is **one self-contained directory**, not one flat file. §10.1's *file-per-record* rule is **preserved and extended**, not replaced — see the four justifications below, each of which survives. A creature directory holds its record, its exclusive abilities, its passive, its ultimate, and its evolutions, so that **adding a 4th creature is one new directory plus (at most) one registry entry, and zero edits to any existing system** (`AGENTS.md` §3).

**Type name vs directory name — the ruling, stated because the two deliberately disagree.** The directory is **`creatures/`** (per `10`:70/`10`:115, the module-map owner). The interface stays **`CharacterDef`**, the brand stays **`CharacterId`**, the registry member stays **`characters`**, and the fields stay **`characterId`**. This is **not** an oversight and **not** a rename that was skipped:

- `CharacterDef` is cited **by name** in at least six other documents — `04` (`04:848`, `04:908`, `04:1176`), `05` (`05:972`, `05:1003`, `05:1037`, `05:1205`, `05:1217`), `12` (`12` §3.3.1, §3.3.3, §5.1 and §5.4 — four sections, cited by section because `12` grew by several hundred lines this session and its line numbers moved), and `16` (`16:5`, `16:77`, `16:134`, `16:260`, `16:268`, `16:272`). `16:134` and `12` §5.4/§5.1 cite `CharacterDefId`/`CharacterDef.id` as an id type.
- R-15.8 names the **record** a "**Creature** stat schema" and "**each creature record**" (`01`:756) — but it names **no type**, so the rulebook does not compel a rename.
- A type rename would therefore be a **cross-document change with a blast radius of six documents**, none of which this worker owns. Per `AGENTS.md` §1 a shared artifact has **one owner**; the type name is a shared artifact across those six, and renaming it is a different change with a different blast radius from the directory fix.
- **The one-owner rule is satisfied either way**, because a directory and a type are different artifacts: `10` owns the *directory*, and this document owns the *type declaration*. They are allowed to differ in spelling, and they do — for the same reason `content/enemies/` holds `EnemyDef` and `content/elites/` holds `EliteDef`. **The concept is a creature; the type keeps its historical name.**

> **Escalation E-1 (type rename, not taken).** If the owner wants the type renamed `CreatureDef`/`CreatureId` to match the directory, that is a **six-document coordinated rename** (`04`, `05`, `11`, `12`, `16`, plus any traceability row citing them), **not a change this document may make unilaterally**. It is recorded in `## Deferred` and is **not** done here.

**The layout.** `creatures/` is the one content directory that is a *composite*: the type directory from §3.2, with a nested directory per creature beneath `data/`.

```text
src/content/creatures/                 # §3.2's per-type directory (types.ts / schema.ts / index.ts)
├── types.ts                           # CharacterDef, StatModifier, CharacterId — SOURCE OF TRUTH (§3.3)
├── schema.ts                          # validateCharacterDef: ValidatorOf<CharacterDef>
├── index.ts                           # barrel: types + validator + the assembled collection (§6)
└── data/
    ├── index.ts                       # THE ONLY AUTHORED LIST — one line per creature (§5.1.3)
    ├── emberling/                     # ONE DIRECTORY PER CREATURE — self-contained
    │   ├── emberling.ts               # the CharacterDef record  (id === dir name, §10.2)
    │   ├── abilities/
    │   │   ├── cinder_bolt.ts         # startingAbilityId target — creature-exclusive
    │   │   └── pyre_cataclysm.ts      # ultimateId target — creature-exclusive (isUltimate: true)
    │   ├── passive.ts                 # passiveTraitId target — an UpgradeDef (category: Passive)
    │   └── evolutions/
    │       └── evo_cinder_maelstrom.ts # this creature's exclusive evolution recipe(s)
    ├── aquafin/                       # identical shape; no file outside this directory changes
    │   └── …
    └── thornback/
        └── …
```

**The four §10.1 justifications, addressed one by one.** §10.1 gives four reasons for file-per-record. A directory-per-creature **preserves all four**, because the *files inside the directory are still named for their records* — the directory adds a level, it does not merge records:

| # | §10.1 justification | Status under directory-per-creature |
|---|---|---|
| 1 | **A record is the unit of review** — a PR that retunes one ability touches one file; blame and diffs are per-record. | **Preserved, and strengthened.** Every record is still its own file (`cinder_bolt.ts`, not a blob). A creature's whole kit now also reviews as **one coherent unit** — a PR adding a creature is one directory, and a reviewer sees the record, its abilities, passive, ultimate and evolutions together rather than scattered across five top-level collections. Per-record blame is unchanged. |
| 2 | **Findable by id** — filename equal to the id makes the record findable by `rg` and by the id alone. | **Preserved.** Each record's file is still named for its id. The creature record additionally sits in a directory of the same id (`emberling/emberling.ts`), so `rg emberling` finds the whole kit. This is the property that makes the layout navigable. |
| 3 | **The validator reports file paths** as the exact fix location. | **Preserved, with one stated obligation.** The validator's `recordPath` (§8) is the **full path including the nested directory** (`creatures/data/emberling/abilities/cinder_bolt.ts`). §8's report already carries a path, so no schema change is needed — but the collector must preserve the nested path rather than flattening it to a basename. **Stated as a requirement, not assumed.** |
| 4 | **A merge conflict on two different records is impossible.** | **Preserved.** Two workers adding two different creatures write two disjoint directories and touch **no shared file**. The only shared file is `data/index.ts` — see §5.1.3, which is what keeps that from reintroducing the conflict the rule exists to prevent. |

**Consequence for §10.1's "file-per-record" wording.** The rule is **not weakened**. It is restated in §10.1 as **file-per-record, directory-per-creature**: records stay one-per-file (all four justifications hold); a creature additionally *groups* its own records. §10.1 keeps its four justifications verbatim and gains the composite-directory exception, which is the same exception §10.2 already makes for boss phase scripts (co-located with their owner, `bosses/data/<boss_id>.data/`). **This layout follows that existing precedent rather than inventing a new one.**

#### 5.1.2 Shared versus creature-exclusive content — the rule that prevents duplicates

This is the load-bearing rule of the layout. The tag system (R-10.6, R-10.13) implies **shared pools**: `compatibleTags: ["any"]` means an ability is offered to every creature. **A shared ability cannot live in one creature's directory** — if it did, the other creatures would either duplicate it or fail to find it, which is the duplicate-definition defect `AGENTS.md` §1 forbids.

**The rule, stated as a test a validator can apply:**

| Content | Where it lives | Why |
|---|---|---|
| **Creature-exclusive** — the record's `startingAbilityId`, `ultimateId`, `passiveTraitId`, and any ability or evolution whose `compatibleTags` names **only** that creature's identity tag | **Inside the creature's own directory** (`creatures/data/<id>/…`) | It is meaningless without its owner; co-location keeps the whole creature definition in one place. This mirrors §10.2's existing boss-phase-script precedent. |
| **Shared** — any ability, upgrade, passive, or evolution reachable by **more than one** creature, including every `compatibleTags: ["any"]` record | **In its own top-level collection** (`content/abilities/`, `content/upgrades/`, `content/evolutions/`) — `10`:70/`10`:115's declared directories | One definition, many consumers. `AGENTS.md` §1: one owner per shared artifact. |
| **The evolution recipe** | With its **output** ability's owner: a creature-exclusive evolution inside that creature's `evolutions/`; a shared evolution in `content/evolutions/` | An evolution is only meaningful with the ability it produces. §5.5's `04`-owned shape is unchanged. |

**The decisive test — "is this record referenced by more than one creature?"** If **yes**, it is shared and lives in the top-level collection. If **no** — and it is referenced by exactly one creature — it lives in that creature's directory. **A record must never exist in both places**: the collector (§5.1.3) rejects a duplicate id across the two locations as §6.2's duplicate-id abort, so "one definition site" is enforced mechanically rather than by convention.

**`content/abilities/` is not emptied, and `10` needs no amendment.** `10`:115's tree lists `content/abilities/` as a declared directory; it **remains** the home of the shared ability pool (and of every ability not exclusive to one creature). The nested exclusive files are an **addition beneath an existing declared directory** (`content/creatures/`), not a competing declaration of `content/abilities/`. **`10`'s module map is therefore consistent with this layout as written, and no `10` amendment is required.** The one thing `10` does not currently spell out is that a creature directory may contain abilities — that is a **clarification `10` may wish to record**, not a contradiction, and it is raised as an open item (Deferred 33) rather than edited here.

#### 5.1.3 Registry assembly: how a nested layout is collected without a per-creature hand-edited list

§6.5's builder is parameterised by a **source** — an object of record arrays — and §3.2's `data/index.ts` is "the collection: exports the record array". The nested layout must not turn that into a list a human edits per creature *file*. The mechanism:

1. **One authored line per creature — not per record.** `creatures/data/index.ts` exports the creature records. It gains **one import and one array element per creature**, and **nothing** when a creature gains an ability, a passive, an evolution, or a tune. Adding a creature's *kit* touches only files inside that creature's directory.
2. **The kit is collected by the creature's own directory, not by the top-level list.** Each `creatures/data/<id>/` exposes its own barrel (or the creature module re-exports its kit), so `creatures/data/emberling/` contributes *all* of its exclusive records through one seal. The top-level `data/index.ts` names **creatures**, never their individual abilities.
3. **Exclusive records are registered into the same registry maps as shared ones.** The builder inserts a creature's exclusive abilities into `ContentRegistry.abilities` (§6.1) exactly as it inserts shared ones — there is **no second map and no "creature ability" kind**. `startingAbilityId`/`ultimateId`/`passiveTraitId` must resolve in the ordinary maps (§5.1 "Must resolve"), so a nested exclusive ability is indistinguishable to the sim from a shared one. **The layout is a storage decision; it is invisible at the registry boundary.**
4. **Determinism is preserved.** §6.4 sorts each collection by `id` before freezing, so iteration order is a function of content and **not** of directory-discovery or filesystem order (`AGENTS.md` §4). Nesting therefore cannot introduce order-dependence, because the sort happens after collection.

**Why this satisfies `AGENTS.md` §3.** Adding a creature is **one new directory plus at most one registry entry**, and requires **no edit to any existing system**: no `switch` gains a case, no system names a creature, and the exclusive kit resolves through the same id-keyed maps every other record uses.

#### 5.1.4 The scalability property, stated so it is auditable

**Adding a creature must be one new directory plus (at most) one registry entry, and must require no edit to any existing system** (`AGENTS.md` §3, *"Adding one is a new file plus a registry entry — it must never require editing an existing system"*).

**Which of the two is required, and why.** **The directory is required; the registry entry is required only once, in one file.** Concretely:

- **Required:** one new directory `creatures/data/<new-id>/` containing the creature's record and its exclusive kit.
- **Required, one line, one file:** `creatures/data/index.ts` — because §3.2's collection is a **static array** and the build has no directory-scanning step (the no-runtime-discovery posture of `11.2.5`; `10`'s tree is explicit, and Vite tree-shakes a static array). This is the **same single index line every other content kind needs** (`10` §7.1 step 2, §7.2 step 2), so a creature is **not** a special case.
- **Not required:** any edit to `sim`, `render`, `ui`, `10`'s tree, any other creature's directory, or any existing system. The creature is collected by the array, keyed by `id` in the registry (§6.2), and read by systems that never name it.

**Honest limit on the "zero edits elsewhere" claim.** The phrase *"zero edits elsewhere"* is true of **systems and other content**; it is **not** literally true of the build, because `data/index.ts` is a static array and gains exactly one line. **If the owner wants a literally zero-edit addition**, that requires a build-time directory scan (e.g. Vite `import.meta.glob`) to replace the static array — a **build-mechanism change owned by `10`**, not a schema change owned here. It is raised as an open item (Deferred 34) and **not adopted unilaterally**, because §3.1's decision and `11.2.5` both bear on it. **This is the one place the layout cannot fully honour the owner's phrasing, and it is reported rather than papered over.**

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
  baseDamage: 28, critEligible: true, critChanceBonus: 0, critMultOverride: null,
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

Owned by `04` §9 (the recipe shape and the R-10.12 "not simply damage" rule). **`04` §9 owns the `EvolutionDef` shape; this section is the consumer and conforms to it** (`AGENTS.md` §1 — the owner wins and consumers conform). An evolution is data only; the recipe's `overrides` is applied by the evolution system to derive the evolved ability at run time — no bespoke code per evolution (R-10.14).

> **Conformance.** The evolution record carries exactly the field names `04` §9.1 defines. `ingredientAbilityIds: string[]` is deliberately absent: it is strictly less expressive than `recipe.ingredients[]`, because it cannot carry the per-ingredient `minLevel` that R-10.12's arming gate requires. `output.outputPatch` would duplicate `overrides`, and `output.baseAbilityId` would duplicate `recipe.outputAbilityDefId`; two records satisfying one document must not fail the other's worked example.

```ts
interface EvolutionDef {
  id: string;                        // "evo_" prefix, e.g. evo_inferno_maelstrom
  name: string;
  description: string;
  iconId: string;
  rarity: Rarity;                    // authored Epic+; "Legendary" in the MVP entry (04 §9.5)

  recipe: {                          // (04 §9.1) — the arming gate
    outputAbilityDefId: AbilityDefId;                       // the id the evolution produces
    ingredients: { abilityDefId: AbilityDefId; minLevel: number }[];  // owned at ≥ minLevel (R-10.12)
    requiredPassives: PassiveDefId[];                       // owned at ≥ 1 (R-10.12)
  };
  outputStartLevel: number;          // default 1 (R-10.12)
  overrides: Partial<AbilityDef>;    // behaviour deltas — must be non-empty (R-10.12)
  priority: number;                  // tie-break when several resolve (04 §9.4)

  // The fields below are additive: this document names them and `04` does not contradict them.
  ingredientUpgradeIds: string[];    // the Special carrier upgrade(s), e.g. up_evo_inferno_maelstrom;
                                     // recomputed against §5.4's `evolution` effect, never trusted
  compatibleTags: string[];          // R-10.6
  changedDimensions: ("deliveryKind" | "shape" | "motion" | "status" | "projectileCount"
                    | "area" | "trigger" | "summon" | "element")[];   // ≥1 required — the
                                     // machine-checkable encoding of R-10.12's "not simply damage"
  creditsRefundedLevels: number;     // levels returned to the pool on evolve;
                                     // [NEW — see Deferred]: `04` gives it no rule
  effectText: string;                // UI copy for the evolution card
}
```

**Example record** — `evolutions/data/evo_inferno_maelstrom.ts` (from `04` §9.5, which is normative):

```ts
{
  id: "evo_inferno_maelstrom", name: "Inferno Maelstrom",
  description: "Cinder Bolt detonates into a whirling firestorm.",
  iconId: "ico_inferno", rarity: "Legendary",
  recipe: {
    outputAbilityDefId: "inferno_maelstrom",
    ingredients: [{ abilityDefId: "cinder_bolt", minLevel: 5 }],
    requiredPassives: ["flame_core"],
  },
  outputStartLevel: 1,
  overrides: {
    deliveryKind: "aura", shape: "circle", radiusM: 5.0,
    areaDurationS: 4.0, areaTickIntervalS: 0.5,
    statusApplications: [{ kind: "Burn", chance: 1.0 }],
    targetStrategy: "self_centered",
  },
  priority: 0,
  ingredientUpgradeIds: ["up_evo_inferno_maelstrom"],
  compatibleTags: ["element:fire"],
  changedDimensions: ["deliveryKind", "shape", "status"],
  effectText: "Cinder Bolt becomes Inferno Maelstrom: an orbiting firestorm that burns everything it touches.",
}
```

**Validation rules that must fail.** Empty `recipe.ingredients`; an ingredient ability whose `levelMax < ABILITY_LEVEL_MAX` (it could never satisfy R-10.12); an ingredient whose `minLevel > ABILITY_LEVEL_MAX`; empty `recipe.requiredPassives` (R-10.12's gate — the MVP entry requires `flame_core`); empty `overrides`; `changedDimensions` empty (a magnitude-only evolution violates R-10.12); `overrides` containing the key `id` (the id is immutable — evolution never renames the wire id, only `name`); an `overrides` whose only changed field is `baseDamage` and which lists no dimension; `outputStartLevel < 1`; a `recipe.outputAbilityDefId` that is also one of its own `recipe.ingredients[].abilityDefId` (an evolution cannot consume what it produces).

**Must resolve.** `recipe.ingredients[].abilityDefId` → `AbilityDef`s (§5.2); `recipe.requiredPassives[]` → `UpgradeDef`s of category `Passive` (§5.4); `recipe.outputAbilityDefId` → an `AbilityDef` (§5.2) — see the open question below; `ingredientUpgradeIds` → `UpgradeDef`s of category `Special`; the registry asserts a bijection: an ability is an `evolutionIngredientOf` an evolution iff the evolution lists it (so §5.2's `evolutionIngredientOf` is recomputed, not trusted); each `Special` upgrade's `evolution` effect → this record, and this record's `ingredientUpgradeIds` ⊇ that set.

> **Open question — `recipe.outputAbilityDefId` has no definition site (escalated, not fixed here).** The MVP entry names `inferno_maelstrom`, and **no document defines it as an `AbilityDef` record** — every occurrence is a reference. So this section's `Must resolve` row above cannot be satisfied and the single required MVP evolution does not currently load. `04` §9.6 raises the same gap and, correctly, does not presume the owner's choice. This document does **not** invent the record: per `AGENTS.md` §8, silence is an amendment to the owner, not a licence for the consumer. Raised to the coordinator as an open question with the two candidate resolutions stated in `04` §9.6 ((a) author `inferno_maelstrom` as a real evolution-exclusive `AbilityDef`; (b) declare the output a synthetic instance built from the ingredient's base def plus `overrides`, which then requires every omitted field to have a stated default). Until the coordinator rules, the MVP evolution is **not authorable** and this is recorded here rather than papered over.

### 5.6 StatusEffect definition (`statuses/`)

Owned by `01` §8 (R-8.1–R-8.11; boss-immunity values are R-12.10) and `02` §4/§6 and `03` §9. `statuses/` is a **definition** directory (the status roster is closed at six, R-8.3); the per-instance stack state lives in sim components, not here.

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

**Owned by `06` §2.1.** `06` §2.1 is the definition site of the `EnemyDef` record: its identity, presentation, `stats` block, behaviour stack, attack, `drops`, `spawn` block, and `flags`. Per `AGENTS.md` §1 ("shared artifacts have exactly one owner… the owner wins and the consumers conform"), this section does not restate that shape in a second, drifting copy — the field set is **cited**. §1 of this document still applies its four jobs to `enemies/` (validation, loading, registry, versioning) and, where a field must be named here, its rule holds: *"where a sibling doc names a field, this document uses the same name and type; it never renames and never silently drops a field."* **Read `06` §2.1 for the record's shape.**

The record's `behaviours` entries resolve to the behaviour registry (`04` §4.1 / R-18.16) and are validated here; the record itself never carries logic. Where this section needs to name a field, it names the field `06` §2.1 declares — never a rename and never a parallel field with the same meaning. In particular, the attack shape is **`06` §2.1's** inline intersection (`kind: "melee" | "ranged" | "detonate"`, with `windupS` / `activeS?` / `recoveryS?` / `requiresTelegraph`); the validator below checks *that* shape and there is no second `EnemyAttack` declaration in this document.

**Example record** — `enemies/data/grunt_melee.ts` (from `06` §3.x example):

```ts
{
  id: "basic_crawler", displayName: "Gloomimp", tier: "basic",
  presentation: { modelId: "mdl_groveller", scale: 1, hitFlashColor: "#ffffff" },
  stats: {
    maxHealth: 24, damage: 6, moveSpeed: 3.0,
    capsule: { radius: 0.4, height: 1.2 },
    armorDR: 0, resistances: {}, poise: 0, knockbackResist: 0,
  },
  behaviours: [
    { key: "pursue_melee", params: {} },
  ],
  attack: { kind: "melee", windupS: 0.35, requiresTelegraph: false },
  drops: { xpOrbCount: 1, essenceDropChance: 1.0 },
  xpValue: 3, essenceValue: 1,
  spawn: { spawnCost: 1, spawnWeight: {}, unlockAtRunTimeS: 0, unlockRound: 1, directorEligible: true },
  flags: {
    contactDamage: false, selfDetonates: false, elitePromotable: true,
    countsTowardConcurrency: true, isBoss: false, ccImmune: "none",
  },
}
```

**Validation rules that must fail.** A record missing any field `06` §2.1 declares; `stats.maxHealth ≤ 0`; `stats.moveSpeed < 0`; `stats.capsule.radius ≤ 0`; `stats.knockbackResist` outside `[0, 0.9]`; `stats.poise < 0`; an unknown `behaviours[].key` (R-18.16); a `behaviours[]` entry whose `params` fail that module's own schema; `attack.windupS < 0`; `attack.kind="ranged"` without `projectile` (resolved via R-5.8); `attack.kind="detonate"` without `fuseS`/`radius`; `attack` absent while a `pursue_melee`/`rush_detonate` module is present (an attacking module that can never deal damage); `flags.contactDamage` true on a `tier` other than `explosive` (R-3.10); `flags.selfDetonates` true on a `tier` other than `explosive` (R-11.10); `tier` of `"elite"|"guardian"|"finalboss"` on an authored `EnemyDef` (those tiers are produced by §5.8/§5.8a/§5.9, not authored here — the record's `tier` is its **base** tier); an `xpValue`/`essenceValue` pair that disagrees with the R-9.1 row for `tier`; a `spawn.spawnWeight` key that is not an R-11.16 region column; `spawn.unlockRound < 1`, or an `unlockRound` that disagrees with the R-11.23 row for its archetype; `directorEligible: false` on a record that also carries a non-zero R-11.16 weight; `attack: null` with `stats.damage ≠ 0`.

**Must resolve.** Every `behaviours[].key` → a registered behaviour module; `drops.lootTableId` → a `DropTable` (§5.14); `attack.projectile` → an `AbilityDef` (§5.2); the enemy id → every reference in `SummonDef.summonEnemyDefId` (§5.2) and every spawn-director pool (§5.12 / `06` §7); `presentation.modelId` → an `ObjectSpec` (§5.18.4).

### 5.8 EliteModifier (`elite-modifiers/`)

**Owned by `06` §6.2.** `06` §6.2 is the definition site of the `EliteModifierDef` record and of the MVP modifier pool (`MVP_ELITE_MODIFIERS`): the record is `{ id, kind, params }`, where `kind` is `"stat" | "aura" | "onDeath" | "behaviourOverride"` and `params` is the modifier-type-specific bag (`Record<string, number | string>`) the generic applier reads. Per `AGENTS.md` §1 ("shared artifacts have exactly one owner… the owner wins and the consumers conform"), this section does not restate that shape in a second, drifting copy — the record is **cited**. **Read `06` §6.2 for the field set, the `kind` union and the pool.**

An elite modifier **composes** onto a base `EnemyDef`; elites are not authored as enemy records — they are authored as `EliteDef` records (§5.8a), which reference both the base archetype and this modifier. §1 of this document still applies its four jobs to `elite-modifiers/` (validation, loading, registry, versioning), and where this section must name a field it uses the name and type `06` §6.2 declares — never a rename and never a parallel field with the same meaning.

**Example record** — `elite-modifiers/data/mod_volatile.ts`, the `06` §6.2 pool entry `mod_volatile` verbatim (the id namespace is `mod_*`, not `elite_*` — the id *is* the modifier, and an `elite_*` prefix would collide with the §5.8a type namespace):

```ts
{
  id: "mod_volatile", kind: "onDeath",
  params: { radiusM: 3.5, damageFrac: 0.5, element: "Fire" },
}
```

**Validation rules that must fail.** A record missing any field `06` §6.2 declares; a `kind` outside the four-member union `stat|aura|onDeath|behaviourOverride`; a `params` value whose type is not `number | string`; a `params` bag that does not satisfy the schema of its own `kind` (e.g. `kind="stat"` with no recognised stat key); an id already claimed by an `EliteDef` (§5.8a) or an `EnemyDef` (§5.7) — one id namespace, one kind.

**Must resolve.** Every `id` in the `06` §6.2 pool → the `EliteDef.modifierPool` (§5.8a) and `RegionDef.eliteModifierPool` (§5.16) entries that draw it; every `params.element` → an `Element`; the spawn director (`06` §7) asserts the active region's eligible pool is non-empty (R-16.4, `06` §6.2 selection).

### 5.8a Elite (`elites/`)

**Owned by `06` §6.1.** `06` §6.1 is the definition site of the `EliteDef` record: its identity (`id: EliteDefId`, `displayName`), its promotion flags (`promotionOnly`, `statMultiplier`), its absolute-stat escape (`baseStatOverride?: Partial<Stats>`), its elite guarantees (`poise: 1`, `freezeImmunitySOverride?`), its `modifierPool` and its `rewardPremium`. Per `AGENTS.md` §1 ("shared artifacts have exactly one owner… the owner wins and the consumers conform"), this section does not restate that shape in a second, drifting copy — the record is **cited**. **Read `06` §6.1 for the field set.**

Two elite **types** exist in the MVP (R-11.1, R-11.20): the promoted kind and the fixed kind. Both are **elite records, not base archetypes** (R-11.20) and both compose as *base archetype behaviour + exactly one `EliteModifier`* (R-11.3). The two kinds differ in **where their numbers come from**, and `06` §6.1 already carries that difference without a discriminator field: a **promoted** elite sets `statMultiplier` to `ELITE_STAT_MULT` (R-11.18) and leaves `baseStatOverride` absent; a **fixed** elite declares absolute stats in `baseStatOverride` (`06` §6.3, `elite_stormshell`). By R-11.20 both MVP elites are defined exhaustively, so absence of `baseStatOverride` is unambiguous — it is a promotion carrier, not "zero stats".

§1 of this document still applies its four jobs to `elites/` (validation, loading, registry, versioning), and where this section must name a field it uses the name and type `06` §6.1 declares — never a rename and never a parallel field with the same meaning.

**Example record** — `elites/data/elite_alpha.ts`, the promotion carrier (`06` §2.3, R-11.20). Field names and types are `06` §6.1's; `ELITE_STAT_MULT` and `FREEZE_IMMUNITY_ELITE_S` are R-11.18 values read from their single declaration site and never restated:

```ts
{
  id: "elite_alpha" as EliteDefId,
  displayName: "Gloomlord",
  promotionOnly: true,               // never in the R-11.16 spawn-weight table
  statMultiplier: ELITE_STAT_MULT,   // = ELITE_STAT_MULT for promotion (R-11.18)
  poise: 1,                          // R-11.11 / R-11.18 — stagger-immune
  freezeImmunitySOverride: FREEZE_IMMUNITY_ELITE_S,   // R-11.18
  modifierPool: [                    // 06 §6.2's pool; exactly one rolled per spawn (R-11.3)
    "mod_volatile" as EliteModifierId,
    "mod_warded" as EliteModifierId,
    "mod_frenzied" as EliteModifierId,
  ],
  rewardPremium: { healGlobeChance: ELITE_HEAL_GLOBE_CHANCE },   // R-9.3
}
```

**Example record** — `elites/data/elite_stormshell.ts`, the fixed-stat elite (`06` §6.3, R-11.20). The promoted/fixed difference is carried by `baseStatOverride`, which `06` §6.1 declares optional for exactly this reason:

```ts
{
  id: "elite_stormshell" as EliteDefId,
  displayName: "Thunderhorn",
  promotionOnly: false,
  statMultiplier: ELITE_STAT_MULT,   // 06 §6.1 declares it non-optional
  baseStatOverride: { maxHealth: 260, damage: 22, moveSpeed: 2.4 },  // absolute, then × D per R-11.6
  poise: 1,
  freezeImmunitySOverride: FREEZE_IMMUNITY_ELITE_S,
  modifierPool: ["mod_volatile" as EliteModifierId, "mod_warded" as EliteModifierId],
  rewardPremium: { healGlobeChance: ELITE_HEAL_GLOBE_CHANCE },
}
```

> **Two fields the shipped implementation carries that `06` §6.1 does not declare: `tier` and `freezeImmunityS`.** `src/content/enemies/elites/types.ts` types the id as `EnemyDefId` (not `EliteDefId`), adds `readonly tier: EnemyTier` (*"the R-9.1 tier row this elite scores against"*) and names the freeze field `freezeImmunityS` where `06` §6.1 declares `freezeImmunitySOverride`. These are **not** restated here as schema — this section cites `06` §6.1, and the divergence between the shipped code and its owner is a separate finding against `06`/`src`, not something `11` may paper over. Recorded as **Deferred item 35**.

**Validation rules that must fail.** A record missing any field `06` §6.1 declares; `poise` not `1` (R-11.11/R-11.18 — elites are stagger-immune, so `0` must not compile); `statMultiplier ≤ 0` and not equal to `ELITE_STAT_MULT` where `06` §6.1's comment fixes it (R-11.18); any `baseStatOverride` value `≤ 0`; `baseStatOverride` present together with a `modifierPool` draw that `06` §6.3 assigns to promoted elites only — reported as an error, since `06` §6.1 gives a fixed elite absolute stats and no promoted derivation; a `modifierPool` empty or holding an id absent from `06` §6.2's `MVP_ELITE_MODIFIERS`; a `modifierPool` of length > 1 asserted as an authored *active* modifier (R-11.3 — exactly one is **rolled**, ascending by id per R-16.4); a `rewardPremium.healGlobeChance` outside `[0, 1]`; an `id` whose prefix is not `elite_`.

**Must resolve.** Every `modifierPool` member → an `EliteModifierDef` in `06` §6.2's pool (§5.8); every elite id → the spawn director's elite pool (`06` §7) and the statistics/unlock records that count elite kills (`EliteDefId` is also a `ContentKindRef` member, §5.18.2); `presentation.modelId`-bearing records → an `ObjectSpec` (§5.18.4) where the elite authors its own model. The registry asserts the R-11.1/R-11.20 minimum: **at least two distinct `EliteDef` records**, `elite_alpha` and `elite_stormshell`, so both MVP elite types are authorable and neither is reachable only by accident.

> **Why this section carries no `statMode`.** `06` §6.1 already carries the promoted/fixed distinction: `statMultiplier` present and `baseStatOverride` absent is a promotion carrier; `baseStatOverride` present is a fixed elite. A second field encoding the same distinction would be the duplicate-definition defect `AGENTS.md` §1 forbids, and it would have to be kept consistent with `06` by hand. The distinction is read from the owner's fields and nothing is restated here.

> **Why no `expectedModifierId`.** `06` §6.2 makes the active modifier a *run-time* draw from `modifierPool` using `STREAM_SIM` (R-16.4), not a property of the type, so an authored expectation would have no owner field and no validator could hold it to anything: the drawn result is authoritative and legitimately differs between runs. The pool is cited from `06` §6.1; the draw is `06` §6.2's.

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
  eliteModifierPool: ["mod_volatile", "mod_warded"],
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

**Must resolve.** The table id → every `EnemyDef.drops.lootTableId`, `EliteModifierDef.dropEscalation.guaranteedDropTableId`, `BossDef.dropTableId`, `RegionDef.dropTableId`. Every `item` rarity → the four-member set; a drop table is reachable iff at least one record references it (an orphan table is a warning).

### 5.15 PermanentUpgrade (`meta/upgrades/`)

Owned by `05` §9 (R-15.5 permanent upgrades), whose `MetaUpgradeDef` (`05` §9.1) is the one definition; this section carries the validation rules and cites the shape (`DECISIONS.md` D-302). The records are meta-progression data: never offered mid-run, purchased in the hub with Essence, persisted as one level per id in `12` D2.

```ts
interface MetaUpgradeDef {           // the shape of 05 §9.1, restated here as the schema's field list
  id: MetaUpgradeId;                 // the D2 `levels` key; one of the five of R-15.5
  displayName: string;
  description: string;
  stat: MetaStatKey;                 // 'maxHealthPct' | 'damagePct' | 'moveSpeedPct' | 'critChance' | 'healingEffectivenessPct' (R-15.13)
  effectPerLevel: number;            // a fraction, > 0
  costBase: number;                  // Essence; cost(l) = costBase × (l + 1), R-15.5
  levelMax: number;                  // META_UPGRADE_LEVEL_MAX (R-15.5)
  iconId: string;
}
```

**Example record** — `meta/upgrades/vitality.ts`. The numbers are R-15.5's and live in the record; this example is not a source for them.

```ts
{
  id: "vitality", displayName: "Hardened Vessel", description: "More maximum health.",
  stat: "maxHealthPct", effectPerLevel: 0.04, costBase: 50, levelMax: META_UPGRADE_LEVEL_MAX,
  iconId: "ico_meta_vitality",
}
```

The earlier sketch (`category`, a `levels[]` ladder, `effect` kinds `startAbility`, `startItem` and `currencyMult`, `requiresUnlockId`, `characterId`) had no rule behind it: R-15.5 prices every level as `costBase × (level + 1)`, gives no prerequisites, and ships no starting-loadout or currency upgrade. Its `maxLevel: 5`, "+5 max health" and `30/70/130` example contradicted R-15.5. A `startAbility` or `currencyMult` effect would be a rulebook change first (`AGENTS.md` §4).

**Validation rules that must fail.** An `id` set that is not exactly the five of R-15.5 (and so not equal to the D2 default keys of `12` §2.2); a duplicate `id`; `levelMax ≠ META_UPGRADE_LEVEL_MAX`; `effectPerLevel ≤ 0`; `costBase ≤ 0` or not an integer; a `stat` outside `MetaStatKey`; a `prerequisites` field present (`05` §9.4). The derived cost ladder is strictly increasing for any `costBase > 0`, so the test asserts it on the cost function itself, and fails if that function is replaced by a non-increasing one. The error names the file, the field and the rule ID (`AGENTS.md` §4).

**Must resolve.** Every `MetaStatKey` named by a record has a consumer in `sim/progression/meta-stats.ts`; every D2 key resolves to a record (`12` §7).

### 5.16 Unlock (`meta/unlocks/`)

Owned by `05` §10 (R-15.7 unlocks), whose `UnlockDef` (`05` §10.1) is the one definition (`DECISIONS.md` D-302). An `UnlockDef` is the condition that grants one creature; it is data, evaluated by `evaluateUnlocks` (`05` §10.3), never by bespoke code.

```ts
interface UnlockDef {                // the shape of 05 §10.1
  id: UnlockId;                      // 'unlock_<creatureId>'; equals CharacterDef.unlockRequirementId
  creatureId: CreatureId;
  trigger: UnlockTrigger;            // 05 §10.1: starter | bossDefeat | stageCompletion (MVP); the rest are schema only
  requirementText: string;           // the locked-card line (R-15.7)
}
```

**Example record** — `meta/unlocks/unlock_aquafin.ts`:

```ts
{
  id: "unlock_aquafin", creatureId: "aquafin",
  trigger: { kind: "bossDefeat", bossId: "guardian_rootbeast" },
  requirementText: "Defeat the Rootbeast Guardian",
}
```

The earlier sketch (`grants`, an `essenceTotal | runsCompleted | bossDefeated | regionReached | always` condition vocabulary, `permanent`, `hidden`) could not say "complete a Classic run" and let an unlock grant a meta-upgrade, a difficulty or an ability, none of which R-15.7 has. §5.19 and §5.20 name `UnlockDef.grants` for cosmetic records; those records are not built, and if they are, `grants` joins `05` §10.2's closed trigger vocabulary as a schema change there, not here.

**Validation rules that must fail.** A record whose `creatureId` is not a `CharacterDef`; two records for one creature; a creature with no record, or a record whose `id` is not the `unlockRequirementId` of its creature; `starter` on any creature but the one starter (`emberling`); a `bossDefeat` whose `bossId` does not resolve to a `BossDef`; a `stageCompletion` whose `mode` is not a `RunMode`; any `challenge`, `exploration`, `achievement` or `essencePurchase` trigger in the MVP (R-15.11); an empty `requirementText`. The set must equal R-15.7's table.

**Must resolve.** `creatureId` → `CharacterDef`; `trigger.bossId` → `BossDef`; each `CharacterDef.unlockRequirementId` → the `UnlockDef` of that creature.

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

### 5.18 ObjectSpec (`objects/`)

Owned by **this document** for the **record shape and its validation**, and by `16-object-specs.md` for the **per-object values** and the **roster** (`16` §1.2, §2, §4). §5.18.2's field set is taken **verbatim from `16` §2.1**, which is the owner; this section conforms to it (`AGENTS.md` §1 — the owner wins and the consumers conform).

This record closes the gap named in `15-roadmap.md` §3.3: `modelId` was an opaque string (`11:149`, `:597`, `:795`) that content "never imports, only names" (§10.2), so the artefact an artist replaces — and the artefact a validation pass must check — had **no definition site in the schema layer**. `ObjectSpec` is that definition site. It is a **presentation-tier record**: the sim never reads it (R-2.12, R-18.16), and §5.7/§5.9's `modelId` remains the sim-visible key it always was.

**§5.18 is appended, not inserted** (placement note in §5.18.5). `5.17` is the current last `5.x`, and no `5.x` is renumbered.

> **Where this record lives is contested, and this section does not settle it.** `16` §1.3 / D-5 recommends that `09` §11.3 gain a **§11.3a** declaring the field set, with `16` owning the roster and the values; `16` §2.4 / D-6 recommends the table stay **document data at build time** and explicitly **not** become a **runtime registry entry**, because a runtime map would be "a second source of truth for `glbPath`". Both recommendations are recorded here as the owner's call and are **not pre-empted** (see §5.18.5 item 25). What this section therefore does is: (a) fix the **validator** and the **§8 error classes** for the record, which §1 assigns to this document and which nothing else can own, and (b) carry the **import manifest** the owner asked for as a *declaration* rather than as a second resolution path — `glbPath` below is written as `16` §2.1 writes it (derived by `09` §11.1's convention), and §6.2's registry question is presented as a **flagged option, not a decision**.

#### 5.18.1 Ownership — which fields are owned here, and which are references

Every field is in exactly one of three groups, and the group is a property of the **value**, not of the field name. This mirrors `16` §2.3's derived/owned table and does not replace it — where the two disagree, `16` §2.3 wins and this table is corrected.

**(1) Owned here — the record shape, its types, and its validation.** No sibling declares these; they are the *wire format*, which §1 assigns to this document.

| Field | Why it has no other owner |
|---|---|
| The **field set itself**, every field's **type**, and the **§5.18.4 rules** | §1: wire format, the validator, and the §8 failure policy are this document's. `16` §1.2 assigns the *values*, not the shape's enforcement. |
| `objectId` as the **key** and its uniqueness/duplicate rule | §4.1/§6.2 are this document's. `16` §2.1 names the field; the registry rule is here. |
| `status`'s three legal values and the **warning-class** treatment | §8.1's policy is this document's; `16` §2.3 owns the field's meaning. |
| The `pass` / `warn` / `fail` verdicts in §5.18.4 | As above. |

**(2) References to a value another document owns — cited, never restated.** The validator reads the cited source; this record carries no second copy of the number.

| Field | Owner of the value | What is *not* written here |
|---|---|---|
| `lod0TriBudget`, `lod1TriBudget`, `materialBudget`, `boneBudget` | `09` §11.3's per-class budget table | No triangle, material, texture or bone number is inlined — `16` §2.3 makes these **DERIVED** and forbids a record from printing them. The validator resolves the class row from `09` §11.3 and **fails if a record's stored value differs**, so the number exists once. |
| `collisionShape` (and its mandatory `ruleId`) | `01` R-2.7, R-11.2, R-9.2 | No capsule dimension is authored here. `16` §2.2 requires **every** `collisionShape` to carry the `ruleId` it came from — that is the anti-drift mechanism this validator uses, and a `ruleId: "TBD"` is a §8 hard error (`16` §7.4 **IV-12**). |
| `pivot`, `forwardAxis` | `09` §11.3 (feet-centre pivot, `+Z` forward) | Held as **constants** (`"feet_centre"`, `"+Z"`) so intake can assert them, never as free values. |
| `requiredClips` | `09` §11.3's fixed clip set, selected per class by `16` §3.2 | The clip vocabulary is not restated as content; §5.18.2's `ClipName` union is the **type-level** spelling of it (**Deferred item 24**). |
| `glbPath` | `09` §11.1's naming convention, from `objectId` | Not a mapping table. The validator checks the path **matches the convention for the object's class folder**, rather than trusting an authored string. |
| `source.*` expectations (units, up-axis, pivot) | `09` §11.3 | The contract is not restated. |

**(3) Owned by `16`, cited here, and NOT claimed.**

| Field | Owner |
|---|---|
| `visualBoundsM` | **`16`** §2.3/§3.1 — the one geometry value `16` owns. Its rule is `16` §3.1's asymmetry: **lateral `mesh ≥ 2 × capsule radius` is hard** (`09` §3.4, `16` **IV-10**); **height is a recorded number, not an equality**. `16` D-1's `OBJ_MESH_HEIGHT_FRAC_DEFAULT` is the fallback. |
| `placeholderPrimitive`, `placeholderDimensions`, `placeholderTint` | **`16`** §3.2/§5.1 — the per-class derivation and the tint protocol. This section cites them and defines no dimension of its own. |
| `boundsMarginRule`, `notes`, `displayName`, `contentKind` | **`16`** §2.1/§2.2. |
| `class`'s **member set** | `16` §2.2 — and `16` §8.1 resolves it onto `09` §11.3's budget rows. |

**(4) Flagged as belonging elsewhere, and deliberately not claimed here.**

- **The intake *procedure*** — accepted formats, the conversion steps C1–C11, and the rejection gate IV-1…IV-13 — is **`16` §7.3/§7.4** and, per `15-roadmap.md` §3.3, a forthcoming `09` §11 intake section. `16` §7.4 already names the rules; this document **does not duplicate them**.
- **The `source` import manifest is the one place this section may be asking for something `16` does not declare.** `16` §7.3 derives up-axis, unit scale, forward and pivot from `09` §11.3's contract via the converter (C1–C6), and its D-7 defers the FBX toolchain. If the manifest's per-object declaration is **not** wanted — because the converter detects all of it from the file — then this field should be **dropped, not duplicated**, and that is a `16`/`09` decision, not an `11` one. Recorded as §5.18.5 item 26 rather than assumed.

#### 5.18.2 The interface — verbatim from `16` §2.1

`16` §2.1 is the owner of this field set; the block below reproduces it, and it must not drift from it. The one addition is `modelId`, which `16` does not declare — see the note underneath, because it is the **join** that makes this record reachable from §5.1/§5.7/§5.9, and its absence from `16`'s record is a genuine open question (§5.18.5 item 25), not an oversight silently patched here.

```ts
interface ObjectSpec {
  // --- identity (16 §2.1) ---
  objectId: string;              // THE key. Equals the content id the record belongs to:
                                 //   a CharacterDef.id, EnemyDef.id, EliteDef.id, BossDef.id,
                                 //   or the presentation key a non-content object is known by.
  displayName: string;           // original IP (AGENTS.md §5); matches §5's displayName where one exists
  class: ObjectClass;            // 16 §2.2 — the budget/strategy class, NOT the content tier
  contentKind: ContentKindRef;   // 16 §2.2 — where the objectId comes from

  // --- THE JOIN (added by 11; see the note below and §5.18.5 item 25) ---
  modelId: string;               // the presentation key that §5.1 (CharacterDef.modelId),
                                 // §5.7 (EnemyDef.modelId) and §5.9 (BossDef.modelId) carry.
                                 // `objectId` names the object; `modelId` is what content says.

  // --- geometry (16 §2.1; the one geometry value 16 owns) ---
  visualBoundsM: { width: number; depth: number; height: number };   // m, at scale 1.0
  collisionShape: CollisionShape;        // by CITATION — 16 §2.3, every variant carries `ruleId`
  boundsMarginRule: "mesh_at_least_collider";   // 09 §3.4, carried as a checked invariant
  pivot: "feet_centre";                  // CONSTANT — 09 §11.3; present so intake can assert it
  forwardAxis: "+Z";                     // CONSTANT — 09 §11.3; present so intake can assert it

  // --- budget (16 §2.3: DERIVED from 09 §11.3 unless overridden) ---
  lod0TriBudget: number;                 // DERIVED: 09 §11.3's row for this.class
  lod1TriBudget: number | null;          // DERIVED: null where 09 §11.3 grants no LOD
  materialBudget: number;                // DERIVED: 09 §11.3 (≤2 enemy/projectile, ≤4 boss)
  boneBudget: number;                    // DERIVED: 09 §11.3 (≤40 enemy, ≤80 boss/player); 0 = unskinned
  requiredClips: ClipName[];             // DERIVED from the class: 09 §11.3's fixed clip set

  // --- placeholder (OWNED BY 16 §2.1/§3.2) ---
  placeholderPrimitive: PlaceholderPrimitive;
  placeholderDimensions: {               // EXACT numbers — a builder needs no further decision
    radiusM: number | null;              //   capsule/cylinder/sphere radius, or null
    heightM: number | null;              //   capsule/cylinder total height, or null
    boxM: { x: number; y: number; z: number } | null;   // box/quad extents, or null
  };
  placeholderTint: string;               // a region-palette / debug token (16 §5.2)

  // --- resolution (DERIVED from objectId by 09 §11.1's convention) ---
  glbPath: string;                       // public/assets/models/<folder>/<objectId>.glb

  // --- state (16 §2.1) ---
  status: "placeholder" | "in-progress" | "final";
  notes: string;                         // free text; "TBD — needs a decision" is legal and expected
}

type ObjectClass =                       // 16 §2.2, verbatim — mirrors 09 §11.3's budget rows
  | "player" | "basic_enemy" | "tank_enemy" | "ranged_enemy" | "explosive_enemy"
  | "elite" | "boss" | "summon" | "projectile" | "orb" | "prop" | "portal";

type ContentKindRef =                    // 16 §2.2, verbatim
  | { kind: "character";    id: CharacterDefId }   // §5.1
  | { kind: "enemy";        id: EnemyDefId }       // §5.7
  | { kind: "elite";        id: EliteDefId }       // §5.8a
  | { kind: "boss";         id: BossDefId }        // §5.9
  | { kind: "summon";       id: EnemyDefId }       // §5.2 SummonDef.summonEnemyDefId — an EnemyDef
  | { kind: "presentation"; id: string };          // no content record owns it (props, portal, orbs)

type CollisionShape =                    // 16 §2.2, verbatim — `ruleId` is MANDATORY (16 §2.2)
  | { kind: "capsule"; radiusM: number; heightM: number; ruleId: string }   // 01 R-2.7
  | { kind: "sphere";  radiusM: number; ruleId: string }                    // 01 R-2.7
  | { kind: "aabb";    boxM: { x: number; y: number; z: number }; ruleId: string };  // 01 R-2.7

type ClipName =                          // 16 §2.2, verbatim — 09 §11.3's fixed set
  | "idle" | "move" | "attack" | "hit" | "death"        // every unit object
  | "windup" | "active" | "recovery" | "phase_break";   // bosses add these four

type PlaceholderPrimitive =              // 16 §2.2, verbatim
  | "capsule" | "box" | "sphere" | "cylinder" | "quad" | "cone";
```

> **`modelId` is this document's one substantive addition, and it is a real divergence to be resolved.** `16` §2.1's record has no `modelId`: its `objectId` is "THE key" and for a content object `objectId` **equals** the content record's id (a `BossDef.id`, `EnemyDef.id`, …). But §5.1/§5.7/§5.9 do not carry a `BossDef.id`-style key for presentation — they carry a **`modelId`** (`mdl_rootbound`, `mdl_husk`, `mdl_emberling`), and `16` §4's roster *uses* `modelId` values to name objects. So the record as `16` declares it **cannot be reached from §5.1/§5.7/§5.9 by any field those records have** — the join key is absent. Two resolutions, and this document does not choose (`AGENTS.md` §8): **(a)** `16` adds `modelId: string` to its record (this section's form), making the join explicit and letting `objectId` stay the content id; or **(b)** `16` declares that a content object's `objectId` **is** its `modelId`, in which case §5.1/§5.7/§5.9's `modelId` resolves directly and this section drops the field. **(b) is the smaller change and is likely `16`'s intent** given "THE key" — but it must be stated, because under (b) `objectId` is no longer the content id for content objects, and `16` D-9/D-10/D-16/D-17 record that most MVP `modelId` values **are not yet authored anywhere**. Escalated as **§5.18.5 item 25**.

#### 5.18.3 Worked records

Three records, chosen to exercise each §5.18.4 branch. They use **`16` §4's roster values verbatim** — including its `TBD` markers, which are reproduced rather than filled in, because **an id or value `16` has not fixed is a §8 escalation, not a number for this section to invent** (`AGENTS.md` §8). Two of the three therefore carry `TBD`, and that is the correct state.

**Example — `src/content/objects/data/guardian_rootbeast.ts` (planned path; `objects/` is not yet implemented) (a boss; every dimension resolvable):**

```ts
{
  objectId: "guardian_rootbeast",          // 16 §4.4 — 01 R-11.2, 06 §2.3, 09 §3.1 all agree
  displayName: "Briar Duke",
  class: "boss",
  contentKind: { kind: "boss", id: "guardian_rootbeast" },
  modelId: "TBD",                          // 16 note ²: no boss modelId is authored anywhere yet.
                                           // 11 §5.9 requires the field; its example's
                                           // "mdl_rootbound" belongs to guardian_verdant (§5.9),
                                           // which 16 §4.4 flags as a NAME DISCREPANCY (item 27).
  visualBoundsM: { width: 2.6, depth: 2.6, height: 3.1 },   // 16 §3.1: mesh height is recorded,
                                           // NOT required to equal the 3.4 m capsule height
  collisionShape: { kind: "capsule", radiusM: 1.2, heightM: 3.4, ruleId: "R-11.2" },
                                           // 16 §2.2 — `ruleId` is mandatory; this is the ONLY
                                           // place the number appears, and it came from 01 R-11.2
  boundsMarginRule: "mesh_at_least_collider",
  pivot: "feet_centre",                    // 09 §11.3, held constant so intake can assert it
  forwardAxis: "+Z",
  lod0TriBudget: 25000, lod1TriBudget: 8000,   // DERIVED from 09 §11.3's Boss row (16 §2.3)
  materialBudget: 4, boneBudget: 80,           // DERIVED from 09 §11.3
  requiredClips: ["idle", "move", "attack", "hit", "death",
                  "windup", "active", "recovery", "phase_break"],  // 16 §3.2: base 5 + the four
  placeholderPrimitive: "box",             // 16 §3.2: `box` torso + `capsule` legs
  placeholderDimensions: { radiusM: null, heightM: null, boxM: { x: 2.4, y: 3.4, z: 2.4 } },
  placeholderTint: "dbg_boss",
  glbPath: "public/assets/models/bosses/guardian_rootbeast.glb",   // 09 §11.1 convention
  status: "placeholder",                   // AGENTS.md §5 — legal, labelled, warn-class only
  notes: "greybox",
}
```

**Example — `src/content/objects/data/emberling.ts` (planned path; `objects/` is not yet implemented) (the one player object with a fixed `modelId`):**

```ts
{
  objectId: "emberling",                   // 16 §4.1 — 01 §15, 05 §10.6 fix the creature id
  displayName: "Emberling",
  class: "player",
  contentKind: { kind: "character", id: "emberling" },
  modelId: "mdl_emberling",                // the ONLY modelId the design fixes: §5.1's example
                                           // (11:183) is the definition site, and 16 §4.1 note ¹
                                           // keys off it
  visualBoundsM: { width: 0.75, depth: 0.6, height: 1.55 },   // 16 D-4: shared player extents,
                                           // derived from R-2.7 via 16 D-1 (OBJ_MESH_HEIGHT_FRAC_DEFAULT)
  collisionShape: { kind: "capsule", radiusM: 0.4, heightM: 1.7, ruleId: "R-2.7" },
                                           // R-2.7 PLAYER_CAPSULE_RADIUS_M / _HEIGHT_M; shared by
                                           // all three creatures — 16 §4.1 makes this explicit
  boundsMarginRule: "mesh_at_least_collider",
  pivot: "feet_centre", forwardAxis: "+Z",
  lod0TriBudget: 8000, lod1TriBudget: 3000, materialBudget: 2, boneBudget: 80,  // 09 §11.3 Player row
  requiredClips: ["idle", "move", "attack", "hit", "death"],
  placeholderPrimitive: "capsule",         // 16 §3.2: `capsule` + one `box` facing marker
  placeholderDimensions: { radiusM: 0.4, heightM: 1.7, boxM: null },
  placeholderTint: "dbg_player",
  glbPath: "public/assets/models/player/emberling.glb",
  status: "placeholder",
  notes: "greybox",
}
```

**Example — `src/content/objects/data/basic_crawler.ts` (planned path; `objects/` is not yet implemented) (an enemy whose `modelId` is not authored anywhere):**

```ts
{
  objectId: "basic_crawler",               // 16 §4.2 — 06 §2.3's roster; NOT `grunt_melee`
  displayName: "Gloomimp",
  class: "basic_enemy",
  contentKind: { kind: "enemy", id: "basic_crawler" },
  modelId: "TBD",                          // 16 §4.2 note ²: 06 §2.3 gives ids and display names
                                           // but NO modelId; 11 §5.7 requires the field. Its only
                                           // example is grunt_melee/mdl_husk (11:646) — an archetype
                                           // 16 D-17 records as NOT on the MVP roster. Not invented.
  visualBoundsM: { width: 0.8, depth: 0.7, height: 1.08 },   // lateral ≥ 2×0.4 m (16 §3.1, hard);
                                           // height via 16 D-1 (OBJ_MESH_HEIGHT_FRAC_DEFAULT × 1.2)
  collisionShape: { kind: "capsule", radiusM: 0.4, heightM: 1.2, ruleId: "R-11.2" },
                                           // 01 R-11.2 basic_crawler row: 0.4 × 1.2
  boundsMarginRule: "mesh_at_least_collider",
  pivot: "feet_centre", forwardAxis: "+Z",
  lod0TriBudget: 2500, lod1TriBudget: 800, materialBudget: 2, boneBudget: 40,   // 09 §11.3 Basic row
  requiredClips: ["idle", "move", "attack", "hit", "death"],
  placeholderPrimitive: "capsule",
  placeholderDimensions: { radiusM: 0.4, heightM: 1.2, boxM: null },
  placeholderTint: "dbg_enemy_ground",
  glbPath: "public/assets/models/enemies/basic_crawler.glb",
  status: "placeholder",
  notes: "greybox; modelId TBD — owned by 11 §5.7 / 06 §2.3 (16 D-9, D-17)",
}
```

> **Why two of the three carry `TBD`.** `16` notes ¹/² and D-9/D-10/D-16/D-17 record that the design fixes **exactly one** MVP `modelId` (`mdl_emberling`) and no enemy or boss one, while `11` §5.7/§5.9 mark the field **required**. That is a genuine, already-escalated content gap owned by this document's §5.1/§5.7/§5.9 and by `06` §2.3 — **not** something §5.18 may paper over by inventing `mdl_groveller`. The object record is still authorable and still useful today, because `09` §11.1 keys the GLB by **archetype id** (`basic_crawler.glb`), so `glbPath` resolves without a `modelId`; what is missing is the string that §5.7 requires. Recorded, not filled.

#### 5.18.4 Validation

Wired into §8's policy by **error class**, matching §8.1's existing style. The plain-English rule the owner asked for is the last block: **a `placeholder` object is legal and expected; it is never an error.** Where `16` §7.4 already names a check (**IV-1**…**IV-13**), this table **cites it and does not restate it** — `16` owns the intake list, this section owns how a failure is classified and what it does at load.

| Check | §8.1 class | Behaviour | Developer sees |
|---|---|---|---|
| `status` missing, or not one of the three | Missing required field / Bad type | **abort load** | path + the three legal values |
| `objectId` duplicated across `objects/` | Duplicate id (§6.2) | **abort load** | both record paths |
| `contentKind.id` names no record of `contentKind.kind` | Unresolvable reference (§6.3 phase 3) | **abort load** | the reference path + the missing id |
| `contentKind.kind="presentation"` on a record whose `objectId` **is** a content id | Unresolvable reference (reverse) | **abort load** | the object + "a content record owns this id" |
| a §5.1/§5.7/§5.9 record's `modelId` resolves to **no** `ObjectSpec` while that object's `status="final"` | Unresolvable reference | **abort load** | the content record + its unjoined `modelId` |
| `collisionShape.ruleId` is `"TBD"` or names no `R-*` | Unresolvable reference (`16` **IV-12**) | **abort load** | the field + "a dimension with no rule behind it must not ship" |
| `collisionShape` dimensions ≠ the cited rule's value (`01` R-2.7 / R-11.2 / R-9.2) | Whole-set violation | **abort load** | both values + the **R-ID** |
| `lod0TriBudget`/`lod1TriBudget`/`materialBudget`/`boneBudget` ≠ the `09` §11.3 class row | Out-of-range value | **abort load** | the stored value, the `09` §11.3 row, and "derived, not authored" (`16` §2.3) |
| a `requiredClips` member outside `ClipName`, or a boss missing `windup`/`active`/`recovery`/`phase_break` | Unknown enum member (§4.5) / Missing required field (`16` **IV-5**) | **abort load** | the member or the absent names + `09` §11.3 |
| `pivot ≠ "feet_centre"` or `forwardAxis ≠ "+Z"` | Out-of-range value (`16` **IV-1**, **IV-2**) | **abort load** | the constant and `09` §11.3 |
| `glbPath` does not match `09` §11.1's convention for `objectId` | Bad value | **abort load** | the path + the expected shape |
| `glbPath` empty or the file absent, while `status="final"` | Missing required field | **abort load** | "a final object must name a shipped GLB" |
| `visualBoundsM` has a component `≤ 0` | Out-of-range value | **abort load** | path + component |
| `visualBoundsM.width`/`depth` `< 2 × collisionShape.radiusM` | Whole-set violation (`16` **IV-10**, `09` §3.4) | **abort load** | both values + "lateral bounds are never negotiable" (`16` §3.4) |
| `placeholderDimensions` null for the primitive named, or a non-positive value | Missing required field / Out-of-range | **abort load** | the primitive + the null field |
| **`status="placeholder"`** | **Warning-class** (§8.1 last row) | **load succeeds**, warning recorded | `"placeholder art — labelled per AGENTS.md §5"` |
| `status="in-progress"` | Warning-class | load succeeds, warning recorded | `"in-progress art"` |
| `visualBoundsM.height` outside `16` §3.1's tolerance of the capsule height | Warning-class | load succeeds, warning recorded | both heights — **recorded, not required to be equal** (`16` §3.1) |
| an `ObjectSpec` with no `contentKind` consumer (a prop/portal) | Warning-class (orphan, §4.7) | load succeeds, warning recorded | the record path |

**The hard-error set, stated once, because these are the four the owner named.** (1) A reference to a nonexistent `objectId` — here, `contentKind.id` and the reverse `modelId` join; (2) a missing required clip; (3) a budget overrun against `09` §11.3; (4) a `final`-status object whose GLB does not exist. (1) is the reference pass (§6.3 phase 3); (2) and (3) are shape-validation (phase 1); (4) is shape-validation at load plus a **disk-existence check in the CI content gate** (§8.4) — see the note below.

> **The `final`-GLB-existence check is a build-time check, and saying so is the point.** `11.2.1` validates content *before a run starts*, in the browser, where "the file exists" is an HTTP fetch and not `fs.existsSync` — which is exactly why `09`'s load-failure policy exists. So rule (4) is enforced in the **CI content gate (§8.4)**, which has a filesystem, and the runtime load enforces only that `glbPath` is **non-empty and convention-shaped** for `final`. Conflating the two would either put an async fetch inside the synchronous validator (§3.3's `ValidatorOf<T>` is a pure function) or make a network failure abort a load it should not: `09`'s failure policy already rules that a failed GLB fetch degrades to the placeholder primitive and **never** alters sim state (R-18.16). This mirrors §8.4's existing split exactly — the same catalogue is checked in CI and trusted at runtime. **`16` §7.4's IV-1…IV-13 are the *intake* gate and run at a third point, before a file lands in `public/assets`; the three checks do not overlap.**

**Must resolve.** `contentKind.id` → the named record in its collection; `modelId` → the §5.1/§5.7/§5.9 record that carries it (both directions — a `final` object's `modelId` must have exactly one content record, and a content record's `modelId` must have exactly one object); `collisionShape.ruleId` → a real `R-*` in `01`; the four budgets → **equal** the `09` §11.3 row for `class`.

**The whole-set check (profile pass, §6.3 phase 4).** The registry asserts that **every `modelId` authored in the shipped content set resolves to an `ObjectSpec`**, and reports the count of `placeholder`-status objects as a load **warning** so the MVP's real art state is visible in every dev run rather than assumed (`AGENTS.md` §6 — "no claim that any asset exists"). This has §5.8a's `EliteDef` cardinality check shape: a check that needs the whole set, not one record. **It is a check, not a resolution path** — per `16` D-6 the object table is not a runtime lookup for `glbPath`, so this pass validates the **join** and nothing more.

#### 5.18.5 Placement, and what this section escalates rather than invents

**Why `5.18` and not an insertion next to `5.7`/`5.9`.** The object record sits naturally beside the records that carry `modelId`, but inserting it there would renumber `5.8`–`5.17` and silently break every existing citation to them (§5.5, §5.7, §5.8a, §5.14 and §5.15 are all cited from sibling documents). Appending `5.18` breaks none of them. The cross-reference to the presentation records is therefore carried by *prose* (the registry holds the join), not by adjacency. This follows §4.1's rule that ids are permanent and new material appends.

**Escalated, not invented — five items, added to `## Deferred` as items 22–26:**

22. **`visualBoundsM`'s *height* has no owning rule — and `16` owns the field, not this document.** `16` §2.3 makes `visualBoundsM` `16`'s own value; `16` §3.1 records the asymmetry (lateral bounds hard, height a recorded number with a stated 5–15 % expectation) and `16` D-1 proposes `OBJ_MESH_HEIGHT_FRAC_DEFAULT = 0.9` as *new (this document)* with "no rulebook ID". **Decision needed:** whether that fraction becomes an `01` rule or stays a presentation tunable in `16`. This document's validator treats it as **warning-class only** (§5.18.4) so that no legal object fails load over an art tolerance. **Owner: `16` (with `01` if it becomes a rule).** **Still open — recorded, not ruled here.**
23. **`09`'s own §11 cross-references are stale — verified.** A defect in a **sibling** doc, found while writing §5.18 and recorded rather than worked around. The intake/conversion subsections `09` §11.3 depends on were collapsed and the surviving headings renumbered (`§11.7` Texture compression, `§11.8` Loading, `§11.9` Fallback, `§11.10` Placeholder), but the **titles** and in-text **citations** were not moved with them. Reproduce: `sed -n '572p' docs/design/09-presentation.md` cites "*the build-time conversion step in §11.4 … §11.4 and §11.5*" (now Texture compression; §11.5 does not exist); `sed -n '574p'` cites "§11.7" for the GLB-only rule (now Texture compression); `sed -n '23p'`, `'567p'`, `'630p'` cite "§11.6" for the fallback (absent; it is §11.9); `sed -n '631p'` cites "§11.7" for the placeholder label (it is §11.10). **`16` §5 carries the same stale pointer** (`16:5`, "§11.7 (placeholder strategy)"). **Consequence:** an `ObjectSpec` author following `09` §11.3's pointer lands in a texture section, and the intake procedure `15-roadmap.md` §3.3 promises still exists in **no** section — `16` D-7 likewise cites a "`09` §11.4.4" that does not exist. §5.18 therefore cites `09` by **title**, not by number. **Owner: `09`.** *Not fixed here — `09` is not this document's to edit (`AGENTS.md` §1, §2).* **Still open.**
24. **`ClipName` is a duplicate type with no rule binding it to `09` §11.3.** §5.18.2 declares the union so a validator can reject `"walk"` at compile time, but `09` §11.3 owns which clip names exist and **nothing fails if `09` adds one and this union is not updated** — the "two definitions of one artifact" defect `AGENTS.md` §1 forbids, in miniature. `16` §2.2 declares the *same* union a second time, so there are currently **three** spellings of one vocabulary. **Decision needed:** `09` §11.3 gains a machine-readable clip-name list that `11` (and `16`) import at build time, **or** `11`'s CI content gate (§8.4) asserts the unions match `09` §11.3's table by parsing it. **Owner: `09`/`11`/`16` joint** — same shape as item 15. **Still open.**
25. **The `modelId` join: `16`'s record has no key that §5.1/§5.7/§5.9 can be reached by**. `16` §2.1 declares `objectId` as "THE key" and states that for a content object it **equals** the content id (`BossDef.id`, `EnemyDef.id`, …). But §5.1/§5.7/§5.9 carry **`modelId`** (`mdl_rootbound`, `mdl_husk`, `mdl_emberling`) — there is no `BossDef.id`-shaped presentation key on those records, and `16` §4's own roster *names its objects by `modelId`*. As written, therefore, an `ObjectSpec` **cannot be joined from any field content has**, and §5.18.4's whole-set "every `modelId` resolves" check has nothing to resolve against. Two resolutions, and this document **does not choose** (`AGENTS.md` §8): **(a)** `16` adds `modelId: string` to its record (this section's form) — explicit join, `objectId` stays the content id; or **(b)** `16` rules that a content object's `objectId` **is** its `modelId`, so §5.1/§5.7/§5.9's string resolves directly and this section drops the field. **(b) is the smaller change and is probably `16`'s intent**, but it must be *stated*, because under (b) `objectId` stops being the content id for content objects. Complicated by `16` D-9/D-10/D-16/D-17: almost no MVP `modelId` is authored yet, so whichever way this is ruled, `11` §5.1/§5.7/§5.9 must first supply the strings. **Owner: `16` (ruling) + `11` §5.1/§5.7/§5.9 (the values, which do not exist).** **Still open — the join is the one thing that makes this record reachable.**
26. **The `source` import manifest may be redundant with `16` §7.3's converter.** The owner asked for "declared source scale/axis/pivot overrides (the import manifest)", and §5.18.2 provides `source.{format, sourceUpAxis, sourceUnitScale, overrides}` — but `16` §7.3's conversion steps **C1–C6 derive** up-axis, unit scale, forward and pivot from the file and bake them, and `16` D-7 defers only the *toolchain*. If per-object declaration is not wanted, this field should be **dropped rather than duplicated** — a second statement of the source's frame is the same class of defect as item 18. **Decision needed:** does the record carry a per-object import manifest, or does the converter own it entirely with a per-file clip map (which `16` §7.3 says is required and non-mechanical)? **Owner: `16`/`09`.** **Still open — flagged because `11` should not own a field `16`'s pipeline makes unnecessary.**

---

### 5.19 EquipmentAppearance (`equipment/`) — the run-scoped tier, and why there is no equipment record

**Owner of this subsection: this document**, for the record shape, its validation and its versioning — the wire format §1 assigns here. It implements the owner requirement for two kinds of equipment/level/skill: one that exists only in a run, and one that persists on the user's character and account.

**The finding, stated first because it is the substance of this subsection: there is no `EquipmentDef`, and that is the correct outcome.** The instruction generalises an already-designed split rather than naming a missing system. Read against what exists:

| The instruction's phrase | What already owns it | Status |
|---|---|---|
| "level/skill … only in game" | In-run XP → level → upgrade choices → applied upgrades → derived stats. **`05` §1.1** rows 1–6; records are `UpgradeDef` §5.4 and `AbilityDef` §5.2 | **Exists** |
| "level/skill … keep in the user's character and account" | Permanent-upgrade levels, creature unlocks, tracked statistics, Essence. **`05` §1.1** durable column; records are `MetaUpgradeDef` §5.15 and `UnlockDef` §5.16 | **Exists** |
| "equipment" — run-scoped half | **No counterpart, and none is proposed below** | **Absent by design** |
| "equipment" — durable half | **No counterpart** | **Absent — a real gap, see §5.19.3** |
| "a skin system … change their skin or dresses" | **No counterpart** | **Absent — designed in §5.20** |

#### 5.19.1 Is "equipment" distinct from the existing upgrade system? — the test, and the answer

`04-abilities-upgrades.md` §7 already owns a build system with a definition record (`UpgradeDef`, `04` §7.1), five categories with distinct application semantics (`04` §7.2, R-10.1), a complete effect union (`04` §7.3, R-10.12/R-10.14), a **slot manager with explicit occupancy rules** (`04` §7.4, R-5.1/R-10.9), prerequisites and exclusions (`04` §7.5, R-10.10), per-run uniqueness, and a deterministic offer generator (`04` §8.2). A proposed "equipment" record is therefore **only justified if it differs from an upgrade on an axis that record cannot express.** Four candidate axes, tested one at a time:

| Candidate distinction | Does `UpgradeDef` already express it? | Verdict |
|---|---|---|
| **It grants stats/abilities** (`statModifier`, `grantAbility`, `grantPassive`, `grantTrigger`, `behaviourOverride`) | **Yes** — `04` §7.3's union is "the complete MVP expressive surface", and §5.4 reproduces it verbatim | **Not a distinction** |
| **It is picked up during a run and applied immediately** | **Yes** — that *is* the level-up offer flow (`04` §8.2), the MVP's only run-scoped acquisition path | **Not a distinction** |
| **It is swappable in named slots** | **Yes** — `AbilitySlotManager` (`04` §7.4) already has `active[SLOTS_ACTIVE_MAX]`, `passive[SLOTS_PASSIVE_MAX]`, `ultimate`, with per-category occupancy (R-10.9). A "weapon slot" / "armour slot" split is **the same mechanism under different labels** | **Not a distinction** |
| **It has its own acquisition (loot drop, shop, crafting)** | **No** — and this is the one axis that would justify a new record. But it requires a **drop → equip → inventory flow**, an **in-run inventory UI**, and a **durability/consumption question**, none of which the owner asked for, and the first of which contradicts a named ceiling: init brief §20.1's Progression list is "Experience orbs · Level-up interface with three choices · Ability leveling · Basic ability evolution · Essence currency · Five permanent upgrades" — **no loot, no inventory, no equipment**. `08-ui-ux.md:182` states *"No account or 'store' affordance"* | **Would be scope creep** |

**Adjudication: an `EquipmentDef` would be a reskinned `UpgradeDef`, and this document designs none.** The reasoning is not "equipment is out of scope" — the owner named it, so it is in scope **as a question** — it is that the *mechanism* the owner is describing **is** the upgrade system, and adding a parallel record would create the duplicate-definition defect `AGENTS.md` §1 forbids (two records, two owners, one behaviour) while adding zero expressive power. Per `AGENTS.md` §5, *"an unjustified schema is a defect"*: a `content/equipment/` directory whose records do exactly what `upgrades/` records do is that defect with a new folder name.

**What the owner's "two different types" actually maps to — and it is already built.** The genuinely two-tier reading of the instruction is a **lifetime** split, and lifetime is **`05` §1.1's to define, not this document's** (`AGENTS.md` §1 — this document owns the record shape; `05` owns what is durable and when). `05` §1.1's table is exactly the two columns the owner describes:

| Owner's tier | `05` §1.1 column | The records |
|---|---|---|
| "only in game" | Run-scoped (destroyed at run end) | `UpgradeDef` §5.4, `AbilityDef` §5.2 — applied-upgrade counts and ability levels are run state |
| "keep in the user's character and account" | Durable (survives reload) | `MetaUpgradeDef` §5.15, `UnlockDef` §5.16 — persisted by `12-save.md` D2/D3 |

So the run-scoped/durable equipment split **already exists, under the names the rulebook gave it**. This subsection therefore designs **no new run-scoped record**; its only positive content is the record that lets a *durable* cosmetic choice attach to a creature — §5.19.2 below.

> **Escalated, not assumed (§5.19.3).** If the owner's intent was specifically **slot-based gear with its own acquisition** — not "upgrades by another name" — then the correct next step is **not** a record in this document. It is (a) an init-brief §20.1 amendment admitting loot/inventory to the MVP, and (b) a **rulebook gap report** for the drop/equip/cap rules that would govern it, because no `R-*` exists for equipment slots and this document **must not mint one** (`AGENTS.md` §1: `11` owns no rule IDs). Recorded as **Deferred item 28**.

#### 5.19.2 `EquipmentAppearanceDef` — the durable half, and the only record this subsection adds

The durable equipment idea has exactly **one** part that is both real and unexpressible by an existing record, and it is the part the owner's second sentence asks for: **a per-creature, durable, cosmetic appearance choice.** This record is that, and nothing more. It carries **no stats** (§5.19.4 rule 1), it is **not acquired in a run** (§5.19.4 rule 3), and it does **not** create an inventory (§5.19.4 rule 4). Its whole job is to make "the player has chosen to look different, and that choice survives reload" a validated, versioned, deterministic fact.

```ts
interface EquipmentAppearanceDef {
  id: string;                        // slug; "appearance_emberling_default" (11.4.1)
  version: string;                   // §5.19.5 — per-record, because this record is save-facing
  characterId: CharacterId;          // THE JOIN to §5.1 — the creature this appearance belongs to

  // --- what the player sees: the 16 §2.1 / §5.18 model join (see §5.19.4 rule 2) ---
  skinId: SkinId | null;             // default null => the creature's own §5.1 `modelId`.
                                     //   null is legal and means "no override" (see below).

  // --- where the choice came from ---
  defaultOwned: boolean;             // true = the creature's base look; false = reached via §5.16
  unlockRequirementId: UnlockId | null;  // §5.16; null ONLY when defaultOwned is true

  // --- state (16 §2.1's vocabulary, reused rather than reinvented) ---
  status: "placeholder" | "in-progress" | "final";
  notes: string;                     // free text; "TBD — needs a decision" is legal and expected
}
```

**Why `skinId` is nullable, and why that is not a hole.** `null` is the **base appearance**: the creature renders its own §5.1 `modelId` through the existing §5.18 `ObjectSpec` join, which is precisely today's behaviour. The MVP can therefore ship with **every** `EquipmentAppearanceDef` at `skinId: null` and the game is unchanged — the record is inert until a skin exists. That property is what makes it safe to land before any skin art does.

**Example record** — `equipment/data/appearance_emberling_default.ts`:

```ts
{
  id: "appearance_emberling_default",
  version: "1.0",
  characterId: "emberling",
  skinId: null,                      // the base look — §5.1's `mdl_emberling`, unchanged
  defaultOwned: true,
  unlockRequirementId: null,         // legal: defaultOwned is true
  status: "placeholder",             // AGENTS.md §5 — legal, labelled, warn-class only
  notes: "base appearance; MVP may ship every creature at skinId: null",
}
```

#### 5.19.3 The gap this subsection reports rather than fills

**The durable half of "equipment" has no rulebook home, and this record does not create one.** `EquipmentAppearanceDef` is deliberately scoped to *appearance*. It is **not** a durable stat-bearing item, because:

- **A durable stat-bearing item collides with R-15.9.** `META_STAT_MULT_CAP = 1.25` bounds the combined meta contribution to any one derived stat, and `05` §1.1's durable column is that meta contribution. A durable equipment record granting stats would be a **second meta stat source** R-15.9 does not account for, so it would either breach the cap or require the cap's formula to change — a **rulebook change**, which `AGENTS.md` §4 says requires citing the rule's ID and getting the owner's approval. This document reports it; it does not make the change.
- **`12`'s persisted set is exactly eight domains and closed.** `12-save.md` §2 states *"Exactly the durable set of `05-progression-meta.md` §1.1 … Nothing else. Eight domains"*, and lists D1–D8. The eighth, **D8 `characters`** — the per-character durable tier stated at `12` §2.9 — is declared by `12`. **It is `12`'s domain, not this document's**, and it does not relax the closure: the set is still closed at what `12` §2 declares and nothing else. A durable owned-appearance set is a **new domain or a new field in D3**, which is `12`'s to add — this document must not define the persistent schema (§12 below). *(`11` cites the count as `12` declares it and owns no part of the decision; the argument rests on the closure, not on the numeral, so a further change to `12` §2's list corrects this citation without disturbing the reasoning.)*
- **R-15.5's permanent-upgrade count is a scope number.** Init brief §20.1 fixes **five** permanent upgrades. Durable gear is not those five.

**What this document therefore does:** it defines the **record** (§5.19.2), its **validation** (§5.19.4) and its **versioning** (§5.19.5), and it **cites** `05` for lifetime and `12` for persistence. Where the choice is *stored*, *when* it is written, and whether a durable-equipment domain is admitted at all, are **`05` §1.1's and `12` §2's to rule** — raised as **Deferred item 28**.

#### 5.19.4 Validation rules — the four that keep this record honest, then the table

The four scope rules come first, because they are what keep the record from becoming the equipment system §5.19.1 rejected:

1. **A capability-bearing appearance is a load error.** `EquipmentAppearanceDef` has **no stat, ability, status, trigger or modifier field**, and `status`/`notes`/`skinId`/`defaultOwned` are its only non-reference fields. The validator **rejects unknown keys** (§8.1), so a record that tries to carry `statModifiers` or `effects` fails load rather than silently doing nothing — `AGENTS.md` §5's "no fake functionality" applied to a data record. A cosmetic record that *appears* to grant stats but does not is exactly that defect.
2. **A skin is reached through §5.18's `modelId` join — there is no second model reference.** `skinId` → §5.20 `SkinDef` → that record's `modelId` → §5.18 `ObjectSpec` → `glbPath`. This subsection adds **no** `glbPath`, **no** `modelId` of its own, and **no** asset-path field. §5.20.2 states the same rule for the skin side.
3. **No acquisition path is defined here.** There is no cost field, no currency field, no drop-table reference and no purchase affordance. An appearance is either `defaultOwned: true` (the base look) or gated by a §5.16 `UnlockDef` — the **existing** unlock mechanism (R-15.7), cited, never extended. The record can therefore ship without inventing a currency.
4. **This record is the catalogue entry; which entry a profile has *selected* is not content.** One profile selects one appearance per creature, so the record deliberately carries **no** `selected: boolean` — a selection is per-profile state and belongs to `12`, not to content (`11.4.8`: content is frozen and per-instance state never lives on it). Raised as **Deferred item 30**.

| Check | §8.1 class | Behaviour | Developer sees |
|---|---|---|---|
| `id` missing, or duplicated across `equipment/` | Missing required field / Duplicate id (§6.2) | **abort load** | path + the duplicated id |
| `version` missing or not a `major.minor` string (§5.19.5) | Missing required field / Bad value | **abort load** | path + the expected `major.minor` shape |
| `characterId` names no §5.1 record | Unresolvable reference (§6.3 phase 3) | **abort load** | the field + the missing creature id |
| `skinId` non-null and names no §5.20 record | Unresolvable reference (§6.3 phase 3) | **abort load** | the field + the missing skin id |
| `skinId` names a §5.20 skin whose `attachesTo.id` differs from this record's `characterId` | Unresolvable reference (cross-record consistency) | **abort load** | both records + the mismatched target |
| `defaultOwned: false` with `unlockRequirementId: null` | Missing required field | **abort load** | "a non-default appearance must be reachable" |
| `defaultOwned: true` with `unlockRequirementId` set | Out-of-range value | **abort load** | "the base look is never gated" |
| `unlockRequirementId` → an `UnlockDef` whose `grants` is not this appearance | Unresolvable reference | **abort load** | the unlock + its grant target |
| an **unknown key** (e.g. `statModifiers`, `effects`, `cost`, `glbPath`) | Unknown field | **abort load** | the unknown key set + "cosmetic records carry no capabilities" (rule 1) |
| two records in `equipment/` claim the **same** `characterId` with `defaultOwned: true` | Whole-set violation (§6.3 phase 4) | **abort load** | both paths + "one base look per creature" |
| **`status: "placeholder"`** | **Warning-class** (§8.1 last row) | **load succeeds**, warning recorded | `"placeholder art — labelled per AGENTS.md §5"` (same posture as §5.18.4) |

**Must resolve.** `characterId` → a `CharacterDef` (§5.1); `skinId` → a `SkinDef` (§5.20) whose `attachesTo.id` equals this record's `characterId`; `unlockRequirementId` → an `UnlockDef` (§5.16) whose `grants` names this appearance. The whole-set pass asserts exactly one `defaultOwned: true` record per creature, so **every** creature has a legal base appearance and the renderer never needs a "no appearance" fallback branch.

#### 5.19.5 Versioning — and why this record carries its own `version` where §4.2 says records do not

**§4.2's rule is that individual records do not carry their own `version`** — they are versioned by the collection's `schemaVersion` and the registry's `contentVersion`, because per-record versioning "would multiply migration surface for zero benefit at MVP scale". **This record is a stated exception, and the exception is earned:**

- **A save references it directly.** §7.2's contract is that a save holds content **ids** plus the `contentVersion` string. An appearance choice is a per-profile durable choice, so a save persists an **`EquipmentAppearanceDef.id`** — the first content id a *durable cosmetic choice* points at. When a record is the target of a durable pointer, the id alone is not enough to migrate it; the shape must be versioned too.
- **Its shape can change for art reasons, independently of gameplay.** An appearance gaining an alternate slot, or a skin gaining a material override, changes this record with **no** gameplay consequence — so it should not force a `schemaVersion` major bump on the **whole** content set (§7.1). A per-record `version` is what keeps an art-only change art-only.
- **It reuses §7.4's existing migration mechanism.** A `version` bump is what makes an appearance or skin record a candidate for a `{ from, to }` migration entry, exactly as §7.4 specifies, with no new mechanism.

**The rule, fixed here:** `EquipmentAppearanceDef.version` and `SkinDef.version` (§5.20.5) are `major.minor` strings. A **major** change means a save holding that id may not interpret the record; a **minor** change is additive and always save-safe. **Adding a new record is neither** — it is a `contentVersion` change only. The collection's `schemaVersion` still moves when the *field set* changes (§7.1); the per-record `version` moves when *this record's* meaning changes. Both are checked at load, and a mismatch is §8.1's **Bad value** class, naming file, field (`version`) and the expected shape. **The exception is scoped to these two collections and does not amend §4.2 for any other type.**

---

### 5.20 Skin (`skins/`)

**Owner of this subsection: this document**, for the record shape and its validation, conforming to `16-object-specs.md` §2.1 and `09-presentation.md` §11 for everything it cites. This is the second part of the owner requirement — *"we need a skin system so user can change their skin or dresses, models can be imported later"* — and it is **the better-justified half**: unlike "equipment" (§5.19.1), nothing in the existing design expresses "the same creature, drawn a different way, chosen by the player".

A skin is a **swappable visual for an existing object**, selected per profile. It changes **what you see and nothing else**.

```ts
interface SkinDef {
  id: string;                        // slug with the "skin_" prefix; "skin_emberling_ashfall" (11.4.1)
  version: string;                   // §5.20.5 — per-record, save-facing (§5.19.5)
  displayName: string;               // original IP (AGENTS.md §5, 09 §10.6)
  description: string;               // cosmetic-picker copy

  // --- WHAT IT DRAWS: the existing 16 §2.1 model join. See §5.20.2. ---
  modelId: string | "TBD";           // THE SAME FIELD AND TYPE 16 §2.1 DECLARES.
                                     //   "TBD" is legal for `status: "placeholder"` and a hard
                                     //   intake failure for `status: "final"` (16 §2.1, verbatim).

  // --- WHAT IT ATTACHES TO ---
  attachesTo: AttachTarget;          // the object this skin redraws — a reference, not a new id space

  // --- cosmetic-only, enforced (§5.20.3) ---
  cosmeticOnly: true;                // LITERAL true. Any other value is a load error.

  // --- art direction (09 §10) ---
  paletteId: string;                 // a 09 §10.3 palette token; may not touch the warning band

  // --- state (16 §2.1's vocabulary, reused) ---
  status: "placeholder" | "in-progress" | "final";
  notes: string;                     // free text; "TBD — needs a decision" is legal and expected
}

type AttachTarget =                  // the object the skin redraws (11.4.7 — a bare id reference)
  | { kind: "character"; id: CharacterId }   // §5.1 — the three MVP creatures
  | { kind: "enemy";     id: EnemyDefId }    // §5.7
  | { kind: "elite";     id: EliteDefId }    // §5.8a
  | { kind: "boss";      id: BossDefId };    // §5.9
```

**Example record** — `skins/data/skin_emberling_ashfall.ts` (an appearance with no art yet — the honest MVP state):

```ts
{
  id: "skin_emberling_ashfall",
  version: "1.0",
  displayName: "Ashfall Emberling",
  description: "A cooler, smoke-grey coat over the same cinder frame.",
  modelId: "TBD",                    // 16 §2.1: legal for `status: "placeholder"`.
                                     //   The real GLB lands later — §5.20.4. NOT invented here.
  attachesTo: { kind: "character", id: "emberling" },
  cosmeticOnly: true,                // literal; the validator requires exactly this value
  paletteId: "pal_emberling_ashfall",// a 09 §10.3 token; the warning band is untouched (09 §10.3)
  status: "placeholder",             // AGENTS.md §5 — legal, labelled, warn-class only
  notes: "art TBD — modelId resolves per 16 §2.1 / 16 §7.4 once a GLB lands",
}
```

**The `skin_` prefix is a new id namespace** (`11.4.1` allows a role prefix where a type needs one): it keeps a skin id from colliding with an object id in the same registry and keeps the §5.18 `objectId`/`modelId` join unambiguous. **`"TBD"` is reproduced from `16` §2.1 rather than replaced with a plausible key** — inventing `mdl_emberling_ashfall` would be the `AGENTS.md` §5 violation `16` D-9/D-10 already refuse for every enemy and boss.

#### 5.20.1 What a skin attaches to

A skin attaches to an **existing object**, named by `attachesTo`. The four `kind` members are exactly the four §5.18 `ContentKindRef` members that can be **skinned**; `contentKind`'s `"summon"` and `"presentation"` members are deliberately excluded, because a summon is an `EnemyDef` (already reachable via `enemy`) and a prop/portal has no owner to select an appearance for. This is **not** a second `ContentKindRef`: it is the **subset** of `16` §2.2's union a skin may legally target, and the validator enforces membership against it. `AttachTarget` declares no new id types — it reuses §5.1/§5.7/§5.8a/§5.9's `CharacterId`/`EnemyDefId`/`EliteDefId`/`BossDefId`.

**Does the skin target the creature or the object?** It targets the **content id**; the §5.18 `modelId` join does the rest. A skin does **not** address an `objectId` directly, because `objectId` is the roster's key and a skin is not a roster member (`16` §2.1's `objectId` names *an object that exists in the game*; a skin is an *alternative rendering of* one). The chain is:

```
SkinDef.attachesTo.id  →  §5.1 / §5.7 / §5.8a / §5.9 record
                       →  that record's `modelId`   (§5.1 line 149; §5.7; §5.9)
                       →  §5.18 ObjectSpec.modelId  (16 §2.1's join, resolved by 16 D-3)
                       →  ObjectSpec.glbPath        (DERIVED per 09 §11.1)
```

**Every link in that chain already exists.** This subsection adds **no** link.

#### 5.20.2 The `modelId` reuse — stated explicitly, because the alternative is the defect

**A skin references a model through `16` §2.1's existing `modelId` join. It does not define a second model-reference mechanism.** Stated as checkable rules:

- **`SkinDef` declares `modelId: string | "TBD"` — the same field name and the same type as `16` §2.1 and §5.18.2.** It is **not** `glbPath`, **not** `modelPath`, **not** `assetId`, **not** `file`. A second path-shaped field on this record would be the "two definitions of one artifact" defect `AGENTS.md` §1 forbids — and `16` §2.3 already makes `glbPath` **DERIVED** from the id by `09` §11.1's convention, so authoring a path here would also be authoring a value `16` §2.3 forbids printing.
- **The §5.18 whole-set check covers skins with no new mechanism.** §5.18.4 already asserts "every `modelId` authored in the shipped content set resolves to an `ObjectSpec`". Because `SkinDef.modelId` is *the same field*, a skin's join is covered **for free**: the registry's `objectByModelId` index (§6.2) is keyed the same way and needs no skin-specific index.
- **Intake is unchanged.** A new skin GLB crosses `09` §11.5's per-file gate and `16` §7.4's **IV-14** / **IV-15**. A skin is not a new class of asset and adds no intake rule.

**The one honest caveat, recorded not papered over.** `16` D-9/D-10 record that **almost no MVP `modelId` value is authored yet** — the design fixes exactly one (`mdl_emberling`, §5.1's example). A skin's `modelId` inherits that gap, which is why the example above carries `"TBD"` and `status: "placeholder"`. The `"TBD"` mechanism is `16` §2.1's; this subsection **cites it rather than restating it**.

#### 5.20.3 Cosmetic-only — and why a stat-carrying skin is rejected

**Recommendation, adopted: a skin is cosmetic-only.** `cosmeticOnly: true` is a **literal-typed field**, and the validator fails any other value. The reasoning, because "why not let skins have stats?" is a fair question:

1. **It collides with §5.19's `EquipmentAppearanceDef` and with R-15.9.** Stats on a cosmetic would make two records grant the same class of effect through different paths — the duplicate-definition defect — and durable stats from a cosmetic selection would be a meta stat source `META_STAT_MULT_CAP = 1.25` (R-15.9) does not account for. Adding it would be a rulebook change, not a schema field.
2. **It collides with balance.** A skin is chosen from a cosmetic picker, not from the level-up offer, so its numbers would bypass `04` §8.2's rarity weighting and R-10.6's compatibility gating — offer-generation invariants the MVP depends on.
3. **It would turn a fair choice into a power choice**, which is a design change nobody asked for. The owner asked to "change their skin or dresses" — appearance.
4. **The literal type is what makes it enforceable.** `cosmeticOnly: false` is a **compile error** before it is a load error, and the runtime validator enforces the same rule across the §3.3 boundary. A boolean that *may* be true would be a capability the schema implies and the sim ignores — fake functionality (`AGENTS.md` §5).

**Palette coexistence is a hard rule, not a preference.** `paletteId` names a `09` §10.3 palette token and the validator requires it to be one — a free-form colour value is rejected. The binding constraint is `09` §10.3's reserved threat band: *"hostile telegraphs, hazard decals, and incoming projectiles use the warning band; friendly and neutral props never do"*. **A skin therefore may not paint over the warning band**, and `09` §10.4's precedence applies unchanged — *"where a beauty choice and a readability choice conflict, readability wins"*. The schema enforces the **token**; `09` §10.3/§10.4 owns what a token may contain, and **is not restated here**.

#### 5.20.4 "Models can be imported later" — the path, cited rather than restated

This is the owner's explicit requirement, and it is **already fully designed**. The path, by reference only:

| Step | Owner | What this section does |
|---|---|---|
| An artist supplies a source file in an accepted format; the build converts it | `09` §11.4.1 (formats), §11.4.2 (the conversion step), §11.4.4 (the toolchain) | **Nothing.** No format list, no conversion step and no tool choice is stated here — `16` §7.1 already declares this a citation-only boundary |
| The file is validated against its declared class and rejected on failure with a named error | `09` §11.5 | Cites the gate; adds no check |
| It is validated as *the right object, at the right size, for the right record* | `16` §7.2 (**IV-14**, **IV-15**) — the roster join `09` cannot make | Cites; a skin needs no new roster entry |
| The swap happens at **build time** — no runtime hot-reload, no upload UI | `09` §11.6/§11.6.2/§11.6.3; `16` §7.3, §6.3 | Cites; **no skin-specific loader is added** |

**Concretely, today and later.** A skin ships with `modelId: "TBD"` and `status: "placeholder"`:

- **Today.** `"TBD"` is **legal for `status: "placeholder"` and a hard intake failure for `status: "final"`** (`16` §2.1, verbatim). So the record loads, the placeholder is drawn through the ordinary placeholder path, and §5.18.4's warning row reports it. **`"TBD"` is never an error at `placeholder`, and never legal at `final`** — that asymmetry is the mechanism, and it is `16`'s, not this document's.
- **Later.** A real GLB drops in at build time through `09` §11.4.4's toolchain, `modelId` is authored to a real key, and `status` moves to `"final"`. **No code changes** — this is `16` §6.5's swap contract. §5.18.4's `final`-GLB-existence rule is enforced in the **CI content gate (§8.4)**, which has a filesystem, while the browser validator only requires the path to be non-empty and convention-shaped.

**The placeholder draws through the same code path as the final asset** (`16` §5.3, §6.1): *"a placeholder that takes a special code path is a defect, because the swap would then be a code change."* A skin record therefore adds **no** branch anywhere in the renderer.

#### 5.20.5 Skin validation and versioning

`SkinDef.version` follows §5.19.5's rule exactly (per-record `major.minor`, save-facing, the stated exception to §4.2). The record is otherwise wired into **§8's existing classes — no new class is introduced**:

| Check | §8.1 class | Behaviour | Developer sees |
|---|---|---|---|
| `id` missing, not `skin_`-prefixed, or duplicated | Missing required field / Bad value / Duplicate id (§6.2) | **abort load** | the id + the required prefix |
| `version` missing or not `major.minor` | Missing required field / Bad value | **abort load** | path + the expected shape (§5.19.5) |
| `modelId` missing | Missing required field | **abort load** | path + "a skin with no model reference draws nothing" |
| `modelId == "TBD"` while `status == "final"` | Whole-set violation (`16` §2.1, `16` IV-14 posture) | **abort load** | "a final skin must name a real model" |
| `modelId` (non-`"TBD"`) resolves to no §5.18 `ObjectSpec` whose `contentKind` matches `attachesTo` | Unresolvable reference (§6.3 phase 3) | **abort load** | the field + the missing join (§5.20.2) |
| `attachesTo.id` names no §5.1/§5.7/§5.8a/§5.9 record | Unresolvable reference (§6.3 phase 3) | **abort load** | the reference path + the missing id |
| `attachesTo.kind` outside `AttachTarget`'s four members | Unknown enum member (§4.5) | **abort load** | the member + §5.20.1's four legal kinds |
| `cosmeticOnly` absent, or not literally `true` | Bad value | **abort load** | the field + "skins are cosmetic-only" (§5.20.3) |
| an **unknown key** (e.g. `statModifiers`, `effects`, `glbPath`, `cost`) | Unknown field | **abort load** | the unknown key set + §5.20.2/§5.20.3 |
| `paletteId` names no `09` §10.3 palette token | Bad value | **abort load** | the token + the palette owner |
| **`status: "placeholder"`** | **Warning-class** (§8.1 last row) | **load succeeds**, warning recorded | `"placeholder art — labelled per AGENTS.md §5"` |
| two skins sharing both `attachesTo` and `modelId` | Duplicate id (§6.2 reverse index) | **abort load** | both paths |

**Must resolve.** `attachesTo.id` → the matching §5.1/§5.7/§5.8a/§5.9 record; `modelId` → exactly one §5.18 `ObjectSpec` (the **existing** §5.18.4 whole-set join, reused — §5.20.2); every `EquipmentAppearanceDef.skinId` (§5.19) → a `SkinDef` whose `attachesTo.id` matches that record's `characterId`; `paletteId` → a `09` §10.3 token.

**The whole-set check, in §6.3 phase 4's existing slot.** The registry asserts that **every `skins/` record's `attachesTo` names a real record**, and that **every skin is reachable from at least one `EquipmentAppearanceDef`** — an orphan skin is a §4.7 **warning**, not an error, because a skin may legally be authored before the appearance record that offers it (the same posture §5.18.4 gives an unconsumed prop `ObjectSpec`).

#### 5.20.6 What this section escalates rather than invents

Recorded in `## Deferred` as items **28**–**31**; summarised here so the section is self-contained:

- **28** — the run-scoped/durable "equipment" question, and whether a durable owned-appearance domain is admitted to `05` §1.1 / `12` §2.
- **29** — the `skins/` and `equipment/` registry entries; whether such a table is **registry data** at all is `16` D-6's question re-opened for a new type.
- **30** — skin **selection** state (one selected appearance per creature, per profile) has no owning domain; `12` owns `ProfileDoc`.
- **31** — `09` §10.3's palette-token vocabulary is prose today, so `paletteId` cannot be validated against a machine-readable list until `09` publishes one. Same shape as Deferred item 24's `ClipName` defect.

### 5.21 RoundEvent (`events/`)

Owned by `01` §19 (R-19.5–R-19.8). A round event is data plus an effect key; it contains no logic. The registry of definitions is read by `sim/round/event-draw.ts` (`10` §8, R19) and the effect key resolves in the effect registry (R18).

```ts
interface RoundEventDef {
  id: string;                         // the R-19.7 id: "blessing_aura" | "treasure_imp" | "demon_surge" | "star_fall" in the MVP
  displayName: string;                // player-visible, original IP
  description: string;                // one line: what it does and what it rewards
  weight: number;                     // R-19.7 row; > 0
  minRound: number;                   // R-19.7 row; >= 1
  modes: ("classic" | "survival")[];  // non-empty
  durationS: number;                  // R-19.7 row; 0 < durationS <= WAVE_DURATION_S (R-19.6)
  effect: { key: RoundEventEffectKey; params: Record<string, number | string> };
  presentation: { iconId: string; tint: string };   // banner icon and a palette token (09 §10.8); no sim effect
}
```

**Example record** — `events/data/demon-surge.ts`:

```ts
{
  id: "demon_surge", displayName: "Demon Surge",
  description: "More demons, double XP.",
  weight: 25, minRound: 2, modes: ["classic", "survival"], durationS: 20,
  effect: { key: "director_modifier", params: { spawnMult: 1.6, xpMult: 2.0 } },
  presentation: { iconId: "icon_surge", tint: "tint_event_surge" },
}
```

**Validation rules that must fail** (each names the file, the field and the rule ID). A record missing a field above; `weight ≤ 0`; `minRound < 1`; empty `modes`; `durationS ≤ 0` or `> WAVE_DURATION_S` (R-19.6); a `weight`, `minRound`, `durationS` or `effect.params` value that disagrees with the R-19.7 row for its id (R-19.7); an `effect.key` that is not a registered effect (R-19.8, R-18.16); `effect.params` that fail that effect's own schema (`player_buff`: `damagePct`, `regenPerS`; `spawn_fleeing_enemy`: `enemyDefId`, `essence`; `director_modifier`: `spawnMult`, `xpMult`; `hazard_rain`: `intervalS`, `placeRadiusM`, `telegraphS`, `impactRadiusM`, `impactDamage`, `shardOrbCount`, `healGlobeChance`); a duplicate id, or an id claimed by another content kind; a registry with no event eligible at round 1 in a mode (R-19.5).

**Must resolve.** `effect.key` → R18; `spawn_fleeing_enemy.params.enemyDefId` → an `EnemyDef` (§5.7) with `spawn.directorEligible: false`, `attack: null` and a `flee_low_hp` behaviour; `presentation.iconId` → a UI icon key; `presentation.tint` → a palette token (`09` §10.8).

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
  readonly elites: ReadonlyMap<string, EliteDef>;        // §5.8a — the elite *types* (R-11.1)
  readonly bosses: ReadonlyMap<string, BossDef>;
  readonly phases: ReadonlyMap<string, BossPhaseScript>;
  readonly regions: ReadonlyMap<string, RegionDef>;
  readonly waveSets: ReadonlyMap<string, WaveSet>;
  readonly hazards: ReadonlyMap<string, HazardDef>;
  readonly dropTables: ReadonlyMap<string, DropTableDef>;
  readonly metaUpgrades: ReadonlyMap<string, MetaUpgradeDef>;
  readonly unlocks: ReadonlyMap<string, UnlockDef>;
  readonly maps: ReadonlyMap<string, MapDef>;
  readonly objects: ReadonlyMap<string, ObjectSpec>;     // §5.18 — the presentation-tier object
                                                         // record; keyed by `objectId`, not `modelId`
  readonly equipmentAppearances: ReadonlyMap<string, EquipmentAppearanceDef>;  // §5.19 — keyed by
                                                         // `id`; the durable cosmetic-choice catalogue
  readonly skins: ReadonlyMap<string, SkinDef>;          // §5.20 — keyed by `id` (the `skin_` slug)

  // derived / reverse indexes, computed at build time (never authored)
  readonly abilityBySpecialUpgrade: ReadonlyMap<string, string>;   // §5.5 bijection
  readonly behaviourKeys: ReadonlySet<string>;                     // R-18.16 registered keys
  readonly objectByModelId: ReadonlyMap<string, ObjectSpec>;       // §5.18 — the modelId→spec join
  readonly defaultAppearanceByCharacter: ReadonlyMap<string, EquipmentAppearanceDef>;
                                                         // §5.19.4 — the ONE `defaultOwned:true`
                                                         // record per creature; the renderer's only
                                                         // legal "what does this creature look like"
                                                         // lookup, so no fallback branch is needed
  readonly skinsByAttachTarget: ReadonlyMap<string, SkinDef[]>;    // §5.20 — keyed by the target
                                                         // content id, for the cosmetic picker
  readonly defaultRunSetup: { characterId: CharacterId; mapId: MapId };
}
```

### 6.2 Keying

Every map is keyed by the record's `id` (R-1.4 deterministic order is preserved separately — see §6.4). A `Map` guarantees unique keys; the builder inserts with an explicit duplicate check, so a duplicate id **aborts** (§8) rather than silently overwriting. The `ultimates` map is a **derived view**: every `AbilityDef` with `isUltimate:true`, re-keyed by the same id; it is not a separate collection and cannot contain records the `abilities` map does not.

**The `objects` map is keyed by `objectId`, not by `modelId` — and whether it is a registry map at all is an open question this document does not settle.** `objectId` is the record's identity and the sort/duplicate key (`16` §2.1, "THE key"); `modelId` is the string §5.1/§5.7/§5.9 carry and is therefore the **join**, per §5.18.2 and **Deferred item 25**. Keying by `modelId` would make the record unaddressable by anything except the join and would give a later one-to-many (a boss phase-swap set) no key of its own.

> **`16` D-6 recommends against a runtime registry entry for this table** — it calls a runtime map "a second source of truth for `glbPath`" and recommends the roster stay **document data**, with at most a build-time JSON derived from `16` §4 plus a schema check, "as an L1 `content` concern — **never** an L4 runtime read". **This document respects that and presents the entry above as a flagged option, not a decision.** The consequence is stated so it is not silently resolved either way: if `16` D-6 is adopted, `objects` and `objectByModelId` are **not** registry members, §5.18.4's whole-set join check runs in the **CI content gate (§8.4)** instead of the profile pass (§6.3 phase 4), and §5.18.4's runtime rows reduce to whatever the *build-time* schema check enforces. `11`'s §5.18 record shape, types and error classes are unchanged by that ruling — only the phase the check runs in moves. **Owner: `16`/the owner** (its D-5/D-6, escalated here as Deferred item 25's neighbour).

**The `equipment` and `skins` maps (§5.19/§5.20) are keyed by `id`, and they are *not* covered by `16` D-6.** D-6's objection is specific to the object roster: it exists because a runtime `objects` map would be "a second source of truth for `glbPath`", a value `16` §2.3 makes **DERIVED**. Neither new record carries a `glbPath` (§5.19.4 rule 2, §5.20.2) — each reaches a model only through `modelId`, so there is **no second copy** of the derived path for a registry map to become authoritative over. `equipment` and `skins` are therefore ordinary registry data in §6.1's sense: validated, frozen, read-only to the sim, exactly like `unlocks` or `meta-upgrades`. **Whether they should nonetheless follow `objects` out of the registry is recorded as Deferred item 29, not decided here** — but D-6's *reason* does not transfer, and saying so is the point.

**The sim never reads `equipment` or `skins` (R-2.12, R-18.16).** Like `objects`, both are **presentation-tier**: no gameplay system branches on a skin or an appearance, and neither can reach the state hash. The one thing a durable appearance choice affects is what the renderer draws. This is what makes §5.19.2's record safe to ship at `skinId: null` (§6.6: content is read-only, and per-instance state never lives on it).

### 6.3 Load order and the reference pass

The builder runs in four deterministic phases and aborts at the first phase that reports errors (after collecting *all* errors within that phase, §8).

1. **Parse and shape-validate** each collection independently. Records are authored as typed TypeScript modules (§10.1); parsing is a structural copy plus `schemaVersion` check. No cross-references are touched. Every field, range, enum, and unknown-key rule from §4 and §5 is enforced here.
2. **Index.** Insert every record into its map with duplicate detection. Build the set of behaviour keys and delivery kinds (R-18.16), and build the **derived `objectByModelId` index** (§5.18/§6.2) so a duplicate `modelId` is caught here rather than trusted (should `16` D-6 rule this table out of the registry, the same check runs in the CI gate, §8.4). Build the **derived `defaultAppearanceByCharacter`** and **`skinsByAttachTarget`** indexes (§5.19/§5.20) here too, so a second `defaultOwned: true` record for one creature, or two skins with the same `attachesTo` **and** `modelId`, is caught by the duplicate check rather than trusted. No reference resolution yet.
3. **Resolve references.** Run the reference pass of §4.7 (implemented in `validate/refs.ts`) over every reference enumerated in §5's "Must resolve" lists, per type. This phase also computes the derived fields (e.g. `AbilityDef.evolutionIngredientOf`, reverse indexes) so authored values cannot disagree with structure. **This is the phase that checks §5.18's `objectId` reference** — `ObjectSpec.contentKind.id` → the named collection, and the reverse join `modelId` → `ObjectSpec` — because a reference to a nonexistent `objectId` is §8.1's "Unresolvable reference" and must abort **before** a run can start (`11.2.1`). **§5.19's and §5.20's references resolve in this same pass and add no new machinery**: `EquipmentAppearanceDef.characterId`/`skinId`/`unlockRequirementId`, `SkinDef.attachesTo.id`, and `SkinDef.modelId` → `ObjectSpec` (which reuses §5.18.4's existing join, §5.20.2).
4. **Profile validation.** Run `validate/profile.ts`: map/region bounds containment, spawn-anchor walkability, arena coverage, region-graph acyclicity and reachability from `startRegionId`, phase-threshold monotonicity, evolution bijections, ultimate-per-character cardinality, status-roster completeness, the **`EliteDef` cardinality and coverage check** (§5.8a), and the **§5.18 object-coverage check** — every `modelId` reachable from the shipped content set has an `ObjectSpec`, each `ObjectSpec.collision` block **equals** its owning archetype's `01` R-11.2 row, each `budgets` block is **≤** its `09` §11.3 class row, and the `placeholder`-status count is reported as a warning. **The same pass carries the two new whole-set checks**: exactly one `defaultOwned: true` `EquipmentAppearanceDef` per creature (§5.19.4), and every `skins/` record's `attachesTo` resolving to a real record, with an unconsumed skin reported as a §4.7 **warning** rather than an error (§5.20.5). This is where the checks that need the *whole* set (not one record) live.

Only after all four phases succeed is the registry built, deep-frozen (§4.8), and handed to `createSim`. A failure in any phase means **no registry and no run** (§8).

The dependency order is the order of the "Must resolve" lists and is acyclic by construction: `StatusDef` and behaviour keys have no content dependencies; `AbilityDef` depends on `StatusDef`, behaviours, and `EnemyDef` (via summon); `EnemyDef` depends on behaviours, `StatusDef`, `DropTable`; `EvolutionDef` depends on abilities and `Special` upgrades; `BossPhaseScript` depends on `BossMoveDef`, `EnemyDef`, `HazardDef`; `RegionDef` depends on `MapDef`, waves, enemies, elites, hazards, bosses; `MapDef` depends on regions and hazards; `CharacterDef` depends on abilities, upgrades, and unlocks; `UnlockDef` depends on characters, boss, and region; **`ObjectSpec` sits outside the gameplay graph entirely** — it depends on `CharacterDef`/`EnemyDef`/`BossDef` only through the `contentKind` join, and nothing that the sim reads depends on it, which is what makes a model swap a content-only change (§5.18, `AGENTS.md` §3). **`EquipmentAppearanceDef` and `SkinDef` join it outside that graph**: an appearance depends on a `CharacterDef` and (optionally) a `SkinDef` and an `UnlockDef`; a skin depends on a content id and, transitively through `modelId`, on an `ObjectSpec`. **Nothing the sim reads depends on either**, which is the property that lets the whole cosmetic system ship, or not ship, without touching gameplay determinism. Because resolution runs after every record is indexed, the builder does not need a topological sort — only the compile-time type graph does.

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

**Adding a type is a `schemaVersion` major change.** The `elites/` collection (§5.8a) is a new type added after the first schema freeze, so its introduction moves every affected collection's `schemaVersion` major, not merely the registry fingerprint — a save authored against a registry with no `elites/` map cannot be parsed by one that has it under the same major. This is the same rule as any schema addition; it is stated here because `elites/` is the first type added post-freeze and is therefore the worked example of the rule in operation.

**`objects/` (§5.18) is the second such type, and it is a `schemaVersion` major change despite being presentation-tier.** The reasoning is worth stating because it is tempting to argue the opposite — the sim never reads `ObjectSpec`, so why move a save-facing version? Because `schemaVersion` names *which fields exist*, not *which fields the sim reads* (§7.1), and `contentVersion` hashes the whole frozen record set: an `objects/` collection changes both. The save-facing consequence is nonetheless **nil**, and that is by construction rather than by luck — a save holds **content ids and `contentVersion`**, never `modelId` or `objectId` (§7.2), so no save can reference an object record and `§7.3`'s "renaming an id is a delete + add" rule is never triggered by an art swap. **Swapping a model therefore changes `contentVersion` (correctly — a replay recorded against the old mesh reports a content mismatch) and cannot break a resume.** That asymmetry is exactly what the owner asked for: a model is replaceable with no code change and no save migration.

**`equipment/` (§5.19) and `skins/` (§5.20) are the third and fourth such types, and they differ from `objects/` in a way that matters to §7.2's contract.** Both are new collections, so both are `schemaVersion` major changes and both move `contentVersion` — same rule as `elites/` and `objects/`. **The difference is that a save *can* reference an `EquipmentAppearanceDef.id`**, because a player's chosen appearance is a durable per-profile choice (§5.19.3), whereas no save can reference an `ObjectSpec`. That is why these two records carry a per-record `version` where §4.2 says records do not (§5.19.5) — the id alone is not enough to migrate a durable pointer. **`SkinDef` follows the same rule for the same reason**: a save that selects an appearance then needs that appearance's `skinId` to remain interpretable across a shape change. The consequence for a **model swap** is unchanged and still the good one: dropping a real GLB behind an existing `modelId` (`16` §6.5) moves `contentVersion` and cannot break a resume.

### 7.2 What a save references

A save does **not** embed content records; it embeds the `contentVersion` string it was created under and the run's content-derived **ids** (the player's owned `abilityId`s, `upgradeId`s, the region, etc.). The save schema itself belongs to `12-save.md`; this document fixes only the contract:

- **On load, the save's `contentVersion` is compared to the running registry's.** A mismatch is *reported*, not fatal: the run resumes if every id it references still resolves.
- **Every content id in the save is resolved against the running registry at load time**, through the same reference pass (§6.3). A save that names an id the running registry no longer has cannot be resumed as-is.

### 7.3 Deleted or renamed content

The explicit rule:

- **Content ids are stable forever within a shipped build's lifetime.** A released id is never repurposed to mean a different thing, and is never silently reused for a new record. Renaming an id is a **delete + add**, and is treated as a save-breaking change.
- **Renaming is by `name`/`displayName`, not by `id`.** Display text is free to change; the id is identity. (The registry's canonicalisation for `contentVersion` hashes ids, structural fields and the **English** display strings; the optional localized display fields (11.4.9) are **excluded**, so renaming English display text is still a content change and moves the fingerprint while editing a translation does not — and neither breaks a save, because the save holds ids.)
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
| **Whole-set violation** (region graph cycle, roster incomplete, bijection broken, anchor off-floor, **an object `collision` block disagreeing with `01` R-11.2**) | profile pass | abort load | the rule and the participating ids | yes |
| **Warning-class** (orphan drop table, duplicated ultimate, evolution-magnitude-only, **a `status:"placeholder"` or `"in-progress"` `ObjectSpec`**) | any phase | **load succeeds**, warning recorded | path + message | no (reported) |

**The `ObjectSpec` rows and the placeholder rule.** §5.18 is wired into this table rather than duplicating it: an `ObjectSpec`'s hard errors are the existing classes above — *Unresolvable reference* for an `objectId`/`modelId`/`contentKind.id` that names nothing, *Missing required field* for a missing clip or an empty `glbPath` on a `final` object, *Out-of-range value* for a budget over `09` §11.3 or a non-positive dimension, *Duplicate id* for a repeated `modelId`, and *Whole-set violation* for a collision block that disagrees with the rulebook. **`status:"placeholder"` is warning-class and never an error** — `AGENTS.md` §5 makes an unfinished surface legal *when it is visibly labelled*, and `09` §11.10 makes greybox primitives the MVP's honest shipped state. A validator that failed on placeholder art would make the MVP unloadable and would push authors to mislabel a placeholder as `final`, which is the one outcome `AGENTS.md` §5 actually forbids.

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
| `src/content/abilities/cinder-bolt.ts` | `baseDamage: 12 → 14`; `attackIntervalS: 1.10 → 0.95` |
| `src/content/abilities/cinder-bolt.ts` `upgradeTrack` | (optionally) the level multipliers, if the retune is meant to carry through levels |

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

**File-per-record, directory-per-creature (the composite exception, §5.1.1).** All four justifications above hold unchanged — the records inside a creature directory are still one-per-file, still named for their id. What §5.1.1 adds is a *grouping* level: `creatures/data/<id>/` collects **one creature's own** record, abilities, passive, ultimate and evolutions, so adding a creature is one directory rather than five scattered files. This is the same co-location exception §10.2 already makes for boss phase scripts (`bosses/data/<boss_id>.data/`), and it is the only content type that has it. The shared-vs-exclusive rule that keeps it from creating duplicates is §5.1.2.

### 10.2 Naming conventions

- Record file: `<id>.ts` (the id slug).
- Boss phase scripts: co-located with the boss under `bosses/data/<boss_id>.data/phase_<boss>_pN.ts` (§5.10), because a phase is meaningless without its owner and co-location keeps the boss's whole definition in one directory.
- Collection barrel: `data/index.ts`, exporting `export const <collection>: <Type>[] = [...]` in a **sorted-by-id** order (the builder re-sorts, §6.4, but a sorted authored list keeps the file reviewable).
- Assets: icon and model keys (`iconId`, `modelId`, `presentationGlbId`) are strings resolved by the presentation layer (`10-presentation`); content never imports an asset, only names one. **`modelId` is not opaque**: it is the join key of the §5.18 `ObjectSpec` record, which is where the thing an artist replaces and the thing a validator checks are actually defined (§5.18.1). Adding an object is therefore a `content/objects/data/<objectId>.ts` record (§3.2, §10.1), and swapping the mesh behind an existing `modelId` is a one-record change with no code edit and no save migration (§7.1).

### 10.3 Adding content without touching TypeScript

**Honest answer: a designer cannot add a *new kind of content* without touching TypeScript, but a designer can add a *record of an existing kind* with no TypeScript change only if the project adopts a data-only format. Within the MVP's TypeScript-as-source-of-truth decision (§3.1), adding a record means adding one `.ts` file whose content is a plain object literal — no code, no imports beyond the type — and one line in that collection's `data/index.ts`.**

The realistic MVP workflow is therefore:

1. A designer authors `src/content/abilities/<new-ability>.ts` as a typed object literal (§5.2's example is the template). Because the record is typed, the editor autocompletes every field and flags a wrong type before the build. This is the *only* TypeScript the designer writes: a data literal. No logic.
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
| R-11.23 (archetype unlock round), R-19.5–R-19.8 (round events) | §5.7, §5.21 | `enemies/types.ts` (`spawn.unlockRound`, `directorEligible`), `events/types.ts` |
| R-3.4 (collision radius), R-3.12 (knockback) | §5.2, §5.7, §5.9 | `abilities/types.ts`, `enemies/types.ts`, `bosses/types.ts` |
| R-3.13 (cast/telegraph never roots) | §5.2, §5.7 | `abilities/types.ts` (`castTimeS`), `enemies/types.ts` (`telegraphS`) |
| R-5.1–R-5.3 (slots, trigger, cadence) | §5.2, §5.1 | `abilities/types.ts`, `creatures/types.ts` |
| R-5.5 (targeting tie-break) | §4.6, §5.2 | `abilities/types.ts` (`targetStrategy`) |
| R-5.6–R-5.7 (filters, range, LOS) | §5.2, §5.7 | `abilities/types.ts`, `enemies/types.ts` |
| R-5.8–R-5.9 (motion, lifetime, speed) | §5.2 | `abilities/types.ts` |
| R-5.10–R-5.13 (spread, pierce, multi-hit, geometry) | §5.2 | `abilities/types.ts` |
| R-5.14 (trigger kinds) | §5.4 | `upgrades/types.ts` (`TriggerEffect`) |
| R-5.15 (ultimates, cooldown, CC) | §5.3 | `ultimates/schema.ts` |
| R-5.16 (summon cap, replaces-oldest) | §5.2 | `abilities/types.ts` (`SummonDef`) |
| R-6.1–R-6.4 (damage packet, crit) | §5.2 | `abilities/types.ts` |
| R-6.5–R-6.7 (elements, default, status-by-element) | §4.5, §5.2, §5.6 | `core/content-enums`, `statuses/types.ts` |
| R-8.1–R-8.11 (status roster, stacking, tick, expiry) + R-12.10 (boss immunity/CC) | §5.6 | `statuses/types.ts`, `statuses/schema.ts` |
| R-9.1 (enemy tiers) | §5.7 | `enemies/types.ts` (`tier`) |
| R-9.3 (pickup/drop spawning) | §5.14 | `drops/types.ts` |
| R-9.4 (Essence) | §5.7, §5.9, §5.15 | `enemies`, `bosses`, `meta-upgrades` types |
| R-9.9 (reward tie-break) | §6.4 | `registry.ts` |
| R-9.11 (fallback pool) | §5.4 | `upgrades/types.ts` (`fallback`) + registry invariant |
| R-10.1–R-10.2 (upgrade categories, rarity) | §4.5, §5.4 | `upgrades/types.ts`, `core/content-enums` |
| R-10.6 (compatibleTags) | §4.6, §5.4, §5.1 | `upgrades/types.ts`, `creatures/types.ts` |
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
| R-15.7–R-15.8 (unlocks, creature record) | §5.16, §5.1 | `unlocks/types.ts`, `creatures/types.ts` |
| R-16.8 (content-version fingerprint) | §4.2, §7.1 | `registry.ts` (`contentVersion`) |
| R-2.7 (collision volumes) | §5.18 | `objects/types.ts` (`collision`, checked **for equality** against the rulebook) |
| R-11.2 (per-archetype enemy capsules) | §5.18 | `objects/schema.ts` (the equality check; value read from `01`, never restated) |
| R-2.12, R-18.16 (render never writes sim; a missing asset never alters sim) | §5.18, §6.2 | `objects/types.ts` (`ObjectSpec` is the registry's only sim-unread collection) |
| R-1.4 (deterministic iteration) | §6.4 | `registry.ts` (sort-before-freeze, applies to `objects` like every other map) |
| R-18.3–R-18.4 (spawn placement, arena saturation) | §2.4 | `validate/profile.ts` (load), sim at runtime |
| R-18.16 (behaviour-registry dispatch) | §2.2, §5.7 | `registry.ts` (`behaviourKeys`), `enemies/types.ts` |
| R-18.17–R-18.18 (pool drop, NaN guard) | §2.4 | sim (not content; listed for boundary clarity) |
| R-15.7 (unlocks gate a durable appearance) | §5.19, §5.20 | `equipment/types.ts` (`unlockRequirementId`), `skins/types.ts` |
| R-15.8 (the creature record a skin and an appearance attach to) | §5.19, §5.20 | `equipment/types.ts` (`characterId`), `skins/types.ts` (`attachesTo`) |
| R-2.12, R-18.16 (render never writes sim; content never alters sim state) | §5.19, §5.20, §6.2 | `equipment/types.ts`, `skins/types.ts` — both are presentation-tier collections the sim never reads |
| R-16.8 (content-version fingerprint) | §5.19.5, §5.20.5, §7.1 | `registry.ts` (`contentVersion`) — the new collections move it; the per-record `version` is the stated §4.2 exception |
| R-15.9 (meta stat cap — the rule that forbids stat-bearing cosmetics) | §5.19.3, §5.20.3 | `skins/schema.ts` (`cosmeticOnly: true`), `equipment/schema.ts` (no effect fields) |

**Rules with no home that this section reports rather than invents.** The two new types add **no** `R-*` and claim none (`11` owns no rule IDs). Two rulebook gaps are visible from here and are escalated, not filled: the **durable ownership of an appearance selection** (§5.19.3 — `05` §1.1 / `12` §2) and the **palette-token vocabulary** `paletteId` validates against (§5.20.3 — `09` §10.3). Both are recorded in `## Deferred` as items 28 and 31.

---

## 12. What this document does not own

- **The semantics of an ability's fields.** What `targetStrategy:"lowest_health"` *means* in the sim, how crit is rolled, how a damage packet folds — owned by `03-combat.md` and `04-abilities-upgrades.md`. This document fixes the *name and type* of `targetStrategy`, never its behaviour.
- **Enemy AI.** The behaviour modules' internal logic, the spawn director's algorithm, elite selection procedure — owned by `06-enemies-bosses.md`. This document fixes the *behaviour-module reference shape* and the *data inputs* the director reads (pools, budgets, curves), never the director itself.
- **Map layout and collision generation.** The nav grid, the collider build, the walkability rules, the GLB↔JSON boundary — owned by `07-world-stages.md` (§3, §4). This document fixes the `MapDef` shape and the load-time precondition checks; it does not define what "walkable" means geometrically beyond the AABB containment test.
- **Presentation.** Meshes, materials, VFX, HUD — owned by `09`/`10`. This document fixes the *string keys* (`modelId`, `iconId`, `presentationGlbId`) content uses, never how they resolve.
- **Everything about an object except its record shape.** §5.18 fixes the `ObjectSpec` **field set, types and validation** — that is the wire format, which §1 assigns here. It does **not** own: the GLB authoring contract (units, up-axis, +Z forward, feet-centre pivot, clip names, material/texture/bone caps) → `09` §11.3; the per-**class** triangle/material/bone budgets → `09` §11.3's table, which §5.18 **narrows and never raises**; the **per-object values** (`visualBoundsM`, the placeholder dimensions, `glbPath`, `requiredClips` selections) → `16-object-specs.md` §2–§4, which owns the roster; the intake **procedure** (formats, conversion, the rejection gate) → `09`'s intake section, which `15-roadmap.md` §3.3 records as not yet written (**Deferred item 23**); and collision volumes → `01` R-2.7/R-11.2, cited and checked for equality, never restated.
- **The save format.** `12-save.md` owns how a save is written; this document owns only the contract (§7.2): that ids and `contentVersion` are the interface, and that an unresolvable id is not silently replaced.
- **The sim's runtime state.** Components, pools, per-instance stacks — owned by `02-simulation.md`. This document fixes content definitions only.
- **Tooling and pipeline.** The CI gate is specified here (§8.4) as a *requirement*; its implementation (the script, the runner) is owned by `14-testing.md` and the build config.
- **Lifetime, first and foremost for §5.19/§5.20.** *What is durable and when* is **`05-progression-meta.md` §1.1's** and is not defined here (`AGENTS.md` §1). §5.19 fixes the **shape** of an appearance record and cites `05` for whether an appearance choice is durable at all; §5.20 fixes the **shape** of a skin record. This document does **not** decide that an appearance selection persists, **does not** add a domain to `12-save.md` §2's closed set (D1–D8 as `12` §2 declares it; the closure, not the count, is what this citation relies on), and **does not** define the `ProfileDoc` field that would hold a selection (**Deferred items 28, 30**).
- **The model pipeline and every model reference.** `16-object-specs.md` §2.1 owns `modelId` and the `"TBD"` glyph; `16` §7 owns intake; `09` §11.4/§11.6 owns formats, conversion, the toolchain and the build-time-only rule; `09` §11.1 owns the path convention and `16` §2.3 makes `glbPath` **DERIVED**. §5.20 **names `modelId` and nothing else** — it defines no second model-reference mechanism and no path field (§5.20.2). This is the boundary the owner brief named explicitly.
- **Any equipment/stats/slot system.** §5.19.1 adjudicates that "equipment" as a stat-bearing, slot-based or independently-acquired system is **not** expressed by a new record: it is either the existing `UpgradeDef`/`MetaUpgradeDef` mechanism (§5.4/§5.15) or an init-brief §20.1 scope change with a rulebook gap report. Rarity, drop tables, shops, trading, crafting and monetisation are **nobody's ask** and are not designed here (`AGENTS.md` §5; `08-ui-ux.md:182`).
- **Art direction and palette contents.** `09` §10 owns the visual target, the reserved threat band and the readability-first precedence. §5.20's `paletteId` validates that a **token exists**; it does not define what colours a token may contain, and §5.20.3 does not restate `09` §10.3/§10.4.
- **Skin selection UI, and any cosmetic picker.** Whether a player can change appearance in the hub, and where that affordance lives, is a `08-ui-ux.md` screen decision. This document defines the **data**; it adds no screen, and per `AGENTS.md` §5 no surface ships that the design has not placed.

---

## 13. Class, kit, tree and gear schemas (P4)

**Status:** designed for P4 (`15-roadmap.md` §13), not built. Numbers are `01` §20–§23's; the
records are their definition sites.

### 13.1 New and changed record types

```ts
// content/classes — one record per class (R-20.1)
interface ClassDef {
  id: "archer" | "mage" | "warrior";           // closed set, declared in content/keys
  displayName: string; nameZhHant?: string;
  roleLine: string; roleLineZhHant?: string;    // camp creature panel (08 §16.4); text in 04 §15.4
  healthMult: number; moveSpeedMult: number;    // R-20.2
  statModifiers: readonly StatModifier[];       // R-20.2's pct rows; negative allowed here only
  basicAttackId: AbilityDefId;                  // R-20.6
  dashStyle: "dash" | "blink" | "leap";         // R-21.2, a registry key
  weaponTypes: readonly WeaponType[];           // R-23.3; the first is the default; declared here in B2
  slots: readonly GearSlot[];                   // R-23.1; added by branch B4
  treeId: string;                               // R-22.1; added by branch B5
}

// CharacterDef (§5.1) gains:
classId: ClassDef["id"];                        // R-20.1; startingAbilityId must equal the class basicAttackId

// AbilityDef (§5.2) gains, all optional:
lineCount?: number; lineSpacingM?: number; lineStepS?: number;   // ground_line, R-21.8
buffEntries?: readonly StatModifier[]; buffDurationS?: number;   // self_buff, R-21.9
// StatusApplication gains: contagion?: boolean                  // R-21.10
// UpgradeTrackEntry gains: bounceCountAdd?: number; lineCountAdd?: number   (04 §15.3)

// UpgradeDef (§5.x) gains:
classIds?: readonly ClassDef["id"][];           // R-21.12

// content/skill-trees (R-22.1, 21 §2)
interface SkillTreeDef { id: string; classId: ClassDef["id"]; startNodeId: string; nodes: readonly TreeNode[]; }
interface TreeNode {
  id: string; kind: "start" | "bud" | "bloom" | "heartwood";
  displayName: string; nameZhHant?: string; x: number; y: number;
  links: readonly string[]; entries?: readonly StatModifier[]; heartwoodId?: HeartwoodId;
}

// content/gear (R-23, 20 §2–§4)
interface GearBaseDef { id: string; displayName: string; nameZhHant?: string; slot: GearSlot;
  classId: ClassDef["id"] | null; weaponType?: WeaponType; modelId: string; }
interface AffixDef { id: string; display: string; displayZhHant?: string; stat: UpgradeStatKey;
  element?: Element; slots: readonly GearSlot[]; }
interface MaterialDef { id: "ember_shard" | "aether_core"; displayName: string; nameZhHant?: string; }
```

Every display name and zh-Hant name is fixed by `04` §15.4 (classes, dash styles, skills), `21` §3
(tree) and `20` §2 and §4 (gear). Skill effect sets are presentation records, not content: their
shape is `22-skill-vfx.md` §2.

`UpgradeStatKey` (`content/keys`) appends `basicAttackDamagePct`, `basicAttackSpeedPct`,
`skillCooldownPct`, `areaDamagePct` and `evadeChance` (R-20.4). `DeliveryKind` appends
`ground_line` and `self_buff`; `BehaviorKey` appends `returning`. All appends are at the end of
their unions (`content/keys` is append-only).

### 13.2 Load-time validation added

Each failure names the file, the field and the rule:

- R-20.5's six orderings, per class and Warrior weapon type, strict;
- R-15.8's cap on every class value; `startingAbilityId === basicAttackId`;
- R-21.1's pool minimum per class; every `NewAbility` record carries `classIds`;
- R-21.11's records match their table (the R-19.7 pattern: a test compares record to rule);
- R-22.1 and R-22.6 on every tree; every `heartwoodId` is registered;
- `20` §2's base-item coverage and `20` §4's affix minimum per slot; every affix stat is in R-22.5's
  table.

### 13.3 Versioning

The new collections start at `schemaVersion` `"1.0"`; `CharacterDef`, `AbilityDef` and `UpgradeDef`
gain optional fields only, a minor bump each (§7.1). Every changed record moves `contentVersion`
(R-16.8), so the golden replay hashes are re-recorded in the branch that changes them (`14` §6).

---

## Deferred (needs a decision)

Each item below is a field or type this document had to name because a sibling doc's example or rule required it but the sibling's field table never named it. The fix is a one-line addition to the sibling, after which this document's definition is authoritative and needs no change.

> **Retired items.** Items 5, 7, 8 and 14 are retired tombstones (item numbers are permanent). Each asserted that a sibling doc never declared a field; the sibling does, so acting on them would have created duplicate fields under a second owner, the defect `AGENTS.md` §1 forbids. Items 8 and 14 survive as the corrected items 18 and 19.

1. **`AbilityDef.knockback`, `stunChance`, `chainCount`, `chainRangeM`** — used in `04` §3's worked examples (`bramble_sweep`, `voltaic_arc`) but absent from `04` §2's field tables. **Owner: `04`.** Also `attackIntervalS` vs `fireRateHz` naming must be reconciled (`04` uses `attackIntervalS` in §3.1; this doc follows it). **Still open:** `grep -n 'knockback\|stunChance\|chainCount\|chainRangeM' docs/design/04-abilities-upgrades.md` returns lines 197, 199, 229, 233, 284 — all examples and prose, no field-table row. The claim stands.
2. **`AbilityDef.baseDamagePerTick`** — needed to express `04` §3's `stone_eruption` ground zone, whose damage is per tick, not per cast. **Owner: `04`.** **Still open:** the only occurrence in `04` is line 242, inside the example.
3. **`TriggerEffect` member set** — `04` §7.3 names the type but does not enumerate its members. This document enumerates `dealDamage | applyStatus | grantShield | heal`. **Owner: `04`.** **Still open:** `04:484` references `effect: TriggerEffect` in the union without defining the alias.
4. **`UpgradeEffect.essence`** (a dedicated effect member) — the R-9.11 `fallback_essence` upgrade grants Essence, which the current `04` §7.3 union cannot express without overloading `heal`. **Owner: `04`.** **Still open:** `04:478-486`'s union has no `essence` member, while `04:547,597` name `fallback_essence`.
5. *(Retired. `04` declares `AbilityDef.charges` as a field-table row with the identical default (`1`); no action.)*
6. **`UltimateDef.bossCcImmuneSafe`** — R-5.15 requires an ultimate to declare its boss-CC interaction, but no field expresses it. **Owner: `01`/`04`.** **Still open:** `grep -rn 'bossCcImmuneSafe' docs/design/` returns hits **only in this document** (356, 378, 382), so neither `01` nor `04` declares it.
7. *(Retired. `EnemyDef.eliteTierGate` is not declared by `06` §2.1, the owner of the `EnemyDef` field set, and is not carried here. Elite tier-gating is `06` §6's to declare; if it does, `06` §2.1 gains the field and this document cites it.)*
8. *(Retired and restated as item 18: `06` declares `spawnsHazard?: HazardHook`, so the capability is carried; the live issue is the name/type divergence.)*
9. **`DropTableDef` / `DropEntry`** — `01` §9 and `06` name drop behaviour but never name the *table* type; `dropTableId`/`dropEscalation` fields on enemies/elites/bosses/regions need a target. **Owner: `01`/`06`.** Also decide whether XP/Essence values stay on the enemy record (this document's assumption) or move into the drop table — they are currently duplicated conceptually. **Still open:** `grep -rn 'DropTableDef\|DropEntry' docs/design/01-core-rules.md docs/design/06-enemies-bosses.md` → 0 matches.
10. **`RegionDef.entryProfile.enemyStatScale` / `playerLevelTarget`** — R-15.6 requires per-region scaling; `07` §2 names the region fields but not the scaling sub-object. **Owner: `07`.** **Still open:** `grep -n 'enemyStatScale\|playerLevelTarget\|entryProfile' docs/design/07-world-stages.md` → 0 matches.
11. **`WaveSet.hordeBudgetCurve`** — `06` §7/§8 specifies a per-wave budget curve but does not name where it lives (region, set, or wave). This document puts it on the `WaveSet`. **Owner: `06`.** **Still open:** `grep -n 'hordeBudget\|budgetCurve' docs/design/06-enemies-bosses.md` → 0 matches.
12. **`HazardDef.affects == "enemy"` with a `statusApplied`** — the schema cannot currently express a hazard that debuffs enemies; either drop the combination from the MVP or add an enemy-status application path (a sim capability, not just a schema field). **Owner: `06`/`07`.** **Still open.**
13. **`StatusDef.cleanseable`** — R-8's cleanse rules exist but the per-status flag is unnamed; confirm which statuses are uncleansable. **Owner: `01`/`03`.** **Still open:** `01` R-8.10 (`01:370`) states the cleanse rules in prose; `grep -rn 'cleanseable' docs/design/01-core-rules.md docs/design/03-combat.md` → 0 matches, so no per-status flag is declared there.
14. *(Retired and restated as item 19: `07` §2's interfaces are the design shape and this document is the validation authority; the live issue is that the two records are structurally incompatible.)*
15. **`schemaVersion` string format** — whether content collections carry a `major.minor` (this document's assumption) or a semantic string shared with the save version. **Owner: `11`/`12`** — a joint decision with `12-save.md`.
16. **True code-free authoring format (JSON/JSON5 + generated types)** — deliberately out of MVP scope (init brief §20); recorded so the expansion path is known. **Owner: `15-roadmap`.**
17. **Content migration table** — specified (§7.4) but shipped empty; the first real entry is a future decision. **Owner: `12-save`/`15-roadmap`.**
18. **`BossMoveDef` hazard field: name and type reconciliation** (restates retired item 8). This document declares `spawnsHazardId?: HazardId | null` (§5.10); `06:657` declares `spawnsHazard?: HazardHook`. Both carry the capability, so this is **not** an absence — it is one concept under two names and two types, which is the duplicate-definition defect `AGENTS.md` §1 forbids. `HazardHook` and `HazardId` are not interchangeable: this document itself uses `HazardHook` for `WaveDef.hazardHooks` (§5.12), where the hook carries activation timing, whereas a boss move's drop is a plain hazard reference. **Decision needed:** whether `06` adopts `spawnsHazardId: HazardId` (this document's form) or this document adopts `spawnsHazard: HazardHook`. **Owner: `06`** — with `11` conforming in one pass, per §1. **Still open.**
19. **`MapDef.portalAnchors`: two structurally incompatible records** (restates retired item 14). `07:84` declares `portalAnchors: Vec3[];` — a flat position list with **no `targetRegionId` field at all** — while §5.17 here declares an object array carrying `id`, `position` and `targetRegionId`. This is not a formatting difference: `07`'s form cannot express which region a portal leads to, which is the portal's entire gameplay function (`R-13.4`). One shape must win. **Decision needed:** confirm whether the flat `Vec3[]` is `07`'s *design* sketch (in which case this document's richer record is the validation authority and `07` is corrected to reference it) or whether `07` deliberately keeps the anchor minimal and the target lives elsewhere. **Owner: `07`.** **Still open.**
20. **`EvolutionDef.creditsRefundedLevels` has no rule**. This document declares the field (§5.5) and `04` is silent on it — `04` does not contradict it, but neither does it own it, and no `R-*` governs how many levels are returned to the pool on evolve. The `04` worker explicitly flagged this rather than assuming a rule. **Decision needed:** either `01` adds a rule and `04` adopts the field, or the field is dropped and the MVP evolves with no level refund. **Owner: `01`/`04`.** **Still open — escalated, not invented here.**
21. **`EvolutionDef.recipe.outputAbilityDefId` resolves to nothing**. The MVP evolution's output id `inferno_maelstrom` appears in several documents **only as a reference** — no document defines it as an `AbilityDef` record. §5.5's `Must resolve` therefore cannot be satisfied, so the single MVP-required evolution does not load. `04` §9.6 raises the same gap and states the two candidate resolutions: (a) author `inferno_maelstrom` as a real evolution-exclusive `AbilityDef` in `content/abilities/`, or (b) declare the output a synthetic instance built from the ingredient's base def plus `overrides`, which then requires a stated default for every field the overrides omit. **This document does not choose** — `AGENTS.md` §8: silence is an amendment to the owner, not a licence for the consumer. **Owner: `01`/`04` (decision), `11` (conform).** **Still open — blocks MVP content authoring.**

22. **`ObjectSpec.visualBoundsM`'s *height* has no owning rule**. `16` §2.3 makes `visualBoundsM` **`16`'s own value**, and `16` §3.1 records the asymmetry — lateral bounds are hard (`mesh ≥ 2 × capsule radius`, `09` §3.4, `16` IV-10), height is a **recorded number** with a stated 5–15 % mesh-shorter-than-capsule expectation. `16` D-1 proposes `OBJ_MESH_HEIGHT_FRAC_DEFAULT = 0.9` as *new (this document)* with "no rulebook ID". **Decision needed:** does that fraction become an `01` rule, or stay a presentation tunable in `16`? §5.18.4 treats it as **warning-class only**, so no legal object fails load over an art tolerance. **Owner: `16` (with `01` if it becomes a rule).** **Still open — recorded, not ruled here.**
23. **`09`'s §11 cross-references are stale — verified, eight of them**. The intake/conversion subsections `09` §11.3 depends on were collapsed and the surviving headings renumbered (`§11.7` Texture compression, `§11.8` Loading, `§11.9` Fallback, `§11.10` Placeholder), but the **titles** and the in-text **citations** were not moved with them. Reproduce: `sed -n '572p' docs/design/09-presentation.md` cites "*the build-time conversion step in §11.4 … §11.4 and §11.5*" (now Texture compression; §11.5 does not exist); `sed -n '574p'` cites "§11.7" for the GLB-only rule (now Texture compression); `sed -n '23p'`, `'567p'`, `'630p'` cite "§11.6" for the fallback (absent; it is §11.9); `sed -n '631p'` cites "§11.7" for the placeholder label (it is §11.10). **`16` carries the same stale pointer** — `16:5` cites "§11.7 (placeholder strategy)" — and `16` D-7 cites a "`09` §11.4.4" that does not exist. **Consequence for content:** an `ObjectSpec` author following `09` §11.3's pointer to "the conversion step in §11.4" lands in a texture section, and the intake procedure `15-roadmap.md` §3.3 promises exists in **no** section. §5.18 therefore cites `09` by **title**, not by number, so `11` does not inherit the same rot. **Decision needed:** `09` renumbers its §11 subsections to match its own citations, or restores the missing intake/conversion sections and updates all eight pointers. **Owner: `09`.** *Not fixed here — `09` is not this document's to edit (`AGENTS.md` §1, §2).* **Still open.**
24. **`ClipName` is a duplicate type with no rule binding it to `09` §11.3 — and it now exists three times**. §5.18.2 declares the union so the validator can reject `"walk"` at compile time; `16` §2.2 declares the **same union a second time**; `09` §11.3's table is the original prose. Nothing fails if `09` adds a clip and two of the three stale — the "two definitions of one artifact" defect `AGENTS.md` §1 forbids, in miniature. **Decision needed:** `09` §11.3 gains a machine-readable clip-name list that `11` and `16` import at build time (preferred — one definition), **or** `11`'s CI content gate (§8.4) asserts all three agree by parsing `09` §11.3. **Owner: `09`/`11`/`16` joint** — same shape as item 15. **Still open.**
25. **The `modelId` join: `16`'s record has no key that §5.1/§5.7/§5.9 can be reached by**. `16` §2.1 declares `objectId` as "THE key" and states that for a content object it **equals** the content id (`BossDef.id`, `EnemyDef.id`, …). But §5.1/§5.7/§5.9 carry **`modelId`** (`mdl_rootbound`, `mdl_husk`, `mdl_emberling`) — those records have no `BossDef.id`-shaped presentation key, and `16` §4's own roster *names its objects by `modelId`*. As written, an `ObjectSpec` **cannot be joined from any field content has**, so §5.18.4's whole-set "every `modelId` resolves" check has nothing to resolve against. Two resolutions, and this document **does not choose** (`AGENTS.md` §8): **(a)** `16` adds `modelId: string` to its record (this section's form) — explicit join, `objectId` stays the content id; or **(b)** `16` rules that a content object's `objectId` **is** its `modelId`, so §5.1/§5.7/§5.9's string resolves directly and this section drops the field. **(b) is the smaller change and probably `16`'s intent**, but it must be *stated*, because under (b) `objectId` stops being the content id for content objects. Complicated by `16` D-9/D-10/D-16/D-17: almost no MVP `modelId` is authored yet, so either way **`11` §5.1/§5.7/§5.9 must first supply the strings**. This is the **companion** of `16`'s D-5/D-6 (who owns the record, and whether it is registry data): D-5/D-6 answer *where it lives*, item 25 answers *how it is reached*. **Owner: `16` (ruling) + `11` §5.1/§5.7/§5.9 (the values).** **Still open — the join is the one thing that makes this record reachable at all.**
26. **The `source` import manifest may be redundant with `16` §7.3's converter**. The owner asked for "declared source scale/axis/pivot overrides (the import manifest)", and §5.18.2 provides `source.{format, sourceUpAxis, sourceUnitScale, overrides}` — but `16` §7.3's steps **C1–C6 derive** up-axis, unit scale, forward and pivot from the file and bake them, and `16` D-7 defers only the *toolchain* choice. If a per-object declaration is not wanted, this field should be **dropped rather than duplicated** — a second statement of the source frame is the same class of defect as item 18. **Decision needed:** does the record carry a per-object import manifest, or does the converter own it entirely (with the per-file clip map `16` §7.3 says is required and explicitly non-mechanical)? **Owner: `16`/`09`.** **Still open — flagged because `11` should not own a field `16`'s pipeline makes unnecessary.**
27. **`guardian_verdant` vs `guardian_rootbeast` — a name discrepancy `16` D-16 escalated and this section reproduces**. §5.9's worked example is `guardian_verdant` / "The Rootbound" with `modelId: "mdl_rootbound"` (`11:838-840`), while `01` R-11.2, `06` §2.3 and `09` §3.1/§11.1 all use `guardian_rootbeast` / "Briar Duke" (`16` D-16). `16` §4.4 uses `guardian_rootbeast` because **three documents agree** and the fourth is an example. **Decision needed:** rename §5.9's example to `guardian_rootbeast`, or record `guardian_verdant` as a second, distinct boss — in which case `01` R-11.2 needs a capsule row for it. §5.18.3's worked example follows `16` §4.4. **Owner: `11` §5.9** (this document), **with `01` if a second boss is real.** **Still open.**

28. **The run-scoped / durable "equipment" question — and whether a durable owned-appearance domain exists at all**. The owner instruction asked for *"two diff types of equipment/level/skill, one only in game and the other one will keep in the users charactor and account"*. §5.19.1 adjudicates that the run-scoped/durable split **already exists** (`05` §1.1) under the names the rulebook gave it — `UpgradeDef`/`AbilityDef` in-run, `MetaUpgradeDef`/`UnlockDef` durable — and that a stat-bearing `EquipmentDef` would be a reskinned `UpgradeDef` (the duplicate-definition defect `AGENTS.md` §1 forbids). §5.19.2 therefore adds **`EquipmentAppearanceDef`, an appearance-only record**. **Three things are escalated, not decided here:** **(a)** whether a **durable owned-appearance set** is admitted to `05` §1.1's durable column and `12` §2's closed domain set (`12` §2 declares *"Exactly the durable set … Nothing else"* and lists D1–D8; admitting a further set is `12`'s edit, not this document's); **(b)** whether the owner's "equipment" meant something **beyond** appearance — i.e. **slot-based, independently-acquired gear** — in which case the next step is an **init-brief §20.1 amendment** admitting loot/inventory to the MVP (`08-ui-ux.md:182` currently says *"No account or 'store' affordance"*, and init brief §20.1's Progression list contains no loot), plus a **rulebook gap report** because no `R-*` governs equipment slots and **`11` owns no rule IDs and must not mint one**; and **(c)** whether a durable appearance may carry stats — which would be a **rulebook change against R-15.9** (`META_STAT_MULT_CAP = 1.25` has no term for it), requiring the owner's approval per `AGENTS.md` §4, not a schema field. **Owner: the owner (b/c) via the coordinator; `05` §1.1 + `12` §2 (a).** **Still open — §5.19 designs no equipment record, and this item records why that is the finding rather than a gap.**

29. **Are `equipment/` and `skins/` registry members at all?** §6.1 adds both as ordinary `ReadonlyMap` entries, on the stated ground that `16` D-6's objection — a runtime table would be *"a second source of truth for `glbPath`"* — **does not transfer**, because neither new record carries a `glbPath` and each reaches a model only through `modelId` (§6.2). That reasoning is this document's; the **ruling** is not, because D-6 is a `16`/owner decision about whether presentation-tier tables live in the registry or in build-time document data. **Decision needed:** if D-6's posture is extended to all presentation-tier records, `equipment`/`skins` leave the registry and their whole-set checks move from §6.3 phase 4 to the **CI content gate (§8.4)**. The record shapes, types and §8 error classes are unchanged either way — only the phase moves, exactly as §6.2 states for `objects`. **Owner: `16`/the owner.** **Still open.**

30. **Skin/appearance *selection* state has no owning domain**. §5.19.2 defines the **catalogue** of appearances; which appearance a given profile has selected **per creature** is runtime/profile state, deliberately kept off the content record (`11.4.8` — content is frozen; per-instance state never lives on it). No document currently owns that field: `12-save.md` §5.1's `ProfileDoc` has no appearance or cosmetic member, and `12` §2's domain list is closed. **Decision needed:** either `12` adds a selection field (inside D3 `unlocks`, or a new domain) and states when it is written, or the MVP ships **no player-selectable skin at all** and the whole of §5.19/§5.20 is catalogue data with **no consumer** — which would make it the "unused capability" `AGENTS.md` §5 rejects, and would mean **§5.20 should not ship in the MVP**. **This item is load-bearing for whether §5.19/§5.20 are justified at all**, and it is stated plainly rather than buried. **Owner: `12` (with `08` for the affordance, `15-roadmap` for the phase).** **Still open.**

31. **`paletteId` has no machine-readable vocabulary to validate against**. §5.20 declares `paletteId: string` and §5.20.5 requires it to name a `09` §10.3 palette token, but `09` §10.3's palette is **prose** — there is no list a validator can read, so the check is either unimplementable or becomes a hand-maintained duplicate. This is the **same defect class as Deferred item 24** (`ClipName` declared three times with no binding rule). **Decision needed:** `09` §10 publishes a machine-readable palette-token list that `11` imports at build time (preferred — one definition), **or** this document drops `paletteId` to a free string and `09` §10.4's readability check moves entirely to asset intake. Note the second option loses a real guarantee: `09` §10.3's reserved threat band is the rule a cosmetic most plausibly breaks. **Owner: `09`/`11` joint** — same shape as items 15 and 24. **Still open.**

32. **Type name vs directory name: should `CharacterDef`/`CharacterId` be renamed `CreatureDef`/`CreatureId`?** §5.1.1 fixes the **directory** to `creatures/` (conforming to `10`:70/`10`:115, the module-map owner per `AGENTS.md` §1) while deliberately **keeping the type name `CharacterDef`**, on the ground that a directory and a type are different artifacts with different owners — `10` owns the directory, this document owns the type declaration — and that they already differ elsewhere (`content/enemies/` holds `EnemyDef`, `content/elites/` holds `EliteDef`). R-15.8 names the *record* a "creature record" but names **no type**, so the rulebook does not compel the rename. **The reason this is escalated rather than done:** `CharacterDef`/`CharacterId`/`CharacterDefId` are cited **by name in six other documents** — `04` (`04:848`, `04:908`, `04:1176`), `05` (`05:972`, `05:1003`, `05:1037`, `05:1205`, `05:1217`), `12` (`12` §3.3.1, §3.3.3, §5.1 and §5.4 — cited by section; `12`'s line numbers shifted when it grew this session), `16` (`16:5`, `16:77`, `16:134`, `16:260`, `16:268`, `16:272`) — none of which this document may edit. A rename is therefore a **six-document coordinated change**, i.e. **different blast radius from the directory fix**, and doing it in `11` alone would leave the other six stale — the exact consumer/owner divergence `AGENTS.md` §1 exists to prevent. **Decision needed:** keep the historic type name (this document's recommendation — the concept is a creature, the type keeps its name), or authorise the coordinated rename across all six documents in one pass. **Owner: the owner, via the coordinator.** **Still open — `11` conforms on the directory and does not rename the type.**
33. **Does `10`'s module map need to record that a creature directory may contain abilities?** §5.1.1's `creatures/data/<id>/abilities/` places creature-exclusive `AbilityDef` records *beneath* `content/creatures/`, while `10`:115 lists `content/abilities/` as the ability home. **These do not contradict:** the nested files are an *addition beneath an already-declared directory*, and `content/abilities/` **remains** the shared pool (§5.1.2) — so no `10` amendment is *required*, and none was made. The open question is narrower: `10`'s tree is described as "the definitive directory tree … every module named in a sibling doc's traceability table appears here **exactly once**", so an ability living under `creatures/` is a path `10`'s tree does not currently show. **Decision needed:** `10` adds one clarifying line to its `content/creatures/` entry (e.g. *"creature records + each creature's exclusive abilities/passive/ultimate/evolutions"*), or `10` rules the nested kit out and every ability stays top-level. **Owner: `10`** (`AGENTS.md` §1 — this document does not edit it). **Still open — recorded as a hand-off, not fixed here.**
34. **Should the collection be a build-time directory scan instead of a static array?** §5.1.4 states honestly that adding a creature requires **one new directory plus one line in `creatures/data/index.ts`**, because §3.2's collection is a **static array** and the build has no directory-scanning step. The owner's phrasing — *"adding a 4th creature is one directory, zero edits elsewhere"* — is therefore satisfied for **systems and other content**, but **not literally for the build**: the index line is an edit to an existing file. A literally zero-edit addition requires a build-time scan (e.g. Vite `import.meta.glob`) to replace the static array. **Decision needed:** keep the static array (deterministic, explicit, tree-shakeable — and the same one line every content kind already needs, `10` §7.1 step 2 / §7.2 step 2), or adopt a build-time scan and state its determinism story, since `11.2.5` forbids content that was not validated and `AGENTS.md` §4 forbids iteration-order dependence — a scan's order must be sorted, which §6.4 already does after collection. **This is a build-mechanism decision, owned by `10`**, not a schema decision owned here, which is why it is escalated rather than adopted. **Owner: `10`.** **Still open — flagged because the difference between "one directory + one line" and "one directory, zero edits" is exactly the kind of claim that must not be overstated.**

35. **The shipped `EliteDef` carries two fields `06` §6.1 does not declare, and types its id differently**. `src/content/enemies/elites/types.ts:41-96` is the implementation of `06` §6.1's record and follows that field set for seven of its nine fields, but diverges three ways: **(a)** it adds `readonly tier: EnemyTier` (*"the `R-9.1` tier row this elite scores against; `"elite"` for both MVP elites"*), which `06` §6.1 does not declare and which duplicates the tier a promoted elite inherits from its base archetype; **(b)** it names the freeze field `freezeImmunityS: number` (**required**) where `06:386` declares `freezeImmunitySOverride?: number` (**optional**, a `= FREEZE_IMMUNITY_ELITE_S` override); **(c)** it types the id `readonly id: EnemyDefId` where `06:380` declares `id: EliteDefId` — and `EliteDefId` is declared **nowhere in `src/`** (`grep -rn 'type EliteDefId' src/` → 0 matches), because `10` §8's R11 row leaves it to the elite kind. This is **not** a §5.8a defect and `11` does not paper over it: §5.8a now cites `06` §6.1, so the divergence is between the **owner and the code**, which `11` may not resolve by inventing a field. **Decision needed:** either `06` §6.1 is amended to declare `tier` and to make the freeze field required (with `EliteDefId` published as a real branded id in `src/core/ids`), or the implementation drops `tier`, restores the optional override name, and adopts whatever id type `10`/`06` settle on. **Owner: `06`** (shape) with `10`/the implementer (the id type and the code change). **Still open.**

<!-- END-OF-DOCUMENT -->
