# 10 — Modules, layers, and separability

**Status:** authoritative for separability; complete for MVP.
**Owner layer(s):** all (L0 `core` … L6 `app`). This document governs every layer; it does not own the internals of any module, only their boundaries.
**Depends on:** `DESIGN-CHARTER.md` §2.3 (the layer model), §2.4 (the extensibility contract), §2.2 (entity identity), §2.6 (determinism seams), §3 (house style); `01-core-rules.md` (all `R-*` cited, never restated); `docs/horden_spec_and_development_plan_init.md` v1.1 (§14 stack, §15 runtime architecture, §16 performance, §19 suggested structure, §20 MVP scope, §23 development rules).
**Referenced by:** every document in `docs/design/`. The sibling docs' traceability tables name *proposed* owning modules; those proposals become binding here. `11-content-schemas.md`, `12-save.md`, `13-performance.md`, and `14-testing.md` all place their artefacts into the tree this document fixes.
**Rule IDs owned:** none new. This document implements the architectural rules of the charter and the module-facing consequences of `R-1.2`, `R-16.*` (determinism, caps, hashing) and the caps that systems must respect (`R-11.14`, `R-18.17`). It cites those IDs and restates no number.

> **This supersedes init brief §19.** The `src/game/**` sketch in init brief §19 is a *suggestion* (it says so itself). The tree in §3 of this document is the authoritative project structure. Where this document deviates from §19, the deviation is listed with its reason in §3.4. A sibling doc's traceability table that names a file not in this tree is a bug in that table and is corrected here (§3.3, "Conflicts resolved").

---

## 1. Purpose and the three mechanisms

**The goal, in the user's words: changing one file must not break the whole game.**

Concretely, that means a developer who adds a status effect, tunes an enemy, or swaps a renderer must be able to do it by touching a bounded, declared set of files — and must be *forbidden by the build* from accidentally reaching into the rest. The requirement is not documentation discipline; it is enforced by three mechanisms that together make the codebase a set of replaceable parts rather than a web of imports.

| # | Mechanism | What it delivers | Where specified |
|---|---|---|---|
| (a) | **The layer model with downward-only imports** | A module can be changed without knowing anything above it, because nothing above it is importable from it. The sim cannot break render by changing because it cannot name render. | §2 |
| (b) | **Public entrypoints hiding internals** | A module's surface is exactly its exported names. Everything unexported is free to change; two modules can both evolve internally as long as their entrypoints hold. | §4, §5 |
| (c) | **Data-driven registries that make extensions additive** | A new ability, enemy, effect, system, or event is *added to a table*, never *branched into an existing one*. The classic "one giant `switch` grows forever" failure mode is structurally impossible. | §7, §8, §9 |

Everything below elaborates these three. Mechanism (a) is the load-bearing one: §5 states the import rules as enforceable constraints, and §6 states the three tools that enforce them, all of which must pass. Mechanisms (b) and (c) are what make the rules *ergonomic* rather than merely restrictive — an author who wants to add content has a clean, documented path (§7) that touches no existing file they do not expect to touch.

The payoff section is §7, **Extension recipes**: a file-by-file checklist per extension, each stating explicitly which files are *not* touched. If a recipe ever requires editing a file it does not list, the design is wrong — that is the falsifiable test of this whole document.

---

## 2. The layer model

Strict downward-only dependencies (charter §2.3). A module may import **only** from layers strictly below it, and only through that module's public entrypoint (§5). This is the separability spine: a change in a lower layer can break the layers above it, but a change in an upper layer can never break a lower one, because the lower layer does not know the upper one exists.

```
L6  app          composition root (Vite entry, providers, routing, the one place layers meet)   → all
L5  ui           React: menus, HUD, overlays, settings                                         → L4,L3,L1,L0
L4  render       three.js / R3F adapters, VFX, camera, audio playback                          → L3,L2(read-only),L1,L0
L3  services     save, asset loading, input capture, audio bus, clock, sim driver              → L1,L0
L2  sim          engine: ecs, systems, rules, spawn, combat, progression, ai, boss, stage      → L1,L0
L1  content      data definitions + schemas + validation, balance tables                       → L0
L0  core         contracts, math, rng, ids, events, time, errors                               → nothing
```

### 2.1 The layer table

| Layer | Directory | Responsibility | May depend on | May **not** depend on | Why |
|---|---|---|---|---|---|
| **L0 `core`** | `src/core/` | Pure contracts and primitives that every layer may use: the entity handle, the math library, RNG streams, the tick/time helpers, the event type declarations, error types, the packed id allocator. No game rules, no content. | nothing (leaf) | every other layer | It is the shared vocabulary. If it depended on anything, every layer would transitively depend on that thing and the model would collapse. It must be dependency-free so it can be imported anywhere, including inside a unit test with no other layer present. |
| **L1 `content`** | `src/content/` | Data definitions and their schemas: ability/upgrade/evolution records, enemy/boss/elite defs, region/arena/hazard defs, creature records, balance tables (XP curve, spawn weights), the behaviour key tables. Plain data plus schema validators. | L0 | L2 `sim`, L3, L4, L5, L6 | Content is *data*. It must be loadable and validated with no engine present (a schema test runs with only `core`). If content imported sim, sim's iteration order and RNG would leak into data authoring, and the "data-only change" promise (§8) would be false. |
| **L2 `sim`** | `src/sim/` | The game engine: ECS, component stores, the scheduler and system registry, combat, abilities, progression, AI, boss FSM, stage FSM, spatial hash, pools, rule implementations. Consumes content read-only through a registry snapshot. | L1, L0 | L3 `services`, L4 `render`, L5 `ui`, L6 `app`; `three`, `react`, any DOM | The sim must run **headless**: in Vitest, no DOM, no WebGL, no timers (charter §2.3, R-14.12). This is the single rule that makes the whole of gameplay unit-testable and replayable. It also keeps gameplay truth free of any rendering or wall-clock concern. |
| **L3 `services`** | `src/services/` | The app-side infrastructure the sim and above consume through injected seams: the frame clock / `SimLoop` driver, OS input capture (produces `InputFrame`), the audio bus, the asset loader, the save service (`idb`), settings persistence. | L1, L0 | L4, L5, L6 | Services are the boundary between the pure engine and the browser. The sim must not import them (it receives them as injected `deps`, charter §2.6); they must not import render/ui or they would drag three/react into headless code. Save must not know about React. |
| **L4 `render`** | `src/render/` | three.js / R3F adapters: scene, camera rig, instanced actors, VFX, telegraph indicators, camera shake, audio *playback* of bus cues. Reads sim snapshots and events only. | L3, **L2 read-only**, L1, L0 | L5, L6; must never *write* sim state | Rendering reads the snapshot and never owns gameplay truth (charter §2.3, R-2.12). Lane S it may take only through sim's read-only snapshot/reader types and `EventSource` — enforced as a narrow allow-list (§6, rule IR-4). Lane D it takes directly from `services/save`, with no sim in the path (IR-4a). This is why a renderer swap cannot change the game's outcome. |
| **L5 `ui`** | `src/ui/` | React menus, HUD, level-up overlay, pause, results, settings, laboratory, character select. Consumes the throttled UI-state projection and events; owns React/Zustand UI state. | L4, L3, L1, L0 | L6; **L2 directly (at all)** | UI must never read per-frame sim state directly (charter §2.3); it reads the projection (a plain data shape) rather than importing `sim`. This keeps 60 Hz ticks decoupled from React renders (init brief §15.1) and lets the whole UI be developed against a fixture projection with no sim. |
| **L6 `app`** | `src/app/` | The composition root: the Vite entry, `<App/>`, routing between hub and run, React providers, and the *one* module (`src/app/run/`) that wires sim + services + render + ui together and starts the loop. | all layers | — (topmost) | Someone must be allowed to import everything, or nothing could be assembled. Concentrating that in exactly one directory means "no upward imports" is enforceable everywhere else, and the assembly point is a single reviewable file. |

### 2.2 Why downward-only, in one line each

- **Headless testability.** Nothing below a layer can reach up into it, so the sim and content can be exercised by Vitest with no browser (R-14.12; §12).
- **Replaceability.** A layer can be rewritten as long as it keeps its entrypoint (§5); the layers above see only the entrypoint.
- **Blast radius.** A change's possible breakage is bounded above by its layer, never below and never sideways outside declared pushes.
- **Determinism containment.** Every rule that touches wall-clock or unordered iteration (R-16.3) is confined to `sim`, `core`, and `content` by construction, so lint and the architecture test have a small surface to police.

### 2.3 Per-layer contents

The concrete modules and directories of each layer. Full annotation (exports, sibling imports, owning doc) is in §3.

**L0 `core`** — `core/contracts/` (cross-layer type sketches: `System`, `EventSink`, `SnapshotReader`, `ContentReader`, `SaveBoundary`; §11), `core/ecs/` (handle packing, free-list allocator, `SparseSet`), `core/math/` (Vec2/Vec3, `moveTowards`, clamps, `EPS_NORM`, capsule/AABB primitives), `core/rng/` (the 5 named streams, SplitMix64, seeding), `core/time/` (`TICKS_PER_SECOND`, `secondsToTicks`, `SimClock` type), `core/events/` (the event kind union and every payload type), `core/errors/` (typed error classes), `core/ids/` (id brands, `NULL_HANDLE`).

**L1 `content`** — `content/schemas/` (Zod/JSON-schema validators per record type), `content/abilities/`, `content/upgrades/`, `content/evolutions/`, `content/passives/`, `content/enemies/` (roster + `EnemyDef` types), `content/bosses/`, `content/elites/`, `content/creatures/`, `content/maps/verdant_wilds/` (region JSON + generated colliders), `content/hazards/`, `content/meta/` (permanent upgrades, unlocks), `content/balance/` (XP curve, spawn weight tables, difficulty constants mirroring `01-core-rules.md`), `content/registry/` (the assembled `ContentRegistry` + version string), `content/keys/` (the behaviour/effect/system key tables — the *declared* string unions and their registry maps, §8).

**L2 `sim`** — `sim/ecs/` (component stores, `World`, lifecycle, pools), `sim/systems/` (one file per system + `registry.ts`), `sim/combat/` (damage pipeline, health, status, targeting, collision, projectiles, zones, triggers), `sim/abilities/` (instance factory, behaviour factories + registry, ability system), `sim/upgrades/` (offer generator, eligibility, slot manager, apply, evolution resolver), `sim/progression/` (XP, level-up FSM, derived stats, essence ledger, run result), `sim/ai/` (enemy AI system, steering, behaviour modules + registry, attack executor), `sim/spawn/` (spawn director, wave controller, placement, scaling, elite promotion), `sim/boss/` (boss FSM, move scheduler, arena mechanics, damage rules, rewards), `sim/stage/` (stage FSM, portal, transition, region static), `sim/world/` (ground query, bounds, static geometry grid), `sim/spatial/` (dynamic + static grids), `sim/physics/` (Rapier bridge for player/env only), `sim/hash/` (state hash), `sim/snapshot/` (render + UI projections), `sim/session/` (run session FSM), `sim/bootstrap.ts`, `sim/step.ts`, `sim/index.ts` (public surface).

**L3 `services`** — `services/clock/` (`SimLoop`, accumulator, visibilitychange), `services/input/` (keyboard/pointer capture → `InputFrame`), `services/audio/` (bus, cue playback), `services/assets/` (GLB/texture/audio loader), `services/save/` (`SaveService`, settle, meta purchase, unlocks, stats, migrations), `services/settings/` (settings store). `services/sim-bridge/` **does not exist** — LAY-1 moved the projection push to **L5 `ui/sim-bridge/`** (§3.2), because a services-layer module writing `ui/store` would be an upward import.

**L4 `render`** — `render/scene/` (canvas, root scene), `render/camera/` (follow rig, lock-on, push-in, boss framing), `render/actors/` (instanced enemy/player/orb renderers), `render/effects/` (VFX pools, damage numbers, hit flashes), `render/telegraphs/`, `render/shake/`, `render/audio/` (cues → audio bus), `render/snapshot/` (interpolation buffers, snapshot consumers), `render/harness/` (M2's §11.3 feel-check harness — minimal-render, dev-gated, deleted at M6; owner `15` §11.3, §11.3.5).

**L5 `ui`** — `ui/hub/` (main menu, character select, laboratory, statistics), `ui/hud/`, `ui/overlays/` (level-up, pause, results, boss bar), `ui/components/`, `ui/store/` (Zustand stores — UI-only), `ui/sim-bridge/` (publishes the UI projection into `ui/store`; the L2→L5 seam, §3.2 LAY-1), `ui/theme/` (Tailwind tokens).

**L6 `app`** — `app/main.tsx` (Vite entry), `app/App.tsx` (providers + routing), `app/routes/` (hub route, run route), `app/run/` (the run assembly: builds `SimDeps`, starts `SimLoop`, binds render/ui/services).

---

## 3. The module map

This is the definitive directory tree for the project. Every module named in a sibling doc's traceability table appears here **exactly once**; where a sibling named the same concept differently, §3.3 records the resolution.

**Naming convention (binding):** directories and files are **lower-kebab-case** (`damage-pipeline.ts`, `offer-generator.ts`, `boss-fsm.ts`). Exported symbols are PascalCase (`DamageSystem`, `BossFsm`). A system's `SystemDef.id` (`"PlayerMovementSystem"`) is a stable PascalCase **string**, independent of its file name. Sibling tables written in `camelCase` or `PascalCase` normalise onto this convention as listed in §3.4.

### 3.1 Directory tree

```text
public/
└── assets/                        # GLB, textures, audio, effects, generated colliders (presentation + data, not code)

src/
├── core/                          # L0 — contracts, math, rng, ids, events, time, errors
│   ├── contracts/                 # cross-layer interface sketches (§11): system, factories, sinks, readers
│   ├── ecs/                       # entity handle packing, free-list allocator, SparseSet
│   ├── math/                      # Vec2/Vec3, moveTowards, clamps, capsule + AABB primitives, EPS_NORM
│   ├── rng/                       # 5 named streams, SplitMix64, seeding, RngFactory
│   ├── time/                      # TICKS_PER_SECOND, secondsToTicks, SimClock type
│   ├── events/                    # the EventKind union + every payload type (single declaration site)
│   ├── input/                     # the InputFrame type only (produced by services, consumed by sim)
│   ├── ids/                       # branded id types, NULL_HANDLE
│   └── errors/                    # typed error classes
│
├── content/                       # L1 — data definitions, schemas, balance, key tables, registry
│   ├── schemas/                   # validator per record type (Zod/JSON-schema)
│   ├── keys/                      # declared string-key unions + registry maps (behaviour/effect/system keys)
│   ├── abilities/                 # AbilityDef records (8 standard + 3 ultimates)
│   ├── passives/                  # passive records (5)
│   ├── upgrades/                  # UpgradeDef records (categories, rarity, eligibility)
│   ├── evolutions/                # EvolutionDef recipes
│   ├── creatures/                 # creature records (emberling, aquafin, thornback)
│   ├── enemies/                   # EnemyDef + EliteDef records, roster, types
│   ├── bosses/                    # BossDef records + phase/move scripts (guardian_rootbeast, finalboss_rootheart)
│   ├── hazards/                   # HazardDef records
│   ├── maps/verdant_wilds/        # region JSON (gameplay-authoritative) + generated *.colliders.json
│   ├── meta/                      # permanent upgrades, unlock definitions
│   ├── balance/                   # XP curve table, spawn weight tables, difficulty constants
│   └── registry/                  # assembled ContentRegistry + version string
│
├── sim/                           # L2 — the engine (headless; imports only content + core)
│   ├── ecs/                       # World, component stores, lifecycle, pools
│   │   ├── entity.ts              # packed handle + free-list (R-16.7)
│   │   ├── lifecycle.ts           # deferred destroy, DYING window, reset()
│   │   ├── stores/                # SoA/AoS component stores
│   │   └── pools/                 # PoolRegistry + enemy/projectile/orb/zone/instance pools
│   ├── systems/                   # one file per registered system + registry.ts
│   │   ├── registry.ts            # SystemRegistry table (the only place systems are listed)
│   │   ├── input-system.ts
│   │   ├── run-timer.ts
│   │   ├── player-movement-system.ts
│   │   ├── enemy-ai-system.ts
│   │   ├── spawn-system.ts
│   │   ├── targeting-system.ts
│   │   ├── ability-system.ts
│   │   ├── projectile-system.ts
│   │   ├── collision-system.ts
│   │   ├── damage-system.ts
│   │   ├── status-effect-system.ts
│   │   ├── experience-system.ts
│   │   ├── upgrade-system.ts
│   │   ├── boss-system.ts
│   │   ├── stage-system.ts
│   │   └── cleanup-system.ts
│   ├── combat/                    # damage, health, status, targeting, collision, projectiles, zones, triggers
│   │   ├── damage-instance.ts     # the DamageInstance record + pool
│   │   ├── damage-pipeline.ts     # the only writer of pipeline working fields
│   │   ├── stats.ts               # StatBlock + StatModifier model (assembly for combat)
│   │   ├── health.ts              # the closed health/shield/invuln mutation set
│   │   ├── death.ts               # death sequencing + rewards hook
│   │   ├── status.ts              # status instance container, apply/tick/expire
│   │   ├── status-effects/         # per-effect modules + registry.ts (the effect dispatch table)
│   │   ├── targeting.ts           # 7-strategy targeting service over the spatial hash
│   │   ├── los.ts                 # line-of-sight ray vs static grid
│   │   ├── projectiles.ts         # projectile lifecycle + per-projectile hit set
│   │   ├── zones.ts               # area effects + persistent zones
│   │   ├── summons.ts             # summon spawn/ownership (R-5.16)
│   │   ├── triggers.ts            # on_hit/on_kill/on_damaged/on_death dispatch (next-tick queue)
│   │   ├── drops.ts               # reward step: orb/essence/heal drops (R-5.14, R-9.3)
│   │   ├── content-refs.ts        # typed accessors into the ContentRegistry
│   │   ├── system-order.ts        # the combat slice of the tick order (documentation constant)
│   │   └── collision/             # shapes.ts, layers.ts, narrow.ts, broad.ts
│   ├── abilities/                 # ability instances, behaviour factories, ability system support
│   │   ├── behaviors/             # behavior factories + registry.ts (the ability dispatch table)
│   │   ├── instance-factory.ts    # AbilityInstance creation + slot assignment
│   │   ├── cooldowns.ts           # per-ability cooldown/interval anchors
│   │   ├── fire-order.ts          # R-5.5 slot/def-id firing order
│   │   └── emission.ts            # spread/fan emission (R-5.10)
│   ├── upgrades/                  # offer generation, eligibility, slots, apply, evolution
│   │   ├── offer-generator.ts     # R-9.9/R-10.5 pure draw function
│   │   ├── eligibility.ts         # R-10.6/R-10.10 predicates
│   │   ├── rarity.ts              # R-10.3/R-10.4 weights + fortune
│   │   ├── slot-manager.ts        # R-5.1/R-10.9 slot accounting
│   │   ├── level-cap.ts           # R-10.8 caps
│   │   ├── apply.ts               # applyUpgrade per category (R-10.7, R-10.11)
│   │   ├── effect-handlers.ts     # SIM_EFFECT_HANDLERS registry: EffectKind → apply handler
│   │   └── evolution-resolver.ts  # R-10.12 recipe arming + application
│   ├── progression/               # XP, level-up FSM, derived stats, ledger, run result
│   │   ├── experience.ts          # R-9.6/R-9.7 XP award + threshold loop
│   │   ├── xp-orb.ts              # orb component, magnet, pickup (R-9.2, R-9.4)
│   │   ├── level-up.ts            # the level-up sub-FSM (R-9.8) nested in the session FSM
│   │   ├── choice-gen.ts          # trigger + fallback ladder wrapper around offer-generator
│   │   ├── derived-stats.ts       # run-level recompute orchestration + meta pool (R-15.9)
│   │   ├── essence-ledger.ts      # run-scoped Essence award ledger (R-15.4)
│   │   └── run-result.ts          # immutable RunResult payload (R-1.11, R-1.13)
│   ├── ai/                        # enemy AI: system, steering, behaviour modules, attack executor
│   │   ├── behaviours/            # enemy behaviour modules + registry.ts
│   │   ├── steering.ts            # seek/arrive/flee/separation/avoidance primitives (R-11.8)
│   │   ├── enemy-movement-system.ts   # applies BehaviourIntent through steering
│   │   ├── enemy-attack-executor.ts   # resolves attack requests via the offense model
│   │   └── enemy-damage-reaction.ts   # stagger/hit reaction (R-11.11)
│   ├── spawn/                     # the spawn director and its data-driven tables
│   │   ├── spawn-director.ts      # budget accumulator + spend loop (R-11.12)
│   │   ├── wave-controller.ts     # wave clock + budget throttle (R-1.6, R-11.17)
│   │   ├── placement.ts           # ring/anchor spawn placement (R-11.15)
│   │   ├── archetype-table.ts     # weighted archetype selection (R-11.16)
│   │   ├── difficulty.ts          # the D scalar (R-11.5)
│   │   ├── scaling.ts             # per-stat enemy scaling (R-11.6)
│   │   ├── elite-promotion.ts     # elite promotion + modifier roll (R-11.18)
│   │   └── caps.ts                # concurrency/pool cap guards (R-11.14, R-18.4)
│   ├── boss/                      # boss framework
│   │   ├── boss-fsm.ts            # DORMANT→INTRO→ACTIVE⇄PHASE_TRANSITION→DEAD (R-12.2)
│   │   ├── boss-move-scheduler.ts # deterministic move selection + windup/active/recovery (R-12.4, R-12.6)
│   │   ├── arena-mechanics.ts     # slamZone/bossRift placement + ticks (R-12.8)
│   │   ├── boss-damage-rules.ts   # CC immunity + damageCapPerHit (R-12.10)
│   │   ├── boss-scaling.ts        # boss HP/damage scaling (R-12.11)
│   │   ├── boss-summons.ts        # add summoning + cap (R-12.12)
│   │   └── boss-rewards.ts        # gate open + tier rewards + unlock (R-12.13)
│   ├── stage/                     # region progression, portals, transitions, static world
│   │   ├── stage-fsm.ts           # the stage state machine (§8 of 07)
│   │   ├── portal.ts              # portal spawn/charge/activate (R-13.4, R-1.9)
│   │   ├── transition.ts          # region teardown + place + forced level-up (R-13.5)
│   │   └── final-boss-gate.ts     # final-region trigger radius (R-13.6)
│   ├── world/                     # static geometry queries
│   │   ├── ground.ts              # sampleGroundHeight (R-2.5)
│   │   ├── bounds.ts              # arena bounds clamp + walls (R-2.4)
│   │   ├── static.ts              # the static AABB set + static grid (R-2.7)
│   │   ├── hazards.ts             # hazard AABB overlap + tick timer (R-2.6)
│   │   └── hazards/               # per-kind hazard tick modules + registry.ts
│   ├── player/                    # player kinematics primitives (R-3.1–R-3.14)
│   │   └── kinematics.ts          # accel/decel, jump, dash, ground snap helpers
│   ├── spatial/                   # uniform spatial hash (R-2.10)
│   │   └── spatial-hash.ts        # dynamic grid rebuild + radius queries
│   ├── physics/                   # Rapier bridge for player + environment only (R-2.9)
│   │   └── bridge.ts              # sim-tick-driven Rapier step, capsule/env colliders
│   ├── snapshot/                  # the two read-only projections (R-2.12)
│   │   ├── render-snapshot.ts     # double-buffered packed entity block + alpha
│   │   └── ui-projection.ts       # throttled HUD/level-up projection
│   ├── session/                   # the run session FSM (R-1.14)
│   │   └── session-fsm.ts         # BOOTSTRAP…RUN_RESULTS transitions + phase masks
│   ├── hash/                      # replay state hash (R-16.5)
│   │   └── state-hash.ts          # FNV-1a/xxHash64 over hashed fields + content version
│   ├── bootstrap.ts               # builds the initial World from SimDeps
│   ├── step.ts                    # fixed-step advance: drives the system registry each tick
│   └── index.ts                   # PUBLIC SURFACE: createSim, stepSimulation, snapshot types
│
├── services/                      # L3 — browser/infra boundary, injected into sim
│   ├── clock/                     # SimLoop: accumulator, sub-step clamp, visibilitychange (R-14.1)
│   │   └── sim-loop.ts            # PUBLIC SURFACE
│   ├── input/                     # OS capture → InputFrame (R-14.6)
│   ├── audio/                     # audio bus + cue playback
│   ├── assets/                    # GLB/texture/audio loader
│   ├── save/                      # SaveService + settle + meta + unlocks + stats + migrations
│   │   ├── save-service.ts        # PUBLIC SURFACE: the only IndexedDB writer (R-18.8)
│   │   ├── settle.ts              # run settle transaction (R-15.4)
│   │   ├── meta.ts                # permanent-upgrade purchase (R-15.5)
│   │   ├── unlocks.ts             # unlock evaluation (R-15.7)
│   │   └── stats.ts               # durable statistics accumulation (R-15.1)
│   ├── settings/                  # settings store (camSensitivity, difficulty, reduceMotion)
│   └── (no sim-bridge here — LAY-1: it lives in L5 `ui/sim-bridge`, §3.2)
│
├── render/                        # L4 — three.js / R3F; reads snapshots + events only
│   ├── scene/                     # canvas + root scene graph
│   ├── camera/                    # follow rig, lock-on, push-in, boss framing (R-4)
│   ├── actors/                    # instanced player/enemy/orb/boss renderers
│   ├── effects/                   # VFX pools, damage numbers, hit flashes
│   ├── telegraphs/                # telegraph indicators (R-12.6)
│   ├── shake/                     # screen shake (R-4.5)
│   ├── audio/                     # consumes events → audio bus
│   ├── snapshot/                  # interpolation buffers + snapshot consumers
│   └── harness/                   # M2 feel-check harness (§11.3); dev-gated, deleted at M6
│
├── ui/                            # L5 — React menus, HUD, overlays (no direct sim import)
│   ├── start/                     # pre-route entry gate: the three-option start screen (outside the router)
│   ├── hub/                       # main menu, character select, laboratory, statistics
│   ├── hud/                       # HP/XP/ability/ultimate/region/objective widgets
│   ├── overlays/                  # level-up, pause, results, boss bar
│   ├── components/                # shared React components
│   ├── store/                     # Zustand UI stores (UI-only state)
│   ├── sim-bridge/                # publishes the UI projection into ui/store (L2→L5 seam, LAY-1)
│   ├── debug/                     # dev overlay: read-only DOM/HTML panel over the L5 view-model (M1)
│   └── theme/                     # Tailwind tokens
│
└── app/                           # L6 — composition root (the only place all layers meet)
    ├── main.tsx                   # Vite entry
    ├── App.tsx                    # providers + routing
    ├── routes/                    # hub route, run route
    ├── dev/                       # dev entry: fixture loader + debug host + step/pause controls (M1)
    └── run/                       # builds SimDeps, starts SimLoop, binds sim+render+ui+services
```

### 3.2 Annotated module table

Each module: its layer, its one-line responsibility, its **public exports** (the entire cross-module surface — §5), the sibling modules it may import, and the doc that specifies it. "imports" lists *allowed* sibling modules only; anything not listed is forbidden.

**L0 `core`**

| Module | Responsibility | Public exports | May import | Spec |
|---|---|---|---|---|
| `core/contracts` | Cross-layer type sketches (interfaces only, no logic) | `System`, `BehaviorFactory`, `EffectFactory`, `EventSink`, `EventSource`, `SnapshotReader`, `ContentReader`, `SaveBoundary` | `core/*` | this doc §11, `02` §2.1 |
| `core/ecs` | Handle packing, free-list allocator, `SparseSet` | `EntityHandle`, `NULL_HANDLE`, `idx`, `gen`, `allocHandle`, `freeHandle` | `core/math`, `core/ids` | `02` §4.1–4.2 |
| `core/math` | Vector/scalar math, clamps, capsule/AABB primitives | `Vec2`, `Vec3`, `moveTowards`, `clamp`, `normalize`, `EPS_NORM` | `core/errors` | `02`, `03` |
| `core/rng` | The 5 named streams, seeding, `RngFactory` | `RngStream`, `RngStreams`, `RngFactory`, `SplitMix64`, stream names | `core/ids`, `core/errors` | `02` §7, `01` R-16.1 |
| `core/time` | Tick constants and conversion | `TICKS_PER_SECOND`, `secondsToTicks`, `SimClock` | — | `02` §3, `01` R-1.1 |
| `core/events` | The event kind union + every payload type | `EventKind`, `GameEvent<K>`, all payload interfaces | `core/ecs`, `core/math` | `02` §8, `01` R-6.12 |
| `core/input` | The `InputFrame` type only | `InputFrame`, `INPUT_BUTTON` | `core/math` | `02` §3.5, `01` R-14.6 |
| `core/ids` | Branded id types | `EntityHandle`, `AbilityDefId`, `EnemyDefId`, `UpgradeDefId`, `RegionId`, `CreatureId` | — | `02`, `11` |
| `core/errors` | Typed errors | `ContentValidationError`, `SimInvariantError` | — | `02` §10.2 |

**L1 `content`** (all modules may import only `core`)

| Module | Responsibility | Public exports | Spec |
|---|---|---|---|
| `content/schemas` | A validator per record type; rejects malformed records at load | `validateAbility`, `validateUpgrade`, `validateEnemy`, `validateBoss`, `validateRegion`, `validateEvolution`, `validateHazard`, `validateCreature`, `validateMeta` | `11`, `02` §10.2 |
| `content/keys` | The declared string-key unions and their registry maps (behaviour keys, effect keys, hazard keys, unlock keys) — the *vocabulary*, so sim and content agree on legal kinds | `BehaviorKey`, `EffectKind`, `HazardKind`, `EVOLUTION_OVERRIDE_KEYS` | `11`, `04` §4, `06` |
| `content/abilities` | `AbilityDef` records: 8 standard + 3 ultimates | `ABILITY_DEFS` | `04` §2–3 |
| `content/passives` | 5 passive records | `PASSIVE_DEFS` | `04` §7.6 |
| `content/upgrades` | `UpgradeDef` records + the attribute/ability-upgrade/fallback set | `UPGRADE_DEFS` | `04` §7 |
| `content/evolutions` | `EvolutionDef` recipes (`evo_inferno_maelstrom`) | `EVOLUTION_DEFS` | `04` §9 |
| `content/creatures` | Creature records binding starting ability + ultimate + passive | `CREATURE_DEFS` | `01` R-15.8, `04` |
| `content/enemies` | `EnemyDef`/`EliteDef` records, roster, types | `ENEMY_DEFS`, `ELITE_DEFS`, `EnemyDef`, `EliteDef` | `06` §2, §6 |
| `content/bosses` | `BossDef` records + phase scripts (`guardian_rootbeast`, `finalboss_rootheart`) | `BOSS_DEFS`, `BossDef`, `BossPhaseDef`, `BossMoveDef` | `06` §9–10 |
| `content/hazards` | `HazardDef` records | `HazardDef`, `HAZARD_KINDS` | `07` §6 |
| `content/maps/verdant_wilds` | Region JSON + generated colliders; map def | `MAP_DEF`, region JSON loaders, `colliders/*.json` | `07` §2–3 |
| `content/meta` | Permanent-upgrade defs + unlock defs | `META_UPGRADE_DEFS`, `UNLOCK_DEFS` | `05` §9–10 |
| `content/balance` | XP curve table, spawn weight tables, difficulty constants | `XP_CURVE`, `SPAWN_WEIGHTS`, `DIFFICULTY_TABLE` | `05` §2.6, `06` §7 |
| `content/registry` | Assembles all of the above into one frozen `ContentRegistry` + version | `ContentRegistry`, `buildContentRegistry`, `CONTENT_VERSION` | `02` §2.3, `11` |

**L2 `sim` — system layer** (all may import `content/*`, `core/*`, and the sim modules listed)

| Module | Layer | Responsibility | Public exports | May import (sim siblings) | Spec |
|---|---|---|---|---|---|
| `sim/systems/registry` | L2 | The `SystemRegistry` table; ordering keys, phase masks | `REGISTRY`, `SystemDef`, `SystemId` | `sim/session`, all system modules | `02` §5.1 |
| `sim/systems/input-system` | L2 | Consume the latched `InputFrame`; edge consumption | `InputSystem` | `core/input` | `01` R-14.6, R-18.2 |
| `sim/systems/run-timer` | L2 | Advance `runTimeS` in active phases | `RunTimer` | `sim/session` | `01` R-1.15 |
| `sim/systems/player-movement-system` | L2 | Resolve player desire vector + integration order | `PlayerMovementSystem` | `sim/player`, `sim/world`, `sim/physics`, `sim/ecs` | `01` R-3.14 |
| `sim/systems/enemy-ai-system` | L2 | Staggered enemy think; drive behaviour modules | `EnemyAISystem` | `sim/ai`, `sim/spatial`, `sim/ecs` | `06` §3, `01` R-11.7 |
| `sim/systems/spawn-system` | L2 | Run the spawn director | `SpawnSystem` | `sim/spawn`, `sim/ecs/pools` | `06` §7 |
| `sim/systems/targeting-system` | L2 | Resolve target sets from the spatial hash | `TargetingSystem` | `sim/combat/targeting` | `01` R-5.6 |
| `sim/systems/ability-system` | L2 | Interval/cooldown/manual triggers; fire in slot order | `AbilitySystem` | `sim/abilities`, `sim/combat` | `04` §4–6 |
| `sim/systems/projectile-system` | L2 | Homing steer, integrate, lifetime, queue hits | `ProjectileSystem` | `sim/combat/projectiles` | `01` R-5.8 |
| `sim/systems/collision-system` | L2 | Capsule/AABB resolution, layer tests, hazard overlap | `CollisionSystem` | `sim/combat/collision`, `sim/world` | `01` R-2.4, R-2.8 |
| `sim/systems/damage-system` | L2 | Drain damage queue through the pipeline | `DamageSystem` | `sim/combat` | `03` |
| `sim/systems/status-effect-system` | L2 | Apply/tick/expire statuses; zones | `StatusEffectSystem` | `sim/combat/status`, `sim/combat/zones` | `01` R-8 |
| `sim/systems/experience-system` | L2 | Magnet, orb collection, XP thresholds | `ExperienceSystem` | `sim/progression`, `sim/ecs/pools` | `05` §2 |
| `sim/systems/upgrade-system` | L2 | Generate offers; apply a selection | `UpgradeSystem` | `sim/upgrades`, `sim/progression` | `04`, `05` §4–5 |
| `sim/systems/boss-system` | L2 | Advance the boss FSM + arena mechanics | `BossSystem` | `sim/boss` | `06` §9 |
| `sim/systems/stage-system` | L2 | Wave progression, gate, portal, transition | `StageSystem` | `sim/stage`, `sim/spawn` | `07` §8 |
| `sim/systems/cleanup-system` | L2 | Drain destroy queue; finalise `DYING`; expire buffs | `CleanupSystem` | `sim/ecs/lifecycle`, `sim/ecs/pools` | `02` §4.3, `03` |

**L2 `sim` — engine, data, and infrastructure modules**

| Module | Responsibility | Public exports | May import (sim siblings) | Spec |
|---|---|---|---|---|
| `sim/ecs/entity` | Packed handle alloc/free; generation bump | `alloc`, `free`, `isAlive` | — | `02` §4.1 |
| `sim/ecs/lifecycle` | Deferred destroy queue, `DYING` window, `reset()` | `destroy`, `drainDestroyQueue`, `resetWorld` | `sim/ecs/entity`, `sim/ecs/pools`, `sim/ecs/stores` | `02` §4.3 |
| `sim/ecs/stores` | SoA/AoS component stores | component store interfaces | `sim/ecs/entity` | `02` §2 |
| `sim/ecs/pools` | `PoolRegistry`, per-type pools | `PoolRegistry`, `enemyPool`, `projectilePool`, `zonePool`, `orbPool` | `sim/ecs/entity` | `02` §6, `06` §7.3 |
| `sim/combat/damage-instance` | `DamageInstance` record + pool | `DamageInstance`, `acquire`, `release` | `core/combat` | `03` §2 |
| `sim/combat/damage-pipeline` | The sole writer of pipeline working fields | `runPipeline`, pipeline field accessors | `sim/combat/damage-instance`, `sim/combat/health`, `sim/combat/triggers` | `03` §3 |
| `sim/combat/stats` | `StatBlock` + `StatModifier` model (combat assembly) | `StatBlock`, `StatModifier`, `recomputeStatBlock` | `core/combat`, `content/` | `03` §4, `01` R-15.9 (seam) |
| `sim/combat/health` | Closed health/shield/invuln mutation set | `applyDamage`, `heal`, `setInvuln` | `sim/combat/stats`, `sim/combat/death` | `03` §10 |
| `sim/combat/death` | Death sequencing + reward hook | `markDead`, `onDeath` | `sim/combat/health`, `sim/combat/drops` | `03` §10 |
| `sim/combat/status` | Status instance container, apply/tick/expire | `StatusSet`, `applyStatus`, `tickStatuses` | `sim/combat/stats`, `core/combat` | `01` R-8, `03` §9 |
| `sim/combat/targeting` | 7-strategy targeting over the spatial hash | `selectTargets`, `TargetingStrategy` | `sim/spatial`, `sim/world` | `01` R-5.6, `03` §5 |
| `sim/combat/los` | LOS ray vs static grid | `hasLineOfSight` | `sim/world/static`, `core/math` | `01` R-5.6 |
| `sim/combat/projectiles` | Projectile lifecycle + per-projectile hit set | `spawnProjectile`, `stepProjectiles` | `sim/spatial`, `sim/combat/collision`, `sim/ecs/pools` | `01` R-5.8, `03` |
| `sim/combat/zones` | Area effects + persistent zones | `spawnZone`, `tickZones` | `sim/spatial`, `sim/combat/damage-instance` | `01` R-5.9 |
| `sim/combat/summons` | Summon spawn/ownership/expiry | `spawnSummon`, `expireSummons` | `sim/ecs/pools`, `sim/combat/stats` | `01` R-5.16 |
| `sim/combat/triggers` | Trigger dispatch (next-tick queue) | `queueTrigger`, `drainTriggers` | `sim/combat/damage-pipeline`, `sim/abilities/behaviors` | `01` R-7 |
| `sim/combat/drops` | Reward step: orb/essence/heal drops | `resolveDrops` | `sim/ecs/pools`, `sim/combat/death` | `05` §2.4, `01` R-5.14 |
| `sim/combat/content-refs` | Typed accessors into the `ContentRegistry` | `defFor(handle)`, `enemyDef(id)` | `core/contracts` | `03`, `02` §2.3 |
| `sim/combat/collision` | Shapes, layers, broad+narrow phase | `Capsule`, `Aabb`, `COLLISION_LAYER`, `narrowPhase` | `sim/spatial`, `core/math` | `01` R-2.8, `07` §4 |
| `sim/combat/system-order` | Documentation constant of the combat tick order | `COMBAT_SYSTEM_ORDER` | — | `02` §5, `03` |
| `sim/abilities/behaviors` | Behaviour **factories** + registry (the ability dispatch table) | `BEHAVIOR_REGISTRY`, `BehaviorFactory`, `BehaviorKey` | `sim/combat/*`, `core/contracts` | `04` §4 |
| `sim/abilities/instance-factory` | `AbilityInstance` creation + slot assignment | `createInstance`, `AbilityInstance` | `content/`, `core/ids` | `04` §5 |
| `sim/abilities/cooldowns` | Per-ability cooldown/interval anchors | `tickCooldowns`, `readyAt` | `core/time` | `01` R-5.2 |
| `sim/abilities/fire-order` | Slot/def-id firing order | `orderedFirable` | `core/ids` | `01` R-5.5 |
| `sim/abilities/emission` | Spread/fan emission | `emitSpread` | `core/math`, `sim/combat/projectiles` | `01` R-5.10 |
| `sim/upgrades/offer-generator` | Pure multi-level offer draw | `generateOffers` | `content/`, `core/rng` | `01` R-9.9, R-10.5 |
| `sim/upgrades/eligibility` | Eligibility predicates | `isEligible` | `content/`, `sim/upgrades/slot-manager` | `01` R-10.6, R-10.10 |
| `sim/upgrades/rarity` | Rarity weights + fortune | `rollRarity` | `core/rng`, `content/balance` | `01` R-10.3, R-10.4 |
| `sim/upgrades/slot-manager` | Slot accounting + stacking | `slotCount`, `canStack` | `sim/upgrades/level-cap` | `01` R-5.1, R-10.9 |
| `sim/upgrades/level-cap` | Ability/upgrade-level caps | `atLevelCap` | `content/` | `01` R-10.8 |
| `sim/upgrades/apply` | `applyUpgrade` per category | `applyUpgrade` | `sim/combat/stats`, `sim/abilities`, `sim/progression/derived-stats` | `01` R-10.7, R-10.11 |
| `sim/upgrades/evolution-resolver` | Recipe arming + application | `resolveEvolutions` | `content/evolutions`, `sim/combat/stats` | `01` R-10.12 |
| `sim/progression/experience` | XP award + threshold loop | `awardXp`, `checkThresholds` | `content/balance`, `sim/progression/level-up` | `01` R-9.6, R-9.7 |
| `sim/progression/xp-orb` | Orb component, magnet, pickup | `tickOrbs`, `collectOrb` | `sim/ecs/pools`, `core/math` | `01` R-9.2, R-9.4 |
| `sim/progression/level-up` | The level-up **sub-FSM** (nested in the session FSM) | `LevelUpFsm`, `enterLevelUp` | `sim/systems/upgrade-system`, `sim/session` | `01` R-9.8 |
| `sim/progression/choice-gen` | Trigger + fallback ladder wrapper | `openChoice`, `fallbackChoice` | `sim/upgrades/offer-generator` | `05` §4 |
| `sim/progression/derived-stats` | Run-level recompute orchestration + meta pool | `recomputeDerived`, `DerivedStats` | `sim/combat/stats`, `content/meta` | `01` R-15.9 |
| `sim/progression/essence-ledger` | Run-scoped Essence award ledger | `EssenceLedger` | `content/` | `01` R-15.4 |
| `sim/progression/run-result` | Immutable `RunResult` payload | `RunResult`, `buildRunResult` | `sim/progression/essence-ledger` | `01` R-1.11, R-1.13 |
| `sim/ai/behaviours` | Enemy behaviour **modules** + registry | `ENEMY_BEHAVIOUR_REGISTRY`, `EnemyBehaviour`, `EnemyBehaviourId` | `sim/ai/steering`, `sim/combat/targeting` | `06` §3 |
| `sim/ai/steering` | Seek/arrive/flee/separation/avoidance primitives | `seek`, `arrive`, `separate`, `avoid` | `core/math`, `sim/spatial` | `01` R-11.8 |
| `sim/ai/enemy-movement-system` | Applies `BehaviourIntent` through steering | `EnemyMovementSystem` | `sim/ai/steering`, `sim/world` | `06` §3.4 |
| `sim/ai/enemy-attack-executor` | Resolves attack requests via the offense model | `executeAttacks` | `sim/combat/damage-instance`, `sim/combat/targeting` | `06` §3.5 |
| `sim/ai/enemy-damage-reaction` | Stagger / hit reaction | `tickReactions` | `sim/combat/status`, `sim/ai/steering` | `01` R-11.11 |
| `sim/spawn/spawn-director` | Budget accumulator + spend loop | `SpawnDirector` | `sim/spawn/*` | `01` R-11.12 |
| `sim/spawn/wave-controller` | Wave clock + budget throttle | `WaveController` | `sim/spawn/difficulty` | `01` R-1.6, R-11.17 |
| `sim/spawn/placement` | Ring/anchor spawn placement | `placeSpawn` | `sim/world`, `core/rng` | `01` R-11.15 |
| `sim/spawn/archetype-table` | Weighted archetype selection | `pickArchetype` | `content/enemies`, `core/rng` | `01` R-11.16 |
| `sim/spawn/difficulty` | The `D` scalar | `difficultyScalar` | `content/balance` | `01` R-11.5 |
| `sim/spawn/scaling` | Per-stat enemy scaling | `scaleEnemy` | `sim/spawn/difficulty`, `content/balance` | `01` R-11.6 |
| `sim/spawn/elite-promotion` | Elite promotion + modifier roll | `promoteElites` | `content/enemies`, `core/rng` | `01` R-11.18 |
| `sim/spawn/caps` | Concurrency/pool cap guards | `withinCaps`, `CapsConfig` | `content/balance` | `01` R-11.14, R-18.4 |
| `sim/boss/boss-fsm` | `DORMANT→INTRO→ACTIVE⇄PHASE_TRANSITION→DEAD` | `BossFsm`, `BossPhase` | `content/bosses`, `core/ids` | `01` R-12.2 |
| `sim/boss/boss-move-scheduler` | Deterministic move selection + windup/active/recovery | `BossMoveScheduler` | `content/bosses`, `core/rng` | `01` R-12.4, R-12.6 |
| `sim/boss/arena-mechanics` | `slamZone`/`bossRift` placement + ticks | `tickArenaMechanics` | `sim/combat/zones`, `content/bosses` | `01` R-12.8 |
| `sim/boss/boss-damage-rules` | CC immunity + `damageCapPerHit` | `applyBossDamageRules` | `sim/combat/damage-pipeline` | `01` R-12.10 |
| `sim/boss/boss-scaling` | Boss HP/damage scaling | `scaleBoss` | `sim/spawn/difficulty` | `01` R-12.11 |
| `sim/boss/boss-summons` | Add summoning + cap | `tickBossSummons` | `sim/combat/summons`, `content/bosses` | `01` R-12.12 |
| `sim/boss/boss-rewards` | Gate open + tier rewards + unlock | `grantBossRewards` | `content/meta`, `sim/ecs/pools` | `01` R-12.13 |
| `sim/stage/stage-fsm` | The stage state machine | `StageFsm`, `StageState` | `sim/spawn/wave-controller`, `sim/stage/portal` | `07` §8 |
| `sim/stage/portal` | Portal spawn/charge/activate | `tickPortal` | `sim/world`, `content/maps` | `01` R-13.4, R-1.9 |
| `sim/stage/transition` | Region teardown + place + forced level-up | `transitionRegion` | `sim/stage/final-boss-gate`, `sim/ecs/lifecycle` | `01` R-13.5 |
| `sim/stage/final-boss-gate` | Final-region trigger radius | `tickFinalGate` | `content/maps`, `sim/boss/boss-fsm` | `01` R-13.6 |
| `sim/world/ground` | `sampleGroundHeight` | `sampleGroundHeight` | `content/maps` | `01` R-2.5 |
| `sim/world/bounds` | Arena bounds clamp + walls | `clampToBounds` | `content/maps` | `01` R-2.4 |
| `sim/world/static` | Static AABB set + static grid | `StaticSet`, `queryStatic` | `content/maps` | `01` R-2.7 |
| `sim/world/hazards` | Hazard AABB overlap + tick timer | `tickHazards` | `sim/combat/damage-instance`, `content/hazards` | `01` R-2.6 |
| `sim/player/kinematics` | Player accel/decel, jump, dash, ground-snap helpers | `stepKinematics`, `KinematicState` | `sim/world`, `core/math` | `01` R-3.1–R-3.14 |
| `sim/spatial/spatial-hash` | Dynamic grid rebuild + radius queries | `SpatialHash`, `insert`, `queryRadius` | `core/math` | `01` R-2.10 |
| `sim/physics/bridge` | Sim-tick-driven Rapier step; capsule/env colliders | `PhysicsBridge`, `stepPhysics` | `core/contracts` (only — Rapier is injected) | `01` R-2.9, `02` §7 |
| `sim/snapshot/render-snapshot` | Double-buffered packed entity block + alpha | `RenderSnapshot`, `writeRenderSnapshot` | `sim/ecs/stores` | `01` R-2.12 |
| `sim/snapshot/ui-projection` | Throttled HUD/level-up projection | `UiProjection`, `writeUiProjection` | `sim/progression/*`, `sim/session` | `02` §9, `05` §7 |
| `sim/session/session-fsm` | Run session FSM + phase masks | `SessionFsm`, `SessionPhase` | `sim/progression/level-up`, `sim/stage` | `01` R-1.14 |
| `sim/hash/state-hash` | FNV-1a/xxHash64 over hashed fields + content version | `hashState` | `sim/ecs/stores` | `01` R-16.5 |
| `sim/bootstrap` | Builds the initial `World` from `SimDeps` | `bootstrapSim`, `createSim` | `content/`, `sim/session` | `02` §2.4 |
| `sim/step` | Fixed-timestep advance; drives the registered systems once per tick | `stepSimulation` | `sim/bootstrap` (types), `sim/systems/registry` | `02` §2.1/§2.4, `01` R-14.12 |
| `sim/index` | **Public surface**: `createSim`, `stepSimulation`, snapshot types | `createSim`, `stepSimulation`, `RenderSnapshot`, `UiProjection` | all `sim/*` | this doc §4 |

> **`sim/combat/stats` vs `sim/progression/derived-stats`.** These two touch the same data from opposite ends and the sibling docs (`03` §4, `05` §5) each claimed the stat recompute. Resolution: `sim/combat/stats` **owns** the `StatBlock`/`StatModifier` data model and the pure `recomputeStatBlock` fold; `sim/progression/derived-stats` **orchestrates** *when* recompute happens (on upgrade application, region transition, meta entry) and supplies the meta pool. Neither imports the other's internals; `derived-stats` calls `stats`' public `recomputeStatBlock`. Recorded in §3.3.

**L3 `services`, L4 `render`, L5 `ui`, L6 `app`**

| Module | Layer | Responsibility | Public exports | May import | Spec |
|---|---|---|---|---|---|
| `services/clock/sim-loop` | L3 | Fixed-step accumulator, sub-step clamp, visibilitychange | `SimLoop`, `SimLoopOptions` | `core/time` | `01` R-14.1 |
| `services/input` | L3 | OS keyboard/pointer capture → latched `InputFrame` | `InputCapture`, `captureFrame` | `core/input` | `01` R-14.6, R-18.2 |
| `services/audio` | L3 | Audio bus + cue playback | `AudioBus`, `playCue` | `core/events` | `02` §11 |
| `services/assets` | L3 | GLB/texture/audio loader + cache | `AssetLoader`, `loadAsset` | `core/errors` | `07` §3 |
| `services/save/save-service` | L3 | The only IndexedDB writer; load/save/migrate the profile | `SaveService`, `loadProfile`, `saveProfile` | `core/errors`, `content/meta` (types) | `05` §8, `01` R-18.8 |
| `services/save/settle` | L3 | Run settle transaction (Essence) | `settleRun` | `sim/index` (RunResult type) | `01` R-15.4 |
| `services/save/meta` | L3 | Permanent-upgrade purchase + validation | `purchaseMeta` | `content/meta` | `01` R-15.5 |
| `services/save/unlocks` | L3 | Unlock evaluation | `evaluateUnlocks` | `content/meta` | `01` R-15.7 |
| `services/save/stats` | L3 | Durable statistics accumulation | `recordStats` | `core/errors` | `01` R-15.1 |
| `services/settings` | L3 | Settings store (`camSensitivity`, `difficulty`, `reduceMotion`) | `SettingsStore`, `loadSettings` | `core/errors` | `01` R-17 |
| `ui/sim-bridge` | L5 | Pushes sim projections into Zustand — the L2→L5 seam | `bindProjection` | `sim/index` (**types only** — `UiProjection`), `ui/store` | `02` §9 |
| `render/scene` | L4 | Canvas + root scene graph | `SceneRoot` | `render/*`, R3F | `07` §3 |
| `render/camera` | L4 | Follow rig, lock-on, push-in, boss framing | `CameraRig` | `sim/index` (snapshot), `render/scene` | `01` R-4 |
| `render/actors` | L4 | Instanced player/enemy/orb/boss renderers | `ActorPool`, `syncActors` | `sim/index` (snapshot), `render/snapshot` | `02` §9 |
| `render/effects` | L4 | VFX pools, damage numbers, hit flashes | `EffectsLayer` | `sim/index` (events), `render/actors` | `03` §12 |
| `render/telegraphs` | L4 | Telegraph indicators | `TelegraphLayer` | `sim/index` (snapshot) | `01` R-12.6 |
| `render/shake` | L4 | Screen shake | `ShakeController` | `sim/index` (events) | `01` R-4.5 |
| `render/audio` | L4 | Consumes sim events → audio bus | `bindAudio` | `sim/index` (events), `services/audio` | `02` §11 |
| `render/snapshot` | L4 | Interpolation buffers + snapshot consumers | `InterpolationBuffer` | `sim/index` (snapshot types) | `01` R-2.12 |
| `render/harness` | L4 | M2's §11.3 feel-check harness: minimal-render damage lab, dev-gated, deleted at M6 | `mountHarness` | `sim/index` (snapshot + events types), `render/scene`, `render/actors`, `render/effects`, R3F | `15` §11.3, §11.3.5 |
| `ui/start` | L5 | Pre-route entry gate; owns the start screen's UI-only screen state | `StartGate`, screen store | `ui/store`, `ui/components`, `ui/theme` | `08` §2.5, §3.1a |
| `ui/hub` | L5 | Main menu, character select, laboratory, statistics | `HubScreen`, sub-screens | `ui/store`, `ui/components`, `services/save` | `05` §9–10 |
| `ui/hud` | L5 | HP/XP/ability/ultimate/region/objective widgets | `Hud`, widgets | `ui/store`, `ui/theme` | `05` §7 |
| `ui/overlays` | L5 | Level-up, pause, results, boss bar | `LevelUpOverlay`, `PauseOverlay`, `ResultsOverlay` | `ui/store`, `ui/components` | `05` §4–6 |
| `ui/components` | L5 | Shared React components | component library | `ui/theme` | `03` house style |
| `ui/store` | L5 | Zustand UI stores (UI-only state) | `useUiStore`, selectors | `core/events` (types) | `02` §9 |
| `ui/debug` | L5 | Dev overlay: read-only DOM/HTML panel + hash-diff view over the L5 view-model (never the sim) | `renderDebugOverlay`, `firstDivergence`, `DebugViewModel`, `DebugHost` | — (its own module; no `sim`, per IR-5) | `15` §3.2, §5 M1 |
| `ui/theme` | L5 | Tailwind tokens | theme constants | — | `03` house style |
| `app/main.tsx` | L6 | Vite entry | — | `app/App` | `02` §1 |
| `app/App.tsx` | L6 | Providers + routing | `App` | `app/routes`, all | `02` §1 |
| `app/routes` | L6 | Hub route, run route | `HubRoute`, `RunRoute` | `ui/*`, `app/run` | `02` §1 |
| `app/dev` | L6 | Dev entry: fixture loader, debug host (drives `stepSimulation`), step/pause/advance controls, dev-flag gate | `createDebugHost`, `mountDevOverlay`, `buildFixtureSim` | `sim/index`, `sim/hash`, `sim/ecs/pools`, `ui/debug`, `core/*` | `15` §3.2, §5 M1 |
| `app/run` | L6 | Builds `SimDeps`, starts `SimLoop`, binds sim+render+ui+services | `startRun` | **all layers** | `02` §1, this doc §10 |

> **LAY-1 — the projection push is at L5, not L3.** The table above originally sited `services/sim-bridge` at L3 while listing `ui/store` among its imports. Both halves cannot hold: L3 may not import L5, and this document's own `services-no-render-ui-app` rule (§6.1) rejects it as `severity: "error"`. The push is therefore **`ui/sim-bridge` (L5)**, recorded as **C19** in §3.3. Its reach into `sim` is a *type-only* import of `UiProjection` from `sim/index`, sanctioned by the appended **IR-5a** (§5); the sim publishes the projection unchanged and is unaware of the bridge. `02` §9.2 ("L3/L5") and `08` §1.1 ("`services/sim-bridge`") are the stale side and conform to this document.

### 3.3 Conflicts resolved

The sibling traceability tables disagreed on ownership or naming in the following places. Each is resolved here; the resolution is binding.

| # | Conflict | Sibling claims | **Resolution** |
|---|---|---|---|
| C1 | Stat recompute ownership | `03` §4 → `sim/combat/stats.ts`; `05` §5 → `sim/progression/derivedStats.ts` | Split by role: `sim/combat/stats` owns the `StatBlock`/`StatModifier` *model* + pure fold; `sim/progression/derived-stats` owns *orchestration* + meta pool. See the callout in §3.2. |
| C2 | Run/session FSM module name | `02` → `sim/session`; `07` → `sim/run` | Canonical `sim/session/session-fsm.ts`. `sim/run` never exists. |
| C3 | Run timer location | `02` → `sim/systems/RunTimer.ts`; `05` → `sim/time/runTimer.ts` | Canonical `sim/systems/run-timer.ts` (it is a registered system). `sim/time/` is not a sim directory. |
| C4 | Replay hash location | `02` → `sim/hash`; `05` → `sim/replay/hash.ts` | Canonical `sim/hash/state-hash.ts`. `sim/replay/` is deferred (§15). |
| C5 | Spatial hash location | `02` → `sim/spatial/SpatialHash.ts`; `03` → `sim/combat/spatial-hash.ts` | Single owner `sim/spatial/spatial-hash.ts`. `03`'s path is corrected; combat *reads* it through `sim/spatial`. |
| C6 | Physics bridge location | `02`/`07` → `sim/physics`; `03` → `sim/combat/physics-bridge.ts` | Canonical `sim/physics/bridge.ts`. Combat never imports Rapier. |
| C7 | Targeting module | `03` → `sim/combat/targeting.ts` (strategies); `04` → `sim/abilities/targeting.ts` | Canonical `sim/combat/targeting.ts` owns the 7 strategies *and* the service; the ability system calls it. `04`'s path is corrected. |
| C8 | Pools location | `02` → `sim/pools/PoolRegistry.ts`; `06` → `sim/ecs/pools/enemyPool.ts` | Canonical `sim/ecs/pools/` with `PoolRegistry` + per-type pools. |
| C9 | `content/keys` vs sim-local key unions | `04` declares `BehaviorKey`; `06` declares behaviour keys in `sim/ai` | Keys are declared once in **L1 `content/keys`**; sim registries import them. |
| C10 | Enemy behaviour registry file | `06` → `sim/ai/behaviourRegistry.ts` **and** `sim/ai/behaviours/*` | One module: `sim/ai/behaviours/` containing `registry.ts` + module files. |
| C11 | Ability behaviour registry file | `04` → `sim/abilities/behaviors/registry.ts` (US) vs `sim/abilities/behaviours/*` (UK) in prose | One module `sim/abilities/behaviors/`; **directory spelling is fixed**: `behaviors` for ability factories, `behaviours` for enemy modules, matching each sibling's dominant usage; both documented here so neither drifts. |
| C12 | `05` upgrade module casing | `05` → `sim/upgrade/*` (`choiceGen.ts`, `apply.ts`, `evolution.ts`) | Canonical `sim/upgrades/` with kebab files: `choice-gen.ts` (path corrected from `sim/upgrade/choiceGen.ts`), `apply.ts`, `evolution-resolver.ts`. |
| C13 | XP table ownership | `02` → `sim/content` (XP table); `05` → `content/balance/xpCurve.ts` | Canonical `content/balance/xp-curve` (`XP_CURVE`). Sim reads it; sim never ships tables. |
| C14 | Scaling module | `07` → `sim/scaling`; `06` → `sim/spawn/scaling.ts` + `sim/spawn/difficulty.ts` | Canonical `sim/spawn/difficulty.ts` + `sim/spawn/scaling.ts`. `sim/scaling` never exists. |
| C15 | Player movement module | `07` → `sim/player/movement`; `02` → `sim/systems/PlayerMovementSystem.ts` | Both exist with distinct roles: registered system `sim/systems/player-movement-system.ts`; kinematics primitives `sim/player/kinematics.ts`. |
| C16 | Boss rewards file casing | `05` → `sim/boss/rewards.ts`; `06` → `sim/boss/BossRewards.ts` | Canonical kebab `sim/boss/boss-rewards.ts`. |
| C17 | Hazard ownership | `07` → `sim/hazards` module; no `03` claim | Canonical `sim/world/hazards.ts` (tick) + `content/hazards/` (data). |
| C18 | Where the level-up FSM lives | `05` → `sim/progression/levelUp.ts`; `02` → the session FSM owns all phases | The level-up FSM is a **sub-FSM nested inside** the session FSM: `sim/progression/level-up.ts`, entered/left by `sim/session/session-fsm.ts`. Both docs are satisfied. |
| C19 | **Where the projection push lives** (LAY-1) | `02` §9.2 → "a dedicated `simBridge` in **L3/L5**"; `08:4,26` → `services/sim-bridge` (L3); this doc §2.3 → `services/simBridge/` | Canonical **`ui/sim-bridge` (L5)**, `src/ui/sim-bridge/`. A module that writes `ui/store` must *be* at or above `ui`; sited at L3 it is an upward import against IR-3 and this doc's own `services-no-render-ui-app` rule (§6.1). `services/sim-bridge` never exists. The bridge imports `sim/index` **types only** (`UiProjection`, via the new IR-5a). `02`, `08` and §2.3 are the stale side. |
| C20 | **The start screen's home** | `08` §2.5 → `ui/start` (mounted by `app/App.tsx`, **outside `RouterProvider`**); no claim in this doc | Canonical **`ui/start` (L5)**, `src/ui/start/`. This doc's `ui/` subtree (§3.1) previously listed seven children and omitted it, so a sibling doc named a module this map did not declare. (a) is taken over (b): `Start` is not a hub screen — it renders **before any route** and is not a member of the `HubScreen` union, so the §3.1 rule "*Each directory … has one job*" would be broken by folding it into `ui/hub`, whose one job is the *routed* hub stack. The tree (§3.1) and the annotated table (§3.2) are amended in the same change; IR-5's `ui-no-sim` rule already binds `^src/ui/` unqualified, so the new directory needs no new dependency-cruiser rule. |
| C21 | **The dev overlay's two paths** (`OPEN-QUESTIONS` `Q-18`) | `15` §3.1/§3.2/§5 M1 → `src/ui/debug/**` (L5) and `src/app/dev/**` (L6); **no claim in this doc** (its §3.1 listed neither) | Canonical **`ui/debug` (L5)** and **`app/dev` (L6)**, as ordinary children of the existing paths. `15` M1 named both write scopes while this doc's tree omitted them — the same defect class C20 closed. The **smallest reversible option** is taken (`AGENTS.md` §8; `Q-18`'s recorded default): both are ordinary children, they change **no layer and no boundary rule**, and the existing `ui-no-sim` (`^src/ui/`) and `app-*` rules already bind them unqualified, so no new dependency-cruiser row is added. The overlay is **DOM/HTML reading the L5 view-model, never `sim`** (`15` §3.2), which is exactly why it belongs at L5 and not at a layer that may reach sim. The tree (§3.1) and the annotated table (§3.2) are amended in the same change. |
| C22 | **M2's SystemDef files** (PW-2) | `15` §5's M2 write scope → `src/sim/combat/**`, `src/content/keys/**`, `tests/unit/combat/**`, `src/render/harness/**`; **no `src/sim/systems/**`** | **This doc wins, and the scope was the wrong side — `15` §5 is corrected rather than this doc.** `10` owns the project's path list (`AGENTS.md` §1, "a shared artifact has exactly one owner"; §1 of this doc: "the definitive directory tree"), and its §2.3 L2 row, §3.1 tree and §3.2 table all place **one file per registered system** at `sim/systems/` (`targeting-system.ts`, `ability-system.ts`, `projectile-system.ts`, `collision-system.ts`, `damage-system.ts`, `status-effect-system.ts`, …) with the combat *logic* at `sim/combat/` (`targeting.ts`, `collision.ts`, `projectiles.ts`, `damage-pipeline.ts`, …). M2 delivers the targeting, ability, projectile, collision, damage and status-effect systems, so it writes those six SystemDef files and lists them in `sim/systems/registry.ts`'s `REGISTRY_DEFS` (the "only place systems are listed"). The alternative — restating M2's system files as `sim/combat/**` — was rejected: it would contradict this doc's own §2.3/§3.1/§3.2 and force a re-pointing of the `sim/systems` tree, whereas the corrected consumer is a scope addition in `15` §5 plus its M2 section note. `15` §5's summary row and M2 write scope are amended in the same change (PW-2). |

> **Stale-reference audit of C1–C19 (measured, not estimated).** Resolutions C1–C19 are binding, but the losing sibling's text was never corrected. Re-derived against this document's canonical spellings, **51 sites in 7 documents** still named the old path or casing — none of them are in this document. **8 of those 51 were corrected in the same change that was already editing the offending sentence for other reasons** (`13`'s C8 sites, below); the remaining **43 sites in 6 documents** are *not* corrected here, because each consumes a path this document owns and the correction belongs to one pass over the siblings, not to nineteen scattered edits. Per-document count, keyed by resolution ID:
>
> | Doc | Sites | Stale spellings present (by resolution ID) |
> |---|---:|---|
> | `05-progression-meta.md` | ~~27~~ **28** | C1 `sim/progression/derivedStats.ts` (9) · C18 `sim/progression/levelUp.ts` (7) · C12 `sim/upgrade/*` (7) · C13 `content/balance/xpCurve.ts` (2) · C3 `sim/time/runTimer.ts` (1) · C4 `sim/replay/hash.ts` (1) · **C16 `sim/boss/rewards.ts` (1)** — *[corrected 2026-10-31: the C16 site was omitted from this row although C16's own resolution row names `05` as a claimant, making this row's total 27 instead of 28. See the reconciliation note below.]* |
> | `07-world-stages.md` | 6 | C2 `sim/run` (3) · C14 `sim/scaling` (1) · C15 `sim/player/movement` (1) · C17 `sim/hazards` (1) |
> | `06-enemies-bosses.md` | 4 | C10 `sim/ai/behaviourRegistry.ts` (2) · C8 `sim/ecs/pools/enemyPool.ts` (1) · C16 `sim/boss/BossRewards.ts` (1) |
> | `03-combat.md` | 3 | C5 `spatial-hash.ts` under a `sim/combat/…` header (2) · C6 `physics-bridge.ts` (1) |
> | `04-abilities-upgrades.md` | 2 | C7 `sim/abilities/targeting.ts` (2) |
> | `02-simulation.md` | 1 | C5 `sim/spatial/SpatialHash.ts` (1) |
> | `13-performance.md` | ~~8~~ **0** (corrected) | C8 `sim/pools` — all eight conformed to `sim/ecs/pools` in the same edit as Finding 4/5; counted here so the pre-correction figure is on record and the total reconciles (43 outstanding + 8 fixed = 51) |
>
> *(Table re-derived by content 2026-10-30. The **Sites** column is durable — it is a count of grep matches for each resolution's losing spelling, reproducible with the command below. The **line numbers** the previous revision carried were removed under `07` §3a, not corrected: several had already rotted past resolution, so repointing them would have re-armed the same defect. `04`'s two sites were listed as `818, 819` but are actually in `04` §4.4's traceability rows (`04:1570–1571`); `02`'s single site was listed as `735` — a table header — and is actually `02:816`; the `05` row's per-resolution labels had drifted so far that `:809`/`:810` are `runResult.ts`, not `derivedStats`, and its C18 list named two lines that hold no `levelUp.ts` at all. Two prior rows could not be resolved to a line and are now expressed as counts, which is what the row was for. Re-derive with: `grep -cE '<losing spelling>' <doc>`.)*
>
> **Per-site counts for the row above** are grep-match counts against the losing spelling, measured on disk at 2026-10-30. The totals reconcile exactly: 27 + 6 + 4 + 3 + 2 + 1 = **43** outstanding, plus `13`'s **8** corrected = **51**. **[CORRECTED 2026-10-31: `05`'s row was short by one — the C16 site is missing from it while C16's own resolution row names `05` as a claimant. The corrected totals are 28 + 6 + 4 + 3 + 2 + 1 = **44** outstanding, plus `13`'s **8** = **52**. The arithmetic below is retained because it is what the previous revision recorded; this correction supersedes its `05` addend only. Note this is the *second* time a count in this table has needed re-derivation — the first is recorded in the paragraph below, and both were the same failure mode: a summary row that omits a site its own resolution row names.]** **The arithmetic is unchanged from the previous revision** — the re-derivation confirmed all four totals the previous worker recorded (51 total, 8 fixed, 43 outstanding) and corrected only the *lines*, not the *counts*. `13`'s row still shows ~~8~~ **0** because those eight were fixed in an earlier commit; the strikethrough is the record of the fix, not a live count. **[All 28 of `05`'s sites are now swept to 0 as of 2026-10-31, along with 23 further camelCase sites the same document carried under §3.4's normalisation rule — 51 sites total in `05`. `05` §13 carries a path-canonicalisation note so the next drift is caught by reading rather than by re-auditing.]**
>
> **One row could not be resolved to a site and is reported as such** rather than guessed: `13`'s pre-correction line list (`177, 185, 441, 524, 525, 529, 533, 539`) does not correspond to the corrected sites' positions (`178, 186, 442, 528, 529, 533, 537, 543`). Since `13` now contains **zero** `sim/pools` matches, the count of 8 is confirmed as *fixed* but the original line positions are **UNVERIFIABLE** — they cannot be reconstructed from the current text, because the text they pointed at no longer exists in the stale form. The row is kept for the reconciliation arithmetic only.
>
> **C9 and C11 produce no stale site.** `04` contains no UK `behaviours/` spelling, so C11's losing side had already conformed; `06`'s `sim/ai/behaviours/*` (UK) is the *blessed* spelling for enemy modules per C11 and is not stale. Files whose names merely end the pre-existing camelCase convention without a C-resolution behind them (e.g. `06`'s `EnemyAiSystem.ts`, `SpawnDirector.ts`, `archetypeTable.ts`) are covered by §3.4, not by this table.

### 3.4 Deviations from init brief §19

The init brief §19 sketch (`src/game/{core,ecs,systems,render,ui,...}`) is explicitly a suggestion. Deviations, each with its reason:

| §19 sketch | This document | Why |
|---|---|---|
| Single `src/game/` root | `src/{core,content,sim,services,render,ui,app}` | The brief's nesting hides the layer boundary; a top-level layer split makes the dependency rules (§6) directly expressible as path rules. |
| `sim` and `content` intermixed | Separate `content/` (L1) and `sim/` (L2) | Keeps content data-only and importable without an engine, so schema validation and content load are testable and so balance edits never touch code. |
| `physics` treated as core | `sim/physics/bridge.ts`, Rapier injected | Rapier is a dependency; injecting it keeps sim deterministic (R-16.3) and headless. |
| No `services/` layer named | `src/services/` | The browser boundary (clock, input, save, audio, assets) needs a named owner so sim can receive it by injection and so save/React never meet. |
| Single `ui/` for HUD + menus | `ui/{hub,hud,overlays,store,components,theme}` | Separates the "no direct sim import" projection consumers from the shared component library. |
| camelCase / mixed file names | lower-kebab-case | One convention; symbols stay PascalCase. Normalisations: `RunTimer.ts`→`run-timer.ts`, `PlayerMovementSystem.ts`→`player-movement-system.ts`, `SpatialHash.ts`→`spatial-hash.ts`, `PoolRegistry.ts`→`ecs/pools/registry.ts` (re-exported as `PoolRegistry`), `SaveService.ts`→`services/save/save-service.ts`, `SimLoop.ts`→`services/clock/sim-loop.ts`, `BossFsm.ts`→`boss-fsm.ts`, `SpawnDirector.ts`→`spawn-director.ts`, `essenceLedger.ts`→`essence-ledger.ts`, `choiceGen.ts`→`choice-gen.ts`, `archetypeTable.ts`→`archetype-table.ts`, `stateHash.ts`→`state-hash.ts`, `simBridge/`→`ui/sim-bridge/` (also a **layer** move, L3→L5 — C19/LAY-1). The **symbol** names (`SimLoop`, `SpawnDirector`, …) are unchanged; `SystemDef.id` strings stay PascalCase. |

---

## 4. Public-API (barrel) policy

A module's **entire** surface is its barrel. Nothing else crosses a module boundary.

### 4.1 How the surface is declared

- Every module directory has exactly one `index.ts` barrel. A module's public surface = the set of names re-exported from that barrel. No other file in the directory is importable from outside the module.
- Barrels re-export **by name**, explicitly: `export { DamageSystem } from "./damage-system";` **never** `export * from "…"`. Wildcard re-exports are banned because they make the surface implicit and let internals leak silently.
- A barrel may not contain logic — only `export` statements and `export type` statements. A barrel with a `const`, a function body, or a side effect is a bug.
- Module *entrypoint* means the directory root (`sim/index.ts`, `sim/upgrades/index.ts`, `content/enemies/index.ts`, …). A directory without a barrel is not a module and cannot be imported from outside its parent; treat it as internal (e.g. `sim/combat/collision/` may be reached only through `sim/combat`'s barrel).

### 4.2 Deep imports are forbidden

**Rule IA-1 (deep-import ban):** an import path may terminate at a module's barrel only. `import { runPipeline } from "@/sim/combat/damage-pipeline"` is a **build error**; the correct form is `import { runPipeline } from "@/sim/combat"`. This is enforced by dependency-cruiser (§6, rule `no-deep-import`) and by the vitest architecture test (§6.3).

Rationale: the barrel *is* the contract. If internals were importable, a caller could depend on a file the owner never intended to support, and the owner could no longer refactor freely (defeating mechanism (b)).

### 4.3 What counts as a public export

A name is public iff it is re-exported from a module barrel. Everything else — every symbol in a module directory not named in the barrel — is **internal**. The bar for promoting a symbol to the barrel:

1. Another module needs it (a caller exists), **or** it is a type that appears in another module's barrel signature.
2. It is specified somewhere in `docs/design/` (a doc names it), **or** it is a `core/contracts` type.
3. Its promotion is reviewed as an API change, not a code change.

If a symbol satisfies none of these, it stays internal.

### 4.4 How internals are marked

We choose **an `internal/` subtree** over a naming convention (a `_` prefix or `@internal` JSDoc) because subtrees are visible in the file tree and are expressible as a path rule, whereas prefixes require every author to remember a convention. Concretely:

- Within a large module (`sim/`, `content/`, `services/`, `render/`, `ui/`), any file the module owner does *not* want imported by peers lives under a sibling `internal/` directory (`sim/combat/internal/…`) **or** is simply not re-exported from the barrel (the default, and preferred). The `internal/` subtree is reserved for helpers that are shared *within* the module but are too numerous to keep flat; it is used sparingly.
- **Rule IA-2:** no module may import another module's `internal/` subtree, at any depth (dependency-cruiser, §6).
- `@internal` JSDoc tags are used only as documentation and are **not** the enforcement mechanism.

### 4.5 Deprecation and the freedom rule

**Rule IA-3 (freedom rule):** anything not exported from a barrel may change, be renamed, or be deleted at will, by anyone, in any PR, with no notice. This is the concrete payoff of mechanisms (a) and (b): the change surface is exactly the barrel, so the set of things you must be careful about is small and declared.

Corollary — **Rule IA-4 (deprecation):** removing or changing a name that *is* in a barrel is a breaking change and must go through the migration path: keep the old export as a `@deprecated` re-export for one release, update all call sites (found by lint, §6), then delete. A barrel name is removed only when `rg`/lint finds zero callers outside the owning module.

---

## 5. Import rules

The complete, enforceable list. Each rule is a named constant so it can be cited by tests, PR review, and dependency-cruiser config. "Import" below means a static ES `import`; dynamic `import()` obeys the same rules.

| ID | Rule | One-line reason |
|---|---|---|
| **IR-0** | `core` imports nothing from the project. It may use only the standard library and its own files. | The shared vocabulary must not create cycles or drag any layer under every other. |
| **IR-1** | `content` imports only `core`. | Content is data; a schema test must run with no engine present. |
| **IR-2** | `sim` imports only `core` and `content`. | Headless determinism (R-16.3, R-14.12): no DOM, no `three`, no `react`, no timers, no `services`. |
| **IR-3** | `services` imports only `core` and `content`. It must not import `sim`, `render`, `ui`, or `app` internals. | Services are the browser boundary injected *into* sim; they must stay out of the render/React graph. The one exception is a type-only import of `sim/index`'s `RunResult` (see IR-3a). |
| **IR-3a** | `services/save/*` may `import type` from `sim/index` **only** for `RunResult` (and other snapshot/result *types*); it may import no sim runtime value. | The save layer must persist a run result without depending on sim implementation. |
| **IR-4** | `render` imports `sim` **only** through `sim/index`'s read-only surface: `RenderSnapshot`/`UiProjection` readers and the **lane S** `EventSource`. It may not call `stepSimulation`, mutate sim state, or reach any other sim module. `render` must not import `ui` or `app`. **This rule covers lane S only.** Lane D does not reach `render` through `sim`: it is delivered directly from its L3 producer, `services/save`, and its subscription is scoped by IR-4a. | Rendering reads snapshots and never owns gameplay truth (R-2.12); a renderer swap cannot change the outcome. |
| **IR-4a** | **Lane D has exactly one producer and a fixed consumer scope.** The producer is `services/save` (L3, `SaveService`) — no `sim` module, and no other `services/*` module, may emit a lane-D event. It may be subscribed to by `render` (L4), `ui` (L5) and `app` (L6); **L1 `content` and L2 `sim` must never subscribe to it or read it** (`02` §8.1.1 states exactly this bar — L1/L2, and neither more nor less). **L0 is not barred:** `core/events` is where §8.5 requires the lane-D kinds to be *declared*, so `core` declaring them is mandated, not forbidden; what is forbidden is a *sim-layer* read, because that is the one that would make the simulation depend on a durable outcome. A lane-D event carries **no `tick`** and may never be hashed, replayed, or inferred into gameplay state. | The lanes differ in *producer*, not just in payload (`02` §8.1.1). A sim subscription to a durable outcome would make the simulation depend on a wall-clock write and break the replay contract (R-16.3, R-16.5); a second L3 emitter would be a general bus by the back door (IR-12, `02` §8.5). This row states the owner's bar and adds none of its own. |
| **IR-5** | `ui` must **not** import `sim` at all — no values, no types, not even `sim/index`. It consumes the UI projection (a plain data shape) and the Zustand store the projection is pushed into. | Decouples 60 Hz ticks from React renders (init §15.1) and lets the whole UI run against a fixture projection. |
| **IR-5a** | The sole exception to IR-5: `ui/sim-bridge` may `import type { UiProjection }` from `sim/index` and must import no sim runtime value, call no sim function, and reach no other `sim/*` module. Every other `ui/**` module remains bound by IR-5 unqualified. | `ui/sim-bridge` is the module that *performs* the projection push (LAY-1); it must name the projection's type to write it. Sited at L5 so the write stays downward (`ui` → `ui/store`), never upward. Enforced by dependency-cruiser rule `sim-bridge-sim-type-only` (§6.1). |
| **IR-6** | `app` may import every layer. Nothing imports `app`. | One composition root; "no upward imports" stays enforceable everywhere else. |
| **IR-7** | No module imports another module's `internal/` subtree (IA-2). | Internals are not a public contract; keeping them unreachable preserves the freedom rule. |
| **IR-8** | No circular dependencies, at any granularity (module or file). | Cycles make the dependency graph unnavigable and defeat blast-radius reasoning. Enforced by dependency-cruiser `no-circular`. |
| **IR-9** | No side-effectful top-level code in `sim/**` or `content/**`: no top-level `Math.random`, `Date.now`, `performance.now`, `setTimeout`/`setInterval`, `new Audio`, DOM access, or registry mutation that depends on import order. Registries are populated by explicit `register…()` calls from the module barrel or by declarative data, never by import side effects. | Any of these makes sim non-deterministic (R-16.1–R-16.3) or makes test order significant. |
| **IR-10** | No module outside `core` and `content` may import `three`, `@react-three/*`, `react`, `zustand`, `idb`, or `@dimforge/rapier3d-deterministic` **except**: `render`/`ui`/`app` (three/react/zustand), `services/save` (`idb`), and `sim/physics` via **injected** Rapier (it accepts the module as a parameter, never `import`s it directly). **The physics package is named `@dimforge/rapier3d-deterministic`, not the plain `@dimforge/rapier3d`** — see the note under this table. | Keeps the sim/graphics/IO dependency sets disjoint; the only hard edges are the sanctioned ones. |
| **IR-11** | `content/**` may not import from any `sim/`, `render/`, `ui/`, `services/`, or `app/` module. | Content is authored data; the direction is always content → sim, never back. |
| **IR-12** | Cross-layer communication is **commands down, events/snapshots up** (§10): a lower layer never calls an upper layer; an upper layer never mutates lower-layer state except through the layer's declared command API. | This is the rule that makes state ownership (§10) hold; everything else about layers is about *imports*, this one is about *writes*. |

> Rules IR-0…IR-8 are path/import-shape constraints and are mechanically enforced (§6). IR-9 and IR-12 are behavioural and are enforced partly by lint (banned identifiers, §6.2) and partly by review; the architecture test asserts the visible half (no `Math.random`/`Date.now` tokens in `sim`/`content`).

> **Why IR-10 names `@dimforge/rapier3d-deterministic` and not the plain `@dimforge/rapier3d` — read this before "simplifying" the name back.** `01-core-rules.md` **R-2.9** puts the player capsule, the static environment, platforms and ground detection in Rapier, and **R-16.5** hashes that sim state — so Rapier's floats are inside `stateHash`. Upstream publishes its WASM in separate determinism variants from one build template, and the *non*-deterministic variant is the one published as `rapier3d`: a plain `@dimforge/rapier3d` install therefore resolves to a build with **no** `enhanced-determinism` feature, while the determinism-bearing artifact is the separately published `@dimforge/rapier3d-deterministic`. **The two names are not interchangeable synonyms for one package; they are two different registry artifacts that ship different WASM binaries**, and swapping this one back is a determinism defect that no game code change announces. **R-16.5's physics artifact constraint is the rule that makes this name load-bearing**, and `19-client-security.md` §4/§5 owns the pin — this document sanctions the name and enforces the boundary, and does not restate the constraint. (The upstream mechanism, the package names and the distinct registry artifacts at the same version are cited in full at `19` §4.1 and at `R-16.5`'s clause; they are deliberately not duplicated here.)

---

## 6. Enforcement

Three independent layers of enforcement. **All three must pass in CI** (§6.4); each catches something the others miss, and none is sufficient alone.

### 6.1 dependency-cruiser — the import-graph rules

`dependency-cruiser` owns the *path-shaped* truth: which directory may import which, no deep imports, no cycles. Paste-ready `.dependency-cruiser.cjs`:

```js
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment: "IR-8: no cycles at any granularity.",
      from: {},
      to: { circular: true },
    },
    {
      name: "core-imports-nothing",
      severity: "error",
      comment: "IR-0: core is the leaf; it imports only itself + stdlib.",
      from: { path: "^src/core/" },
      to: { pathNot: "^src/core/", dependencyTypesNot: ["core", "npm", "type-only", "type-import"] },
    },
    {
      name: "content-imports-only-core",
      severity: "error",
      comment: "IR-1/IR-11: content is data + schemas over core.",
      from: { path: "^src/content/" },
      to: { pathNot: "^src/(core|content)/", dependencyTypesNot: ["core", "npm"] },
    },
    {
      name: "sim-no-upward",
      severity: "error",
      comment: "IR-2: sim imports only core + content.",
      from: { path: "^src/sim/" },
      to: { pathNot: "^src/(core|content|sim)/", dependencyTypesNot: ["core", "npm"] },
    },
    {
      name: "sim-no-browser-libs",
      severity: "error",
      comment: "IR-10: sim must stay headless (three/react/zustand/idb/rapier direct).",
      from: { path: "^src/sim/" },
      to: {
        // IR-10's sanctioned physics artifact is @dimforge/rapier3d-deterministic (see §5). The
        // trailing "/" after "rapier3d-deterministic" is load-bearing: without it the alternative
        // would also be satisfied by a *substring* match, and the plain @dimforge/rapier3d (whose
        // path is a strict prefix of the deterministic one) is exactly the package this rule
        // exists to keep out of sim. With it, only the deterministic package's own subtree matches.
        path: "node_modules/(three|@react-three|react|react-dom|zustand|idb|@dimforge/rapier3d-deterministic/)",
      },
    },
    {
      name: "services-no-upward",
      severity: "error",
      comment: "IR-3: services import only core + content (+ type-only sim RunResult).",
      from: { path: "^src/services/" },
      to: { pathNot: "^src/(core|content|services)/", dependencyTypesNot: ["core", "npm"] },
    },
    {
      name: "services-sim-type-only",
      severity: "error",
      comment: "IR-3a: services may reach sim only as type-only, from sim/index.",
      from: { path: "^src/services/" },
      to: {
        path: "^src/sim/",
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "services-no-render-ui-app",
      severity: "error",
      comment: "IR-3: no render/ui/app into services.",
      from: { path: "^src/services/" },
      to: { path: "^src/(render|ui|app)/" },
    },
    {
      name: "render-sim-surface-only",
      severity: "error",
      comment: "IR-4: render reads sim only via sim/index (snapshot/event types).",
      from: { path: "^src/render/" },
      to: { path: "^src/sim/", pathNot: "^src/sim/index\\.ts$" },
    },
    {
      name: "render-no-ui-app",
      severity: "error",
      comment: "IR-4: render does not import ui or app.",
      from: { path: "^src/render/" },
      to: { path: "^src/(ui|app)/" },
    },
    {
      name: "ui-no-sim",
      severity: "error",
      comment: "IR-5: ui must not import sim at all.",
      from: { path: "^src/ui/", pathNot: "^src/ui/sim-bridge/" },
      to: { path: "^src/sim/" },
    },
    {
      name: "lane-d-producer-only-save-service",
      severity: "error",
      comment: "IR-4a: lane D has exactly one producer, services/save. No sim or other services module may hold an EventSink for the three lane-D kinds.",
      from: { path: "^src/(sim|services)/", pathNot: "^src/services/save/" },
      to: { path: "^src/core/events/index\\.ts$" },
    },
    // IR-4a's reader bar is semantic, not path-based. Lane D shares one declaration file
    // with lane S (§7.11: core/events/index.ts holds the union and the map), so no
    // import-path rule can separate a lane-D subscription from a lane-S one — an
    // `import`-path ban would also forbid the lane-S subscription that is legal and
    // required. There is likewise no lane-split subscribe surface in the type system to
    // lean on: `core/contracts`' `EventSource` takes any `EventKind` (`02` §8.1). This bar
    // is therefore enforced by the architecture test below, which reads source and asserts
    // that no `sim/**` or `content/**` module names a lane-D kind. No dependency-cruiser
    // row is stated here rather than a wrong one; extending the type system with a
    // lane-split source is the alternative if a cheap static check is wanted.
    {
      name: "sim-bridge-sim-type-only",
      severity: "error",
      comment: "IR-5a: only ui/sim-bridge may reach sim, and only as a type-only import.",
      from: { path: "^src/ui/sim-bridge/" },
      to: {
        path: "^src/sim/",
        pathNot: "^src/sim/index\\.ts$",
      },
    },
    {
      name: "sim-bridge-type-only",
      severity: "error",
      comment: "IR-5a: ui/sim-bridge imports no sim runtime value.",
      from: { path: "^src/ui/sim-bridge/" },
      to: {
        path: "^src/sim/",
        dependencyTypesNot: ["type-only"],
      },
    },
    {
      name: "ui-no-app",
      severity: "error",
      comment: "ui is imported by app, never the reverse.",
      from: { path: "^src/ui/" },
      to: { path: "^src/app/" },
    },
    {
      name: "app-no-importers",
      severity: "error",
      comment: "IR-6: nothing imports app.",
      from: { pathNot: "^src/app/" },
      to: { path: "^src/app/" },
    },
    {
      name: "no-internal-subtree",
      severity: "error",
      comment: "IR-7/IA-2: internal/ is private to its module.",
      from: {},
      to: { path: "/internal/" },
    },
    {
      name: "no-deep-import",
      severity: "error",
      comment: "IA-1: imports terminate at a module barrel (index.ts), not a leaf file.",
      from: { path: "^src/" },
      to: {
        path: "^src/",
        pathNot: "^src/[^/]+(?:\\.(ts|tsx))?$",  // no files at src/ root
        dependencyTypesNot: ["local"],
      },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "require", "node", "default"] },
    reporterOptions: { dot: {} },
  },
};
```

> The `no-deep-import` rule above is deliberately written as "any `src/**` → `src/**/leaffile.ts`" is forbidden *except* `src/<module>/index.ts`. In practice it is expressed by allowing only paths ending in `/index.ts` (plus the top-level entry files `src/app/main.tsx`); the shipped config enumerates that allow-list explicitly. **Anything not in the allow-list is a violation.**

### 6.2 eslint — the boundary and behavioural rules

ESLint owns what dependency-cruiser cannot see: *which identifiers* appear inside a file, and intra-module structure.

```js
// eslint.config.js (flat) — boundary + determinism rules
import boundaries from "eslint-plugin-boundaries";
import noRestricted from "eslint-plugin-no-restricted-imports";

export default [
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { boundaries },
    settings: {
      "boundaries/elements": [
        { type: "core",     pattern: "src/core/*" },
        { type: "content",  pattern: "src/content/*" },
        { type: "sim",      pattern: "src/sim/*" },
        { type: "services", pattern: "src/services/*" },
        { type: "render",   pattern: "src/render/*" },
        { type: "ui",       pattern: "src/ui/*" },
        { type: "app",      pattern: "src/app/*" },
      ],
      "boundaries/ignore": ["**/*.test.ts"],
    },
    rules: {
      "boundaries/element-types": ["error", {
        default: "disallow",
        rules: [
          { from: "core",     allow: ["core"] },
          { from: "content",  allow: ["core", "content"] },
          { from: "sim",      allow: ["core", "content", "sim"] },
          { from: "services", allow: ["core", "content", "services", "sim"] }, // sim = type-only, checked by dep-cruiser
          { from: "render",   allow: ["core", "content", "services", "render", "sim"] },
          { from: "ui",       allow: ["core", "content", "services", "render", "ui"] },
          // IR-5a: the one ui module that may name sim, type-only (checked by dep-cruiser).
          { from: "ui",       allow: ["core", "content", "services", "render", "ui", "sim"], target: "src/ui/sim-bridge/*" },
          { from: "app",      allow: ["core", "content", "sim", "services", "render", "ui", "app"] },
        ],
      }],
      // No wildcard re-exports (§4.1)
      "no-restricted-syntax": ["error",
        { selector: "ExportAllDeclaration", message: "IR: no `export *`; barrels re-export by name (§4.1)." },
        { selector: "TSExportAssignment", message: "IR: no `export =`." },
      ],
    },
  },
  {
    // IR-9: determinism guard — banned globals in sim/content
    files: ["src/sim/**/*.{ts,tsx}", "src/content/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": ["error",
        { name: "Date", message: "IR-9: sim/content must use core/time, not wall-clock Date." },
        { name: "performance", message: "IR-9: no wall-clock in sim/content." },
      ],
      "no-restricted-properties": ["error",
        { object: "Math", property: "random", message: "IR-9/R-16.1: use core/rng streams." },
        { object: "Date", property: "now", message: "IR-9: no wall-clock in sim/content." },
        { object: "performance", property: "now", message: "IR-9." },
      ],
      "no-restricted-syntax": ["error",
        { selector: "NewExpression[callee.name='Audio']", message: "IR-9: no DOM audio in sim/content." },
        { selector: "NewExpression[callee.name='Image']", message: "IR-9: no DOM in sim/content." },
        { selector: "CallExpression[callee.name='setTimeout']", message: "IR-9: no timers in sim/content." },
        { selector: "CallExpression[callee.name='setInterval']", message: "IR-9: no timers in sim/content." },
        { selector: "MemberExpression[object.name='window']", message: "IR-9: no DOM globals in sim/content." },
        { selector: "MemberExpression[object.name='document']", message: "IR-9: no DOM globals in sim/content." },
      ],
    },
  },
];
```

ESLint also flags deprecated barrel names (IA-4) via `no-deprecated-import`-style rules once `@deprecated` tags exist.

### 6.3 vitest — the architecture test

A test that parses the *import graph* from source (not the bundler) and asserts the same rules. It exists so the constraints are enforced by the test suite even if a runner forgets to wire dependency-cruiser, and so a violation fails a named test with a readable message rather than an opaque crũiser report.

```ts
// src/app/__arch__/architecture.test.ts
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { globSync } from "glob";
import { parse } from "@typescript-eslint/typescript-estree";

type Edge = { from: string; to: string; typeOnly: boolean };
const LAYER: Array<[RegExp, string]> = [
  [/^src\/core\//, "core"], [/^src\/content\//, "content"], [/^src\/sim\//, "sim"],
  [/^src\/services\//, "services"], [/^src\/render\//, "render"],
  [/^src\/ui\//, "ui"], [/^src\/app\//, "app"],
];
// The layer-level allow-list: "may an edge from layer X to layer Y exist at all?"
// This map CANNOT express "type-only", "from sim-bridge only", or "to sim/index only" —
// it has no per-edge shape, only a layer pair. Those three constraints belong to the
// IR-5a test below ("only ui/sim-bridge may reach sim, and only type-only from sim/index"),
// which is what actually enforces IR-5's carve-out. `ui → sim` is therefore listed here
// DELIBERATELY: the map stays permissive about the pair, and the separate test stays strict
// about the edge. Neither may be relaxed — see the note under this test.
const ALLOWED: Record<string, Set<string>> = {
  core: new Set(["core"]),
  content: new Set(["core", "content"]),
  sim: new Set(["core", "content", "sim"]),
  services: new Set(["core", "content", "services", "sim"]), // sim type-only
  render: new Set(["core", "content", "services", "render", "sim"]),
  ui: new Set(["core", "content", "services", "render", "ui", "sim"]), // sim = IR-5a carve-out, type-only, sim-bridge only (tested below)
  app: new Set(["core", "content", "sim", "services", "render", "ui", "app"]),
};

function layerOf(p: string) { return LAYER.find(([re]) => re.test(p))?.[1] ?? "app"; }

function importEdges(): Edge[] {
  const files = globSync("src/**/*.{ts,tsx}", { ignore: ["src/**/*.test.ts", "src/app/__arch__/**"] });
  const edges: Edge[] = [];
  for (const f of files) {
    const ast = parse(readFileSync(f, "utf8"), { loc: true, jsx: f.endsWith(".tsx") });
    for (const node of walk(ast)) {
      if (node.type !== "ImportDeclaration") continue;
      const spec = String(node.source.value);
      if (!spec.startsWith("@/") && !spec.startsWith(".")) continue;
      // `import type` is the whole declarator; per-specifier `type` counts too (IR-5a).
      const typeOnly = node.importKind === "type" ||
        node.specifiers.every(s => s.importKind === "type");
      edges.push({ from: f, to: resolveSpec(f, spec), typeOnly });  // "@/x" → "src/x"; "./y" → joined
    }
  }
  return edges;
}

describe("architecture — layer boundaries (§5)", () => {
  const edges = importEdges();

  it("IR-0…IR-6: every edge respects the layer allow-list", () => {
    const bad = edges.filter(e => !ALLOWED[layerOf(e.from)].has(layerOf(e.to)));
    expect(bad, bad.map(e => `${e.from} → ${e.to}`).join("\n")).toEqual([]);
  });

  it("IR-5/IR-5a: only ui/sim-bridge may reach sim, and only type-only from sim/index", () => {
    const uiToSim = edges.filter(e => layerOf(e.from) === "ui" && layerOf(e.to) === "sim");
    const bad = uiToSim.filter(e =>
      !e.from.startsWith("src/ui/sim-bridge/") ||   // IR-5: nobody else in ui
      e.to !== "src/sim/index.ts" ||                // IR-5a: only the barrel
      !e.typeOnly);                                 // IR-5a: no runtime value
    expect(bad, bad.map(e => `${e.from} → ${e.to}`).join("\n")).toEqual([]);
  });

  // IR-4a. Lane membership is a property of the event kind, not of the importing module,
  // and lane D shares one declaration file with lane S (§7.11). An import-path rule
  // therefore cannot express this bar — the check has to be per (module, kind) pair.
  // LANE_D is the three kinds `02` §8.2 lists under its "Durable outcomes" group. `02` owns
  // that membership; this list mirrors it, and the test below fails if any of the three is
  // not declared in `core/events/index.ts`. (`02` §8.2's heading text is a Markdown
  // artefact and is deliberately NOT used as a marker in TypeScript source.)
  const LANE_D = ["RunResultCommitted", "MetaUpgradePurchased", "CreatureUnlocked"] as const;

  it("IR-4a: lane D has exactly one producer — services/save", () => {
    const emitters = edges.filter(e =>
      /^src\/(sim|services)\//.test(e.from) &&
      !e.from.startsWith("src/services/save/") &&
      LANE_D.some(k => readFileSync(e.from, "utf8").includes(`"${k}"`)));
    expect(emitters.map(e => e.from), "only services/save may emit a lane-D event").toEqual([]);
  });

  it("IR-4a: L1 content and L2 sim never subscribe to a lane-D event", () => {
    const subscribers = edges.filter(e =>
      /^src\/(sim|content)\//.test(e.from) &&
      LANE_D.some(k => readFileSync(e.from, "utf8").includes(`"${k}"`)));
    expect(subscribers.map(e => e.from), "a sim/content dependency on a durable outcome breaks the replay contract (R-16.3, R-16.5)").toEqual([]);
  });

  it("IR-4a: every lane-D payload is declared and carries no tick", () => {
    const declarations = readFileSync("src/core/events/index.ts", "utf8");

    // Locate each kind by its PAYLOAD DECLARATION, not by a group heading and not by a
    // fixed-width window from the first textual occurrence. The first `"KindName"` in the
    // file may be the union member, which carries no fields at all — asserting on that
    // would be as vacuous as the bug this test replaces. §7.11 and `02` §8.1 put every
    // payload interface in this one file, so an interface/type declaration is the anchor
    // that must exist.
    for (const k of LANE_D) {
      const declRe = new RegExp(
        String.raw`(?:export\s+)?(?:interface|type)\s+${k}\b[^;{]*\{?[\s\S]*?(?=\n(?:export\s+)?(?:interface|type|const|function|enum)\s|\z)`
      );
      const m = declarations.match(declRe);

      // FAIL LOUDLY when the declaration is absent. This is the guard whose absence made
      // the previous revision vacuous: `indexOf(...)` → -1 made `slice(-1)` a
      // one-character string, which then satisfied `not.toMatch(/\btick\b/)` no matter
      // what the implementation did. A missing anchor is now a failure, not a pass.
      expect(m, `${k} has no interface/type declaration in src/core/events/index.ts — `
        + `IR-4a cannot be verified against a payload that is not declared there`).not.toBeNull();

      const body = m![0];
      // Guard the guard: a matched declaration must be substantive. One stray character,
      // or a match that stops at the name, can never satisfy the no-`tick` assertion.
      expect(body.length, `${k}'s declaration matched only ${body.length} chars — the `
        + `anchor is wrong, so the no-\`tick\` assertion below would be vacuous`).toBeGreaterThan(20);

      expect(body, `${k} is a lane-D event and must carry no \`tick\` (02 §8.1.1)`).not.toMatch(/\btick\b/);
    }
  });

  it("IR-7/IA-2: nobody imports an internal/ subtree", () => {
    const bad = edges.filter(e => /\/internal\//.test(e.to));
    expect(bad.map(e => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("IA-1: every cross-module import terminates at a barrel (…/index.ts)", () => {
    const bad = edges.filter(e =>
      layerOf(e.from) !== layerOf(e.to) && !/\/index\.ts$/.test(e.to) && !/^src\/app\/(main\.tsx|App\.tsx)$/.test(e.to));
    expect(bad.map(e => `${e.from} → ${e.to}`)).toEqual([]);
  });

  it("IR-8: the import graph is acyclic", () => {
    expect(findCycle(edges)).toBeNull();
  });

  it("IR-9: sim/content contain no banned tokens", () => {
    const offenders = globSync("src/{sim,content}/**/*.ts")
      .filter(f => /Math\.random|Date\.now|performance\.now|setTimeout|setInterval/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("§4.1: no wildcard re-exports in any barrel", () => {
    const offenders = globSync("src/**/index.ts")
      .filter(f => /export\s+\*\s+from/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
```

`walk`, `resolveSpec`, and `findCycle` are small local helpers (a DFS over the edge list). The test needs **no DOM, no WebGL, no bundler** — it reads source text.

> **The three configs now encode one policy — verified by reading all three, this revision.** IR-5a says `ui/sim-bridge` may `import type { UiProjection }` from `sim/index`. That single legal edge must be legal in **all three** gates or the gates contradict each other. The reconciled reading:
>
> | Gate | Where | What it says about `ui/sim-bridge → sim/index` (type-only) | What it says about every other `ui/** → sim` edge |
> |---|---|---|---|
> | dependency-cruiser | §6.1 | `ui-no-sim` excludes `^src/ui/sim-bridge/`; `sim-bridge-sim-type-only` pins the target to `^src/sim/index\.ts$`; `sim-bridge-type-only` requires `dependencyTypesNot: ["type-only"]` to be *unmet* — i.e. the import **must** be type-only. Permitted. | `ui-no-sim` fires. **Error.** |
> | eslint (boundaries) | §6.2 | the `{ from: "ui", allow: [… "sim"], target: "src/ui/sim-bridge/*" }` element-type rule permits it; the depth is dep-cruiser's job, per the inline comment. Permitted. | the default `ui` rule (`allow` without `"sim"`) fires. **Error.** |
> | vitest architecture test | §6.3 | `ALLOWED.ui` now contains `"sim"`, so the layer-pair test passes; the **IR-5a test** then independently asserts `from` is `src/ui/sim-bridge/`, `to` is `src/sim/index.ts`, and `typeOnly` is true. Permitted. | the IR-5a test fires (`!e.from.startsWith("src/ui/sim-bridge/")`). **Error.** |
>
> **What `ALLOWED` alone can and cannot enforce.** `ALLOWED` is a *layer-pair* map: it answers only "may an edge from layer X to layer Y exist at all?" It **cannot express "type-only"**, it **cannot express "from `ui/sim-bridge` only"**, and it **cannot express "to `sim/index` only"** — it has no per-edge shape, only a pair of layer names. That is exactly why IR-5a has its own test: the pair `ui → sim` must be *permitted* in `ALLOWED` (or the legal carve-out edge is flagged), while the three real constraints on that edge are enforced by the IR-5a test beside it. **The two tests are complementary, not redundant, and neither may be relaxed:** removing `"sim"` from `ALLOWED.ui` makes the layer test reject a legal, designed import (the defect this note fixes); deleting the IR-5a test makes `ALLOWED.ui`'s `"sim"` an unbounded hole that admits *any* `ui` file importing *any* `sim` module as a runtime value. Both directions are load-bearing. IR-5 and IR-5a are unweakened: IR-5 still binds every `ui/**` module (the IR-5a test's first clause), and IR-5a's type-only / barrel-only constraints are exactly what the second and third clauses assert.

### 6.4 What each layer of enforcement catches that the others miss

| Layer | Catches | Misses |
|---|---|---|
| **dependency-cruiser** | The real resolved graph including `node_modules` edges, re-exports, and dynamic imports; path-shaped rules; cycles. Runs fastest and gives the cleanest graph picture. | Identifier-level rules (it cannot see a `Math.random()` call); it will not notice a rule that is *legal to import* but *wrong to call*. |
| **eslint (boundaries + syntax)** | Inside-file structure: banned globals/identifiers (IR-9), wildcard exports, deep-import *specifiers* before resolution; runs in the editor, so a developer sees violations as they type. | It reasons about specifiers and elements, not the fully resolved graph, so aliasing tricks and transitive re-exports can slip; it cannot prove acyclicity. |
| **vitest architecture test** | The rules restated as executable assertions over the source AST — catches anything the other two are misconfigured for, and documents the rules in code. It is the backstop that fails loudly with the offending edge list. | Slower (parses source); needs its own path-resolution helper, so it can disagree with the resolver in edge cases. |

Together they are belt-and-braces: dependency-cruiser for the resolved graph, eslint for the editor-time and identifier rules, and the vitest test as the CI backstop that re-derives everything from source.

> **IR-4a is the one rule whose *reader* half no path rule can carry, and it is worth saying so where the tools are described.** Lane D shares `core/events/index.ts` with lane S (§7.11), so "no `sim`/`content` module may read a lane-D event" is a statement about *which kind* a module names, not about *which path* it imports. A path rule cannot make that distinction, and the obvious wrong rule — banning `sim`/`content` from importing `core/events` at all — would forbid the lane-S subscription that is legal and required. The producer half **is** path-shaped (`services/save` only) and is a dependency-cruiser row (§6.1). The reader half is carried by the `IR-4a` architecture test in §6.3, which reads source and fails on a lane-D kind named under `sim/**` or `content/**`, plus the no-`tick` assertion on the three declarations. If a cheaper static check is ever wanted, the change is a lane-split subscribe surface in `core/contracts` — a design change owned by `02`, not a lint tweak here.

> **What these gates do *not* cover — the degradation tier (read this before citing an absent check).** None of the three configs above contains any rule mentioning the performance degradation tier (`13-performance.md` §9). There is **no** tier-specific check in this document, and `13` must not be read as claiming one: the tier's correctness rule (`13` §9.5 — gameplay byte-identical across High/Medium/Low) is *protected* here only **transitively**, by the two rules that already bind the tier's carrier:
>
> - **IR-10** forbids `sim` from importing `three`/`react`/`zustand` — so a tier value living in a render/UI configuration module has no path into `sim` at all.
> - **IR-5/IR-5a** forbid `ui` (beyond `sim-bridge`'s type-only reach) and **IR-4** keeps `render` read-only over sim state — so no upper layer can write a tier into sim state either.
>
> The tier is a *render-configuration value*, which is exactly what those three layer rules make unreachable from `sim`. That is a **structural** guarantee, not a tier check: the mechanical tier verification is the determinism test in `14-testing.md` (same input tape, two tier settings, compare the state hash), which `13` §9.5 names correctly and which is **not** part of this document's §6 suite. If a tier-specific mechanical check is ever wanted *here*, it must be added as a new rule with its own failing condition — §6.3's tests assert import *shape*, and a shape test cannot see a runtime value change any more than `ALLOWED` can see "type-only" (see the note in §6.3). **Nothing in this document detects a sim-state divergence caused by a tier; that detection lives in `14`.**

### 6.5 The CI gate and what a developer sees

`npm run verify` runs, in order, and **all must exit 0**:

```jsonc
{
  "scripts": {
    "arch":      "depcruise src --config .dependency-cruiser.cjs",
    "lint":      "eslint .",
    "test:arch": "vitest run src/app/__arch__/architecture.test.ts",
    "verify":    "npm run typecheck && npm run arch && npm run lint && npm run test:arch && npm run test && npm run build"
  }
}
```

`npm run verify` is the required CI job; a PR may not merge red. Failure output:

- **dependency-cruiser:** a table naming the rule (`no-deep-import`), the `from`→`to` edge, and the comment (the IR-ID). Exit 1.
- **eslint:** `error  IR-9/R-16.1: use core/rng streams  no-restricted-properties` with file:line:col; the editor underlines the same.
- **vitest:** `AssertionError: expected [] to equal [ … ]` with the offending `from → to` edge list formatted, e.g.:
  ```
  sim/combat/targeting.ts → render/actors/index.ts
  ```
  The test name itself cites the rule (`IR-0…IR-6: every edge respects the layer allow-list`).

Because the three tools cite the same IR-IDs, a developer who trips a rule gets the same rule identity regardless of which gate caught it — they can look up the reason in §5 and the sanctioned fix (usually "move the call up a layer" or "add a barrel export").

---

## 7. Extension recipes

The payoff of this document. Each recipe is a file-by-file checklist. **"Not touched" is load-bearing:** if completing a recipe requires editing a file it does not list, the design has failed and the fix is to add a registry entry, not to branch an existing system (§9). File creation is listed first; *modification* of an existing file is always exactly one registry/index line and is called out separately.

### 7.1 Add a new ability (data + behaviour)

An ability is a **`AbilityDef` record** (L1) plus, if its behaviour is new, one **behaviour factory** (L2).

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/abilities/<ability-id>.ts` | The `AbilityDef` record: id, name, targeting strategy, cooldown/interval, damage shape, slot rules, tags. |
| 2 | modify (1 line) | `src/content/abilities/index.ts` | Add the def to `ABILITY_DEFS`. |
| 3 | create *(only if new behaviour)* | `src/sim/abilities/behaviors/<behavior-key>.ts` | The `BehaviorFactory` — spawns projectiles/zones/etc. via the public combat API. |
| 4 | modify (1 line) *(only if new behaviour)* | `src/sim/abilities/behaviors/registry.ts` | Add the factory under its `BehaviorKey`. |
| 5 | modify (1 line) *(only if new behaviour)* | `src/content/keys/index.ts` | Add the new key to the `BehaviorKey` union. |
| 6 | create *(tests)* | `src/sim/abilities/behaviors/__tests__/<behavior-key>.test.ts` | Headless unit test. |

**Not touched:** `sim/systems/ability-system.ts`, `sim/systems/registry.ts`, `sim/combat/*`, any renderer, any UI file, any other ability. The ability system fires *whatever the def says* by looking the behaviour up in the registry — it never names an ability. If the behaviour key already exists (a projectile/zone/aura variant), steps 3–5 are omitted entirely and the change is **pure data, two files**.

### 7.2 Add a new enemy archetype

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/enemies/<archetype-id>.ts` | The `EnemyDef`: hp/speed/damage base, behaviour id, spawn weight, body shape, elite-eligibility. |
| 2 | modify (1 line) | `src/content/enemies/index.ts` | Add to `ENEMY_DEFS`. |
| 3 | modify (1 line) | `src/content/balance/spawn-weights.ts` | Add the weight to `SPAWN_WEIGHTS`. |
| 4 | create *(only if new behaviour)* | `src/sim/ai/behaviours/<behavior-id>.ts` | The `EnemyBehaviour` module (think + emit intent/attack requests). |
| 5 | modify (1 line) *(only if new behaviour)* | `src/sim/ai/behaviours/registry.ts` | Register the behaviour. |
| 6 | create *(visuals, optional)* | `src/render/actors/<archetype>.ts` | A renderer registered in the actor table. |

**Not touched:** `sim/spawn/spawn-director.ts`, `wave-controller.ts`, `placement.ts`, `archetype-table.ts`, `sim/ai/enemy-attack-executor.ts`, `EnemyAiSystem`. The spawn director picks archetypes by weight from the table; the AI system dispatches by behaviour id. A *pure data* enemy (existing behaviour) is steps 1–3 only.

### 7.3 Add a new elite modifier

An elite modifier is a **record** that contributes a `StatModifier` set and optional tags; elites are promoted by `sim/spawn/elite-promotion.ts` from `ELITE_DEFS`.

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/enemies/elites/<modifier-id>.ts` | The `EliteDef`: stat multipliers, visual tint, optional behaviour overlay id, roll weight. |
| 2 | modify (1 line) | `src/content/enemies/elites/index.ts` | Add to `ELITE_DEFS`. |
| 3 | modify (1 line) | `src/content/keys/index.ts` | Add the modifier id to the `EliteModifierId` union. |
| 4 | create *(only if it adds behaviour)* | `src/sim/ai/behaviours/<overlay-id>.ts` | The overlay behaviour module. |
| 5 | modify (1 line) | `src/sim/ai/behaviours/registry.ts` | Register the overlay. |

**Not touched:** `sim/spawn/elite-promotion.ts` (it rolls from the table), any system. Modifiers that only change stats are **pure data, three files**.

### 7.4 Add a new upgrade

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/upgrades/<upgrade-id>.ts` | The `UpgradeDef`: category (`attribute` / `ability_upgrade` / `fallback`), rarity, eligibility predicate id, effect list, level cap. |
| 2 | modify (1 line) | `src/content/upgrades/index.ts` | Add to `UPGRADE_DEFS`. |
| 3 | create *(only if a new effect kind)* | `src/content/keys/index.ts` + `src/sim/upgrades/apply.ts` handler | — see §7.4a |

**Not touched:** `sim/upgrades/offer-generator.ts`, `rarity.ts`, `eligibility.ts`, `slot-manager.ts`, `level-cap.ts`, `UpgradeSystem`, the level-up overlay. The generator draws from `UPGRADE_DEFS` weighted by rarity and filtered by eligibility; the overlay renders whatever offers arrive. **A stat-only upgrade is pure data, two files.**

#### 7.4a The one exception: a genuinely new *effect kind*

Most upgrades only push `StatModifier`s or reference an existing ability. If an upgrade needs a new *effect kind*, that kind must exist in `content/keys`' `EffectKind` union and have a handler in the apply dispatch. This is the single place a recipe touches an existing sim file, and it is by design: the apply dispatch is a **registry** (§9), so adding a kind is *adding a table entry* in `SIM_EFFECT_HANDLERS`, not editing a `switch`. Files: `src/content/keys/index.ts` (+1 union member), `src/sim/upgrades/effect-handlers.ts` (+1 registry entry, this file only), and the def. No other file changes — because every upgrade of that kind references the kind by string.

### 7.5 Add an evolution recipe

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/evolutions/<evolution-id>.ts` | The `EvolutionDef`: base ability id, required upgrade ids/levels, resulting ability overrides (stat deltas, behaviour override key or none). |
| 2 | modify (1 line) | `src/content/evolutions/index.ts` | Add to `EVOLUTION_DEFS`. |
| 3 | create *(only if the evolved form is a new behaviour)* | `src/sim/abilities/behaviors/<key>.ts` + `registry.ts` + `content/keys` | As in §7.1 steps 3–5. |
| 4 | create *(test)* | `src/sim/upgrades/__tests__/<evolution-id>.test.ts` | Headless arming + application test. |

**Not touched:** `sim/upgrades/evolution-resolver.ts`, `UpgradeSystem`, the offer generator. The resolver checks `EVOLUTION_DEFS` against the run's owned abilities/upgrades each offer pass; a recipe that references *existing* abilities and only changes stats is **pure data, two files**.

### 7.6 Add a status effect

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/sim/combat/status-effects/<effect-id>.ts` | The effect module: `apply`/`onTick`/`onExpire`, stack policy, the `EffectKind` it registers under. |
| 2 | modify (1 line) | `src/sim/combat/status-effects/registry.ts` | Add to `STATUS_EFFECT_REGISTRY`. |
| 3 | modify (1 line) | `src/content/keys/index.ts` | Add the kind to `EffectKind`. |
| 4 | create *(test)* | `src/sim/combat/status-effects/__tests__/<effect-id>.test.ts` | Deterministic apply/tick/expire test. |

**Not touched:** `sim/combat/status.ts` (the container only stores and ticks instances by kind), `StatusEffectSystem`, the damage pipeline, any renderer (new statuses reuse the VFX-kind mapping, which is a render-side registry an author *may* extend as a display-only change). No system branches on an effect id.

### 7.7 Add a new map region

The MVP scope is one region family (`verdant_wilds`); the recipe is written so a second region is additive (R-13.1–R-13.3).

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/maps/<region-set>/<region-id>.json` | The region: bounds, spawn rings, ground heightfield descriptors, portal anchors, hazard placements, budget curve pointers. |
| 2 | create *(generated)* | `src/content/maps/<region-set>/<region-id>.colliders.json` | Colliders + ground samples produced by the map build step (asset pipeline output, checked in). |
| 3 | modify (1 line) | `src/content/maps/<region-set>/index.ts` | Add to the region lookup table. |
| 4 | modify (1 line) *(if it introduces a new hazard kind)* | `src/content/keys/index.ts` | Add to `HazardKind`. |
| 5 | create *(only if a new hazard kind)* | `src/sim/world/hazards/<kind>.ts` + `src/sim/world/hazards/registry.ts` | The hazard tick module. |
| 6 | create *(optional, presentation)* | `public/assets/...` + `src/render/scene/<region-set>.ts` | Environment meshes for the region. |

**Not touched:** `sim/stage/*`, `sim/world/{ground,bounds,static}.ts`, `sim/spawn/*`, any system. Regions are *loaded* by `sim/stage/transition.ts` through the map lookup; the world queries (ground/bounds/static) read whatever the loaded region supplies. A region reusing existing hazard kinds is **pure data, three files**.

### 7.8 Add or replace an object's 3D model

*[revised]* Added because the owner's requirement — "importing common 3D model formats so we
can replace the model afterward" — had no recipe, and a replacement path that is not written
down is a replacement path that is discovered by breaking something. The property this buys:
**a model is swapped with no code change.**

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create *(if a new object)* | one record in the object-spec section of `11-content-schemas.md` | The per-object spec: `objectId`, class, collision shape, dimensions, budgets, required clips, `glbPath`, `status`. |
| 2 | create | `public/assets/models/<class>/<objectId>.glb` | The conforming model, or nothing at all while `status: placeholder`. The `models/` segment is required — `09` §11.1's layout and `16` §2.1's `glbPath` both place every object GLB under `public/assets/models/`. |
| 3 | create *(if the source is not already glTF)* | a manifest beside the source (`content/assets/<assetId>.asset.json`, `09` §11.6.1) | Source format, declared scale, forward-axis and pivot overrides, clip-name mapping — the declarations the converter cannot infer. |
| 4 | run | the **build-time intake step** (`09` §11) | Normalises the source to the `09` §11.3 contract and **rejects** a non-conforming file with a named error. Output is checked in, like the map colliders above. |
| 5 | **modify nothing in `src/`** | — | A replacement **keeps the same `objectId`**, so the record's `modelId` is unchanged and `glbPath` re-derives from that id by `09` §11.1's convention. There is **no `.ts` edit** in a replacement. |
| 6 | modify (2 fields) | the object-spec record (`16` §4) | Re-record `visualBoundsM` to the new mesh's measured extent and advance `status`. These are the **only** two fields a swap touches (`16` §6.3 step 3). |

*[revised]* **Step 5 was wrong as written and is corrected here, not silently conformed.** It said
*"modify (1 line) — `src/content/<class>/index.ts` — point the record's `modelId` at the new GLB"*.
That contradicts the property this recipe exists to guarantee. `16` §6.3 step 5 states it as the
acceptance rule: *"**If any `.ts` file appears in the diff, the swap was not a swap**"*, and `16`
§6.4's **S10** is *"No `.ts` file is in the diff"*. Two facts make `16` right and the old step
wrong: a replacement reuses the object's **`objectId`** (this section's own next paragraph says so),
and `glbPath` is **derived** from that id by naming convention rather than stored (`16` §2.3, `09`
§11.1) — so nothing in `src/` has any reason to change. Editing `index.ts` would be a **new object**,
not a replacement, and it would make a model swap a code change, which is the exact outcome the
owner's requirement rules out. `16` owns the swap contract (`16` §1.2); `10` owns this recipe, and the
recipe conforms to the contract rather than the reverse.

**Where a `.ts` edit *is* legitimate, and why it is a different recipe.** Adding a genuinely new
object — a new `EnemyDef`, a new boss — is §7.1's "add content" recipe, and it does create a record
and touch a registry `index.ts`. That is a **new object with a new `objectId`**, which the paragraph
below already distinguishes. It is not this recipe.

**Not touched:** any system, any component, `render/actors/*`, `services/assets/*`, and — for a
replacement — **`src/content/**` in full**. The render layer resolves `modelId` through the registry
and binds by **mesh-kind**; the spec fixes pivot, forward axis, clip names and scale so a replacement
cannot silently rotate, sink or resize. The swap's whole diff is: one `.glb` added, one `.glb`
removed, and two fields of the object-spec record.

**A different `objectId` is a new object, not a replacement** — reusing an id for a different
creature changes what every existing citation means. Rename the old record to a tombstone
(§7.3 of `11`) rather than repurposing its id.

### 7.9 Add a new permanent upgrade

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/content/meta/upgrades/<meta-upgrade-id>.ts` | The permanent-upgrade def: tier ladder, cost per tier, the `StatModifier`/flag it grants, unlock-prerequisite id. |
| 2 | modify (1 line) | `src/content/meta/upgrades/index.ts` | Add to `META_UPGRADE_DEFS`. |
| 3 | create *(test)* | `src/sim/progression/__tests__/<meta-upgrade-id>.test.ts` | Asserts the modifier pool reaches the run at bootstrap. |

**Not touched:** `services/save/meta.ts` (it purchases from the table), `sim/progression/derived-stats.ts` (it folds whatever the meta pool supplies at run start), `ui/hub` (the laboratory renders the table). **Pure data, two files.** No save-schema change: the purchased tier is stored as `{id, tier}`, keyed by the def id, so a new id needs no migration (`12-save.md` owns the schema).

### 7.10 Add a new UI screen

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/ui/<area>/<screen>.tsx` | The screen component, reading **only** `ui/store` + the UI projection. |
| 2 | create *(if it needs new UI state)* | `src/ui/store/<screen>-store.ts` | A Zustand store for this screen's UI-only state. |
| 3 | modify (1 line) | `src/app/routes/index.tsx` | Add the route. |
| 4 | create *(test)* | `src/ui/<area>/__tests__/<screen>.test.tsx` | Renders against a **fixture** `UiProjection`; needs no sim. |

**Not touched:** any `sim/`, `services/`, or `render/` file; the sim-bridge (unless the screen needs a new projection field, in which case the underlying sim doc owns the projection change and this recipe adds one field read). The screen cannot accidentally couple to sim because **IR-5 forbids importing it at all** — the boundary rule is what makes this recipe safe.

### 7.11 Add a new event type

Events are declared once in `core/events` (the payload union) and consumed by whoever subscribes.

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | modify (1 line in the union + 1 in the map) | `src/core/events/index.ts` | Add the payload interface and the `EventKind` member. |
| 2 | modify (1 line) | emitting site's own module | The owning system emits the event where the fact occurs. |
| 3 | modify (1 line) | `src/render/<consumer>` or `src/services/audio` or `src/ui/store` | Optional subscriber (render FX, audio cue, HUD toast). |

**Not touched:** any module that does not care about the event; the event bus; any other events. Subscribers are additive — a new event type adds a case to *no* existing `switch` because the sim writes it into the event buffer and consumers iterate the buffer by kind via their own dispatch table. `core/events` is the **single declaration site**; no module declares its own event union.

### 7.12 Add a new system to the scheduler

| Step | Create / modify | Path | What |
|---|---|---|---|
| 1 | create | `src/sim/systems/<my-system>.ts` | The system module exporting a `SystemDef` (id, phase/order key, `run(ctx)`). |
| 2 | modify (1 line) | `src/sim/systems/registry.ts` | Add the `SystemDef` to `REGISTRY` with its order key. |
| 3 | create *(test)* | `src/sim/systems/__tests__/<my-system>.test.ts` | Headless step test over a fixture world. |

**Not touched:** `sim/session/session-fsm.ts` (it runs *whatever is registered*, by phase mask), every other system, the loop. The scheduler iterates `REGISTRY` sorted by order key; a system declares which session phases it runs in via its phase mask. A system that needs a new *phase* is a rare, deliberate change owned by `02-simulation.md`; ordinary systems never require one.

---

## 8. Registry tables

The canonical list of every registry in the codebase. A **registry** is a data structure mapping a stable string key to a value (a factory, a handler, or a record), read by exactly one consumer family and written only at module-load/assembly time. If you find yourself writing a `switch` over a discriminated value, the value should be a registry key instead (§9).

| # | Registry | Location | Key type | Entry shape | Who reads it | Rule to add an entry |
|---|---|---|---|---|---|---|
| R1 | **Ability behaviour** | `src/sim/abilities/behaviors/registry.ts` | `BehaviorKey` (from `content/keys`) | `BehaviorFactory` — `(ctx, instance, params) => void` | `sim/systems/ability-system.ts` | Create a factory file, add one line to the map, add the key to `content/keys`. Nothing else. |
| R2 | **Enemy behaviour modules** | `src/sim/ai/behaviours/registry.ts` | `EnemyBehaviourId` | `EnemyBehaviour` — `{ think(ctx, enemy) => { intent, attacks } }` | `sim/systems/enemy-ai-system.ts` | Create a module file, add one line; add the id to the union. |
| R3 | **Status effect** | `src/sim/combat/status-effects/registry.ts` | `EffectKind` | `StatusEffectDef` — `{ apply, onTick?, onExpire?, stackPolicy }` | `sim/systems/status-effect-system.ts`, `sim/combat/status.ts` | Create the effect module, add one line, add the kind to `content/keys`. |
| R4 | **Upgrade effect handlers** | `src/sim/upgrades/effect-handlers.ts` | `EffectKind` | `(run, mod: UpgradeEffect) => void` | `sim/upgrades/apply.ts` | Add one map entry; no other file. (§7.4a) |
| R5 | **Event definitions** | `src/core/events/index.ts` | `EventKind` | payload interface + map entry | every emitter/subscriber | Add the payload type and one union member; consumers opt in. (§7.11) |
| R6 | **System registry** | `src/sim/systems/registry.ts` | `SystemId` | `SystemDef` — `{ id, orderKey, phaseMask, run }` | `sim/session/session-fsm.ts` | Create the system file, add one line with its order key. (§7.12) |
| R7 | **Content registry** | `src/content/registry/index.ts` | content ids (`AbilityDefId`, `EnemyDefId`, …) | frozen `ContentRegistry` (all `*_DEFS` maps) | `sim/combat/content-refs.ts` and every system | Add the def to its `*_DEFS` index; the registry assembles automatically. |
| R8 | **Upgrade definitions** | `src/content/upgrades/index.ts` | `UpgradeDefId` | `UpgradeDef` | `sim/upgrades/offer-generator.ts`, `eligibility.ts` | Create the def file, add one line. (§7.4) |
| R9 | **Evolution recipes** | `src/content/evolutions/index.ts` | `EvolutionDefId` | `EvolutionDef` | `sim/upgrades/evolution-resolver.ts` | Create the recipe file, add one line. (§7.5) |
| R10 | **Hazard kinds** | `src/sim/world/hazards/registry.ts` | `HazardKind` | hazard tick module `(ctx, hazard) => void` | `sim/world/hazards.ts`, `CollisionSystem` | Create the module, add one line, add the kind to `content/keys`. (§7.7) |
| R11 | **Elite modifiers** | `src/content/enemies/elites/index.ts` | `EliteModifierId` | `EliteDef` | `sim/spawn/elite-promotion.ts` | Create the def, add one line. (§7.3) |
| R12 | **Spawn weights** | `src/content/balance/spawn-weights.ts` | `EnemyDefId` | `{ weight, ring, unlockGate }` | `sim/spawn/archetype-table.ts` | Add one row. (§7.2) |
| R13 | **Targeting strategies** | `src/sim/combat/targeting.ts` | `TargetingStrategy` | `(ctx, params) => EntityHandle[]` | `sim/systems/targeting-system.ts` | Add one map entry beside the existing strategies. |
| R14 | **Actor renderers** (L4) | `src/render/actors/table.ts` | `EnemyDefId` / visual key | renderer factory | `render/actors`, `syncActors` | Add one entry; **presentation only** — never affects sim. |
| R15 | **Audio cues** (L3/L4) | `src/services/audio/cues.ts` | `EventKind` / cue key | cue descriptor | `render/audio`, `services/audio` | Add one entry; **presentation only**. |
| R16 | **Meta upgrades** | `src/content/meta/upgrades/index.ts` | `MetaUpgradeId` | `MetaUpgradeDef` | `services/save/meta.ts`, `sim/progression/derived-stats.ts` | Create the def, add one line. (§7.9) |
| R17 | **Unlocks** | `src/content/meta/unlocks/index.ts` | `UnlockId` | `UnlockDef` | `services/save/unlocks.ts` | Create the def, add one line. |

**Registries R1–R13 and R16–R17 affect gameplay and live below the render boundary. R14–R15 are presentation registries and are inert with respect to the simulation** — adding to them can change what a player *sees* but never what the sim *computes* (this is the concrete meaning of R-2.12).

---

## 9. The no-switch rule

**NS-1 (the rule):** no code outside a registry's own entry may branch on a content `kind` / `type` discriminator. A `switch (def.kind)`, an `if (effect.kind === "burn")`, a `def.type === "elite"` comparison — any of these, outside the registry that owns that discriminator, is a violation.

**Why:** a new content kind must **never** require editing an existing system. If a system branches on `kind`, then adding a kind means editing the system, which is exactly the "changing one file breaks the game" failure this document exists to prevent. Registries invert it: the system calls `REGISTRY[def.kind](...)`, so a new kind is a new table entry and zero edits to the system.

**Mechanically checked?** Partially:

- **dependency-cruiser / eslint** cannot detect a `switch` semantically. eslint *can* flag the syntactic shapes: a `no-restricted-syntax` rule bans `SwitchStatement` and `switch` on a member expression whose property is `kind` or `type` **outside** the files listed as registry owners:

  ```js
  {
    files: ["src/sim/**/*.ts"],
    ignores: [
      "src/sim/**/registry.ts",
      "src/sim/upgrades/effect-handlers.ts",
      "src/sim/combat/targeting.ts",
      "src/sim/ai/behaviours/*.ts",   // behaviour modules may branch on their own private state
    ],
    rules: {
      "no-restricted-syntax": ["error", {
        selector: "SwitchStatement > MemberExpression[property.name='kind']",
        message: "NS-1: branch on kind only via a registry lookup (§9).",
      }],
    },
  }
  ```
- **the architecture test** asserts that the file that *defines* each key union (in `content/keys`) has exactly one consumer map (its registry) — i.e. that no second module imports the union for the purpose of exhaustive branching. This is a heuristic, not a proof.
- **review** is the final gate: `CODEOWNERS`/reviewer attention on any new `kind`/`type` comparison.

**Sanctioned exceptions** (the only places a discriminator branch is allowed):

| # | Exception | Why it is allowed |
|---|---|---|
| E1 | The **registry's own factory dispatch** (`BEHAVIOR_REGISTRY[key]`, `STATUS_EFFECT_REGISTRY[kind]`, `SIM_EFFECT_HANDLERS[kind]`, `ELITE_DEFS[...]`) | This *is* the indirection the rule demands; there is exactly one, and it is a table, not a chain. |
| E2 | **Exhaustive TS discriminated-union handling at a boundary** — a `switch` over a union that the compiler proves exhaustive (`assertNever` in the default) in a *boundary* module (e.g. `sim/snapshot/ui-projection.ts` projecting each entity kind to a DTO, or `content/schemas` narrowing a raw literal). | The switch is exhaustive and the compiler *fails the build* when a new member appears, so adding a kind forces a compile error at a single, known place rather than silent misbehaviour. This is additive-safe (the author is told exactly what to handle) and is permitted **only** where the union is closed and the module is the declaration's boundary. |
| E3 | **`content/keys`' own declaration modules** | The union and its registry map are defined together; that is their purpose. |
| E4 | **Presentation registries** (R14/R15) branching on `EventKind` to pick a cue/VFX | Inert with respect to the sim (R-2.12); a missing case is a cosmetic gap, not a gameplay divergence. Prefer a registry, but a presentation `switch` does not violate separability. |

**Not sanctioned** (the common mistakes): branching on `ability.slot`, on `enemy.archetype`, on `upgrade.category`, or on any def field outside a registry; `instanceof` checks in lieu of a kind key; a `default:` that silently no-ops instead of `assertNever` in an exhaustive boundary switch (that turns E2 into an E2-abuse).

---

## 10. State ownership

Every important piece of mutable state has exactly one writer. This is where cross-layer bugs die: a piece of state with two writers has no owner, and the second writer is always a bug waiting to happen.

| State | Single owner (writer) | Readers | Communication direction |
|---|---|---|---|
| **Sim run state** — the `World`: entity stores, component data, the run's RNG streams, the session/level-up/stage FSMs, `runTimeS`, spawn budget, boss state | `sim/**` (only the sim steps its own state) | `sim` reads/writes freely; **no other layer writes it** | **Commands down:** L6 `app/run` constructs it; input arrives as a latched `InputFrame`; the sim does everything else itself. Nothing outside `sim` mutates it. |
| **Render snapshot** (`RenderSnapshot`) | `sim/snapshot/render-snapshot.ts` writes; it is **read-only** to everyone else | `render/**` reads it; `ui/sim-bridge` reads the UI projection (not this) | **Snapshot up:** the sim publishes it; `render` consumes. `render` never writes back. |
| **UI projection** (`UiProjection`) | `sim/snapshot/ui-projection.ts` writes | `ui/sim-bridge` copies fields into Zustand; `ui/**` reads Zustand | **Snapshot up → projection:** sim → `ui/sim-bridge` → Zustand → React. The bridge sits at L5 so this write is *downward* into `ui/store` (LAY-1). |
| **UI / Zustand state** — selected run mode, menu panes, hover, modal open/closed, settings-in-view, tooltip | `ui/store` (the stores themselves) | `ui/**` components | UI state is written only by UI. The sim-bridge is the **only** non-UI writer, and it writes only projection-derived fields (HP, XP, offer list) — never menu/local state. |
| **Settings** (`camSensitivity`, `difficulty`, `reduceMotion`) | `services/settings` | `app/run` (reads at assembly), `render/camera`, `ui` | **Commands down:** settings are read once at run start; a change during a run applies at the next assembly or via an explicit command. |
| **Input** (`InputFrame`) | `services/input` latches the frame | `sim` reads it via the latched seam (R-18.2); nothing else | **Command down:** input → sim, one direction, latched so a frame is never half-read. |
| **Durable save state** — profile, Essence, unlocks, meta tiers, statistics, settings | `services/save/save-service.ts` — **the only IndexedDB writer** (R-18.8) | `ui/hub`, `ui/sim-bridge` read via the service's sync API | **Transaction up:** a run ends → `RunResult` → `settleRun` → one write. No other module opens IndexedDB. |
| **Audio playback state** | `services/audio` | `render/audio` submits cues | **Command down:** render submits cues; audio owns its own playhead state. |
| **Asset cache** | `services/assets` | `render`, `app/run` | Lazy-load on demand; the cache is a pure memo, no gameplay effect. |
| **Interpolation buffers** | `render/snapshot` | `render/**` | Written only by the render interpolation from snapshots (presentation-only, R-2.12). |

**Direction summary.** Flow downward is **commands** (construct, latch input, submit cues, start/stop). Flow upward is **events and snapshots** (lane S: the sim emits per-tick events and publishes the two projections; the sim-bridge pushes the projection into Zustand; the settle path pushes a `RunResult` into the save service). **No layer ever reaches *up* to read or mutate the layer above it**, and no layer above `sim` ever mutates sim state — that is IR-12, and this table is its enforcement in the small.

**The bus has two producer lanes, and this map states both.** `02` §8.1.1 owns the definition; the module-map consequences are IR-4a. Lane membership is a property of the event, fixed in the frozen catalogue (`02` §8.2), not a choice a caller makes:

| | Lane S — simulation facts | Lane D — durable-outcome facts |
|---|---|---|
| Producer | L2 `sim` systems, during the fixed tick | **exactly one** L3 producer: `services/save` (`SaveService`), the only IndexedDB writer |
| Route to a consumer | through `sim/index`'s read-only surface (IR-4) | **directly from `services/save`** — no sim module is in the path |
| Buffer | the double-buffered per-tick buffer | emitted on commit completion; **no per-tick buffer** |
| `tick` field | required | **absent** — there is no tick to correlate it with |
| May be subscribed to by | L3, L4, L5 | L4 `render`, L5 `ui`, L6 `app` |
| **Must never be subscribed to by** | — | **L1 `content` and L2 `sim`** (IR-4a) |
| In the state hash | never | never |

Lane D carries exactly three events — `RunResultCommitted`, `MetaUpgradePurchased`, `CreatureUnlocked` — and the sim is deliberately *not* a consumer of its own durable outcomes: a sim decision that depended on a save outcome would make the simulation depend on a wall-clock write and break the replay contract (`02` §8.1.1; R-16.3, R-16.5). The sim learns of a run's end from `RunEnded` (lane S) and reads committed Essence from the UI projection, never from a lane-D event. **A second L3 emitter is a catalogue change (`02` §8.1.1/§8.2 + a line here), not a local choice** — an unlisted emitter would be a free-form global bus by the back door.

---

## 11. Interface-first contracts

These are the cross-layer interfaces every implementation must honour. They live in **L0 `core/contracts`** (and the read-only snapshot/event types in `core/events`) — they are **the only types that cross a layer boundary**. No module may define a competing shape for any of these; a caller that needs one of these behaviours imports the `core/contracts` type, not a concrete class.

```ts
// ─────────────────────────────────────────────────────────── core/contracts

/** The unit the scheduler runs. Every system implements this. */
export interface System {
  readonly id: SystemId;                 // stable, PascalCase string
  readonly orderKey: number;             // sort key within its phase
  readonly phaseMask: SessionPhaseMask;  // which session phases tick it
  run(ctx: SystemContext): void;
}

/** What a system receives each tick (structural injection — no globals). */
export interface SystemContext {
  readonly world: World;                 // sim-internal; not exported past sim/index
  readonly content: ContentReader;
  readonly events: EventSink;            // write-only outbound
  readonly input: Readonly<InputFrame>;  // latched command
  readonly dtTicks: number;              // always FIXED (R-16.2)
  readonly clock: Readonly<SimClock>;
}

/** A behaviour factory: how an ability instance produces its effect. */
export interface BehaviorFactory {
  readonly key: BehaviorKey;
  spawn(ctx: AbilityContext, instance: AbilityInstance): void;
  tick?(ctx: AbilityContext, instance: AbilityInstance): void;
}

/** A status-effect factory. */
export interface EffectFactory {
  readonly kind: EffectKind;
  readonly stackPolicy: "refresh" | "stack" | "ignore";
  apply(ctx: CombatContext, target: EntityHandle, inst: StatusInstance): void;
  onTick?(ctx: CombatContext, target: EntityHandle, inst: StatusInstance): void;
  onExpire?(ctx: CombatContext, target: EntityHandle, inst: StatusInstance): void;
}

/**
 * Write-only event bus, **lane S**. Sim holds this; consumers never write to sim through it.
 * Lane D does not use this sink: it is emitted by `services/save` on commit completion (IR-4a).
 */
export interface EventSink {
  emit<K extends EventKind>(kind: K, payload: GameEvent<K>): void;
}

/**
 * Read-only event stream. Render/audio/UI hold this.
 *
 * Two producers feed consumers through this type, and a consumer's *layer* decides which
 * lane it may take (IR-4a). Lane S reaches a consumer through `sim/index` (IR-4). Lane D
 * reaches L4/L5/L6 **directly from `services/save`** — no sim module is in that path — and
 * is never available to L1 `content` or L2 `sim`. A lane-D event carries no `tick`.
 */
export interface EventSource {
  drain(): ReadonlyArray<GameEvent<EventKind>>;   // consumed once per frame
}

/** Read-only view of the run for the renderer. Double-buffered; never mutated by readers. */
export interface SnapshotReader {
  readonly frame: Readonly<RenderSnapshot>;
  readonly alpha: number;                // interpolation factor in [0,1)
}

/** Read-only, throttled view for the UI. A plain data shape — no sim types leak. */
export interface UiProjectionReader {
  readonly state: Readonly<UiProjection>;
}

/** Read-only content access; the engine never writes content. */
export interface ContentReader {
  ability(id: AbilityDefId): Readonly<AbilityDef>;
  enemy(id: EnemyDefId): Readonly<EnemyDef>;
  upgrade(id: UpgradeDefId): Readonly<UpgradeDef>;
  region(id: RegionId): Readonly<RegionDef>;
  readonly version: string;              // CONTENT_VERSION (R-16.6)
}

/** The save boundary: the sim sees only this, never IndexedDB, never React. */
export interface SaveBoundary {
  loadProfile(): Promise<Profile | null>;
  saveProfile(p: Profile): Promise<void>;         // called ONLY by services/save
  settleRun(result: RunResult): Promise<SettleResult>;
}
```

**Hard rules for these types:**

1. **Location:** they live in `core/contracts` (or `core/events` for event payloads). If an interface here needs a concrete type that lives in a higher layer, the design is wrong — hoist the *type* down to `core` or split the interface.
2. **`World` is not a cross-layer type.** `SystemContext.world` is `World`, but `World` is **not** exported from `sim/index` to render/ui — only `sim/snapshot`'s read-only `RenderSnapshot`/`UiProjection` cross the boundary (IR-4, IR-5). `World` crosses from `sim` only to other `sim` modules.
3. **No implementation may add a field to a cross-layer interface out of band.** Widening `SnapshotReader` is a change to this document's contract and to `02-simulation.md`, reviewed as such.
4. **Directions are in the type.** `EventSink` has only `emit`; `EventSource` has only `drain`; `SnapshotReader` is all `readonly`. The type system, not convention, prevents a reader from writing.
5. **The contracts are the seam at which fakes are injected.** A test fakes `ContentReader`, `EventSink`, and `SaveBoundary` — never a concrete system.

---

## 12. Testability as a structural property

Separability is not only about not breaking things; it is about being able to *prove* nothing is broken, cheaply. The layer model makes the sim testable headlessly by construction.

**Why the sim is headless-testable.**

- `sim` imports only `core` + `content` (IR-2). It cannot reach `three`, `react`, `document`, `window`, or a real clock. So there is nothing to mock: a test constructs a `World`, injects a fake `ContentReader` (or the real `content/registry`), injects a `SimLoop`-free tick, and calls `stepSimulation`.
- Time is a **tick count**, not wall-clock (R-16.2). A test advances N ticks deterministically; there is no `await`, no fake timers, no flakiness.
- RNG is the 5 seeded streams (R-16.1); a test seeds them and gets identical output every run.
- Rapier is injected (`sim/physics/bridge.ts` takes the module as a parameter), so a physics-free test passes a stub bridge or none.
- The session FSM exposes phase masks, so a test can drive the run from `BOOTSTRAP` to `RUN_RESULTS` in pure ticks.

**The canonical test harness (a structural seam for tests only):**

```ts
// src/sim/testing/harness.ts  — PART OF THE sim MODULE, used by sim tests
export function makeTestRun(opts?: {
  seed?: number;
  content?: ContentReader;        // defaults to the real content/registry
  deps?: Partial<SimDeps>;        // fake clock/input/events; no browser needed
}): { world: World; step(n?: number): void; events: GameEvent[]; snapshot(): RenderSnapshot };
```

`sim/testing/harness.ts` is exported from `sim/index` **for tests only**; it is exempt from the layer rules (it may construct anything within sim) but lives inside sim, so it never lets a test reach into render/ui.

**Seams that exist purely for tests** (declare them; do not accidentally couple to them):

| Seam | Purpose | Owner |
|---|---|---|
| `SimDeps` injection | Swap clock, input source, event sink, physics module, content reader | `sim/bootstrap.ts` |
| `sim/testing/harness.ts` | One-line world + fake-content + step loop | `sim` |
| Deterministic seed parameter on `createSim` | Reproducible runs and golden hashes (R-16.5) | `sim/bootstrap.ts` |
| `hashState` | Assert two runs are identical / a run matches a golden hash | `sim/hash` |
| Fixture `UiProjection` / `RenderSnapshot` builders | Test `ui/**` and `render/**` with no sim | `sim/snapshot` (builders); consumed by `ui`/`render` tests |
| `SaveBoundary` fake | Test the settle path with no IndexedDB | `core/contracts` |

**The rule that makes it hold:**

> **T-1:** no test for `sim/**` or `content/**` logic may require a WebGL context, a DOM, a browser, a real timer, or a network. Such a test may exist only for `render/**` or `ui/**`, and even there the *sim-side* logic it touches must already have a headless test.

Consequently the test pyramid is: many headless `sim`/`content` unit tests (fast, deterministic, no environment), a smaller set of `ui` component tests against fixture projections, and a handful of Playwright end-to-end tests that exist to prove the *wiring* in `app/run` — not to test gameplay rules, which are already covered headlessly. If a gameplay rule can only be tested in Playwright, a seam is missing.

---

## 13. Traceability

Each in-scope R-ID (the architectural rules this document implements, plus the determinism rules and the caps that modules must enforce) mapped to the section that implements it and the module that owns it. Rulebook numbers are never restated here; this table only says *where in this document the rule lands and who owns it.*

| R-ID | Rule's subject | Section here | Owning module |
|---|---|---|---|
| R-1.1 | Fixed timestep / tick base | §2 (layer model), §12 | `core/time` |
| R-1.2 | Deterministic simulation core | §1, §5 (IR-2), §6 | `sim/**` (all) |
| R-1.11 / R-1.13 | Run result payload & integrity | §3.2, §10 | `sim/progression/run-result` |
| R-1.14 | Run session FSM | §3.2, §3.3 (C2), §10 | `sim/session/session-fsm` |
| R-1.15 | Run timer | §3.2, §3.3 (C3) | `sim/systems/run-timer` |
| R-2.9 | Rapier for player + environment only, injected | §3.2, §3.4, §5 (IR-10) | `sim/physics/bridge` |
| R-2.10 | Spatial hash | §3.2, §3.3 (C5) | `sim/spatial/spatial-hash` |
| R-2.12 | Render interpolation is presentation, never truth | §2.1 (L4), §3.2, §5 (IR-4), §10 | `render/**`, `render/snapshot`, `sim/snapshot/*` |
| R-5.5 | Ability fire order | §3.2 | `sim/abilities/fire-order` |
| R-9.8 | Level-up state machine | §3.2, §3.3 (C18) | `sim/progression/level-up` |
| R-10.5 / R-10.7 / R-10.12 | Offer draw, apply, evolutions | §3.2, §7.4, §7.5 | `sim/upgrades/*` |
| R-11.14 | Enemy concurrency cap | §8 (R12), §13 cap list | `sim/spawn/caps` |
| R-11.18 | Elite promotion | §3.2, §7.3 | `sim/spawn/elite-promotion` |
| R-12.2 | Boss FSM | §3.2 | `sim/boss/boss-fsm` |
| R-13.5 | Region transition | §3.2, §7.7 | `sim/stage/transition` |
| R-14.1 | Frame loop / accumulator | §2.1 (L3), §6 | `services/clock/sim-loop` |
| R-14.6 | Input latching | §5 (IR-12), §10 | `services/input` |
| R-14.12 | Headless sim testability | §12 | `sim/**`, `sim/testing/harness` |
| R-15.4 | Run settle transaction | §10, §7.9 | `services/save/settle` |
| R-15.9 | Derived-stat recompute | §3.2, §3.3 (C1) | `sim/combat/stats` + `sim/progression/derived-stats` |
| R-16.1 | Seeded RNG streams | §3.2, §5 (IR-9), §12 | `core/rng` |
| R-16.2 | Fixed-dt only | §11 (`dtTicks`), §12 | `core/time`, `sim/**` |
| R-16.3 | No wall-clock / unordered iteration in sim | §5 (IR-9), §6.2 | `sim/**`, `content/**` |
| R-16.5 | State hash for replay verification | §3.2, §12 | `sim/hash/state-hash` |
| R-16.5 (physics artifact constraint) | The physics artifact is provenance-bearing for the hash — the sanctioned name is the determinism-bearing package, not the plain one | §5 (IR-10), §6.1 | `sim/physics/bridge` (injected) |
| R-16.6 | Content version participates in hashing | §11 (`ContentReader.version`) | `content/registry` |
| R-16.7 | Entity handle packing + generation | §3.2 | `core/ecs`, `sim/ecs/entity` |
| R-18.4 | Pool / object caps | §8 (R12), §13 cap list | `sim/ecs/pools`, `sim/spawn/caps` |
| R-18.8 | Single IndexedDB writer | §5 (IR-3), §10 | `services/save/save-service` |
| R-18.17 | Bounded tick cost / iteration caps | §9, §13 cap list | `sim/**` (all systems) |

**Caps modules must enforce** (the cap-bearing rules, enforced at module level): enemy concurrency and pool caps (R-11.14, R-18.4) in `sim/spawn/caps` + `sim/ecs/pools`; per-tick iteration/queue bounds (R-18.17) across `sim/combat/*` and `sim/systems/*`; boss-add caps (R-12.12) in `sim/boss/boss-summons`; offer/candidate caps in `sim/upgrades/offer-generator`.

> **Resolved — the `R-2.13` citations were a typo, and the ID is not a missing rule.** This document previously cited `R-2.13` three times (the `render/snapshot` row in §3.2, the interpolation-buffer row in §10, and a second traceability row here). `01-core-rules.md` §2 defines **R-2.1–R-2.12 and nothing else**, and **R-2.12 — "Render interpolation"** already governs exactly the claim each citation made: *"Interpolation is a render-only concern and never writes sim state."* There is no orphaned subject needing a new rule, so this is a **citation typo, not a rulebook gap**: all three now cite **R-2.12**, and the duplicate traceability row was deleted rather than repointed, because two rows mapping one subject to one module is itself the defect. No rule was added to `01`, and nothing here is escalated.

---

## 14. What this document does not own

This document owns **module decomposition, layer boundaries, import rules, registry locations, state ownership, and cross-layer contracts.** It does **not** own:

- **Any module's internal behaviour.** The damage pipeline's stages, the FSM transition tables, the offer algorithm, the spawn director's math — all specified in their own docs (`03`–`07`) and, where cross-cutting, in `02-simulation.md`. This document says *where* those live and *who may import them*, never *what they compute*.
- **Content schemas.** The record shapes (`AbilityDef`, `EnemyDef`, …) belong to `11-content-schemas.md`. This document names the modules that hold them and the `content/keys` vocabulary, not the fields.
- **The save format and migrations.** `12-save.md` owns the durable schema; this document only asserts that `services/save/save-service.ts` is its single writer.
- **Performance budgets.** `13-performance.md` owns the numbers; this document owns the *caps as modules* and the separation that keeps budgets enforceable.
- **The test plan.** `14-testing.md` owns test strategy; this document owns the *structural* testability seams (§12) and rule T-1.
- **The rulebook's numbers.** Every `R-*` is cited; its content lives in `01-core-rules.md`. Where this document and the rulebook disagree, the rulebook wins and this document is corrected.
- **Rule IDs.** This document introduces none. Its local IDs (`IR-*`, `IA-*`, `NS-*`, `T-1`, `R1–R17`, `C1–C18`, `E1–E4`) are internal to this document and to the architecture test; they are not rulebook rules.

---

## 15. Deferred (needs a decision)

| # | Open question | Why it matters | Leaning |
|---|---|---|---|
| D1 | **Replay recording format** (`sim/replay/`) — deferred in C4 as out of MVP scope. The hash seam (`sim/hash/state-hash`) exists; the *recorder/player* module does not. | Replay/ghost features need input-log recording and a stable content version; the hash is the prerequisite and is in place. | Add `sim/replay/` post-MVP; it imports only `sim/index` + `core`. |
| D2 | **Exact `internal/` usage policy** — when a module *must* use an `internal/` subtree vs. simply not exporting. Currently "sparingly, preferred not to." | Determines whether the `no-internal-subtree` dependency-cruiser rule is ever exercised. | Keep as is; revisit if any module accumulates > ~15 internal helpers. |
| D3 | **Whether `content` should be one directory or per-family packages** as content grows past ~200 records. | Affects import fan-out and the no-deep-import rule's ergonomics. | Keep single `content/` for MVP; split only if the bundle size (`13`) demands it. |
| D4 | **Event bus transport**: an array-drain buffer vs. a typed emitter. `02-simulation.md` sketches the drain model. | Determines whether `EventSource.drain()` returns a reused buffer (zero-alloc) or a fresh array. | Drain-with-reused-buffer, pending `13`'s allocation budget. |
| D5 | **`app/run` splitting** — one assembly file vs. a small directory of per-concern wiring (`wire-sim.ts`, `wire-render.ts`). | A single `startRun` is simplest now; it may grow. | Start single-file; split only when it exceeds ~200 lines. |
| D6 | **Co-op / multi-run seams.** MVP is single-run, single-player. | The layering already isolates a second player to `sim` components; the projection/save shapes would need a second slot. | Note the seam (`ui/store` keys by player id; `World` holds a player *set*); do not build it. |
| D7 | **Accounts / cloud saves.** Out of MVP (init §20). | `SaveBoundary` is the seam: a remote implementation could satisfy it later without any module change. | Leave `SaveBoundary` local-only; no code for remote. |
| D8 | **`ui` importing `sim` types via a codegen'd projection DTO** vs. hand-written — currently hand-written in `sim/snapshot/ui-projection.ts`. | If the projection grows, drift between sim and UI is possible. | Keep hand-written; consider generating the DTO from the sim type if it exceeds ~40 fields. |
---

## 16. The multiplayer seam — invariants that must remain true

### 16.1 Scope: this section documents seams; it builds nothing

**This section designs no multiplayer.** There is no netcode here, no server, no transport, no
authority model, no rollback, no reconciliation, no desync recovery, no matchmaking, no lobby,
no player-slot UI, and no placeholder module for any of them. No module path, file path, type,
interface or rule ID is introduced by this section. If a reader can mistake this for a
multiplayer design, this section is wrong and should be corrected, not implemented.

What it does instead is one thing: it records the **seams** — the specific structural properties
current single-player design already has — that would have to still be true on the day co-op is
attempted, and the specific decisions that would have to change. The owner's instruction is *"design
this game to be ready to be upgraded to a multi-player realtime game"*, and the posture chosen was
*seam-preservation*: document the invariants, keep the cheap ones true, and build nothing. That is
the whole deliverable.

Two binding constraints frame it, and both are quoted rather than paraphrased.

**`AGENTS.md` §5** — *"The MVP scope in the init brief is the ceiling. Do not add capabilities
nobody asked for"*; *"Do not create placeholder modules for the future. Build files when a phase
needs them"*; *"No fake functionality."* A netcode seam module with no netcode behind it is a
placeholder module and is a defect under this rule.

**`01-core-rules.md` R-1.3** — *"`RUN_MODE_CHALLENGE` and co-op are declared out of MVP; no rules
in this document may require them."* This section therefore adds no rule to the rulebook and
requires nothing of any existing rule. It cites `R-*` IDs; it introduces none. Where a seam has no
rule behind it, that is recorded as a **rulebook gap** to be raised with `01`'s owner — never
filled in here.

The consumer-facing consequences of the same constraint are already on record and are unchanged:
`15-roadmap.md` §Non-goals (*"Challenge Mode. Co-op. All are out of MVP (`01` R-1.3)"*), and
`14-testing.md`'s taxonomy row (*"Network / server / accounts / co-op | Out of MVP … N/A — no such
feature is designed or built"*). This section does not amend either. It makes the seam those
documents leave implicit **explicit and auditable**, so that a future milestone cannot break
co-op-readiness by accident and silently.

**Why this belongs in `10`.** Seams are structural properties of the module map and the state
model — exactly this document's subject matter per §14. Nothing here is a balance number, an
algorithm, or a behaviour, which is why nothing here belongs in `01`–`09`.

### 16.2 The invariant table

Each row is a property the current design has (or was believed to have — see §16.3), the place it
lives today, what a realtime co-op upgrade would have to change, and what the MVP must do about it
*now*. **Cost class** is the load-bearing column: *cheap-now* means a decision that is nearly free
to honour today and expensive to retrofit, so it is worth protecting; *expensive-later* means the
cost is unavoidable whenever co-op is attempted and **nothing done today avoids it**, so building
anything for it now would be pure scope addition.

| # | Invariant | Where it lives today | What co-op would have to change | Cost class | Must MVP change anything? |
|---|---|---|---|---|---|
| S1 | **Player multiplicity in `World`** — the sim has exactly one player entity, and *no* field anywhere is a player-*indexed* lane | `02` §4.4 declares `Player` a component store: *"Exactly one live instance but hot every tick"* (`02-simulation.md:235`). `02` §2.2's `World` field table (`02-simulation.md:78–90`) lists `stores`, `handles`, `rng`, `input`, `run` — **and no `player` field and no player handle** | `World` would need a player *set* plus an index into it; `RunState` (`02:81`) is per-run, not per-player; every per-player FSM (`R-1.14` session phase, `LEVEL_UP`) would need per-player instances or a serialized turn | **expensive-later** | **No.** But the seam claim in §15 D6 is **false today** — see §16.3 A1 |
| S2 | **Input multiplicity** — `InputFrame` carries no player id, and the producing service latches exactly one frame per rendered frame | `01` R-14.6 (`01-core-rules.md:689`): *"Each render frame the input service produces exactly one `InputFrame`"*; the type (`01-core-rules.md:692`, `02-simulation.md:161–168`) has `move`/`aimYaw`/`aimPitch`/`buttons`/`pressed`/`seq` and **no owner field**; `10` §3.2 sites the producer at `services/input` (`10` §3.2's `services/input` row) | One frame per player per tick; `World.input` (`02:88`, *"the latched frame for this frame's ticks"*) becomes a per-player latch; `seq` gains a player dimension or a peer origin; `pressed` edge-clearing (R-18.2) becomes per-player | **cheap-now** (one field's absence is currently *load-bearing* and documented as such — keep it that way) | **No.** R-14.8's contract stays one sequence, one hash |
| S3 | **State-hash scope** — one global hash over the whole world, not a per-player subtree | `01` R-16.5 (`01-core-rules.md:786`) hashes *"the tick counter; every component store in ascending entity-index order; the run state enum; the player level and XP; and the four gameplay RNG stream states"* — one flat sequence; `02` §7.4 (`02-simulation.md:394–397`) gives the exact order | Rollback needs per-player *and* shared partitions with a defined merge; `STREAM_*` states are global today; `runTimeS` and wave FSMs are shared, XP and level are per-player | **expensive-later** | **No.** Preserve the *ordering discipline* (R-2.11/R-16.4); do not partition the hash |
| S4 | **RNG stream separation** — four gameplay streams, each with exactly one consumer *class* | `01` R-16.1/R-16.2 (`01-core-rules.md:769`); `02` §7.1 (`02-simulation.md:369–377`) names the consumers of indices 0–3 | If two players' actions draw from one stream, draw *count* depends on both players' activity — R-16.2's stated failure mode. Per-player streams (4×N) would be required, and the stream count is a rulebook constant | **expensive-later** | **No.** The one-consumer-class rule already gives the property that matters; do not multiply streams now |
| S5 | **Entity/handle ownership** — a handle identifies an entity, not its owner | `01` R-16.7 (`01-core-rules.md:795`): handles are `{index: uint32, generation: uint16}`, *"allocation is per-world monotonic with a free-list"* — **allocation and ownership are orthogonal**; `02` §4.1 (`02-simulation.md:183–189`) | Ownership must be *derivable* per entity from a component (e.g. `Summon.ownerHandle`, `AbilityInstance.ownerHandle`) or added as an explicit lane; today ownership is inferred ad hoc from three different stores | **cheap-now** (keep owner references as `EntityHandle` in existing components) | **No.** Note that no `ownerPlayer` lane exists and none is added |
| S6 | **Ownership of player-scoped state** — XP, damage attribution, camera, lock-on and session phase are all **unqualified singulars** | `UiState` (`02-simulation.md:645–646`) has *"`phase: SessionPhase; // R-1.14`"* and *"`level: u16; xp: f64`"* — no player dimension; `RenderSnapshot.player` is singular (`02-simulation.md:627`); `lockOnHandle` sits *"beside `player` — a single field"* (`02-simulation.md:637`); R-1.14 (`01-core-rules.md:60`) is **one** session FSM | Each becomes a per-player lane or a per-player array; the camera question is the hard one — `RenderSnapshot` declares `camera?: never` (`02:624`) because render owns the camera, so N players means N viewports and a split-screen/spectator decision the current projection has no shape for | **expensive-later** | **No.** Do not add a player dimension to snapshot or projection |
| S7 | **Content and save shape** — one local profile under one fixed key; the durable schema is single-player | `12` §3.2 keys `profile`/`profile_backup`/`settings`/`settings_backup` all under the fixed string `"local"` (the table now holds seven stores; the two `characters*` stores are D8-keyed); `12` §3.2: *"MVP is a **single local profile** … an account-scoped key is the future-sync seam (§12) and is **not** built."* `10` §15 D7 names `SaveBoundary` as the seam | Profile records, statistics (`R-15.1`) and unlock state (`R-15.7`) become per-account or per-party; run results need a co-op outcome shape; `SaveService` remains the single writer | **cheap-now** (the discipline that keeps this cheap is *single writer behind `SaveBoundary`*, which already holds) | **No.** D7 stands unchanged; `SaveBoundary` stays local-only |
| S8 | **Time and step model** — fixed `1/60 s`, integer tick counter, accumulator clamped to `MAX_SUB_STEPS`, and **the clock is injected** | `01` R-1.1/R-14.2; the clamp lives at `01-core-rules.md:659` (*"clamped to `MAX_SUB_STEPS`"*) and `02-simulation.md:113–122`; `02` §2.3 injects the clock explicitly: *"The tick source must be advanceable by hand in tests (R-14.12)"* (`02-simulation.md:97`) | **This is the hardest seam and the one no MVP decision can make cheap.** A network tick source must decide authority, input delay, tick-vs-frame ownership, and what happens when a peer's input for tick *t* arrives after *t* ran — precisely the decisions `R-14.2`'s discard rule and R-14.8's one-sequence determinism leave undefined | **expensive-later** (and *unavoidably* so) | **No — explicitly.** The injected clock is the seam; **do not** add a network tick source, prediction, or a speculative input buffer |

The last column is the point of the whole table. **Seven of the eight rows require nothing of the
MVP**; the eighth (S8) is the one to get right precisely *by not touching it*. Every "no" here is
the posture the owner chose: change only what is cheap now, and the cheap things are all
*documentation and discipline*, not code.

### 16.3 The audit — which seams are real today, and which are only believed

An invariant you *think* you have but do not is worse than one you know is missing, because the
first is load-bearing in nobody's mind. This subsection is the section's real value: it checks each
row of §16.2 against the text as written, and records the verdict. Every claim below is a quote
from a file at a stated line.

**Verdict summary.**

| Seam | Verdict |
|---|---|
| S1 player multiplicity | **CLAIM FALSE** — `World` holds *neither* a player set *nor* a player. See A1. |
| S2 input multiplicity | **HOLDS, and is load-bearing.** No player id is present anywhere in the chain. See A2. |
| S3 state-hash scope | **HOLDS** as a single global hash. One global partition is the current truth. See A3. |
| S4 RNG stream separation | **HOLDS**, and is protected by a *rule*, not a convention. See A4. |
| S5 entity/handle ownership | **PARTIALLY HOLDS** — ownership is *expressible* but not uniform. See A5. |
| S6 player-scoped state | **HOLDS as singular** — every field is unqualified. Correct today, and deliberately so. See A6. |
| S7 content and save shape | **HOLDS** — one fixed key, one single-writer service. See A7. |
| S8 time and step model | **HOLDS**, clock injected; the continuation is undefined by design. See A8. |

**A1 — Does `World` hold a player *set*, as §15 D6 claims? No. It holds neither a set nor a player.**

D6 (`10` §15 D6) states, as its leaning:

> *"Note the seam (`ui/store` keys by player id; `World` holds a player *set*); do not build it."*

*(Corrected 2026-10-30: this reference and the S7-row reference to `10-modules.md:1424` were both
self-citations **by line number inside this same file** — the most fragile form that exists, because
*any* edit above the target breaks it, not just an edit to the cited section. `10:1423` was the
section rule `---` and `10:1424` was a blank line; the rows they meant are `10` §15 D6 and D7. Both
now cite by `§`+ID as `07` §3a requires. This is exactly the failure the rule predicts: the
citations pointed at nothing, and no reader moving through §15 could tell.)*

Both halves of that parenthetical are **not supported by the current text**, and this is the audit's
principal finding.

*First half — `World` holds a player set.* It does not. `02` §2.2 declares the complete contents of
`World` as a closed table (`02-simulation.md:76`): *"The `World` is a plain data aggregate. It
holds:"* — followed by eleven rows (`02-simulation.md:80–90`): `tick`, `run`, `stores`, `handles`,
`rng`, `spatialHash`, `pools`, `budget`, `input`, `queues`, `contentVersion`. **There is no
`player` row and no player-set row.** The player is not a `World` field at all; it is a row in the
`Player` component store (`02-simulation.md:82`'s `stores`, resolved by `02-simulation.md:235`:

> *"| `Player` (controllerState, dashState, coyote, buffer) | **SoA** | Exactly one live instance but hot every tick; a fixed row keeps hot fields contiguous with `Transform`. |"*)

So the precise reality is: the player is **one entity among the entities**, identified by a handle
that `World` does not store. `World` has *no player handle* to iterate, and *no set* to extend. A
`grep` for `playerHandle` across `02-simulation.md` returns **no matches** — the identifier does not
exist in the document. `World` does not hold a player set; it does not hold a player.

*Second half — `ui/store` keys by player id.* It does not. `10` §3.2's module table declares
`ui/store` as *"Zustand UI stores (UI-only state)"* with public exports `useUiStore`, selectors
(`10` §3.2's `ui/store` row) — a single store, with no player-keyed shape stated. The store's consumer,
`ui/sim-bridge`, is described as pushing *the* projection into *the* store
(`10` §3.2's `ui/sim-bridge` row) — singular, one projection, one write per publish. Nothing in `10` or `02`
declares a player-keyed store, a per-player slice, or a store factory.

**Consequence, stated plainly because it matters.** D6's leaning sentence is not a description of
existing structure; it is an *aspiration* phrased as a parenthetical. That is a documentation
defect with a specific failure mode: a future milestone author reading D6 would believe two seams
exist that do not, and would design a second player on top of a `World` that has nowhere to put it
and a store that has no key to use. **This section supersedes that parenthetical.** The correct
statement of the seam is the one in §16.2: what `World` gives a future co-op upgrade is *not* a
player set but a set of **component stores and a handle allocator that are already multiplicity-
agnostic** — `stores` is a table of stores (`02:82`), `handles` is a free-list allocator
(`02:83`, R-16.7), and `Player` is a store whose declared "exactly one live instance"
(`02-simulation.md:235`) is a **capacity fact, not a structural limit**. Adding a second player
row to a store that already exists is genuinely cheap; it is *not* because `World` anticipated it.

D6's "do not build it" conclusion is correct and is unchanged. Only its factual premise is
corrected, and the correction is recorded here rather than by editing §15's table in place — the
same tombstone pattern `14-testing.md`'s Deferred item 12 uses, so that a citation to D6 still
resolves and this section is the authority on the seam's true state.

**A2 — Input multiplicity: HOLDS. No player id exists anywhere in the input chain, and that is deliberate.**

The chain is `services/input` → latched `InputFrame` → `sim`, and it is single-track at every step:

- **Producer.** `10` §3.2's `services/input` row: *"| `services/input` | L3 | OS keyboard/pointer capture → latched `InputFrame` | `InputCapture`, `captureFrame` |"* — one capture, one frame.
- **Cadence.** R-14.6 (`01-core-rules.md:689`): *"Each render frame the input service produces exactly one `InputFrame`; the sim consumes the last latched frame for every tick it runs in that frame."*
- **Type.** `01-core-rules.md:692–701` and `02-simulation.md:161–168` give the full field list — `move`, `aimYaw`, `aimPitch`, `buttons`, `pressed`, `seq`. There is **no owner, player, peer or source field**, in either statement of the type. `02-simulation.md:158` is explicit that this is not an omission: *"Exactly as authored in R-14.6. Restated here as the interface the sim consumes (**no new fields**):"*
- **Storage.** `02-simulation.md:88`: *"| `input` | `InputFrame` | the latched frame for this frame's ticks (R-14.6) |"* — one latch in `World`.
- **Determinism.** R-14.8 (`01-core-rules.md:705`): *"Given the same `InputFrame` sequence and `runSeed`, the simulation produces the same state hash (R-16.5)."* **One sequence, one hash.**

The verdict is that this seam is **true and load-bearing**. It is worth naming *why* it is worth
protecting rather than "fixing" early: `seq` is described at `02-simulation.md:167` as *"u32
monotonic frame sequence, **for replay**"*, and R-14.8's contract is stated over *a* sequence in the
singular. Any MVP change that made input carry a player identity would have to restate R-14.6 and
R-14.8 — rules owned by `01`, not by this document. So the correct MVP action is precisely nothing,
and the correct instruction to a future milestone is *"if you add a field here, you are amending
R-14.6 and R-14.8, and you must say so."*

**A3 — State-hash scope: HOLDS as one global hash. The ordering discipline is the part worth keeping.**

R-16.5 (`01-core-rules.md:786`) specifies one flat hash over: *"the tick counter; every component
store in ascending entity-index order (only fields declared `=hashed`); the run state enum; the
player level and XP; and the four gameplay RNG stream states (indices 0–3)."* `02` §7.4 restates
the order as *"in this order"* (`02-simulation.md:394`). Two observations:

- It is **one partition**, not per-player. The phrase *"the player level and XP"* (`02-simulation.md`
  line 4 of the list; `01-core-rules.md:786`) is a **singular** — there is one player level in the
  hash because there is one player. Under co-op this becomes a per-player aggregate and the merge
  order becomes a live question.
- The property that *does* survive, and should be protected, is the ordering rule beneath it:
  R-2.11 (`01-core-rules.md:103`) *"All systems iterate entity stores in ascending entity-index
  order"* and R-16.4 (`01-core-rules.md:784`) *"All entity iteration is ascending entity-index order
  (R-2.11); spatial-hash candidate lists are sorted by index before use; weighted-table draws walk in
  ascending id order. Float accumulation order is fixed by these rules."* A hash that is
  **order-fixed** is the precondition for rolling back any subset of it later; a hash that depended
  on insertion order would not be. This seam holds and its foundation is stronger than it needs to
  be, which is exactly the situation to leave alone.

**A4 — RNG stream separation: HOLDS, and is enforced by rule rather than convention.**

`02` §7.1's table (`02-simulation.md:369–377`) declares four gameplay streams (`STREAM_SIM`,
`STREAM_COMBAT`, `STREAM_LOOT`, `STREAM_CHOICE`) plus `STREAM_COSMETIC`, and states the invariant
that matters here: *"Each stream has exactly one consumer class; **no two system classes share a
stream** (R-16.2)."* R-16.1 (`01-core-rules.md:769`) makes the streams *"independent PRNG instances
with their own state"*, advancing independently, seeded from `runSeed`.

The co-op relevance is that R-16.2's own stated rationale is a **coupling** failure that co-op would
reproduce at a larger scale. `02-simulation.md:371` (the `STREAM_SIM` row) gives it: *"Draw count
varies with the alive population and think staggering (R-11.7, R-11.15); sharing would couple spawn
reproducibility to AI population."* Substitute "player" for "AI population" and the co-op problem
is described exactly. So the invariant to protect is: **no stream may gain a second consumer class.**
Two players drawing from `STREAM_COMBAT` would make one player's crit rolls depend on the other's
ability count — the precise defect R-16.2 exists to forbid. Note the honest limit: this does *not*
make co-op RNG free, because a per-player partition would still need a stream count change, and
`RNG_STREAM_COUNT` is a rulebook constant (`01-core-rules.md:1026`). The seam is *"the rule that
would have to be extended already exists and is already enforced"* — not *"the work is done."*

**A5 — Entity/handle ownership: PARTIALLY HOLDS. Ownership is expressible, but not uniform, and no ownership lane exists.**

R-16.7 (`01-core-rules.md:795`): *"Handles are `{ index: uint32, generation: uint16 }`, packed;
allocation is per-world monotonic with a free-list, so the entity id sequence is reproducible
(charter §2.2)."* **Allocation and ownership are orthogonal** — the handle tells you *which entity*,
never *whose* it is. `02` §4.1 confirms the generation semantics for staleness
(`02-simulation.md:187–189`) and says nothing about ownership.

Ownership is nonetheless **recoverable**, because components already carry owner references as
handles: `AbilityInstance` has `ownerHandle` (`02-simulation.md:240`), `Summon` has `ownerHandle`
(`02-simulation.md:249`), and `AbilityInstance.ownerHandle` is listed among the fields excluded from
the hash precisely because it is *"immutable for the instance's life"* (`02-simulation.md` §7.4.1,
the `AbilityInstance` row). So the design already answers *"whose projectile is this?"* — through
the ability instance that spawned it.

What is **missing** is uniformity. There is no single answer to *"which player owns this entity?"*:
some entities reach their owner through `AbilityInstance.ownerHandle`, some through
`Summon.ownerHandle`, and the player entity itself is found only by convention (a `Player`-store
row, `02-simulation.md:235`) since `World` stores no player handle (A1). Under co-op, damage
attribution, XP routing and camera framing all need the *same* answer to that question. The seam is
therefore **real but partial**: the mechanism (handle-valued owner references, stable per R-16.7)
exists and is used; the *invariant* ("ownership is always derivable from a component, never from
entity index or allocation order") is only implicit. §16.4's disposition rule is what makes it
explicit, and no code changes today.

**A6 — Player-scoped state: HOLDS as singular, in every projection.**

Every player-scoped field in the read-side contracts is an unqualified singular:

- `RenderSnapshot.player` — *"`player: { handle, x, y, z, rotY, grounded };`"* (`02-simulation.md:627`). One row.
- `RenderSnapshot.camera` — *"`camera?: never;  // render owns the camera; sim never publishes one`"* (`02-simulation.md:625`). This is the sharpest co-op fact in the document: the snapshot deliberately carries **no** camera, because render owns one camera for one viewport. N players means N viewports, which is a *presentation* decision with no shape in the current contract.
- `RenderSnapshot.lockOnHandle` — *"sits beside `player` — a single field, deliberately **not** a lane of the packed `entities` block"* (`02-simulation.md:637`). One lock, one target, singular by construction.
- `UiState.phase` — *"`phase: SessionPhase;  // R-1.14`"* (`02-simulation.md:646`) and `UiState`'s *"`level: u16; xp: f64; xpToNext: f64;`"* (`02-simulation.md:648`). One session phase, one level, one XP bar.
- Session FSM — R-1.14 (`01-core-rules.md:60`) is *"The run session is a finite-state machine"* with states including a single `LEVEL_UP` and a single `PAUSED`. R-1.14 (`01-core-rules.md:72`): *"Transitions are the only way state changes."* One FSM means one pause: the level-up overlay (`R-9.8`) is a *global* stop, and co-op would have to decide whether one player's level-up halts the other.

Verdict: **HOLDS, and correctly singular today.** This is a seam in the sense that matters — the
singularity is *declared and typed*, so a future change that made it plural would be a visible type
change at a known line, not a silent behavioural drift.

**A7 — Content and save shape: HOLDS. One fixed key, one writer, one boundary.**

`12` §3.2's store table keys **seven** object stores — `profile`, `profile_backup`, `settings`,
`settings_backup`, `quarantine`, `characters`, `characters_backup`. The first four sit under the
fixed string `"local"`; the two `characters*` stores (D8, `12` §2.9) are keyed by **character
content id**; `quarantine` uses an auto-increment key. `12` §3.2 then states the scope: *"One fixed
string key `"local"` per store. MVP is a **single local profile** (no accounts, brief §20;
10-modules §15 D7); an account-scoped key is the future-sync seam (§12) and is **not** built."*

*(Corrected 2026-10-30 — this paragraph previously cited `12-save.md:178–181` and `12-save.md:184`
and claimed "all four records". Both line citations had rotted: `12:178–181` is *§2.9.1's D8-shape
table*, and `12:184` is that table's `runsCompleted` row, not the key-scheme sentence. The store
count was also stale — `12` gained D8 `characters` and `characters_backup` in the same session,
taking the table from four stores to seven. Per `07` §3a the citation now names `12` §3.2 by
section; the prose already named it, so only the dead parenthetical was dropped. The count was
re-measured by counting table rows in `12` §3.2.)*

The discipline that keeps this cheap is stated here and holds: `10` §14 fixes ownership — *"The save
format and migrations. `12-save.md` owns the durable schema; this document only asserts that
`services/save/save-service.ts` is its single writer."* One writer behind one interface
(`SaveBoundary`, `10` §11) is what makes a future account-scoped or party-scoped record a *new
implementation* rather than a scatter of edits. `12` §12 states the same conclusion from the
other side: *"The only concession to the future is that the code sits **behind `SaveBoundary`** …
nothing is added 'for later'."* §15 D7 stays exactly as written: local-only, no code for remote.

**A8 — Time and step model: HOLDS today; the continuation is undefined by design, and that is the honest state.**

Today's model: fixed `1/60 s` with an integer tick counter (R-1.1); an accumulator clamped to
`MAX_SUB_STEPS` — `01-core-rules.md:659`: *"The accumulator is clamped to `MAX_SUB_STEPS = 5` ticks
per frame"*, with *"Any frame delta beyond that is **discarded, never carried**"*; and the clamp
implemented at `02-simulation.md:113–122`. The clock is **injected**, and `02` §2.3 gives the reason
(`02-simulation.md:97`): *"The tick source must be advanceable by hand in tests (R-14.12); a global
`performance.now` is forbidden in sim (R-16.3)."* The accumulator deliberately lives *outside*
`World` — `02-simulation.md:109`: *"The accumulator lives in the driver (`SimLoop`, L3), not in
`World`, because it is a presentation-of-real-time concern, not sim state."*

**This is the hardest seam and the section says so plainly.** The injected clock is a genuine seam —
it is the reason a different tick source is *substitutable* at all. But it does not make the
continuation cheap, and nothing in the MVP can. A network tick source must answer questions the
current design leaves **undefined because single-player never asked them**:

1. **Authority** — who decides the outcome of tick *t*.
2. **Rollback window** — how far back a correction may reach, against S3's global hash.
3. **Input delay** — what `R-14.2`'s "discarded, never carried" rule means when the discarded thing is a *remote player's input* rather than a frame of local rendering debt. Note the rule's own justification (`02-simulation.md:137`): *"Discarding rather than banking is what prevents the spiral of death: the sim falls behind real time on a hitch and drops the debt instead of compounding it."* That reasoning is about a local hitch and does not transfer to a peer's late packet unchanged.
4. **Desync recovery** — what happens when S3's single hash disagrees, and who is authoritative.

Every one of those is a decision that **cannot be made well before the single-player sim exists and
is measured**, which is §16.5's argument. The MVP action is: keep the clock injected, keep the
accumulator out of `World`, and add nothing.

### 16.4 The disposition rule for future milestones

§16.2 and §16.3 are worth nothing unless a future change is obliged to consult them. This is that
obligation, stated as a rule for milestone authors. It binds *documentation and review*, not code,
and it introduces no `R-*` ID.

**The rule.** Any change that would make one of the §16.2 invariants false — S1 through S8 — must,
in the same change:

1. **Say so explicitly.** Name the invariant (`S1`–`S8`), name the file and line it breaks, and
   state the new behaviour. A change that breaks a seam silently is the defect this section exists
   to prevent; a change that breaks one loudly is a decision.
2. **Either preserve the invariant, or record the break as a deliberate owner decision.** There is
   no third option. "We needed it for this feature" is not a disposition; *"the owner accepted that
   `World` gains a player set, which makes S1 false, and here is the amendment"* is.
3. **Update this section in the same change.** If S1's verdict changes from CLAIM FALSE to HOLDS,
   §16.3's audit is edited in that change — not later, and not by a note elsewhere.

The authority for (3) is `AGENTS.md` §5, quoted exactly: ***"When a deliberate architectural decision
changes, update the design doc in the same change.** The docs are the contract; a code-only change
that contradicts them is a bug. The doc amendment belongs to the change that caused it."*

Two consequences a milestone author should expect:

- **Breaking a seam usually amends a document other than this one.** S2 is R-14.6 and R-14.8
  (`01`); S3 is R-16.5 (`01`); S4 is R-16.1/R-16.2 and the `RNG_STREAM_COUNT` constant (`01`); S7 is
  `12`'s schema and its fixed key. This document's rule can only *require* that the amendment
  happen and point at the owner — it cannot make the amendment itself, because per §14 none of those
  artifacts belong to `10`.
- **No new `R-*` ID may be minted to carry a seam.** Per `01`'s permanence rule, IDs are never
  reused or renumbered and new rules append to the end of their section; minting one is `01`'s
  owner's call, raised as a rulebook gap. See §16.5 for the gaps this audit surfaced.

**Explicitly out of scope for this rule.** It does not require any milestone to *implement* a seam,
to keep a dormant interface alive, or to write a test for a seam. There is nothing to test until
there is a second player; a test asserting a player set exists would be fake functionality
(`AGENTS.md` §5). The rule binds only the case where a change is already happening and would break
one of S1–S8 as a side effect.

### 16.5 Why not build it now

This subsection exists so that §16.1–§16.4 cannot be read as an argument for building netcode early.
They are an argument for **not** doing so, and the reason is specific rather than a matter of taste.

**Realtime multiplayer forces four decisions that cannot be made well before the single-player sim
exists and is measured.** They are the A8 list — authority, rollback window, input delay, desync
recovery — and each one is a *binding* choice: it constrains every system built on top of it. A
rollback window chosen before the tick budget is measured (`13-performance.md` owns that number)
would be chosen from a guess about how much state one tick touches. An authority model chosen before
the sim can run headless would be chosen without knowing what is worth replicating. These are not
decisions that improve with early commitment; they are decisions that get *cheaper to make correctly*
the more measured single-player reality exists to make them against.

**Guessed netcode is worse than absent netcode, because it constrains everything built on it.**
Absent netcode costs exactly one thing: the future co-op work itself. Guessed netcode costs that
work *plus* everything designed around a guess that turns out wrong — an input path shaped for a
prediction scheme that the measured sim does not need, a snapshot partitioned for a rollback model
that the hash's real cost profile rejects, a save shape widened for a party that never materialises.
`AGENTS.md` §5's *"Do not create placeholder modules for the future. Build files when a phase needs
them"* is the same judgement stated as a rule, and its companion — *"The MVP scope in the init brief
is the ceiling. Do not add capabilities nobody asked for"* — is why the correct output of this task
is a table of invariants rather than a single line of netcode.

**And netcode cannot be evidenced without a server.** `AGENTS.md` §6 requires *"Evidence over
claims. Run it. Run the tests. Show the output"* and rules that *"Never fabricate output"* applies.
A multiplayer claim without a second machine and a transport is unfalsifiable here — there is no
test that can distinguish working netcode from plausible netcode without a peer to run against. §6's
own escalation path names the honest alternative: *"A phase that cannot produce that in a headless
session is 'complete-sim / unverified-render': state it in those words and leave it to the owner to
accept — never call it done."* Co-op is that situation in a stronger form: it cannot even reach
"complete-sim", because the sim it would be complete against does not exist. Building it now would
produce a claim this repo's rules forbid it from making. This is a concrete, rule-grounded reason —
not "it seems early."

**What the MVP does instead** is exactly §16.2's last column: keep the eight invariants true, break
none of them, and build nothing for the day they stop being true. On that day, this section is the
starting checklist and §16.4 is the process.

### 16.6 Gaps surfaced by this audit, for escalation

Recorded here as open questions for the owning documents. Per §14 this document does not own them,
and per `AGENTS.md` §8 a worker that hits design silence returns it as a question rather than
filling it in.

| # | Gap | Owner | Proposed disposition |
|---|---|---|---|
| G1 | **§15 D6's factual premise is wrong.** Its leaning states *"`World` holds a player *set*"* and *"`ui/store` keys by player id"*; §16.3 A1 shows neither is true — `World` (`02-simulation.md:76–90`) holds no player field at all, and `ui/store` (`10` §3.2's `ui/store` row) is a single unkeyed store. | This document (`10`), §15 D6 | **Fixed by supersession**: §16.3 A1 is authoritative for the seam's true state; D6's "do not build it" conclusion is unchanged. Editing §15's table in place was avoided to preserve D6's citation identity. |
| G2 | **No rule states the single-player cardinality invariant.** Nothing in `01` says "there is exactly one player entity and no rule may index by player." It is implied by R-14.6/R-14.8 (one input sequence, one hash) and by `Player`'s "exactly one live instance" (`02-simulation.md:235`), but no `R-*` asserts it. | `01`'s owner | **Rulebook gap — not filled here.** A rule would need a new ID appended to its section. `01` R-1.3 currently forbids only rules that *require* co-op; it does not state the singular-player invariant this section protects. |
| G3 | **No rule states the entity-ownership derivation invariant.** §16.3 A5 shows ownership is derivable via `AbilityInstance.ownerHandle` (`02-simulation.md:240`) and `Summon.ownerHandle` (`02-simulation.md:249`) but not uniformly, and no rule requires that it stay derivable. | `01`'s or `02`'s owner | **Rulebook gap — not filled here.** The invariant is recorded in §16.2 S5 and enforced by §16.4's disposition rule only. |
| G4 | **`RenderSnapshot.camera?: never` (`02-simulation.md:625`) is a single-viewport decision with no co-op shape.** N players implies N cameras/viewports, a `render`-layer decision the snapshot type deliberately precludes. | `02`/`09` owners, if and when co-op is attempted | **Deferred with the feature.** Named here so the constraint is on record; nothing is built. |

---

## 17. Traceability of the seam contract

This section is deliberately **not** in `10` §13's rule-traceability table, because it implements no
rule. It cites rules; it introduces none and restates no number. The mapping below is the reverse
direction — which existing rules the seam contract leans on, and which document owns each — so that
§16.4's disposition rule can name the amendment target for each invariant.

| Seam | Depends on | Owned by | Amendment target if broken |
|---|---|---|---|
| S1 player multiplicity | `02` §2.2 (`World` contents), §4.4 (`Player` store) | `02` | `02` §2.2 / §4.4; possibly a new `01` rule (G2) |
| S2 input multiplicity | R-14.6, R-14.8, R-18.2 | `01` | `01` R-14.6 / R-14.8 |
| S3 state-hash scope | R-16.5, R-2.11, R-16.4 | `01` | `01` R-16.5 |
| S4 RNG stream separation | R-16.1, R-16.2, `RNG_STREAM_COUNT` | `01` | `01` R-16.1 / R-16.2 + the constants table |
| S5 entity/handle ownership | R-16.7, `02` §4.1, `AbilityInstance`/`Summon` `ownerHandle` | `01`, `02` | `02` §4.4; possibly a new `01` rule (G3) |
| S6 player-scoped state | `02` §9.1–§9.2, R-1.14, R-9.5 | `02`, `01` | `02` §9.1 / §9.2 |
| S7 content and save shape | `12` §3.2 key scheme, `10` §11 `SaveBoundary`, `10` §15 D7 | `12`, `10` | `12` §3.2 + a migration; D7 is the seam |
| S8 time and step model | R-1.1, R-14.2, R-14.12, `02` §3.1 | `01`, `02` | `01` R-14.2 / R-14.12 |

**What this section does not own**, per §14: any module's internal behaviour, any content schema, any
balance number, the save format, any performance budget, and any rule ID. It owns exactly one thing —
the record of which structural properties keep a future co-op upgrade possible, and which of them are
already true.
