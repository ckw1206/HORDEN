# 02 — Simulation

**Status:** authoritative, complete for MVP.
**Physics:** Rapier is **not adopted** (`DECISIONS.md` D-90): the player capsule is a custom kinematic controller (`R-2.9`'s amendment). Where text below names Rapier, read the kinematic controller; no physics engine is installed.
**Owner layer(s):** L2 `sim` (owner), L0 `core` (contracts it consumes: rng, ids, events, time, math).
**Depends on:** `DESIGN-CHARTER.md` §2 (binding: units, timestep, handles, layer model, extensibility, determinism seams), `01-core-rules.md` (all numbers; this doc cites `R-*` and never restates a value), `docs/horden_spec_and_development_plan_init.md` §15 (intent).
**Rule IDs owned:** none new. This document is the *mechanics-of-sim* implementation of rules authored in `01-core-rules.md`; it cites `R-1.1`, `R-1.14`, `R-1.15`, `R-2.9`–`R-2.12`, `R-3.14`, `R-5.3`, `R-5.6`, `R-7.6`, `R-7.7`, `R-9.8`, `R-11.7`, `R-11.12`–`R-11.15`, `R-12.9`, `R-13.4`, `R-13.5`, `R-14.1`–`R-14.12`, `R-16.1`–`R-16.8`, `R-18.1`–`R-18.9`, `R-18.17`.

This is the authoritative document for **how the simulation is built and driven**. It does not define combat arithmetic, ability content, enemy behaviour, world layout, UI, or rendering — it defines the engine that carries them, the boundary that keeps them separable, and the seams that make the sim deterministic and headless-testable.

---

## 1. Purpose and boundary

### 1.1 What the simulation owns

The sim (L2, plus the L0 contracts it consumes) is the sole authority for:

- the fixed-timestep accumulator and the session-state machine (R-14.1, R-14.2, R-1.14);
- all entity identity, allocation, lifecycle, and deferred destruction (R-16.7, R-7.6);
- every component store listed in §4.4 and every field declared `=hashed`;
- all system execution: ordering, session-state gating, and this tick's advancement (R-14.3);
- the RNG stream states and every game-outcome draw (R-16.1, R-16.3);
- run state: health, position, velocity, cooldowns, XP, level, spawned population, boss FSMs, stage state (init brief §15.5);
- input consumption: the sim reads `InputFrame` and nothing else from the OS (R-14.6, R-14.8);
- the state hash used as the replay regression anchor (R-16.5);
- the typed event stream's *production* side (R-16.5, charter §2.4).

### 1.2 What the simulation does not own

Stated as a hard list:

- **Rendering (L4).** No transform, no animation, no VFX, no camera object, no shake. The sim publishes data; render interpolates it (R-2.12, charter §2.3). Shake budget (R-4.5) and camera framing (R-4.1, R-4.6) are render concerns.
- **UI (L5).** No React, no Zustand, no HUD text, no upgrade card order owned by UI — UI *presents* sim-provided candidates (R-9.9) but does not compute them.
- **Persistence (L3 services / `12-save.md`).** The sim emits its lane-S events; the SaveService decides when to write (R-18.8) and is the sole lane-D producer (§8.1.1). The sim never touches IndexedDB, and no sim decision may depend on a lane-D outcome.
- **Asset loading (L3 services).** A missing asset never alters sim state (R-18.16).
- **Wall-clock time (L3 clock).** The sim advances only by `dtTicks`; the clock service decides how many ticks a frame is worth and never uses `Date.now` to advance sim state (R-14.5, R-16.3).
- **OS input capture (L3 input service).** The sim consumes a latched `InputFrame`; sampling is not its job (R-14.6).
- **Audio playback (L4).** Audio consumes events; it never seeks sim state.

### 1.3 The layer rule, and why

**`sim` never imports `three`, `react`, or `render`** (charter §2.3). The reason, in one line: the sim must run headless — in Vitest with no DOM and no WebGL context — so the whole of gameplay is replayable and unit-testable independently of the browser.

Enforcement is not a convention: `dependency-cruiser`, `eslint-plugin-boundaries`, and a Vitest architecture test all parse the import graph and fail CI on any upward import (charter §2.3, `10-modules.md`). Cross-layer data crosses only through the projections in §10.

---

## 2. The world object

### 2.1 Creation

The sim exposes exactly one construction entry point (charter §2.6):

```ts
// sim/index.ts — public surface
export function createSim(deps: SimDeps): Sim;
export function stepSimulation(sim: Sim, dtTicks: number, input: InputFrame): void;
```

`createSim` is pure with respect to its `deps`: given the same `deps` it builds the same initial world, because it consumes no ambient state.

```ts
interface SimDeps {
  rng: RngFactory;            // builds the named streams from runSeed (R-16.1; §7.1)
  clock: SimClock;            // injected tick source; in tests, manual (R-14.12)
  content: ContentRegistry;   // frozen content, versioned (R-16.8)
  events: EventSink;          // typed, append-only per tick (R-14.3, §9)
  config: RunConfig;          // mode, difficulty setting, creatureId, runSeed,
                              // buildEntries, reduceMotion (R-14.11, R-18.15, R-22.8)
}
```

### 2.2 Contents of `World`

The `World` is a plain data aggregate. It holds:

| Field | Type | Holds |
|---|---|---|
| `tick` | `u32` | monotonic tick counter (R-1.1) |
| `run` | `RunState` | session phase, `runTimeS` basis (R-1.15), outcome (R-1.11), `runSeed` (R-1.2) |
| `stage` | `StageFsm` | the `07` §8 world-progression state machine (`R-1.5`, `R-1.6`, `R-1.10`, `R-1.12`, `R-13`): the stage state, the region index and id, the wave clock, the `R-1.10` award counter and the `R-1.9` portal charge. Hashed at `R-16.5` step 3 beside the run state (§7.4). **The single owner of `R-13`'s region index** |
| `round` | `RoundState` | the round index, the active round event and its effect state, the previous event id, `pendingRoundChoice`, and the event-set modifiers (R-19.3). Hashed at `R-16.5` step 3 beside the stage machine (§7.4, step 3c) |
| `stores` | `ComponentStores` | the SoA/AoS stores of §5 |
| `handles` | `EntityHandles` | index/generation + free-list (R-16.7); the implementation is `EntityTable` (`sim/ecs/entity`) |
| `rng` | `RngStreams` | the stream states (R-16.1) |
| `loot` | `LootState` | the run loot (R-23.12, R-23.14): the live pickups and the ledger of what was collected; `sim/loot` is the single writer. Folded at step 3d |
| `spatialHash` | `SpatialHash` | uniform grid, rebuilt per tick (R-2.10) |
| `pools` | `PoolRegistry` | the registered pool-name list; currently empty. Each pool is owned by its store (`ProjectileStore`, `RunProgression`'s orb pool, `AbilityZoneStore`); enemies use the entity table, not a pool (R-18.17) |
| `budget` | `SpawnBudgetState` | spawn accumulator (R-11.12, R-11.13) |
| `spawnRequests` | `SpawnRequestBuffer` | the spawn requests the director funded and the drain realises on the next tick: archetype, placement, cost, promotion and the `R-11.5` `D` each enemy is scaled by (R-11.6, R-11.13). Carried across the tick boundary, so hashed at `R-16.5` step 2b (§7.4) |
| `enemyAi` | `EnemyAiTable` | one AI record and one behaviour instance per enemy, by slot (`06` §3, R-11.7): aggro FSM, attack timers, scaled damage and move speed (R-11.6), stored intent, the neighbours its last think found, the module memory. Records hashed at `R-16.5` step 2b (§7.4); instances are not |
| `input` | `InputFrame` | the latched frame for this frame's ticks (R-14.6) |
| `queues` | `DeferredQueues` | damage, spawn, destroy, event queues (§5.4, §9) |
| `progression` | `RunProgression` | the run-scoped progression state (`05` §1.1): level (R-9.6), XP (R-9.7), the level-up queue/FSM (R-9.8), the `R-10.11` applied-count map, the live XP orbs (R-9.2). Hashed at `R-16.5` step 4 (§7.4) |
| `slots` | `AbilitySlots` | the run's ability slot arrays (`04` §5.3, R-5.1/R-5.2): active, passive and ultimate instances; `null` until the run-start loadout is built. Hashed at the `R-16.5` step-4 tail (§7.4, `04` §12) |
| `creatureTags` | `ReadonlyArray<string>` | the creature record's tag set (R-10.6), fixed at run start from `RunConfig.creatureId` and never written; not hashed, because it is a function of the run's config (`DECISIONS.md` D-250) |
| `playerClass` | `RunClass` | the run's class (`R-20.1`): its id, basic attack, dash style and move multiplier, resolved at run start from the creature record's `classId` and never written; `null` for a run with no creature. Not hashed, for the same reason as `creatureTags`: its pool entries are folded with `progression.modifiers` (`R-20.3`) |
| `reduceMotion` | `boolean` | the run's `reduceMotion` flag (R-14.11), fixed at run start from `RunConfig`; its one sim reader is the `BOSS_INTRO` length (R-4.6, R-12.9). Not hashed, for the same reason as `creatureTags` (`DECISIONS.md` D-250) |
| `difficultySetting` | `DifficultySetting` | the run's `R-11.5` difficulty setting, fixed at run start from `RunConfig.difficulty` and never written; every `D` the run computes reads it. Folded into the hash seed beside the content version (`DECISIONS.md` D-251) |
| `contentVersion` | `string` | folded into the hash seed (R-16.8) |

### 2.3 Dependency-injection seams, and why each is injected rather than global

| Seam | Why injected |
|---|---|
| `Rng` | Tests pin a stream state to assert an exact draw; a global PRNG would let test order pollute results and would break the replay hash (R-16.1, R-16.2). |
| `Clock` | The tick source must be advanceable by hand in tests (R-14.12); a global `performance.now` is forbidden in sim (R-16.3). |
| `ContentRegistry` | Content is data, versioned, and stubbable with a minimal fixture so a unit test needs three items, not the whole catalogue (R-10.14, R-16.8). |
| `EventSink` | Consumers (UI, audio, save) are injected, not imported — the sim knows the event *types*, not who listens. Keeps the sim free of upward deps (charter §2.3, §9). |

No seam is optional in production and none may read a module-global singleton; a hidden global would make two `World`s in one Vitest process non-independent.

---

## 3. The fixed-timestep loop

### 3.1 Loop pseudocode

Driven by L3's frame clock. `stepSimulation` advances *whole ticks only*; the accumulator lives in the driver (`SimLoop`, L3), not in `World`, because it is a presentation-of-real-time concern, not sim state.

```
TICK_DURATION = 1 / TICKS_PER_SECOND          // R-1.1
MAX_SUB_STEPS                                  // value: R-14.2
accumulator = 0

function onFrame(realDeltaSeconds, inputFrame):
    input = latch(inputFrame)                  // R-14.6
    accumulator += realDeltaSeconds

    n = floor(accumulator / TICK_DURATION)
    if n > MAX_SUB_STEPS:                      // anti-spiral-of-death (R-14.2)
        n = MAX_SUB_STEPS
        accumulator = 0                        // excess DISCARDED, never carried
    else:
        accumulator -= n * TICK_DURATION

    for i in 0 .. n-1:
        stepSimulation(sim, 1, input)          // dtTicks = 1 (R-14.12)

    alpha = accumulator / TICK_DURATION        // ∈ [0,1), render-only (R-2.12)
    publishRenderSnapshot(sim, alpha)          // §10.1
```

### 3.2 The rules this encodes

- **Fixed step.** One tick is exactly `1 / TICKS_PER_SECOND` seconds (R-1.1).
- **Accumulator clamp.** At most `MAX_SUB_STEPS` ticks per frame; any frame longer than that has its excess **discarded, never carried** (R-14.2, charter §2.1). Discarding rather than banking is what prevents the spiral of death: the sim falls behind real time on a hitch and drops the debt instead of compounding it.
- **Sub-step count is frame-local.** `n` is recomputed each frame from the accumulator; no state survives a frame except `accumulator` itself.

### 3.3 Tab blur / visibility change

Per R-14.5 and R-18.10, the driver handles `visibilitychange`:

| Prior state | Action on `hidden` | On return |
|---|---|---|
| `RUN_ACTIVE` / `BOSS_INTRO` | force-enter `PAUSED` | stay `PAUSED`; user resumes; `accumulator = 0` |
| `LEVEL_UP` | stay `LEVEL_UP` (R-18.10) | overlay unchanged; `accumulator = 0` |
| `PAUSED` / `RUN_RESULTS` | no change | `accumulator = 0` |

On any return the accumulator is reset to 0, so no sim time elapses while hidden and no banked real time is ever converted into ticks (R-14.5, R-14.9, R-18.9). The clock service must not use `Date.now` to advance sim state.

### 3.4 Interpolation alpha

`alpha = accumulator / TICK_DURATION ∈ [0, 1)` (R-2.12). It is passed to render only. Interpolation blends the previous and current tick's transform *in the render layer*; the sim never writes an interpolated value and render never writes a sim value.

### 3.5 The `InputFrame` contract

Exactly as authored in R-14.6. Restated here as the interface the sim consumes (no new fields):

```ts
interface InputFrame {
  move: { x: number; y: number }; // strafe (-1..1), forward (-1..1); dead-zoned + clamped (R-14.6)
  aimYaw: number;                 // camera yaw in radians at frame time (R-14.7)
  aimPitch: number;               // camera pitch in radians
  buttons: number;                // u16 bitfield: JUMP=1|DASH=2|ULTIMATE=4|LOCK_ON=8|INTERACT=16
  pressed: number;                // u16 rising-edge bits, same layout
  seq: number;                    // u32 monotonic frame sequence, for replay
}
```

- **Capture cadence.** The L3 input service produces exactly one `InputFrame` per *rendered frame* (R-14.6).
- **Consumption cadence.** A single frame may run zero or more ticks. Every tick in that frame consumes the **same latched** frame.
- **Edge semantics.** A `pressed` bit is consumed by the **first** tick that reads it and cleared for subsequent ticks in the frame; a press is never applied twice (R-18.2). `pressed` is also cleared on entering `PAUSED`, `LEVEL_UP`, `BOSS_INTRO`, or `RUN_RESULTS` (R-18.2).
- **No OS reads.** The sim never samples the OS directly; only the latched frame (R-14.8).

---
## 4. Entity model

### 4.1 Packed handle layout

Per charter §2.2 and R-16.7, an entity handle is a packed 48-bit value:

```
handle = (generation << 32) | index     // index: u32 (low 32 bits), generation: u16 (high bits)
```

- `index` is a slot in the component stores; `generation` distinguishes reincarnations.
- A stale handle is detected by comparing the stored slot's current generation against the handle's generation; on mismatch the handle is **invalid** and every accessor returns "dead" (R-16.7).
- A generation mismatch can never resurrect a slot: generation increments on reclaim, so handle values are recycled but never reusable *as the same identity*.

```ts
type EntityHandle = number;      // opaque packed u32-index/u16-generation
const NULL_HANDLE: EntityHandle = 0;
function idx(h: EntityHandle): number { return h >>> 0; }
// `gen` extracts the HIGH bits. `h >>> 32` does NOT work: a JavaScript shift masks
// the count to 5 bits, so `>>> 32` is a no-op returning the low 32 bits -- the
// index, identical to `idx(h)`. That would make every generation comparison match
// and no stale handle would ever be caught (R-16.7). Use division.
function gen(h: EntityHandle): number { return Math.floor(h / 2 ** 32); }
```

### 4.2 Free-list allocator

Per-world, monotonic, recycled through a free-list so a run's entity ID sequence is reproducible (charter §2.2, R-16.7):

```ts
interface EntityMeta { generation: u16; alive: boolean; freeNext: number; }

// allocate(): if freelist non-empty pop head else index = nextIndex++;
//             write generation (post-increment only on REUSE), mark alive, return packed handle.
// free(index): mark !alive, generation++, push index onto freelist.
```

Determinism note: the allocation *order* — and therefore the index a given gameplay entity receives — depends only on the deterministic spawn/destroy sequence (R-16.4), never on Map iteration or pool contents.

### 4.3 Deferred destruction

Removal cannot happen mid-iteration. Two reasons, both structural:

1. A system iterating a store in ascending-index order (R-2.11) must not have the store compacted underneath it; index shifting would change later systems' iteration.
2. Cross-references by handle must stay valid for the whole tick — e.g. a projectile's hit-set (R-18.1), a status instance's `sourceHandle` (R-8.1), an on-kill trigger's attacker reference (R-5.14).

So despawn is two-phase:

- A system calls `world.queues.destroy.destroy(handle)` (`DestroyQueue`, `sim/ecs/lifecycle`), which appends the handle to the **destroy queue**.
- `CleanupSystem` (last in the tick, §6.2) drains the queue: finalises `DYING` entities whose `DEATH_DURATION_S` elapsed (R-7.6), runs each component's declared `reset()` (R-7.7), frees slots, and emits `EntityDespawned`.

Death is distinct from destruction. Reaching `health ≤ 0` transitions an entity to `DYING` for `DEATH_DURATION_S` (R-7.6): it stops acting, is excluded from targeting and collision, and its collider is disabled; `EntityDied` and reward resolution fire on the tick death is first observed. Actual despawn (pool return, generation bump) happens only in `CleanupSystem`.

### 4.4 Dense-array (SoA) vs object-per-entity (AoS)

Criterion: a component is SoA if a system iterates *all* its rows every tick and the field set is fixed and small (cache-friendliness pays); it is AoS if instances are few, heterogeneous, or accessed by handle rather than swept. Every component from init brief §15.3 plus the rulebook-implied additions is listed. One-line justification each.

| Component | Storage | Justification (one line) |
|---|---|---|
| `Transform` (pos, prevPos, rotY, prevRotY) | **SoA** | Swept by movement, collision, spatial-hash rebuild, and interpolation every tick; fixed 5 floats. |
| `Velocity` (vx, vy, vz, grounded) | **SoA** | Fixed small vector, swept by movement/gravity for all movers. |
| `Health` (health, maxHealth, shield, shieldMax, regen, invulnerableUntilTick, dyingUntilTick) | **SoA** | Fixed row, read by damage/regen/UI projection for all damageables. `regen` is the regen-per-second scalar; the two tick fields are the `R-7.5` i-frame clock and the `R-7.6` death clock. |
| `Player` (controllerState, dashTicksLeft, dashDirX, dashDirZ, dashCharges, dashRechargeTicks, coyoteTicks, jumpBufferTicks, stunTicksLeft, stunImmunityTicksLeft) | **SoA** | Exactly one live instance but hot every tick; a fixed row keeps hot fields contiguous with `Transform`. |
| `Enemy` (archetypeId, faction, spawnAnchorIdx, tier) | **SoA** | Nullable row on many entities, swept by AI/spawn/cull; small fixed set. `archetypeId` is a mixed-radix code, not a bare catalogue index: see the note after this table. |
| `Boss` (phaseFsm state, phaseIndex, moveIndex, telegraphPhase) | **AoS** | ≤2 live instances, large heterogeneous state, accessed by handle never swept. |
| `Target` (targetHandle, lockedAt, lastThinkTick) | **SoA** | Per-enemy bookkeeping read/written by AI each think; small fixed row. |
| `Movement` (desiredDir, accelModel params ref) | **SoA** | Steering output consumed immediately by the integrate step; fixed vector. |
| `AbilityInstance` (ownerHandle, abilityId, cooldownLeft, triggerKind, slotIndex) | **SoA** | Variable-count rows swept in slot order (R-5.5); fixed small field set; hot every tick. |
| `Projectile` (pos, vel, lifetime, pierceRem, homingTarget, behaviorKind, ballistic) | **SoA** | Up to `MAX_PROJECTILES_ALIVE` rows, swept every tick by motion + collision; fixed field set (R-5.8, R-11.14). |
| `Lifetime` (remainingTicks) | **SoA** | One scalar swept every tick for projectiles/orbs/effects/summons; trivially contiguous. |
| `ExperiencePickup` (xpValue, magnetTarget) | **SoA** | Many short-lived rows swept by magnet/collection each tick (R-9.2, R-9.4). |
| `StatusEffects` (fixed-size 12-instance inline array + count) | **SoA** | Bounded at `STATUS_MAX_INSTANCES` (R-8.1); inline fixed array keeps per-entity writes contiguous. |
| `RenderReference` (meshKindId, poolSlot, tint) | **SoA** | Read-only bridge to render; published in the snapshot, never a gameplay read (charter §2.3). |
| `SpawnAnchorRef` (anchorIdx) | **SoA** | Small int swept by spawn placement and aggro-return (R-11.15, R-11.7). |
| `HazardVolume` (aabb, kind, tickTimer) | **AoS** | Few static volumes, defined by arena data, never swept per-entity (R-2.6). |
| `Portal` (activationRadius, chargeTicks) | **AoS** | At most one live portal per region (R-13.4); large payload accessed by handle. |
| `Summon` (ownerHandle, purpose) | **SoA** | Small nullable row; summons are capped at `SUMMON_MAX_ACTIVE` and swept by ability/AI (R-5.16). |
| `Invulnerability` (untilTick, reason) | **SoA** | One small row read by the damage gate every tick (R-7.5). |
| `KnockbackState` (immunityUntilTick) | **SoA** | One scalar read by knockback application each tick (R-3.12). |
| `RewardTag` (essenceValue, xpValue, tier) | **SoA** | Fixed reward fields read once by the reward step on death (R-5.14, R-9.1). |

**The `Player` row's columns (P2, `DECISIONS.md` D-100).** `controllerState` is the controller's discrete state code. `dashTicksLeft` counts the active dash's remaining ticks (`R-3.8`), `dashDirX` and `dashDirZ` hold its fixed horizontal direction (`R-3.15`), `dashCharges` the charges available and `dashRechargeTicks` the single chained recharge timer (`R-3.9`, `R-3.16`). `coyoteTicks` and `jumpBufferTicks` count the two jump windows down (`R-3.6`). `stunTicksLeft` counts the player's stun down (`R-8.9`): a heavy boss move hit (`R-8.12`) sets it to the larger of its value and `STUN_BASE_DURATION_S × (1 − playerStatusResist)` in ticks (`R-3.11`), unless `stunImmunityTicksLeft` is above zero; each tick `PlayerMovementSystem` sets `controllerState`'s stunned bit while it is above zero and counts it down, and `AbilitySystem` fires nothing while that bit is set (cooldowns still tick). `stunImmunityTicksLeft` is set to `STUN_IMMUNITY_S` in ticks on the tick the stun count reaches zero and counts down while the player is not stunned (`R-8.12`). All are numeric columns and all are `=hashed` (§7.4.1). Their inert default is `0`; `PlayerMovementSystem` (order 100) writes them through `sim/player/kinematics/controller`. The player's vertical velocity and ground flag are not columns of this row: like the horizontal velocity they are carried on `world.progression` (`playerVelY`, `playerGrounded`), beside the position the movement system already writes there.

**`Enemy.archetypeId` encoding (elites and their modifier).** Elites are `EliteDef` records, not `EnemyDef` records (`11` §5.7), so an elite has no catalogue index. The column stays one integer and is a mixed-radix code, so no column is added to this hashed schema:

- plain archetype: `code = baseCode`, an index into `ENEMY_DEFS`;
- elite: `code = baseCode + N × (eliteIndex + 1)`, with `N = ENEMY_DEFS.length` and `eliteIndex` an index into `ELITE_DEFS`;
- elite with its `R-11.3` modifier: `code = baseCode + N × (eliteIndex + 1 + (E + 1) × (modifierIndex + 1))`, with `E = ELITE_DEFS.length` and `modifierIndex` an index into the elite-modifier registry.

A plain archetype's code is unchanged, so a consumer that reads a base code keeps working; one that cares about elites decodes through `sim/combat/elite-codes`. The spawn drain is the only writer. The scaled stats that follow from the code and the difficulty scalar (`R-11.6`) are written once at realisation: `Health.maxHealth` (hashed) and the AI record's per-hit damage and move speed.

The rule: a component is **AoS only** when it is (a) low-count by construction (`Boss`, `Portal`, `HazardVolume`), or (b) has a large irregular payload. Everything else is SoA, because the tick sweeps it.

## 5. System scheduler

### 5.1 The SystemRegistry

Systems are **data-registered, not hardcoded in a loop** (charter §2.4). The registry is a table of descriptors; the scheduler sorts by integer order key and executes.

```ts
interface SystemDef {
  id: SystemId;                 // stable string, e.g. "PlayerMovementSystem"
  order: number;                // integer ordering key, gaps of 100
  phaseMask: SessionPhaseMask;  // which session phases run this system (R-14.3)
  needsRender: false;           // sim-side systems never render (charter §2.3)
  run(sim: Sim, input: InputFrame): void;
}

// sim/systems/registry.ts — the registered systems, shown in ascending `order`.
// The source array (`REGISTRY_DEFS`) is unordered; `createSystemRegistry` validates and sorts it.
const REGISTRY: SystemRegistry = createSystemRegistry([
  RunTimer, PlayerMovementSystem, EnemyAISystem, EnemyAttackSystem, BossStartSystem,
  SpawnSystem, TargetingSystem, AbilitySystem, ProjectileSystem, CollisionSystem,
  DamageSystem, HealthSystem, StatusEffectSystem, ExperienceSystem, LevelUpSystem,
  BossSystem, StageSystem, RoundSystem, RewardSystem, RunTerminationSystem, CleanupSystem,
]);
```

### 5.2 Ordering-key scheme and tie-break

- Each system has an integer `order`. Keys are spaced by **100** so a new system can be inserted between two existing ones (`order: 350`) without renumbering.
- The scheduler sorts by `order` ascending; **tie-break is ascending `id` lexicographic**. Ties should never occur in practice, but the tie-break is documented so ordering is total and stable (charter §2.4, determinism R-16.4).
- A build-time **registry validation** asserts no two systems share an `order` and that every `SystemId` used in code appears exactly once.

### 5.3 Documented execution order, one tick

Every system in ascending `order`, with its rulebook responsibility. The `#` column is the **rank** — the order relation this table is authoritative for. This is the canonical order; §5.4 lists which are skipped per phase.

**The `order` integer each landed system carries.** The rulebook names the *rank*; it does not name an integer, and `ORDER_GAP = 100` (§5.2) is the spacing the rank order permits, not a required key value. Several rows cannot take an `ORDER_GAP` multiple, so **the integers are recorded here** (`AGENTS.md` §8: a silent design gap is an amendment, not a licence) and the exceptions are justified beneath the table.

| # | System | `order` | Rulebook responsibility |
|---|---|---|---|
| 1 | `InputSystem` | — (not a registered system) | Consume the latched `InputFrame`; latch `pressed` edges and clear after first read (R-14.6, R-18.2). No system carries this rank: a system that reads edges takes them through `takeEdgesForTick` (`sim/input-edges`), and the kinematic controller dedupes by the `seq` it packs into `controllerState`. |
| 2 | `RunTimer` | **50** | Advance `runTimeS` only when phase ∈ {`RUN_ACTIVE`,`BOSS_INTRO`} (R-1.15); feed spawn scaling (R-11.5). |
| 3 | `PlayerMovementSystem` | 100 | Resolve the player desire vector and integration order: stun/freeze gate → dash state → accel/decel → gravity → move-and-collide → ground snap (R-3.14, R-3.2, R-3.5). |
| 4 | `EnemyAISystem` | 200 | Steering, separation, local avoidance, staggered think every `AI_THINK_INTERVAL_TICKS` (R-11.7, R-11.8); stagger/windup (R-11.10, R-11.11). |
| — | `EnemyAttackSystem` | 210 | The `06` §5.1 attack driver: resolves the wind-ups the AI think committed and queues their damage (R-11.10, R-11.11). Not a separate rank in this table. |
| — | `BossStartSystem` | 250 | Drains `SpawnSystem`'s request buffer into `Enemy` entities (the `Enemy` store's only writer) and starts the gate encounter (R-1.8, R-13.6). Not a separate rank in this table. |
| 5 | `SpawnSystem` | 300 | Budget accumulator, rate `spawnBudgetRate(t)`, placement, archetype pick, elite promotion, cull-by-distance (R-11.12–R-11.15, R-11.18, R-7.9). |
| 6 | `TargetingSystem` | 600 | Build candidate sets from the spatial hash; resolve the 7 strategies with lowest-id tie-break (R-5.6, R-5.7). |
| 7 | `AbilitySystem` | 700 | Interval/cooldown/manual triggers; resolve in slot order then def-id (R-5.3, R-5.5, R-5.15); emit projectiles/AoE (R-5.10, R-5.13). |
| 8 | `ProjectileSystem` | 800 | Homing steer, integrate, lifetime, hard-despawn; queue hits (R-5.8, R-5.9). |
| 9 | `CollisionSystem` | 900 | Capsule/AABB resolution, layer tests, arena clamp, hazard overlap (R-2.4, R-2.8, R-2.9); broad-phase via spatial hash (R-2.10). |
| 10 | `DamageSystem` | 1000 | Drain the damage queue through pipeline steps 0–9 (R-6.1); enforce §5.5 deferred-trigger rule (R-18.6). |
| — | `HealthSystem` | 1050 | Health regen (R-7.2) and the death check: an entity whose health reached `≤ 0` this tick enters `DYING` and emits `EntityDied` (R-7.6). Not a separate rank in this table. |
| 11 | `StatusEffectSystem` | 1100 | Apply/tick/expire status instances in ascending creation order; freeze immunity (R-8.1, R-8.2, R-8.6). |
| 12 | `ExperienceSystem` | 1125 | Magnet pull, orb collection, XP thresholds, level-up entry (R-9.2, R-9.4, R-9.5, R-9.8). |
| — | `LevelUpSystem` | 1150 | The `R-9.8` level-up FSM observer (`05` §3): grace, offer generation, the `R-9.13` discard. Not a separate rank in this table; it sits between XP (12) and upgrades (13) because the offer screen is generated after the threshold is crossed and before a selection is applied. |
| 13 | `UpgradeSystem` | — (not a registered system) | Generate candidates (R-9.9), apply a selection, run evolutions (R-10.11, R-10.12). No system carries this rank: `LevelUpSystem` (1150) generates the offer, and a selection is applied through `sim/upgrades` (`apply`, `offer-generator`, `evolution`). |
| 14 | `BossSystem` | 1300 | Boss FSM: intro framing gate, phases, telegraph windows, enrage, arena mechanics (R-12). |
| 15 | `StageSystem` | **1350** | Wave progression, gate detection, portal spawn/charge, region transition (R-1.6, R-1.9, R-13.5, R-13.6). |
| — | `RoundSystem` | 1375 | The round lifecycle: round start, the event draw and its effect `start`/`tick`/`end`, the round burst, the round-clear request for the round-end choice (R-19.2, R-19.5–R-19.9, R-11.24). Not a separate rank in this table; `1375` is `ORDER_GAP / 4` above `StageSystem`'s `1350` and below `RewardSystem`'s `1400`, so it reads the wave the stage machine just entered or completed on this tick. |
| — | `RewardSystem` | 1400 | The `R-5.14`/`R-15.7` reward step: Essence and XP payloads on a death. Not a separate rank in this table; it runs after the stage machine so it reads the stage state that machine just moved. Its sweep is `settleDeaths`, which `StageSystem` also calls on a victory tick (§5.4). |
| — | `RunTerminationSystem` | 1500 | The terminal `R-1.14` move into `RUN_RESULTS` on player death (`R-1.11(b)`) or manual exit (`R-1.11(c)`), the `RunEnded` emit (§8.2) and the frozen `RunResult` (R-14.10). Not a separate rank in this table. |
| 16 | `CleanupSystem` | 1600 | Drain destroy queue, finalise `DYING`, free slots, emit `EntityDespawned` (R-7.6, R-7.7). |

**The off-gap keys, and why** — the rows whose key is not a multiple of `ORDER_GAP`:

- **`RunTimer` = 50.** Rank 2 requires a key strictly below `PlayerMovementSystem`'s 100, so every system sees the current tick's `runTimeS`. 50 is a multiple of `ORDER_GAP / 2` and collides with no occupied key.
- **`StageSystem` = 1350.** The table places rank 15 between `BossSystem` (14, key 1300) and `CleanupSystem` (16, key 1600), and `RewardSystem` already holds 1400. 1350 is `ORDER_GAP / 2`, sits strictly inside the 1300–1400 window, and collides with nothing. The position is **load-bearing**, not cosmetic: after `BossSystem` so the stage machine reads *this tick's* boss death, and before the reward row so the reward step reads the stage state the machine just moved.

- **`EnemyAttackSystem` = 210.** After `EnemyAISystem` (200), whose think produced this tick's intent and advanced the attack timers, and before `BossStartSystem` (250), so a wind-up that resolves this tick feeds the damage queue before `SpawnSystem` reads the population.
- **`BossStartSystem` = 250.** After `EnemyAISystem` (200) and before `SpawnSystem` (300): it is the `Enemy` store's only writer, and `SpawnSystem` reads that population for `R-11.14`'s guard, so the drain must run first.
- **`HealthSystem` = 1050.** After `DamageSystem` (1000) so the death check reads this tick's damage, and before `StatusEffectSystem` (1100).
- **`ExperienceSystem` = 1125.** After `StatusEffectSystem` (1100) and before `LevelUpSystem` (1150), which holds the next free key, so the level-up FSM observes a threshold crossed this tick.
- **`LevelUpSystem` = 1150** and **`RoundSystem` = 1375.** Justified in their rows above.

The other thirteen keys are the `ORDER_GAP` multiples their ranks imply.

**Ordering rationale.** Timer → player → enemy AI → enemy attacks → spawn drain and encounter start → spawn → target → abilities → projectiles → collision → damage → health → status → XP → level-up → boss → stage → round → reward → termination → cleanup. Input is latched before the tick (R-14.6) and read by the systems that need it. Effects resolve after their causes within a single tick (projectiles move before they are collided; damage drains after collisions queue it; status ticks after damage applies). `CleanupSystem` is always last so nothing observes a freed slot mid-tick.

### 5.4 Per-phase skipping

Each `SystemDef` declares a `phaseMask` (bit per session phase). The scheduler executes a system only if `phaseMask` has the current phase's bit set. This implements the R-14.3 matrix exactly (mirrored in §6). The registered masks:

- `PlayerMovementSystem`, `EnemyAISystem`, `EnemyAttackSystem`, `TargetingSystem`, `AbilitySystem`, `ProjectileSystem`, `CollisionSystem`, `DamageSystem`, `HealthSystem`, `StatusEffectSystem`, `ExperienceSystem`, `RewardSystem`: `RUN_ACTIVE` only.
- `SpawnSystem`, `RunTimer`: `RUN_ACTIVE` + `BOSS_INTRO` (R-14.3, R-1.15).
- `BossStartSystem`: `RUN_ACTIVE` + `BOSS_INTRO`.
- `BossSystem`: `RUN_ACTIVE` + `BOSS_INTRO` (intro only).
- `StageSystem`: `RUN_ACTIVE` + `BOSS_INTRO` + `REGION_TRANSITION`.
- `RoundSystem`: `RUN_ACTIVE` only (R-14.3).
- `LevelUpSystem`: `RUN_ACTIVE` + `LEVEL_UP` + `RUN_RESULTS` (R-14.4; the `R-9.13` discard runs in `RUN_RESULTS`).
- `RunTerminationSystem`: `RUN_ACTIVE` + `BOSS_INTRO` + `PAUSED`.
- `CleanupSystem`: **all** phases, `BOOTSTRAP` included (R-14.3).

R-14.3 also names two rows that no registered system carries (§5.3 rows 1 and 13):

- `InputSystem`: every phase, but input is *latched, not applied*, in `BOSS_INTRO` (R-14.3).
- `UpgradeSystem`: `RUN_ACTIVE` (resolve) + `LEVEL_UP` (selection resolution only) + `REGION_TRANSITION` (forced choice) (R-14.3, R-1.10).

**The live phase is re-checked per system.** The scheduler runs a system only if its mask includes both the phase latched at the start of the tick and the session's live phase when its turn comes. A system earlier in the tick can move the session (a level-up opening `LEVEL_UP`), and every later system whose mask excludes the new phase stops from that point, not one tick late (`07` §8.4, R-19.11). `RewardSystem` is the exception: it settles deaths that already happened this tick (R-5.14, R-9.3), so it is gated on the latched phase only (`LATCHED_PHASE_ONLY_ID` in `sim/systems/registry`). On a victory tick `StageSystem` settles that tick's deaths through `settleDeaths` (`sim/systems/reward-system`) before it builds the run result, so the later `RewardSystem` pass that tick is a no-op through the R-5.14 latch (R-15.4).

### 5.5 Deferred trigger rule

Damage triggered by a `DamageDealt`/`EntityDied` handler is **queued to the next tick** and never resolved within the current instance (R-18.6, R-5.14). `DamageSystem` writes such follow-ups to the **next-tick damage queue**; the queue is swapped at the top of the tick, so a hit can never cascade an unbounded chain within one tick.

### 5.6 Adding a system without editing any existing system

The extensibility contract (charter §2.4) requires exactly two touches:

1. **One new file** — `sim/systems/foo-system.ts` (or the owning module's `*-system.ts`, as `sim/abilities/ability-system.ts` and `sim/boss/boss-system.ts` are) exporting a `SystemDef` (the type is in `sim/systems/system-def`).
2. **One registry line** — append the import + entry to `REGISTRY` in `sim/systems/registry.ts`.

No existing system changes, no scheduler change, no ordering renumber (the 100-gap key makes insertions local). A Vitest registry test asserts the new system's `order` is unique and its `phaseMask` is non-empty.

---
## 6. Pause matrix

Derived from R-14.3 (systems enabled by session state), R-14.4 (level-up redirect), R-14.5 (tab blur), R-18.10 (blur mid-level-up). One row per session phase, one column per major subsystem. `tick` = updated this fixed step; `skip` = not executed; `adv-diff` = runs but with modified behaviour, described in the cell.

| Phase ↓ / Subsystem → | Input | Movement | AI | Spawn | Ability | Projectile | Collision | Damage | Status | XP | Upgrade | Boss | Stage | Cleanup | RunTimer |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| `RUN_ACTIVE` | tick | tick | tick | tick | tick | tick | tick | tick | tick | tick | tick (resolve) | tick | tick | tick | tick |
| `LEVEL_UP` | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | tick (selection only) | skip | skip | tick | skip |
| `PAUSED` | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | tick | skip |
| `BOSS_INTRO` | adv-diff (latched, not applied) | skip | skip | tick | skip | skip | skip | skip | skip | skip | skip | tick (intro only) | tick | tick | tick |
| `PORTAL_CHARGE` *(see note)* | tick | tick | tick | adv-diff (rate holds) | tick | tick | tick | tick | tick | tick | tick (resolve) | tick | tick | tick | tick |
| `REGION_TRANSITION` | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | tick (forced choice) | skip | tick | tick | skip |
| `RUN_RESULTS` | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | tick | skip |
| `TAB_BLURRED` | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | skip | tick | skip |

**Notes on the derivation.**

- `LEVEL_UP`: the first `LEVEL_UP_GRACE_TICKS = 6` ticks run gameplay systems *as in* `RUN_ACTIVE` **except input is ignored** (R-14.4); after those ticks only `CleanupSystem` and `UpgradeSystem` (selection resolution) run. The row above shows the post-grace steady state; during the grace window the `RUN_ACTIVE` row applies with input forced empty.
- `PAUSED`: all gameplay frozen; the pause UI is React/Zustand and does not mutate sim (R-14.9).
- `BOSS_INTRO`: input is **latched but not applied** (R-14.3); spawns and the run timer keep running so the difficulty ramp does not stall (R-1.15); damage resolution is suspended (R-14.3).
- `PORTAL_CHARGE`: **not a session phase in R-1.14.** Portal charging (R-1.9) happens *inside* `RUN_ACTIVE`; it is included here only to make explicit that charging does **not** pause gameplay — the player stands in the radius for `PORTAL_CHARGE_TIME_S` while the arena continues, and the spawn rate is unchanged (no new rule is introduced; the R-14.3 `RUN_ACTIVE` row governs).
- `REGION_TRANSITION`: sim runs the arena teardown, player placement, and the **forced level-up choice** (R-1.10, R-13.5); gameplay systems frozen.
- `RUN_RESULTS`: sim frozen except `CleanupSystem`; statistics read from a final snapshot, no sim mutation (R-14.10).
- `RoundSystem` is not a column above: it ticks in `RUN_ACTIVE` only (R-14.3) and is frozen in every other phase, so an event's ticks pause with the rest of the sim and a round-end choice (session `LEVEL_UP`, R-19.10) does not consume them.
- `TAB_BLURRED`: not a phase R-1.14 names; the clock service forces `PAUSED` on hide (R-14.5). If hidden while `LEVEL_UP` was open, the session stays `LEVEL_UP`, not `PAUSED` (R-18.10), and the tab-blur time does not advance. On return, `accumulator = 0` (R-18.9).
- **Columns and registered systems.** The `Input` and `Upgrade` columns are R-14.3's rows; no registered system carries them (§5.4). `EnemyAttackSystem`, `BossStartSystem`, `HealthSystem`, `LevelUpSystem`, `RewardSystem` and `RunTerminationSystem` have no column here; their masks are listed in §5.4. In `BOOTSTRAP`, which has no row here, only `CleanupSystem` ticks.

No cell here introduces a value absent from R-14; the table is R-14.3 with the R-1.14 phase list as rows and the R-14.4/R-14.5/R-18.10 refinements folded in.

---

## 7. Determinism and RNG

### 7.1 Named stream layout

Per R-16.1, the independent PRNG instances below, each with its own state, seeded at run start from `runSeed`. Each stream has exactly one consumer class; **no two system classes share a stream** (R-16.2).

| Index | Name | Consumed by | Why it must not be shared |
|---|---|---|---|
| 0 | `STREAM_SIM` | spawn placement, AI think jitter, arena mechanics | Draw count varies with the alive population and think staggering (R-11.7, R-11.15); sharing would couple spawn reproducibility to AI population. |
| 1 | `STREAM_COMBAT` | crit rolls, status-proc rolls, projectile spread/jitter, `random_valid` targeting | Draw count varies with how many instances resolve and how many crits are rolled (R-5.6, R-5.10, R-6.3); sharing would make combat depend on spawn counts. |
| 2 | `STREAM_LOOT` | drop counts, essence/heal drops, orb value variation | Draw count varies with kills; sharing would make loot depend on combat roll counts (R-9.3). |
| 3 | `STREAM_CHOICE` | upgrade draw, rarity walking, rerolls | Drawn only when a level-up or a round-end choice occurs; sharing would desync the whole replay on a single level-up (R-9.9, R-10.5, R-19.9). |
| 4 | `STREAM_COSMETIC` | VFX/audio jitter — **excluded from the state hash**, may advance freely | Cosmetic-only; excluding it lets render-driven draws change without invalidating a replay (R-16.1, R-16.5). |
| 5 | `STREAM_EVENT` | the round-event pick, and the placement and rolls inside round-event effects (R-19.4) | Draw count depends on how many rounds start and which event a round draws; sharing it would couple every later spawn or drop to the event history. Appended after index 4 so the indices and seeds of streams 0–4 are unchanged. |
| 6 | `STREAM_GEAR` | every loot draw: chance, rarity, slot, affix, quality, scatter and the kill-gold roll (R-23.13) | Draw count depends on kills, round clears and boss deaths; sharing it would couple every later spawn or event to the loot history. Appended after index 5 so the indices and seeds of streams 0–5 are unchanged. |
| 7 | `STREAM_FIND` | the Lodestone and Mending Sigil rolls (R-23.33) | One draw per elite or boss death; on `STREAM_GEAR` it would shift every later gear, gold and material draw, so adding a find would change existing loot outcomes. Appended after index 6 so the indices and seeds of streams 0–6 are unchanged. |

The reason a stream must have exactly one consumer class is R-16.2: because how many draws a system makes depends on runtime conditions, sharing a stream makes one system's output depend on another's draw count, breaking per-subsystem reproducibility and making unit tests non-deterministic. No author may merge streams "to save memory".

### 7.2 Seeding

Per R-16.1: streams are seeded from `runSeed` via `SplitMix64(runSeed ^ (streamIndex × 0x9E3779B9))`. `runSeed` is a `uint32` generated from the session RNG at run start (R-1.2). Beyond the per-run seed, the **content registry version string** is folded into the hash seed so a content change deliberately invalidates old replay hashes rather than silently changing results (R-16.8).

### 7.3 Saving streams for replay

- A replay tape stores: `runSeed` (u32), the content version string (R-16.8), the ordered `InputFrame` sequence keyed by `seq` (R-14.6), and the `reduceMotion`/difficulty config needed at run start (R-14.11, R-11.5).
- The five gameplay stream states (indices 0–3 and 5) are **not** stored as the source of truth — they are reconstructed by seeding from `runSeed` and replaying the input tape. They *are* included in the state hash (§7.4) as a divergence detector.
- `STREAM_COSMETIC` (index 4) is never saved and never hashed.

### 7.4 Replay state hash — exact contents

Per R-16.5, `stateHash` is a 64-bit FNV-1a (or xxHash64) over, **in this order**:

1. the tick counter (`world.tick`);
2. every component store, in ascending entity-index order (R-2.11), hashing **only fields declared `=hashed`**;
2b. `world.budget.budget` — the spawn accumulator (R-11.12), per-tick world state feeding the next tick's spawn cadence, folded immediately after the store block; then `world.spawnRequests` — the requests funded at orders 300 and 1375 and realised by the drain at order 250 on the next tick: the `count`, then every column for the `count` live rows, `ds` included (`SPAWN_REQUEST_BUFFER_FOLD`); then `world.enemyAi` — every AI record, per occupied slot in ascending slot order, with every field the AI, attack and hit-reaction systems read on a later tick: the aggro FSM, spawn anchor, `R-11.6` move speed and damage, unstick state, stored intent, module memory, the neighbours its last think found (steering reads them on every tick until the next think) and the attack timers (`ENEMY_AI_RECORD_FOLD`; the behaviour instances carry no state of their own and are not folded);
3. the run state: the session-phase enum (R-1.14) followed by `runTimeS` (R-1.15), `outcome` (R-1.11) and `regionIndex` (R-13) — all four are the run FSM's state, so they fold together at the enum's step, not as separate steps (R-16.5 step 3);
3b. the stage machine (`world.stage`, §2.2's row): the `07` §8 stage state, its `regionIndex` (`R-13` — the fourth step-3 sub-field above, and the **only** copy of that number: `RunState` does not carry one), and the machine's live fields (region id, mode, wave index and clock, inter-wave pause, the `R-1.10` award counter, the `R-13.6` gate latch and the `R-1.9` portal's liveness and charge). It folds at the same step as the run state and **not** as a seventh step, because §7.4's placement note already places the wave/boss/stage FSM state with the run state at steps 2–3; folding it twice would hash one number twice;
3c. the round state (`world.round`, §2.2's row): the round index, the active event id and its remaining ticks and effect state (the treasure imp's handle, the next star tick, the live telegraph), the previous event id, `pendingRoundChoice`, and the event-set modifiers (`eventSpawnMult`, `eventXpMult`, the buff). It folds at step 3 beside the stage machine, not as a sixth step, for the reason 3b gives; `WORLD_FIELD_PLACEMENT` classifies the new `World` member there, and its `satisfies Record<keyof World, ...>` makes an unclassified member a type error;
3d. the run loot (`world.loot`, §2.2's row, R-23.14): the drop counter, every live pickup in list order (index, kind, amount, rarity, base, affixes in use, magnet state and position) and the ledger (collected items in collection order, then the shard, core and gold totals).
4. the run's progression (`world.progression`, §2.2's row): the player level (R-9.6), the banked XP (R-9.7) and the per-run applied-count map (`04` §12, R-10.11), and the player's carried kinematic state on the same row: position, horizontal velocity, vertical velocity (`playerVelY`, `R-3.5`) and the ground flag (`playerGrounded`, `R-2.5`), which decide the next tick's jump, fall and coyote outcome (`DECISIONS.md` D-100);
4b. the run's ability slot arrays (`world.slots`, §2.2's row, `04` §12): the active, passive and ultimate `AbilityInstance`s, folded in the layout's own addressing order (active, then passive, then ultimate), each instance's `defId`, slot index, level (R-10.8), evolved flag (R-10.12) and persisted cooldown (R-5.17); then the ability-zone pool (`aoe_burst` waves, `aura`, `ground_zone`; `sim/hash/zone-fold`), per pool slot in ascending order: a free slot folds `0`, a live one `1` then its def id, owner, follow flag, centre, cadence, next wave tick, expiry, remaining waves and level-scaled damage, radius and crit bonus;
5. the seven gameplay RNG stream states (`STREAM_SIM`, `STREAM_COMBAT`, `STREAM_LOOT`, `STREAM_CHOICE`, `STREAM_EVENT`, `STREAM_GEAR`, `STREAM_FIND`), in that order.

The seed (R-16.8) also carries the run's weapon type (R-23.15) as one byte after `world.difficultySetting`, always folded, and the run's permanent build (`RunConfig.buildEntries`, R-22.8) is folded at step 4, only when non-empty. The seed also carries `world.difficultySetting`, folded with the content version: two runs that differ only in difficulty are different runs, so their hashes differ from tick 0 (`DECISIONS.md` D-251).

**Fields that must be `=hashed`** (this is the state that, if it diverged, would change a future tick): `Transform.x/y/z/rotY` (not `prevX`/`prevZ`/`prevRotY`; (see §7.4.1's `Transform` row for why `pos` cannot be folded as written*), `Velocity`, `Health` (all), `Player` controller/dash/stun state, `Enemy` archetype/faction/tier, `Boss` FSM state/phaseIndex/`moveIndex`/`telegraphPhase`, `Target` `targetHandle`/`lockedAt`, `Movement.desiredDir`, `AbilityInstance` cooldown/trigger, all `Projectile` fields, `Lifetime`, `ExperiencePickup.xpValue`, `StatusEffects` instances, `Summon` (`ownerHandle`, `purpose`), `RewardTag` (`essenceValue`, `xpValue`, `tier`), `Invulnerability.untilTick`, `KnockbackState.immunityUntilTick`, `HazardVolume.tickTimer`, `Portal.chargeTicks`, spawn budget accumulator, the pending spawn requests (`world.spawnRequests`), the enemy AI records (`world.enemyAi.records`), `runTimeS`, wave/boss/stage FSM state, region index, `world.round` (R-19.3).

The `=hashed` set below is the rule; the fold reads only stores exposing the slot-indexed accessor (§7.4.1's closing note).

*(Placement.)* R-16.5 names five ordered hash inputs and folds "the run state enum" at step 3; the non-store `World` state above is not a sixth step. `runTimeS`, `outcome` and `regionIndex` are members of that run state and fold **with** the phase enum at step 3; the wave/boss/stage FSM state is the `Boss`/`run.phase` state folded at steps 2–3. The spawn budget accumulator has no home in the enum, so it folds immediately after the store block (step 2b) — the earliest point at which it is world state rather than run FSM state. The pending spawn requests and the enemy AI records are per-tick-carried world state that is not a §4.4 store either, so they fold at the same step 2b, after the accumulator. `world.progression` (§2.2) is `R-16.5` step 4's input; because it is a `World` member, the hash reads the run's real progression and **takes no caller-supplied progression argument** — a caller cannot hash a run without its progression by forgetting to pass one. `WORLD_FIELD_PLACEMENT` in `sim/hash/hashed-fields` records each `World` member's step, and its `satisfies Record<keyof World, ...>` makes a new unclassified `World` field a type error, so the fold can never silently omit one again.

*(Slot-array placement.)* `world.slots` (§2.2) is not a component store, so it cannot fold with step 2; and `R-16.5` enumerates step 4 as "the player level and XP" and names no ability-slot step at all. `04` §12 places the slot arrays **alongside the per-run applied-count map**, and that map is part of `R-16.5` step 4's `world.progression` row — so the slot arrays fold at the step-4 tail (step 4b), immediately after progression and before the RNG streams, not as a sixth step. The two texts do not conflict: `04` §12 is a subsystem restatement of `R-16.5`'s step-4 input (the run's progression state), so conforming to it means folding at step 4. Within the fold, slots iterate in the layout's own addressing order (active array by index, then passive, then ultimate), the total order `R-5.5` fixes, never `Map`/object-key order.

#### 7.4.1 Store-by-store hash decision, against the §4.4 table

§4.4 declares exactly **21** component stores and this list covers **21 of 21**. R-16.5 hashes "only fields declared `=hashed`", so a store that affects a future tick but is not hashed lets two runs diverge **while the replay test still passes** — the failure mode `AGENTS.md` §4 closes with *"any value that differs between two runs of the same seed is a defect."* Every store therefore gets an explicit decision here; there are no silent omissions.

| §4.4 store | Hashed? | Reason (one line) |
|---|---|---|
| `Transform` | **Yes** — `x`, `y`, `z`, `rotY` | Drives movement, collision and targeting; `prevX`/`prevZ`/`prevRotY` are interpolation-only (R-2.12). `pos` is a 3-vector and `stateHash`'s fold **throws on any nested object field** (`sim/hash/state-hash.ts`) so the digest can never depend on object-key order (`AGENTS.md` §4); the manifest therefore names the sub-fields `x`, `y`, `z`. Per §1 the named field list wins over the prose, so `02` §4.4's "fixed 5 floats" is likewise **four** hashed columns here plus the three interpolation-only ones. |
| `Velocity` | **Yes** — `vx`, `vy`, `vz`, `grounded` | Integrated into `Transform` on the next tick. **Built** (`STORE_STATUS`: `built`): the enemy movement system writes the integrated velocity back each tick, so an enemy's speed carries across ticks (`DECISIONS.md` D-34). |
| `Health` | **Yes** — all fields | `health`/`shield`/`regen` are read by the damage and regen gates every tick; `invulnerableUntilTick` (`R-7.5`) and `dyingUntilTick` (`R-7.6`) each decide a future tick (i-frame eligibility, despawn timing), so "all fields" includes them. |
| `Player` | **Yes** | Controller and dash state gate movement and i-frames on future ticks. |
| `Enemy` | **Yes** — `archetypeId`, `faction`, `spawnAnchorIdx`, `tier` | All four are read by AI, targeting and cull on future ticks. `archetypeId` also carries the elite and its modifier (see the `archetypeId` encoding note after the §4.4 table), so the fold reaches both. |
| `Boss` | **Yes** — FSM state, `phaseIndex`, `moveIndex`, `telegraphPhase` | The FSM selects the next move and damage window (R-12.9). |
| `Target` | **Yes** — `targetHandle`, `lockedAt` | Read by AI each think. `lastThinkTick` is a cadence watermark: it changes *when* the think runs, never *what* it computes, so it is not hashed. |
| `Movement` | **Yes** — `desiredDir` | Consumed by the next tick's integrate step. |
| `AbilityInstance` | **Yes** — `cooldownLeft`, `triggerKind` | Cooldown and trigger phase decide the next cast; `ownerHandle`/`abilityId`/`slotIndex` are immutable for the instance's life. |
| `Projectile` | **Yes** — all fields | Motion, pierce count, lifetime and homing target all advance per tick. |
| `Lifetime` | **Yes** — `remainingTicks` | Counted down every tick; expiry is a gameplay event. |
| `ExperiencePickup` | **Yes** — `xpValue` | Read at collection; `magnetTarget` is re-derived each tick from positions. |
| `StatusEffects` | **Yes** — the instance array and count, `stunUntilTick`, `freezeImmunityUntil` | Remaining duration and stacks drive damage and movement gates; the stun end tick (R-8.9) and the Freeze-Immunity end tick (R-8.6) decide whether a later tick may move, act or be frozen. |
| `Invulnerability` | **Yes** — `untilTick` | Compared against `world.tick` by the damage gate every tick (R-7.5); omitting it makes i-frame timing invisible to the hash. |
| `KnockbackState` | **Yes** — `immunityUntilTick` | Compared against `world.tick` when knockback is applied each tick (R-3.12); omitting it hides immunity-window divergence. |
| `HazardVolume` | **Yes** — `tickTimer` | The cadence counter that decides which tick a hazard next applies damage; omitting it hides hazard-phase divergence. `aabb` and `kind` are static arena data, not state. |
| `Portal` | **Yes** — `chargeTicks` | Accumulates toward activation and so decides the region-transition tick (R-13.4); omitting it hides portal-timing divergence. `activationRadius` is content, not state. |
| `Summon` | **Yes** — `ownerHandle`, `purpose` | `purpose` selects the summon's behaviour branch and `ownerHandle` re-binds it to its owner on future ticks (R-5.16), so a divergence changes AI and ability resolution — the same reason `Enemy` is hashed. |
| `RewardTag` | **Yes** — `essenceValue`, `xpValue`, `tier` | Written at spawn and read at the reward step on death (R-5.14, R-9.1); a divergence between write and read leaves no other trace. `13` §5.2 already names a stale `RewardTag` as a real corruption mode — "a stale `RewardTag` would double-count a reward" — so it is hashed as insurance at one read per death. |
| `RenderReference` | **No** | Render-only bridge: published into the snapshot, never read by a gameplay system (charter §2.3). |
| `SpawnAnchorRef` | **No** | Derived: `anchorIdx` is recomputed deterministically from position against the static anchor table on the ticks that use it, and is never carried as an independent input. **If an implementation ever treats it as authoritative rather than recomputing it, this row is wrong and the store moves to `=hashed`.** |

**Deliberately excluded** (the complete exclusion rule — everything not excluded is hashed):

- `STREAM_COSMETIC` (index 4) — cosmetic, may advance freely (R-16.1).
- `RenderReference` — render-only, never a gameplay read (charter §2.3).
- `SpawnAnchorRef` — derived from position and the static anchor table, recomputed on use.
- Fields **not** declared `=hashed` inside an otherwise-hashed store: interpolation buffers
  (`Transform.prevPos`/`prevRotY`), derived stat caches that are deterministically
  recomputed, profiles/metrics, and cadence watermarks such as `Target.lastThinkTick` that
  only gate *when* work runs, never *what* it computes.

A store added to §4.4 **must** be given a row here in the same change — an unclassified
store is a hash blind spot by default, which is the defect this subsection exists to
prevent. The `=hashed` marking mechanism is the parallel `HASHED_FIELDS` manifest in `sim/hash/hashed-fields` (Deferred item 1).

**Which `=hashed` stores the fold reads.** The table above is the rule. The fold in `sim/hash/state-hash` reads a store only when it exposes the `{ slots(), get() }` shape (`asHashableStore`). It folds the nine stores `STORE_STATUS` (`sim/hash/store-construction`) marks `built`: `Health`, `Summon`, `Boss`, `Enemy`, `Player`, `Transform`, `Velocity`, `StatusEffects`, `Target`. The `owed` ones (`Projectile`, `Movement`, `AbilityInstance`, `Lifetime`, `ExperiencePickup`, `Invulnerability`, `KnockbackState`, `HazardVolume`, `Portal`, `RewardTag`, plus the unhashed `RenderReference` and `SpawnAnchorRef`) are skipped by name, each with its reason in `OWED_STORES`. `StatusEffects` exposes `{ slots(), get() }`: `get` projects each entity's row with its instances flattened to primitives in a fixed per-instance order (`kind`, `stacks`, `remainingTicks`, `nextTickAt`, `magnitude`, `sourceDamage`, `element`, `sourceHandle`; `STATUS_INSTANCE_FOLD_FIELDS`). `Projectile` (`pos`/`vel` are `Vec3` objects, rows come from a `Pool` with no index read) is declared `=hashed` above and is owed: folding it needs a slot-indexed accessor. The gap is checked, not silent: `tests/determinism/combat-state-hash.test.ts` ("the foldable store set is exactly the stores STORE_STATUS calls built"). It does **not** weaken the `=hashed` intent.

**Float tolerance.** Per R-16.6, only IEEE-754 basic ops (`+ - * / sqrt`) and the specified transcendentals are used in sim; the XP curve (`Math.pow`, R-9.5) is replaced by a precomputed integer table at content load so the curve is exact. On the **same engine**, two runs of the same input tape must produce **identical** hashes (zero tolerance). **Cross-engine** equality is required only to the extent basic ops are exact; the regression test asserts exact equality on the pinned CI engine and does not assert cross-engine bit-equality.

### 7.5 Forbidden sources

No `Math.random`, no `Date.now`, no `performance.now` inside `sim` (R-16.3). Randomness comes only from the named streams; time comes only from the tick counter (R-16.4). Lint-enforced (charter §2.3).

### 7.6 What sim code may use — the operative allow/deny list

R-16.3 names three sources. `01`'s R-16.6 governs floats, and `AGENTS.md` §4 governs
everything else. Where they are read together, this is the list sim code is held to:

- **Permitted numeric operations.** IEEE-754 basic ops (`+ - * /`), `sqrt`, and the
  transcendentals R-16.6 permits — exactly `sin`, `cos`, `atan2`, `sqrt`. Nothing else.
  `sin`, `cos` and `atan2` are computed by `core/math`'s `sinCosOf` and `atan2Of`, never by
  `Math.sin`, `Math.cos` or `Math.atan2`, whose bits differ between darwin arm64 and
  linux/amd64 (R-16.6 amendment, D-581). `Math.pow`/`**`, `exp`, `log`, `tan`, `asin`, `acos`
  and `hypot` are forbidden in sim; `Math.pow` is permitted only when building the
  content-load XP table (R-16.6, R-9.5).
- **Transcendentals may not decide a selection.** `sin`/`cos`/`atan2` are not bit-identical
  across engines, so no tie-break, ordering or selection decision may be derived from their
  low bits; selection keys must be integer- or comparison-derived (R-16.6, R-2.11, R-5.6).
- **`Array.sort` is banned for gameplay-affecting results** (`AGENTS.md` §4) — and the same
  ban covers `Array.prototype.toSorted`, `Array.prototype.sort` on a shared array, and
  sorting a caller-owned buffer in place. This is the rule the candidate lists must respect.
  The legal pattern for a candidate set is an **insertion sort into a preallocated scratch
  buffer with a total, integer-valued key** — sort on the packed entity handle (unique by
  construction, R-16.7) or on the ascending entity index (R-2.11), never on a float and
  never on a transcendental-derived value. Because the key is unique, the ordering is total
  and independent of the engine's sort stability; because the buffer is preallocated and
  reused, the step does not allocate on the hot path (`AGENTS.md` §4). Dedup-and-sort is
  therefore a *guarded* operation here, not a forbidden one: it is allowed exactly when the
  key is unique and integer-valued, and a candidate list built by any other route is a
  defect even though it may pass the replay test on one engine.
- **The sort sits next to the RNG/pooling contract, not inside it.** Wherever the candidate
  buffer is filled — `sim/spatial` queries, `sim/combat` targeting — the rule above applies;
  this section states the hash consequence and does not restate the pool contract that
  `13-performance.md` §5 owns.

**Escalation (open).** `AGENTS.md` §4 bans transcendentals "for gameplay-affecting results"
with no allowlist, while R-16.6 permits exactly four and blesses them in R-14.7's aim
derivation — a gameplay-affecting result. The two statements cannot both be read literally.
This document follows `01` on **which** operations exist (the rulebook wins on numbers and
on the permitted set, `AGENTS.md` §1) and follows `AGENTS.md` §4 on **where selection
happens** (no transcendental may pick a winner). The wording conflict itself belongs to
`01` and `AGENTS.md` and is escalated, not resolved here. Separately, the `Array.sort` ban
has no counterpart anywhere in `docs/design/**` before this section; it is stated here as
binding on sim code pending a rulebook rule of its own.

---
## 8. Event bus contract

### 8.1 Declaration and mechanics

Events are **the only cross-module signalling** (charter §2.4). Event names and payload types are declared in **`core/events`** (L0), versioned. Sim systems never subscribe to their own sink — within-tick triggers are direct calls on the deferred queues (§5.5), so the bus carries no re-entrancy and no ordering hazard back into the sim.

```ts
// core/events/index.ts (GameEvent) + core/contracts/index.ts (EventSink, EventSource)
type GameEvent<K extends EventKind = EventKind> = { kind: K; tick: number } & EventPayload<K>;
type EventSink = { emit<K extends EventKind>(e: GameEvent<K>): void };       // producer side (write)
type EventSource = { subscribe<K extends EventKind>(k: K, fn: (e: GameEvent<K>) => void): Unsubscribe }; // consumer side (read)
```

- **Typed only.** The sink's `emit` is parameterised by the `EventKind` union; there is no string-keyed `emit(anything)`. A new event = one `EventKind` member + one `EventPayload` entry in `core/events/index.ts` + **one row in §8.2's catalogue**. All three are one change: §8.2 owns the catalogue (`AGENTS.md` §1) and *"appending an event is the only way to add one"* (§8.2), so a new event that skips the §8.2 row is a defect even though it type-checks — the row is what makes the event visible to consumers and what assigns it a lane (§8.1.1).
- **Versioned.** The event catalogue is to carry a version, so a mismatch between a recorded replay's version and the running build is surfaced (paired with R-16.8's content version in the hash seed). Not built: the catalogue has no version yet (Deferred item 3).

#### 8.1.1 Two producer lanes, and the boundary between them

The catalogue has **two producer lanes**. Lane membership is a property of the event, fixed in §8.2; it is not a choice a caller makes.

- **Lane S (simulation facts).** Produced by L2 `sim` systems during the fixed tick, into the per-tick buffer (§8.3). Lane S is the overwhelming majority of the catalogue.
- **Lane D (durable-outcome facts).** Produced by exactly **one** named L3 producer — the `SaveService` of `services/save` (`12-save.md`), the only writer of IndexedDB. Lane D exists because durable state changes are *committed outcomes* that only L3 can observe: whether an Essence commit landed, whether a creature unlock was written. No sim system can emit them, because at the tick the sim computes a `RunResult` the write has not happened yet (R-18.8, R-15.4). Lane D carries exactly **two** events, enumerated in §8.2.

**The lane rule.** A lane-D event may be subscribed to by L4 `render`, L5 `ui` and L6 `app` — layers *above* L3, so delivery is downward-only and legal under charter §2.3. A lane-D event may **not** be subscribed to by L2 `sim` or L1 `content`, because a sim decision that depends on a save outcome would make the simulation depend on a wall-clock write and break the replay contract (R-16.3, R-16.5). This is why the sim is *not* a consumer of its own durable outcomes: the sim's knowledge of a run's end comes from `RunEnded` (lane S), and the committed Essence it later displays comes from the UI projection (§9.2), never from a lane-D event.

**Lane D is not a second bus.** There is still exactly one `EventKind` union and one declaration site in `core/events` (charter §2.4, §8.5) — that is what keeps a lane-D event type-checked and prevents a rival event vocabulary (which is `08-ui-ux.md`'s stated concern). What differs between the lanes is the **producer**, the **buffer discipline** and the **delivery timing**:

| | Lane S (simulation facts) | Lane D (durable-outcome facts) |
|---|---|---|
| Producer | L2 `sim` systems | L3 `services/save` (`SaveService`) only |
| Buffer | the double-buffered per-tick buffer (§8.3) | **no per-tick buffer**; emitted on commit completion |
| Timing | once per tick, drained on the next render frame | once per committed transaction (one run settle) |
| Ordering | total order within the tick (§8.4) | statement order within the commit; no tick order |
| Consumers | L3/L4/L5 | L4/L5/L6 (never L1/L2) |
| In the state hash | never (R-16.5 hashes sim state, not events) | never |

**Lane-D timing is not tick-deterministic, and that is safe.** A lane-D event's emission instant depends on an IndexedDB transaction completing. It carries no `tick` ordering guarantee and no lane-D event may be hashed, replayed, or read by sim code. Its payload is stated in §8.2 rather than `(kind, tick)`-correlated with the tick buffer, because there is no tick to correlate it with. Consumers must treat a lane-D event as an asynchronous notification about durable state, and read the authoritative value from the durable document or the UI projection — never infer gameplay state from it.

**Why the sink is not opened generally.** One named producer, three named events. A second L3 emitter is a rulebook/catalogue change (§8.2 append + a line here), not a licence: `AGENTS.md` §1 makes this document the owner of the catalogue, and an unlisted emitter would be a free-form global bus by the back door, which §8.5 forbids.

### 8.2 The event catalogue, grouped by domain

Every event type with its payload fields. Other docs (`03`–`14`) consume these names; they are frozen here. **Producers:** everything under Run lifecycle, Entity lifecycle, Combat, Abilities, Progression, Economy/meta, World/stage and Boss is **lane S** (L2 `sim`); the two live events under Durable outcomes are **lane D** (L3 `SaveService`). A consumer's layer decides which lane it may subscribe to (§8.1.1). Appending an event is the only way to add one — the groups below are the whole catalogue, and an event named anywhere else in the design set without a row here is a defect in that document, not an event.

**Payload discriminants.** The envelope owns `kind`; no payload row may declare a `kind` field, because the intersection `{ kind: K } & EventPayload<K>` would make one name mean two things. Rows that need an entity, status or telegraph kind use `entityKind` / `statusKind` / `telegraphKind`. A test constructs a `GameEvent` for each of those rows and asserts its discriminant narrows.

**Run lifecycle**

| Event | Payload |
|---|---|
| `RunStarted` | `runSeed: u32, mode: RunMode, creatureId, tick` |
| `SessionPhaseChanged` | `from: SessionPhase, to: SessionPhase, tick` |
| `RunEnded` | `outcome: 'victory'\|'failure'\|'abandoned', runTimeS, tick` |

**Entity lifecycle**

| Event | Payload |
|---|---|
| `EntitySpawned` | `handle, entityKind: EntityKind, tick` |
| `EntityDied` | `handle, sourceHandle, tick` |
| `EntityDespawned` | `handle, tick` |

**Combat** (R-6.12 fixes the damage payload)

| Event | Payload |
|---|---|
| `DamageDealt` | `sourceHandle, targetHandle, amount: f64, overkill: f64, element, wasCrit: bool, abilityId \| null, tick` — `abilityId` is `null` for an enemy hit (melee, detonation or ranged projectile), which has no ability (D-599) |
| `DamageEvaded` | `sourceHandle, targetHandle, abilityId \| null, tick` — the player evaded an instance (R-21.5); emitted instead of `DamageDealt`; `abilityId` is `null` for an enemy hit (melee, detonation or ranged projectile), which has no ability |
| `KnockbackApplied` | `targetHandle, sourceHandle, impulse: f64, tick` |
| `StatusApplied` | `targetHandle, statusKind: StatusKind, stacks: u8, sourceHandle, tick` |
| `StatusExpired` | `targetHandle, statusKind: StatusKind, tick` |
| `InvulnerabilityConsumed` | `handle, reason, tick` |

**Abilities**

| Event | Payload |
|---|---|
| `AbilityFired` | `ownerHandle, abilityId, slotIndex: u8, targetHandle, origin: Vec3, tick` |
| `AbilityEvolved` | `abilityDefId, ingredientIds: string[], outputId, tick` |
| `UltimateUsed` | `ownerHandle, abilityId, tick` |
| `SummonCreated` | `ownerHandle, summonHandle, tick` |

**Progression**

| Event | Payload |
|---|---|
| `XpCollected` | `orbValue: u32, totalXp: f64, level: u16, tick` |
| `LevelUpOffered` | `level: u16, candidates: ChoiceCandidate[], tick` |
| `UpgradeApplied` | `upgradeDefId, newLevel: u16, category: UpgradeCategory, tick` |
| `RerollUsed` | `remaining: u8, tick` |
| `BanishUsed` | `upgradeDefId, remaining: u8, tick` |
| `LevelUpSkipped` | `essenceGained: f64, tick` |
| `XpAwarded` | `amount: f64, convertedToEssence: f64, tick` — one award per tick, summed across every orb collected that tick (`05-progression-meta.md` §2.4 step 4); `convertedToEssence` is non-zero only at the level cap (R-9.6) |
| `LevelReached` | `level: u16, tick` — one per threshold crossed inside the award tick's loop, so a single multi-threshold award emits several (R-9.7, R-9.8 step 5) |

**Economy / meta**

| Event | Payload |
|---|---|
| `EssenceBanked` | `amount: f64, reason: EssenceReason, total: f64, x: f64, z: f64, tick` |
| `RewardGranted` | `tier: EnemyTier, xpOrbs: u16, essence: f64, tick` |

**World / stage**

| Event | Payload |
|---|---|
| `WaveStarted` | `regionIndex: u8, waveIndex: u8, tick` |
| `WaveCompleted` | `regionIndex: u8, waveIndex: u8, tick` |
| `RegionCleared` | `regionIndex: u8, tick` |
| `PortalSpawned` | `handle, tick` |
| `PortalChargeChanged` | `chargeTicks: u32, tick` |
| `RegionTransitionStarted` | `fromRegion: u8, toRegion: u8, tick` |
| `RegionTransitionCompleted` | `regionIndex: u8, tick` |

**Rounds** (R-19.2, R-19.10; lane S)

| Event | Payload |
|---|---|
| `RoundStarted` | `roundIndex: u16, tick` |
| `RoundEventStarted` | `eventId: string, roundIndex: u16, durationS: f64, tick` (the banner trigger; `durationS` is the R-19.7 value, read from the definition) |
| `RoundEventEnded` | `eventId: string, tick` |
| `RoundCleared` | `roundIndex: u16, tick` |
| `RoundChoiceOffered` | `roundIndex: u16, candidates: ChoiceCandidate[], tick` |

`EssenceReason` (the `EssenceBanked` payload) gains the member `roundEvent` (R-19.7, R-19.13). `TelegraphStarted`'s `telegraphKind` gains `starfall` for the star telegraph (`09` §8).

**Boss**

| Event | Payload |
|---|---|
| `BossIntroStarted` | `handle, tick` |
| `TelegraphStarted` | `handle, telegraphKind, windupTicks: u32, tick` (the windup window is sim state per R-12.6; render shows the indicator for its whole duration) |
| `BossPhaseChanged` | `handle, phaseIndex: u8, tick` |
| `BossEnraged` | `handle, tick` |
| `BossDefeated` | `handle, tier: EnemyTier, tick` |

**Durable outcomes (lane D, §8.1.1)**

Produced only by the L3 `SaveService`, on commit completion, outside the tick buffer. The payloads here are the **authoritative** ones: `05-progression-meta.md` §5.5, §8.2 and §10.4 declare these events with shapes that differ from the rows below; those declarations are the stale side and conform to this table, or the field is added here by a catalogue change. Note that the payload carries no `tick`: a commit has no tick order (§8.1.1).

| Event | Payload |
|---|---|
| `RunResultCommitted` | `runId: u32, essenceAdded: f64, newBalance: f64` — emitted after the single settle transaction commits (R-15.4, R-18.8) |
| `MetaUpgradePurchased` | **Retired** (`DECISIONS.md` D-576, R-15.15): the Lab is removed, so nothing emits it and `core/events` no longer declares it. The row stays because this catalogue is frozen: the name is never reused. |
| `CreatureUnlocked` | `creatureId, runId: u32` — emitted as part of settle, for each unlock in `RunResult.unlocksEarned` (R-15.7) |

No screen-shake event exists: shake is pure render (R-4.5) and is derived by the render layer from `DamageDealt`/`BossDefeated`/`AbilityFired`. The sim emits gameplay facts, never presentation requests.

**Classes, kits and loot (P4, `15-roadmap.md` §13)**

Lane S, emitted by the named systems. They join this catalogue in the branch that first emits them. `DamageEvaded` is emitted from branch B2; the loot events are emitted from branch B4. A loot payload names its kind field `lootKind`, because `kind` is the envelope's discriminant (see the note under the table).

| Event | Payload |
|---|---|
| `LootDropped` | `lootIndex: u16, kind: LootKind, rarity: GearRarity \| null, amount: u32, x: f64, z: f64, tick` — a loot pickup spawned (R-23.12); `lootIndex` is its position in the run's drop order; `amount` is 1 for gear, the quantity for a material, the gold for gold |
| `LootCollected` | `lootIndex: u16, tick` — that pickup entered the run loot ledger (R-23.14) |
| `GoldMerged` | `lootIndex: u16, amount: u32, tick` — a gold drop merged into live pickup `lootIndex`, whose amount is now `amount` (R-23.19) |

`EssenceBanked` gains two appended fields (built in branch B4), `x: f64, z: f64`: the world position of the award (the
dead unit for a kill, the player for every other reason), read only by the Essence wisp (R-24.6).
`LootKind` is `gear | ember_shard | aether_core | gold | lodestone | mending_sigil` (the last two appended by R-23.29 and R-23.31, `DECISIONS.md` D-578), declared in `core` beside the payload; in `LootDropped` the field is `lootKind`. `rarity` is `GearRarity | null` (`null` for a material or gold).

### 8.3 Sync vs queued delivery

- **Default: queued.** Events are appended to a single per-tick buffer; consumers drain the completed buffer after the tick's systems finish. Queuing keeps emission order independent of consumer speed and keeps the sim free of callbacks that could re-enter it.
- **A tick emits at most one buffer.** The buffer is double-buffered: at tick start the write buffer is cleared; at tick end it is swapped to the read buffer; consumers drain it on the render frame following.
- **No sync delivery into the sim.** Because systems never subscribe to the sink, there is no case where an event must be delivered synchronously to the sim. Events that must affect gameplay (on-hit/on-kill triggers) are not events at all — they are direct calls on the deferred queues (§5.5, R-5.14).
- **No delivery across a frozen tick.** While a phase is fully frozen, no buffer is produced; consumers simply see no new events.

### 8.4 Ordering guarantees within a tick

- Events appear in the buffer in **emission order**, which is: system execution order (§5.3) ascending, then within a system ascending entity index (R-2.11), then ascending instance/tick index for multi-hit and AoE (R-5.12).
- Consumers therefore observe a **total order** for the tick; no consumer may depend on any other ordering.
- `DamageDealt` precedes the on-hit/status/on-kill consequences of that instance in the same order fixed by R-5.14 (event 1 is `DamageDealt`; `EntityDied` recurses to `RewardGranted`).

### 8.5 The rule against a free-form global bus

Per charter §2.4 and init brief §15.5: there is **no unstructured global event bus**. Concretely:

- event names and payloads are declared in exactly one module (`core/events`) and are typed; unknown event names are a type error;
- the sim's `EventSink` exposes `emit` only (no `on`, no wildcard);
- consumers subscribe through `EventSource` with an explicit event kind, and a subscription map that names only known kinds;
- **exactly two producer lanes exist**, both declared in §8.1.1: L2 `sim` (lane S) and the single L3 `SaveService` (lane D). L3's write access is bounded to the two lane-D events enumerated in §8.2 — it is not a general `emit`. No other layer produces events, and no layer outside L0 `core/events` declares an event type;
- no module may register a listener that re-broadcasts to another global, and no gameplay rule may read another module's state directly instead of an event.

A dependency-cruiser rule forbids any import of `core/events` from a module that also imports a bus implementation outside `core/events`; the architecture test asserts there is exactly one definition of `EventKind`.

---
## 9. Cross-boundary projection

The sim must expose state to render and UI **without per-frame React renders** (init brief §15.1, §15.2). Two projections, one per consumer, each read-only.

### 9.1 Render: snapshot + interpolation

Render never reads component stores directly; it reads a **double-buffered snapshot** published once per rendered frame after the tick batch (charter §2.3, `ui`/`render` rule).

```ts
interface RenderSnapshot {
  tick: number;                 // last completed tick
  alpha: number;                // ∈ [0,1), render-only interpolation factor (R-2.12)
  camera?: never;               // render owns the camera; sim never publishes one
  entities: Float32Array;       // packed [slotIndex, x, y, z, rotY, meshKind, tint] per row, ascending index
  entityHandles: Float64Array;  // the packed R-16.7 handle of each entities row, aligned 1:1
  orbValues?: Float32Array;     // per entity row, aligned 1:1: an XP orb's value at spawn (R-9.1), 0 for any other row (R-24.5)
  player: { handle, x, y, z, rotY, grounded };
  lockOnHandle: EntityHandle | null;  // sim-owned lock target (R-4.4); publish-only, render reads it
  bosses: { handle, hp, hpMax, phase }[];  // every bound boss, ascending slot index (R-2.11); Survival can hold several (R-1.12)
  regionIndex: number;          // 1-based current region (R-1.5); 0 where there is no region machine (R-1.12)
  portal: { x, y, z, chargeTicks, chargeTicksMax };  // the publisher carries it every frame; the values describe a live portal only while portalLive (R-1.9, R-13.4)
  portalLive: boolean;          // true while a portal is live (R-1.9, R-13.4)
  telegraphs: Float32Array;     // packed [x, z, radius, startTick, endTick] per row, rows [0, telegraphCount), at most POOL_CAPACITIES.zone
  telegraphCount: number;
  bossIntro: { handle, ticksLeft, ticksTotal };       // the publisher carries it every frame; the intro runs while ticksLeft > 0 (R-12.9); handle is the lowest-slot boss in INTRO, NULL_HANDLE when none
  arrowAttribute?: string;      // the active arrow attribute id, undefined when none, assigned every publish (R-21.14); render glows the basic attack's body
  // prevTick transforms retained by render for interpolation — NOT in this payload
}
```

- **Double-buffered.** The sim writes into buffer A while render reads buffer B; the buffers swap after each completed tick batch. Render therefore never observes a partially-updated world.
- **Interpolation is render-side.** Render blends the previous snapshot's `pos/rotY` with the current one using `alpha` (R-2.12). The sim stores `prevPos/prevRotY` (`Transform`) precisely so a snapshot can carry enough for render to interpolate; it never computes an interpolated value itself.
- **`orbValues` is a parallel array, not a lane.** It sits beside `entities` and `entityHandles`, one float per row, so the packed row keeps its seven lanes. The publisher writes each XP orb's value at spawn and `0` for every other row; render reads it only to pick the orb's tier look (R-24.5, `09` §15.2). A loot pickup's row (R-23.12) also carries its current amount here (gold's tier look follows it, R-24.9); loot rows come after the orbs, with pseudo slots above the orb slots. It is optional so a producer that publishes no orbs need not carry it, and it is never hashed (it is a copy of a value the sim already holds).
- **Packed, not object-per-entity.** The entity block is a flat `Float32Array`/`Uint32Array` so render can feed `InstancedMesh` without allocating a JS object per enemy (init brief §16.1, §16.2).
- **The `meshKind` lane names a model.** Its values are declared once in `core/contracts/mesh-kind` and extended by appending (`16` §12.1 lists the roster values); `sim` writes one value per roster model (an enemy's value follows its `EnemyDef`'s `presentation.modelId`), and `render` selects the model recipe from it (`09` §11.11). An undefined lane draws as the fallback kind, never as another archetype.
- **`lockOnHandle` is publish-only sim truth.** The publisher copies it from the player's `Target` store row (`readLockOnHandle` in `sim/snapshot/publish-render-snapshot`), so publishing it is a copy of an existing value and adds no query, system or per-tick work. The field is the packed handle of R-16.7, not a raw index or pool slot, so a stale value can never match a recycled entity. It sits beside `player` — a single field, deliberately **not** a lane of the packed `entities` block, because it describes the lock *relationship* rather than an entity row. It is **publish-only**: the sim writes it, `render/camera` reads it to frame the sim's actual target, and nothing else reads it. No gameplay system may read it back, and render must never write it — the lock state itself already lives in the sim (R-4.4), so this field is a display mirror and could be deleted without changing any simulation outcome. That is exactly what keeps a render-side value out of the replay contract: `render` no longer needs to re-derive a target itself, and therefore has no reason to push one into `InputFrame`, where R-14.7 turns it into gameplay aim and R-14.8 hashes it.
- **World fields (P2, `DECISIONS.md` D-230).** `regionIndex`, `portal`, `telegraphs`/`telegraphCount` and `bossIntro` are copies of values the sim already holds, written into the same reused blocks as the entity rows, so a publish allocates nothing. `player.y` and `player.grounded` are the run's `playerY` and `playerGrounded`, so a jump is visible. Telegraph rows come first from every bound boss's `slamZone` hazards, bosses in ascending slot order, still in their wind-up (`endTick` is the current tick plus the wind-up left, `startTick` is `endTick` minus the wind-up the hazard began with; R-12.8), then from the Star Fall telegraph in flight (impact tick `eventNextStarTick - intervalS + telegraphS`, in ticks; R-19.7), and stop at `POOL_CAPACITIES.zone`. They are required in the type: the sim publisher always sets them, and a hand-built snapshot (a test fixture) supplies the empty values. The publisher never removes a property from a snapshot it has built: the snapshot objects live the whole run, and deleting a property from a long-lived object reshapes it every frame. So presence is a value: outside a live portal `portalLive` is false and the `portal` block says nothing; outside INTRO the `bossIntro` clock reads zero `ticksLeft`. Consumers gate on the flag (`portalLive`, `ticksLeft > 0`), never on a property vanishing.
- **Type ownership.** Because `RenderSnapshot` is read by `render` (L4) but produced by `sim` (L2), `RenderSnapshot` (and `lockOnHandle` in it) is declared in L0 `core/contracts`, below both its producer and its readers, and imported downward by its consumers — satisfying `AGENTS.md` §3's rule that *types shared across a layer boundary are declared at or below the lowest layer that produces them*. A type declared in `render` and passed down would invert the layer direction and is not an option; §9.3 states the read-only direction this field relies on.

### 9.2 UI: throttled state projection

UI never reads per-frame sim state (charter §2.3). The sim publishes a small **UI projection** on a throttle, and UI subscribes to it.

```ts
interface UiState {
  phase: SessionPhase;            // R-1.14
  hp: f64; hpMax: f64; shield: f64;
  level: u16; xp: f64; xpToNext: f64;         // R-9.5
  runTimeS: f64;                  // R-1.15
  regionIndex: u8; objective: string;
  essenceRunTotal: f64;
  goldRunTotal: f64;                  // R-23.14: gold collected this run, for the HUD counter (`08` §16.4)
  activeAbilities: { slotIndex: u8; abilityId; level: u8; cooldownLeft: f64; cooldownMax: f64 }[];
  ultimate: { abilityId; cooldownLeft: f64; cooldownMax: f64; ready: bool };
  boss?: { handle; phase: u8; hp: f64; hpMax: f64; displayName: string; enraged: bool };  // the lowest-slot bound boss (R-12.3); displayName and enraged are the bar's label and enrage marker (08 §6.6, R-12.7)
  round?: { index: u16; event?: { id: string; remainingS: f64; durationS: f64 } }; // R-19.1, R-19.7
  choice?: { source: 'level' | 'round'; level: u16; roundIndex?: u16; candidates: ChoiceCandidate[]; rangesM?: f64[]; rerolls: u8; banishes: u8 }; // R-9.9, R-19.9, R-20.13
  dash: { charges: u8; chargesMax: u8; rechargeLeft: f64; rechargeMax: f64 };       // R-3.8, R-3.9, R-3.16; the two timers are seconds, like cooldownLeft
  stun?: { left: f64; max: f64 };   // R-8.9, R-30.8; seconds: the stun still to run of its full length, left 0 when not stunned (the dash row's drain bar)
  waveIndex?: u16;                // 1-based wave of a wave region; absent in every other stage state (R-1.6, R-11.22)
  portal?: { chargeTicks: u16; chargeTicksMax: u16 };  // present from PortalSpawned until activation or leave (R-1.9)
  regionNameKey: string;          // the current RegionDef.id; the HUD resolves the display name from content (07 §2)
  arrowAttribute?: string;        // the active arrow attribute id, undefined when none, assigned every publish (R-21.14); the HUD's attribute badge
  boons?: { id: string; remainingS: f64; durationS: f64 }[];  // R-19.14: the Gilded Imp's timed boons on the player, ascending id; absent when none (the HUD's boon chips)
}
```

- **What**: the HUD fields of init brief §12.3 (health, XP/level, run timer, region, objective, ability icons/levels, ultimate cooldown, run currency, boss bar) plus the level-up candidate set (init brief §12.4).
- **Cadence**: on the **transition edges** that change them (HP band change, level change, phase change, cooldown-ready change, boss phase change) plus a low-frequency heartbeat (default **10 Hz**) while `RUN_ACTIVE`. It is never published per tick.
- **How UI subscribes**: through Zustand. The projection is produced by `sim/snapshot/ui-projection` (`publishUiProjectionIfDue`) and pushed into `ui/store` by L6 `app/run/run-driver` (through `app/run/projection-copy`); `ui` imports the `UiProjection` type from `core/contracts` only, never from `sim`. The store applies it with a shallow selector compare; React components subscribe to slices. Because the projection only changes on edges/heartbeat, React renders are decoupled from the 60 Hz tick rate (init brief §15.1). The sim itself publishes the projection unchanged and is unaware of the bridge; `sim` still imports nothing from `ui`.
- **Round fields.** `round` carries the steady-state numbers the event banner and the HUD round counter read; the banner's arrival is the `RoundEventStarted` event (§8.2). `choice.source` tells the overlay whether it is a level-up or a round-end choice (R-19.10); `choice.level` is the player level for both, and `roundIndex` is present for `source: 'round'`. `UiProjection` in `core/contracts` follows this block: adding these fields is the `02` §9.2 amendment that `DECISIONS.md` D-19 names as the way to change it.
- **Boss label and enrage (P2, `DECISIONS.md` D-230).** `boss.displayName` is `BossDef.displayName` and `boss.enraged` is the encounter's R-12.7 flag, so the bar (`08` §6.6) needs no `BossEnraged` reducer. Both are required whenever `boss` is present; the sim always sets them. A change in `waveIndex`, in the portal's presence, in `boss.enraged` or in `dash.charges` is a transition edge for the throttle; every other P2 field rides the heartbeat.
- **P2 fields (`DECISIONS.md` D-94, G8).** `dash` mirrors the player's dash state for the dash pip (`08` §6.2 H14): `charges` of `chargesMax`, and the single chained recharge timer of R-3.16 as `rechargeLeft` of `rechargeMax`. `waveIndex` and `portal` replace the event reducers that `08` §6.2 H11 and H12 were built on, so those two HUD rows read the projection and no longer reduce `WaveStarted`, `WaveCompleted` and `PortalChargeChanged`; the events stay in the catalogue (§8.2) as the triggers for the banner and the portal's appearance. `portal` is absent until the portal exists; while it exists it is present, with `chargeTicks` at zero whenever the player stands outside the radius (R-1.9's reset), and it is absent again after activation. `regionNameKey` is a content key, not a display string, so the sim carries no presentation text; the existing `objective` string is unchanged. `stun` (R-30.8) is the `Player` row's stun count in seconds against the stun's full length at the player's status resist, for the dash row's drain bar; a change between stunned and not is a projection edge. Every field is a copy of a value the sim already holds, so no system, query or per-tick work is added. Adding them is the `02` §9.2 amendment that `DECISIONS.md` D-19 names as the way to change `UiProjection`; the `UiProjection` type in `core/contracts` follows this block.
- **Candidate ranges (`DECISIONS.md` D-573).** `choice.rangesM` holds, per candidate in `candidates` order, the range in metres of the ability the candidate grants or levels (at the run's level of it plus one) or evolves into (at the evolution's start level), resolved as the run fires it: the level track, the tree tunings (R-22.16) and the class's reach ceiling (R-20.13), through `sim/abilities/resolve-stats`. It is `NaN` for a candidate with no ability or one whose range is 0. The sim always sets it with `choice`; it is filled into a list reused across publishes, allocates nothing, and is not hashed (R-16.5). The level-up card shows it (`08` §7.1).
- **Imp boons (`DECISIONS.md` D-707).** `boons` lists the R-19.14 timed boons on the player, read from `run.modifiers` (a buff entry whose source is the boon id) into rows reused across publishes, so it allocates nothing and adds no system. A boon starting or ending is a transition edge; the countdown rides the heartbeat.
- **Event-driven pieces are separate.** Discrete moments (level-up offered, boss intro, run ended) arrive as events (§8) and are the trigger for opening overlays; the projection carries the steady-state numbers the overlay reads.

### 9.3 Render may only read, never write

`render` never writes simulation state (charter §2.3). Enforced two ways: the snapshot is passed to render as a `Readonly<RenderSnapshot>` with frozen typed arrays, and the architecture test forbids any `render` → `sim` import other than the read-only snapshot type and the `EventSource` subscription. The camera object, the animation graph, and all shake state live entirely in render (R-4.5, R-4.7).

---

## 10. Headless test harness

### 10.1 Creating and driving a sim in a test

The harness uses only the public entry points (charter §2.6, R-14.12) — no DOM, no WebGL, no timers.

```ts
// tests/harness/make-sim.ts — 14-testing.md consumes this API from 02.
interface SimHarnessOptions {
  content: ContentRegistry | FixtureSpec;  // real registry or a stub (§10.2)
  runSeed: u32;
  mode: RunMode;
  creatureId: string;
  difficulty: 'Easy' | 'Normal' | 'Hard';
  reduceMotion?: boolean;
  challengeId?: string;                    // the Challenge laid over the run (R-1.17)
  answerLevelUps?: boolean;                // answer each open level-up screen with a skip
}

function makeSim(opts: SimHarnessOptions): SimHarness;

interface SimHarness {
  readonly sim: Sim;
  step(n: number, tape?: { at(seq: number): InputFrame }): void;  // advances n whole ticks (dtTicks = 1)
  hash(): bigint;                            // R-16.5 state hash at the current tick
  drainEvents(): GameEvent[];                // the completed tick buffer(s) (§8.3)
}
```

- **Scripted input tape.** A test builds an ordered `InputFrame[]` (R-14.6) and calls `step(N, tape)`; the harness feeds each tick the tape's current frame, advancing the frame index according to `seq`. Deterministic by construction (R-14.8).
- **Manual time.** `Clock` is the injected manual clock (R-14.12); `step` advances it by whole ticks only, so no wall-clock enters.
- **Reading state.** The harness has no typed reader member; a test reads state through `sim`, iterating stores in ascending index (R-2.11) so assertions are order-stable.

### 10.2 Content in tests

Two modes, both through the same `ContentRegistry` interface (§2.3):

- **Stub fixture.** `FixtureSpec` builds a minimal registry in memory — one creature, one ability, one enemy archetype, one upgrade — with a fixed version string (R-16.8). Unit tests use this so they declare exactly the content they need and never depend on balance values.
- **Real registry.** Loaded from `content/` for integration and replay tests, with its real version string folded into the hash seed (R-16.8).

A missing behaviour-module reference in either mode is a **content-validation error at load**, not a runtime branch (R-18.16).

### 10.3 The replay-hash regression test

Shape (charter §2.6, R-16.5, `14-testing.md`):

```
test("replay hash is stable", () => {
  const tape = loadTape("tests/fixtures/replays/golden.bin");   // runSeed + content version + InputFrames
  const h = makeSim({ content: realRegistry, runSeed: tape.seed, mode: tape.mode, ... });
  h.step(tape.length, tape.input);            // replay the whole tape
  expect(h.hash()).toBe(tape.expectedHash);    // exact equality on the pinned CI engine (R-16.6)
});
```

- The tape's `expectedHash` is the recorded value at a fixed tick (R-16.5).
- The hash includes the content version seed (R-16.8), so a content edit fails the test deliberately.
- A second assertion checks determinism independent of pause framing: a tape with pauses removed yields the same hash for the same number of simulated ticks (R-18.9).
- `STREAM_COSMETIC` is excluded, so render-driven draws never break the test (R-16.1).

---
## 11. Extension points

The exact, exhaustive list of places where new content or behaviour plugs in **without editing any existing system** (charter §2.4). Anything not on this list is not an extension point and must not be hacked in.

| # | Extension | What you add | What you do not touch |
|---|---|---|---|
| 1 | **A new system** | one `*-system.ts` file exporting a `SystemDef` + one line in `REGISTRY_DEFS` (§5.6) | scheduler, ordering keys of others |
| 2 | **A new enemy archetype** | one content record + a `behaviorModule` reference | any system; behaviour is registry-keyed (R-11.3) |
| 3 | **A new behaviour module** | one file exporting `kind → factory(ctx)` + one registry entry | AI system; no `switch` on kind outside the registry |
| 4 | **A new ability** | one content record (trigger, targeting, range, projectile/AoE shape) | ability system (R-5.3, R-5.6, R-5.13) |
| 5 | **A new projectile behaviour** | one file + one registry entry | projectile system (R-5.8 family) |
| 6 | **A new upgrade** | one content record (category, rarity, eligibility, effect) | upgrade system (R-10.14) |
| 7 | **A new evolution** | one `Special`-category record with a recipe + ≥1 behavioural override | upgrade system; validator rejects number-only evolutions (R-10.12) |
| 8 | **A new permanent upgrade** | retired: the Lab is removed (R-15.15, D-576); permanent stats come from tree nodes and gear (R-22.8) | — |
| 9 | **A new region / arena** | one `RegionDef` + one `ArenaDef` (obstacles, hazards, anchors) | stage system (R-2.2, R-13) |
| 10 | **A new hazard kind** | one `HazardDef.kind` + its tick behaviour via the hazard registry | collision/damage systems (R-2.6, R-13.8) |
| 11 | **A new boss** | one archetype record + a phase/move script + telegraph defs, FSM driven by data | boss system FSM shell (R-12) |
| 12 | **A new status effect** | one entry in the status roster + its stacking/tick behaviour via the status registry | status system shell (R-8.3, R-8.4) |
| 13 | **A new targeting strategy** | one entry in the targeting-strategy registry | targeting system (R-5.6) |
| 14 | **A new event** | one `EventKind` member + one `EventPayload` entry in `core/events/index.ts` + one §8.2 catalogue row (§8.1) | any consumer that does not subscribe to it |
| 15 | **A new RNG stream** | one entry in the stream layout (§7.1) — *discouraged*; only if a genuinely new consumer class appears | existing stream indices (R-16.1, R-16.2) |

Every row is a **registry line or a data record**, never an edited branch (charter §2.4: "No `switch` on content kind anywhere outside the registry itself").

---

## 12. Performance notes owned by this layer

### 12.1 Tick budget

The sim owns a per-tick CPU budget that must leave room for render within the 16.6 ms frame (init brief §16, target 60 FPS). Targets are **indicative allocations**, not new caps; the authoritative caps are `13-performance.md` and R-11.14.

| Subsystem | Target ms/tick (250 enemies, 900 projectiles) |
|---|---|
| Input + timer | 0.05 |
| Player movement | 0.10 |
| Enemy AI (staggered think, R-11.7) | 1.20 |
| Spawn + placement | 0.30 |
| Targeting (spatial-hash queries) | 0.40 |
| Abilities | 0.30 |
| Projectiles (motion + collision queue) | 1.00 |
| Collision resolution | 0.80 |
| Damage pipeline | 0.40 |
| Status effects | 0.30 |
| XP / collection | 0.20 |
| Upgrades | <0.05 (idle most ticks) |
| Boss FSM | 0.10 |
| Stage FSM | 0.05 |
| Cleanup | 0.20 |
| **Sim total** | **≤ 5.45 ms** |

**Arithmetic check.** The fourteen fixed rows sum to 0.05 + 0.10 + 1.20 + 0.30 + 0.40 + 0.30 + 1.00 + 0.80 + 0.40 + 0.30 + 0.20 + 0.10 + 0.05 + 0.20 = **5.40 ms**. `Upgrades` is an *upper bound* (`<0.05`), so the total is at most 5.40 + 0.05 = **5.45 ms**, and strictly less if the row is ever nonzero-but-smaller or idle at 0. The binding figure is **5.45 ms**; `13-performance.md` §2.2 defers to this section as the single authority for the per-subsystem breakdown, so its `PERF_SIM_BUDGET_MS` must adopt this total.

Rationale for the shape: AI + projectiles + collision dominate, which is why `AI_THINK_INTERVAL_TICKS` (R-11.7) staggers think cost (R-11.7) and why the spatial hash (R-2.10) exists — no system may iterate all entities to find neighbours when a radius query suffices (R-2.10, init brief §16.3).

### 12.2 Entity-count ceiling

The sim must sustain, without dropping below the frame budget:

- `MAX_ENEMIES_ALIVE` alive enemies, counted over the rows of the `Enemy` store — summons stay outside it structurally (`R-5.16`), while a materialised boss is inside it (`R-12.1`); pool `POOL_ENEMY_CAPACITY` (R-11.14);
- `MAX_PROJECTILES_ALIVE` projectiles; at cap, new projectile spawns are **dropped and counted**, never recycled from the live set (R-11.14, R-18.4);
- summons capped at `SUMMON_MAX_ACTIVE`, not counted toward the enemy cap (R-5.16);
- boss adds capped at `BOSS_SUMMON_CAP` and bounded by the global enemy cap (R-12.12).

These ceilings are the rulebook's, not this doc's; this doc merely states that the sim architecture above is sized to sustain them. Pool exhaustion never allocates unbounded memory mid-tick — the request is dropped and counted (R-18.17).

### 12.3 Degradation seams owned here

- The spawn budget backlog is clamped to `SPAWN_BUDGET_BACKLOG_MAX` (R-11.13), bounding post-pause spawn bursts.
- Eligibility-driven work (targeting, LoS) resolves **at fire time only** (R-5.7); projectiles in flight are never re-validated.
- Enemy cull-by-distance at `ENEMY_CULL_DISTANCE_M = 120.0` (R-7.9) bounds memory when the player sprints the arena.

---

## 13. Traceability

Each rulebook R-ID in this document's scope, mapped to the section implementing it and the module that will own it. This is how the later implementation plan is generated.

| R-ID | Section in this doc | Owning module/file |
|---|---|---|
| R-1.1 | §3.1, §3.2 | `core/time` (`TICKS_PER_SECOND`, `secondsToTicks`) |
| R-1.2 | §2.2, §7.2 | `sim/bootstrap` (`RunState.runSeed`), `core/rng` |
| R-1.14 | §2.2, §5.4, §6 | `sim/session` (phase FSM) |
| R-1.15 | §5.3 (`RunTimer`) | `sim/systems/run-timer.ts` |
| R-2.9 | §5.3 (`CollisionSystem`) | `sim/player/kinematics`, `sim/world` (no physics engine, `DECISIONS.md` D-90) |
| R-2.10 | §2.2, §5.3, §12.1 | `sim/spatial/spatial-hash.ts` |
| R-2.11 | §4.2, §5.2, §7.4 | `sim/ecs` (ascending-index iteration) |
| R-2.12 | §3.4, §9.1 | `sim/snapshot` (alpha), `render` (blend) |
| R-3.14 | §5.3 (`PlayerMovementSystem`) | `sim/systems/movement-system.ts` |
| R-5.3 | §5.3 (`AbilitySystem`) | `sim/abilities/ability-system.ts` |
| R-5.6 | §5.3 (`TargetingSystem`) | `sim/systems/targeting-system.ts` |
| R-7.6 | §4.3, §5.3 (`CleanupSystem`) | `sim/ecs/lifecycle`, `sim/systems/cleanup-system.ts` |
| R-7.7 | §4.3 | `sim/ecs/pools/pool.ts` (`reset()`), `sim/ecs/entity.ts` |
| R-9.8 | §5.4, §6 | `sim/systems/level-up-system.ts`, `sim/upgrades/apply.ts`, `sim/session` |
| R-11.7 | §5.3 (`EnemyAISystem`), §12.1 | `sim/ai/enemy-movement-system.ts` |
| R-11.12 | §2.2, §5.3 | `sim/systems/spawn-system.ts`, `sim/spawn` (`SpawnBudgetState`) |
| R-11.13 | §5.3, §12.3 | `sim/systems/spawn-system.ts`, `sim/spawn` |
| R-11.14 | §12.2 | `sim/spawn/caps.ts`, `content/balance/caps.ts`, `sim/systems/spawn-system.ts` |
| R-11.15 | §5.3, §7.1 | `sim/systems/spawn-system.ts`, `sim/spawn` (placement) |
| R-12.9 | §6 | `sim/boss/boss-system.ts` (intro gate) |
| R-13.4 | §5.3 (`StageSystem`) | `sim/systems/stage-system.ts` (portal) |
| R-13.5 | §6, §5.4 | `sim/systems/stage-system.ts` (region swap) |
| R-14.1 | §3.1 | `services/clock/sim-loop.ts` |
| R-14.2 | §3.1, §3.2 | `services/clock/sim-loop.ts` (accumulator clamp) |
| R-14.3 | §5.4, §6 | `sim/systems/registry.ts` (`phaseMask`) |
| R-14.4 | §5.4, §6 | `sim/session` (grace ticks), `sim/systems/level-up-system.ts` |
| R-14.5 | §3.3 | `services/clock` (visibilitychange), `sim/session` |
| R-14.6 | §3.5 | `services/input`, `core/input` (`InputFrame`) |
| R-14.7 | §3.5 | `sim/player/kinematics/controller.ts` (aim derivation) |
| R-14.8 | §3.5, §10.1 | `core/input`, `sim/bootstrap.ts` |
| R-14.9 | §6 | `services/clock` (accumulator clear) |
| R-14.10 | §6 | `sim/snapshot` (final read) |
| R-14.11 | §2.3, §6 | `sim/bootstrap.ts` (`RunConfig.reduceMotion`) |
| R-14.12 | §2.1, §10.1 | `sim/index.ts` (`stepSimulation`, `createSim`) |
| R-16.1 | §7.1, §7.2 | `core/rng` (`RngStreams`), `sim/bootstrap.ts` |
| R-16.2 | §7.1 | `core/rng` (one consumer per stream) |
| R-16.3 | §7.5 | lint rule; `core/rng`, `core/time` |
| R-16.4 | §4.2, §5.2, §7.4 | `sim/ecs`, `sim/systems/registry.ts` |
| R-16.5 | §7.4, §7.4.1, §10.3 | `sim/hash` (`stateHash`) |
| R-16.6 | §7.4, §7.6 | `core/math`, `sim/progression/xp-curve.ts` (`XP_CURVE` in `sim/progression/constants.ts`; the precomputed XP table), `sim/spatial` (candidate scratch buffer) |
| R-16.7 | §4.1, §4.2 | `sim/ecs/entity.ts`, `core/ecs` (packed handle + free-list) |
| R-16.8 | §2.2, §7.2, §10.2 | `sim/hash` (content version seed) |
| R-18.1 | §4.3 | `sim/systems/projectile-system.ts` (hit-set) |
| R-18.2 | §3.5 | `sim/input-edges.ts` (edge consumption) |
| R-18.4 | §12.2 | `sim/systems/spawn-system.ts`, `sim/systems/projectile-system.ts` |
| R-18.6 | §5.5 | `sim/systems/damage-system.ts` (next-tick queue) |
| R-18.9 | §3.3, §10.3 | `sim/session`, `sim/hash` |
| R-18.10 | §3.3, §6 | `sim/session` (blur policy) |
| R-18.17 | §12.2 | `sim/ecs/pools/registry.ts` |

**Coverage:** 49 R-IDs mapped.

---

## 14. What this document does not own

Pointers to the sibling docs that own the referenced subject matter:

- **Combat math** (damage pipeline steps, resistances, status stacking, targeting definitions, projectiles, collision narrow-phase) → `03-combat.md` (authoritative for combat).
- **Abilities, upgrades, rarity, evolutions, synergy tags** → `04-abilities-upgrades.md`.
- **XP curve details, run rewards, Essence, unlocks, statistics** → `05-progression-meta.md`.
- **Enemy archetypes, AI behaviour modules, spawn tables, elites, bosses** → `06-enemies-bosses.md`.
- **Regions, arenas, hazards, portals, stage state machine** → `07-world-stages.md`.
- **Screens, HUD, level-up UI, pause, results, settings, input map, a11y** → `08-ui-ux.md`.
- **Rendering strategy, instancing, VFX, camera feel, audio, art direction** → `09-presentation.md`.
- **Module map, layer rules, public-API/barrel policy, boundary enforcement** → `10-modules.md`.
- **Content schemas and validation** → `11-content-schemas.md`; **save schema and migrations** → `12-save.md`.
- **Budgets, pooling, spatial-hash tuning, degradation tiers, profiling** → `13-performance.md`.
- **Test seams, test lists, determinism tests, CI gates** → `14-testing.md`.

This document owns only the engine that carries them: the loop, the world, the entity model, the scheduler, the pause matrix, the RNG/determinism contract, the event bus, the projections, the harness API, the extension points, and the tick budget.

---

## Deferred (needs a decision)

One line each; the minimal default used inline is marked `[DEFAULT]`.

0. **A rulebook rule for the `Array.sort` ban, and the `01`/`AGENTS.md` transcendental-wording conflict.** §7.6 states the ban for sim code, but no `R-*` rule owns it and `01` R-16.6's allowlist reads against `AGENTS.md` §4's unqualified ban. `[ESCALATED — needs `01`/`AGENTS.md` owner]` sim follows §7.6 as written; the wording itself is not `02`'s to change.

1. **Component-field `=hashed` annotation format.** `[RESOLVED]` a parallel manifest, `HASHED_FIELDS` in `sim/hash/hashed-fields`.
2. **UI projection heartbeat rate.** §9.2 uses 10 Hz as the idle heartbeat. `[DEFAULT]` 10 Hz; exact value is a `13-performance.md`/`08-ui-ux.md` tuning call.
3. **Event catalogue version storage.** §8.1 says the catalogue is versioned, but where the version lives (a constant in `core/events` vs the save schema) is open. `[DEFAULT]` a `EVENTS_VERSION` constant in `core/events`.
4. **Snapshot transport for enemies over a mesh-variant threshold.** §9.1 packs one entity block; whether distinct archetypes need separate packed blocks per `meshKind` for instancing is a render concern. `[DEFAULT]` one block with a `meshKind` lane.
5. **Replay tape file format and location.** §10.3 shows `fixtures/replays/*.bin`; the encoding (struct-packed vs JSON) is not fixed. `[RESOLVED]` **struct-packed binary under `tests/fixtures/replays/`**, confirmed against `14` Deferred item 2's same default. The locked layout (`tests/determinism/replay-harness.ts` encodes it; the committed tape `tests/fixtures/replays/golden.bin` is the lock): a little-endian run-start-config prologue (`mode` u8, `difficulty` u8, length-prefixed `creatureId`, `reduceMotion` u8) followed by the `tests/harness/tape.ts` blob — `MAGIC('HRDT')` u32, `FORMAT_VERSION` u16, `runSeed` u32, length-prefixed `contentVersion`, `expectedHash` two u32, `frameCount` u32, then `frameCount` fixed-width frames (`move.x`/`move.y`/`aimYaw`/`aimPitch` f64, `buttons`/`pressed` u16, `seq` u32). The magic+version header makes a stale format fail loudly rather than be misread. `tests/harness/tape.ts` owns the frame encoding; the harness prologue carries the run-start config §7.3 names.
6. **Whether the accumulator lives in `SimLoop` or a `Clock` service object.** `[RESOLVED]` the L3 loop in `services/clock/sim-loop.ts` owns it.
7. **`dtTicks > 1` batch stepping.** `[RESOLVED]` `stepSimulation` (`sim/step.ts`) accepts a whole-tick batch count; the loop calls it with `dtTicks = 1` once per tick.
8. **Lint enforcement package choice.** §7.5 relies on lint-enforced forbidden sources; the exact plugin set (eslint `no-restricted-globals`/custom rule) is a `10-modules.md` decision. `[DEFAULT]` a custom eslint rule banning `Math.random`/`Date.now`/`performance.now` under `sim/`.