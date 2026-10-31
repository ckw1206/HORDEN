# 13 — Performance

**Status:** authoritative for performance; complete for MVP.
**Owner layer(s):** cross-cutting — owns the **L2 `sim`** per-tick budget and the **L4 `render`** per-frame budget, and the pooling, spatial-partitioning, and degradation mechanisms that make both hold. Consumes `L0 core` contracts (time, ids, math) and constrains `L1 content` (budget validation at load).
**Depends on:** `DESIGN-CHARTER.md` (binding: §2.1 fixed timestep + accumulator clamp, §2.3 layer model, §2.9 physics authority, §3 house style), `01-core-rules.md` (all numbers; this doc cites `R-*` and restates none), `docs/horden_spec_and_development_plan_init.md` §16 (performance architecture) and §20 (MVP ceiling), `02-simulation.md` (§12 tick budget, entity memory layout, §14.2 accumulator clamp), `03-combat.md` (damage-instance/zone/projectile pooling mechanisms, collider shapes), `06-enemies-bosses.md` (spawn director, steering cost, enemy caps), `07-world-stages.md` (§3.3 static-obstacle grid, decoration draw budget).
**Referenced by:** `09-presentation.md` (must satisfy the §8 numbers set here), `14-testing.md` (the §13 gates and the §10 stress scene are automated there), `10-modules.md` (module placement of the pools/grid/profiler), `15-roadmap.md` (per-phase perf exit gates), `README.md`.
**Rule IDs owned:** **no new `R-*`** (the rulebook owns every `R-` number). This document owns the **performance tunables** that `02` §12.1 (tick budget), `02` Deferred item 2 (UI heartbeat rate), `03` (Deferred items 2–3, §Zone cap), `06` §06.1.2, and `07` §15 explicitly defer to it. Those tunables use `PERF_*` and `POOL_*` names and are each marked **new (this document)** where introduced.

---

## 1. Purpose, the target, and the method

### 1.1 The target

The init brief §16 fixes the target: **smooth 60 FPS on a modern desktop browser, with graceful degradation on lower-end devices.** 60 FPS means a **frame budget of 16.67 ms** (`1 / 60 s`, the same `TICKS_PER_SECOND = 60` base as the sim, R-1.1). The frame budget is spent every frame, no exceptions; §13 sets the pass/fail gates against it.

The budget is enforced by **measurement, not hope.** A number in a table is a contract that `14-testing.md` automates against the §10 stress scene; a budget that is not measured on that scene does not exist. Every claim in this document is expressed as a millisecond target, an entity count, or a pass/fail threshold, and every one of them is observable through the §12 profiler.

### 1.2 Reference hardware ("the target machine class")

Performance numbers are meaningless without a machine. **The target machine class is:**

| Dimension | Target-machine assumption |
|---|---|
| CPU | 4 physical cores / 8 threads, x86-64 or Apple Silicon (M1-class or better), sustained ≥ 2.5 GHz under load |
| GPU | Integrated (Iris Xe-class) or better; ≥ 4 GB-addressable VRAM; hardware WebGL2 |
| RAM | 8 GB system, ≤ 512 MB for the browser tab |
| Display | 1920 × 1080 logical, device pixel ratio 1.0, 60 Hz refresh |
| Browser | Chrome or Firefox, current stable, on Windows or macOS desktop |
| Input | Mouse + keyboard |

Numbers in this document are measured **on the target machine class running the §10 stress scene**, in a single foreground tab, with the §12 overlay off unless the measurement itself enables it.

### 1.3 "Graceful degradation" — the below-target definition

A machine **below** the target class (fewer/slower cores, older integrated GPU, 4 GB RAM, high-DPR laptop panel) must not stutter, thermal-throttle, or fail to render. Graceful degradation means, in order of escalation:

1. **The auto tier steps down** (high → medium → low) as the §11 detector fires, shedding **presentation** cost only.
2. If the low tier still misses budget, the **renderer lowers resolution scale** first (the cheapest, most legible knob) down to the low-tier floor.
3. If it still misses budget, the game runs in a **sustained-degradation mode**: the sim stays at full fidelity (gameplay is identical, §11.5) while the renderer draws fewer *visible* instances and effects; the frame rate is allowed to fall but the simulation never drops ticks and never changes behaviour.

At no point does degradation change a simulation cap, a damage number, a spawn budget, or any gameplay outcome. The rule that **only presentation degrades** is a correctness requirement (§11.5), not a preference, because the replay/determinism contract (R-16.5, charter §2.6) is defined on simulated ticks, which must not depend on the host machine.

---

## 2. The frame budget breakdown

### 2.1 How 16.67 ms is split

The frame is one render frame. In steady state one render frame runs exactly **one** sim tick (60 Hz both sides), so the figures below describe the **1-tick frame**. Per-item targets, all in milliseconds, with the entity-count scaling called out:

| Phase | Budget (ms) | Scales with entity count? | Notes |
|---|---:|---|---|
| **Simulation tick** | **≤ 5.50** | **Yes — strongly** | Whole fixed step; subdivided in §2.2, adopted from `02` §12.1. |
| Render submission (R3F scene update, transform interpolation, instance-buffer writes, draw-call assembly) | ≤ 2.50 | **Yes** | One `InstancedMesh` buffer write per mesh kind, not per entity (§8.4). |
| GPU frame (rasterization: world, units, VFX, UI composite) | ≤ 6.00 | Yes (triangles, overdraw, fill) | Measured as GPU time where available, else inferred from total frame time minus CPU phases. |
| Animation (skinning + instanced motion) | ≤ 0.60 | Yes | Scales with *visible* animated instances only (§8.6). |
| VFX update (CPU particle simulation, decal/afterimage updates) | ≤ 0.50 | **Yes** | Bounded by `PERF_PARTICLES_TOTAL_MAX` (§4). |
| Audio (bus mixing, one-shot voice scheduling) | ≤ 0.15 | Weakly | Spikes on boss telegraphs; bounded by voice cap. |
| Profiler/overlay | ≤ 0.05 | No | Only when the overlay is on; off-cost is effectively zero (§12.4). |
| **Headroom** | **≥ 1.37** | — | Not a phase; the slack that absorbs jitter, GC-adjacent spikes, and a second sim sub-step (§2.3). |
| **Total** | **16.67** | | `1 / TICKS_PER_SECOND`, R-1.1. |

`PERF_SIM_BUDGET_MS = 5.50` is **not new** — it is `02` §12.1's `Sim total`, which that document classifies as an *indicative allocation* and defers the authoritative cap to this document and R-11.14. `PERF_RENDER_SUBMIT_BUDGET_MS = 2.50`, `PERF_GPU_BUDGET_MS = 6.00`, `PERF_ANIMATION_BUDGET_MS = 0.60`, `PERF_VFX_BUDGET_MS = 0.50`, `PERF_AUDIO_BUDGET_MS = 0.15`, `PERF_PROFILER_BUDGET_MS = 0.05`, and `PERF_HEADROOM_MS = 1.37` are **new (this document)**.

### 2.2 The sim tick, subdivided (consistent with `02` §12.1)

The sim line is the sum of the per-subsystem targets fixed in `02` §12.1. This document **adopts that subdivision unchanged** and does not restate individual rows — the single authority for the per-subsystem milliseconds is `02` §12.1, and its `Sim total` is the sim line above. What this document adds is the *binding* status of that number: if the stress-scene p95 of the sim phase exceeds `PERF_SIM_BUDGET_MS`, the gate in §13 fails.

Two properties of the sim line are owned here and not by `02`:

- **Scaling shape.** Sim cost is dominated by AI steering, projectile motion/collision, and collision resolution, each of which is `O(cells + candidates)` via the grid (R-2.10), **not** `O(entities)`. Cost therefore grows sub-linearly with enemy count up to the hard cap, and the caps (R-11.14) are what bound it, not the frame budget alone.
- **Think staggering.** Enemy AI think is spread by `AI_THINK_INTERVAL_TICKS` (R-11.7) and `entityIndex % AI_THINK_INTERVAL_TICKS`, so per-tick AI cost is bounded by `MAX_ENEMIES_ALIVE / AI_THINK_INTERVAL_TICKS × k̄` (the `06` §4.3 statement). This document adds no new cadence constant; it *requires* that the stagger remain in place, because without it a single tick spikes far past `PERF_SIM_BUDGET_MS`.

### 2.3 The multi-tick frame case, and why headroom exists

The frame loop accumulates real elapsed time and runs `n = floor(accumulator / tickDuration)` ticks, rendering with interpolation factor `alpha` (R-14.1, R-2.12). The accumulator is clamped to `MAX_SUB_STEPS = 5` ticks (83.3 ms) per frame, **excess time discarded, never carried** (R-14.2, charter §2.1).

Consequences this document owns:

- **Steady state is 1 tick per frame.** At 60 FPS the render frame and the sim tick are 1:1; the frame budget above is the 1-tick frame.
- **A 2-tick frame doubles the sim line** (≤ 11.0 ms) and consumes essentially all of `PERF_HEADROOM_MS`. A 2-tick frame is *recoverable*: it is what a hitched frame (a GC near-miss, a tab that just unhid) costs, and headroom exists precisely so the recovery does not cascade into a spiral of death.
- **Sustained 2+ tick frames mean the process is already below 60 FPS** (frame time > 16.67 ms), because the accumulator only reaches 2 ticks when the real frame took longer than one tick's worth of wall time. Headroom cannot fix that; **only the degradation ladder (§11) can**, and it fixes it on the *render/GPU* lines, leaving the sim line at full fidelity so gameplay stays identical.
- **A ≥ 3-tick frame** (> 33 ms real) falls through the tier ladder to §1.3 escalation 2 (resolution scale). A 5-tick frame (the clamp) is the worst case the accumulator admits; it is a hitch to be *survived*, never a steady state — the clamp guarantees the sim never tries to run an unbounded catch-up burst (charter §2.1).

**Why headroom exists, in one line:** the sim and the render both have a tail (jitter, occasional spikes), and 16.67 ms is a *mean* target; headroom converts a tail into a dropped HUD frame instead of a dropped simulation tick.

---

## 3. The entity and object caps (single consolidated table)

**This is the only place an implementer should have to look for a cap.** Every cap the game enforces — concurrency, live-count, per-effect, and pool capacity — is listed here with its value, its source (a cited rulebook `R-` or **new (this document)**), the pool that backs it, and the overflow policy.

| # | Cap | Value | Source | Backing pool | Overflow policy |
|---:|---|---|---|---|---|
| 1 | Enemies alive (non-summon, non-boss) | 250 | **R-11.14** `MAX_ENEMIES_ALIVE` | `POOL_ENEMY_CAPACITY` = 320 (R-11.14) | At cap: **spawns pause, budget accumulator holds (clamped)** — the director defers, drops nothing (R-11.14, R-18.4). |
| 2 | Enemy pool capacity | 320 | **R-11.14** `POOL_ENEMY_CAPACITY` | — | Pool exhaustion: request **dropped + counted** (R-18.17). Room above 250 covers summons + boss adds. |
| 3 | Summons (player-owned) | 6 | **R-5.16** `SUMMON_MAX_ACTIVE` | shares `POOL_ENEMY_CAPACITY` | Beyond cap: **replace the oldest summon** (R-5.16). |
| 4 | Boss adds living | 12 | **R-12.12** `BOSS_SUMMON_CAP` | shares `POOL_ENEMY_CAPACITY` | Additionally bounded by cap #1 (R-12.12); at the global cap the summon is deferred. |
| 5 | Projectiles alive | 900 | **R-11.14** `MAX_PROJECTILES_ALIVE` | `POOL_PROJECTILE_CAPACITY` = 900 (**new**, this doc §6.5) | At cap: **new spawns dropped + counted**, never recycle a live one (R-11.14, R-18.4). |
| 6 | Zones (persistent AoE) alive | 32 | **new (this document)** `POOL_ZONE_CAPACITY` — `03` §Zone cap defers it here | `POOL_ZONE_CAPACITY` = 32 | Pool exhaustion: **drop spawn + count** (R-18.17); live count is transitively bounded by `SLOTS_ACTIVE_MAX` (R-5.1) × zones-per-ability. |
| 7 | XP orbs live | 600 (soft) | **new (this document)** `PERF_ORB_LIVE_SOFT_CAP` | `POOL_ORB_CAPACITY` = 768 (**new**) | At soft cap: **oldest uncollected orb is force-collected** to the player (no XP lost) rather than dropped; pool exhaustion drops + counts. |
| 8 | Damage numbers live | 64 | **new (this document)** `PERF_DAMAGE_NUMBERS_LIVE_MAX` (cap is perf; the widget is `08-ui-ux.md`) | `POOL_DAMAGE_NUMBER_CAPACITY` = 128 (**new**) | At cap: **newest dropped + counted**; existing numbers age out. |
| 9 | Particles per effect | 64 | **new (this document)** `PERF_PARTICLES_PER_EFFECT_MAX` | shares `POOL_PARTICLE_CAPACITY` | Excess spawn requests per effect are dropped; the effect plays at reduced density. |
| 10 | Total live particles | 4096 | **new (this document)** `PERF_PARTICLES_TOTAL_MAX` | `POOL_PARTICLE_CAPACITY` = 8192 (**new**) | At cap: **oldest particle recycled** (age-based eviction) + counted. |
| 11 | Damage instances (pipeline) | 2048 | **new (this document)** `POOL_DAMAGE_INSTANCE_CAPACITY` — `03` Deferred item 2 defers it here | `POOL_DAMAGE_INSTANCE_CAPACITY` = 2048 | **Grow-once** (the single exception to drop-on-exhaustion). See §6.6. |
| 12 | Status instances per entity | 12 | **R-8.1** `STATUS_MAX_INSTANCES` | inline 12-row array per entity (not pooled; `02` §4.4) | Stacking rules evict oldest (R-8.4); never a pool overflow. |
| 13 | Player active ability slots | 4 | **R-5.1** `SLOTS_ACTIVE_MAX` | — | Drives the zone/projectile live bound; not a pool. |
| 14 | Spatial-grid dynamic cells | (derived) | **R-2.10** cell 4.0 m | `Grid` bucket arrays (**new**, §5) | Buckets are preallocated to the arena's max cell occupancy; see §5.5. |

### 3.1 Reconciliation note — `02` §12.2 and `06` §06.1.2

`02` §12.2 and `06` §06.1.2 both list the same rulebook caps as *echoes* and both state they add none. This table **agrees with both**: rows 1–4 and 11 reproduce their values by citing the same `R-` IDs; the caps they classify as the rulebook's (250 / 320 / 900 / 6 / 12) are unchanged here. Rows 5–11 add the pool **capacities** that `03` and `02` explicitly deferred to this document; they are marked **new (this document)** and do not alter any rulebook value. Where `03` said the projectile pool capacity is "governed by the projectile cap" (R-11.14), row 5 fixes it as equal to that cap and notes it.

---

## 4. Spatial partitioning

### 4.1 One dynamic grid, one static grid

- **Dynamic entity grid (broad phase).** `R-2.10` fixes the structure: a **uniform grid of cell size `SPATIAL_HASH_CELL_M = 4.0 m`**, keyed by XZ cell, **rebuilt each tick**. It stores every mobile entity (player, enemies, summons, projectiles, orbs) and is the *only* broad phase the sim uses for targeting (R-5.6), collision (R-5.11), separation (R-11.8), zone membership (`03` §Area effects), hazard contact, and spawn rejection (R-11.15). No system may iterate all entities to find neighbours when a radius query suffices (R-2.10).
- **Static obstacle grid.** `07` §3.3 fixes a **second, separate** grid for immutable static geometry (obstacle AABBs, platform AABBs, arena walls), built **once at region load**, same cell size `SPATIAL_HASH_CELL_M` (R-2.10), never rebuilt. Queries that ask "what *static* geometry is near (x,z)" — steering avoidance (R-11.8), projectile world-hit (R-5.11), LoS rays (R-5.7), spawn rejection (R-11.15) — read the static grid.

**These are two distinct structures with the same cell size, not one merged structure.** Rationale (and the reconciliation with `07` §3.3, which owns the static grid): the dynamic grid is a *rebuild-every-tick bucketing of all movers*; the static grid is a *build-once bucketing of a fixed set*. Merging them would force the static AABBs to be re-inserted every tick for no benefit and would make the static occupancy unshareable between the sim (steering/projectiles) and the player's Rapier colliders (`07` §3.3: "Rapier is fed the same colliders"). Same cell size keeps radius queries across both grids comparable and lets a caller sample both at one coordinate. `07` §15 defers "static-grid allocation" to this document; §5.5 below sets it.

### 4.2 What is stored per cell

Each dynamic cell bucket stores **packed entity handles** (`{ index: uint32, generation: uint16 }`, charter §2.2), held in `Uint32Array`s, **in ascending entity-index order** (R-2.11, R-16.4). A cell stores handles, not transforms: transforms live in the SoA `Transform` store (`02` §4.4), so a query dereferences the store, never copies a position. The static grid stores **obstacle-record indices**, not handles (static geometry is not an entity).

A radius query snapshots candidates directly into a **preallocated scratch `Uint32Array`** (§6.4), sorted ascending by index before use — the sort is what makes weighted-table draws and `random_valid` targeting reproducible (R-5.6, R-16.4).

### 4.3 Rebuild vs. incremental — the decision

**Decision: full rebuild every tick (mandated by R-2.10), with a two-pass, allocation-free rebuild.** `R-2.10` states the hover over "rebuilt each tick", so this is **not a new tunable** — the rulebook fixes it. This document supplies the *justification* the rulebook's `_Why` leaves implicit, and the cost model:

- **Why rebuild beats incremental here.** The population is almost entirely mobile: at the stress scene, ≥ 250 enemies and up to 900 projectiles move *every* tick, so an incremental structure (insert/remove on cell crossing) would touch a comparable number of entries to a rebuild while adding per-entry bookkeeping, error surface, and non-determinism risk. A rebuild is a **single linear pass** over contiguous SoA rows, which is cache-friendly and — critically — **order-stable and deterministic** (R-16.4): the same tick's census yields the same buckets on every engine and every replay (R-16.5). Incremental updates would need a tie-break rule to stay deterministic; a rebuild gets determinism for free.
- **Rebuild cost.** `O(n)` over live movers (n ≤ ~1500 in the stress scene), two passes: pass 1 writes each mover's cell key into a per-mover scratch `Int32Array`; pass 2 counts per-cell occupancy, prefix-sums into bucket offsets, and fills the flat bucket array in ascending index order. No hashing, no `Map`, no per-cell allocation (§6.4).
- **Rebuild target:** ≤ **0.25 ms**/tick at the reference load (one of the sim subtotals in `02` §12.1; this document sets the observable target and §13 gates it).

### 4.4 Query API

| Query | Signature (design) | Returns | Used by |
|---|---|---|---|
| Radius | `queryRadius(x, z, r, layerMask, out: Uint32Array): number` | candidate handles within `r` on XZ, ascending index | targeting R-5.6, separation R-11.8, explosion R-11.10, zone membership |
| Nearest | `queryNearest(x, z, r, filter): EntityHandle \| null` | lowest-index candidate within `r` (tie-break R-5.6) | lock-on R-4.4, `nearest` targeting |
| Cone | `queryCone(origin, dir, halfAngleRad, r, out): number` | radius candidates filtered by angle | `directional` targeting R-5.6 |
| Rect | `queryRect(aabb, layerMask, out): number` | candidates whose capsule AABB overlaps the rect | zone AABB, hazard contact, spawn rejection R-11.15 |

All four iterate **only the cells overlapping the query shape's XZ extent** (plus a one-cell margin for radius queries so a capsule whose centre is in a neighbouring cell is not missed). Cost is `O(cells overlapped + candidates returned)` — **never** `O(entities)` (`03` §Collision, `02` §12.1). Each query writes into a caller-supplied `out` buffer and returns a count; nothing allocates.

### 4.5 Measured cost of a typical frame's queries (reference load)

At the §10 stress scene (250 enemies, 900 projectiles), a typical tick runs roughly: ~40 radius queries (4 ability targetings firing on their intervals + summon/enemy ability queries), ~250 staggered separation queries (only the tick-modulo cohort, R-11.7), 900 projectile broad-phase probes, plus zone/hazard AABB queries. With cell size 4.0 m the mean candidate set per query is small (open arena, `SEPARATION_RADIUS_M = 0.9 m` ⇒ ≤ ~4 neighbours). Aggregate grid-query cost target: **within the `Targeting` + `Collision` + `Projectiles` subtotals of `02` §12.1**, observable as a `grid.queryMs` counter in the §12 profiler. If that counter alone exceeds 0.4 ms, the gate in §13 fails.

---

## 5. Object pooling

### 5.1 The pool contract

Every pool implements one generic interface:

```ts
interface Pool<T> {
  readonly capacity: number;          // fixed, set here (§5.5); never mutated at runtime
  readonly liveCount: number;         // read by the profiler for utilisation (§12.3)
  acquire(): T | null;                // null when exhausted (caller applies the overflow policy)
  release(item: T): void;             // returns the item to the free-list
  reset(item: T): void;               // clears every working field (called by acquire, §5.2)
  forEachLive(fn: (item: T) => void): void; // ascending index order (R-2.11)
}
```

Pools live in `sim/pools` (`02` §13 maps `sim/pools/PoolRegistry.ts` and `sim/pools` `reset()` here). The render-side counterparts (instanced buffers, particle systems) are separate pools in `render` and obey the same contract.

### 5.2 Reset safety — the rule and its failure mode

**Rule (binding): a pooled object MUST be reset to a fully-known default state when it is acquired, not merely when it is released.** `reset()` must assign *every* working field, not a subset, and must never rely on the object already being clean.

- **Failure mode of "release-only" or partial reset:** fields that are not rewritten by the next user of the slot retain the previous life's values and silently corrupt the new one. Concretely, a projectile slot that keeps a stale `hitSet` from its last life would refuse to damage a valid target (R-18.1 applied to the wrong entity); a stale `homingTarget` would steer a fresh projectile toward a dead entity; a stale `velocity` would launch a projectile in the wrong direction; a stale enemy `Target`/`Movement` row would make a fresh spawn chase a wrong position for one tick; a stale `RewardTag` would double-count a reward.
- **Why the handle model already helps but does not suffice:** generation-checked handles (R-16.7) make a *stale handle* unable to match a recycled slot, which kills cross-life identity bugs — but it does **not** clear a copied value (e.g. a position, a scalar timer). Reset-on-acquire is therefore mandatory *in addition to* generation checks.
- **The safety net:** `reset()` is defined per component (`02` §13, `sim/pools` `reset()`; R-7.7), and `14-testing.md` includes a **pool round-trip test**: every object is acquired, dirtied arbitrarily, released, re-acquired, and asserted equal to a pristine instance field-by-field. A missing `reset` line fails that test, not production.

### 5.3 Capacity-and-growth policy

**Default policy: fixed capacity, no growth.** Every pool is preallocated to its capacity at run start (§5.5) and never allocates again during the run (init brief §16.2; R-18.17). At capacity, the pool returns `null` from `acquire()` and the **caller applies the overflow policy from the §3 table** — drop+count for most pools, replace-oldest for summons, force-collect for orbs. No pool except #11 (damage instances) grows.

**The one exception — the damage-instance pool (#11).** `03` fixes that damage instances are "pooled, never dropped". Dropping a damage instance would change combat arithmetic and break determinism; growing is a one-time allocation, not a per-tick allocation. Resolution (§6.6): the damage-instance pool is sized to be non-exhaustible in the stress scene (`POOL_DAMAGE_INSTANCE_CAPACITY = 2048`), and if it *is* exhausted the pool performs a single documented **grow** (doubling) with a `pool.grow` counter increment, rather than dropping. A grow in the stress scene is a **budget failure** (`14-testing.md` fails the run), but the fallback preserves correctness. This is the sole reconciliation of the generic drop-on-exhaustion rule (R-18.17) with `03`'s never-drop requirement.

### 5.4 Preallocation and the memory implication

All pools are allocated in `BOOTSTRAP` (R-1.14) and **retained across region transitions** (pools are not torn down on `REGION_TRANSITION`, R-13.5: "entities despawned, pools retained"). Pooled records are SoA rows (`02` §4.4), so a pool's footprint is *rows × stride*, not an object per slot — no per-entity JS object, no hidden-class churn (init brief §16.1, §16.2).

Preallocated **sim-side pool memory target: ≤ 24 MB** at the §5.5 capacities (dominated by the enemy pool's ~20 SoA component rows and the projectile pool's fixed field set). Render-side pools (instanced buffers, particle buffers) have a separate target in §8.7. The long-session leak gate (§13) asserts this figure is a *ceiling*, not a floor that creeps.

### 5.5 The per-pool capacity table

Capacities cross-reference §3 (rows in parentheses). New capacities are **new (this document)**.

| Pool | Capacity | Backs cap | Growth | On exhaustion |
|---|---:|---|---|---|
| Enemy | 320 | §3 rows 1–4 | fixed | drop + count |
| Projectile | 900 | §3 row 5 | fixed | drop + count |
| Zone | 32 | §3 row 6 | fixed | drop + count |
| Orb (+ heal globes) | 768 | §3 row 7 | fixed | force-collect oldest / drop + count |
| Particle | 8192 | §3 rows 9–10 | fixed | recycle oldest |
| Damage number | 128 | §3 row 8 | fixed | drop newest + count |
| Damage instance | 2048 | §3 row 11 | **grow-once** | grow (doubling) + `pool.grow` count |
| Grid buckets (`Grid`) | derived (arena cells × max occupancy) | §3 row 14 | fixed | bucket overflow is a `[13-*]` invariant violation (assert) |
| Static-grid buckets | derived (region load) | §4.1 | fixed (region load) | n/a (immutable) |

### 5.6 The full pool inventory (enumerate every pool the game needs)

1. **Enemy pool** — enemies, elites, bosses, boss adds, summons (`POOL_ENEMY_CAPACITY`, R-11.14).
2. **Projectile pool** — player- and enemy-faction projectiles (`MAX_PROJECTILES_ALIVE`, R-11.14).
3. **Zone pool** — persistent AoE zones (`POOL_ZONE_CAPACITY`, new).
4. **Orb pool** — XP orbs and elite heal globes (R-9.2, R-9.3; capacity new).
5. **Damage-instance pool** — pipeline instances (`03` §Pooled versus allocated; capacity new).
6. **Particle pool** — CPU-simulated particles (init brief §16.2 "particle effects"; capacity new).
7. **Damage-number pool** — floating combat text widgets (init brief §16.2 "damage numbers"; capacity new).
8. **Grid scratch/bucket arrays** — dynamic grid storage and query `out` buffers (§4.2, §6.4).
9. **Static-grid buckets** — region static geometry (§4.1, `07` §3.3).
10. **Render instance buffers** — per-mesh-kind `InstancedMesh` capacity (§8.4), allocated in `render`.
11. **Audio voice pool** — bounded concurrent one-shot voices (`render`/`services` audio bus; §8.8).

Pools 6–7 are presentation pools owned in `render`; 1–5 and 8–9 are sim pools owned in `sim`; 10–11 are render/service pools. All obey §5.2 reset safety.

---

## 6. Allocation discipline in the hot path

### 6.1 The rules (binding)

The **hot path** is the per-tick sim update (R-14.1 step) and the per-frame render update. In it:

1. **No allocation.** No `new`, no array/object literals, no `Array.prototype.map/filter/slice/concat`, no string building, no `Map`/`Set` insertion, no closure creation. Objects come from pools (§5); scratch lives in preallocated buffers (§6.4).
2. **No closures created per frame.** Callbacks (event handlers, sort comparators, `forEach` callbacks) are either pre-bound once at init or replaced by indexed `for` loops. The pool's `forEachLive` takes a single pre-bound visitor, not a fresh arrow per call.
3. **No array/object literals in hot loops.** Iteration is over typed arrays and SoA rows by index; a "candidate set" is an `out: Uint32Array` + count (§4.2), never a `[]`.
4. **Scratch buffers are reused.** Every system that needs temporaries (query outputs, hit sets, sort scratch, event staging) owns a preallocated buffer sized to the §5.5 capacities and clears it by writing a count to zero, not by reallocating.
5. **Events are staged, not allocated.** Discrete events (charter §2.4: "events are the only cross-module signalling") are pushed into a **preallocated event ring buffer** with a fixed record size; consumers drain it once per frame. Event emission never allocates a payload object per event.

### 6.2 Where exceptions are permitted

Allocation is permitted **only outside the hot path**:

- **Init / load**: `BOOTSTRAP`, content load, region load (`REGION_TRANSITION` step 4, `07` §Transition) — pools, grid buckets, and static geometry are built here (§5.4).
- **Cold per-tick-once work** that is *not* per-entity and fires on rare edges: entering `LEVEL_UP` and generating `CHOICE_COUNT = 3` candidates (R-9.8, R-9.9), `RUN_RESULTS` statistics assembly (R-14.10), a save write (R-18.8, at most once per discrete event). These are off the steady-state path and allocate freely.

### 6.3 How a violation is caught

1. **A test, not a code review.** `14-testing.md` includes an **allocation-guard test**: run the §10 stress scene headless for N ticks with the sim's allocation surface instrumented (a dev-only counter around the object-creation paths under test), and assert zero hot-path allocations. The test is deterministic (the scene is a fixed input tape) so it is a CI gate, not a flaky probe.
2. **A profiler counter.** The §12 profiler exposes `sim.hotPathAllocs` (should be a constant 0) and the `pool.grow` counter (should stay 0, §5.3). Either being non-zero in the stress scene fails §13.
3. **The long-session leak gate (§13)** catches the *effect* of leakage (monotonic heap growth) even if a specific allocation escapes the guard.

---

## 7. Rendering-cost controls owned here (the numbers `09-presentation.md` must satisfy)

`09-presentation.md` was asked to defer its numeric budgets to this document. **That document does not exist yet in the design set** (the present set is `01`–`07`); therefore there is nothing to reconcile against and the numbers below are the **contract `09` must adopt**. When `09` is authored it must not restate these — it cites this section. All figures are **new (this document)** unless marked otherwise, and are per-frame at the §10 stress scene on the target class.

### 7.1 Draw-call budget

| Tier | Max draw calls/frame | Source |
|---|---:|---|
| High | 150 | **new** `PERF_DRAW_CALL_BUDGET_HIGH` |
| Medium | 90 | **new** `PERF_DRAW_CALL_BUDGET_MED` |
| Low | 60 | **new** `PERF_DRAW_CALL_BUDGET_LOW` |

Read from `renderer.info.render.calls` (§12.2). Reasoning: at 250 enemies + 900 projectiles the *only* way to stay under 150 is aggressive instancing (§7.4); this number exists to make a per-enemy `Mesh` impossible. `07` `Decoration props (render only)` draw budget falls under this line — decorations are merged/batched and share the budget.

### 7.2 Triangle budget

| Tier | Max visible triangles/frame | Source |
|---|---:|---|
| High | 1,500,000 | **new** `PERF_TRIANGLE_BUDGET_HIGH` |
| Medium | 800,000 | **new** `PERF_TRIANGLE_BUDGET_MED` |
| Low | 400,000 | **new** `PERF_TRIANGLE_BUDGET_LOW` |

Read from `renderer.info.render.triangles`. Enemy and projectile meshes are low-poly (the archetypes are simple creatures); the budget is a ceiling that forces LOD (§7.5) rather than dense source meshes.

### 7.3 Overdraw guidance

Average overdraw ≤ **2.5×** screen fill (`PERF_OVERDRAW_BUDGET`, new) at the high tier, ≤ 2.0× medium, ≤ 1.7× low. Overdraw is the top GPU risk in this game because AoE VFX, telegraphs, and additive leap/explosion effects stack. Controls: alpha-blended and additive effects are **fill-rate-limited** (largest first, smallest last), particle counts are capped (§3 rows 9–10), and no effect may cover more than 60% of the screen for more than 0.5 s (telegraphs are outlines/fills at bounded alpha, R-12.6). Measured via GPU time and, when the browser exposes it, an overdraw debug view.

### 7.4 Instancing threshold

**Any mesh kind with more than `PERF_INSTANCE_THRESHOLD = 24` concurrent instances in the frustum MUST render as a single `InstancedMesh`** (init brief §16.1). Below 24, individual meshes are permitted. Enemy bodies, projectiles (once a projectile kind exceeds 24 live), XP orbs, and particles are instanced by definition. **No React component per enemy** (init brief §16.1): the render layer reads the packed snapshot (§12.2, `02` §9.1) and writes instance matrices, never mounts a component per entity.

### 7.5 LOD and culling expectations

- **LOD:** every mesh kind whose source mesh exceeds **500 triangles** declares ≥ 2 LOD levels; LOD selection is distance-based with a per-tier bias `PERF_LOD_BIAS` = 1.0 (high) / 1.5 (medium) / 2.2 (low), where a higher bias switches to coarse LOD *sooner*. Below 500 triangles, no LOD required.
- **Frustum culling:** always on (three.js default). It is not a degradation knob.
- **Distance culling (render only):** entities beyond `PERF_RENDER_DISTANCE_M` = 120 (high) / 80 (medium) / 55 (low) are **not drawn** — but they are **still simulated** (§11.5). This is the honest reading of the task's "enemy count cap per tier": a tier reduces the number of enemies *rendered*, never the number *simulated*. Note this is adjacent to `ENEMY_CULL_DISTANCE_M = 120.0` (R-7.9), which *despawns* enemies far away — that is a sim rule bounded by the arena (R-2.3) and is **not tier-dependent**.

### 7.6 Texture memory budget

| Tier | Decoded texture memory ceiling | Source |
|---|---:|---|
| High | 256 MB | **new** `PERF_TEXTURE_MEMORY_BUDGET_HIGH` |
| Medium | 128 MB | **new** `PERF_TEXTURE_MEMORY_BUDGET_MED` |
| Low | 64 MB | **new** `PERF_TEXTURE_MEMORY_BUDGET_LOW` |

Per-texture maximum resolution **2048²**; the low tier may mip-cap to 1024². Textures are decoded/uploaded at load (§6.2 exception) and not per frame.

### 7.7 Render-side buffer memory

Instanced buffers and particle buffers (§5.6 pools 10, 6) are preallocated: render-side pool memory target **≤ 32 MB** (buffer storage only, excluding textures).

### 7.8 Reconciliation note

Because `09-presentation.md` is absent, this section **sets** its numbers rather than reconciling with them; the reconciliation is *forward* — `09` must adopt §7 and cite it. The only sibling doc that touches draw budgets is `07-world-stages.md`, which defers "decoration draw budgets" to this document (§7.1 covers them) and "degradation tiers" to §11.

---

## 8. Physics budget

### 8.1 Rapier's exact scope

Per `R-2.9` and charter §2.5/§2.9, **Rapier owns exactly: the player capsule, the static environment, platforms, and ground detection** (`PLAYER_CAPSULE_*`, R-2.7). Rapier's world contains the player body and the region's static AABB colliders (`07` §3.3: "Rapier is fed the same colliders"). Nothing else.

### 8.2 What is forbidden

**A rigid body per entity is forbidden for: enemies, projectiles, pickups (XP orbs / heal globes), summons, and effects.** All of these use the custom collision system (R-2.9, `03` §Collision): capsule-vs-capsule and sphere-vs-capsule narrow phase, broad-phased by the §4 grids. This is the single biggest physics-cost decision in the game — 250 enemies + 900 projectiles (R-11.14) as Rapier bodies would dominate the tick; as custom collisions they are `O(candidates)` grid queries.

### 8.3 Fixed-timestep interaction

**Rapier's timestep is driven by the sim fixed step, never by the render loop** (R-2.9). Rapier is stepped **once per sim tick** with its own fixed step of exactly `1/60 s` (R-1.1), inside the `CollisionSystem`/player-movement portion of the tick (`02` §13 maps `sim/physics`). It is **never** stepped from `requestAnimationFrame` and **never** sub-stepped per render frame. When the accumulator runs multiple ticks in a frame (R-14.2), Rapier steps once per tick, in the same order as every other system — its world stays in lockstep with sim state, which is what keeps player physics reproducible from the input tape (R-14.8, R-16.5).

### 8.4 The cost boundary — when a custom check replaces a physics query

Rapier may be queried **only** for the player capsule and static geometry. Any query that meets **any** of the following must be a **custom** check against the §4 grids:

1. the subject is an enemy, summon, projectile, pickup, or effect (R-2.9);
2. it is a broad-phase neighbour/AABB query (that is the dynamic grid's job, R-2.10);
3. it is a capsule/AABB/sphere overlap or a ray against static geometry (the static grid + custom Prims, `03` §Collision).

Concretely: player-vs-static, ground snapping, platform step-up → **Rapier**. Enemy movement/steering, projectile hits, orbs, zone containment, hazard contact, LoS rays → **custom**. The one place both meet is the player's own collision, which Rapier owns end to end.

### 8.5 Physics budget

`PERF_RAPIER_STEP_BUDGET_MS = 0.30` (new): the Rapier step (one player body vs. static AABBs) must fit in ≤ 0.30 ms/tick, inside the `Player movement` + `Collision resolution` subtotals of `02` §12.1. Because Rapier's world holds one dynamic body and a few dozen static AABBs, this is comfortably met unless colliders are accidentally added for enemies — the §8.2 prohibition is what protects this budget.

---

## 9. Degradation tiers

### 9.1 The tiers

Four settings: **High, Medium, Low, Auto.** `Auto` (default) starts at High and steps through the ladder (§9.4). High/Medium/Low are also selectable explicitly in settings (`08-ui-ux.md`), and any explicit choice pins the tier (Auto's detector is disabled).

### 9.2 What each tier changes, exactly

Tiers change **only presentation** (§11.5). Values are this document's (§7) unless noted:

| Knob | High | Medium | Low |
|---|---|---|---|
| Render distance cull (§7.5) | 120 m | 80 m | 55 m |
| LOD bias (§7.5) | 1.0 | 1.5 | 2.2 |
| Draw-call budget (§7.1) | 150 | 90 | 60 |
| Triangle budget (§7.2) | 1.5 M | 0.8 M | 0.4 M |
| Overdraw budget (§7.3) | 2.5× | 2.0× | 1.7× |
| Resolution scale (`PERF_RESOLUTION_SCALE`, new) | 1.00 | 0.85 | 0.70 |
| Texture memory §7.6 | 256 MB | 128 MB | 64 MB |
| Particles total (§3 row 10) | 4096 | 2048 | 1024 |
| Particles per effect (§3 row 9) | 64 | 32 | 16 |
| Damage numbers live (§3 row 8) | 64 | 32 | 16 |
| Shadows | on (single cascade) | on (reduced radius, half res) | off |
| Post-processing (bloom/vignette) | on | bloom on, others off | all off |
| Effect density multiplier (`PERF_EFFECT_DENSITY`, new) | 1.0 | 0.6 | 0.35 |

**Not changed by any tier:** enemies alive (250, R-11.14), projectiles alive (900, R-11.14), summons (6, R-5.16), boss adds (12, R-12.12), any spawn budget or rate (R-11.13), any damage/status/ability value, the fixed timestep, and `AI_THINK_INTERVAL_TICKS` (R-11.7). See §11.5.

### 9.3 Detection — the metric, the threshold, the window

The detector watches **smoothed frame time**, not instantaneous frame time, to avoid reacting to a single hitch:

- **Metric:** the **95th percentile** of frame time (`p95FrameMs`) over a sliding window of `PERF_TIER_WINDOW_FRAMES = 180` frames (**3 s**), plus a 30-frame EMA for smoothing. p95 is used rather than mean because a mean hides the stutter that the player actually feels and the tail that prefigures a spiral.
- **Step-down trigger:** `p95FrameMs > PERF_TIER_DOWN_P95_MS = 20.0` ms sustained for one full window (180 frames).
- **Escalation:** if the tier is already Low and the trigger fires again, §1.3 escalation 2 (lower resolution scale) applies, then escalation 3.

### 9.4 The hysteresis rule (anti-oscillation)

Asymmetric: **step down fast, step up slow.**

- **Down:** one bad 3 s window at the current tier steps down immediately (high → medium, medium → low). Lowering quality must never lag the stutter.
- **Up:** step up requires `PERF_TIER_UP_HOLD_FRAMES = 600` frames (**10 s**) of continuous `p95FrameMs < PERF_TIER_UP_P95_MS = 15.0` ms (note the gap between the 15 ms up-threshold and the 20 ms down-threshold — the dead band is the hysteresis), **and** at least `PERF_TIER_COOLDOWN_FRAMES = 1800` frames (30 s) since the last tier change. The cooldown prevents a machine hovering at a boundary from flapping.
- **Pinning:** an explicit High/Medium/Low selection disables both directions until the player changes it.

### 9.5 The correctness rule — gameplay is identical across tiers

**Binding:** the set of simulated entities, their AI, spawn budgets, damage, status effects, ability behaviour, timing, and RNG draw order MUST be byte-identical across High/Medium/Low/Auto for the same input tape. A tier changes **only** what is drawn and how much of it, never what is simulated.

- Rationale: the replay/determinism contract (R-16.5, R-16.8) hashes simulated ticks. If a tier changed the sim, the state hash would depend on the host machine, and the replay test (charter §2.6) would be meaningless. A tier is therefore a **render-configuration mutation only**, applied at the `render`/`services` boundary and never reaching `sim` (`render` never writes sim state, charter §2.3).
- Enforcement: the `sim` module has **no import path to the tier value**; the tier is read only by `render` and `services`. The architecture test (`10-modules.md`) and the determinism test (`14-testing.md`) both fail if the sim's state hash differs between two runs of the same input tape under different tier settings.

---

## 10. The representative stress scene

**This is the single repeatable worst case against which every performance claim in this project is measured, and the scene `14-testing.md` automates.** It is defined precisely enough to build.

| Field | Definition |
|---|---|
| **Mode / region** | Survival mode (`RUN_MODE_SURVIVAL`, R-1.12) on `region_verdant_outer`'s arena (`ARENA_EXTENT_MAIN`, 140 × 140 m, R-2.3), no portal, no gate. |
| **Seed** | Fixed `runSeed = 1` (deterministic, R-1.2, R-16.5). |
| **Player build** | Fixed loadout: `fireball` at level 5 (single-target projectile), one 4-projectile fan ability (spread, R-5.10), one **persistent zone** ability (AoE cadence, R-5.13), one **summon** ability at cap 6 (R-5.16), and the creature ultimate on manual cooldown (R-5.15). This maximises projectiles, zones, summons, and VFX simultaneously. |
| **Enemy mix and count** | Held at the concurrency cap **250** (`MAX_ENEMIES_ALIVE`, R-11.14), archetype distribution per the Survival weight column of R-11.16 (basic 35 / fast 25 / tank 15 / ranged 15 / explosive 10). |
| **Elites** | One `elite_alpha` alive at all times (promoted, R-11.18), plus a survivor elite wave every `SURVIVAL_ELITE_PERIOD_S = 60` s (R-1.12). |
| **Boss load** | One periodic boss invoked at t = 60 s (R-1.12) so a 3-phase FSM, telegraph VFX, hazards, and `BOSS_SUMMON_CAP = 12` adds (R-12.12) are all live mid-measurement. |
| **Projectile load** | Drive player abilities to hold **≥ 600 live projectiles** on average with peaks at the **900** cap (`MAX_PROJECTILES_ALIVE`, R-11.14); enemy ranged projectiles (`ranged_spitter`, R-11.11) contribute. |
| **Effect density** | All four abilities firing continuously; total live particles driven to the **High-tier cap** (§3 row 10 = 4096). Heavy AoE VFX from explosions (`explosive_bloom`, R-11.10) and the boss signature. |
| **Hazards** | Region-1 hazard set (none, R-13.8) — the scene stresses entities/VFX, not hazard ticks. |
| **Duration** | 10 s warmup (spawn ramp and pools reach steady state) then a **120 s measured window** (`t = 10 s … 130 s`). 120 s crosses two survivor elite waves and the boss enrage timer context, and is long enough to expose a slow leak. |
| **Input** | A fixed recorded input tape through the replay harness (`stepSimulation`, R-14.12; charter §2.6) — the *same* tape every run, so the scene is deterministic and CI-able. |
| **Tiers measured** | The scene is measured at **High** (the pass/fail gate in §13) and re-measured at Low (to confirm the ladder actually buys headroom). |

Everything in this table is scriptable from existing content and rules; the scene needs no content the MVP does not already ship (init brief §20).

---

## 11. Measurement and the profiler

### 11.1 Metrics to track

Per int brief §16.5, plus what this document needs:

| Metric | Collected as | Source |
|---|---|---|
| Frame time (total) | `p50/p95/p99` over the rolling window | `performance.now()` delta at frame boundaries |
| Frame time by phase | sim / render-submit / GPU / animation / VFX / audio / profiler | `performance.mark`/`measure` pairs (§11.2) |
| Sim time (per tick, and per frame when multi-tick) | mean + p95 ms | tick-boundary marks |
| Render time | scene-update ms + submits | render-layer marks |
| Active entities | count | read-only sim counters |
| Active projectiles | count | read-only sim counters |
| Draw calls | `renderer.info.render.calls` | three.js |
| Triangles | `renderer.info.render.triangles` | three.js |
| Memory | `performance.memory.usedJSHeapSize` (Chromium) / leak trend where unavailable | browser |
| Pool utilisation | `liveCount / capacity` per pool (§5.1) | `sim/pools`, `render` pools |
| Grid query cost | `grid.queryMs` aggregate | §4.5 |
| Overflow counters | drops per cap, `pool.grow`, `sim.hotPathAllocs` | §3, §5.3, §6.3 |

### 11.2 Collecting without perturbing

- **Marks, not allocations.** Phase timing uses `performance.mark`/`performance.measure` around coarse phase boundaries (once per phase per frame), never per entity, and writes results into a **fixed-size ring buffer** of numbers (§6.1: no allocation, no strings). Aggregation (percentiles) runs off the ring buffer on a low cadence, not per frame.
- **Sampled, not every frame for expensive metrics.** Heap and pool utilisation are sampled at ~2 Hz; frame-time percentiles update every frame from the ring buffer.
- **The overlay is the only consumer.** Nothing in the hot path formats or displays a metric; the hot path only writes a number into the ring buffer.

### 11.3 The in-game overlay and its toggle

A dev overlay draws the metrics table (frame time sparkline, phase breakdown, entity/projectile counts, draw calls, triangles, heap, per-pool utilisation, overflow counters). **Toggle:** the `F3` key, and the URL flag `?perf=1` (so an automated Playwright run can force it on or leave it off). The overlay is **off by default** and is a `render`/`ui` surface; it is excluded from shipping builds unless the dev flag is set. Cost with it on is the `PERF_PROFILER_BUDGET_MS = 0.05` line in §2.1.

### 11.4 Gameplay code never reads the profiler

**Binding: the profiler is write-only from the sim's perspective.** Sim systems increment plain counters in a `PerfCounters` struct (owned by `L0 core`, readable by the overlay); they never read a metric, never branch on frame time, never let measured cost change behaviour. The dependency direction is one-way — `sim` → counters, overlay → counters — and there is **no** `sim` → profiler-overlay path. A system that read frame time to change its work would be a determinism defect (R-16.3 forbids even reading a wall clock inside `sim`) and is caught by the architecture test.

### 11.5 Relationship to the tier detector

The tier detector (§9.3) is the one legitimate *reader* of frame time, and it lives in `services`/`render`, **outside** the sim. It reads `p95FrameMs` and mutates a render configuration; it never touches a sim value (§9.5). This keeps "the game measures itself" and "the game simulates deterministically" as two non-overlapping concerns.

---

## 12. Performance acceptance criteria

These are the numeric gates `14-testing.md` automates against the §10 stress scene. All must hold **simultaneously** for the full 120 s measured window, on the target machine class, at the **High** tier.

| # | Criterion | Threshold |
|---:|---|---|
| A1 | Mean frame rate | **≥ 58 FPS** over the window (≤ 17.2 ms mean) |
| A2 | Frame-time p95 | **≤ 20.0 ms** (`PERF_TIER_DOWN_P95_MS`) |
| A3 | Frame-time p99 | **≤ 33.3 ms** (a dropped frame may occur, rarely) |
| A4 | Dropped-frame budget | **≤ 1%** of frames > 33.3 ms |
| A5 | Sim time (per tick) p95 | **≤ 5.50 ms** (`PERF_SIM_BUDGET_MS`, §2.1) |
| A6 | Rapier step | **≤ 0.30 ms**/tick (§8.5) |
| A7 | Draw calls | **≤ 150** (§7.1, High) |
| A8 | Triangles | **≤ 1,500,000** (§7.2, High) |
| A9 | Hot-path allocations | **= 0** (`sim.hotPathAllocs`, §6.3) |
| A10 | Pool growth events | **= 0** (`pool.grow`, §5.3) |
| A11 | Overflow counters | reported non-negative, and **no correctness-breaking drop** (damage instances never dropped, §5.3) |
| A12 | Hold duration | A1–A11 hold for the **entire 120 s window**, and across **3 consecutive runs** of the scene (no run-to-run regression beyond noise) |

**Long-session memory criterion (the leak check).**

| # | Criterion | Threshold |
|---:|---|---|
| L1 | Continuous-run heap growth | After a **30-minute** uninterrupted stress-scene run, `usedJSHeapSize` growth **≤ 5 MB** (`PERF_GC_HEAP_GROWTH_MAX_MB`) relative to the t = 10 s baseline |
| L2 | Pool-cycle stability | Over **10 wave cycles**, live pool counts return to baseline between waves — no monotonic growth (§5.5) |
| L3 | Region-transition stability | Heap after 3 region transitions (cycles) does not exceed heap after 1 (pools retained, not reallocated, R-13.5) |

A failed L-gate blocks release; a failed A-gate blocks the phase it gates in `15-roadmap.md`.

---

## 13. Known risks and the mitigation plan

| # | Risk (what blows the budget) | Mitigation | The measurement that catches a regression |
|---:|---|---|---|
| R1 | **Many enemies steering** — separation is per-neighbour work for up to 250 enemies. | Think staggered over `AI_THINK_INTERVAL_TICKS = 6` and per-entity modulo (R-11.7); separation via grid radius query at `SEPARATION_RADIUS_M = 0.9 m` (R-11.8); `06` §4.3 budget statement bounds queries/tick. | `sim` AI subtotal + `grid.queryMs` (§11.1); gate A5. |
| R2 | **Projectile count** — 900 projectiles motion + collision every tick. | Custom collision (never Rapier bodies, §8.2); grid broad phase; cheap sphere probe `PROJECTILE_PROBE_RADIUS_M` (R-2.7); dropped at cap (R-11.14). | `Projectiles` subtotal; projectile drop counter (§3 row 5); gate A5. |
| R3 | **Damage numbers** — hundreds of floating labels. | Pooled + capped at 64 live (§3 row 8); batched/instanced text; older numbers age out; low tier cuts to 16. | `PERF_DAMAGE_NUMBERS_LIVE_MAX` eviction count; render-submit ms; gate A9. |
| R4 | **Effect spam / overdraw** — AoE + explosion VFX stacking additively. | Global particle cap 4096 + per-effect 64 (§3 rows 9–10); overdraw ≤ 2.5× (§7.3); effect-density multiplier per tier (§9.2). | GPU frame ms + active-particle count; gate A2/A3. |
| R5 | **Boss summons** — a phase spawning 12 adds on top of 250. | `BOSS_SUMMON_CAP = 12` (R-12.12) bounded by the global cap (R-11.14); spawn deferred, never bursts past the cap. | Enemy-count spike + sim ms around summon ticks; gate A5. |
| R6 | **GC pauses from hot-path allocation.** | Allocation discipline §6; all pools preallocated §5.4; event ring buffer §6.1. | `sim.hotPathAllocs` = 0 (gate A9); heap-growth trend (gate L1); long-task observation. |
| R7 | **Overdraw from large telegraph fills.** | Telegraphs bounded in area/alpha (§7.3); `reduceMotion` halves framing (R-4.6) and shake is pure render (R-4.5). | GPU frame ms; gate A3. |
| R8 | **Frame hitches crossing region transitions** (arena rebuild). | Pools retained (R-13.5); static grid built at load; the transition is a discrete state (R-1.14), not a steady frame. | Region-transition frame-time spike in the profiler; gate L3. |

---

## 14. Traceability

Each in-scope `R-` ID mapped to the section here that implements it and the module/file that will own it.

| R-ID | Section in this doc | Owning module/file |
|---|---|---|
| R-1.1 (timestep base) | §2.1 | `core/time`, `services/clock/SimLoop.ts` |
| R-2.9 (physics authority) | §8 | `sim/physics` (Rapier adapter), `03` §Collision |
| R-2.10 (spatial hash, cell 4.0 m) | §4.1, §4.3 | `sim/spatial/SpatialHash.ts` (`02` §13), `sim/spatial` (`07` §13) |
| R-2.11 (ascending-index order) | §4.2, §4.4 | `sim/spatial`, `sim/ecs` |
| R-2.12 (render interpolation) | §2.1, §2.3 | `sim/snapshot` (alpha), `render` blend |
| R-5.1 (active slots → zone bound) | §3 row 13, §4.5 | `sim/systems/AbilitySystem.ts` |
| R-5.6 (targeting queries) | §4.4 | `sim/systems/TargetingSystem.ts` |
| R-5.16 (summon cap) | §3 row 3 | `sim/pools/PoolRegistry.ts`, `sim/systems/AbilitySystem.ts` |
| R-7.7 (reset on pool reclaim) | §5.2 | `sim/pools` `reset()`, `sim/ecs/Entity.ts` |
| R-7.9 (cull distance, not tier) | §7.5 | `sim/systems/CleanupSystem.ts` |
| R-8.1 (status instances/entity) | §3 row 12 | `sim/ecs` (`StatusEffects` inline row) |
| R-11.7 (think cadence) | §2.2, §9.2 | `sim/systems/EnemyAISystem.ts` |
| R-11.14 (enemy/projectile caps) | §3 rows 1–5, §5.5 | `sim/pools/PoolRegistry.ts`, `sim/systems/SpawnSystem.ts` |
| R-11.15 (spawn rejection queries) | §4.4 | `sim/systems/SpawnSystem.ts` |
| R-11.18 (elites) | §10 | `sim/systems/SpawnSystem.ts` |
| R-12.12 (boss summon cap) | §3 row 4 | `sim/systems/BossSystem.ts` |
| R-13.5 (pools retained on transition) | §5.4, §12 L3 | `sim/pools/PoolRegistry.ts` |
| R-14.1 (frame loop / accumulator) | §2.3 | `services/clock/SimLoop.ts` |
| R-14.2 (sub-step clamp) | §2.3 | `services/clock/SimLoop.ts` |
| R-16.5 / R-16.8 (state hash) | §6.3, §9.5 | `sim/hash` |
| R-16.7 (handles, generations) | §4.2, §5.2 | `sim/ecs/Entity.ts` |
| R-18.4 (cap saturation behaviour) | §3 rows 1, 5 | `sim/systems/SpawnSystem.ts`, `sim/systems/ProjectileSystem.ts` |
| R-18.17 (pool exhaustion) | §3, §5.3 | `sim/pools/PoolRegistry.ts` |

---

## 15. What this document does not own

- **The per-subsystem sim millisecond breakdown** (the rows that sum to `PERF_SIM_BUDGET_MS`) → `02-simulation.md` §12.1. This document owns only the **binding total** and the gates.
- **The damage pipeline, status stacking, targeting definitions, zone semantics, collider shapes** → `03-combat.md`. This document owns the **capacities** of their pools, not their mechanisms.
- **Enemy archetypes, behaviour modules, the spawn director, steering behaviour** → `06-enemies-bosses.md`. This document owns the **caps and the cost model**, not the behaviour.
- **The static-obstacle grid's construction, arena authoring, decoration set** → `07-world-stages.md` §3.3. This document owns its **allocation strategy** and draw budget.
- **Rendering strategy, instancing *technique*, VFX art, camera feel, audio playback** → `09-presentation.md`. This document owns the **numbers** `09` must satisfy (§7) and the tier knobs.
- **Module map and boundary enforcement** (where the pools/grid/profiler physically live) → `10-modules.md`.
- **Content schema and validation** (including budget-value validation at load) → `11-content-schemas.md`.
- **The test harness, the automated gates, the CI wiring** for §12/§13 → `14-testing.md`.
- **The phase exit gates that reference these numbers** → `15-roadmap.md`.

This document owns only: the frame budget and its decomposition, the consolidated cap table, the spatial-grid specification and query API, the pool framework and capacities, the allocation-discipline rules, the render-cost numbers, the physics scope, the degradation tiers and detector, the stress-scene definition, the profiler, the acceptance criteria, and the performance risk plan.

---

## Deferred (needs a decision)

One line each; the minimal default used inline is marked `[DEFAULT — OPEN-QUESTIONS]`.

1. **Exact GPU-vs-CPU split attribution.** §2.1 attributes 6.00 ms to the GPU and treats CPU phases separately, but browsers expose GPU timing inconsistently (`EXT_disjoint_timer_query_webgl2` is not universally available). `[DEFAULT — OPEN-QUESTIONS]` infer GPU time as `totalFrame − (sim + render-submit + animation + VFX + audio)` when no timer query is available. **Needs a decision** on whether to gate on inferred GPU time or on total frame time only.
2. **Whether the Low tier may drop simulation caps on genuinely incapable hardware.** §9.5 forbids it (gameplay identical across tiers) to protect the replay hash. `[DEFAULT — OPEN-QUESTIONS]` never change sim caps; degrade presentation only. **Needs a decision** if a future "potato mode" that lowers `MAX_ENEMIES_ALIVE` is ever wanted — it would require an explicit rulebook carve-out and a hash-domain change.
3. **Particle simulation location (CPU vs GPU).** §2.1 budgets VFX update on the CPU; GPU particle systems (instanced point sprites updated in a shader) would move that cost. `[DEFAULT — OPEN-QUESTIONS]` CPU simulation for determinism-adjacent simplicity and debuggability. **Needs a decision** in `09-presentation.md`.
4. **The stress scene's exact projectile-driving script.** §10 specifies the target projectile load and the loadout but not the exact input-tape key sequence. `[DEFAULT — OPEN-QUESTIONS]` a synthetic auto-aim tape generated at test load. **Needs a decision** when `14-testing.md` records the tape.
5. **Auto-tier default and starting tier.** §9.1 defaults to Auto starting at High. `[DEFAULT — OPEN-QUESTIONS]` Auto → High start. **Needs a decision** if a slower-start policy (Auto → Medium) is preferred for unknown hardware.
6. **`performance.memory` availability outside Chromium.** §11.1's heap metric relies on a non-standard Chromium API. `[DEFAULT — OPEN-QUESTIONS]` gate L1 (leak check) on Chromium only; other engines run A-gates without heap sampling. **Needs a decision** on an alternative heap proxy (e.g. pooled live-count stability as the cross-engine leak signal).