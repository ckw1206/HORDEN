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

**06.1.1 — Steering, never arena pathfinding, for basic enemies.** Simple enemies use steering + direct pursuit + local avoidance (R-11.4, R-11.8); full pathfinding across the arena is **not** used for basic enemies. *Reason (one line):* a survivor-style arena fields up to `MAX_ENEMIES_ALIVE` (R-11.14) simultaneously and an open arena gives a straight-line line-of-sight to the player, so a per-entity navigation mesh or flow field would spend the entire AI budget computing routes it does not need. This is binding: no basic or elite enemy may invoke a pathfinding service in the MVP. **Amended by D-672:** the shared static flow field (`06` §4.6, `24`) is not a per-entity service; it is one breadth-first distance map from the player, rebuilt every 15 ticks, read only when the straight route is blocked.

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
    isBoss: boolean;              // uses the boss FSM, §9.2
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
| `elite_alpha` | Gloomlord | promotion carrier (R-11.18); a guaranteed elite-wave spawn composes on `basic_crawler` | one modifier from the pool (§6.2), or two from `DUAL_MODIFIER_REGION_MIN` on (R-11.26) | `poise: 1` (R-11.18), `ccImmune: elite` |
| `elite_stormshell` | Thunderhorn | fixed-stat, base `tank_bulwark` (R-11.20) | one modifier from the pool (§6.2), or two from `DUAL_MODIFIER_REGION_MIN` on (R-11.26) | `poise: 1`, `ccImmune: elite` |

R-11.1 requires **two elite types** in the MVP; R-11.20 names them and their composition. Both records ship under `content/enemies/elites/`. Both elites carry one `EliteModifier` (§6), per R-11.3 ("base archetype behavior + exactly one EliteModifier"), or two from `DUAL_MODIFIER_REGION_MIN` on (R-11.26). Freeze immunity for elites uses `FREEZE_IMMUNITY_ELITE_S` (R-11.18).

#### Boss tier

| id | displayName | tier | FSM | behaviour |
|---|---|---|---|---|
| `guardian_rootbeast` | Rootbeast | guardian | boss FSM (§9.2) | phase move lists (§10) |
| `finalboss_rootheart` | Rootheart | finalboss | boss FSM (§9.2) | phase move lists (§10) |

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
// sim/ai/behaviours/registry.ts  (module: L2 sim)
const REGISTERED: readonly (readonly [EnemyBehaviourId, BehaviourFactory])[] = [
  ["pursue_melee",  makePursueMelee],
  ["kite_ranged",   makeKiteRanged],
  ["rush_detonate", makeRushDetonate],
  ["flee_low_hp",   makeFleeLowHp],
];
```

The table is the only place a behaviour `kind` is named (charter §2.4). An `EnemyDef` referencing an unregistered behaviour id fails **content validation at load** (R-18.16), never a runtime branch.

### 3.3 MVP module list

| id | purpose | key params (`[06-*]` defaults are advisory) | typical output |
|---|---|---|---|
| `pursue_melee` | seek the player and queue a melee attack in range | `stopRangeM` = attackRange (R-11.2 `[06-A]`), `repathJitterS` `[06-B] 0.2` | `desiredVelocity` = seek; `attack` when in range & cooldown ready |
| `kite_ranged` | maintain a band, retreat when too close | `bandMinM` `[06-C] 8.0`, `bandMaxM` `[06-D] 12.0`, `fireRangeM` = attackRange | seek/retreat velocity; fired projectile request |
| `rush_detonate` | close, fuse, detonate, die | `detonationRadiusM` (R-11.10), `fuseS` = `EXPLOSIVE_FUSE_S` (R-11.10) | seek; `useSpecialAbilityId` = detonation at range |
| `flee_low_hp` | retreat below a health fraction | `fleeHpFrac` `[06-J] 0.25`, `fleeHysteresisS` `[06-K] 1.0` | inverse-seek velocity for the flee window |

**Not built (post-MVP; no rule in R-11.3).** These modules are designed but not registered:

| id | purpose | key params (`[06-*]` defaults are advisory) | typical output |
|---|---|---|---|
| `charge` | wind up, then burst forward in a line | `chargeWindupS` `[06-E] 0.6`, `chargeSpeedMult` `[06-F] 2.5`, `chargeCooldownS` `[06-G] 5.0` | high `desiredVelocity` during active; telegraph during windup |
| `strafe` | orbit a preferred arc while keeping distance | `orbitRadiusM` `[06-H] 6.0`, `orbitDirBias` `[06-I] ±1` | tangential + radial velocity blend |
| `summoner` | spawn adds on a cadence | `summonAbilityRef`, `summonIntervalS` `[06-L] 8.0`, `summonCap` = `BOSS_SUMMON_CAP` (R-12.12) | `useSpecialAbilityId` = summon when cap free |

Modules compose by **priority order** in `EnemyDef.behaviours`: the first module that returns a non-null `attack` wins the attack slot; velocity intents are summed and re-normalised (§4.2). An elite like `elite_stormshell` reuses `pursue_melee` plus one `EliteModifier` (R-11.3) and needs no bespoke module.

### 3.4 Intent vs application (binding)

**06.3.1 — Modules compute intent; the movement system applies it.** Behaviour modules **never** write a transform, velocity, or attack state directly. They return a `BehaviourIntent` (desired velocity, facing, attack request). `EnemyMovementSystem` integrates `desiredVelocity` through the steering/avoidance pipeline (§4) and writes transforms; `EnemyAttackExecutor` (§5) resolves the attack request through the offense model. This split is what makes the director and the FSM step-testable with no render context (charter §2.6).
*Reason:* intent is pure data; application is deterministic and ordered, so two enemies' behaviour can be unit-tested by asserting the returned intent against a fixture.

### 3.5 Recipe: adding a new behaviour

1. Add a `BehaviourId` literal and its `params` shape to `BehaviourParams` (the schema in `11-content-schemas.md`).
2. Implement `make<Name>(ctx): BehaviourInstance` in a **new file** under `sim/ai/behaviours/` returning intents only.
3. Add **one registry line** to `REGISTERED` (§3.2).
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

**06.4.1 — No per-entity pathfinding in the MVP (amended by D-672: a shared coarse flow field is allowed).** Basic, fast, tank, ranged, explosive, and elite enemies **never** use pathfinding. If a future behaviour needs to route around a closed obstacle, the permitted alternatives are, in order: (a) ring/anchor spawn placement so enemies never start behind walls (R-11.15), (b) wall-slide + avoidance (R-11.8), (c) the unstick teleport (§4.5). A pathfinding service is **not** designed in and any addition requires a rulebook change first. This directly implements init brief §6.2 and R-11.4.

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

`attack.requiresTelegraph` is `true` for every attack whose damage is "high" (§10.4). Every boss windup shows its telegraph (the scheduler, R-12.6); on a boss move the field is enforced only for `heavy` moves (§10.4). A telegraphed enemy attack shows its indicator for the **entire** windup window (R-12.6, init brief §7). Melee windup uses `ENEMY_MELEE_WINDUP_S` (R-11.10); explosive fuse uses `EXPLOSIVE_FUSE_S` (R-11.10); boss windups use the R-12.6 defaults with heavy override.

### 5.3 Range maintenance per archetype

| archetype | range behaviour |
|---|---|
| melee (basic/fast/tank/elite) | close to `attackRange` and hold via `stoppingRange` = `attackRange` `[06-A]`; do not overshoot into the centre |
| ranged (`ranged_spitter`) | `kite_ranged` holds the band (R-11.2 `attackRange` = fire range) and retreats when the player closes; fires from the band |
| explosive (`explosive_bloom`) | closes to `detonationRadius` (R-11.10), then fuses in place |
| boss | per-phase approach/range is scripted by the move list (§10.1–§10.2) |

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

Both paths yield an `EliteDef` record (`elite_alpha` or `elite_stormshell`) reading its stats from a **base record** plus the stat multiplier — so `elite_alpha` is *a definition that points at a base archetype*, not a new class (charter §2.4). If the elite archetype is absent from the active registry, promotion is skipped and the normal spawn proceeds (R-18.14).

Shape: `src/content/enemies/elites/types.ts` `EliteDef` (owned by `11` §5.8a).

### 6.2 Elite modifier pool (data-declared)

A modifier is **data**, validated against the schema, applied by a generic applier — not a code branch (R-10.14 spirit: content over special cases).

```ts
interface EliteModifierDef {
  id: EliteModifierId;
  kind: "stat" | "aura" | "onDeath" | "behaviourOverride";
  params: Record<string, number | string>;
}
```

Records: `src/content/enemies/elites/modifiers/` (three shipped). Selection is deterministic: exactly one modifier is drawn from the pool using `STREAM_SIM` indexed in ascending modifier id (R-16.4); an elite realised at or above `DUAL_MODIFIER_REGION_MIN` carries a second — the next entry in R-11.3's list after the drawn one, wrapping (R-11.26) — derived by the code's decoder, never drawn, so the one draw per elite stays (`R-11.3`, `R-11.26`). Only `mod_summoner` changes the behaviour module list (appends `summoner`); the others are applied by the generic modifier applier.

**Implementation status (gap notes).** Three modifiers ship as `EliteModifierDef` records in `src/content/enemies/elites/modifiers/`: `mod_volatile`, `mod_warded` and `mod_frenzied`, applied by a generic reader of their `params`. **`mod_summoner` is not shipped.** This section gives it no numbers: `params` names only `addBehaviour: "summoner"`, and §3.3's `summoner` row needs a `summonAbilityRef`, an interval and a cap that no rule fixes for an elite, and the module itself is not built. It needs a rulebook value set before it can be added (`DECISIONS.md` D-37). The elite records' `modifierPool` lists the three shipped ids.

### 6.3 Stat scaling rules

- Promoted elites: base stats × `ELITE_STAT_MULT` for health and damage, ×1.0 speed (R-11.18), then **additionally** scaled by `D` per R-11.6 (R-11.18).
- Fixed elites (`elite_stormshell`): absolute stats in `baseStatOverride`, then scaled by `D` per R-11.6.
- Elites are `poise ≥ 1` (stagger-immune, R-11.11/R-11.18) and use the elite freeze-immunity value (R-11.18).

### 6.5 Elite skills (D-685)

An elite is not only bigger. Each (elite, base) pair has one **skill** (`src/content/enemies/elites/skills.ts`), used on a cooldown while the player is inside its distance band:

| Skill | Elite on | Kind | Band (m) | Wind-up (s) | Travel | Hits | Telegraph |
|---|---|---|---|---|---|---|---|
| Lunge 猛咬突襲 | Gloomimp | dash | 3.5-9 | 0.8 | 6.5 m line | 0.5 × damage, 1.6 m wide | line |
| Pounce 飛躍猛擊 | Flitfiend | leap | 3.5-8 | 0.7 | 5.5 m, lands on the marked spot | 0.45 × damage, 2.2 m circle | circle at the landing |
| Shoulder Charge 肩鋒猛衝 | Obsidian Brute | dash | 5-12 | 0.9 | 9 m line | 0.65 × damage, 2.4 m wide | line |
| Backstep 後躍拉開 | Bogcaster | hop | 0-5 | 0.3 | 6.5 m away | none | thin line behind |
| Thunder Stomp 雷霆踏擊 | Thunderhorn | leap | 4-10 | 0.8 | 7 m, lands on the marked spot | 0.6 × damage, 4 m circle | circle at the landing |

A skill winds up for its whole telegraph (the aim tracks the player through the first half and holds through the second, as a boss move does), moves through its active window, then recovers; a stun or a freeze drops it. Between skills the elite fights as its base does. The state machine rides the elite's hashed AI record (`behaviourMemory` = `phase × 10⁷ + readyTick`; fuse, active and recovery timers) and is driven from `EnemyAttackSystem`.

### 6.4 Minimum guarantees and readability

- **Minimum elite types in the MVP:** two (`elite_alpha`, `elite_stormshell`), satisfying R-11.1 (init brief §20.1) and named by R-11.20; both records ship.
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
- **No spawning during boss intro's freeze semantics beyond the matrix** — spawns continue during `BOSS_INTRO` (R-14.3) and the run timer continues (R-1.15). No stage-machine wave starts there: a wave region's waves are over before its gate, and region 3 has none. The spawn director's own wave clock (R-1.6's amendment, `DECISIONS.md` D-569) keeps running through the intro, so in region 3, where the director runs its five waves beside the final boss, one of its waves or pauses can begin or end during the final boss's intro.
- **No spawning during region transition or results** (frozen, R-14.3).
- **Run timer** advances only in `RUN_ACTIVE`/`BOSS_INTRO` (R-1.15), so `D`'s time term does not advance while frozen (R-1.15).

### 7.8 Director state (step-testable)

The director is a pure data structure advanced by `stepSpawnDirector(state, world, dtTicks, rng, scratch)`; no DOM, no render (charter §2.6). Its state is hashed (R-16.5).

```ts
interface SpawnDirectorState {
  mode: "classic" | "survival";
  regionIndex: number;              // R-13.1; 0 in Survival
  waveIndex: number;                // 1..WAVES_PER_WAVE_REGION (R-1.6)
  waveElapsedS: number;             // vs WAVE_DURATION_S (R-1.6)
  interWavePauseS: number;          // countdown from INTER_WAVE_PAUSE_S (R-11.17)
  budget: number;                   // clamped to SPAWN_BUDGET_BACKLOG_MAX (R-11.13)
  waveSpawnMult: number;            // R-11.17
  guaranteedElitesPending: number;  // ELITE_WAVE_GUARANTEED_ELITES at wave start (R-1.7)
  survivalEliteWindow: { active: boolean; remainingS: number }; // R-1.12
  survivalElitePeriodS: number;     // seconds toward SURVIVAL_ELITE_PERIOD_S (R-1.12)
  nextSurvivalBossAtS: number;      // R-1.12 cadence
  bossCycleIndex: number;           // R-1.12 cycle order
  spawnAttemptsThisTick: number;    // diagnostics, hashed
  droppedByCap: number;             // diagnostics, hashed (R-18.4)
}
```

`stepSpawnDirector` is unit-testable by fixing `D`, `aliveEnemies`, and `runTimeS` and asserting budget deltas and spawn requests.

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

**Not built.** Waves are the R-1.6/R-1.7/R-11.17 constants in `content/balance/wave-constants.ts`, run by `sim/spawn/wave-controller.ts`; no per-wave record exists. The sketch above is the design: `WaveDef` expresses a wave as **budget + composition weights + elite guarantees + hazard hooks**. The default composition is the region weight column of R-11.16; a wave may override it, and overrides are validated to sum to a positive weight.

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

Shape: `src/content/bosses/types.ts` `BossDef`, `BossPhaseDef`, `BossMoveDef` (§10.1) and `ArenaMechanicDef` (§9.6). Each record (`content/bosses/guardian-rootbeast.ts`, `content/bosses/finalboss-rootheart.ts`) sets its own base health, damage, speed and capsule, which are R-11.2's boss rows and are scaled by R-12.11; its `phases` follow `BOSS_PHASE_COUNT` (R-12.3), each with the R-12.4 multipliers, a move list (§10.1), an optional summon burst on entry (R-12.12) and optional entry hazards (R-12.5, R-12.8).

### 9.2 Boss state machine

Top-level states per R-12.2: `DORMANT → INTRO → ACTIVE ⇄ PHASE_TRANSITION → DEAD`. Full table:

| State | Entry condition | What runs | What is paused / playable | Exit |
|---|---|---|---|---|
| `DORMANT` | boss entity exists, trigger not fired | nothing (invulnerable) | normal gameplay; boss absent from targeting | region gate trigger / `BOSS_TRIGGER_RADIUS_M` crossing (R-13.6) → `INTRO` |
| `INTRO` | trigger fired | camera framing (R-4.6); session = `BOSS_INTRO` (R-12.9) | player input latched not applied; damage resolution suspended (R-14.3); **spawns + timer continue** (R-14.3, R-1.15) | `BOSS_INTRO_S` elapsed (R-12.9) → `ACTIVE` |
| `ACTIVE` | intro ended | phase attack script (§10.1–§10.2) + arena mechanics | fully playable | HP threshold crossed (R-12.3) → `PHASE_TRANSITION`; HP ≤ 0 → `DEAD` |
| `PHASE_TRANSITION` | threshold crossed | `onEnter` effects (hazards, summon burst); telegraph VFX; invulnerable | boss cannot act or take damage (R-12.5) | `BOSS_TRANSITION_S` elapsed (R-12.5) → `ACTIVE` on next phase |
| `DEAD` | HP ≤ 0 | `DEATH_DURATION_S` death sequence (R-7.6), then despawn | gameplay continues | despawn → gate rewards (R-12.13) |

Enrage (R-12.7) is not a separate state — it is a flag set on entering phase 3 (or after `SURVIVAL_BOSS_ENRAGE_AFTER_S` in Survival) that mutates speed, interval, and windups monotonically for the encounter.

`BossSystem` runs per the R-14.3 matrix: **tick** in `RUN_ACTIVE`, **tick (intro only)** in `BOSS_INTRO`, frozen elsewhere. The boss FSM is a pure function of `(state, world)` advanced by `stepBoss(state, world, dtTicks)`, step-testable and hashed (R-16.5).

### 9.3 Phase transitions and telegraph

Thresholds are `BOSS_PHASE_THRESHOLDS` of max HP (R-12.3); checked after each damage application (post step 5 of R-6.1), **never more than one transition per tick**, each entered once (monotonic phase index) (R-12.3). A boss cannot die during `PHASE_TRANSITION` because it is invulnerable there (R-12.5, R-18.11). Entering the transition plays a **telegraph** (VFX, R-12.5) and runs the phase's `onEnter` effects (spawn hazards, summon pack) (R-12.5). Attack frequency/recovery scale by `BOSS_PHASE_ATTACK_SPEED_MULT` / `BOSS_PHASE_RECOVERY_MULT` (R-12.4).

### 9.4 Health-bar / UI contract

The boss presents a dedicated HP bar (R-12.1, init brief §7), driven from the read-only sim snapshot (charter §2.3). The UI projection it consumes:

```ts
// UiProjection["boss"] (sim/snapshot/ui-projection.ts); present only while a boss is bound
interface BossBlock {
  handle: EntityHandle;
  phase: number;             // 1..BOSS_PHASE_COUNT (R-12.3)
  hp: number;                // R-7.1
  hpMax: number;             // R-12.11
  displayName: string;       // the record's displayName (§9.1)
  enraged: boolean;          // R-12.7
}
```

**Not projected (not built):** a phase count for pips, an in-transition flag for greying the HP delta during `PHASE_TRANSITION` (R-12.5), and the active telegraph (R-12.6). `08-ui-ux.md` owns the pixels; this document owns the contract.

### 9.5 Summon budget

A boss summons adds up to `BOSS_SUMMON_CAP` living adds (R-12.12); per-phase budgets are declared in `summonBudgetPerPhase` and never exceed the cap. Summons are additionally bounded by the global enemy cap (R-12.12, R-11.14) and award normal XP/Essence (R-12.12). Summon selection uses the phase's move list and the region weight column (R-11.16).

### 9.6 Arena mechanic hooks

`ArenaMechanicDef` is data (R-12.8); placement is in the region's `ArenaDef` (R-2.2, `07-world-stages.md`). MVP mechanics, per R-12.8:

- `guardian_rootbeast` → `slamZone`: ground-AoE telegraph erupting after the windup (R-12.8).
- `finalboss_rootheart` → `bossRift`: spawner emitting `RIFT_EMIT_COUNT` basic enemies per interval (R-12.8); it also hosts `slamZone` (R-12.14).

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

**06.10.1 — Every high-damage boss attack is telegraphed and avoidable.** Any move whose damage is "high" (heavy, or ≥ the phase's heavy threshold in `[06-R]` defined as any single instance that would remove more than `HEAVY_DAMAGE_FRAC` `[06-S] 0.25` of the player's current max HP) **must** set `heavy: true` and `requiresTelegraph: true`; its indicator is visible for the **entire** windup (R-12.6), and the windup is long enough to dodge at base movement (R-12.6 heavy windup). Content validation rejects a `heavy` move with `requiresTelegraph: false`. This implements init brief §7 and R-12.6. Not checked in code: the validator (`content/bosses/validate.ts`) rejects `heavy && !requiresTelegraph`; whether a move is heavy is authored, and no code reads `HEAVY_DAMAGE_FRAC`.

### 10.5 Worked example — Rootbeast phase 1

The record is `content/bosses/guardian-rootbeast.ts` `phase1`: three moves (`rb_swipe` melee, `rb_slam` heavy with a `slamZone` hook, `rb_seedpack` summon with a telegraph) and a summon burst on entry. Its windows cite the R-12.6 defaults and its hazard the R-12.8 mechanic; nothing bespoke.

Walk-through: at encounter start `rb_swipe`/`rb_slam`/`rb_seedpack` are all off cooldown; a weighted draw in id order picks a move; `rb_slam` (heavy) telegraphs for the entire heavy windup (R-12.6) before its `slamZone` hazard erupts (R-12.8); `rb_seedpack` telegraphs a summon and spawns its summon pack (R-12.12). The remaining phase scripts (Rootbeast phases 2–3, Rootheart phases 1–3) follow the same shape and are **content**, listed in §11.

---

## 11. MVP encounter list

| encounter | region | kind | phases | data file |
|---|---|---|---|---|
| Rootbeast (`guardian_rootbeast`) | `region_verdant_deep` (region 2 gate) | Guardian | 3 (R-12.3) | `content/bosses/guardian-rootbeast.ts` |
| Rootheart (`finalboss_rootheart`) | `region_rootheart_sanctum` (region 3 gate) | Final boss | 3 (R-12.3) | `content/bosses/finalboss-rootheart.ts` |

### 11.1 Boss move table (content; `DECISIONS.md` D-270)

Each move's `abilityRef` names one record in `content/bosses/moves.ts`; `sim/boss/boss-move-behaviours` runs its shape through a registry keyed by `kind`, with no branch on a move or boss id (R-12.14). A hit deals `damageFrac × BossDef.baseDamage × (1 + BOSS_DAMAGE_SCALE_COEF × (D − 1))` (R-12.11). `baseDamage` is each record's, per R-11.2. A move of `kind: "none"` is carried by the hazard or summon pack it declares. A hit of a `heavy` move also stuns the player (`R-8.12`) for `STUN_BASE_DURATION_S × (1 − playerStatusResist)` (`R-3.11`), taking the longer of that and any stun already running, and a stun that ends starts `STUN_IMMUNITY_S` of immunity; a light move never stuns, and a player inside an i-frame window (`R-7.5`) takes neither damage nor stun. A `slamZone` eruption (`R-12.8`) is a hazard and does not stun (`DECISIONS.md` D-457, owner-confirmed in D-556). The stun shows as the look of `R-30.8`.

| record (`abilityRef`) | boss | kind | reach / shape | `damageFrac` | Element | heavy |
|---|---|---|---|---|---|---|
| `rootbeast_swipe` | Rootbeast | arc | 4.2 m, 120° | 0.10 | Physical | no |
| `rootbeast_slam` | Rootbeast | none | its `slamZone` eruption (R-12.8) | — | Fire | yes |
| `rootbeast_rootquake` | Rootbeast | circle | 7.0 m about the boss | 0.30 | Earth | yes |
| `rootheart_cleave` | Rootheart | arc | 4.8 m, 140° | 0.10 | Shadow | no |
| `rootheart_lash` | Rootheart | line | 9.5 m long, 1.8 m wide | 0.35 | Shadow | yes |
| `rootheart_heartburst` | Rootheart | circle | 10.0 m about the boss | 0.50 | Shadow | yes |
| `rootbeast_charge` (Bull Rush) | Rootbeast | dash | 11.0 m line, 2.8 m wide | 0.22 | Physical | yes |
| `rootbeast_leap` (Verdant Leap) | Rootbeast | leap | lands up to 12 m away, 4.6 m circle there | 0.24 | Earth | yes |
| `rootheart_rush` (Shadow Rush) | Rootheart | dash | 13.0 m line, 2.4 m wide | 0.24 | Shadow | yes |
| `rootheart_heartfall` (Heartfall) | Rootheart | leap | lands up to 14 m away, 5.5 m circle there | 0.22 | Shadow | yes |
| `boss_summon_pack` | both | none | its summon pack (R-12.12) | — | Physical | no |

**Moving moves (`DECISIONS.md` D-685).** A `dash` and a `leap` carry the boss's body through the active window (0.5 s and 0.55 s) instead of testing a shape on its first tick (`sim/boss/boss-move-motion`, a `kind`-keyed table). A dash slides the boss `travelM` along the facing it locked (the aim tracks the player through the first half of the wind-up and holds through the second), swept against the solids, and hits a player its body passes through, once per player. A leap marks a landing through the first 40% of the wind-up (the player's position, at most `travelM` from the boss, swept to a reachable point), holds it through the last 60%, crosses to it in a straight line over the active window and slams a circle of `reachM` the tick it lands; its telegraph circle is drawn at the marked point. Rootbeast has Bull Rush from phase 1 and Verdant Leap from phase 2; Rootheart has Shadow Rush from phase 1 and Heartfall from phase 2; all four are in phase 3. Each is heavy: the telegraph shows for the whole wind-up, and a hit stuns.

**Why these numbers.** The slam's `SLAM_ZONE_DAMAGE` Fire (R-12.8) at the gate boss damage factor already removes about half of a 100 HP player per hit, so it sets the floor on how fast an un-dodging player dies. The other moves are sized so the whole script is a real but dodgeable threat: a light move (swipe, cleave) costs a small share of base health, a heavy move (rootquake, lash, heartburst) a larger one and always telegraphs for the whole heavy windup (§10.4). With the move cooldowns in the records, a 100 HP player who stands still next to the Rootbeast at `D` = 4.5 dies in 15 to 20 s in phase 1, 13 to 16 s in phase 2 and 9 to 12 s in phase 3 (measured, `DECISIONS.md` D-270). Reach is a few tenths of a metre beyond the boss's stopping distance (its smallest move `maxRangeM`), so a player who steps back once the windup starts is clear before the active frame.

Rootbeast's slam cooldown is 9.0 / 9.0 / 8.0 s in phases 1 / 2 / 3. Its rootquake and Rootheart's heartburst carry no `slamZone` hook: their own circle is their damage. Rootheart hosts `slamZone` beside `bossRift`, so its phase 2 `onEnter` hazard (R-12.4) exists (R-12.14).

### 11.2 Boss movement (`DECISIONS.md` D-272)

A boss walks only while `ACTIVE` and not mid-attack (`sim/boss/boss-movement`). Its speed is the record's `moveSpeedMps` times `enrageSpeedMult` (R-12.7); it stops at the smallest `maxRangeM` among the current phase's moves. Each tick's step is swept per axis against the region's solids and clamped to the arena by the boss's capsule radius, so it slides along what blocks it; it first probes ahead with the fixed feeler fan of R-12.15 (forward, ±30°, ±60°, each `BOSS_FEELER_LENGTH_M` long) and walks the first clear ray in ascending index. It keeps the side it chose for `BOSS_STEER_COMMIT_TICKS` ticks, so it does not jitter. When every ray is blocked it walks along the face toward its committed side, or toward the side with the shorter way round (counted in 0.25 m probe steps; a tie goes left). There is no pathfinding (R-11.4). The only movement state is the steering memory (`steerSide`, `steerTicksLeft`), which is part of the hashed `Boss` row. A player standing where the gap is narrower than the boss's capsule (R-2.7) cannot be walked up to; the boss's ground moves still reach there. A boss is placed only at a point where its capsule clears every solid it collides with (R-12.16), so it never starts inside a solid or wedged between two.

No MVP mini-boss encounter exists — mini-boss is listed in R-11.1 for completeness but **no MVP encounter spawns it** (R-11.19) and it is deferred (§11). Region gates and portal wiring are owned by R-1.8/R-1.9 and `07-world-stages.md`. Survival's periodic bosses are the same two definitions drawn in cycle order (R-1.12) and do not add content.

---

## 12. Traceability

Each in-scope rule maps to the section that implements it and the module/file that owns it; sections are this document.

| R-ID | Section | Owning module / file |
|---|---|---|
| R-11.1 | §2.3 | `content/enemies/index.ts` (`ENEMY_DEFS`), one file per archetype |
| R-11.2 | §2.1–2.3 | `content/enemies/types.ts` (schema), `content/enemies/index.ts` |
| R-11.3 | §3 | `sim/ai/behaviours/registry.ts` |
| R-11.4 | §4.6 | `sim/ai/behaviours/*` |
| R-11.5 | §7.1 | `sim/spawn/difficulty.ts` |
| R-11.6 | §2.2 | `sim/spawn/difficulty.ts` |
| R-11.7 | §3.1, §4.3 | `sim/ai/enemy-ai-core.ts`, `EnemyAISystem` in `sim/ai/enemy-movement-system.ts` |
| R-11.8 | §4.1–4.4 | `sim/ai/steering.ts`, `sim/ai/enemy-movement-system.ts` |
| R-11.9 | §5.1 | `sim/ai/enemy-attack-executor.ts`, `sim/ai/enemy-attack-system.ts` |
| R-11.10 | §5.1–5.2 | `sim/ai/enemy-attack-executor.ts` |
| R-11.11 | §5.4 | `sim/ai/enemy-damage-reaction.ts` |
| R-11.12 | §7.1–7.2 | `sim/spawn/spawn-director.ts` |
| R-11.13 | §7.1 | `sim/spawn/spawn-director.ts` |
| R-11.14 | §7.5 | `sim/spawn/caps.ts`, `sim/ecs/pools/registry.ts` (enemy pool capacity) |
| R-11.15 | §7.3 | `sim/spawn/placement.ts` |
| R-11.16 | §7.2, §8.1 | `sim/spawn/archetype-table.ts` |
| R-11.17 | §7.1, §8.1 | `sim/spawn/wave-controller.ts` |
| R-11.18 | §6 | `sim/spawn/elite-promotion.ts` |
| R-11.19 | §11 | (content — none) |
| R-12.1 | §9.1 | `content/bosses/types.ts` |
| R-12.2 | §9.2 | `sim/boss/boss-fsm.ts` |
| R-12.3 | §9.3 | `sim/boss/boss-fsm.ts` |
| R-12.4 | §9.3, §10.2 | `sim/boss/boss-move-scheduler.ts` |
| R-12.5 | §9.3 | `sim/boss/boss-fsm.ts` |
| R-12.6 | §10.1, §10.4 | `sim/boss/boss-move-scheduler.ts` |
| R-12.7 | §9.2, §10.2 | `sim/boss/boss-fsm.ts` |
| R-12.8 | §9.6 | `sim/boss/arena-mechanics.ts` |
| R-12.9 | §9.2 | `sim/boss/boss-fsm.ts` |
| R-12.10 | §9.7 | `sim/boss/boss-damage-rules.ts` |
| R-12.11 | §2.2, §9.1 | `sim/boss/boss-scaling.ts` |
| R-12.12 | §9.5 | `sim/boss/boss-summons.ts` |
| R-12.13 | §9.8 | `sim/boss/boss-rewards.ts` |
| R-11.20 | §6 | `sim/spawn/elite-promotion.ts`, `content/enemies/elites/` |
| R-11.21 | §7.3 | `sim/spawn/boss-materialisation.ts` |
| R-11.22 | §8.2 | `sim/spawn/difficulty.ts` (`roundMult`) |
| R-11.23 | §7.2 | `sim/spawn/archetype-table.ts` |
| R-11.24 | §7.1 | `sim/spawn/round-burst.ts` |
| R-12.14 | §11.1 | `sim/boss/boss-move-behaviours.ts` |
| R-12.15 | §11.2 | `sim/boss/boss-movement.ts` |
| R-12.16 | §11.2 | `sim/spawn/boss-materialisation.ts` |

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

1. **Second MVP elite type (`elite_stormshell`).** R-11.1 requires **two elites** (init brief §20.1); R-11.20 names them. Resolved: authored in `src/content/enemies/elites/elite-stormshell.ts`, fixed-stat on base `tank_bulwark`.
2. **Off-camera spawn policy.** §7.3 uses the ring radius (R-11.15) as the intended off-camera mechanism and does not reject on-camera spawns (R-4.7 forbids camera-driven placement). **Needs a decision** if explicit off-camera rejection is wanted; minimal default: ring radius only.
3. **Unstick teleport budgeting.** Resolved: §4.5 repositions the same entity; no budget differential exists.
4. **Elite modifier pool contents.** Three shipped; `mod_summoner` blocked on `DECISIONS.md` D-37 (§6.2).
5. **Mini-boss encounter.** Deferred per R-11.19; no MVP encounter spawns it. Minimal default: none, tier row retained (R-9.1).
6. **Boss move scripts beyond the worked example.** §10.5 fixes the shape and gives Rootbeast phase 1 only. Rootbeast phases 2–3 and Rootheart phases 1–3 are content. Minimal default: one melee, one AoE/arena mechanic, one signature per phase (R-12.4, init brief §7). Resolved: the scripts are authored in `content/bosses/**` and their move numbers are §11.1 (`DECISIONS.md` D-270).
7. **Heavy-damage threshold (`HEAVY_DAMAGE_FRAC`).** §10.4 introduces a `[06-*]`-style content default for what counts as a "high-damage" move requiring a telegraph. **Needs a decision** whether this becomes a rulebook constant; minimal default: 25% of current max HP.
8. **Behaviour-parameter defaults (`[06-A]`…`[06-S]`).** Advisory content defaults introduced where the rulebook fixes no value; they are balance data, not rules. **Needs a decision** to move any into `01-core-rules.md`.