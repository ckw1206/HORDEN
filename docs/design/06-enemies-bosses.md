# 06 — Enemies, spawning, and bosses

**Status:** authoritative for enemy AI, the spawn director, elites, and boss encounters. Complete for MVP; Survival scaling included.
**Owner layer(s):** L1 `content` (enemy/elite/boss/wave records, behaviour parameters) + L2 `sim` (behaviour modules, steering, spawn director, boss FSM, attack scheduler).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` (§2 world, §5 offense, §6 damage, §7 death, §8 status, §9 drops, §11 enemies/AI/spawning, §12 bosses, §14 time, §16 determinism), `docs/horden_spec_and_development_plan_init.md` v1.1 (§6, §7, §16, §20).
**Rule IDs owned:** all `R-11.*` (enemies, AI, spawning) and all `R-12.*` (boss encounters). Numbers owned by this document are the behaviour-module parameter *defaults* not already fixed in `01-core-rules.md`; those are marked `[06-*]` and are advisory content defaults, not rulebook constants.

This document cites `R-` IDs and never restates a rulebook number. Where it needs a value the rulebook does not fix, it either derives it (and shows the derivation) or marks it `[DEFAULT — see §Deferred]`.

---

## Purpose

Define, concretely and testably:

1. the **enemy definition model** and the MVP enemy roster (five basic types, two elites, one Guardian, one multi-phase final boss — init brief §20.1);
2. the **behaviour module system** (registry-keyed factories, per charter §2.4 and R-11.3) and its per-tick contract;
3. **steering and local avoidance** for open-arena crowds, including the explicit pathfinding prohibition;
4. **enemy attack execution** driven through the rulebook's offense model (R-5), not a parallel path;
5. the **elite system** (promotion and modifiers);
6. the **spawn director** (budget, placement, caps, session-phase gating), step-testable;
7. **wave/encounter composition** data and the single director that serves both Classic and Survival;
8. the **boss framework** (definition shape, FSM, phases, telegraphs, summons, CC rules, rewards);
9. **boss attack scripting** as data plus its deterministic scheduler;
10. the **MVP encounter list** and a **traceability table**.

---

## 1. Performance stance (binding)

**06.1.1 — Steering, never arena pathfinding, for basic enemies.** Simple enemies use steering + direct pursuit + local avoidance (R-11.4, R-11.8); full pathfinding across the arena is **not** used for basic enemies. *Reason (one line):* a survivor-style arena fields up to `MAX_ENEMIES_ALIVE` (R-11.14) simultaneously and an open arena gives a straight-line line-of-sight to the player, so a per-entity navigation mesh or flow field would spend the entire AI budget computing routes it does not need. This is binding: no basic or elite enemy may invoke a pathfinding service in the MVP.

**06.1.2 — Budget echo.** Every cap in this document that constrains cost is the rulebook's, cited not restated: concurrency `MAX_ENEMIES_ALIVE` (R-11.14), pool size `POOL_ENEMY_CAPACITY` (R-11.14), projectile cap `MAX_PROJECTILES_ALIVE` (R-11.14), think cadence `AI_THINK_INTERVAL_TICKS` (R-11.7), spatial-hash cell `SPATIAL_HASH_CELL_M` (R-2.10), spawn-cap saturation behaviour (R-18.4), pool-exhaustion behaviour (R-18.17). If a system here needs a new cap, it is added to `01-core-rules.md` first and cited back.

**06.1.3 — No per-enemy React components.** Enemies and bosses are instanced renderables driven from a read-only sim snapshot (charter §2.3, init brief §16.1). This document's contracts produce *data* the render layer consumes; it never dictates per-entity scene graph structure.

---

## 2. Enemy definition model

### 2.1 The `EnemyDef` record

An enemy is **content, not code** (charter §2.4, R-18.16): one data record plus a list of behaviour-module references. No `switch` on enemy kind exists outside the behaviour registry (charter §2.4).

```ts
interface EnemyDef {
  // identity
  id: EnemyDefId;                 // stable, e.g. "basic_crawler"
  displayName: string;            // original-IP name, player-visible
  tier: EnemyTier;                // "basic" | "fast" | "tank" | "ranged"
                                  // | "explosive" | "elite" | "miniboss"
                                  // | "guardian" | "finalboss"

  // presentation (consumed by 09-presentation; no sim effect)
  presentation: {
    modelId: ModelAssetId;        // pooled instanced mesh
    scale: number;                // uniform scale, default 1
    hitFlashColor: HexColor;      // on DamageDealt
    telegraphStyle?: TelegraphStyleId; // windup indicator look
    audioProfileId?: AudioProfileId;
  };

  // stats (block)
  stats: {
    maxHealth: number;            // HP; scaled by R-11.6 at spawn
    damage: number;               // per hit; scaled by R-11.6
    moveSpeed: number;            // m/s; scaled by R-11.6, capped R-11.6
    capsule: { radius: number; height: number }; // m, per R-2.7
    armorDR: number;              // contribution to defenderDR, R-6.4
    resistances: Record<Element, number>; // R-6.5, each in [floor, cap]
    poise: number;                // 0 = staggers; >=1 ignores stagger (R-11.11)
    knockbackResist: number;      // [0,0.9] for non-player scaling parity
  };

  // behaviour
  behaviours: BehaviourRef[];     // ordered module list, §3
  attack: null | {                // reference + overrides, §5; `null` = never attacks (R-19.7 treasure imp)
    windupS: number;              // R-11.10 for melee / R-12.6 for boss
    activeS?: number;
    recoveryS?: number;
    requiresTelegraph: boolean;   // true => telegraph must be visible whole windup
  } & (
    | { kind: "melee" }
    | { kind: "ranged"; projectile: AbilityDefId }  // resolved via R-5.8
    | { kind: "detonate"; fuseS: number; radius: number } // R-11.10 rush_detonate
  );

  // rewards / economy
  drops: {
    xpOrbCount: number;           // default 1; value by tier is R-9.1
    essenceDropChance: number;    // default 1.0 (R-9.3)
    lootTableId?: LootTableId;    // healGlobe etc., R-9.3
  };
  xpValue: number;                // per orb; MUST equal R-9.1 row for the tier
  essenceValue: number;           // per kill; MUST equal R-9.1 row for the tier

  // spawning
  spawn: {
    spawnCost: number;            // budget units, R-11.2 "spawnCost"
    spawnWeight: Record<RegionWeightKey, number>; // R-11.16 columns
    unlockAtRunTimeS: number;     // R-11.16 gate; 0 in MVP
    unlockRound: number;          // R-11.23 gate; 1 = spawnable from the first round
    directorEligible: boolean;    // false = spawned only by a round event (R-19.7); never in the R-11.16 draw
    minRegionIndex?: number;      // optional content gate (MVP: 0 = any)
    maxAliveOfType?: number;      // content-side concurrency guard per type
  };

  // flags required by the rulebook / systems
  flags: {
    contactDamage: boolean;       // explosive-type only (R-3.10)
    selfDetonates: boolean;       // explosive-type only (R-11.10)
    elitePromotable: boolean;     // may be promoted per R-11.18
    countsTowardConcurrency: boolean; // false for player summons (R-5.16)
    isBoss: boolean;              // uses the boss FSM, §7
    ccImmune: CcProfile;          // per R-12.10 for bosses; "none" for trash
  };
}
```

`tier` drives the XP/Essence/tier-score table (R-9.1) — the schema validator rejects a record whose `xpValue`/`essenceValue` disagree with its tier row, so the economy stays single-sourced.

### 2.2 Scaling and D

All non-boss stats scale at spawn via R-11.6 using the difficulty scalar `D` (R-11.5). Boss stats scale via R-12.11. This document adds no scaling term; region, round, time, level, and setting scaling all live in the cited formulas (R-11.5 with its round term R-11.22; R-12.11).

### 2.3 MVP enemy roster

Stats live in `01-core-rules.md` R-11.2 and are **cited, not restated**. The records below fix identity, presentation, behaviours, flags, and the content-side data R-11.2 does not carry. `spawnCost`, `spawnWeight`, capsule, and base stats are read from R-11.2's row for each archetype.

#### Basic tier

| id | displayName | tier | behaviours | attack | flags |
|---|---|---|---|---|---|
| `basic_crawler` | Gloomimp | basic | `[pursue_melee]` | melee (R-11.10) | `elitePromotable`, `ccImmune: none` |
| `fast_skitter` | Flitfiend | fast | `[pursue_melee]` (fast profile) | melee | `elitePromotable`, `ccImmune: none` |
| `tank_bulwark` | Obsidian Brute | tank | `[pursue_melee]` (slow profile), `poise: 1` | melee | `elitePromotable`, `poise` ignores stagger (R-11.11) |
| `ranged_spitter` | Bogcaster | ranged | `[kite_ranged]` | ranged projectile (R-5.8) | `elitePromotable`, `ccImmune: none` |
| `explosive_bloom` | Blastling | explosive | `[rush_detonate]` | detonate (R-11.10) | `contactDamage`, `selfDetonates`, `ccImmune: none` |

Notes:

- **Gloomimp** — the reference basic host. `pursue_melee` with default weights; the archetype every other basic is a parameter delta of.
- **Flitfiend** — same module, `moveSpeed` from R-11.2's fast row; behaviour treats speed as a first-class stat, no separate module.
- **Obsidian Brute** — same module; `poise` is set (R-11.2 tank is stagger-resistant per R-11.11) and its higher `spawnCost`/`spawnWeight` come from R-11.2/R-11.16.
- **Bogcaster** — `kite_ranged`; fires the shared `spitter_bolt` ability (a projectile, resolved through R-5.6 targeting and R-5.8 motion). Element Earth (R-11.2).
- **Blastling** — `rush_detonate`; reaches detonation range, fuses (R-11.10), detonates for `damage` in the explosive radius, then self-kills and drops normal rewards (R-11.10). Contact damage is tagged per R-3.10.

The roster's display names are **demon** names (the look is `09` §10): every archetype is a small or large demon, the three creatures stay cute familiars (`16` §12). Names are display strings only; the ids above are the content keys and do not change.

#### Event tier

| id | displayName | tier | behaviours | attack | flags |
|---|---|---|---|---|---|
| `treasure_imp` | Gilded Imp | basic | `[flee_low_hp]` with the flee threshold at its maximum (R-19.7), so it flees at all times | `null` (never attacks; `stats.damage` is 0) | `elitePromotable: false`, `directorEligible: false`, `countsTowardConcurrency: true`, `ccImmune: none` |

- **Gilded Imp** — spawned only by the `treasure_imp` round event (R-19.7), never by the director; its stats are the R-19.7 record, scaled by `D` like any non-boss (R-11.6). It takes an `Enemy` row, so it counts toward `MAX_ENEMIES_ALIVE` (R-11.14). Its Essence reward is banked by the event, not by `RewardTag` (R-19.7).

#### Elite tier

| id | displayName | base | eliteModifiers | flags |
|---|---|---|---|---|
| `elite_alpha` | Gloomlord | promoted from any basic (R-11.18) | one modifier from the pool (§6.2) | `poise: 1` (R-11.18), `ccImmune: elite` |
| `elite_stormshell` | Thunderhorn | promotion pool, second elite type | one modifier from the pool (§6.2) | `poise: 1`, `ccImmune: elite` |

R-11.1 already requires **two elite types** in the MVP and R-11.18 defines `elite_alpha` as the elite promotion modifier, so the rules are satisfied; what remains is purely **content** — the second elite, `elite_stormshell`, still needs its definition record authored (§2.3 defines it contextually; see the Deferred list). Both elites carry exactly one `EliteModifier` (§6), per R-11.3 ("base archetype behavior + exactly one EliteModifier"). Freeze immunity for elites uses `FREEZE_IMMUNITY_ELITE_S` (R-11.18).

#### Boss tier

| id | displayName | tier | FSM | behaviour |
|---|---|---|---|---|
| `guardian_rootbeast` | Briar Duke | guardian | `boss_fsm` (§7) | `pattern_scripted` phase scripts (§8) |
| `finalboss_rootheart` | Heartroot Archfiend | finalboss | `boss_fsm` (§7) | `pattern_scripted` phase scripts (§8) |

Mini-boss is listed in R-11.1 for completeness but **no MVP encounter spawns it** (R-11.19); it is deferred (§11).

---

## 3. Behaviour module system

### 3.1 Module interface

A behaviour module is a registry-keyed factory (`kind → factory(ctx)`), per charter §2.4 and R-11.3. A module receives an immutable definition context at spawn and returns a per-entity instance with the lifecycle below.

```ts
// factory: registered once, called per spawn
type BehaviourFactory = (ctx: BehaviourSpawnCtx) => BehaviourInstance;

interface BehaviourSpawnCtx {
  def: EnemyDef;            // resolved archetype record
  params: BehaviourParams;  // module-specific, validated against the schema
  world: WorldReadApi;      // read-only sim access (positions, alive, hash)
  rng: RngStream;           // STREAM_SIM, per R-16.1
}

// instance: one per living enemy, owned by EnemyAISystem
interface BehaviourInstance {
  readonly kind: BehaviourId;

  init(e: EntityHandle): void;

  // called every AI think tick (R-11.7), NOT every frame
  think(
    e: EntityHandle,
    input: BehaviourInput,
  ): BehaviourIntent;

  exit(e: EntityHandle, reason: ExitReason): void;
}

interface BehaviourInput {
  tick: number;
  selfPos: Vec3; selfVel: Vec3; selfFacing: Vec3;
  playerPos: Vec3; playerAlive: boolean;
  distanceToPlayer: number;
  selfHealthFraction?: number; // own health / maxHealth in [0, 1]; absent = full; read by flee_low_hp
  hasLineOfSight: boolean;    // MVP: always true unless in an obstacle shadow
  attackCooldownRemainingTicks: number;
  aggroState: "IDLE" | "ALERT" | "CHASE" | "ATTACK" | "RANGED_KITE"; // R-11.7
  neighbours: ReadonlyArray<Neighbour>; // from spatial hash, ascending index (R-2.11)
  memory: number;             // the module's per-enemy memory as its last intent left it (0 at spawn); hashed (R-16.5)
}

// per-tick OUTPUT: intent only, never mutation of transform
interface BehaviourIntent {
  desiredVelocity: Vec3;      // m/s, pre-integration target
  facing: Vec3;               // unit XZ direction
  attack: null | {            // an ATTACK REQUEST, resolved by the attack executor (§5)
    abilityRef: AbilityDefId;
    aim: Vec3;                // direction/point, per targeting strategy
  };
  stateChange?: "IDLE" | "ALERT" | "CHASE" | "ATTACK" | "RANGED_KITE";
  useSpecialAbilityId?: AbilityDefId; // summoner/charge activation hooks
  memory?: number;            // the new per-enemy memory; omitted leaves it unchanged. The movement system stores it on the AI record
}

A module keeps no per-entity state of its own: a hysteresis deadline or commit latch is read from `input.memory` and written back through `intent.memory` (one numeric slot, hashed with the AI record, R-16.5).
```

### 3.2 Registry

```ts
// sim/ai/behaviourRegistry.ts  (module: L2 sim)
const BEHAVIOURS: ReadonlyMap<BehaviourId, BehaviourFactory> = new Map([
  ["pursue_melee",  makePursueMelee],
  ["kite_ranged",   makeKiteRanged],
  ["charge",        makeCharge],
  ["rush_detonate", makeRushDetonate],
  ["strafe",        makeStrafe],
  ["flee_low_hp",   makeFleeLowHp],
  ["summoner",      makeSummoner],
]);
```

The map is the only place a behaviour `kind` is named (charter §2.4). An `EnemyDef` referencing an unregistered behaviour id fails **content validation at load** (R-18.16), never a runtime branch.

### 3.3 MVP module list

| id | purpose | key params (`[06-*]` defaults are advisory) | typical output |
|---|---|---|---|
| `pursue_melee` | seek the player and queue a melee attack in range | `stopRangeM` = attackRange (R-11.2 `[06-A]`), `repathJitterS` `[06-B] 0.2` | `desiredVelocity` = seek; `attack` when in range & cooldown ready |
| `kite_ranged` | maintain a band, retreat when too close | `bandMinM` `[06-C] 8.0`, `bandMaxM` `[06-D] 12.0`, `fireRangeM` = attackRange | seek/retreat velocity; fired projectile request |
| `charge` | wind up, then burst forward in a line | `chargeWindupS` `[06-E] 0.6`, `chargeSpeedMult` `[06-F] 2.5`, `chargeCooldownS` `[06-G] 5.0` | high `desiredVelocity` during active; telegraph during windup |
| `rush_detonate` | close, fuse, detonate, die | `detonationRadiusM` (R-11.10), `fuseS` = `EXPLOSIVE_FUSE_S` (R-11.10) | seek; `useSpecialAbilityId` = detonation at range |
| `strafe` | orbit a preferred arc while keeping distance | `orbitRadiusM` `[06-H] 6.0`, `orbitDirBias` `[06-I] ±1` | tangential + radial velocity blend |
| `flee_low_hp` | retreat below a health fraction | `fleeHpFrac` `[06-J] 0.25`, `fleeHysteresisS` `[06-K] 1.0` | inverse-seek velocity for the flee window |
| `summoner` | spawn adds on a cadence | `summonAbilityRef`, `summonIntervalS` `[06-L] 8.0`, `summonCap` = `BOSS_SUMMON_CAP` (R-12.12) | `useSpecialAbilityId` = summon when cap free |

Modules compose by **priority order** in `EnemyDef.behaviours`: the first module that returns a non-null `attack` wins the attack slot; velocity intents are summed and re-normalised (§4.2). An elite like `elite_stormshell` reuses `pursue_melee` plus one `EliteModifier` (R-11.3) and needs no bespoke module.

### 3.4 Intent vs application (binding)

**06.3.1 — Modules compute intent; the movement system applies it.** Behaviour modules **never** write a transform, velocity, or attack state directly. They return a `BehaviourIntent` (desired velocity, facing, attack request). `EnemyMovementSystem` integrates `desiredVelocity` through the steering/avoidance pipeline (§4) and writes transforms; `EnemyAttackExecutor` (§5) resolves the attack request through the offense model. This split is what makes the director and the FSM step-testable with no render context (charter §2.6).
*Reason:* intent is pure data; application is deterministic and ordered, so two enemies' behaviour can be unit-tested by asserting the returned intent against a fixture.

### 3.5 Recipe: adding a new behaviour

1. Add a `BehaviourId` literal and its `params` shape to `BehaviourParams` (the schema in `11-content-schemas.md`).
2. Implement `make<Name>(ctx): BehaviourInstance` in a **new file** under `sim/ai/behaviours/` returning intents only.
3. Add **one registry line** to `BEHAVIOURS` (§3.2).
4. Reference the id from an `EnemyDef.behaviours` entry.
5. Add a unit test asserting the intent for a fixed `BehaviourInput` fixture (charter §2.4: "adding a system = one new file + one registry line").

No existing file other than the registry changes. There is no `switch` on behaviour kind anywhere (charter §2.4).

---

## 4. Steering and avoidance

Enemy movement is exactly the pipeline of R-11.8: `normalize(desired + separation + avoidance) × moveSpeed`, integrated with the `moveTowards` accelerator at `ENEMY_ACCEL_MPSS` (R-11.8). This section fixes the primitives that feed those terms.

### 4.1 Steering primitives

| primitive | output | formula (XZ) |
|---|---|---|
| `seek(target)` | unit vector toward target | `normalize(target - pos)` |
| `arrive(target, slowRadius)` | scaled seek, decelerating near target | `seek × clamp(dist / slowRadius, 0, 1)` |
| `flee(target)` | inverse seek | `-seek(target)` |
| `separation(neighbours)` | repulsion sum | `Σ normalize(pos - n.pos) × SEPARATION_STRENGTH` for `n` within `SEPARATION_RADIUS_M` (R-11.8) |
| `wallSlide(normal)` | tangential component | `d - normal × dot(d, normal)` after collision (R-3.10 slide, shared model) |
| `wander(seed)` | low-magnitude drift | `rotate(facing, STREAM_SIM angle jitter)` — IDLE only |

`arrive` is used by `kite_ranged` and `strafe` to hold a band without oscillation; `pursue_melee` uses plain `seek` because melee wants to close hard (R-11.8 default is `normalize(targetPos - pos)`).

### 4.2 Combination and weighting

The final desired direction is the **normalised sum** of contributing intents (R-11.8), with per-module weights applied before the sum:

```
steer = Σ_i w_i × v_i
dir   = steer.magnitude < EPS_NORM ? zero : normalize(steer)   // R-18.18 guard
velTarget = dir × moveSpeed
```

Default weights (`[06-*]`): `desired = 1.0`, `separation = 1.0` (strength already inside the primitive, R-11.8), `avoidance = 1.0`. Summation order is **ascending neighbour index** (R-2.11, R-16.4) so float accumulation is reproducible.

### 4.3 Local avoidance and its budget

- **World avoidance** (R-11.8): one forward probe of `AVOID_PROBE_M` at the enemy's radius; if blocked, add a tangential component toward the freer side. Cost is **O(1)** per enemy per think tick — one ray/probe against `LAYER_WORLD` (R-2.8). That O(1) budget binds the probe path: a forward probe on the think tick plus two side probes taken once at a block onset, when the freer side is chosen.
- **Separation** (R-11.8): query the spatial hash (`SPATIAL_HASH_CELL_M`, R-2.10) for neighbours within `SEPARATION_RADIUS_M`; typical candidate count in a dense clump is O(k) with small k because the radius is under the cell size. Cost is **O(neighbours)** per enemy per think tick, not O(all enemies).
- **Think cadence**: all of the above runs on the AI think tick only — every `AI_THINK_INTERVAL_TICKS` (R-11.7) — staggered by `entityIndex % AI_THINK_INTERVAL_TICKS` (R-11.7), so per-tick think cost is ≈`aliveEnemies / AI_THINK_INTERVAL_TICKS`, not `aliveEnemies`. Integration (`moveTowards`, R-11.8) runs every tick but is branch-free arithmetic with no neighbour queries; it resolves its candidate against the `LAYER_WORLD` solids through the shared `sim/world` sweep — one resolution per move against the region's full solid set, two axis sweeps per resolution (X then Z), each visiting that set in full when its axis has displacement — the pattern the boss already ships. Those full-set visits are the admitted exception to the static-grid access rule (`07` §3.3); the **O(1)** budget above binds the think-tick probe terms, not this every-tick write.
- **Broad-phase only**: neighbour sets come from the spatial hash; no system iterates all entities to find neighbours (R-2.10, init brief §16.3).

Budget statement: with the concurrency cap at `MAX_ENEMIES_ALIVE` (R-11.14) and think staggered over `AI_THINK_INTERVAL_TICKS` (R-11.7), the worst-case neighbour-query count per tick is bounded by `MAX_ENEMIES_ALIVE / AI_THINK_INTERVAL_TICKS × k̄`, where `k̄` is mean neighbours within `SEPARATION_RADIUS_M`. This document invents no new cap; the concurrency and cadence constants are the rulebook's. The every-tick slide sweep visits the whole solid set; its cost is carried on the measured perf line against `13-performance.md`, and a measured sweep cost that shows there is answered by re-cutting the sweep onto the static grid (`07` §3.3), not absorbed.

### 4.4 Collision response

Enemies test `(LAYER_WORLD | LAYER_PLAYER | LAYER_ENEMY)` for movement collisions (R-2.8). Response is the shared slide model: correct out of penetration along the surface normal and remove the into-surface velocity component (R-3.10). Enemies are **not** blocked by the player capsule (R-3.10) — they may overlap the player so a swarm cannot body-block the survivor loop; only enemy attacks and tagged contact damage (explosive, R-3.10/R-11.2) deal damage. Enemy-vs-enemy contact resolves through separation (§4.1) rather than hard blocking, so crowds flow instead of jamming. The world an enemy collides with is the region's obstacles (`sim/world`'s `enemySolidsFor`): platforms and ramps are walkable surfaces an enemy crosses, never walls to it, so every surface the player can stand on stays enemy-reachable (`07` §4.4; `DECISIONS.md` D-451).

### 4.5 Unstick rules

An enemy is *stuck* when its horizontal displacement over the last `UNSTICK_WINDOW_TICKS` `[06-M] 30` ticks is below `UNSTICK_MIN_DIST_M` `[06-N] 0.1` m while its desired velocity magnitude exceeds `EPS_NORM`. On detecting stuck:

1. Apply a tangential nudge of `UNSTICK_NUDGE_MPS` `[06-O] 1.5` m/s for `UNSTICK_NUDGE_TICKS` `[06-P] 15` ticks in the direction of the freer avoidance side.
2. If still stuck after `UNSTICK_TIMEOUT_S` `[06-Q] 1.5` s, the enemy is **repositioned in place** to a valid ring position (R-11.15) when the region offers one: the same entity is set to the new placement — rows, targets, hp and the concurrency count carry over untouched (R-11.14) — so there is no second spend and no differential to credit. When the region offers no legal placement the release stays pending and the entity keeps waiting for the next placement pass; no despawn, no reward change (R-18.3 skip-and-keep). This is the minimal recovery and never places inside geometry (R-18.3).

Unstick state is per-entity and hashed, so a replay reproduces it.

### 4.6 Pathfinding policy (binding)

**06.4.1 — No pathfinding in the MVP.** Basic, fast, tank, ranged, explosive, and elite enemies **never** use pathfinding. If a future behaviour needs to route around a closed obstacle, the permitted alternatives are, in order: (a) ring/anchor spawn placement so enemies never start behind walls (R-11.15), (b) wall-slide + avoidance (R-11.8), (c) the unstick teleport (§4.5). A pathfinding service is **not** designed in and any addition requires a rulebook change first. This directly implements init brief §6.2 and R-11.4.

---

## 5. Enemy attack execution

**06.5.1 — Attacks ride the offense model; no parallel path.** An enemy attack is a player-agnostic use of the rulebook's ability machinery: it targets via R-5.6 (`targetFilter = "player"`), resolves motion/projectiles via R-5.8–R-5.11, and deals damage through the pipeline R-6. This document defines **no** enemy-only damage path; an enemy melee is an instantaneous instance per R-11.10, and an enemy ranged attack spawns a projectile per R-5.8.

### 5.1 Driving an attack

`EnemyAttackExecutor` consumes the `attack` request from a `BehaviourIntent` (§3.1) and:

1. **Gate**: succeeds only when `distanceToPlayer ≤ attackRange + RANGE_EPSILON_M` and the attack cooldown is ready and the enemy is in `CHASE`/`ATTACK` (R-11.9).
2. **Commit**: enters the windup window. During windup the enemy is **committed** (R-11.10) — movement intent is zeroed for the windup duration and the telegraph indicator is shown for its whole duration when `requiresTelegraph` (§5.2).
3. **Active**: at windup end the damage resolves — melee: one instantaneous instance to the player (R-11.10); ranged: spawn a projectile per R-5.8 with targeting already chosen; detonate: the explosive resolution of R-11.10.
4. **Recovery**: a short commit tail, then the cooldown starts.

Attack **interval vs cooldown** semantics are the rulebook's (R-5.3); enemy standard attacks default to an interval trigger at `attackInterval` (R-11.2), auto-firing while a valid target exists. Intervals never scale below `ENEMY_ATTACK_INTERVAL_FLOOR_S` (R-11.6).

### 5.2 Telegraph / anticipation

`attack.requiresTelegraph` is `true` for every attack whose damage is "high" (§8.4 defines high as ≥ the heavy threshold) and for all boss attacks (R-12.6). A telegraphed enemy attack shows its indicator for the **entire** windup window (R-12.6, init brief §7). Melee windup uses `ENEMY_MELEE_WINDUP_S` (R-11.10); explosive fuse uses `EXPLOSIVE_FUSE_S` (R-11.10); boss windups use the R-12.6 defaults with heavy override.

### 5.3 Range maintenance per archetype

| archetype | range behaviour |
|---|---|
| melee (basic/fast/tank/elite) | close to `attackRange` and hold via `stoppingRange` = `attackRange` `[06-A]`; do not overshoot into the centre |
| ranged (`ranged_spitter`) | `kite_ranged` holds the band (R-11.2 `attackRange` = fire range) and retreats when the player closes; fires from the band |
| explosive (`explosive_bloom`) | closes to `detonationRadius` (R-11.10), then fuses in place |
| boss | per-phase approach/range is scripted by the move list (§8.2) |

### 5.4 Interruption

An in-progress attack is interrupted by:

- **Stagger** — a melee/large hit applies `HIT_STAGGER_S` (R-11.11) unless `poise ≥ 1`; stagger interrupts a windup but **never** an already-active damage frame (R-11.11).
- **Stun/Freeze** — a stunned or frozen enemy cannot move or act (R-8.9, R-8.6); the windup aborts and the cooldown does not reset (cooldowns keep ticking, R-8.9).
- **Death** — entering `DYING` stops all action (R-7.6).
- **Boss phase change** — a boss's pending attack queue is cleared on `PHASE_TRANSITION` (R-12.5).

---

## 6. Elite system

### 6.1 Production: promotion versus definition

Elites are produced two ways (R-11.18):

1. **Promotion** — a normal spawn is promoted to `elite_alpha` with probability `ELITE_RANDOM_CHANCE` (R-11.18), carrying the base archetype's stats × `ELITE_STAT_MULT` (R-11.18).
2. **Guaranteed spawn** — the elite wave force-spawns `ELITE_WAVE_GUARANTEED_ELITES` elites at wave start (R-1.7, R-11.18).

Both paths yield a normal `EnemyDef` record (`elite_alpha` or `elite_stormshell`) reading its stats from a **base record** plus the stat multiplier — so `elite_alpha` is *a definition that points at a base archetype*, not a new class (charter §2.4). If the elite archetype is absent from the active registry, promotion is skipped and the normal spawn proceeds (R-18.14).

```ts
interface EliteDef {
  id: EliteDefId;                 // "elite_alpha" | "elite_stormshell"
  displayName: string;
  promotionOnly: boolean;         // true => never in the spawn-weight table
  statMultiplier: number;         // = ELITE_STAT_MULT (R-11.18) for promotion
  baseStatOverride?: Partial<Stats>; // absolute stats for a fixed elite (stormshell)
  poise: 1;                       // R-11.18
  freezeImmunitySOverride?: number; // = FREEZE_IMMUNITY_ELITE_S (R-11.18)
  modifierPool: EliteModifierId[]; // exactly one is rolled per spawn (R-11.3)
  rewardPremium: { healGlobeChance: number; /* = ELITE_HEAL_GLOBE_CHANCE, R-9.3 */ };
}
```

### 6.2 Elite modifier pool (data-declared)

A modifier is **data**, validated against the schema, applied by a generic applier — not a code branch (R-10.14 spirit: content over special cases).

```ts
interface EliteModifierDef {
  id: EliteModifierId;
  kind: "stat" | "aura" | "onDeath" | "behaviourOverride";
  params: Record<string, number | string>;
}

const MVP_ELITE_MODIFIERS: EliteModifierDef[] = [
  { id: "mod_volatile",  kind: "onDeath", params: { radiusM: 3.5, damageFrac: 0.5, element: "Fire" } },
  { id: "mod_warded",    kind: "stat",    params: { armorDRAdd: 0.25 } },
  { id: "mod_frenzied",  kind: "stat",    params: { moveSpeedPct: 0.30, attackIntervalPct: -0.15 } },
  { id: "mod_summoner",  kind: "behaviourOverride", params: { addBehaviour: "summoner" } },
];
```

Selection is deterministic: exactly one modifier is drawn from the pool using `STREAM_SIM` indexed in ascending modifier id (R-16.4). Only `mod_summoner` changes the behaviour module list (appends `summoner`); the others are applied by the generic modifier applier.

**Implementation status (gap notes).** Three modifiers ship as `EliteModifierDef` records in `src/content/enemies/elites/modifiers/`: `mod_volatile`, `mod_warded` and `mod_frenzied`, applied by a generic reader of their `params`. **`mod_summoner` is not shipped.** This section gives it no numbers: `params` names only `addBehaviour: "summoner"`, and §3.3's `summoner` row needs a `summonAbilityRef`, an interval and a cap that no rule fixes for an elite, and the module itself is not built. It needs a rulebook value set before it can be added (`DECISIONS.md` D-37). The elite records' `modifierPool` lists the three shipped ids, so §6.2's "four listed" is three until then.

### 6.3 Stat scaling rules

- Promoted elites: base stats × `ELITE_STAT_MULT` for health and damage, ×1.0 speed (R-11.18), then **additionally** scaled by `D` per R-11.6 (R-11.18).
- Fixed elites (`elite_stormshell`): absolute stats in `baseStatOverride`, then scaled by `D` per R-11.6.
- Elites are `poise ≥ 1` (stagger-immune, R-11.11/R-11.18) and use the elite freeze-immunity value (R-11.18).

### 6.4 Minimum guarantees and readability

- **Minimum elite types in the MVP:** two (`elite_alpha`, `elite_stormshell`), satisfying R-11.1 (init brief §20.1) — the second still needs its content definition authored (see the Deferred list); the rules are not in dispute.
- **Visual/telegraph requirement:** an elite must be **visually distinct at a glance** — a per-elite `presentation.scale` bump and `hitFlashColor`/outline different from its base (consumed by `09-presentation.md`), plus its active `EliteModifier` telegraphs when it fires (`mod_volatile` shows a death bloom radius; `mod_summoner` shows a summon cast windup). An elite that reads as a normal enemy is a defect.
- **Reward premium:** elite tier awards its R-9.1 XP/Essence rows and adds a `healGlobe` drop at `ELITE_HEAL_GLOBE_CHANCE` healing `ELITE_HEAL_AMOUNT` (R-9.3).

---

## 7. Spawn director

The spawn director implements R-11.12–R-11.18 and is the single system serving Classic waves and Survival. It owns a **budget accumulator** in points (R-11.12).

### 7.1 Budget computation

- Per tick: `accumulator += spawnBudgetRate(t) × waveSpawnMult × dt` where `spawnBudgetRate(t) = SPAWN_BASE_RATE × D` (R-11.13), `D` is R-11.5, and `waveSpawnMult` is R-11.17 (also multiplied there by the active round event's `eventSpawnMult`, R-19.7; 1.0 waves 1–4, `ELITE_WAVE_BUDGET_MULT` wave 5). In Survival the elite-window multiplier (R-1.12) applies to `waveSpawnMult`.
- At each round start the accumulator also gains the round burst (R-11.24) before the clamp below.
- The accumulator is clamped to `SPAWN_BUDGET_BACKLOG_MAX`; excess is discarded, never banked past the cap (R-11.13).
- Between waves the rate drops to 0 for `INTER_WAVE_PAUSE_S` (R-11.17) so orbs can be collected.

### 7.2 Spending the budget over time

Each tick, while `aliveEnemies < MAX_ENEMIES_ALIVE` and the accumulator can afford an archetype's `spawnCost` (R-11.12):

1. Choose archetype: weighted draw over the region's weight column (R-11.16), restricted to `directorEligible` archetypes whose `unlockAtRunTimeS` (R-11.16) and `unlockRound` (R-11.23) are met, and by affordability (`spawnCost ≤ accumulator`, R-11.16).
2. Choose placement (§7.3).
3. If placement succeeds, `accumulator -= spawnCost`, spawn via the enemy pool (R-11.14).
4. If placement fails, skip this tick; points stay in the accumulator, clamped (R-18.3). The director itself does not retry within the tick — the next tick retries.

The director spends **at a rate**, not all at once: `SPAWN_BASE_RATE × D` points/s means a basic enemy costs `spawnCost` points (R-11.2), so time-to-spawn per enemy is `spawnCost / (SPAWN_BASE_RATE × D)` seconds — the "over time" spreading the brief asks for (§6.3). The weight draw walks archetypes in ascending id (R-16.4).

### 7.3 Spawn placement

Implements R-11.15 exactly:

- **Ring spawn (default):** uniform angle in `[SPAWN_RING_MIN_M, SPAWN_RING_MAX_M]` from the player (angle via `STREAM_SIM`, R-11.15), rejected if inside an obstacle or outside `bounds` (R-2.2/R-2.4); up to `SPAWN_PLACEMENT_MAX_TRIES` (R-11.15).
- **Anchor fallback:** nearest ranked `spawnAnchor` within `SPAWN_ANCHOR_MAX_M` (R-11.15).
- **Hard floor:** never within `SPAWN_MIN_PLAYER_DIST_M` of the player (R-11.15).
- **Off-camera policy:** the MVP does **not** require off-camera spawning — the ring distances (R-11.15) place spawns outside the typical third-person view at `CAM_DISTANCE_M` (R-4.1) with `CAM_FOV_DEG` (R-4.1), but a spawn is not rejected for being on-camera. Rejecting on-camera spawns would couple the director to camera state, which R-4.7 forbids from influencing spawn placement; the ring radius is the intended mechanism. `[DEFAULT — see §Deferred item 2]`
- **Region volumes:** spawns are constrained to the region's `ArenaDef.bounds` and its `spawnAnchors` (R-2.2, R-11.15).

### 7.4 Spawn trigger cadence

The director ticks every simulation tick while `SpawnSystem` is enabled (R-14.3). It does not spawn on a fixed timer; rate is the accumulator. AI think cadence is separate (`AI_THINK_INTERVAL_TICKS`, R-11.7). Gravity of difficulty over time is `D`'s `t / SPAWN_RAMP_TIME_S` term (R-11.5).

### 7.5 Concurrency caps and saturation

- Hard cap: `MAX_ENEMIES_ALIVE`, counted over the rows of the `Enemy` store — summons stay outside it structurally (`R-5.16`), while a materialised boss is inside it: the moment `R-1.8`'s gate encounter is materialised the boss takes an `Enemy` row of its own (`R-12.1`) and occupies one of the count (R-11.14). At cap, **no spawns occur and the accumulator holds (clamped)** — the director **defers**, it does not queue beyond the backlog cap and does not drop pending points (R-11.14, R-18.4).
- Pool capacity `POOL_ENEMY_CAPACITY` (R-11.14); pool exhaustion drops the request and counts it (R-18.17).
- Projectiles: at `MAX_PROJECTILES_ALIVE` new projectile spawns are dropped and counted, never recycled (R-11.14, R-18.4).
- When the arena is saturated, the director's only effect is to keep the accumulator clamped; no error state (R-18.4).

### 7.6 Despawning and recycling of stragglers

- **Distance cull:** enemies beyond `ENEMY_CULL_DISTANCE_M` from the player are despawned without reward (R-7.9) — a safety valve, not a mechanic.
- **Cull order:** ascending entity index (R-2.11) so the cull set is reproducible.
- **Recycling:** despawn returns the entity to the enemy pool; all components reset via their `reset()` and the generation increments (R-7.7, charter §2.2). A culled enemy contributes **no** rewards (R-7.9); the director does not credit its budget back for a distance cull (the points were already spent).
- **Aggro leash:** an enemy that loses aggro beyond `ENEMY_AGGRO_LEASH_M` returns to `IDLE` and its spawn anchor (R-11.7); it is not despawned by the leash alone.

### 7.7 Session-phase interaction (no spawning when frozen)

`SpawnSystem` is enabled exactly per the R-14.3 matrix: **tick** in `RUN_ACTIVE` and `BOSS_INTRO`, **frozen** in `LEVEL_UP`, `PAUSED`, `REGION_TRANSITION`, `RUN_RESULTS`. Therefore:

- **No spawning during level-up** (frozen, R-14.3/R-14.4).
- **No spawning during boss intro's freeze semantics beyond the matrix** — spawns continue during `BOSS_INTRO` (R-14.3) and the run timer continues (R-1.15), but no new wave starts there.
- **No spawning during region transition or results** (frozen, R-14.3).
- **Run timer** advances only in `RUN_ACTIVE`/`BOSS_INTRO` (R-1.15), so `D`'s time term does not advance while frozen (R-1.15).

### 7.8 Director state (step-testable)

The director is a pure data structure advanced by `stepSpawnDirector(state, world, dtTicks)`; no DOM, no render (charter §2.6). Its state is hashed (R-16.5).

```ts
interface SpawnDirectorState {
  mode: "classic" | "survival";
  regionIndex: number;              // R-13.1; 0 in Survival
  waveIndex: number;                // 1..WAVES_PER_WAVE_REGION (R-1.6)
  waveElapsedS: number;             // vs WAVE_DURATION_S (R-1.6)
  interWavePauseS: number;          // countdown from INTER_WAVE_PAUSE_S (R-11.17)
  accumulator: number;              // clamped to SPAWN_BUDGET_BACKLOG_MAX (R-11.13)
  waveSpawnMult: number;            // R-11.17
  guaranteedElitesPending: number;  // ELITE_WAVE_GUARANTEED_ELITES at wave start (R-1.7)
  survivalEliteWindow: { active: boolean; remainingS: number }; // R-1.12
  nextSurvivalBossAtS: number;      // R-1.12 cadence
  bossCycleIndex: number;           // R-1.12 cycle order
  spawnAttemptsThisTick: number;    // diagnostics, hashed
  droppedByCap: number;             // diagnostics, hashed (R-18.4)
}
```

`stepSpawnDirector` is unit-testable by fixing `D`, `aliveEnemies`, and `runTimeS` and asserting accumulator deltas and spawn requests.

---

## 8. Wave and encounter composition

### 8.1 Wave data

```ts
interface WaveDef {
  id: WaveDefId;
  budgetMult: number;               // 1.0 default; 1.5 on elite waves (R-1.7)
  durationS: number;                // = WAVE_DURATION_S (R-1.6), cited not restated
  compositionWeights: Record<EnemyDefId, number>; // overrides R-11.16 column
  guaranteedElites: number;         // R-1.7, applied at wave start
  hazardHooks: HazardHook[];        // e.g. enable lava patches mid-wave
  anchorPreference?: AnchorId[];    // restrict placement to named anchors
}
```

`WaveDef` expresses a wave as **budget + composition weights + elite guarantees + hazard hooks**. The default composition is the region weight column of R-11.16; a wave may override it, and overrides are validated to sum to a positive weight.

### 8.2 Region index and elapsed time raise difficulty

Difficulty rises through the terms of the `D` formula (R-11.5): region index feeds `regionMult`, the wave within a region feeds `roundMult` (R-11.22), player level feeds `levelMult`, and `runTimeS` feeds the `t / SPAWN_RAMP_TIME_S` term. Two further per-round levers are data on the spawn side: the archetype unlock round (R-11.23) and the round burst (R-11.24). Region index also shifts the spawn-weight column (R-11.16) and the XP multiplier (R-9.1). R-13.3 forbids any third hidden per-region multiplier; this document adds none. Encounter progression is expressed as `waveIndex` (R-1.6) driving `budgetMult` and elite guarantees (R-1.7).

### 8.3 One director, two modes

The same director serves both modes:

- **Classic:** `regionIndex ≥ 1`, `waveIndex` cycles 1..`WAVES_PER_WAVE_REGION`, region term in `D` active (R-11.5), region weight columns (R-11.16).
- **Survival:** `regionIndex = 0`, no waves; the accumulator runs continuously with `regionMult = 1.0` (R-11.5), the Survival weight column (R-11.16), a recurring elite window every `SURVIVAL_ELITE_PERIOD_S` applying `SURVIVAL_ELITE_BUDGET_MULT` for `SURVIVAL_ELITE_WINDOW_S` (R-1.12), and the periodic boss cadence `SURVIVAL_BOSS_PERIOD_S` in cycle order (R-1.12).

Mode selection changes only the director's scheduling fields; the budget, placement, and cap logic are identical.

---

## 9. Boss framework

### 9.1 Boss definition shape

```ts
interface BossDef {
  id: BossDefId;                    // guardian_rootbeast | finalboss_rootheart
  displayName: string;
  arenaId: ArenaId;                 // ARENA_EXTENT_* per R-2.3
  baseMaxHealth: number;            // R-11.2 row; scaled by R-12.11
  baseDamage: number;               // R-11.2 row; scaled by R-12.11
  capsule: { radius: number; height: number };
  element: Element;
  cc: CcProfile;                    // R-12.10: slow/freeze immune, shock/vuln halved
  damageCapPerHit: number;          // default BOSS_DAMAGE_CAP_PER_HIT (R-12.10)
  phases: BossPhaseDef[];           // up to BOSS_PHASE_COUNT (R-12.3)
  arenaMechanics: ArenaMechanicDef[]; // R-12.8
  summonBudgetPerPhase: number[];   // ≤ BOSS_SUMMON_CAP (R-12.12)
  rewards: { essencePerTier: true; unlockId?: UnlockId }; // R-9.1, R-15.7
  isFinal: boolean;                 // sets outcome victory on death (R-1.11, R-12.13)
}

interface BossPhaseDef {
  index: 1 | 2 | 3;                 // BOSS_PHASE_COUNT (R-12.3)
  enterAtHpFrac: number;            // thresholds BOSS_PHASE_THRESHOLDS (R-12.3)
  attackSpeedMult: number;          // BOSS_PHASE_ATTACK_SPEED_MULT (R-12.4)
  recoveryMult: number;             // BOSS_PHASE_RECOVERY_MULT (R-12.4)
  slowImmune: boolean;              // R-8.8
  moves: BossMoveDef[];             // the attack script, §8.2
  summonBurstOnEnter?: number;      // ≤ summonBudgetPerPhase (R-12.12)
  onEnterHazards?: HazardHook[];    // R-12.5/R-12.8
  signature?: boolean;              // phase 3 signature attack (R-12.4, init §7)
}
```

### 9.2 Boss state machine

Top-level states per R-12.2: `DORMANT → INTRO → ACTIVE ⇄ PHASE_TRANSITION → DEAD`. Full table:

| State | Entry condition | What runs | What is paused / playable | Exit |
|---|---|---|---|---|
| `DORMANT` | boss entity exists, trigger not fired | nothing (invulnerable) | normal gameplay; boss absent from targeting | region gate trigger / `BOSS_TRIGGER_RADIUS_M` crossing (R-13.6) → `INTRO` |
| `INTRO` | trigger fired | camera framing (R-4.6); session = `BOSS_INTRO` (R-12.9) | player input latched not applied; damage resolution suspended (R-14.3); **spawns + timer continue** (R-14.3, R-1.15) | `BOSS_INTRO_S` elapsed (R-12.9) → `ACTIVE` |
| `ACTIVE` | intro ended | phase attack script (§8.2) + arena mechanics | fully playable | HP threshold crossed (R-12.3) → `PHASE_TRANSITION`; HP ≤ 0 → `DEAD` |
| `PHASE_TRANSITION` | threshold crossed | `onEnter` effects (hazards, summon burst); telegraph VFX; invulnerable | boss cannot act or take damage (R-12.5) | `BOSS_TRANSITION_S` elapsed (R-12.5) → `ACTIVE` on next phase |
| `DEAD` | HP ≤ 0 | `DEATH_DURATION_S` death sequence (R-7.6), then despawn | gameplay continues | despawn → gate rewards (R-12.13) |

Enrage (R-12.7) is not a separate state — it is a flag set on entering phase 3 (or after `SURVIVAL_BOSS_ENRAGE_AFTER_S` in Survival) that mutates speed, interval, and windups monotonically for the encounter.

`BossSystem` runs per the R-14.3 matrix: **tick** in `RUN_ACTIVE`, **tick (intro only)** in `BOSS_INTRO`, frozen elsewhere. The boss FSM is a pure function of `(state, world)` advanced by `stepBoss(state, world, dtTicks)`, step-testable and hashed (R-16.5).

### 9.3 Phase transitions and telegraph

Thresholds are `BOSS_PHASE_THRESHOLDS` of max HP (R-12.3); checked after each damage application (post step 5 of R-6.1), **never more than one transition per tick**, each entered once (monotonic phase index) (R-12.3). A boss cannot die during `PHASE_TRANSITION` because it is invulnerable there (R-12.5, R-18.11). Entering the transition plays a **telegraph** (VFX, R-12.5) and runs the phase's `onEnter` effects (spawn hazards, summon pack) (R-12.5). Attack frequency/recovery scale by `BOSS_PHASE_ATTACK_SPEED_MULT` / `BOSS_PHASE_RECOVERY_MULT` (R-12.4).

### 9.4 Health-bar / UI contract

The boss presents a dedicated HP bar (R-12.1, init brief §7), driven from the read-only sim snapshot (charter §2.3). The UI projection it consumes:

```ts
interface BossUiState {
  bossDefId: BossDefId;
  displayName: string;
  hpFrac: number;            // [0,1]
  phaseIndex: number;        // 1..BOSS_PHASE_COUNT
  phaseCount: number;
  inTransition: boolean;     // hide HP delta bar during i-frames (R-12.5)
  enraged: boolean;          // R-12.7
  telegraph: null | { kind: TelegraphStyleId; remainingFrac: number }; // R-12.6
}
```

The bar shows phase pips (`phaseCount`), greys the HP delta during `PHASE_TRANSITION`, and renders the active telegraph (R-12.6). `08-ui-ux.md` owns the pixels; this document owns the contract.

### 9.5 Summon budget

A boss summons adds up to `BOSS_SUMMON_CAP` living adds (R-12.12); per-phase budgets are declared in `summonBudgetPerPhase` and never exceed the cap. Summons are additionally bounded by the global enemy cap (R-12.12, R-11.14) and award normal XP/Essence (R-12.12). Summon selection uses the phase's move list and the region weight column (R-11.16).

### 9.6 Arena mechanic hooks

`ArenaMechanicDef` is data (R-12.8); placement is in the region's `ArenaDef` (R-2.2, `07-world-stages.md`). MVP mechanics, per R-12.8:

- `guardian_rootbeast` → `slamZone`: ground-AoE telegraph erupting after the windup (R-12.8).
- `finalboss_rootheart` → `bossRift`: spawner emitting 3 basic enemies per interval (R-12.8).

Arena mechanics run under `BossSystem` and are frozen with it (R-14.3).

### 9.7 CC immunity and damage rules

Per R-12.10: bosses are **immune to Freeze and Slow** in all phases; Shock and Vulnerability apply but with the damage-taken bonus **halved**; bosses are **immune to knockback and Stun**. `damageCapPerHit` (default `BOSS_DAMAGE_CAP_PER_HIT`, R-12.10) clamps any single instance before shield absorb; capped instances still apply status (R-12.10). Status application is evaluated after the cap (R-8.11): a capped-to-zero instance deals no damage and applies no status (R-8.11). Bosses are `poise = ∞` (R-12.1). Resilience fields (burn/poison) are untouched — bosses take DoT normally.

### 9.8 Death and reward sequence

On HP ≤ 0: `EntityDied` fires, the reward step runs (R-5.14), the boss enters `DEAD` and runs `DEATH_DURATION_S` (R-7.6), then despawns. The gate opens (R-1.8) and rewards grant the tier Essence (R-9.1), any declared unlock (R-15.7), and emit `BossDefeated` (R-12.13). The final boss additionally sets the run outcome to `victory` (R-1.11, R-12.13). `BossDefeated` drives the region portal spawn (R-1.9) via `StageSystem`.

---

## 10. Boss attack scripting

### 10.1 A phase's move list as data

```ts
interface BossMoveDef {
  id: BossMoveId;
  abilityRef: AbilityDefId;         // resolved through the offense model (R-5)
  selectionWeight: number;          // relative target frequency
  minRangeM: number; maxRangeM: number;
  windupS: number;                  // default BOSS_WINDUP_DEFAULT_S; heavy override (R-12.6)
  activeS: number;                  // default BOSS_ACTIVE_DEFAULT_S (R-12.6)
  recoveryS: number;                // default BOSS_RECOVERY_DEFAULT_S (R-12.6)
  heavy: boolean;                   // true => uses the heavy windup (R-12.6)
  requiresTelegraph: boolean;       // MUST be true when heavy (R-12.6)
  cooldownS: number;                // per-move cooldown
  spawnsHazard?: HazardHook;        // e.g. slamZone (R-12.8)
  summons?: { count: number; spread: number }; // ≤ summonBudgetPerPhase (R-12.12)
}
```

### 10.2 Scheduler

`BossMoveScheduler` runs inside `ACTIVE`:

1. On entering a phase (or after a move's recovery ends), build the eligible move set: moves whose `cooldownS` are ready and whose `[minRangeM, maxRangeM]` bracket the distance to the player.
2. Draw one by `selectionWeight` in **ascending move id** using `STREAM_SIM` (R-16.4), so the pick is reproducible.
3. Run windup → active → recovery. Frequencies scale by the phase's `attackSpeedMult`, recovery by `recoveryMult` (R-12.4); enrage additionally scales speed/interval/windups (R-12.7), with windups floored at `BOSS_MIN_WINDUP_S` (R-12.7).
4. On `PHASE_TRANSITION`, the pending queue is cleared (R-12.5).

### 10.3 Determinism

The scheduler makes exactly one draw per move selection from `STREAM_SIM`, walks candidate moves in ascending id, and has no wall-clock dependence (R-16.3). Its state (current move, phase of move, remaining windows, per-move cooldowns) is hashed (R-16.5), so a boss replay is reproducible from the input tape (charter §2.6).

### 10.4 Telegraph-and-avoid requirement (binding)

**06.10.1 — Every high-damage boss attack is telegraphed and avoidable.** Any move whose damage is "high" (heavy, or ≥ the phase's heavy threshold in `[06-R]` defined as any single instance that would remove more than `HEAVY_DAMAGE_FRAC` `[06-S] 0.25` of the player's current max HP) **must** set `heavy: true` and `requiresTelegraph: true`; its indicator is visible for the **entire** windup (R-12.6), and the windup is long enough to dodge at base movement (R-12.6 heavy windup). Content validation rejects a `heavy` move with `requiresTelegraph: false`. This implements init brief §7 and R-12.6.

### 10.5 Worked example — Briar Duke phase 1

`content/bosses/guardian_rootbeast.ts`, `phases[0]`, three moves. Values cite R-12.6 defaults and R-12.8 mechanics; nothing bespoke.

```ts
const rootbeastPhase1: BossPhaseDef = {
  index: 1,
  enterAtHpFrac: 1.0,               // phase 1 at encounter start
  attackSpeedMult: 1.0,             // BOSS_PHASE_ATTACK_SPEED_MULT[1] (R-12.4)
  recoveryMult: 1.0,                // BOSS_PHASE_RECOVERY_MULT[1] (R-12.4)
  slowImmune: true,                 // R-12.10
  moves: [
    {
      id: "rb_swipe", abilityRef: "rootbeast_swipe",
      selectionWeight: 50, minRangeM: 0, maxRangeM: 3.5,
      windupS: BOSS_WINDUP_DEFAULT_S, activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false, requiresTelegraph: false, cooldownS: 2.0,
    },
    {
      id: "rb_slam", abilityRef: "rootbeast_slam",
      selectionWeight: 30, minRangeM: 2.0, maxRangeM: 7.0,
      windupS: BOSS_HEAVY_WINDUP_S, activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: true, requiresTelegraph: true, cooldownS: 9.0,
      spawnsHazard: { kind: "slamZone" },        // R-12.8
    },
    {
      id: "rb_seedpack", abilityRef: "boss_summon_pack",
      selectionWeight: 20, minRangeM: 0, maxRangeM: 99,
      windupS: BOSS_WINDUP_DEFAULT_S, activeS: BOSS_ACTIVE_DEFAULT_S,
      recoveryS: BOSS_RECOVERY_DEFAULT_S,
      heavy: false, requiresTelegraph: true, cooldownS: 12.0,
      summons: { count: 3, spread: 4.0 },         // ≤ summonBudgetPerPhase (R-12.12)
    },
  ],
  summonBurstOnEnter: 3,            // ≤ BOSS_SUMMON_CAP (R-12.12)
};
```

Walk-through: at encounter start `rb_swipe`/`rb_slam`/`rb_seedpack` are all off cooldown; a weighted draw in id order picks a move; `rb_slam` (heavy) telegraphs for the entire heavy windup (R-12.6) before its `slamZone` hazard erupts (R-12.8); `rb_seedpack` telegraphs a summon and spawns three adds (R-12.12). The remaining bosses' phase scripts (Briar Duke phases 2–3, Heartroot Archfiend phases 1–3) follow the same shape and are **content**, listed in §11.

---

## 11. MVP encounter list

| encounter | region | kind | phases | data file (to be created) |
|---|---|---|---|---|
| Briar Duke (`guardian_rootbeast`) | `region_verdant_deep` (region 2 gate) | Guardian | 3 (R-12.3) | `content/bosses/guardian_rootbeast.ts` |
| Heartroot Archfiend (`finalboss_rootheart`) | `region_rootheart_sanctum` (region 3 gate) | Final boss | 3 (R-12.3) | `content/bosses/finalboss_rootheart.ts` |

### 11.1 Boss move table (content; `DECISIONS.md` D-270)

Each move's `abilityRef` names one record in `content/bosses/moves.ts`; `sim/boss/boss-move-behaviours` runs its shape through a registry keyed by `kind`, with no branch on a move or boss id (R-12.14). A hit deals `damageFrac × BossDef.baseDamage × (1 + BOSS_DAMAGE_SCALE_COEF × (D − 1))` (R-12.11). `baseDamage` is 26 for `guardian_rootbeast` and 34 for `finalboss_rootheart`. A move of `kind: "none"` is carried by the hazard or summon pack it declares. A move hit also stuns the player (`R-8.9`: stun is applied by boss attacks) for `STUN_BASE_DURATION_S × (1 − playerStatusResist)` (`R-3.11`), taking the longer of that and any stun already running; a player inside an i-frame window (`R-7.5`) takes neither. A `slamZone` eruption (`R-12.8`) is a hazard and does not stun; whether it should count as a boss attack for `R-8.9` is the owner's to confirm (`DECISIONS.md` D-457).

| record (`abilityRef`) | boss | kind | reach / shape | `damageFrac` | Element | heavy |
|---|---|---|---|---|---|---|
| `rootbeast_swipe` | Rootbeast | arc | 4.2 m, 120° | 0.10 | Physical | no |
| `rootbeast_slam` | Rootbeast | none | its `slamZone` eruption (R-12.8) | — | Fire | yes |
| `rootbeast_rootquake` | Rootbeast | circle | 7.0 m about the boss | 0.30 | Earth | yes |
| `rootheart_cleave` | Heartroot Archfiend | arc | 4.8 m, 140° | 0.10 | Shadow | no |
| `rootheart_lash` | Heartroot Archfiend | line | 9.5 m long, 1.8 m wide | 0.35 | Shadow | yes |
| `rootheart_heartburst` | Heartroot Archfiend | circle | 10.0 m about the boss | 0.50 | Shadow | yes |
| `boss_summon_pack` | both | none | its summon pack (R-12.12) | — | Physical | no |

**Why these numbers.** The slam's 22 Fire (R-12.8) at the gate boss damage factor already removes about half of a 100 HP player per hit, so it sets the floor on how fast an un-dodging player dies. The other moves are sized so the whole script is a real but dodgeable threat: a light move (swipe, cleave) costs a small share of base health, a heavy move (rootquake, lash, heartburst) a larger one and always telegraphs for the whole heavy windup (§10.4). With the move cooldowns below, a 100 HP player who stands still next to the Rootbeast at `D` = 4.5 dies in 15 to 20 s in phase 1, 13 to 16 s in phase 2 and 9 to 12 s in phase 3 (measured, `DECISIONS.md` D-270). Reach is a few tenths of a metre beyond the boss's stopping distance (its smallest move `maxRangeM`), so a player who steps back once the windup starts is clear before the active frame.

Rootbeast's slam cooldown is 9.0 / 9.0 / 8.0 s in phases 1 / 2 / 3. Its rootquake and the Archfiend's heartburst carry no `slamZone` hook: their own circle is their damage. The Archfiend hosts `slamZone` beside `bossRift`, so its phase 2 `onEnter` hazard (R-12.4) exists (R-12.14).

### 11.2 Boss movement (`DECISIONS.md` D-272)

A boss walks only while `ACTIVE` and not mid-attack (`sim/boss/boss-movement`). Its speed is the record's `moveSpeedMps` times `enrageSpeedMult` (R-12.7); it stops at the smallest `maxRangeM` among the current phase's moves. Each tick's step is swept per axis against the region's solids and clamped to the arena by the boss's capsule radius, so it slides along what blocks it; when a straight step is mostly blocked it counts the 0.25 m probe steps round the face on each side and walks toward the shorter side (a tie goes left). There is no pathfinding (R-11.4) and no stored movement state. A player standing where the gap is narrower than the boss's capsule (R-2.7) cannot be walked up to; the boss's ground moves still reach there.

No MVP mini-boss encounter exists — mini-boss is listed in R-11.1 for completeness but **no MVP encounter spawns it** (R-11.19) and it is deferred (§11). Region gates and portal wiring are owned by R-1.8/R-1.9 and `07-world-stages.md`. Survival's periodic bosses are the same two definitions drawn in cycle order (R-1.12) and do not add content.

---

## 12. Traceability

Each in-scope rule maps to the section that implements it and the module/file that will own it. Files are proposals (implementation directories are frozen in `15-roadmap.md`); sections are this document.

| R-ID | Section | Owning module / file (proposed) |
|---|---|---|
| R-11.1 | §2.3 | `content/enemies/roster.ts` |
| R-11.2 | §2.1–2.3 | `content/enemies/types.ts` (schema), `content/enemies/roster.ts` |
| R-11.3 | §3 | `sim/ai/behaviourRegistry.ts` |
| R-11.4 | §4.6 | `sim/ai/behaviours/*` |
| R-11.5 | §7.1 | `sim/spawn/difficulty.ts` |
| R-11.6 | §2.2 | `sim/spawn/scaling.ts` |
| R-11.7 | §3.1, §4.3 | `sim/ai/EnemyAiSystem.ts` |
| R-11.8 | §4.1–4.4 | `sim/ai/steering.ts`, `sim/ai/EnemyMovementSystem.ts` |
| R-11.9 | §5.1 | `sim/ai/EnemyAttackExecutor.ts` |
| R-11.10 | §5.1–5.2 | `sim/ai/EnemyAttackExecutor.ts` |
| R-11.11 | §5.4 | `sim/ai/EnemyDamageReaction.ts` |
| R-11.12 | §7.1–7.2 | `sim/spawn/SpawnDirector.ts` |
| R-11.13 | §7.1 | `sim/spawn/SpawnDirector.ts` |
| R-11.14 | §7.5 | `sim/spawn/caps.ts`, `sim/ecs/pools/enemyPool.ts` |
| R-11.15 | §7.3 | `sim/spawn/placement.ts` |
| R-11.16 | §7.2, §8.1 | `sim/spawn/archetypeTable.ts` |
| R-11.17 | §7.1, §8.1 | `sim/spawn/WaveController.ts` |
| R-11.18 | §6 | `sim/spawn/ElitePromotion.ts` |
| R-11.19 | §11 | (content — none) |
| R-12.1 | §9.1 | `content/bosses/types.ts` |
| R-12.2 | §9.2 | `sim/boss/BossFsm.ts` |
| R-12.3 | §9.3 | `sim/boss/BossFsm.ts` |
| R-12.4 | §9.3, §10.2 | `sim/boss/BossMoveScheduler.ts` |
| R-12.5 | §9.3 | `sim/boss/BossFsm.ts` |
| R-12.6 | §10.1, §10.4 | `sim/boss/BossMoveScheduler.ts` |
| R-12.7 | §9.2, §10.2 | `sim/boss/BossFsm.ts` |
| R-12.8 | §9.6 | `sim/boss/ArenaMechanics.ts` |
| R-12.9 | §9.2 | `sim/boss/BossFsm.ts` |
| R-12.10 | §9.7 | `sim/boss/BossDamageRules.ts` |
| R-12.11 | §2.2, §9.1 | `sim/boss/BossScaling.ts` |
| R-12.12 | §9.5 | `sim/boss/BossSummons.ts` |
| R-12.13 | §9.8 | `sim/boss/BossRewards.ts` |

Cited-but-not-owned rules this document depends on: R-1.6/R-1.7/R-1.9/R-1.12/R-1.15 (waves, elites, portal, survival, timer), R-2.2/R-2.3/R-2.4/R-2.7/R-2.8/R-2.10/R-2.11 (world, collision, spatial hash, order), R-3.10 (slide), R-4.1/R-4.6/R-4.7 (camera), R-5.3/R-5.6/R-5.8–5.11/R-5.16 (offense/projectiles/targeting/summons), R-6 (damage), R-7.5/R-7.6/R-7.9 (i-frames, death, cull), R-8.* (status), R-9.1/R-9.3 (drops), R-13.1/R-13.3/R-13.6 (regions), R-14.3/R-14.4 (session phases), R-16.1–16.5 (determinism), R-18.3/R-18.4/R-18.6/R-18.11/R-18.16/R-18.17 (edge cases).

---

## 13. What this document does not own

- **Ability and damage machinery** — the offense model (targeting, projectiles, the damage pipeline, status effects, the attack-interval/cooldown contract) is **`03-combat.md`** and **`04-abilities-upgrades.md`**. This document references R-5 and R-6 but defines no ability, projectile, or damage formula.
- **Region layout, arena geometry, hazards, portals, stage state machine** — **`07-world-stages.md`**. This document consumes `ArenaDef.bounds`/`obstacles`/`spawnAnchors`/`hazards` (R-2.2) and the region gate wiring (R-1.8, R-1.9) but does not define arena content.
- **Enemy/boss visuals, models, VFX, telegraph art, audio** — **`09-presentation.md`**. This document defines the presentation *hooks* (telegraph style ids, hit-flash, scaling) but not their implementation.
- **Entity/render/perf budgets beyond the rulebook caps** — **`13-performance.md`**. This document cites the caps (R-11.14, R-18.4, R-18.17) and adds none.
- **Content schemas and validation** — **`11-content-schemas.md`**. The interfaces here are design-level sketches; the authoritative schema (including the `xpValue`/tier consistency check of §2.1) lives there.
- **UI pixels for the boss health bar** — **`08-ui-ux.md`**; this document owns only the `BossUiState` contract (§9.4).

---

## Deferred (needs a decision)

**This section is the definition site of every `[DEFAULT — see §Deferred item N]` marker in this document.** Items are numbered as listed and are cited by that number; the numbering is stable and items are never renumbered or reordered (`AGENTS.md` §1). This document's open questions are held here, separate from the global `Q-n` set in `docs/STATUS.md`.

1. **Second MVP elite type (`elite_stormshell`).** R-11.1 already requires **two elites** (init brief §20.1) and R-11.18 introduces `elite_alpha` as the promotion modifier — there is no rulebook/brief conflict. What remains genuinely undecided is only the **content definition** of the second elite (§2.3 defines one contextually). Minimal default: `elite_stormshell` as a fixed-stat second elite. This is development work, not a rule conflict.
2. **Off-camera spawn policy.** §7.3 uses the ring radius (R-11.15) as the intended off-camera mechanism and does not reject on-camera spawns (R-4.7 forbids camera-driven placement). **Needs a decision** if explicit off-camera rejection is wanted; minimal default: ring radius only.
3. **Unstick teleport budgeting.** §4.5 credits the differential back to the director on an unstick respawn. **Needs a decision** whether re-spawn placement counts against the budget instantly or defers; minimal default: credit the differential on success, drop without credit on failure.
4. **Elite modifier pool contents.** §6.2 lists four MVP modifiers as `[DEFAULT]`; the exact pool is content. Minimal default: the four listed.
5. **Mini-boss encounter.** Deferred per R-11.19; no MVP encounter spawns it. Minimal default: none, tier row retained (R-9.1).
6. **Boss move scripts beyond the worked example.** §10.5 fixes the shape and gives Briar Duke phase 1 only. Briar Duke phases 2–3 and Heartroot Archfiend phases 1–3 are content. Minimal default: one melee, one AoE/arena mechanic, one signature per phase (R-12.4, init brief §7). Resolved: the scripts are authored in `content/bosses/**` and their move numbers are §11.1 (`DECISIONS.md` D-270).
7. **Heavy-damage threshold (`HEAVY_DAMAGE_FRAC`).** §10.4 introduces a `[06-*]`-style content default for what counts as a "high-damage" move requiring a telegraph. **Needs a decision** whether this becomes a rulebook constant; minimal default: 25% of current max HP.
8. **Behaviour-parameter defaults (`[06-A]`…`[06-S]`).** Advisory content defaults introduced where the rulebook fixes no value; they are balance data, not rules. **Needs a decision** to move any into `01-core-rules.md`.