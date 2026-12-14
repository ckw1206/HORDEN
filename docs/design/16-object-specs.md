# 16 — Object specs (per-object records for models, placeholders and asset intake)

**Status:** authoritative for the **per-object asset spec**. §12 (procedural recipes) describes what is built; §2–§8 are the intake contract for a future GLB, which is not built. Each record here is a planning target and an intake gate, not a runtime value.
**Owner layer(s):** none at runtime. This document is an **authoring contract** spanning L4 `render` (`render/models` builds and draws each object's procedural recipe, §12), a future L3 `services/assets` loader (not built), and the art/production pipeline outside the codebase. It declares no module and writes no sim state.
**Depends on:** `DESIGN-CHARTER.md` §2.1 (metres, Y-up, `1/60 s`), §2.3 (the layer model), §3 (house style — numbers cited, never restated); `AGENTS.md` §1 (one owner per shared artifact), §5 (no fake functionality), §8 (when the design is silent); `01-core-rules.md` R-2.7 (collision volumes), R-9.2 (orb radius), R-11.2 (the per-archetype capsule table), R-11.10, R-11.18, R-11.20, R-5.16, R-12.10; `09-presentation.md` §3 (per-entity-class strategy), §11.1 (folder layout), §11.3 (**the GLB contract and its per-class triangle/material/bone budget table — cited, never restated**), §11.4–§11.6 (the import pipeline: formats, conversion, validation, manifest), §11.8 (loading), §11.9 (failure fallback), §11.10 (placeholder strategy), §13 (its own "does not own" list); `11-content-schemas.md` §5.1 (`CharacterDef.modelId`), §5.7 (`EnemyDef.modelId`), §5.8/§5.8a (elite records), §5.9 (`BossDef.modelId`), §5.2 (`SummonDef`); `06-enemies-bosses.md` §2.3 (the MVP enemy roster table), §11 (MVP encounter list); `07-world-stages.md` §2.2 (`portalAnchors`), §5.6 (per-region prop counts), §9 (portal); `13-performance.md` §7.2 (the frame triangle ceiling), §7.4 (instancing threshold), §3 (caps); `15-roadmap.md` (phase gates).
**Rule IDs owned:** **none.** This document introduces no rulebook number and no new numeric rule. Every metre value below is either **read off `01` R-2.7 / R-11.2** (and cited), or is a **new presentation tunable prefixed `OBJ_`**, marked *new (this document)* and listed in the Deferred section. It restates no `13` number and no `09` §11.3 contract line; it **keys against them**.

---

## 1. Purpose and ownership

### 1.1 The gap this document closes

`09` §11.3 fixes the **contract** every GLB obeys: units, up axis, forward axis, pivot, scale, clip names, materials, textures, bone caps. `09` §11.3 also fixes **per-class** triangle budgets; `09` §11.4–§11.6 fix the **import pipeline** (accepted formats, the build-time conversion, intake validation, the per-asset manifest); `01` R-2.7 / R-11.2 fix **per-archetype** collision capsules; `09` §11.1 fixes the **folder** convention; and `11` §5 fixes the **string keys** (`modelId`) that content carries.

What did not exist — and still does not — is a **per-object record**: one authoritative place that says, for *this concrete object*, its class, its real size in metres, its tri/material/bone budgets, its required animation clips, its collision volume, its pivot, its placeholder primitive, and the GLB path it resolves to.

All of those are **class-level or file-level**. None of them names a concrete object. The three failures that gap causes:

- **"Swap the model later" is guesswork.** A modeller handed "make a Gloomimp" has no stated size, so the mesh is authored at whatever feels right and the capsule and the silhouette disagree.
- **The placeholder's size is invented per implementer.** `09` §11.10 says "greybox primitives … a distinct colour per archetype" and `09` §11.9 says "a capsule for a unit … sized to the entity's `R-2.7` collision shape", but §11.9 is the **failure** path and §11.10 is the **MVP** path; neither enumerates *which* primitive at *which* dimensions for *which* object. Two implementers build two different greyboxes and the game's readability changes between them.
- **An asset can pass intake for the wrong object.** `09` §11.5 validates a file against its *declared class*. Nothing in `09` knows the roster, so nothing there can reject a file whose `assetId` is not an object the game has, or whose declared class disagrees with the roster's. §7.4's IV-1…IV-15 are that gate, and IV-14/IV-15 are its two roster-dependent checks.

### 1.2 What this document owns, and what it only cites

**Owned here (the only things that are this document's to define):**

| Owned | Where |
|---|---|
| The **object spec record** — the field set every object has | §2 |
| The **per-object values**: `placeholderPrimitive`, `placeholderDimensions`, `visualBoundsM`, `collisionShape` **as bound to a concrete object** | §3, §4 |
| The **MVP roster** — which objects exist and their ids | §4 |
| The **placeholder build sheet** | §5 |
| The **swap contract** — the mechanical replacement procedure | §6 |
| The **per-object join into that pipeline** — IV-1…IV-15, and the two fields a swap updates | §7 |
| The `OBJ_*` tunables this document introduces | Deferred |

**Cited, never restated (looking up the ID is the reader's job):**

| Consumed by citation | Owner |
|---|---|
| The GLB authoring contract — units, up axis, +Z forward, feet-centre pivot, uniform scale 1.0, fixed clip names, material caps, texture caps, bone caps | `09` §11.3 |
| Per-**class** triangle budgets (LOD0/LOD1) | `09` §11.3's budget table |
| The per-entity-class rendering strategy and instancing choice | `09` §3 |
| The folder layout for `public/assets/models/**` | `09` §11.1 |
| The import pipeline — accepted source formats, the build-time conversion, intake validation and its error taxonomy, the per-asset manifest, the toolchain | `09` §11.4–§11.6 |
| Failure fallback (a failed load substitutes a primitive) | `09` §11.9 |
| Placeholder strategy (greybox primitives are a legitimate shipped state) | `09` §11.10 |
| Collision volumes — `PLAYER_CAPSULE_RADIUS_M`/`_HEIGHT_M`, per-archetype enemy capsules, `PROJECTILE_PROBE_RADIUS_M`, `ORB_RADIUS_M` | `01` R-2.7, R-11.2, R-9.2 |
| The frame triangle ceiling and draw-call ceiling | `13` §7.2, §7.1 |
| The `modelId` string keys content carries | `11` §5.1 / §5.7 / §5.9 |

**The rule this document follows, in one line:** a value that has an owning document is *cited*; a value that has no owner is *introduced here with a name*, marked new, and listed in Deferred. Where a field below is a restatement of `09` §11.3, the record says so and the reader is sent to §11.3 rather than to this table — that is what stops the two from drifting.

### 1.3 Ownership recommendation (flagged, not actioned)

**Recommendation: the object spec record is owned by `09-presentation.md`, not by this document, and this document is its frozen MVP instance.**

Why, under `AGENTS.md` §1 (shared artifacts): the record is a shared artifact consumed by `11` (which names the key), `09` (which resolves it) and the intake gate (which enforces it). §1 says a shared artifact has exactly one owner declared where it lives, and that "when two documents disagree about a shared artifact, the owner wins and the consumers conform".

The cleanest arrangement is that `09` §11.3 gains a short **§11.3a "the object spec record"** declaring the field set, and this document owns the **roster and the values**. That keeps the *contract* (a schema, which `09` already owns) separate from the *content* (one row per object, which is data).

**This document does not make that edit** — `09` is not mine to widen, and per `AGENTS.md` §5 a design-doc amendment goes to the owning doc's author in the change that needs it. Until the owner rules, this document is the **de facto** definition site, and §2.3 records plainly which fields would move to `09` if the recommendation is accepted. Flagged in Deferred.

---
## 2. The object spec record

### 2.1 The record

One record per concrete object. This is the `types.ts` of an `objectSpecs/` table (the same shape convention `11` §3.2 uses); the roster in §4 is its `data/`.

```ts
interface ObjectSpec {
  // --- identity -----------------------------------------------------------
  objectId: string;              // THE key. Equals the content id the record belongs to:
                                 //   a CharacterDef.id, EnemyDef.id, EliteDef.id, BossDef.id,
                                 //   or the presentation key a non-content object is known by.
  modelId: string | "TBD";       // THE JOIN into content — added after 11 §5.18 found the gap.
                                 //   §5.1/§5.7/§5.9 carry ONLY this key; they have no
                                 //   objectId-shaped field. Without it an ObjectSpec is
                                 //   unreachable from any content record, and §4's own roster
                                 //   already carried the column. `objectId` names the object;
                                 //   `modelId` is what content says. "TBD" is legal for
                                 //   `status: placeholder`, a hard intake failure for `final`.
  displayName: string;           // original IP (AGENTS §5); matches 11 §5's displayName where one exists
  class: ObjectClass;            // see §2.2 — the budget/strategy class, NOT the content tier
  contentKind: ContentKindRef;   // where the objectId comes from (see §2.2)

  // --- geometry (OWNED HERE) ---------------------------------------------
  visualBoundsM: {               // the mesh's authored extent at scale 1.0, metres
    width: number;               //   X extent at the widest point
    depth: number;               //   Z extent
    height: number;              //   Y extent from the pivot (feet centre) upward
  };
  collisionShape: CollisionShape;   // the gameplay volume, by CITATION — see §2.3
  boundsMarginRule: "mesh_at_least_collider";  // 09 §3.4, carried here as a checked invariant
  pivot: "feet_centre";          // CONSTANT — 09 §11.3. Present so intake can assert it.
  forwardAxis: "+Z";             // CONSTANT — 09 §11.3. Present so intake can assert it.

  // --- budget (DERIVED from 09 §11.3 unless overridden) -------------------
  lod0TriBudget: number;         // DERIVED: 09 §11.3's row for this.class
  lod1TriBudget: number | null;  // DERIVED: null where 09 §11.3 grants no LOD
  materialBudget: number;        // DERIVED: 09 §11.3 (≤2 enemy/projectile, ≤4 boss)
  boneBudget: number;            // DERIVED: 09 §11.3 (≤40 enemy, ≤80 boss/player); 0 = unskinned
  requiredClips: ClipName[];     // DERIVED from the class: 09 §11.3's fixed clip set

  // --- placeholder (OWNED HERE) ------------------------------------------
  placeholderPrimitive: PlaceholderPrimitive;
  placeholderDimensions: {       // EXACT numbers — a builder needs no further decision
    radiusM: number | null;      //   capsule/cylinder/sphere radius, or null
    heightM: number | null;      //   capsule/cylinder total height, or null
    boxM: { x: number; y: number; z: number } | null;  // box/quad extents, or null
  };
  placeholderTint: string;       // a region-palette / debug token (§5.2)

  // --- resolution (DERIVED from the id by 09 §11.1's convention) ----------
  glbPath: string;               // public/assets/models/<folder>/<objectId>.glb

  // --- state (OWNED HERE) -------------------------------------------------
  status: "placeholder" | "in-progress" | "final";
  notes: string;                 // free text; "TBD — needs a decision" is legal and expected
}
```

### 2.2 The two enums

```ts
type ObjectClass =
  | "player" | "basic_enemy" | "tank_enemy" | "ranged_enemy" | "explosive_enemy"
  | "elite" | "boss" | "summon" | "projectile" | "orb" | "prop" | "portal";

type ContentKindRef =
  | { kind: "character";  id: CharacterDefId }   // 11 §5.1
  | { kind: "enemy";      id: EnemyDefId }       // 11 §5.7
  | { kind: "elite";      id: EliteDefId }       // 11 §5.8a
  | { kind: "boss";       id: BossDefId }        // 11 §5.9
  | { kind: "summon";     id: EnemyDefId }       // 11 §5.2 SummonDef.summonEnemyDefId — an EnemyDef
  | { kind: "presentation"; id: string };        // no content record owns it (props, portal, orbs)

type ClipName =
  | "idle" | "move" | "attack" | "cast" | "hit" | "death"
  | "windup" | "active" | "recovery" | "phase_break";

type PlaceholderPrimitive = "capsule" | "box" | "sphere" | "cylinder" | "quad" | "cone";

type CollisionShape =
  | { kind: "capsule"; radiusM: number; heightM: number; ruleId: string }  // 01 R-2.7
  | { kind: "sphere";  radiusM: number; ruleId: string }                    // 01 R-2.7
  | { kind: "aabb";    boxM: { x: number; y: number; z: number }; ruleId: string }; // 01 R-2.7
```

Two notes that matter:

- **`class` is not `tier`.** `11` §5.7's `EnemyDef.tier` is the economy/behaviour tier (`R-9.1`); `class` is the **budget-and-strategy** class from `09` §3.1 / §11.3. They usually agree but not always — an elite is `tier: "elite"` *and* `class: "elite"` (its own budget row, because `09` §3.1 requires elites be their own mesh-kind and not a scaled basic), while a summon is `class: "summon"` but instantiates an `EnemyDef`.
- **`ruleId` is mandatory on every `collisionShape`.** This is the mechanism that stops a dimension drifting: the number cannot be typed here without naming the rule it came from. A `collisionShape` with `ruleId: "TBD"` is a record that must not ship. **Every §4 roster row populates it** — the `collisionShape` column prints the rule id in backticks after the kind token, and the value is mechanical: `R-2.7` for the player, projectiles, orbs, props and the portal; `R-11.2` for every enemy, elite and boss (whose capsule is the archetype's own row). The `ruleId` is a **derived** field like every other citation in §2.3 — it names the owner of the number, and §4 never prints the number itself.

### 2.3 Derived versus owned — and why the split is where it is

| Field | Source | If it changes, who fixes it |
|---|---|---|
| `pivot`, `forwardAxis` | `09` §11.3 | `09` — this doc's records are constants that only *assert* it |
| `lod0TriBudget`, `lod1TriBudget` | `09` §11.3's per-class table | `09` — a record never carries a different number for the same class |
| `materialBudget`, `boneBudget` | `09` §11.3 | `09` |
| `requiredClips` | `09` §11.3's fixed clip set, selected by whether the object is a boss | `09` |
| `glbPath` | derived from `objectId` by `09` §11.1's convention — no mapping table | `09` §11.1 |
| `collisionShape` **and its `ruleId`** | `01` R-2.7 / R-11.2 / R-9.2 | `01` — this doc binds a rule ID to an object, never a value |
| `visualBoundsM` | **this document** | here |
| `placeholderPrimitive`, `placeholderDimensions`, `placeholderTint` | **this document** | here |
| `status`, `notes` | **this document** | here |

**The drift guard, stated once:** a record in §4 may not print a number in the *derived* column. If a reader wants to know the Gloomimp's LOD0 tris, the answer is "`09` §11.3's Basic enemy row", and §4 points there. The roster prints only the `class` token, which is the join key into `09`'s table. That is the whole no-drift mechanism, and it is checkable by eye in one pass.

### 2.4 Where the record physically lives

**Recommendation (flagged, not actioned; see §1.3 and Deferred):** this table lives as **data in this document** for the MVP, not as a runtime file. It is an authoring/intake artifact — the sim never reads it, and `render` resolves a `modelId` to a path by `09` §11.1's naming convention rather than by a lookup.

If intake validation (`09` §11.5, extended by §7.4's IV-1…IV-15) is automated in CI, the smallest implementation that stays inside `AGENTS.md` §3 is a **build-time** JSON file derived from §4 plus a schema check — an L1 `content`-layer concern at most, never an L4 runtime read. A runtime registry entry for this table would be a second source of truth for `glbPath` and is not recommended.

---

## 3. Solid-object dimensions — the actual value

### 3.1 The authority rule (read this before any number below)

**The collision volume is authoritative for gameplay. The visual mesh must fit it. It is never the reverse.**

This is not a new rule; it is `09` §3.4's render-side invariant and `01` R-2.7's division of labour, stated here in the direction an artist needs:

- **`01` R-2.7 / R-11.2 own every collision dimension.** A capsule is `(radius, height)` in metres. The sim moves, collides and resolves damage against that capsule, and **nothing** it does reads a mesh (`09` §1: rendering is a pure consumer).
- **`visualBoundsM` is authored *to* the capsule**, and must satisfy `boundsMarginRule`: the visible silhouette is **at least as large as** the collider on every axis, so a player is never hit by something that looked smaller than it was. A mesh may overhang (a limb, a crest, a weapon) but may never tuck inside.
- **`y = 0` is the ground.** Because the pivot is the feet centre (`09` §11.3), `visualBoundsM.height` is the mesh's upward extent from the ground contact point, and it is the number an artist checks against the capsule height.

**A height discrepancy is a real, common authoring error and it is not symmetric.** `01` R-11.2's capsule `height` is the capsule's **total** height (the `PLAYER_CAPSULE_HEIGHT_M` column in `01` §17 is the same quantity, and it is a full standing height, not a half-extent). The visual mesh for a humanoid is typically 5–15 % **shorter** than its capsule, because the capsule is an abstraction that includes head clearance above a creature's actual cranium. This document therefore records `visualBoundsM.height` as the mesh target and does **not** demand equality — it demands `mesh ≥ collider` **laterally**, and records the observed mesh height so a modeller has a real number rather than "make it humanoid".

### 3.2 Per-class defaults

Where an object has no override in §4, these are its defaults. Every `placeholderDimensions` value below is *new (this document)* and derived from the class's capsule, so a placeholder and the final mesh share one size.

| Class | Placeholder primitive | `placeholderDimensions` derivation | Clips required (`09` §11.3) |
|---|---|---|---|
| `player` | `capsule` + 1 `box` facing marker | capsule `R-2.7`: `PLAYER_CAPSULE_RADIUS_M` / `PLAYER_CAPSULE_HEIGHT_M` | `idle`,`move`,`attack`,`hit`,`death` |
| `basic_enemy` | `capsule` | `R-11.2` row for the archetype | `idle`,`move`,`attack`,`hit`,`death` |
| `tank_enemy` | `capsule` | `R-11.2` row | `idle`,`move`,`attack`,`hit`,`death` |
| `ranged_enemy` | `capsule` + `cone` muzzle marker | `R-11.2` row | `idle`,`move`,`attack`,`hit`,`death` |
| `explosive_enemy` | `sphere` | radius = `R-11.2` row's capsule **radius** | `idle`,`move`,`death` — **exemption requested of `09`**, see below (`D-20`) |
| `elite` | `capsule`, scaled by the elite record's `presentation.scale` | base archetype's `R-11.2` capsule × the `EliteDef.presentation.scale` (`11` §5.8a) | base archetype's clips |
| `boss` | `box` (torso) + `capsule` (legs) | `R-11.2` boss row | base 5 **plus** `windup`,`active`,`recovery`,`phase_break` |
| `summon` | `capsule` | the instantiated `EnemyDef`'s `R-11.2` capsule | `idle`,`move`,`attack`,`death` — **exemption requested of `09`**, see below (`D-20`) |
| `projectile` | `sphere` | `PROJECTILE_PROBE_RADIUS_M` (`R-2.7`) | none (unskinned) |
| `orb` | `sphere` | `ORB_RADIUS_M` (`R-9.2`) | none |
| `prop` | `box` | the prop recipe's own size (§12.4); props have no sim volume | none |
| `portal` | `cylinder` + `quad` portal face | `OBJ_PORTAL_RADIUS_M` / `OBJ_PORTAL_HEIGHT_M` *(new, this document)* | none |

**Two derivations worth calling out**, because they are the ones an implementer would otherwise invent:

- **`explosive_enemy` places a sphere, not a capsule,** even though `R-2.7` gives every mobile unit a capsule. Reason: `R-11.10`'s `rush_detonate` is a body that *becomes* an explosion, and `09` §3.1 gives it a separate windup emissive overlay; a sphere placeholder reads as "this thing detonates" at a glance, which a capsule does not. The **collision** volume remains the `R-11.2` capsule — the sphere is the *placeholder's* shape only, and §6.1 explicitly allows a placeholder to differ in form from the final mesh as long as it matches the collider's extent.
- **`elite` placeholders are scaled by `presentation.scale`, not by a class constant.** `11` §5.8a requires an elite that reads as a normal enemy to be rejected as a defect, and `09` §3.1 requires elites be their own mesh-kind. Scaling the placeholder by the record's own field keeps the greybox and `06` §6.4's readability requirement in agreement without a second number existing.

**Two rows above are a *requested* `09` amendment, not a narrowing this document may take on its own (`D-20`).** `09` §11.3's animation-naming row mandates the fixed set `idle`, `move`, `attack`, `hit`, `death` **with no class exemption**, and §2.3 above records `requiredClips` as a **derived** field whose owner is `09`. This document's §2.3 also says plainly that only `09` may change that contract. The `explosive_enemy` and `summon` rows therefore drop a clip *in proposal*, and the proposal is labelled here rather than presented as settled:

- **`explosive_enemy` requests exemption from `attack`.** `R-11.10`'s `rush_detonate` makes the body itself the detonation, and `09` §8 renders the fuse as a telegraph; there is no melee swing for an `attack` clip to play. A required clip that can never fire is the `AGENTS.md` §5 problem in animation form — a clip that appears to work and does not.
- **`summon` requests exemption from `hit`.** `R-5.16`'s summons are short-lived and need no hit reaction; requiring `hit` adds an authored clip with no state that selects it.

Until `09` rules, intake (**IV-4**/**IV-5**, §7.4) enforces **this table**, so the divergence from `09` §11.3 is live and visible rather than hidden — and if `09` declines the amendment, these two rows are corrected to the full five-clip set and `D-20` closes with that outcome. **This document does not edit `09`** (`AGENTS.md` §1, §2).

### 3.3 Mesh bounds versus capsule — worked example

For `basic_crawler` (Gloomimp), `R-11.2` gives capsule `0.4 × 1.2` m.

| Quantity | Value | Source |
|---|---|---|
| Capsule radius | `0.4` m | `01` R-11.2 |
| Capsule height | `1.2` m | `01` R-11.2 |
| Placeholder primitive | `capsule` | §3.2 |
| Placeholder radius | `0.4` m | = capsule radius |
| Placeholder height | `1.2` m | = capsule height |
| Mesh `visualBoundsM.width` / `depth` target | `≥ 0.8` m (never less than `2 × radius`) | §3.1's `mesh_at_least_collider` |
| Mesh `visualBoundsM.height` target | `OBJ_MESH_HEIGHT_FRAC_DEFAULT` × capsule height *(new, this document)* | §3.1's discrepancy note |

`OBJ_MESH_HEIGHT_FRAC_DEFAULT` is the single new tunable §3 introduces, default `0.9`, applied only where §4 does not print an absolute height. It exists so that "how tall is the mesh" has **one** answer instead of being re-decided per object; it is a presentation tunable with no rulebook ID and is listed in Deferred.

### 3.4 Lateral bounds are never negotiable; height is

Restating the asymmetry once, because it is the thing that gets misread:

- **Lateral (`width`, `depth`): `mesh ≥ 2 × capsule radius`.** Hard. A mesh narrower than its collider is a fairness defect (the player is hit by air), and `09` §3.4 makes it an intake rejection.
- **Height: the mesh is a real number recorded in §4, checked to be within a tolerance band of the capsule, not equal to it.** A 3.4 m capsule on the guardian does **not** mean a 3.4 m-tall mesh is required or expected; it means the boss's collision reaches 3.4 m and the mesh must not be *shorter than its collider in the lateral sense* while being allowed to stand lower than 3.4 m at the crown.

---

## 4. The MVP object roster

Every object the MVP needs. Ids are **taken from the docs, never invented** — the "Source" column names the file and section each id was read from. Where a `modelId` string is **not** fixed anywhere, the record says so and carries `status: placeholder` with a `TBD — needs a decision` note rather than a plausible-looking key (`AGENTS.md` §5).

**No GLB exists.** Every object is drawn today from its procedural recipe (§12, `DECISIONS.md` D-31) under `render/models/recipes/`; `glbPath` is the target path for when a GLB lands.

**Reading the tables.** `LOD0/LOD1`, `mats`, `bones` are **not printed** — they are `09` §11.3's row for the object's `class`, and are derived as §2.3 requires. The "clips" column prints only the **deviation** from §3.2's class default. `collisionShape` prints the `01` rule ID and points at the table row; it does not restate an `01` number beyond naming the rule.

### 4.1 Player characters (3)

Source: `01` §15's unlock table, `11` §5.1's `CharacterDef.id` doc-comment, `09` §11.1's `models/player/` listing; the `modelId`s are the creature records' (`src/content/creatures/<id>.ts`). The three creature ids are `emberling`, `aquafin`, `thornback`.

| `objectId` | `displayName` | `class` | `collisionShape` | placeholder | `visualBoundsM` (w×d×h) | clips | `glbPath` | `modelId` | `status` |
|---|---|---|---|---|---|---|---|---|---|
| `emberling` | Maren | `player` | `capsule`, `ruleId: R-2.7` — `PLAYER_CAPSULE_*` | `capsule` + `box` facing marker | `OBJ_PLAYER_W_M` × `OBJ_PLAYER_D_M` × `OBJ_PLAYER_H_M` *(new)* | base 5 (`09` §11.3) | `public/assets/models/player/emberling.glb` | `creature_emberling` — see note ¹ | `placeholder` |
| `aquafin` | Wren | `player` | `capsule`, `ruleId: R-2.7` | as above | as above | base 5 | `public/assets/models/player/aquafin.glb` | `creature_aquafin` — ¹ | `placeholder` |
| `thornback` | Bram | `player` | `capsule`, `ruleId: R-2.7` | as above | as above | base 5 | `public/assets/models/player/thornback.glb` | `creature_thornback` — ¹ | `placeholder` |

¹ **The three `modelId`s are fixed in content**: the `modelId` field of each creature record (`src/content/creatures/emberling.ts`, `aquafin.ts`, `thornback.ts`). `11` §5.1's worked example fills `mdl_emberling`; that is an example, not the shipped key. The `objectId` (`emberling`, `aquafin`, `thornback`) is fixed by `01` §15 and `05` §10.6, and is what the GLB path and this record key off.

Note: the shipped keys use a `creature_` prefix for creatures and `mdl_` for enemies, but neither prefix is a stated rule — `11` §5.1 types `modelId` as a plain `string`. It is recorded here as an observation, not a convention this document establishes.

**All three player characters share one collision capsule.** `01` R-2.7 gives `PLAYER_CAPSULE_RADIUS_M`/`PLAYER_CAPSULE_HEIGHT_M` once, not per creature, and `11` §5.1's `CharacterDef` carries **no** `radiusM` field — the creatures differ in `baseMaxHealth`, `baseMoveSpeedMult` and `statModifiers`, never in body size. So `OBJ_PLAYER_W_M`/`_D_M`/`_H_M` are **one** tunable set shared by all three, and a creature that wanted a different silhouette would need a rulebook change, not an object-spec override.

### 4.2 Enemy archetypes (6)

Source: `06` §2.3's "MVP enemy roster" tables, which carry `id` and `displayName`; `01` R-11.2's archetype-stats table, which carries the capsule; and `01` R-19.7 for the Gilded Imp. `09` §3.1's strategy table supplies the `class`. The `modelId`s are the enemy records' `presentation.modelId` (`src/content/enemies/<id>.ts`).

| `objectId` | `displayName` | `class` | `collisionShape` | placeholder | clips | `glbPath` | `modelId` | `status` |
|---|---|---|---|---|---|---|---|---|
| `basic_crawler` | Gloomimp | `basic_enemy` | `capsule`, `ruleId: R-11.2` — row `basic_crawler` | `capsule` | base 5 | `public/assets/models/enemies/basic_crawler.glb` | `mdl_groveller` | `placeholder` |
| `fast_skitter` | Flitfiend | `basic_enemy` | `capsule`, `ruleId: R-11.2` — row `fast_skitter` | `capsule` | base 5 | `public/assets/models/enemies/fast_skitter.glb` | `mdl_skitterling` | `placeholder` |
| `tank_bulwark` | Obsidian Brute | `tank_enemy` | `capsule`, `ruleId: R-11.2` — row `tank_bulwark` | `capsule` | base 5 | `public/assets/models/enemies/tank_bulwark.glb` | `mdl_stonehusk` | `placeholder` |
| `ranged_spitter` | Bogcaster | `ranged_enemy` | `capsule`, `ruleId: R-11.2` — row `ranged_spitter` | `capsule` + `cone` muzzle marker | base 5 | `public/assets/models/enemies/ranged_spitter.glb` | `mdl_mire_spitter` | `placeholder` |
| `explosive_bloom` | Blastling | `explosive_enemy` | `capsule`, `ruleId: R-11.2` — row `explosive_bloom` | `sphere` (radius = capsule radius) | `idle`,`move`,`death` — no `attack` (see §3.2) | `public/assets/models/enemies/explosive_bloom.glb` | `mdl_cinderpod` | `placeholder` |
| `treasure_imp` | Gilded Imp | `basic_enemy` | `capsule`, `ruleId: R-19.7` — the Gilded Imp record's capsule | `capsule` | base 5 | `public/assets/models/enemies/treasure_imp.glb` | `mdl_gilded_imp` | `placeholder` |

² **Enemy `modelId`s are fixed in content** (the rows above). Elites, bosses, projectiles, orbs and the portal carry no `modelId` in content, so theirs stay `TBD`, owned by `11` §5.8a/§5.9 and **not invented**. `09` §11.1 keys the GLB by **content id**, not by `modelId` ("a file's name equals the content id it belongs to", `09` §11.2), so the GLB path is unambiguous either way.

Note on `grunt_melee`: it appears only as `11` §5.7's example record and as `11` §5.10's example `spawnEnemies` target, and it is **not** on `06` §2.3's roster. It is therefore **not** an MVP object in this roster. If it is intended to be one, that is a `06` roster question — recorded in Deferred rather than silently added.

### 4.3 Elites (2)

Source: `01` R-11.20 fixing the MVP elite count and naming both types; `06` §2.3's elite table; `11` §5.8a's `EliteDef` interface and worked examples; the elite records' `baseArchetypeId` (`src/content/enemies/elites/`).

| `objectId` | `displayName` | `class` | `collisionShape` | placeholder | clips | `glbPath` | `modelId` | `status` |
|---|---|---|---|---|---|---|---|---|
| `elite_alpha` | Gloomlord | `elite` | `capsule`, `ruleId: R-11.2` — base archetype's row × `EliteDef.presentation.scale` | `capsule`, scaled | base archetype's | `public/assets/models/enemies/elite_alpha.glb` | `TBD` — ² | `placeholder` |
| `elite_stormshell` | Thunderhorn | `elite` | `capsule`, `ruleId: R-11.2` — base `tank_bulwark` row × `presentation.scale` | `capsule`, scaled | base archetype's | `public/assets/models/enemies/elite_stormshell.glb` | `TBD` — ² | `placeholder` |

One conflict to flag rather than paper over:

- **`elite_stormshell`'s base archetype is `tank_bulwark`** (`06` §2.3's elite table, R-11.20; `baseArchetypeId` in `src/content/enemies/elites/elite-stormshell.ts`), so its capsule resolves from `01` R-11.2's `tank_bulwark` row. `11` §5.8a's worked example names `shellback_brute`, which is on no `01` R-11.2 row; that example is `11`'s to reconcile.

Also note: `R-11.20` says both elites compose as "base archetype behavior + exactly one EliteModifier" (R-11.3; two from `DUAL_MODIFIER_REGION_MIN` on, R-11.26), and `11` §5.8a distinguishes `statMode: "promoted"` (`elite_alpha`) from `"fixed"` (`elite_stormshell`). This matters to the **placeholder**: a promoted elite hosts an arbitrary base archetype's silhouette, so one greybox cannot serve every promotion. §5.3's shared-primitive rule handles this by keying the placeholder on the **resolved base archetype** at spawn, not on `elite_alpha`.

**P1.5 supersedes two placeholder rules for elites.** Each elite has its own procedural model (§12.3), keyed by its own mesh-kind lane, not by the resolved base archetype; the shared-primitive rule above no longer applies, and `elite_stormshell`'s model is authored against its base `tank_bulwark` capsule (§12.3).

### 4.4 Bosses (2)

Source: `01` R-11.2's boss rows for the capsules and the `06` §2.3 boss table for ids/display names; the display names are the boss records' `displayName`. `09` §3.1 and `09` §11.1 name both.

| `objectId` | `displayName` | `class` | `collisionShape` | placeholder | clips | `glbPath` | `modelId` | `status` |
|---|---|---|---|---|---|---|---|---|
| `guardian_rootbeast` | Rootbeast | `boss` | `capsule`, `ruleId: R-11.2` — row `guardian_rootbeast` | `box` torso + `capsule` legs | base 5 **+** `windup`,`active`,`recovery`,`phase_break` | `public/assets/models/bosses/guardian_rootbeast.glb` | `TBD` — ² | `placeholder` |
| `finalboss_rootheart` | Rootheart | `boss` | `capsule`, `ruleId: R-11.2` — row `finalboss_rootheart` | as above | base 5 **+** the four boss clips | `public/assets/models/bosses/finalboss_rootheart.glb` | `TBD` — ² | `placeholder` |

**A name discrepancy, flagged not resolved.** `11` §5.9's worked example is `guardian_verdant` / "The Rootbound" with `modelId: "mdl_rootbound"`, while `01` R-11.2, `06` §2.3 and `09` §3.1/§11.1 all use `guardian_rootbeast` / "Rootbeast". **This roster uses `guardian_rootbeast`** because three documents agree on it and the fourth is an example; whether `11`'s example should be renamed is an `11` question, raised in Deferred. The same shape applies to `finalboss_rootheart`, which appears in `01`/`06`/`09` with no conflicting example.

**Boss arenas are not objects.** `07` §5.1's `arenaId` and `07` §2.2's `BossArenaDef` are region geometry, not a model; the boss arena's *visuals* are the region's boxes drawn by `render/world` (`07` §3.1), which this roster does not enumerate.

---

### 4.5 Projectiles

Source: `09` §11.1's `models/projectiles/` listing naming `spitter_bolt`; `06` §2.3's note that `ranged_spitter` fires "the shared `spitter_bolt` ability"; `11` §5.2's worked `cinder_bolt` ability record, which is the player's projectile and whose `deliveryKind: "projectile"` is the field that makes a projectile exist.

**Built today:** render draws every projectile with one of two recipes, `bolt_friendly` (lane 0, tinted by element) and `bolt_hostile` (lane 16) (§12.4). The per-ability objects below are the target for when a GLB lands.

**The projectile roster is not closed.** A projectile's identity is the `AbilityDef` that emits it, and `11` §5.2's ability roster is explicitly not exhausted — `09` §11.1 writes `fireball, spitter_bolt, ...` with an ellipsis, and `13` §10's stress scene uses "one 4-projectile fan ability" and "one persistent zone ability" without naming them. Rather than invent ids, this roster records the **two named projectiles** and the **rule for the rest**.

| `objectId` | `displayName` | `class` | `collisionShape` | placeholder | clips | `glbPath` | `modelId` | `status` |
|---|---|---|---|---|---|---|---|---|
| `spitter_bolt` | (none stated) | `projectile` | `sphere`, `ruleId: R-2.7` — `PROJECTILE_PROBE_RADIUS_M` | `sphere` | none | `public/assets/models/projectiles/spitter_bolt.glb` | `TBD` — ² | `placeholder` |
| `cinder_bolt` | Cinder Bolt | `projectile` | `sphere`, `ruleId: R-2.7` — `PROJECTILE_PROBE_RADIUS_M` | `sphere` | none | `public/assets/models/projectiles/cinder_bolt.glb` | `TBD` — ² | `placeholder` |
| *(any other projectile `AbilityDef`)* | — | `projectile` | `sphere`, `ruleId: R-2.7` | `sphere` | none | `public/assets/models/projectiles/<abilityId>.glb` | `TBD` | `placeholder` |

**The rule for the open set (this is the part an implementer needs):**

1. A projectile object exists **iff** an `AbilityDef` has `deliveryKind: "projectile"` (`11` §5.2). There is no separate projectile roster to keep in sync (`AGENTS.md` §3: adding content is a new file plus a registry entry, never an edit to an existing system).
2. Its `objectId` **is** the `AbilityDef.id`, by `09` §11.1's naming rule that a file's name equals the content id it belongs to.
3. Its `glbPath` follows from that id — no mapping table.
4. **In the MVP, all projectiles share one placeholder**: the `sphere` at `PROJECTILE_PROBE_RADIUS_M`, tinted by element (`§5.2`). `09` §3.1 already states projectiles are "emissive unlit" and `09` §11.10 groups "orbs, projectiles, particles, decals, telegraphs" as procedural unlit primitives that "often survive into the final build". A per-projectile placeholder mesh would be work with no readability gain, so the MVP does not do it.
5. **A projectile with no distinct look is not a defect.** Per `09` §11.10, elemental tint is the readable signal; distinct geometry is optional and arrives with `status: final`.

`fireball` is not a roster object: it appears only in worked examples (`09` §11.1's folder comment, `13` §10's stress scene), and no `AbilityDef` named `fireball` exists in content (`src/content/abilities/`).

### 4.6 Orbs, heal globes, and other pickups

Source: `01` R-9.2 (`ORB_RADIUS_M`) and R-9.3 (`ELITE_HEAL_GLOBE_CHANCE`); `09` §3.1's orb/heal-globe rows.

| `objectId` | `displayName` | `class` | `collisionShape` | placeholder | clips | `glbPath` | `modelId` | `status` |
|---|---|---|---|---|---|---|---|---|
| `xp_orb` | XP orb | `orb` | `aabb`, `ruleId: R-2.7` — an `ORB_RADIUS_M` cube; **collection** is the `R-9.2` radius test (note ³) | `sphere` | none | `public/assets/models/props/xp_orb.glb` | `TBD` — ² | `placeholder` |
| `heal_globe` | Heal globe | `orb` | `aabb`, `ruleId: R-2.7` — the same pickup volume; **collection** is the `R-9.2` radius test (note ³) | `sphere` | none | `public/assets/models/props/heal_globe.glb` | `TBD` — ² | `placeholder` |

³ **An entity primitive and a collection test are two different things, and `01` states both.** `R-2.7` fixes the *primitives*: "vertical capsule for every mobile unit, and **AABB** for static geometry, obstacles, portals, and **pickups**". `R-9.2` fixes a *collection test*: an orb "is collected when its centre is within `pickupRadius` of the player", and gives the orb a sphere radius `ORB_RADIUS_M`. `03-combat.md` §5 corroborates both halves — `LAYER_PICKUP` carries "XP orbs, heal globes" tested by "player collection test (**radius, not mask**)", and its "Shapes per entity class" list puts **AABB** on "static geometry, obstacles, portals, **pickups**". **So the orb entity is `AABB` and the collection test is a radius test.** `R-2.7` is the owning rule for collision primitives, so this table follows it; the earlier form of this row printed the kind token `sphere` while its own justification said AABB, and the token was wrong — the prose was right. The `sphere` in the *placeholder* column is unaffected: that is the greybox primitive's **form**, not the collider's, and §6.1 explicitly allows a placeholder to differ in form from the final mesh so long as it matches the collider's extent.

**`heal_globe` has no radius constant of its own** — `R-9.3` fixes its chance and heal amount, not its size. It borrows `ORB_RADIUS_M` for the `R-9.2` collection test because `09` §3.1 renders it as a sibling of the XP orb with "a different hue"; a distinct radius would need a `01` decision. Raised in Deferred.

`heal_globe` is `class: "orb"` rather than its own class because `09` §11.3's budget table has one row for "XP orb / heal globe".

### 4.7 Summons

Source: `01` R-5.16 (`SUMMON_MAX_ACTIVE`); `11` §5.2's `SummonDef`, whose `summonEnemyDefId` is typed `EnemyDefId`; `09` §3.1's summon row.

**A summon is not a new mesh — it is an `EnemyDef` rendered under a player-owned faction.** `11` §5.2 types `summonEnemyDefId` as `EnemyDefId`, so a summon resolves to an existing enemy record and therefore to an **existing** GLB. Consequences this roster records rather than duplicating:

| `objectId` | resolution | `class` | `collisionShape` | placeholder | `status` |
|---|---|---|---|---|---|
| *(the `summonEnemyDefId` of any `AbilityDef` with `deliveryKind: "summon"`)* | an `EnemyDef` record | `summon` at render time, `basic_enemy`/etc. at authoring time | the `EnemyDef`'s capsule, `ruleId: R-11.2` | the `EnemyDef`'s own placeholder | `placeholder` |

**The MVP's summon-bearing abilities, as far as the docs fix them:**

- `verdant_maw` (`thornback`'s ultimate) — `04` §7.1's ultimate table describes it as "summons a guardian entity that taunts and cleaves for its lifetime". **`04` gives no `SummonDef.summonEnemyDefId` for it**, so the concrete summon object is `TBD`.
- `13` §10's stress scene requires "one **summon** ability at cap 6" but does not name it.

Therefore **no concrete summon object id is fixed anywhere in the docs**, and this roster records the *mechanism* (summon ⇒ an `EnemyDef` ⇒ that `EnemyDef`'s object record) rather than inventing a summon id. **This is the single largest TBD in this document** and it is a content gap (`04`/`11`), not an object-spec gap. Raised in Deferred.

One consequence worth stating: a summon authored as a **new** `EnemyDef` (rather than reusing one) gets its own object record by the same rule, with `class: "summon"` for budget purposes because `09` §11.3 gives summons their own row. The class token is chosen by **how the object is used in the run**, not by which `EnemyDef` it is.

### 4.8 Props and interactives

Source: the prop recipes (`render/models/recipes/objects/props.ts`) and their placement (`render/scene/props.ts`, `PROP_CONFIG`); `09` §11.1's `models/props/` listing.

**Prop kinds are recipe ids.** The region record carries no `decoration[]` or `interactives[]` (`07` §2.2); render scatters props by a position hash. The kinds are `tree_round`, `rock`, `bush`, `crystal_cluster`, `flower_pink`, `flower_gold`, `flower_white` and `grass_tuft`. The MVP has no interactive objects.

| `objectId` | resolution | `class` | `collisionShape` | placeholder | `glbPath` | `status` |
|---|---|---|---|---|---|---|
| `<propKindId>` — one of the kinds above | a prop recipe (§12.4) | `prop` | none: props are render-only and have no sim volume | the recipe (§12.4) | `public/assets/models/props/<propKindId>.glb` | `placeholder` |

Each prop is sized by its recipe and placed by `PROP_CONFIG`'s hash scatter (§12.4); no region data sizes it.

**Ground, walls and boundaries are not props and are not in this roster.** `09` §11.3's budget table carries a "Ground / walls" row marked "(region mesh; budgeted so the sum stays under the ceiling)", and `render/world` draws all of it from the region's collider set (`07` §3.1). Region meshes are per-region, not per-object, and this roster does not enumerate them.

### 4.9 Portal

Source: `01` R-13.4 (cited by `09` §3.1's portal row); `07` §2.2's `portalAnchors` ("exactly one for wave regions") and `portalFxId`; `07` §9; `09` §11.3's budget table's Portal row.

| `objectId` | `displayName` | `class` | `collisionShape` | placeholder | clips | `glbPath` | `modelId` | `status` |
|---|---|---|---|---|---|---|---|---|
| `portal` | Portal | `portal` | `aabb`, `ruleId: R-2.7` (a portal is static geometry) | `cylinder` + `quad` portal face | none | `public/assets/models/props/portal.glb` | `TBD` — ² | `placeholder` |

**The portal is a singleton.** `07` §2.2 requires "exactly one for wave regions", and `09` §3.1 calls it "Individual mesh + a glow shader-free billboard", never culled when charged. There is therefore exactly **one** portal object in the MVP, not one per region — the placement varies per region via `portalAnchors`, the asset does not.

**No constant fixes the portal's size.** `R-13.4` governs when a portal spawns and activates, not how big it is; `07` §9.2 governs placement; `07` §9.4 governs the charging visual. `OBJ_PORTAL_RADIUS_M` and `OBJ_PORTAL_HEIGHT_M` *(new, this document)* are therefore this document's tunables — the first values in this roster that have no upstream owner at all. Listed in Deferred.

### 4.10 Roster count

| Group | Objects | Ids fixed? | `modelId` fixed? | Collision resolvable? |
|---|---:|---|---|---|
| Player characters | 3 | yes (`01` §15) | 3 of 3 (content) | yes (`R-2.7`) |
| Enemy archetypes | 6 | yes (`06` §2.3, `01` R-11.2, R-19.7) | 6 of 6 (content) | yes (`R-11.2`, R-19.7) |
| Elites | 2 | yes (`R-11.20`) | 0 of 2 | yes (`R-11.2` base rows) |
| Bosses | 2 | yes (`01` R-11.2, `06` §2.3) | 0 of 2 | yes (`R-11.2`) |
| Projectiles | 2 named + open set | partially (`09` §11.1) | 0 | yes (`R-2.7`) |
| Orbs / heal globe | 2 | derived (no content id) | 0 | partially (³) |
| Summons | **0 concrete** | no (`04`/`11` gap) | 0 | n/a |
| Props | 8 recipe kinds, not counted | yes (§4.8) | 0 | n/a (render-only) |
| Portal | 1 | yes (`09` §11.1) | 0 | yes (`R-2.7`) |
| **Total concrete, individually-named objects** | **18** | | **9 of 18** | |

**18 concrete objects**, plus the projectiles-by-ability open set and the prop kinds, which resolve by rule rather than by enumeration. Nine of those 18 carry a `TBD` on at least one field, and every one of those TBDs is listed in the Deferred section with the document that owns it.

---

## 5. The placeholder set — the "workable for testing" deliverable

`09` §11.10 establishes that greybox primitives **are** the shipped MVP art and that this is a legitimate state under `AGENTS.md` §5. `09` §11.9 establishes the *failure* fallback. This section is neither: it is the **build sheet** for the normal, working case, so that one implementer can build the whole greybox pass without a second decision.

**Cross-reference, not duplication:** the primitives and the debug tint convention come from `09` §11.9/§11.10; the sizes come from §3.2 and §4 above; the "prototype art" labelling obligation comes from `09` §11.10.

**From P1.5 the greybox build sheet below is superseded for every object that has a recipe in §12.** The sheet remains the specification for any object without one and for the `09` §11.9 failure fallback.

### 5.1 The build sheet

One row per placeholder. Dimensions are absolute metres. `§` refers to the record in §4 that carries the same value.

| Object | Primitive | Dimensions (m) | Tint | Pivot |
|---|---|---|---|---|
| `emberling` | `capsule` + `box` marker | `OBJ_PLAYER_W_M` × `OBJ_PLAYER_D_M` × `OBJ_PLAYER_H_M` (mesh bounds, *new*); marker `OBJ_PLAYER_MARKER_M` | `tint_player_ember` | feet centre |
| `aquafin` | `capsule` + `box` marker | as `emberling` | `tint_player_aqua` | feet centre |
| `thornback` | `capsule` + `box` marker | as `emberling` | `tint_player_thorn` | feet centre |
| `basic_crawler` | `capsule` | `R-11.2` `basic_crawler` row's `radius × height` | `tint_enemy_basic` | feet centre |
| `fast_skitter` | `capsule` | `R-11.2` `fast_skitter` row | `tint_enemy_fast` | feet centre |
| `tank_bulwark` | `capsule` | `R-11.2` `tank_bulwark` row | `tint_enemy_tank` | feet centre |
| `ranged_spitter` | `capsule` + `cone` muzzle | `R-11.2` `ranged_spitter` row; cone `OBJ_MUZZLE_LEN_M` at `+Z` | `tint_enemy_ranged` | feet centre |
| `explosive_bloom` | `sphere` | `r` = `R-11.2` `explosive_bloom` row's capsule **radius** (rationale §3.2) | `tint_enemy_explosive` | feet centre |
| `elite_alpha` | `capsule`, scaled | resolved base archetype's capsule × `EliteDef.presentation.scale` | `tint_elite_alpha` | feet centre |
| `elite_stormshell` | `capsule`, scaled | base `tank_bulwark`'s capsule × `EliteDef.presentation.scale` (§4.3) | `tint_elite_storm` | feet centre |
| `guardian_rootbeast` | `box` torso + `capsule` legs | `R-11.2` `guardian_rootbeast` row | `tint_boss_guardian` | feet centre |
| `finalboss_rootheart` | `box` torso + `capsule` legs | `R-11.2` `finalboss_rootheart` row | `tint_boss_final` | feet centre |
| any `projectile` ability | `sphere` | `r PROJECTILE_PROBE_RADIUS_M` (`R-2.7`) | by element (§5.2) | centre (pivot = feet centre collapses to centre for a sphere) |
| `xp_orb` | `sphere` | `r ORB_RADIUS_M` (`R-9.2`) | `tint_orb_xp` | centre |
| `heal_globe` | `sphere` | `r ORB_RADIUS_M` (see §4.6 note ³) | `tint_orb_heal` | centre |
| any `summon` | the base `EnemyDef`'s placeholder | that record's | that record's tint | feet centre |
| any `prop` | `box` | the prop recipe's size (§12.4) | region palette | ground centre |
| `portal` | `cylinder` + `quad` face | `r OBJ_PORTAL_RADIUS_M` × `h OBJ_PORTAL_HEIGHT_M` (both *new*) | `tint_portal` | ground centre |

**New tunables in this table:** `OBJ_PLAYER_W_M`, `OBJ_PLAYER_D_M`, `OBJ_PLAYER_H_M`, `OBJ_PLAYER_MARKER_M`, `OBJ_MUZZLE_LEN_M`, `OBJ_PORTAL_RADIUS_M`, `OBJ_PORTAL_HEIGHT_M`. All are *new (this document)* and listed in Deferred. Only `OBJ_PORTAL_RADIUS_M` has a code constant (`render/models/recipes/objects/portal.ts`); the rest size the greybox sheet, which §12's recipes supersede.

**Every other number in this table is a citation, never a value.** The enemy, elite and boss rows deliberately print **no metres at all** — they name the `R-11.2` row instead. Printing the capsule here would duplicate `01` and let the two drift (§2.3 no-drift rule). **Read the capsule from `01` R-11.2; read the mesh target from §3.2's derivation.**

### 5.2 Tint convention

`09` §11.9's failure fallback is tinted "with a warning/debug colour so it is obviously a stand-in". **The MVP placeholder must *not* use that colour**, or a working greybox becomes indistinguishable from a failed load — an operator would chase a phantom asset error. So the two are separated explicitly:

| Situation | Tint | Meaning |
|---|---|---|
| Working placeholder (`status: placeholder`) | the archetype/element palette token from §5.1 | "this object is fine; its art is prototype" |
| Failed load (`09` §11.9 fallback) | the `09` §11.9 warning/debug colour | "an asset failed; read the diagnostic" |

This is the **one rule this document adds to the placeholder strategy**, and it is a one-line separation of two states that `09` §11.9/§11.10 describe adjacently but never contrast. Recorded in Deferred for `09` to adopt if the owner prefers it owned there.

The palette tokens (`tint_enemy_basic`, `tint_elite_storm`, …) follow the shape of the tokens `11` already uses (`tint_ember` in `11` §5.8's example, `tint_storm`/`tint_alpha` in `11` §5.8a's examples). The names in §5.1 are this document's greybox proposal; the shipped palette tokens are `09` §10.8's (`render/models/palette.ts`, Deferred `D-18`), and this document does not own a colour value.

### 5.3 What "workable for testing" means, concretely

A placeholder is done when all five hold:

1. **It is built from a primitive primitive** — no sculpting, no UV work, no texture authoring. `09` §11.10.
2. **It is sized by §5.1**, so every implementer produces the same silhouette.
3. **It has the clips its class requires** (§3.2), even if each clip is a two-key transform of the primitive — the *clip names* are what `09` §11.3's contract needs, and a clip that exists with crude motion is honest; a clip that is "planned" is not (`AGENTS.md` §5).
4. **Its pivot is the feet centre and its forward is `+Z`** — the same as the final asset, so §6's swap changes nothing.
5. **It renders through the same code path as the final asset** — the same `InstancedMesh`/`SkinnedMesh` decision from `09` §3.1, the same instance-data bridge. **A placeholder that takes a special code path is a defect**, because the swap would then be a code change.

Point 5 is the load-bearing one. If the greybox is drawn by a debug renderer, "swap the model later" is not free, and the owner's stated goal is not met.

### 5.4 What the placeholder pass explicitly does not include

Per `AGENTS.md` §5 (no fake functionality) and `09` §11.10's own honesty requirement:

- **No placeholder is described as finished** and none may be registered as `status: final`. §4's records carry `status: placeholder`.
- **The build is labelled "prototype art"** wherever `09` §11.10 already requires it (the loading screen, and the small in-world marker). This document adds no new labelling surface.
- **No placeholder may claim a clip it does not play.** A primitive with `requiredClips: [idle, move, attack, hit, death]` needs five clips present and playable, or the record's `requiredClips` is wrong — and fixing it by deleting the requirement would be widening `09` §11.3, which this document does not do.

---

## 6. The swap contract

**Not built.** No GLB has been imported; this section applies when the first one is.

This is the owner's stated goal made mechanical: **a placeholder is replaced by a real model with no code change.** The mechanism is that everything the code reads is frozen at intake, and everything an artist wants to change is outside the code's view.

### 6.1 What must stay constant — the frozen set

These are read by code or by the sim. Changing any one is a **code change and a design-doc change**, not an asset drop.

| Frozen | Why | Owner |
|---|---|---|
| **Pivot = feet centre** | the instance origin *is* the entity's XZ position and `y = 0` is the ground (`09` §11.3); a pivot anywhere else makes every placement wrong at once | `09` §11.3 |
| **Forward = `+Z`** | a unit at `rotY = 0` faces `+Z` with no per-asset reorientation (`09` §11.3); changing it adds a per-archetype yaw offset to the render layer | `09` §11.3 |
| **Uniform scale 1.0, metres** | the sim is in metres; a scaled asset silently mismatches every collider (`09` §11.3, charter §2.1) | `09` §11.3 |
| **Clip names** — `idle`,`move`,`attack`,`cast`,`hit`,`death` (+ the four boss clips) | the render layer **selects by name**; no per-asset animation wiring (`09` §11.3) | `09` §11.3 |
| **`objectId`** | it *is* the `glbPath` filename (`09` §11.1) and the `modelId`'s referent | this document |
| **Lateral bounds ≥ collider** | `09` §3.4's fairness invariant; a smaller mesh changes what the player perceives hitting them | `09` §3.4 + §3.1 |
| **The collision shape** | `01` R-2.7 / R-11.2; the asset never touches it | `01` |

### 6.2 What may change freely

- **Triangle count**, up to `09` §11.3's class budget — and no further.
- **Materials**, up to `09` §11.3's class cap.
- **Textures**, within `09` §11.3's PoT/2048² rules and `13` §7.6's memory ceiling.
- **Bone count**, up to `09` §11.3's cap (≤40 enemies, ≤80 bosses/player).
- **Mesh construction** — parts, silhouette, overhang. A mesh may be *larger* than the collider (`09` §3.4); it may not be smaller.
- **Mesh height**, within §3.4's tolerance band.
- **`status`**, which advances `placeholder → in-progress → final`.
- **`visualBoundsM`**, which is re-recorded to the new mesh's real extent.

### 6.3 The procedure

1. **Convert.** Run the source file through `09` §11.4.2's build-time conversion into a contract-conforming GLB. The output filename **is** `<objectId>.glb`; the destination **is** the object's `glbPath` from §4.
2. **Validate.** `09` §11.5's intake check — plus §7.4's IV-1…IV-15 — runs. A failure names **the file, the field, and the rule** and **rejects**; it does not repair.
3. **Re-record the two owned fields.** Update `visualBoundsM` to the mesh's measured extent and `status` to `in-progress` (or `final`). Nothing else in the record changes.
4. **Verify the four frozen things by assertion, not by eye.** A swap is verified when the intake check passes on pivot, forward, scale and clip names — this is exactly the check `09` §11.3 says "asset intake rejects a file that violates".
5. **Confirm the code path is untouched.** The diff for a swap is: one new `.glb`, one `.glb` removed, and §4's two fields. **If any `.ts` file appears in the diff, the swap was not a swap** — something the code reads was not frozen, and that is the defect §6.1 exists to prevent.

### 6.4 How the swap is verified — the acceptance checklist

A swap is accepted when **all** of these are true. Each is checkable by a person who did not do the swap.

| # | Check | Method |
|---|---|---|
| S1 | File resolves at its declared `glbPath` | `ls` the path from §4 |
| S2 | Pivot is at feet centre | inspect the asset's origin; the model sits on `y = 0` with no offset |
| S3 | Forward is `+Z` | place the object at `rotY = 0`; it faces `+Z` |
| S4 | Uniform scale 1.0 | bounding-box height matches `visualBoundsM.height` in metres |
| S5 | Every `requiredClips` name is present, exactly once each | clip list |
| S6 | Triangles ≤ `09` §11.3's row for the class | `renderer.info` or a converter's report |
| S7 | Materials ≤ the class cap; textures PoT and ≤2048² | converter report |
| S8 | Bones ≤ the class cap | converter report |
| S9 | Lateral bounds ≥ the object's collider | compare `visualBoundsM.width/depth` to `01` R-2.7/R-11.2's capsule |
| S10 | **No `.ts` file is in the diff** | `git diff --stat` |
| S11 | The object renders in place, at the same position and scale, with no visual pop relative to its greybox | run it; this is the one check that needs a human |

S1–S10 are mechanical and belong in the intake script (`09` §11.5, extended by §7.2). **S11 is the only judgement call**, and it is a playtest observation — `S11` failing while S1–S10 pass means the mesh is legal but badly proportioned, which is an art note, not a contract violation.

### 6.5 The swap does not touch the sim — restated because it is the whole point

`09` §1 and `13` §9.5 establish that a renderer swap cannot alter a gameplay outcome, and `01` R-18.16 establishes that a missing asset never alters sim state. A swap therefore **cannot** change: collision, damage, spawn, movement, telegraph timing, or the replay state hash. If a swap changes any of those, the asset was not the problem — a collision constant moved, which is an `01`-rulebook defect.

---

## 7. The import pipeline — and what this document adds to it

### 7.1 `09` §11.4–§11.6 owns the pipeline; this section does not restate it

**This is a citation section.** While this document was being authored, `09-presentation.md` gained §11.4 (accepted source formats and the build-time conversion step), §11.5 (intake validation, with named hard/warning errors) and §11.6 (why build-time and not runtime; the per-asset manifest). Those sections own the import pipeline outright, and per `AGENTS.md` §1 the owner wins: **this section restates none of their numbers, format lists, error codes, conversion steps or tool choices.** A reader wanting them reads `09` §11.4–§11.6.

The things the owner's brief asked for are therefore answered **in `09`**, and the answers are these, by section reference only:

| The question | Answered by |
|---|---|
| Which source formats are accepted (glTF/GLB, FBX, OBJ) and which are rejected | `09` §11.4.1 |
| The build-time conversion step (unit scale, axis convention, pivot, clip renaming) | `09` §11.4.2 |
| The toolchain | `09` §11.4.4 |
| Intake validation that rejects a non-conforming file with a named error (file, field, rule) | `09` §11.5 |
| Conversion at build time, not runtime; the per-asset manifest | `09` §11.6, §11.6.1 |
| What is explicitly out of scope | `09` §11.6.3 |

### 7.2 What this document owns in the pipeline: the per-object join

`09`'s pipeline is **per source file**. It answers "is this file a conforming GLB?" It does not answer "**is this the right object, at the right size, for the right record?**" That join is this document's, and it is exactly three additions:

#### 7.2.1 The `assetId` join

1. **The `objectId` is the manifest's `assetId`.** `09` §11.6.1's manifest carries `assetId`, and the output GLB takes that id as its filename. This document requires that the id be **a §4 roster id** — so that an asset cannot be built for an object the roster does not know about. **New check, owned here:**

   | ID | Check | Failure | Named rule |
   |---|---|---|---|
   | **IV-14** | The manifest's `assetId` has a record in §4 | **hard** — `ASSET_ID_UNKNOWN` | this document §2.1 |

   This is the check `09` §11.5 cannot make, because `09` does not carry the roster. It is the whole reason this section exists.

#### 7.2.2 The manifest-class join

2. **The manifest's `class` must equal the roster record's `class`.** `09` §11.6.1's manifest already has a `class` field, and it "selects the §11.3 triangle/material/bone budget row". This document's §2.1 record also has a `class`. **They are the same field**, and a disagreement is a content error: a `basic_crawler` built as class `boss` would be validated against the boss budget. **New check, owned here:**

   | ID | Check | Failure | Named rule |
   |---|---|---|---|
   | **IV-15** | manifest `class` equals the §4 record's `class` | **hard** — `CLASS_MISMATCH` | this document §2.1; `09` §11.6.1 |

   **Coordination note (flagged, not actioned).** `09` §11.6.1's `class` enum (`player`/`enemy`/`elite`/`boss`/`summon`/`projectile`/`prop`/`portal`/`map`) is **coarser** than this document's §2.2 enum: `09` has one `enemy` where §2.2 has `basic_enemy`/`tank_enemy`/`ranged_enemy`/`explosive_enemy`, because `09` §11.3's budget table gives those four separate rows. Both are workable — a manifest could carry `enemy` and let the roster supply the finer class that picks the budget row. **Which enum wins is a `09`/`16` coordination question**, raised in Deferred; until it is settled, this document treats §2.2's finer enum as authoritative for the budget row and `09`'s `class` as the manifest's coarse token, with IV-15 checking that the coarse token is *consistent with* the fine one.

3. **IV-10 (the silhouette-vs-collider check) needs the roster's collision volume.** `09` §11.5.2 already lists a `SILHOUETTE_SMALLER_THAN_COLLIDER` warning "vs the class's `R-2.7` capsule". For `basic_crawler` that is not the *class* capsule — it is the **archetype's own row** in `01` R-11.2. §4's `collisionShape` is what supplies the right value. **This document's contribution is the per-object binding of that check**, not the check itself. **The full gate is §7.4.**

### 7.3 What this document does not add to the pipeline

- **No second converter, no second validator, no bespoke script.** `09` §11.4.4's toolchain is the toolchain.
- **No re-statement of the accepted formats.** `09` §11.4.1.
- **No re-statement of the error taxonomy.** `09` §11.5.1/§11.5.2. **IV-1…IV-15** (§7.4) are *additional* checks that follow `09` §11.5.1's error shape; they do not redefine it.
- **No runtime import path.** `09` §11.6.2 and §11.6.3 settle this; §7.1's table cites them.
- **No per-object upload surface, no "replace this asset" menu entry, no runtime hot-reload.** Replacing a model is the build-time swap of §6: a new GLB at the same path with the same invariants. `09` §11.6.3 already forbids the UI.

### 7.4 The intake gate — IV-1…IV-15

**Not built.** No intake tooling exists; the gate applies when the first GLB is imported.

**This is the definition site for the `IV-*` ids**: `11` §5.18.4 cites `16` **IV-1**, **IV-2**, **IV-5**, **IV-10** and **IV-12** by number, `16` §8.2 cites **IV-6**, and §7.2 defines **IV-14**/**IV-15**.

**The ownership split:**

| Half of the gate | Owner | Why |
|---|---|---|
| Whether a file is a **conforming GLB at all** — the contract rows | `09` §11.3 + §11.5.2 | `09` owns the GLB contract and its error taxonomy; this document restates none of it |
| Whether the file is the **right object, at the right size, for the right record** | **this document** — IV-1…IV-15 | `09` does not carry the roster or the §4 records, so it cannot make these checks |

So **IV-1…IV-13 are not a duplicate of `09` §11.5.2 and they do not replace it.** `09` §11.5.2's fourteen rows are the *contract* checks (units, pivot derivability, clip completeness, triangle/material/texture/bone caps, IP confirmation, silhouette-vs-collider class check, format acceptance). The `IV-*` rows below are the *per-object* checks that need §2.1's record or §4's roster — several of them are the **per-object binding** of a check `09` can only make at class granularity. Where a row is genuinely `09`'s and this document only *routes* to it, the row says so and names the `09` code rather than inventing a second error name.

**Shape.** Every row follows `09` §11.5.1's error shape `{ assetPath, sourceFormat, fieldPath, code, message, contractLine }` and this document adds no field to it (§7.3). `contractLine` names either an `09` §11.3 row or a section of this document. All rows are collected in one pass; a **hard** row fails the build and the file never lands in `public/assets/`.

| ID | Check | Source of the check | Failure | Named rule |
|---|---|---|---|---|
| **IV-1** | The GLB's declared/derived **pivot is the feet centre** — origin at the ground-contact point between the feet, `y = 0` at the ground | `09` §11.3 (Pivot row) | **hard** — `PIVOT_NOT_FEET_CENTRE` | `09` §11.3; record field §2.1 `pivot` |
| **IV-2** | The GLB's **forward axis is `+Z`** — a unit at `rotY = 0` faces `+Z` with no per-asset reorientation | `09` §11.3 (Forward axis row) | **hard** — `FORWARD_NOT_PLUS_Z` | `09` §11.3; record field §2.1 `forwardAxis` |
| **IV-3** | **Uniform scale 1.0**: the mesh's measured bounding-box height in metres equals the record's `visualBoundsM.height` within `09` §11.5.2's `PRES_IMPORT_SCALE_TOLERANCE` | `09` §11.3 (Scale, Units rows) | **hard** — `SWAP_SCALE_MISMATCH` | `09` §11.3; §6.4 S4 |
| **IV-4** | Every name in the record's `requiredClips` is present in the GLB **exactly once**, per `09` §11.3's fixed set | `09` §11.3 (Animation naming row), §11.5.2 `CLIP_MISSING`/`CLIP_UNMAPPED` | **hard** — `CLIP_SET_MISMATCH` | `09` §11.3; §6.4 S5 |
| **IV-5** | **Boss clips**: an object whose `class` is `boss` carries the base five **plus** `windup`, `active`, `recovery`, `phase_break`; a non-boss carries no boss clip | `09` §11.3 (Animation naming row) | **hard** — `BOSS_CLIP_SET_INCOMPLETE` | `09` §11.3; §3.2 |
| **IV-6** | **Triangle budget**: the GLB's LOD0/LOD1 counts are within `09` §11.3's row for the record's `class` | `09` §11.3's per-class triangle table, §11.5.2 `TRIANGLES_OVER_BUDGET` | **hard** — routed to `09`'s `TRIANGLES_OVER_BUDGET` | `09` §11.3; §8.2 |
| **IV-7** | **Material count** is within `09` §11.3's class cap (≤2 enemy/projectile, ≤4 boss) | `09` §11.3 (Materials row), §11.5.2 `MATERIALS_OVER_LIMIT` | **hard** — routed to `09`'s `MATERIALS_OVER_LIMIT` | `09` §11.3 |
| **IV-8** | **Bone count** is within `09` §11.3's cap (≤40 enemy, ≤80 boss/player); an unskinned object declares `boneBudget: 0` | `09` §11.3 (Skeleton row), §11.5.2 `BONES_OVER_LIMIT` | **hard** — routed to `09`'s `BONES_OVER_LIMIT` | `09` §11.3 |
| **IV-9** | **Texture conformance** — power-of-two, ≤2048², and the `_albedo`/`_normal`/`_orm`/`_emissive` suffix convention | `09` §11.3 (Textures row), §11.5.2 `TEXTURE_NOT_POT`/`TEXTURE_OVER_2048` | **hard** — routed to `09`'s codes | `09` §11.3 |
| **IV-10** | **Silhouette ≥ collider, per object**: the mesh's `visualBoundsM.width` and `.depth` are each `≥ 2 ×` the **object's own** collision radius — not the *class* capsule `09` §11.5.2 can see | `09` §3.4; §3.1; `01` R-2.7 / R-11.2 via §4's `collisionShape` | **hard** — `SILHOUETTE_SMALLER_THAN_COLLIDER` (the per-object binding of `09` §11.5.2's warning) | §3.1, §3.4; `09` §3.4 |
| **IV-11** | The record's `visualBoundsM` is **re-recorded to the swapped mesh's measured extent**, and `status` advances | §6.3 step 3 | **hard** — `SPEC_NOT_RERECORDED` | §6.3; §6.2 |
| **IV-12** | Every `collisionShape` carries a `ruleId` naming a **real `R-*` in `01`**; `ruleId: "TBD"` or an unresolvable id is a rejection | §2.2 (mandatory `ruleId`); §2.1 | **hard** — `RULE_ID_UNRESOLVED` | §2.2; `11` §5.18.4 |
| **IV-13** | The record's `collisionShape` **dimensions equal the cited rule's value** — resolved from `01` R-2.7 / R-11.2 / R-9.2 rather than trusted | §2.3 (derived, never authored) | **hard** — `COLLIDER_VALUE_DRIFT` | §2.3; `01` R-2.7, R-11.2 |
| **IV-14** | The manifest's `assetId` has a record in §4 | §7.2.1 | **hard** — `ASSET_ID_UNKNOWN` | §2.1 |
| **IV-15** | The manifest's `class` is consistent with the §4 record's `class` | §7.2.2 | **hard** — `CLASS_MISMATCH` | §2.1; `09` §11.6.1 |

**Two rows deserve a note, because they are the ones a reader will query.**

- **IV-10 is the per-object correction of an `09` check that is only correct at class granularity.** `09` §11.5.2 checks the silhouette "vs the **class's** `R-2.7` capsule". For `basic_crawler` the governing capsule is not a class capsule at all — it is the **archetype's own row** in `01` R-11.2 (`0.4 × 1.2`), and `R-2.7` gives per-archetype capsules only by delegating to `R-11.2`. §4's `collisionShape` is what supplies the right value. `09` owns the check; **this document owns its per-object binding**, which is why IV-10 is a `16` id and not a second `09` code.
- **IV-1/IV-2 are assertions of `09`'s constants, not new rules.** The record's `pivot` and `forwardAxis` fields are *constants* held so intake can assert them (§2.3). IV-1/IV-2 fail when the **file** disagrees with the GLB contract; they do not give this document a say in what the constants are — that is `09` §11.3's, and §2.3 says so.

**IV-14/IV-15 are defined in §7.2.1–§7.2.2 above** and are reproduced in this table only so the gate reads as one list. Their detail (the `ASSET_ID_UNKNOWN` / `CLASS_MISMATCH` semantics, and the `class`-enum coordination question) stays there and is not duplicated here.

**What is deliberately *not* an `IV-` row.** `09` §11.5.2's `UNIT_UNDECLARED`, `PIVOT_UNDERIVABLE`, `PIVOT_DERIVED`, `FORWARD_ASSUMED_Z`, `VARIANTS_OVER_MAX`, `IP_UNCONFIRMED` and `FORMAT_REJECTED` stay `09`'s: they are derivable from a file and a class, need no roster, and duplicating them here would be the "two definitions of one artifact" defect `AGENTS.md` §1 forbids. `11` §5.18.4's own fifteen-row validator is a **third, different** gate — it runs at **content load**, from the record rather than from the file, and `11` §5.18.4 already states the three do not overlap.

### 7.5 Where the two documents meet, end to end

```text
artist source (.fbx / .obj / .gltf / .glb)
      │
      ├─ 09 §11.4.2 conversion  (scale · axes · pivot · bake · clip rename · material/texture cleanup)
      │     driven by 09 §11.6.1's per-asset manifest (content/assets/<assetId>.asset.json)
      │
      ├─ 09 §11.5 intake validation      →  hard fail  →  build fails, named error, no auto-repair
      │                                   →  warnings  →  ships, queued for the art pass
      │
      ├─ IV-1 … IV-15  (THIS DOCUMENT §7.4)  →  is this the right object, at the right size,
      │                                          for the right record?
      │
      └─ emit  public/assets/models/<folder>/<objectId>.glb   (09 §11.1 layout)
                │
                └─ record updated: visualBoundsM, status     (the ONLY two fields a swap touches, §6.3)
```

The upper half is `09`'s and is cited. The per-object gate in the middle (**IV-1…IV-15**, defined in §7.4) and the record update at the bottom are this document's. The two halves do not overlap: `09` §11.5.2 asks whether the file is a conforming GLB; the `IV-*` rows ask whether it is the *right* one (§7.4).

## 8. Budgets reconciliation

**The ceiling is `13` §7.2's, and it is cited, not restated.** `09` §11.3 already performs the arithmetic that its per-class budgets sum inside that ceiling, and **this document does not repeat it**: §8 shows only what the **roster** adds, which is a different question — not "does a worst-case frame fit" but "does this list of concrete objects produce a set of budgets that `09` §11.3's table can serve."

### 8.1 The roster maps onto `09` §11.3's rows

| Class (§2.2) | Objects in §4 | `09` §11.3 row used |
|---|---:|---|
| `player` | 3 | Player |
| `basic_enemy` | 3 (`basic_crawler`, `fast_skitter`, `treasure_imp`) | Basic enemy |
| `tank_enemy` | 1 (`tank_bulwark`) | Tank enemy |
| `ranged_enemy` | 1 (`ranged_spitter`) | Ranged enemy |
| `explosive_enemy` | 1 (`explosive_bloom`) | Explosive enemy |
| `elite` | 2 | Elite |
| `boss` | 2 | Boss |
| `projectile` | 2 named + open set | Projectile |
| `orb` | 2 | XP orb / heal globe |
| `summon` | 0 concrete | Summon |
| `prop` | 8 recipe kinds, not counted | Prop (decoration) |
| `portal` | 1 | Portal |
| **Named, individually-id'd objects** | **18** | |

**`basic_enemy` has three objects.** §4.2 has exactly **three** `basic_enemy` rows — `basic_crawler`, `fast_skitter` and `treasure_imp`; `tank_bulwark`, `ranged_spitter` and `explosive_bloom` are their own classes and have their own rows here. The club of six is `09` §11.3's *enemy* budget family, not one class, and §4.10 above prints "Enemy archetypes | **6**". **Sum check:** 3 + 3 + 1 + 1 + 1 + 2 + 2 + 2 + 2 + 0 + 1 = **18**, which is the total §4.10 and §8.3 both state. The projectiles-by-ability open set and the prop kinds are not counted as objects because they resolve by rule rather than by enumeration (§4.5, §4.8).

**Every object in §4 lands on an existing `09` §11.3 row. No object in this roster requires a new budget row.** That is the reconciliation this document owes: it introduces no class that `09` §11.3 has not already budgeted, and therefore adds **no new term** to whatever arithmetic `09` §11.3 already performed against `13` §7.2.

### 8.2 The two ways the roster could invalidate `09` §11.3's arithmetic

**Neither is triggered by this roster**, and both are stated because a future roster could trigger them:

1. **A new class with no budget row.** If an object arrives whose `class` is not in §2.2's enum, it has no `lod0TriBudget` from `09` §11.3 and the derived-field rule of §2.3 cannot resolve. **Remedy: `09` §11.3 gains a row** — never a number typed into a §4 record. Not triggered: §4's 18 objects use 11 of the 12 existing rows and the twelfth (`summon`) is unused only because no summon record exists yet (`§4.7`).
2. **An object that exceeds its row's budget.** A boss at 30,000 tris is legal as an *object* and illegal against `09` §11.3's Boss row. **Remedy: IV-6 rejects at intake.** The per-asset budget is what makes the `13` §7.2 ceiling a planning target rather than an accident; `09` §11.3 already states the precedence — "if a per-asset budget and `13` §7.2 conflict, `13` §7.2 wins and LOD/density absorb the difference".

### 8.3 What this document does not compute

- **It does not re-derive `13` §7.2's ceiling** or check a worst-case frame against it. That arithmetic exists in `09` §11.3 and its measured enforcement is `14-testing.md`'s gate A8 on `13` §10's stress scene.
- **It does not sum triangles across the roster into a frame figure.** A frame's triangle load depends on *how many of each object are alive at once*, which is `13` §3's caps and `06` §7's spawn director — not on the roster, which is a list of distinct assets.
- **It does not own any draw-call, memory or entity number.** `13` §7.1/§7.6 and §3 own those.

**The one roster-level statement that is legitimately this document's:** *the MVP's 18 concrete objects fit inside the classes `09` §11.3 already budgeted*, so no new budget arithmetic is owed by this roster. A future object that does not fit is a §8.2 case, escalated, not absorbed.

---

## 9. What this document does not own

In the style of `11` §12 and `09` §14:

- **The GLB authoring contract** — units, axes, pivot, scale, clip names, material/texture/bone caps, and the per-class triangle budgets → `09-presentation.md` §11.3. This document **keys against** it and prints none of it.
- **The per-entity-class rendering strategy and the instancing decision** (which classes are `InstancedMesh`, which are `SkinnedMesh`, the ≤24 threshold behaviour) → `09` §3, `13` §7.4.
- **The folder layout and file-naming convention** under `public/assets/` → `09` §11.1, §11.2. `glbPath` here is *derived* from it.
- **The failure fallback** when a conforming asset is absent or corrupt at load time → `09` §11.9.
- **The placeholder strategy** (that greybox primitives are the shipped MVP art, and the "prototype art" labelling obligation) → `09` §11.10.
- **Every collision dimension** — `PLAYER_CAPSULE_*`, the per-archetype capsule table, `PROJECTILE_PROBE_RADIUS_M`, `ORB_RADIUS_M` → `01-core-rules.md` R-2.7, R-11.2, R-9.2. This document binds an object to a rule ID; it never types the metre value.
- **Which enemies, elites and bosses exist, and what they do** → `06-enemies-bosses.md` §2.3, §6, §9, §11; **the regions, arenas, hazards, prop slots and portals** → `07-world-stages.md`.
- **The content records and the `modelId` string keys** → `11-content-schemas.md` §5.1 (character), §5.7 (enemy), §5.8a (elite), §5.9 (boss), §5.2 (summon). This document consumes those keys; it does not author, rename or validate them.
- **The frame/draw-call/texture-memory/pool/draw budgets and the degradation tiers** → `13-performance.md` §7, §3, §9.
- **The module map, layer rules and public-API policy** → `10-modules.md`. §2.4's recommendation that this table is not a runtime registry is a §3-conformance suggestion, and the placement decision is `10`'s.
- **The art direction and the palette** — what a creature *looks* like, and every tint token → `09` §10. §5.2's tint tokens are names this document proposes; the colours are `09`'s.
- **The import pipeline itself** — accepted source formats, the normalisation steps, the per-asset manifest, the toolchain, and the intake error taxonomy → `09` §11.4–§11.6. §7 here is a citation of them plus the two roster-dependent checks `09` cannot make.
- **The tests and CI gates** that enforce intake → `14-testing.md`; **the phase that ships an asset** → `15-roadmap.md`.

This document owns only: the **object spec record** and its derived/owned field split (§2), the **per-object dimensions and their relation to the collision capsule** (§3), the **MVP roster** and its ids-as-sourced (§4), the **placeholder build sheet** (§5), the **swap contract** (§6), and the **per-object join into the import pipeline** — the IV-1…IV-15 intake gate and the swap-updated fields (§7).

---

## 10. Deferred (needs a decision)

One line each. Items marked `[DEFAULT]` used a default inline; the rest are gaps this document **recorded rather than filled**.

**Stable ids.** Every item carries a permanent **`D-<n>`** id, assigned once and never reused or renumbered (`AGENTS.md` §1: ids are permanent). The ids exist because `11` §5.18 cites this list by id — `11` cites **D-1**, **D-4**, **D-5**, **D-6**, **D-7**, **D-9**, **D-10**, **D-16** and **D-17** — and before this change the list was numbered positionally with a stray `0.` item sitting between 2 and 3, so every cross-document reference resolved to nothing (or, worse, to the wrong item). **The id, not the position, is the citation target.** An item that is resolved keeps its id as a tombstone pointing at the resolution; it is not deleted and its id is not recycled.

**`D-*` → item map, and what each is cited for:**

| Id | Item | Cited by `11` §5.18 for |
|---|---|---|
| `D-1` | `OBJ_MESH_HEIGHT_FRAC_DEFAULT` | `visualBoundsM.height` derivation |
| `D-4` | the shared player placeholder extents | `emberling`'s `visualBoundsM` |
| `D-5` | ownership of the object spec record (§1.3) | where the record lives |
| `D-6` | the table stays document data, not a runtime registry (§2.4) | whether the join is a runtime lookup |
| `D-7` | the FBX/import toolchain | the converter's tool choice |
| `D-9` | no enemy `modelId` is fixed | why `basic_crawler.modelId` is `TBD` |
| `D-10` | no other `modelId` is fixed | the same, for the remaining objects |
| `D-16` | `guardian_rootbeast` vs `guardian_verdant` | the boss-name discrepancy |
| `D-17` | `grunt_melee` is off-roster | why `grunt_melee`/`mdl_husk` is not used |

**The id is not the position, and four items are deliberate proof of it.** Items 14–17 carry ids `D-16`, `D-17`, `D-14`, `D-15` respectively, because `11` §5.18 had already used `D-16` for the boss-name discrepancy and `D-17` for `grunt_melee` before this list had ids at all — and a citing document's established meaning wins over a tidier numbering. **Do not "fix" the offset**: renumbering those four to restore positional neatness would silently repoint two live citations in `11`, which is exactly the defect class this section exists to close. `AGENTS.md` §1's rule applies — an id is permanent and is never reused or renumbered.

**`D-3` is `RESOLVED`** (the `modelId` join) and keeps its id so references resolve.

1. **`D-1` — `OBJ_MESH_HEIGHT_FRAC_DEFAULT = 0.9`.** §3.3 — the one tunable governing mesh height relative to a capsule where no absolute height is recorded. **New (this document)**; needs confirmation at first playtest. *(Cited by `11` §5.18 for the `visualBoundsM.height` derivation.)*
2. **`D-2` — the import tool choice — now owned by `09`, not here.** `09` §11.4.4 names **glTF-Transform** (primary normaliser), **Blender headless** (primary for FBX, plus pivot/clip work) and **FBX2glTF** (documented FBX fallback), and `09` already records that "which FBX tool is primary is a tool choice the owner has not ratified". **This document defers to that item rather than raising a second one.** No action for `16`.
3. **`D-3` — RESOLVED: the `modelId` join.** `modelId` joins an `ObjectSpec` to the content records that carry `11` §5.1/§5.7/§5.9's `modelId`. **Resolved as option (a)**: `modelId: string | "TBD"` is declared in §2.1's interface, keeping `objectId` as the content id and making the join explicit. `"TBD"` is legal for `status: placeholder` and a hard intake failure for `status: final`. Chosen over option (b) (`objectId` *is* the `modelId`) because (b) would silently change what `objectId` means for content objects, and `AGENTS.md` §8's smallest-reversible-option rule favours an added field over a redefinition. Items `D-9` and `D-10` remain open and are unaffected — they are about missing *values*, not a missing field.
4. **`D-4` — `OBJ_PLAYER_W_M`, `OBJ_PLAYER_D_M`, `OBJ_PLAYER_H_M`, `OBJ_PLAYER_MARKER_M`.** §5.1 — the player placeholder's dimensions. The **collider** is `R-2.7`'s; these are the *mesh* targets. **New (this document)**, proposed `[DEFAULT]`. *(Cited by `11` §5.18 as the shared player extents.)*
5. **`D-5` — ownership of the object spec record.** §1.3 recommends the *schema* move to `09` §11.3a with the *roster* staying here. **Needs a decision** from the owner (or a `09`/`11` coordination call, `AGENTS.md` §1); not actioned by this document.
6. **`D-6` — whether §2.4's table becomes a build-time JSON.** §2.4 recommends **no** runtime registry entry. **Needs `10`/`11` to confirm** if an `objectSpecs/` content file is wanted; a runtime read would create a second source of truth for `glbPath`.
7. **`D-7` — the FBX/import toolchain.** `09` §11.4.4's tool choice, deferred to `09`'s own Deferred item 10; this document raises no second item. Recorded here because `11` §5.18 cites `D-7` for it.
8. **`D-8` — `OBJ_MUZZLE_LEN_M`.** §5.1 — the ranged placeholder's facing muzzle. **New (this document)**; exists only so a ranged unit's forward is readable in greybox.
9. **`D-9` — RESOLVED: enemy `modelId`s.** §4.2 — every enemy record carries `presentation.modelId` in content (`src/content/enemies/<id>.ts`), and §4.2 prints them. *(Cited by `11` §5.18 for `basic_crawler.modelId`.)*
10. **`D-10` — no `modelId` for either elite, either boss, any projectile, orb, prop or the portal.** The creatures' keys are fixed in content (§4.1). The rest carry no `modelId` in content, across `11` §5.8a/§5.9. **Needs `11` to author.** The `objectId`s are fixed; the keys are not.
11. **`D-11` — RESOLVED: `elite_stormshell`'s base archetype is `tank_bulwark`.** §4.3 — `06` §2.3 and R-11.20 name it, and the record's `baseArchetypeId` carries it. `11` §5.8a's example still names `shellback_brute`; that is `11`'s example to reconcile.
12. **`D-12` — no concrete summon object exists.** §4.7 — `04` §7.1's `verdant_maw` describes a summon but gives no `SummonDef.summonEnemyDefId`; `13` §10 needs a summon ability but names none. **Needs `04`/`11` to author the summon's `EnemyDef`.** The mechanism is specified; the object is not.
13. **`D-13` — RESOLVED: prop ids.** §4.8 — the prop kinds are the recipe ids in `render/models/recipes/objects/props.ts`. The MVP has no interactive objects and the region record has no field for them (`07` §2.2).
14. **`D-16` — `guardian_rootbeast` vs `guardian_verdant`.** §4.4 — `01`/`06`/`09` say `guardian_rootbeast`/Rootbeast; `11` §5.9's example says `guardian_verdant`/"The Rootbound" with `mdl_rootbound`. This roster follows the three-document majority. **Needs `11` to reconcile its example.** Not resolved here.
15. **`D-17` — `grunt_melee` is off-roster.** §4.2 — it appears as `11` §5.7's and §5.10's example but is absent from `06` §2.3's MVP roster. **Needs `06` to state whether it is an MVP archetype.** If yes it gains an object record with no further decision.
16. **`D-14` — the orb entity's collision primitive.** §4.6 note ³ — `R-2.7` says pickups are AABB; `R-9.2` says orbs have "sphere radius `ORB_RADIUS_M`". **Resolved in favour of `R-2.7`**: the entity is `AABB`, the collection test is `R-9.2`'s radius test, and `03` §5 corroborates both. **What remains open is narrow:** whether `R-2.7`'s one-word "pickups" was intended to cover orb entities or only static props, and whether the AABB's extent is `2 × ORB_RADIUS_M` on each axis. **Needs an `01` clarification** of that; the shape decision is no longer in doubt.
17. **`D-15` — `heal_globe`'s size.** §4.6 — `R-9.3` fixes its drop chance and heal amount but no radius; the collection test borrows `ORB_RADIUS_M`. **Needs an `01` value** if it should differ. `[DEFAULT]` `ORB_RADIUS_M`.
18. **`D-18` — RESOLVED: the tint token list.** §5.2 — the palette tokens are `09` §10.8's (`render/models/palette.ts`). The §5.1 greybox tints apply only to an object without a recipe.
19. **`D-19` — the placeholder/failure tint separation.** §5.2 — this document holds that a working greybox must **not** use `09` §11.9's warning colour, so a healthy prototype is not mistaken for a failed load. **Needs `09` to adopt**, or to state its own rule.
20. **`D-20` — the explosive/summon clip narrowing is a requested `09` §11.3 amendment.** §3.2 — this document's per-class defaults drop `attack` for `explosive_enemy` and `hit` for `summon`, but `09` §11.3's animation-naming row mandates `idle, move, attack, hit, death` with **no class exemption**, and §2.3 makes `requiredClips` a **derived** field. §2.3 also says only `09` may change that contract. **This is therefore a hand-off to `09`, not a change this document may make silently.** The requested amendment is: exempt `explosive_enemy` from `attack` (its fuse is a telegraph, `09` §8, and `R-11.10` makes the body itself the detonation — there is no melee swing to animate) and exempt `summon` from `hit` (`R-5.16` summons are short-lived and need no hit reaction). Until `09` rules, §3.2's rows stand as *this document's requested defaults* and intake (IV-4/IV-5) enforces §3.2 — a divergence from `09` §11.3 that is **labelled here rather than hidden**. If `09` declines, §3.2's two rows are corrected to the full five-clip set and `D-20` closes with that outcome.
21. **`D-21` — `OBJ_PORTAL_RADIUS_M`, `OBJ_PORTAL_HEIGHT_M`.** §4.9/§5.1 — **no doc fixes the portal's size** (`R-13.4` governs spawn/activation, `07` §9.2 placement, `07` §9.4 the charge visual). The only objects in this roster with **no upstream owner** for their dimensions. **New (this document)**, proposed `[DEFAULT]`.
22. **`D-22` — automating intake validation.** `09` §11.5 owns the check set and its error taxonomy; this document adds **IV-1…IV-15** (§7.4). The per-object half of the gate needs the roster and therefore cannot live in `09` alone. **Needs a decision** on where the `16`-owned `IV-*` rows are implemented — a build script, or a CI step — and whether they run from Phase 0 or from the first real (non-greybox) asset (`AGENTS.md` §5 forbids building the module early). `[DEFAULT]` the latter.
23. **`D-23` — the `class` enum collision between `09` §11.6.1 and §2.2.** `09`'s per-asset manifest carries a coarser `class` (`player`/`enemy`/`elite`/`boss`/`summon`/`projectile`/`prop`/`portal`/`map`) than this document's §2.2, which splits `enemy` into the four budget classes `09` §11.3's table actually gives rows for. **Needs a `09`/`16` coordination decision** on which enum is authoritative; until then this document treats §2.2's finer enum as the budget-row selector and `09`'s token as the manifest field, with **IV-15** checking consistency between them.

---

---

## 11. Traceability

| Owned element | Where defined | Consumed by |
|---|---|---|
| `ObjectSpec` record | §2.1 | intake validation, the artist brief, §4 |
| Derived/owned field split | §2.3 | the no-drift rule; review of any §4 edit |
| Collision-is-authoritative rule | §3.1 | §3.3, §3.4, IV-10 |
| Per-class placeholder defaults | §3.2 | §5.1 |
| `OBJ_MESH_HEIGHT_FRAC_DEFAULT` | §3.3 | §3.4; `D-1` |
| MVP roster (18 concrete objects) | §4 | the asset plan; `15-roadmap.md`'s asset tasks |
| Projectile-by-ability rule | §4.5 | any new `deliveryKind: "projectile"` ability |
| Summon-by-`EnemyDef` rule | §4.7 | any new `deliveryKind: "summon"` ability |
| Placeholder build sheet | §5.1 | the greybox pass |
| Placeholder/failure tint separation | §5.2 | §5.1; `D-19` |
| Swap contract (frozen set, procedure, checklist) | §6 | every model replacement |
| Import pipeline (formats, conversion, validation) | §7 | the intake script; `D-2`, `D-7`, `D-22` |
| Intake gate IV-1…IV-15 | §7.4 | the intake script; `D-22`. Cited by `11` §5.18.4 |

**Rule IDs cited by this document, and what each is cited for:** R-2.7 (collision primitives and the player/projectile volumes), R-5.16 (summon cap and semantics), R-9.2 (orb radius), R-9.3 (drops, heal globe), R-11.2 (the per-archetype capsule table — the source of every enemy/elite/boss dimension), R-11.10 (explosive fuse and detonation), R-11.18 (elite promotion), R-11.20 (the two MVP elite types), R-12.10 (boss CC immunity; no object consequence, cited for completeness), R-13.4 (portal spawn/activation), R-18.16 (a missing asset never alters sim state).

**Rule IDs owned by this document: none.** It introduces no `R-*` number and no numeric rule. Its new values are presentation tunables in the `OBJ_*` namespace, listed in §10.

---


---

## 12. Procedural model recipes (P1.5)

The model set for the look of `09` §10.7. Each recipe builds one merged geometry (`09` §11.11) and is registered under its mesh-kind lane. `ObjectSpec` rows keep `status: placeholder`: a recipe is a placeholder for a GLB, not final art, and the swap contract (§6) holds. Creatures are cute familiars; every enemy, elite and boss is a demon (`DECISIONS.md` D-30). Names are display strings; ids are unchanged.

**Units.** `W` is the collider's width `2 × radius` and `H` its full height, read from the object's row: `R-2.7` for the creatures, `R-11.2` for each demon. A part's size is `(×W, ×H, ×W)` and its offset is `(×W, ×H, ×W)` from the feet centre, `+Z` forward, so the silhouette's lateral extent covers the collider by construction (`09` §3.4) and no gameplay number is restated here. The union of the parts must reach at least `W` laterally and may overhang `H`. Part colours are `09` §10.8 tokens. Triangle budgets are `09` §11.3's class rows. Every unit recipe has an `ink` outline (`09` §10.9); `anim` values are the multipliers of `09` §10.10 (`bobHz` in Hz, the rest unitless). Pickups, projectiles, props and the portal have `waddle` 0.

**Jointed characters (`23`).** The three creatures and the regular demons are jointed (`R-27.2`): the tables below give the torso and head, and the arms, legs and tail are authored with `recipes/rig.ts` against the same `W` and `H`, the upper body standing the rig's `lift` above the ground. A creature's hand anchor below is where its arm's hand ends, so the prop is unchanged. Collider coverage (`09` §3.4) and the pivot are unchanged. The part tables below are the rest pose.

### 12.1 Mesh-kind lanes

Lane values are `MESH_KIND` in `core/contracts/mesh-kind` and are extended by appending, never renumbered.

| Lane | Constant | Model (`objectId`) |
|---|---|---|
| 0 | `UNSPECIFIED_OR_PROJECTILE` | `bolt_friendly` (also the fallback for an unknown lane) |
| 1 | `ENEMY_BASIC` | `basic_crawler` |
| 2 | `ENEMY_ELITE` | `elite_alpha` |
| 3 | `BOSS` | `guardian_rootbeast` |
| 4 | `PLAYER` | `emberling` |
| 5 | `XP_ORB` | `xp_orb` |
| 6 | `HEAL_GLOBE` | `heal_globe` |
| 7 | `ENEMY_FAST` | `fast_skitter` |
| 8 | `ENEMY_TANK` | `tank_bulwark` |
| 9 | `ENEMY_RANGED` | `ranged_spitter` |
| 10 | `ENEMY_EXPLOSIVE` | `explosive_bloom` |
| 11 | `ENEMY_TREASURE` | `treasure_imp` |
| 12 | `ELITE_STORMSHELL` | `elite_stormshell` |
| 13 | `BOSS_FINAL` | `finalboss_rootheart` |
| 14 | `PLAYER_AQUAFIN` | `aquafin` |
| 15 | `PLAYER_THORNBACK` | `thornback` |
| 16 | `PROJECTILE_HOSTILE` | `bolt_hostile` |
| 17 | `LOOT_GEAR_COMMON` | `loot_gear_common` |
| 18 | `LOOT_GEAR_RARE` | `loot_gear_rare` |
| 19 | `LOOT_GEAR_EPIC` | `loot_gear_epic` |
| 20 | `LOOT_GEAR_ULTIMATE` | `loot_gear_ultimate` |
| 21 | `LOOT_EMBER_SHARD` | `loot_ember_shard` |
| 22 | `LOOT_AETHER_CORE` | `loot_aether_core` |
| 23 | `GOLD_COIN` | `gold_coin` |
| 24 | `GOLD_POUCH` | `gold_pouch` |
| 25 | `GOLD_HEAP` | `gold_heap` |
| 26 | `LOOT_LODESTONE` | `loot_lodestone` |
| 27 | `LOOT_MENDING_SIGIL` | `loot_mending_sigil` |

The sim maps an enemy by its `EnemyDef` id, a boss by its `BossDef` id and the player by its creature's ultimate ability id (`LANE_BY_ENEMY_ID`, `LANE_BY_BOSS_ID`, `LANE_BY_CREATURE_ULTIMATE_ID` in `sim/snapshot/mesh-kind-lanes.ts`).

### 12.2 Creatures (3 familiars)

`W`, `H` from `R-2.7`. The head is at least `PRES_CHIBI_HEAD_FRAC` of the model's height.

**Held props and hand anchors (`09` §15.5, `R-20.1`).** Each creature holds its class's prop, merged into its geometry (`render/models/recipes/familiars/props`). A *hand anchor* is the prop's grip point, in the same `(×W, ×H, ×W)` fractions as a part offset; the prop's parts are offsets from it. Props use the tokens `bark` (wood), `stone` (metal and string) and `fire` (the staff's flame) and the shield's `hero_warrior_tabard` face and `hero_warrior_trim` rim, so a prop never takes a creature-family token. The creature's body is unchanged and stays symmetric; the prop is the only asymmetry. The Warrior holds a kite shield (the character's left, `+x`, off hand) and a sword (right, `-x`), the default weapon type (`R-23.3`); the greatsword prop arrives with the equipped weapon type in branch B4.

| Creature | Class | Prop | Hand anchor |
|---|---|---|---|
| `aquafin` | Archer | bow | 0.62, 0.34, 0.30 |
| `emberling` | Mage | staff | 0.60, 0.32, 0.30 |
| `thornback` | Warrior | sword and shield | 0.66, 0.34, 0.35 |

| Prop part | Shape | Size | Offset from the anchor | Token |
|---|---|---|---|---|
| bow grip | cylinder | 0.05, 0.16, 0.05 | 0, 0, 0 | `bark` |
| bow limbs ×2, tilted ∓18° about X | cylinder | 0.04, 0.30, 0.04 | 0, ±0.20, 0.03 | `bark` |
| bow string | cylinder | 0.012, 0.62, 0.012 | 0, 0, −0.08 | `stone` |
| staff shaft | cylinder | 0.05, 0.78, 0.05 | 0, 0.18, 0 | `bark` |
| staff head | octahedron | 0.20, 0.16, 0.20 | 0, 0.62, 0 | `stone` |
| staff flame | sphere | 0.16, 0.13, 0.16 | 0, 0.62, 0 | `fire` |
| sword grip | cylinder | 0.05, 0.16, 0.05 | 0, 0, 0 | `bark` |
| sword guard | box | 0.30, 0.05, 0.07 | 0, 0.09, 0 | `hero_warrior_trim` |
| sword blade | box | 0.07, 0.62, 0.03 | 0, 0.42, 0 | `stone` |
| shield rim | cone | 0.46, 0.50, 0.06 | anchor, 0, 0, 0.08 | `hero_warrior_trim` |
| shield face | cone | 0.38, 0.42, 0.07 | anchor, 0, 0.01, 0.10 | `hero_warrior_tabard` |
| shield boss | octahedron | 0.14, 0.14, 0.08 | anchor, 0, 0.07, 0.15 | `hero_warrior_trim` |

**`emberling`** — a fire-fox cub. `anim`: bobHz 1.4, squash 1.0, cyclesPerM 0.5, lean 1.0, waddle 0.6.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| torso | sphere | 1.0, 0.34, 0.9 | 0, 0.24, 0 | `ember_body` |
| head | sphere | 1.15, 0.46, 1.05 | 0, 0.60, 0.05 | `ember_body` |
| ears ×2 | cone | 0.30, 0.22, 0.30 | ±0.38, 0.90, 0 | `ember_body` |
| muzzle | sphere | 0.42, 0.12, 0.36 | 0, 0.52, 0.50 | `ember_cream` |
| nose | sphere | 0.10, 0.05, 0.08 | 0, 0.55, 0.66 | `ink` |
| eyes ×2 | sphere | 0.17, 0.11, 0.10 | ±0.24, 0.62, 0.47 | `ink` |
| glints ×2 | sphere | 0.06, 0.04, 0.04 | ±0.22, 0.66, 0.52 | `ember_cream` |
| tail | cone, tilted −65° about X | 0.32, 0.46, 0.32 | 0, 0.34, −0.60 | `ember_flame` |
| tail tip | octahedron | 0.20, 0.20, 0.20 | 0, 0.48, −0.90 | `ember_flame` |
| paws ×4 | sphere | 0.24, 0.10, 0.24 | ±0.28, 0.05, ±0.22 | `ember_cream` |
| chest tuft | cone, pointing down | 0.34, 0.14, 0.20 | 0, 0.33, 0.40 | `ember_cream` |
| inner ears ×2 | cone | 0.16, 0.13, 0.16 | ±0.38, 0.89, 0.08 | `ember_cream` |
| cheek tufts ×2 | cone, tilted ∓70° about Z | 0.16, 0.16, 0.16 | ±0.56, 0.55, 0.10 | `ember_flame` |
| tail flame | octahedron | 0.12, 0.22, 0.12 | 0, 0.60, −0.92 | `ember_flame` |

**`aquafin`** — a finned water sprite. `anim`: bobHz 1.0, squash 1.3, cyclesPerM 0.45, lean 0.8, waddle 1.0.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| torso | sphere | 1.0, 0.36, 0.95 | 0, 0.26, 0 | `aqua_body` |
| belly | sphere | 0.7, 0.2, 0.6 | 0, 0.20, 0.30 | `aqua_pale` |
| head | sphere | 1.2, 0.48, 1.1 | 0, 0.62, 0.05 | `aqua_body` |
| gills ×4 (2 per side) | cone, tilted ∓50° about Z | 0.12, 0.26, 0.12 | ±0.62, 0.66 and 0.78, 0 | `aqua_fin` |
| dorsal fin | wedge | 0.12, 0.30, 0.50 | 0, 0.82, −0.10 | `aqua_fin` |
| eyes ×2 | sphere | 0.18, 0.12, 0.10 | ±0.26, 0.64, 0.48 | `ink` |
| glints ×2 | sphere | 0.06, 0.04, 0.04 | ±0.24, 0.68, 0.53 | `aqua_pale` |
| tail | wedge | 0.25, 0.28, 0.70 | 0, 0.28, −0.70 | `aqua_fin` |
| flippers ×2 | sphere | 0.30, 0.08, 0.22 | ±0.50, 0.10, 0.10 | `aqua_fin` |
| cheeks ×2 | sphere | 0.16, 0.04, 0.06 | ±0.42, 0.57, 0.42 | `aqua_fin` |
| crest stalk | cylinder, tilted 30° about X | 0.04, 0.14, 0.04 | 0, 0.92, 0.25 | `aqua_fin` |
| crest droplet | octahedron | 0.14, 0.10, 0.14 | 0, 0.99, 0.33 | `aqua_pale` |

**`thornback`** — a spined armour-shell cub. `anim`: bobHz 0.9, squash 0.7, cyclesPerM 0.4, lean 0.6, waddle 1.2.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| shell | sphere | 1.15, 0.42, 1.1 | 0, 0.28, −0.05 | `thorn_shell` |
| head | sphere | 1.0, 0.42, 0.95 | 0, 0.55, 0.35 | `thorn_body` |
| spines ×5 | cone | 0.22, 0.28, 0.22 | (0, 0.52, −0.30), (±0.30, 0.46, −0.15), (±0.32, 0.40, −0.45) | `leaf_light` |
| muzzle | sphere | 0.40, 0.12, 0.34 | 0, 0.48, 0.70 | `thorn_belly` |
| nose | sphere | 0.10, 0.05, 0.08 | 0, 0.50, 0.85 | `ink` |
| eyes ×2 | sphere | 0.17, 0.11, 0.10 | ±0.24, 0.60, 0.74 | `ink` |
| ears ×2 | sphere | 0.22, 0.16, 0.18 | ±0.40, 0.80, 0.30 | `thorn_body` |
| paws ×4 | sphere | 0.26, 0.10, 0.26 | ±0.30, 0.05, ±0.22 | `thorn_belly` |
| shell rim, tilted 90° about X | torus | 1.12, 0.50, 0.05 | 0, 0.20, −0.05 | `thorn_belly` |
| tail | cone, tilted −70° about X | 0.20, 0.22, 0.20 | 0, 0.14, −0.62 | `thorn_body` |
| tail spike | cone | 0.12, 0.10, 0.12 | 0, 0.24, −0.62 | `leaf_light` |

### 12.3 Demons (5 archetypes, the Gilded Imp, 2 elites, 2 bosses)

`W`, `H` from each object's `R-11.2` row (the Gilded Imp's from `R-19.7`). Horns are `demon_horn`, eyes `demon_glow` with `ink` pupils (`pupils` rows omitted below: each eye has an `ink` sphere 0.10, 0.07, 0.05 offset 0.05 forward). Silhouette classes stay distinct (`09` §10.2). Eyes and pupils use 8 radial segments; other curved parts use 10 (spheres), 8 (cones, cylinders, tori) or 6 (capsules). A row marked *spike* is built with 4 radial segments; a row marked *detail* is left out of the coarse level (`09` §11.11 rule 7). Rows after a model's first block are its detail pass. The bosses stay inside the heaviest basic-or-elite lane's triangle count (`09` §11.11 rule 8).

**`basic_crawler` — Gloomimp** (squat, wide-grinning). `anim`: bobHz 1.6, squash 1.1, cyclesPerM 0.55, lean 1.0, waddle 1.0.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| body | sphere | 1.15, 0.50, 1.0 | 0, 0.28, 0 | `demon_imp` |
| head | sphere | 1.25, 0.48, 1.1 | 0, 0.70, 0.05 | `demon_imp` |
| grin | sphere | 0.70, 0.08, 0.30 | 0, 0.58, 0.52 | `ink` |
| horns ×2 | cone, tilted ∓15° about Z | 0.16, 0.24, 0.16 | ±0.40, 0.96, 0 | `demon_horn` |
| eyes ×2 | sphere | 0.20, 0.14, 0.12 | ±0.28, 0.74, 0.50 | `demon_glow` |
| arms ×2 | sphere | 0.22, 0.20, 0.22 | ±0.62, 0.30, 0.15 | `demon_imp` |
| feet ×2 | sphere | 0.34, 0.10, 0.40 | ±0.30, 0.05, 0.10 | `demon_imp` |
| tail | cone, tilted −70° about X | 0.12, 0.35, 0.12 | 0, 0.20, −0.55 | `demon_imp` |
| fangs ×2 | cone, pointing down | 0.08, 0.08, 0.08 | ±0.14, 0.55, 0.60 | `demon_horn` |
| belly | sphere | 0.60, 0.24, 0.30 | 0, 0.26, 0.36 | `demon_horn` |

**`fast_skitter` — Flitfiend** (tall, thin, fin-winged). `anim`: bobHz 2.4, squash 1.6, cyclesPerM 0.8, lean 1.6, waddle 0.4.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| body | sphere | 0.80, 0.34, 0.70 | 0, 0.44, 0 | `demon_fast` |
| head | sphere | 0.95, 0.40, 0.90 | 0, 0.80, 0.05 | `demon_fast` |
| ears ×2 | cone | 0.14, 0.40, 0.14 | ±0.30, 1.0, 0 | `demon_fast` |
| eyes ×2 | sphere | 0.20, 0.14, 0.12 | ±0.24, 0.84, 0.45 | `demon_glow` |
| legs ×2 | capsule | 0.14, 0.34, 0.14 | ±0.20, 0.17, 0 | `demon_fast` |
| fins ×2 | wedge | 0.50, 0.30, 0.10 | ±0.60, 0.56, −0.10 | `demon_fast` |
| tail | cone, tilted −60° about X | 0.10, 0.40, 0.10 | 0, 0.30, −0.45 | `demon_fast` |
| upper wings ×2 | wedge, splayed ∓35° about Z | 0.40, 0.36, 0.06 | ±0.50, 0.78, −0.20 | `demon_fast` |
| ear tips ×2 | octahedron | 0.10, 0.12, 0.10 | ±0.30, 1.22, 0 | `demon_glow` |
| fang | cone, pointing down | 0.08, 0.10, 0.08 | 0, 0.70, 0.47 | `demon_horn` |

**`tank_bulwark` — Obsidian Brute** (a broad block). `anim`: bobHz 0.8, squash 0.5, cyclesPerM 0.35, lean 0.4, waddle 1.4.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| torso | box | 1.15, 0.50, 1.0 | 0, 0.40, 0 | `demon_tank` |
| shoulders ×2 | sphere | 0.40, 0.30, 0.40 | ±0.62, 0.58, 0 | `stone` |
| head | sphere | 0.80, 0.30, 0.75 | 0, 0.86, 0.10 | `demon_tank` |
| horns ×2 | cone, tilted ∓25° about Z | 0.20, 0.34, 0.20 | ±0.38, 1.04, 0 | `demon_horn` |
| eyes ×2 | sphere | 0.16, 0.10, 0.10 | ±0.22, 0.88, 0.40 | `demon_glow` |
| fists ×2 | sphere | 0.40, 0.30, 0.40 | ±0.66, 0.22, 0.20 | `stone` |
| legs ×2 | box | 0.40, 0.22, 0.50 | ±0.28, 0.11, 0 | `demon_tank` |
| back plates ×3 | cone | 0.30, 0.30, 0.30 | (0, 0.72, −0.45), (±0.30, 0.56, −0.45) | `stone` |
| jaw | box | 0.50, 0.08, 0.22 | 0, 0.76, 0.42 | `stone` |
| tusks ×2 | cone | 0.08, 0.12, 0.08 | ±0.17, 0.83, 0.50 | `demon_horn` |
| knuckle spikes ×2 | cone | 0.12, 0.14, 0.12 | ±0.66, 0.36, 0.25 | `demon_horn` |
| belt | box | 1.18, 0.06, 1.03 | 0, 0.20, 0 | `stone` |

**`ranged_spitter` — Bogcaster** (elongated snout). `anim`: bobHz 1.2, squash 0.8, cyclesPerM 0.5, lean 0.8, waddle 0.8.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| body | sphere | 1.0, 0.40, 0.9 | 0, 0.30, 0 | `demon_ranged` |
| pouch | sphere | 0.60, 0.20, 0.50 | 0, 0.22, 0.40 | `demon_glow` |
| head | sphere | 1.1, 0.38, 1.0 | 0, 0.70, 0.05 | `demon_ranged` |
| snout, tilted 90° about X | cylinder | 0.40, 0.30, 0.80 | 0, 0.68, 0.65 | `demon_ranged` |
| snout rim | cylinder, tilted 90° about X | 0.46, 0.34, 0.12 | 0, 0.68, 1.05 | `demon_glow` |
| ears ×2 | cone | 0.16, 0.26, 0.16 | ±0.40, 0.94, 0 | `demon_ranged` |
| eyes ×2 | sphere | 0.18, 0.12, 0.10 | ±0.30, 0.78, 0.40 | `demon_glow` |
| feet ×2 | sphere | 0.30, 0.10, 0.36 | ±0.26, 0.05, 0.05 | `demon_ranged` |
| bile sac | sphere | 0.60, 0.34, 0.50 | 0, 0.56, −0.48 | `demon_glow` |
| sac cap | cone | 0.14, 0.14, 0.14 | 0, 0.78, −0.50 | `demon_horn` |
| drip | octahedron | 0.12, 0.10, 0.12 | 0, 0.60, 1.08 | `demon_glow` |
| arms ×2 | sphere | 0.20, 0.16, 0.20 | ±0.55, 0.34, 0.20 | `demon_ranged` |

**`explosive_bloom` — Blastling** (a bulbous sac with a fuse). `anim`: bobHz 3.0, squash 2.0, cyclesPerM 0.9, lean 0.5, waddle 1.5. The windup glow is a separate additive overlay kind (`09` §3.1, §8).

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| sac | sphere | 1.25, 0.62, 1.25 | 0, 0.34, 0 | `demon_blast` |
| belt, tilted 90° about X | torus | 1.20, 0.12, 1.20 | 0, 0.34, 0 | `demon_glow` |
| fuse | cone | 0.12, 0.30, 0.12 | 0, 0.74, 0 | `demon_horn` |
| spark | octahedron | 0.14, 0.14, 0.14 | 0, 0.92, 0 | `demon_glow` |
| eyes ×2 | sphere | 0.22, 0.16, 0.12 | ±0.28, 0.42, 0.55 | `demon_glow` |
| mouth | sphere | 0.50, 0.08, 0.20 | 0, 0.28, 0.58 | `ink` |
| feet ×2 | sphere | 0.30, 0.10, 0.34 | ±0.30, 0.05, 0.10 | `demon_blast` |
| sepals ×4 | cone, splayed 55° outward | 0.14, 0.20, 0.14 | (±0.14, 0.68, 0), (0, 0.68, ±0.14) | `demon_blast` |

**`treasure_imp` — Gilded Imp** (a sack-carrying scamperer). `anim`: bobHz 2.2, squash 1.6, cyclesPerM 0.8, lean 1.4, waddle 0.6.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| body | sphere | 1.0, 0.40, 0.9 | 0, 0.30, 0 | `tint_imp_gold` |
| head | sphere | 1.1, 0.42, 1.0 | 0, 0.68, 0.05 | `tint_imp_gold` |
| ears ×2 | cone, tilted ∓60° about Z | 0.14, 0.40, 0.14 | ±0.55, 0.78, 0 | `tint_imp_gold` |
| horns ×2 | cone | 0.12, 0.18, 0.12 | ±0.28, 0.92, 0 | `demon_horn` |
| eyes ×2 | sphere | 0.20, 0.14, 0.12 | ±0.26, 0.70, 0.46 | `demon_glow` |
| sack | sphere | 0.70, 0.30, 0.60 | 0, 0.28, −0.55 | `bark` |
| coin, tilted 90° about X | cylinder | 0.30, 0.04, 0.30 | 0, 0.50, −0.55 | `flower_gold` |
| feet ×2 | sphere | 0.30, 0.10, 0.34 | ±0.26, 0.05, 0.05 | `tint_imp_gold` |
| spilled coins ×2 | cylinder, tilted 70° about X | 0.22, 0.04, 0.22 | ±0.20, 0.44, −0.50 | `flower_gold` |
| grin | sphere | 0.40, 0.06, 0.20 | 0, 0.58, 0.48 | `ink` |
| fangs ×2 | cone, pointing down | 0.08, 0.08, 0.08 | ±0.10, 0.56, 0.56 | `demon_horn` |

**`elite_alpha` — Gloomlord.** A Gloomimp grown regal: the same silhouette class scaled by the elite record's `presentation.scale` (`11` §5.8a), plus a crown. `anim`: bobHz 1.2, squash 0.8, cyclesPerM 0.45, lean 0.7, waddle 1.1. Parts: the `basic_crawler` parts, and a crown ring (torus 0.80, 0.16, 0.80 at 0, 0.98, 0, tilted 90° about X) with three cones (0.12, 0.24, 0.12 at (0, 1.06, 0.30) and (±0.30, 1.05, 0)), shoulder pads (sphere 0.42, 0.30, 0.42 at ±0.55, 0.52, 0), all `elite_gold`. The Gloomimp parts include its fangs and belly; the Gloomlord adds a cape (wedge 0.90, 0.50, 0.08 at 0, 0.42, −0.50, `demon_tank`) and a crown gem (octahedron 0.12 at 0, 0.98, 0.42, `demon_glow`).

**`elite_stormshell` — Thunderhorn.** A shelled demon crowned with lightning. Its base is `tank_bulwark` (§4.3), so the model is authored against that capsule. `anim`: bobHz 0.9, squash 0.6, cyclesPerM 0.4, lean 0.5, waddle 1.3.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| shell | sphere | 1.3, 0.60, 1.3 | 0, 0.40, 0 | `demon_tank` |
| plates ×4 | cone | 0.28, 0.26, 0.28 | (±0.40, 0.66, −0.20), (±0.30, 0.62, 0.30) | `stone` |
| head | sphere | 0.85, 0.30, 0.80 | 0, 0.84, 0.30 | `demon_tank` |
| horns ×2 | cone, tilted ∓30° about Z | 0.20, 0.40, 0.20 | ±0.38, 1.06, 0.30 | `demon_horn` |
| horn tips ×2 | octahedron | 0.14, 0.14, 0.14 | ±0.52, 1.28, 0.30 | `lightning` |
| crown bolts ×3 | octahedron | 0.12, 0.20, 0.12 | (0, 1.12, 0.30), (±0.20, 1.08, 0.30) | `lightning` |
| eyes ×2 | sphere | 0.16, 0.10, 0.10 | ±0.22, 0.86, 0.66 | `lightning` |
| feet ×2 | sphere | 0.34, 0.10, 0.40 | ±0.30, 0.05, 0.05 | `demon_tank` |
| shell rim, tilted 90° about X | torus | 1.32, 1.32, 0.06 H | 0, 0.22, 0 | `elite_gold` |
| tail | cone, tilted −70° about X | 0.18, 0.36, 0.18 | 0, 0.24, −0.62 | `stone` |
| tail bolt | octahedron | 0.12, 0.18, 0.12 | 0, 0.30, −0.86 | `lightning` |

**`guardian_rootbeast` — Rootbeast** (a thorned forest fiend). Outline `boss`. `anim`: bobHz 0.6, squash 0.4, cyclesPerM 0.25, lean 0.3, waddle 1.2. The renderer tints the instance by `bosses[].phase` (`09` §3.1), so no phase mesh exists.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| torso | sphere | 1.0, 0.42, 0.90 | 0, 0.36, 0 | `boss_main` |
| head | sphere | 0.72, 0.30, 0.66 | 0, 0.76, 0.12 | `boss_main` |
| brow ridge | box | 0.70, 0.06, 0.20 | 0, 0.82, 0.40 | `boss_dark` |
| antlers ×4 | cone, splayed ±25° about Z | 0.10, 0.26, 0.10 | (±0.18, 1.0, 0), (±0.34, 0.96, 0) | `boss_dark` |
| horns ×2 | cone | 0.12, 0.20, 0.12 | ±0.30, 0.94, 0.10 | `demon_horn` |
| eyes ×2 | sphere | 0.14, 0.08, 0.08 | ±0.18, 0.80, 0.46 | `boss_glow` |
| arms ×2 | capsule | 0.28, 0.34, 0.28 | ±0.62, 0.42, 0.15 | `boss_main` |
| fists ×2 | sphere | 0.34, 0.24, 0.34 | ±0.66, 0.22, 0.25 | `boss_dark` |
| legs ×2 | box | 0.34, 0.20, 0.44 | ±0.26, 0.10, 0 | `boss_dark` |
| back thorns ×5 | cone | 0.22, 0.32, 0.22 | (0, 0.76, −0.40), (±0.30, 0.64, −0.40), (±0.50, 0.50, −0.30) | `boss_dark` |
| chest core | icosahedron | 0.22, 0.10, 0.22 | 0, 0.40, 0.42 | `boss_glow` |
| vine belt, tilted 90° about X | torus | 1.0, 0.10, 0.90 | 0, 0.28, 0 | `leaf_dark` |
| tusks ×2 *(spike, detail)* | cone | 0.06, 0.14, 0.06 | ±0.14, 0.74, 0.42 | `demon_horn` |
| antler tines ×4 *(spike, detail)* | cone, splayed ±50° and ±55° | 0.06, 0.14, 0.06 | (±0.26, 1.10, 0), (±0.44, 1.04, 0) | `boss_dark` |
| leaf mane ×5 *(spike, detail)* | cone, splayed outward | 0.14, 0.20, 0.14 | (±0.36, 0.66, 0.02) at ±70°; (±0.30, 0.64, −0.20) at ±50° in `leaf_dark`; (0, 0.68, −0.26) tilted −60° about X | `leaf_light` |
| claws ×6 *(spike, detail)* | cone, pointing forward | 0.06, 0.12, 0.06 | (±0.58 / ±0.66 / ±0.74, 0.18, 0.44) | `demon_horn` |
| tail *(spike, detail)* | cone, tilted −60° about X | 0.12, 0.30, 0.12 | 0, 0.22, −0.50 | `boss_main` |
| roses ×4 *(detail)* | octahedron | 0.08, 0.06, 0.08 | (±0.42, 0.30, 0.25), (±0.30, 0.30, −0.36) | `flower_pink` |

**`finalboss_rootheart` — Rootheart** (a crowned archfiend around a glowing root-heart). Outline `boss`. `anim`: bobHz 0.5, squash 0.3, cyclesPerM 0.22, lean 0.25, waddle 1.0.

| Part | Shape | Size | Offset | Token |
|---|---|---|---|---|
| torso | sphere | 0.95, 0.40, 0.85 | 0, 0.38, 0 | `boss_dark` |
| heart core | icosahedron | 0.34, 0.14, 0.30 | 0, 0.42, 0.40 | `boss_glow` |
| head | sphere | 0.66, 0.26, 0.62 | 0, 0.78, 0.10 | `boss_main` |
| crown horns ×6 *(spike)* | cone | 0.10, 0.30, 0.10 | six on a ring of radius 0.28 at y 0.96 | `demon_horn` |
| crown ring, tilted 90° about X | torus | 0.62, 0.08, 0.62 | 0, 0.94, 0.10 | `elite_gold` |
| eyes ×2 | sphere | 0.14, 0.08, 0.08 | ±0.17, 0.80, 0.42 | `boss_glow` |
| wings ×2 | wedge | 0.80, 0.50, 0.08 | ±0.80, 0.62, −0.30 | `boss_main` |
| shoulder spikes ×2 *(spike)* | cone | 0.20, 0.36, 0.20 | ±0.58, 0.64, 0 | `boss_dark` |
| arms ×2 | capsule | 0.26, 0.34, 0.26 | ±0.58, 0.40, 0.15 | `boss_main` |
| claws ×2 | octahedron | 0.30, 0.22, 0.30 | ±0.62, 0.20, 0.25 | `boss_glow` |
| legs ×2 | box | 0.32, 0.20, 0.42 | ±0.24, 0.10, 0 | `boss_dark` |
| root coils ×3 | torus | 0.70, 0.06, 0.70 | 0, 0.10, 0 and tilted ±20° | `leaf_dark` |
| inner wings ×2 | wedge | 0.50, 0.34, 0.06 | ±0.62, 0.58, −0.36 | `boss_dark` |
| heart halo *(spike, detail)* | torus facing +Z | 0.44, 0.19, 0.03 | 0, 0.42, 0.45 | `boss_glow` |
| talons ×6 *(spike, detail)* | cone, pointing forward | 0.05, 0.10, 0.05 | (±0.54 / ±0.62 / ±0.70, 0.14, 0.42) | `demon_horn` |
| fangs ×2 *(spike, detail)* | cone, pointing down | 0.05, 0.10, 0.05 | ±0.10, 0.69, 0.40 | `demon_horn` |
| root tendrils ×2 *(spike, detail)* | cone, splayed ∓70° about Z | 0.10, 0.20, 0.10 | ±0.36, 0.08, 0.20 | `leaf_dark` |
| crown gems ×3 *(detail)* | octahedron | 0.07, 0.07, 0.07 | (0, 0.94, 0.42), (±0.20, 0.94, 0.34) | `boss_glow` |

### 12.4 Projectiles, pickups, portal, props, ground

Pickups and projectiles are unlit with no outline (`09` §10.9). Sizes are fractions of the colliding primitive's diameter `d` (`R-2.7`'s probe for projectiles, `R-9.2`'s orb radius for pickups); the visual stays at least the collider's size (`09` §3.4).

| Model (lane) | Parts | Token |
|---|---|---|
| `bolt_friendly` (0) | core sphere `1.0d`; shell sphere `1.4d`; tail wedge `0.9d × 0.9d × 2.2d` at `−Z` | core `physical`, shell white (the `tint` lane writes the element colour), tail white |
| `bolt_hostile` (16) | core sphere `1.0d` pale; shell sphere `1.4d` | shell `warning`, core `physical` |
| `xp_orb` (5) | gem octahedron `1.4d`; inner icosahedron `0.7d`; spins about Y and bobs | `orb_xp`, inner `physical` |
| `heal_globe` (6) | sphere `1.4d`; plus sign from two boxes `1.0d × 0.3d × 0.3d`; bobs | `orb_heal`, plus `flower_white` |
| `loot_gear_common` (17) | parcel: a box bundle, two crossing twine bands, a knot and two bow loops on top | body `drop.common`, twine `bark` |
| `loot_gear_rare` (18) | satchel: a rounded body (a squashed sphere) under a narrower box mouth, so it is wider at the bottom; a flap over the top and down the front, a buckle, a strap of two bars leaning in to a peak | body `drop.rare`, flap `bark`, buckle `flower_gold`, strap `ink` |
| `loot_gear_epic` (19) | banded chest: a box body, a flat lid, two upright bands and a lid seam band, a lock plate at the front | body `drop.epic`, bands `stone`, lock `ink` |
| `loot_gear_ultimate` (20) | ornate chest: a box body, a domed lid (a cylinder along X) with a lip over the front and back, eight corner caps (octahedra), a jewel at the front | body `drop.ultimate`, lid `bark`, caps `ink`, jewel `drop.core` |

Unlit with no outline, two touching parts in one token draw as one flat shape, so a gear container's lid, flap, strap, caps and jewel take tokens other than the body's. A container's front faces `−Z`, toward the follow camera at yaw 0 (`R-4.1`, `render/scene/camera-rig`), so it shows with reduced motion on.

`portal`: a torus ring of radius `OBJ_PORTAL_RADIUS_M`, a base cylinder, two crystal pillars (octahedra) beside it, and a face disc scaled by the charge fraction (`07` §9.4); tokens `sanctum_light`, `stone`, `sanctum_mid`, face `sky_horizon`. Outlined, an individual mesh (`09` §3.1).

Props (instanced per kind, each sized by its recipe's extents `(sx, sy, sz)` and placed by `PROP_CONFIG`'s hash scatter, `render/scene/props.ts`): **round tree** (trunk cylinder `0.2sx, 0.5sy` in `bark`; two crown spheres `0.9sx, 0.5sy` at `0.6sy` and `0.8sy` in `leaf_light` and `leaf_dark`); **rock** (icosahedron `sx, 0.8sy, sz`, `stone`); **bush** (three spheres of `0.6sx` in `leaf_light` and `leaf_dark`); **crystal cluster** for region 3 (three octahedra in `sanctum_light`); **flower dot** (`flower_pink`, `flower_gold`, `flower_white`: a sphere `0.3sx` in the matching `flower_*` token); **grass tuft** (three crossed wedges in `grass_mid`). Outlined except tufts and flowers.

The gear rows are R-24.7's containers (`DECISIONS.md` D-566); their sizes live in `render/models/recipes/objects/loot.ts`, inside `MODEL_LOOT_TRIANGLES_MAX` and `MODEL_PROC_PARTS_MAX` (R-27.5), and none is heavier than `gold_heap`, so the loot lanes' share of `13` §7.5's worst-case frame, and with it each tier's near-detail cap, is unchanged.

Ground and sky are `09` §10.9, not recipes.

### 12.5 Event and telegraph visuals

Built: the Star Fall ground circle, drawn by `render/world/decals.ts` from the snapshot's `telegraphs` rows, not a mesh-kind, and the falling star (a `flower_gold` octahedron, 1.4 times taller than wide, with a `flower_white` core and an ink edge), drawn with its trail and impact by the skill stage (`render/effects/skill-star-fall`, D-711). **Not built:** the blessing ring (a flat torus in `flower_gold` that follows the player).

### 12.6 What §12 deliberately does not do

It adds no `R-*` ID and restates no gameplay number: capsules, radii and caps are cited by row. Its sizes are presentation values in the `PRES_` register (`09` §10.10) and the fractions above. It asserts nothing about final art.
