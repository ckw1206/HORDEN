# 13 — Performance

**Status:** authoritative for performance; complete for MVP.
**Physics:** Rapier is **not adopted** (`DECISIONS.md` D-90): the player capsule is a custom kinematic controller (`R-2.9`'s amendment). Where text below names Rapier, read the kinematic controller; no physics engine is installed.
**Owner layer(s):** cross-cutting — owns the **L2 `sim`** per-tick budget and the **L4 `render`** per-frame budget, and the pooling, spatial-partitioning, and degradation mechanisms that make both hold. Consumes `L0 core` contracts (time, ids, math) and constrains `L1 content` (budget validation at load).
**Depends on:** `DESIGN-CHARTER.md` (binding: §2.1 fixed timestep + accumulator clamp, §2.3 layer model, §2.9 physics authority, §3 house style), `01-core-rules.md` (all numbers; this doc cites `R-*` and restates none), `docs/horden_spec_and_development_plan_init.md` §16 (performance architecture) and §20 (MVP ceiling), `02-simulation.md` (§12 tick budget, §4.4 entity memory layout, §3.2 accumulator clamp), `03-combat.md` (damage-instance/zone/projectile pooling mechanisms, collider shapes), `06-enemies-bosses.md` (spawn director, steering cost, enemy caps), `07-world-stages.md` (§3.3 static-obstacle grid, decoration draw budget).
**Rule IDs owned:** **no new `R-*`** (the rulebook owns every `R-` number). This document owns the **performance tunables** that `02` §12.1 (tick budget), `02` Deferred item 2 (UI heartbeat rate), `03` (Deferred items 2–3, §Zone cap), `06` §06.1.2, and `07` §13 explicitly defer to it. Those tunables use `PERF_*` and `POOL_*` names and are each marked **new (this document)** where introduced.

---

## 1. Purpose, the target, and the method

### 1.1 The target

The init brief §16 fixes the target: **smooth 60 FPS on a modern desktop browser, with graceful degradation on lower-end devices.** 60 FPS means a **frame budget of 16.67 ms** (`1 / 60 s`, the same `TICKS_PER_SECOND` base as the sim, R-1.1). The frame budget is spent every frame, no exceptions; §12 sets the pass/fail gates against it.

The budget is enforced by **measurement, not hope.** A number in a table is a contract that `14-testing.md` automates against the §10 stress scene; a budget that is not measured on that scene does not exist. Every claim in this document is expressed as a millisecond target, an entity count, or a pass/fail threshold, and every one of them is observable through the §11 profiler.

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

1. **The auto tier steps down** (high → medium → low) as the §9.3 detector fires, shedding **presentation** cost only.
2. If the low tier still misses budget, the **renderer lowers resolution scale** first (the cheapest, most legible knob) down to the low-tier floor.
3. If it still misses budget, the game runs in a **sustained-degradation mode**: the sim stays at full fidelity (gameplay is identical, §11.5) while the renderer draws fewer *visible* instances and effects; the frame rate is allowed to fall but the simulation never drops ticks and never changes behaviour.

At no point does degradation change a simulation cap, a damage number, a spawn budget, or any gameplay outcome. The rule that **only presentation degrades** is a correctness requirement (§11.5), not a preference, because the replay/determinism contract (R-16.5, charter §2.6) is defined on simulated ticks, which must not depend on the host machine.

---

## 2. The frame budget breakdown

### 2.1 How 16.67 ms is split

The frame is one render frame. In steady state one render frame runs exactly **one** sim tick (60 Hz both sides), so the figures below describe the **1-tick frame**. Per-item targets, all in milliseconds, with the entity-count scaling called out:

| Phase | Budget (ms) | Scales with entity count? | Notes |
|---|---:|---|---|
| **Simulation tick** | **≤ 5.45** | **Yes — strongly** | Whole fixed step; subdivided in §2.2, adopted from `02` §12.1, which owns the per-subsystem rows and their sum. |
| Render submission (three.js scene update, transform interpolation, instance-buffer writes, draw-call assembly) | ≤ 2.50 | **Yes** | One `InstancedMesh` buffer write per mesh kind, not per entity (§8.4). |
| GPU frame (rasterization: world, units, VFX, UI composite) | ≤ 6.00 | Yes (triangles, overdraw, fill) | Measured as GPU time where available, else inferred from total frame time minus CPU phases. |
| Animation (skinning + instanced motion) | ≤ 0.60 | Yes | Scales with *visible* animated instances only (§11.1). |
| VFX update (CPU particle simulation, decal/afterimage updates) | ≤ 0.50 | **Yes** | Bounded by `PERF_PARTICLES_TOTAL_MAX` (§4). |
| Audio (bus mixing, one-shot voice scheduling) | ≤ 0.15 | Weakly | Spikes on boss telegraphs; bounded by voice cap. |
| Profiler/overlay | ≤ 0.05 | No | Only when the overlay is on; off-cost is effectively zero (§11.3). |
| **Headroom (1-tick residual)** | **1.42** | — | Not a phase. It is the **unspent remainder of the 1-tick frame** — 16.67 − 15.25 — so it is *derived*, not allocated, and it is **not additive capacity**. It absorbs jitter and GC-adjacent spikes **within** the 1-tick frame; it cannot fund a second sim sub-step (§2.3). |
| **Total** | **16.67** | | `1 / TICKS_PER_SECOND`, R-1.1. |

The seven phase lines sum to **15.25 ms** (5.45 + 2.50 + 6.00 + 0.60 + 0.50 + 0.15 + 0.05), so the residual is 16.67 − 15.25 = **1.42 ms**. The headroom row is that same residual, restated — it is not a budget line that can be spent twice. The per-line targets are **1-tick-frame** figures, and the Total row describes a frame running **exactly one** sim tick: in a multi-tick frame, only the sim line scales and the frame is over budget by construction (§2.3).

`PERF_SIM_BUDGET_MS = 5.45` is **not a new tunable** — it is the binding cap over `02` §12.1's per-subsystem rows, whose sum and its derivation `02` §12.1 owns; if `02` changes its `Sim total`, this cap conforms to it (AGENTS.md §1). `PERF_RENDER_SUBMIT_BUDGET_MS = 2.50`, `PERF_GPU_BUDGET_MS = 6.00`, `PERF_ANIMATION_BUDGET_MS = 0.60`, `PERF_VFX_BUDGET_MS = 0.50`, `PERF_AUDIO_BUDGET_MS = 0.15`, `PERF_PROFILER_BUDGET_MS = 0.05`, and `PERF_HEADROOM_MS = 1.42` are **new (this document)**.

### 2.2 The sim tick, subdivided (consistent with `02` §12.1)

The sim line is the sum of the per-subsystem targets fixed in `02` §12.1. This document **adopts that subdivision unchanged** and does not restate individual rows — the single authority for the per-subsystem milliseconds is `02` §12.1, and its `Sim total` is the sim line above. What this document adds is the *binding* status of that number: if the stress-scene p95 of the sim phase exceeds `PERF_SIM_BUDGET_MS`, the gate in §12 fails.

Two properties of the sim line are owned here and not by `02`:

- **Scaling shape.** Sim cost is dominated by AI steering, projectile motion/collision, and collision resolution, each of which is `O(cells + candidates)` via the grid (R-2.10), **not** `O(entities)`. Cost therefore grows sub-linearly with enemy count up to the hard cap, and the caps (R-11.14) are what bound it, not the frame budget alone.
- **Think staggering.** Enemy AI think is spread by `AI_THINK_INTERVAL_TICKS` (R-11.7) and `entityIndex % AI_THINK_INTERVAL_TICKS`, so per-tick AI cost is bounded by `MAX_ENEMIES_ALIVE / AI_THINK_INTERVAL_TICKS × k̄` (the `06` §4.3 statement). This document adds no new cadence constant; it *requires* that the stagger remain in place, because without it a single tick spikes far past `PERF_SIM_BUDGET_MS`.

### 2.3 The multi-tick frame case, and why the accumulator clamps

The frame loop accumulates real elapsed time and runs `n = floor(accumulator / tickDuration)` ticks, rendering with interpolation factor `alpha` (R-14.1, R-2.12). The accumulator is clamped per frame by the rulebook's accumulator-clamp rule, **excess time discarded, never carried (R-14.2)** — this document cites that rule and does not restate its bound.

Consequences this document owns:

- **Steady state is 1 tick per frame.** At 60 FPS the render frame and the sim tick are 1:1; the frame budget above is the 1-tick frame.
- **A 2-tick frame is over budget by construction.** Only the sim line scales with tick count, and the 15.25 ms 1-tick total **already contains one 5.45 ms sim line** (§2.1), so the derivation must subtract that line before adding two: `15.25 − 5.45 + (2 × 5.45)` = `9.80 + 10.90` = **20.70 ms** against the 16.67 ms budget — **4.03 ms over**, not "recovered" by headroom. The 2-tick sim cost is 10.90 ms against a 9.80 ms non-sim frame, where the non-sim part of a 2-tick frame stays 9.80 ms because only the sim phase repeats. `PERF_HEADROOM_MS` is already *inside* the 15.25 ms of lines above it (§2.1): it is the residual of the 1-tick frame, so spending it on a second sub-step would double-count the same 1.42 ms. There is therefore **no intra-frame path back to 60 FPS once a frame runs 2 ticks**: the tick is already spent.
- **This is exactly why the accumulator clamps rather than catches up.** Forcing `n` down to the clamp bound and discarding the remainder (**R-14.2**) is the mechanism that stops a missed frame from compounding: a frame that runs `n` ticks costs `n × PERF_SIM_BUDGET_MS` of sim, so an unclamped catch-up would schedule *more* work into the very frame that is already late — the spiral of death. The clamp converts a missed frame into discarded wall-clock time (the sim runs slower than real time, gameplay is unchanged) instead of into an ever-growing tick backlog.
- **Sustained 2+ tick frames mean the process is already below 60 FPS** (frame time > 16.67 ms), because the accumulator only reaches 2 ticks when the real frame took longer than one tick's worth of wall time. Headroom cannot fix that; **only the degradation ladder (§11) can**, and it fixes it on the *render/GPU* lines, leaving the sim line at full fidelity so gameplay stays identical.
- **A ≥ 3-tick frame** (> 33 ms real) falls through the tier ladder to §1.3 escalation 2 (resolution scale). The clamp bound (R-14.2, cited not restated) is the worst case the accumulator admits; it is a hitch to be *survived*, never a steady state — the clamp guarantees the sim never tries to run an unbounded catch-up burst (charter §2.1).

**Why headroom exists, in one line:** the sim and the render both have a tail (jitter, occasional spikes), and 16.67 ms is a *mean* target; the 1-tick residual converts a small tail into a still-on-time frame instead of a missed one. It buys tolerance **within** the 1-tick frame — it does not buy a second tick.

---

## 3. The entity and object caps (single consolidated table)

**This is the only place an implementer should have to look for a cap.** Every cap the game enforces — concurrency, live-count, per-effect, and pool capacity — is listed here with its value, its source (a cited rulebook `R-` or **new (this document)**), the pool that backs it, and the overflow policy.

| # | Cap | Value | Source | Backing pool | Overflow policy |
|---:|---|---|---|---|---|
| 1 | Enemies alive (`Enemy`-store rows; summons structurally out (`R-5.16`), materialised boss in (`R-12.1`)) | see R-11.14 | **R-11.14** `MAX_ENEMIES_ALIVE` | `POOL_ENEMY_CAPACITY` (R-11.14) | At cap: **spawns pause, budget accumulator holds (clamped)** — the director defers, drops nothing (R-11.14, R-18.4). |
| 2 | Enemy pool capacity | see R-11.14 | **R-11.14** `POOL_ENEMY_CAPACITY` | — | Pool exhaustion: request **dropped + counted** (R-18.17). Room above `MAX_ENEMIES_ALIVE` covers summons + boss adds. |
| 3 | Summons (player-owned) | see R-5.16 | **R-5.16** `SUMMON_MAX_ACTIVE` | shares `POOL_ENEMY_CAPACITY` | Beyond cap: **replace the oldest summon** (R-5.16). |
| 4 | Boss adds living | see R-12.12 | **R-12.12** `BOSS_SUMMON_CAP` | shares `POOL_ENEMY_CAPACITY` | Additionally bounded by cap #1 (R-12.12); at the global cap the summon is deferred. |
| 5 | Projectiles alive | see R-11.14 | **R-11.14** `MAX_PROJECTILES_ALIVE` | `POOL_PROJECTILE_CAPACITY` = `MAX_PROJECTILES_ALIVE` (**new**, this doc §5.5) | At cap: **new spawns dropped + counted**, never recycle a live one (R-11.14, R-18.4). |
| 6 | Zones (persistent AoE) alive | 64 | **new (this document)** `POOL_ZONE_CAPACITY`, the production zone store's capacity (`DECISIONS.md` D-480) — `03` §8 (Area effects and persistent zones) defers it here | `POOL_ZONE_CAPACITY` = 64 | Pool exhaustion: **drop spawn + count** (R-18.17); live count is transitively bounded by the active-slot cap (R-5.1) × zones-per-ability. |
| 7 | XP orbs live | 600 (soft) | **new (this document)** `PERF_ORB_LIVE_SOFT_CAP` | `POOL_ORB_CAPACITY` = 768 (**new**) | At soft cap: **oldest uncollected orb is force-collected** to the player (no XP lost) rather than dropped; pool exhaustion drops + counts. The soft cap is not built: today an orb is dropped and counted only at pool exhaustion. |
| 8 | Damage numbers live | 64 | **new (this document)** `PERF_DAMAGE_NUMBERS_LIVE_MAX` (cap is perf; the widget is `08-ui-ux.md`) | `POOL_DAMAGE_NUMBER_CAPACITY` = 128 (**new**) | At cap: **newest dropped + counted**; existing numbers age out. Not built (§5.6 item 7). |
| 9 | Particles per effect | 64 | **new (this document)** `PERF_PARTICLES_PER_EFFECT_MAX` | shares `POOL_PARTICLE_CAPACITY` | Excess spawn requests per effect are dropped; the effect plays at reduced density. Not built (§5.6 item 6). |
| 10 | Total live particles | 4096 | **new (this document)** `PERF_PARTICLES_TOTAL_MAX` | `POOL_PARTICLE_CAPACITY` = 8192 (**new**) | At cap: **oldest particle recycled** (age-based eviction) + counted. Not built (§5.6 item 6). |
| 11 | Damage instances (pipeline) | 2048 | **new (this document)** `POOL_DAMAGE_INSTANCE_CAPACITY` — `03` Deferred item 2 defers it here | `POOL_DAMAGE_INSTANCE_CAPACITY` = 2048 | **Grow on exhaustion** (the single exception to drop-on-exhaustion). See §5.3. |
| 12 | Status instances per entity | see R-8.1 | **R-8.1** `STATUS_MAX_INSTANCES` | inline `STATUS_MAX_INSTANCES`-row array per entity (not pooled; `02` §4.4) | Stacking rules evict oldest (R-8.4); never a pool overflow. |
| 13 | Player active ability slots | see R-5.1 | **R-5.1** `SLOTS_ACTIVE_MAX` | — | Value is the rulebook's (R-5.1); drives the zone/projectile live bound. Not a pool. |
| 14 | Spatial-grid dynamic cells | (derived) | **R-2.10** `SPATIAL_HASH_CELL_M` | `Grid` bucket arrays (**new**, §5) | Buckets are preallocated to the arena's max cell occupancy; see §5.5. |

### 3.1 Reconciliation note — `02` §12.2 and `06` §06.1.2

`02` §12.2 and `06` §06.1.2 both list the same rulebook caps as *echoes* and both state they add none. This table **agrees with both**: rows 1–4 and 11 reproduce their values by citing the same `R-` IDs; the caps they classify as the rulebook's are unchanged here. Rows 5–11 add the pool **capacities** that `03` and `02` explicitly deferred to this document; they are marked **new (this document)** and do not alter any rulebook value. Where `03` said the projectile pool capacity is "governed by the projectile cap" (R-11.14), row 5 fixes it as equal to that cap and notes it.

---

## 4. Spatial partitioning

### 4.1 One dynamic grid, one static grid

- **Dynamic entity grid (broad phase).** `R-2.10` fixes the structure: a **uniform grid of cell size `SPATIAL_HASH_CELL_M`**, keyed by XZ cell, **rebuilt each tick**. It stores every live `Transform`-store row that is not `DYING` or invulnerable (player, enemies, summons; projectiles and orbs are not inserted) and is the *only* broad phase the sim uses for targeting (R-5.6), collision (R-5.11), separation (R-11.8), zone membership (`03` §8, Area effects and persistent zones), hazard contact, and spawn rejection (R-11.15). No system may iterate all entities to find neighbours when a radius query suffices (R-2.10).
- **Static obstacle grid.** `07` §3.3 fixes a **second, separate** grid for immutable static geometry (obstacle AABBs, platform AABBs, arena walls), built **once at region load**, same cell size `SPATIAL_HASH_CELL_M` (R-2.10), never rebuilt. Queries that ask "what *static* geometry is near (x,z)" — steering avoidance (R-11.8), projectile world-hit (R-5.11), LoS rays (R-5.7), spawn rejection (R-11.15) — read the static grid.

**These are two distinct structures with the same cell size, not one merged structure.** Rationale (and the reconciliation with `07` §3.3, which owns the static grid): the dynamic grid is a *rebuild-every-tick bucketing of all movers*; the static grid is a *build-once bucketing of a fixed set*. Merging them would force the static AABBs to be re-inserted every tick for no benefit and would make the static occupancy unshareable between the sim (steering/projectiles) and the player's kinematic controller. Same cell size keeps radius queries across both grids comparable and lets a caller sample both at one coordinate. `07` §13 defers "static-grid allocation" to this document; §5.5 below sets it.

### 4.2 What is stored per cell

Each dynamic cell bucket (`SpatialHashGrid`, `sim/spatial/spatial-hash`) is an array of `SpatialEntry` records — the packed `R-16.7` handle plus the entry's `x`, `z` at insert time. The buckets and the entry records are created once and reused: `clear()` empties the occupied buckets in place, and `insert()` borrows a pooled entry. The static grid stores **obstacle-record indices**, not handles (static geometry is not an entity).

A radius query writes its candidates into a caller-owned, reused `CandidateBuffer`, deduplicated and ordered ascending by entity index by a stable insertion pass (never `Array.sort`) — that ordering is what makes weighted-table draws and `random_valid` targeting reproducible (R-2.11, R-5.6, R-16.4).

### 4.3 Rebuild vs. incremental — the decision

**Decision: full rebuild every tick (mandated by R-2.10), by `clear()` then one `insert()` per row (`rebuildSpatialHash`).** Each system that queries the grid rebuilds it before its first query so it reads this tick's positions: `EnemyAISystem`, `TargetingSystem`, `AbilitySystem`'s target gathering, `ProjectileSystem` and `CollisionSystem`, so the grid is rebuilt several times per tick. `R-2.10` states the hover over "rebuilt each tick", so this is **not a new tunable** — the rulebook fixes it. This document supplies the *justification* the rulebook's `_Why` leaves implicit, and the cost model:

- **Why rebuild beats incremental here.** The population is almost entirely mobile: at the stress scene, the capped enemy population (R-11.14) moves *every* tick, so an incremental structure (insert/remove on cell crossing) would touch a comparable number of entries to a rebuild while adding per-entry bookkeeping, error surface, and non-determinism risk. A rebuild is a **single linear pass** over contiguous SoA rows, which is cache-friendly and — critically — **order-stable and deterministic** (R-16.4): the same tick's census yields the same buckets on every engine and every replay (R-16.5). Incremental updates would need a tie-break rule to stay deterministic; a rebuild gets determinism for free.
- **Rebuild cost.** `O(n)` over live `Transform` rows per rebuild, a single pass that pushes each row into its cell's bucket. No hashing, no `Map`, no per-cell allocation (§6.1 rules 1 and 4).
- **Rebuild target:** ≤ **0.25 ms**/tick at the reference load. **This is a target owned here, not a `02` §12.1 row — the rebuild is currently UNBUDGETED.** `02` §12.1's fifteen rows contain no rebuild row, and the nearest row, `Targeting (spatial-hash queries)`, is a *query* line (§4.5 below charges it). The 0.25 ms rebuild cost therefore has no budget line of its own.** It is paid from the **1.42 ms `PERF_HEADROOM_MS` residual** (§2.1, §15a.2), which is the only unallocated per-tick CPU in the 1-tick frame. That is honest but tight: the rebuild is 17.6% of all the headroom the frame has, and §15a.2 already records that any future per-tick work competes for the same 1.42 ms. **[ESCALATED to `02`'s owner]** — if the rebuild deserves a row of its own in `02` §12.1, `02` owns that number and this document conforms to it (AGENTS.md §1); this document must not invent it. Until then, treat the 0.25 ms as headroom-funded, and a measured rebuild above 0.25 ms as a **headroom** regression rather than a `02` row overrun.
- **The rebuild/query double-count question, answered plainly.** `grid.queryMs` counts the **grid queries** of §4.4 (`queryRadius`) — the cost charged against `02` §12.1's `Targeting` (0.40) + `Collision` + `Projectiles` subtotals. It does **not** count the per-tick rebuild pass of §4.3. The 0.25 ms rebuild is a separate phase and is deliberately **not** rolled into `grid.queryMs`, so the two are not the same 0.40 ms charged twice: the query counter sits inside `02`'s rows, the rebuild sits against headroom. To keep that distinction measurable rather than asserted, the §11 profiler exposes the rebuild under its **own** counter, `grid.rebuildMs` (§11.1) — separate reporting, and neither counter is a gate of its own (§12's note). **If `02`'s owner instead decides the rebuild belongs inside the `Targeting` row, then `grid.queryMs` must absorb it and `02` must raise that row above 0.40; that is `02`'s call, and it is escalated rather than assumed here.**

### 4.4 Query API

| Query | Signature | Returns | Used by |
|---|---|---|---|
| Radius | `queryRadius(x, z, radius, out: CandidateBuffer): CandidateBuffer` | entries within `radius` on XZ, deduplicated, ascending index | targeting R-5.6, separation R-11.8, explosion R-11.10, zone waves |

`queryRadius` is the only query: nearest, cone and rect selections are made by the caller over its radius candidates (`sim/combat/targeting`). It iterates **only the cells overlapping the query's XZ extent** (plus a one-cell margin so a capsule whose centre is in a neighbouring cell is not missed). Cost is `O(cells overlapped + candidates returned)` — **never** `O(entities)` (`03` §6, Collision; `02` §12.1). It writes into the caller-supplied buffer and allocates nothing.

### 4.5 Measured cost of a typical frame's queries (reference load)

At the §10 stress scene (enemies and projectiles at their R-11.14 caps), a typical tick runs roughly: ~40 radius queries (4 ability targetings firing on their intervals + summon/enemy ability queries), ~250 staggered separation queries (only the tick-modulo cohort, R-11.7), 900 projectile broad-phase probes, plus zone/hazard AABB queries. With `SPATIAL_HASH_CELL_M` cells (R-2.10) the mean candidate set per query is small (open arena, `SEPARATION_RADIUS_M`, R-11.8, ⇒ ≤ ~4 neighbours). Aggregate grid-query cost target: **within the `Targeting` + `Collision` + `Projectiles` subtotals of `02` §12.1**, observable as a `grid.queryMs` counter in the §11 profiler. **§12 gates this only indirectly.** `grid.queryMs` is *reported* (§11.1) but has no dedicated row in §12's gate table (`13` §12 lists A1–A12 and L1–L3; **no gate names `grid.queryMs`**). What catches a query-cost regression is **A5** — sim time per tick p95 ≤ 5.45 ms (`PERF_SIM_BUDGET_MS`, §2.1) — because grid-query cost is inside the sim line; the per-counter breakdown is a *diagnostic*, not a gate. There is deliberately **no** `grid.queryMs ≤ 0.4` gate: 0.40 ms is `02` §12.1's indicative `Targeting` row (an allocation, not a cap), and §1.1's rule that "a budget that is not measured on that scene does not exist" is satisfied by A5, which is measured on that scene. A per-counter gate would also be failable only by `02` moving its row, which this document does not own (see §4.3's escalation and §15). **Consistent with this, §11.1's metric table carries `grid.queryMs` as a reported metric and `grid.rebuildMs` as the separate rebuild counter (§4.3); neither is a gate.**

---

## 5. Object pooling

### 5.1 The pool contract

Every pool implements one generic interface:

```ts
interface Pool<T> {
  readonly capacity: number;          // fixed, set here (§5.5); never mutated at runtime
  readonly liveCount: number;         // read by the profiler for utilisation (§11.1)
  acquire(): T | null;                // null when exhausted (caller applies the overflow policy)
  release(item: T): void;             // returns the item to the free-list
  reset(item: T): void;               // clears every working field (called by acquire, §5.2)
  forEachLive(fn: (item: T) => void): void; // ascending index order (R-2.11)
}
```

The pool primitive and the capacity table live in `sim/ecs/pools` (`pool.ts`, `registry.ts`; `02` §13). Each store preallocates its own pool: `ProjectileStore` (`sim/combat/projectile-store`), the run's orb pool (`RunProgression.orbPool`) and `AbilityZoneStore`. `PoolRegistry` is not populated: `world.pools` lists no kinds. The render-side counterparts (instanced buffers, particle systems) are separate pools in `render` and obey the same contract.

### 5.2 Reset safety — the rule and its failure mode

**Rule (binding): a pooled object MUST be reset to a fully-known default state when it is acquired, not merely when it is released.** `reset()` must assign *every* working field, not a subset, and must never rely on the object already being clean.

- **Failure mode of "release-only" or partial reset:** fields that are not rewritten by the next user of the slot retain the previous life's values and silently corrupt the new one. Concretely, a projectile slot that keeps a stale `hitSet` from its last life would refuse to damage a valid target (R-18.1 applied to the wrong entity); a stale `homingTarget` would steer a fresh projectile toward a dead entity; a stale `velocity` would launch a projectile in the wrong direction; a stale enemy `Target`/`Movement` row would make a fresh spawn chase a wrong position for one tick; a stale `RewardTag` would double-count a reward.
- **Why the handle model already helps but does not suffice:** generation-checked handles (R-16.7) make a *stale handle* unable to match a recycled slot, which kills cross-life identity bugs — but it does **not** clear a copied value (e.g. a position, a scalar timer). Reset-on-acquire is therefore mandatory *in addition to* generation checks.
- **The safety net:** `reset()` is defined per component (`02` §13, `sim/ecs/pools/pool.ts` `reset()`; R-7.7), and `14-testing.md` includes a **pool round-trip test**: every object is acquired, dirtied arbitrarily, released, re-acquired, and asserted equal to a pristine instance field-by-field. A missing `reset` line fails that test, not production.

### 5.3 Capacity-and-growth policy

**Default policy: fixed capacity, no growth.** Every pool is preallocated to its §5.5 capacity when it is built (§5.4) and never allocates again during the run (init brief §16.2; R-18.17). At capacity, the pool returns `null` from `acquire()` and the **caller applies the overflow policy from the §3 table** — drop+count for most pools, replace-oldest for summons, force-collect for orbs. No pool except #11 (damage instances) grows.

**The one exception — the damage-instance pool (#11).** `03` fixes that damage instances are "pooled, never dropped". Dropping a damage instance would change combat arithmetic and break determinism; growing allocates only on exhaustion, never per tick. Resolution (§5.3, *The one exception*): the damage-instance pool is sized to be non-exhaustible in the stress scene (`POOL_DAMAGE_INSTANCE_CAPACITY = 2048`), and if it *is* exhausted the pool **grows** (doubles its capacity) with one `poolGrowthEvents` counter increment per doubling, rather than dropping; a pool exhausted again doubles again, so no instance is ever dropped. A grow in the stress scene is a **budget failure** (`14-testing.md` fails the run), but the fallback preserves correctness. This is the sole reconciliation of the generic drop-on-exhaustion rule (R-18.17) with `03`'s never-drop requirement.

### 5.4 Preallocation and the memory implication

Each pool is allocated when the world or its owning store is built (the zone store on first use), never per tick, and pools are **retained across region transitions** (pools are not torn down on `REGION_TRANSITION`, R-13.5: "entities despawned, pools retained"). Pooled records are SoA rows (`02` §4.4), so a pool's footprint is *rows × stride*, not an object per slot — no per-entity JS object, no hidden-class churn (init brief §16.1, §16.2).

Preallocated **sim-side pool memory target: ≤ 24 MB** at the §5.5 capacities. Enemies are not pooled: their SoA store columns grow to the high-water slot count, bounded by `POOL_ENEMY_CAPACITY` (R-11.14). Render-side pools (instanced buffers, particle buffers) have a separate target in §7.7. The long-session leak gate (§13) asserts this figure is a *ceiling*, not a floor that creeps.

### 5.5 The per-pool capacity table

Capacities cross-reference §3 (rows in parentheses). New capacities are **new (this document)**.

| Pool | Capacity | Backs cap | Growth | On exhaustion |
|---|---:|---|---|---|
| Enemy | see R-11.14 (`POOL_ENEMY_CAPACITY`; not a pool object, §5.6 item 1) | §3 rows 1–4 | fixed | drop + count |
| Projectile | 900 | §3 row 5 | fixed | drop + count |
| Zone | 64 (`DECISIONS.md` D-480) | §3 row 6 | fixed | drop + count |
| Orb (+ heal globes) | 768 | §3 row 7 | fixed | force-collect oldest (not built) / drop + count |
| Particle | 8192 | §3 rows 9–10 | fixed | recycle oldest |
| Damage number | 128 | §3 row 8 | fixed | drop newest + count |
| Skill effect (`POOL_SKILL_VFX_CAPACITY`, R-25.4) | 160 | §3 rows 9–10 | fixed | past `VFX_SKILL_LIVE_MAX` drop + count; past a set's `VFX_INSTANCES_PER_SET_MAX` recycle that set's oldest |
| Damage instance | 2048 | §3 row 11 | **grow on exhaustion** | grow (doubling) + `poolGrowthEvents` count per doubling |
| Grid buckets (`Grid`) | derived (arena cells × max occupancy) | §3 row 14 | fixed | bucket overflow is a `[13-*]` invariant violation (assert) |
| Static-grid buckets | derived (region load) | §4.1 | fixed (region load) | n/a (immutable) |

### 5.6 The full pool inventory (enumerate every pool the game needs)

1. **Enemy pool** — enemies, elites, bosses, boss adds, summons (`POOL_ENEMY_CAPACITY`, R-11.14). Not a pool object in code: enemies are `EntityTable` slots, and the cap is enforced by count (`sim/spawn/caps`).
2. **Projectile pool** — player- and enemy-faction projectiles (`MAX_PROJECTILES_ALIVE`, R-11.14).
3. **Zone pool** — persistent AoE zones (`POOL_ZONE_CAPACITY`, new); `AbilityZoneStore` in `sim/systems/ability-zones`.
4. **Orb pool** — XP orbs and elite heal globes (R-9.2, R-9.3; capacity new).
5. **Damage-instance pool** — pipeline instances (`03` §2, "Pooled versus allocated"; capacity new).
6. **Particle pool** — CPU-simulated particles (init brief §16.2 "particle effects"; capacity new).
7. **Damage-number pool** — floating combat text widgets (init brief §16.2 "damage numbers"; capacity new).
8. **Grid scratch/bucket arrays** — dynamic grid storage and query `out` buffers (§4.2, §6.1 rule 4).
9. **Static-grid buckets** — region static geometry (§4.1, `07` §3.3).
10. **Render instance buffers** — per-mesh-kind `InstancedMesh` capacity (§8.4), allocated in `render`.
11. **Audio voice pool** — bounded concurrent one-shot voices (`render`/`services` audio bus; §5.6 item 11).

Pools 6–7 are presentation pools owned in `render`, and neither is built: there is no particle system, and the damage-number pool is built (`render/feedback`, `09` §15.1). 1–5 and 8–9 are sim pools owned in `sim`; 10–11 are render/service pools. All obey §5.2 reset safety.

---

## 6. Allocation discipline in the hot path

### 6.1 The rules (binding)

The **hot path** is the per-tick sim update (R-14.1 step) and the per-frame render update. In it:

1. **No allocation.** No `new`, no array/object literals, no `Array.prototype.map/filter/slice/concat`, no string building, no `Map`/`Set` insertion, no closure creation. Objects come from pools (§5); scratch lives in preallocated buffers (§6.1 rule 4).
2. **No closures created per frame.** Callbacks (event handlers, comparators, `forEach` callbacks) are either pre-bound once at init or replaced by indexed `for` loops. The pool's `forEachLive` takes a single pre-bound visitor, not a fresh arrow per call. **This rule does not sanction a pre-bound `Array.sort` comparator:** banning the per-frame closure removes one hazard, not the sort — `Array.sort` remains forbidden for gameplay-affecting results outright (§6.1 rule 4, AGENTS.md §4), because its stability and algorithm differ between engines and the resulting order feeds hashed state.
3. **No array/object literals in hot loops.** Iteration is over typed arrays and SoA rows by index; a "candidate set" is an `out: Uint32Array` + count (§4.2), never a `[]`.
4. **Scratch buffers are reused.** Every system that needs temporaries (query outputs, hit sets, sort scratch, event staging) owns a preallocated buffer sized to the §5.5 capacities and clears it by writing a count to zero, not by reallocating. **The banned construct behind "sort scratch" must be named, because a buffer is not a sorter:** `Array.prototype.sort` is **forbidden for any gameplay-affecting result** (AGENTS.md §4), and the determinism lint (`14-testing.md` §10, *Forbidden sim sources*) enforces it alongside `Math.random`/`Date.now`/`performance.now`. Where R-16.4 requires candidates "sorted by index before use" (§4.2), the ordering is produced by an **explicit deterministic pass over the preallocated buffer** — an insertion/radix pass over `Uint32Array` handles, or a keyed reordering — never by `Array.sort`, whose comparator and sort algorithm are engine-defined and would make the ordering, and therefore the weighted draw, host-dependent. The buffer is scratch for *that* pass; the pass itself is the contract (R-16.4, R-16.5).
5. **Events are staged, not allocated.** Discrete events (charter §2.4: "events are the only cross-module signalling") are pushed into a **preallocated event ring buffer** with a fixed record size; consumers drain it once per frame. Event emission never allocates a payload object per event.

### 6.2 Where exceptions are permitted

Allocation is permitted **only outside the hot path**:

- **Init / load**: `BOOTSTRAP`, content load, region load (`REGION_TRANSITION` step 4, `07` §Transition) — pools, grid buckets, and static geometry are built here (§5.4).
- **Cold per-tick-once work** that is *not* per-entity and fires on rare edges: entering `LEVEL_UP` and generating `CHOICE_COUNT = 3` candidates (R-9.8, R-9.9), `RUN_RESULTS` statistics assembly (R-14.10), a save write (R-18.8, at most once per discrete event). These are off the steady-state path and allocate freely.

### 6.3 How a violation is caught

1. **A test, not a code review.** `14-testing.md` includes an **allocation-guard test**: run the §10 stress scene headless for N ticks with the sim's allocation surface instrumented (a dev-only counter around the object-creation paths under test), and assert zero hot-path allocations. The test is deterministic (the scene is a fixed input tape) so it is a CI gate, not a flaky probe.
2. **A profiler counter.** The §11 profiler exposes the `poolGrowthEvents` counter (should stay 0, §5.3). Being non-zero in the stress scene fails §12.
      > **No hot-path allocation counter.** A9 is asserted **at the primitive** by the allocation-guard tests named in clause 1 — `target-store-no-alloc.test.ts`, `targeting-no-alloc.test.ts` and the store-class guard — each of which states its own coverage boundary in the test file. No test asserts A9 across the whole sim, and this document does not claim one does.

3. **The long-session leak gate (§13)** catches the *effect* of leakage (monotonic heap growth) even if a specific allocation escapes the guard.

---

## 7. Rendering-cost controls owned here (the numbers `09-presentation.md` must satisfy)

`09-presentation.md` defers its numeric budgets to this document, and has done so: it exists and **adopts §7 unchanged** in its own §12.1 ("reconciles by citation, not by restatement of a different value"). There is accordingly **no competing number to reconcile** — the numbers below are the contract `09` cites, and this document confirms the adoption rather than setting values for a document that had not been authored. `09` must not restate these; it cites this section (§7.8). All figures are **new (this document)** unless marked otherwise, and are per-frame at the §10 stress scene on the target class.

### 7.1 Draw-call budget

| Tier | Max draw calls/frame | Source |
|---|---:|---|
| High | 150 | **new** `PERF_DRAW_CALL_BUDGET_HIGH` |
| Medium | 90 | **new** `PERF_DRAW_CALL_BUDGET_MED` |
| Low | 60 | **new** `PERF_DRAW_CALL_BUDGET_LOW` |

Read from `renderer.info.render.calls` (§11.1), in the browser at the §10 stress scene loaded as `/?scene=stress` (D-557). Reasoning: at 250 enemies + 900 projectiles the *only* way to stay under 150 is aggressive instancing (§7.4); this number exists to make a per-enemy `Mesh` impossible. `07` `Decoration props (render only)` draw budget falls under this line — decorations are merged/batched and share the budget.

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

**Any mesh kind with more than `PERF_INSTANCE_THRESHOLD = 24` concurrent instances in the frustum MUST render as a single `InstancedMesh`** (init brief §16.1). Below 24, individual meshes are permitted. Enemy bodies, projectiles (once a projectile kind exceeds 24 live), XP orbs, and particles are instanced by definition. **No React component per enemy** (init brief §16.1): the render layer reads the packed snapshot (`02` §9.1; metrics in §11.1) and writes instance matrices, never mounts a component per entity.

### 7.5 LOD and culling expectations

- **LOD:** every mesh kind whose source mesh exceeds **500 triangles** declares ≥ 2 LOD levels; LOD selection is distance-based with a per-tier bias `PERF_LOD_BIAS` = 1.0 (high) / 1.5 (medium) / 2.2 (low), where a higher bias switches to coarse LOD *sooner*. Below 500 triangles, no LOD required.
  - **Rigged enemies (`R-27.17`).** A horde lane drawn from its model has its own coarse level, the file's `lod1`, drawn from the same far pool; `render/scene/lod.ts` accounts each lane at the larger of its recipe and its file (`ENEMY_MODEL_FILES` states the file's triangles), and `MODEL_ENEMY_COARSE_TRIANGLES_MAX` is the largest value for which an all-coarse crowd of `POOL_ENEMY_CAPACITY` rows still leaves the Low tier room for a full-model row.
  - **State (P1.5).** Every lane whose body exceeds the threshold (every unit lane) has a coarse level: the recipe's non-`detail` parts at half the radial segments with no outline hull (`buildModelGeometry(recipe, 1)`, `09` §11.11 rule 7), drawn from its own far `InstancedMesh` over a far instance pool. `snapshot-bridge` picks per row: a row beyond `LOD_BASE_DISTANCE_M / PERF_LOD_BIAS` from the player (`LOD_BASE_DISTANCE_M` is a presentation choice, not a rulebook value) draws coarse, and so does every enemy row once the frame's near-enemy cap is spent. The cap is the largest count whose worst-case frame (every enemy slot the heaviest lane, plus the fixed load of projectiles, pickups, props and ground) fits the tier's §7.2 budget, computed by `render/scene/lod.ts` and proven for High, Medium and Low by `tests/unit/render/scene/lod.test.ts`. The run renderer is fixed at the High plan until a tier selector exists; the Medium and Low plans are exercised by the test, not drawn.
- **Frustum culling:** always on (three.js default). It is not a degradation knob.
- **Distance culling (render only):** entities beyond `PERF_RENDER_DISTANCE_M` = 120 (high) / 80 (medium) / 55 (low) are **not drawn** — but they are **still simulated** (§11.5). This is the honest reading of the task's "enemy count cap per tier": a tier reduces the number of enemies *rendered*, never the number *simulated*. Note this is adjacent to `ENEMY_CULL_DISTANCE_M = 120.0` (R-7.9), which *despawns* enemies far away — that is a sim rule bounded by the arena (R-2.3) and is **not tier-dependent**.
- **Decoration culling (render only):** the decoration of the imported map props (ground cover, flowers, bushes, logs, stumps; `01` R-27.8, `DECISIONS.md` D-554) is drawn only within the tier's `PERF_RENDER_DISTANCE_M` of the player, plus a 4 m margin that spares a re-cull on every step (`render/scene/nature-props`, `NATURE_DECOR_CULL_MARGIN_M`); big props (the colliders) are always drawn. It costs no draw call: each kind stays one instanced mesh and only its count and packed matrices change. The fixed prop load of the worst-case frame counts the big props plus the decoration inside that distance of the worst player position in any region (`render/scene/lod`, `natureTriangles`), so the near-detail enemy cap of each tier is derived with it.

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

Unlike the earlier state of the set, `09-presentation.md` is **present** and has already adopted §7 in its §12.1, so this section is a **completed reconciliation, not a forward one**: every §7.1–§7.7 value above is reproduced by `09` §12.1 as a citation, and no value differs. The only sibling doc that touches draw budgets is `07-world-stages.md`, which defers "decoration draw budgets" to this document (§7.1 covers them) and "degradation tiers" to §11. If `09` §12.1 and this section ever disagree, **this section owns the number** and `09` conforms (AGENTS.md §1, one owner).

---

## 8. Physics budget

### 8.1 The player physics scope (Rapier not adopted)

*Rapier is not adopted (`DECISIONS.md` D-90); the scope below belongs to the custom kinematic controller of `R-2.9`'s amendment. The name `PERF_RAPIER_STEP_BUDGET_MS` is kept and budgets the controller's per-tick step, which gate A6 measures.*

Per `R-2.9` and charter §2.5, **the kinematic controller (`sim/player/kinematics/controller`) owns exactly: the player capsule, the static environment, platforms, and ground detection** (`PLAYER_CAPSULE_*`, R-2.7). It resolves the player against the region's static AABB set (`sim/world/static`). Nothing else.

### 8.2 What is forbidden

**A rigid body per entity is forbidden for: enemies, projectiles, pickups (XP orbs / heal globes), summons, and effects.** All of these use the custom collision system (R-2.9, `03` §6, Collision): capsule-vs-capsule and sphere-vs-capsule narrow phase, broad-phased by the §4 grids. This is the single biggest physics-cost decision in the game — the capped enemy and projectile populations (R-11.14) as physics bodies would dominate the tick; as custom collisions they are `O(candidates)` grid queries.

### 8.3 Fixed-timestep interaction

**The controller is driven by the sim fixed step, never by the render loop** (R-2.9). It runs **once per sim tick** with the tick's fixed step (R-1.1), inside `PlayerMovementSystem` (`02` §13 maps `sim/player/kinematics`). It is **never** run from `requestAnimationFrame` and **never** sub-stepped per render frame. When the accumulator runs multiple ticks in a frame (R-14.2), the controller runs once per tick, in the same order as every other system — which is what keeps player movement reproducible from the input tape (R-14.8, R-16.5).

### 8.4 The cost boundary — when a custom check replaces a physics query

The kinematic controller resolves **only** the player capsule against static geometry. Any query that meets **any** of the following must be a **custom** check against the §4 grids:

1. the subject is an enemy, summon, projectile, pickup, or effect (R-2.9);
2. it is a broad-phase neighbour/AABB query (that is the dynamic grid's job, R-2.10);
3. it is a capsule/AABB/sphere overlap or a ray against static geometry (the static grid + custom Prims, `03` §6, Collision).

Concretely: player-vs-static, ground snapping, platform step-up → **the kinematic controller**. Enemy movement/steering, projectile hits, orbs, zone containment, hazard contact, LoS rays → **custom**. The one place both meet is the player's own collision, which the controller owns end to end.

### 8.5 Physics budget

`PERF_RAPIER_STEP_BUDGET_MS = 0.30` (new; the name is kept, §8.1): the controller step (one player capsule vs. static AABBs) must fit in ≤ 0.30 ms/tick, inside the `Player movement` + `Collision resolution` subtotals of `02` §12.1. Because the controller resolves one capsule against a few dozen static AABBs, this is comfortably met unless colliders are accidentally added for enemies — the §8.2 prohibition is what protects this budget.

---

## 9. Degradation tiers

### 9.1 The tiers

State: not built (§12.1). The run renderer is fixed at High.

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
| Post-processing (bloom/vignette) | on (built, `01` R-29.7) | bloom on, others off (not built) | all off (built: the software-rasteriser path; three 0.186 has no WebGL1 path) |
| Effect density multiplier (`PERF_EFFECT_DENSITY`, new) | 1.0 | 0.6 | 0.35 |

**Output pipeline and the tier switch (`01` §29).** Tone mapping is on in every plan. The post chain (a multisampled half-float scene target, half-resolution bloom, vignette) runs on a WebGL2 GPU and is off on a software rasteriser; the Medium row's bloom-only plan is not built. The chain carries the multisampling, so the canvas then asks for none. Cost is measured, where the machine has a GPU timer, with `?gputime=1` (`EXT_disjoint_timer_query_webgl2`, read by `RunRenderer.post.gpuMs`); `D-533` records the numbers and what could not be measured.

**Anti-aliasing and software GL.** Multisample anti-aliasing is requested only on a hardware GPU, and only when the post chain is off. When the context reports a software renderer (`isSoftwareRendered`, which reads `WEBGL_debug_renderer_info`), the renderer is created with MSAA off: a software rasteriser pays for every sample on the CPU, and the headless browser runs in CI and in the Docker image draw on one. The tier table above is unchanged by this; it is a device fact, not a tier.

**Not changed by any tier:** enemies alive (R-11.14), projectiles alive (R-11.14), summons (R-5.16), boss adds (R-12.12), any spawn budget or rate (R-11.13), any damage/status/ability value, the fixed timestep, and `AI_THINK_INTERVAL_TICKS` (R-11.7). See §11.5.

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
- Enforcement: the `sim` module has **no import path to the tier value**; the tier is read only by `render` and `services`. This is *structural*, not a tier-specific check: `10-modules.md`'s layer rules (IR-10 keeps `three`/`react`/`zustand` out of `sim`; IR-4/IR-5 keep `render` and `ui` from writing sim state) are what make the tier unreachable from `sim`, and they bind the tier only as one instance of "no upper-layer value reaches `sim`". **There is no check in `10-modules.md` that names the degradation tier** — its §6.3 architecture test asserts import *shape*, which cannot observe a runtime value. The mechanical verification of this section's rule is therefore the determinism test in `14-testing.md` alone: run the same input tape under two tier settings and compare the sim's state hash (R-16.5, R-16.8). If that test is not wired, §9.5 is **unverified**, not enforced by `10`.

---

## 10. The representative stress scene

**This is the single repeatable worst case against which every performance claim in this project is measured, and the scene `14-testing.md` automates.** It is defined precisely enough to build.

| Field | Definition |
|---|---|
| **Mode / region** | Survival mode (`RUN_MODE_SURVIVAL`, R-1.12) on `region_verdant_outer`'s arena (`ARENA_EXTENT_MAIN`, 140 × 140 m, R-2.3), no portal, no gate. |
| **Seed** | Fixed `runSeed = 1` (deterministic, R-1.2, R-16.5). |
| **Player build** | Fixed loadout: `fireball` at level 5 (single-target projectile), one 4-projectile fan ability (spread, R-5.10), one **persistent zone** ability (AoE cadence, R-5.13), one **summon** ability at cap 6 (R-5.16), and the creature ultimate on manual cooldown (R-5.15). This maximises projectiles, zones, summons, and VFX simultaneously. **The content has no ability named `fireball`** (`DECISIONS.md` D-308): the build is chosen by role, the single-projectile starter at level 5 and one existing ability each for the fan, the zone and the summon, and the mapping is recorded in the stress tape's JSON sidecar (`14` §9). |
| **Enemy mix and count** | Held at the concurrency cap `MAX_ENEMIES_ALIVE` (R-11.14), archetype distribution per the Survival weight column of R-11.16. |
| **Elites** | One `elite_alpha` alive at all times (promoted, R-11.18), plus a survivor elite wave every `SURVIVAL_ELITE_PERIOD_S` (R-1.12). |
| **Boss load** | **None inside the window.** Survival's first periodic boss arrives at `SURVIVAL_BOSS_PERIOD_S` (R-1.12), which is after the measured window below ends, so the scene measures no boss FSM, boss telegraphs, hazards or `BOSS_SUMMON_CAP` adds (R-12.12). Putting a boss inside the window needs either a longer window or a scripted boss invocation; that is an open scene-design choice (owner, `DECISIONS.md` D-458), not something this table may assume. |
| **Projectile load** | Drive player abilities to hold **≥ 600 live projectiles** on average with peaks at the `MAX_PROJECTILES_ALIVE` cap (R-11.14); enemy ranged projectiles (`ranged_spitter`, R-11.11) contribute. |
| **Effect density** | All four abilities firing continuously; total live particles driven to the **High-tier cap** (§3 row 10 = 4096). Heavy AoE VFX from explosions (`explosive_bloom`, R-11.10). |
| **Hazards** | Region-1 hazard set (none, R-13.8) — the scene stresses entities/VFX, not hazard ticks. |
| **Duration** | 10 s warmup (spawn ramp and pools reach steady state) then a **120 s measured window** (`t = 10 s … 130 s`). 120 s crosses two survivor elite waves (R-1.12) and is long enough to expose a slow leak. |
| **Input** | A fixed recorded input tape through the replay harness (`stepSimulation`, R-14.12; charter §2.6) — the *same* tape every run, so the scene is deterministic and CI-able. |
| **Tiers measured** | The scene is measured at **High** (the pass/fail gate in §12) and re-measured at Low (to confirm the ladder actually buys headroom). |

Everything in this table is scriptable from existing content and rules; the scene needs no content the MVP does not already ship (init brief §20).

**The scene in the browser (`DECISIONS.md` D-557).** The production bundle runs this scene when the page is loaded at `/?scene=stress`: the same definition the headless scene steps (`src/app/run/stress-scene`: the seed, the role-mapped loadout, the synthetic input, the two load drivers that hold the enemy and projectile populations at their caps through the production spawn drain and projectile store, and the player held at a huge health pool), played by the run driver with no input service and no bot. The render-counter gate (§7.1, §7.2; `14` §15.3) measures there, so the load is reached from fixed sim ticks on every run and never depends on a player surviving. Without the parameter the page is the game, unchanged. The browser timings of this run are this host's, not §12's.

### 10.1 Stress-scene parameters (`src/app/run/stress-scene`, `DECISIONS.md` D-557)

The numbers the scene's synthetic input and load drivers use. Each is a named constant in `stress-scene.ts` that cites its ID; a change moves the scene's state hash, which `tests/headless/perf-stress-smoke.test.ts` pins. IDs are permanent and appended.

| ID | Constant | Value | Unit | Meaning |
|---|---|---|---|---|
| SS-10.1 | `LEG_TICKS` | 150 | ticks | Length of one walking leg of the synthetic input. |
| SS-10.2 | `ULTIMATE_PERIOD_TICKS` | 600 | ticks | The ultimate is pressed on every multiple of this tick. |
| SS-10.3 | `ENEMY_TOPUP_PER_TICK` | 4 | spawns per tick | Most enemy spawn requests the driver appends in one tick, up to `MAX_ENEMIES_ALIVE` (R-11.14). |
| SS-10.4 | `PROJECTILE_TOPUP_PER_TICK` | 24 | spawns per tick | Most projectile spawns the driver attempts in one tick, up to `MAX_PROJECTILES_ALIVE` (R-11.14). |
| SS-10.5 | `PROJECTILE_LIFETIME_TICKS` | 90 | ticks | Lifetime of a driver projectile. |
| SS-10.6 | `PROJECTILE_SPEED_MPS` | 18 | m/s | Speed of a driver projectile. |
| SS-10.7 | `PROJECTILE_DAMAGE` | 4 | damage | Base damage of a driver projectile. |
| SS-10.8 | `SPAWN_LIMIT_M` | 66 | m | Half-extent enemy spawns are clamped inside (inside `ARENA_EXTENT_MAIN`, R-2.3, with a margin). |
| SS-10.9 | `SPAWN_RING_BASE_M` | 22 | m | Nearest spawn radius from the player. |
| SS-10.10 | `SPAWN_RING_STEP_M` | 4 | m | Step between successive spawn radii. |
| SS-10.11 | `SPAWN_RING_STEPS` | 5 | radii | How many radii the spawn ring cycles through. |
| SS-10.12 | `STRESS_PLAYER_HEALTH` | 1e12 | health | The player's health pool, so the scene outlives its window. |

Also in the module, by name only: the 8-move compass cycle, the 32-direction ring table, the deck stride that interleaves the R-11.16 weights, and the ring strides (7 for enemies, 5 for projectiles). They fix the scene's shape and are pinned by the same hash and by `tests/headless/stress-ring.test.ts`.

**What the scene shows the player.** Under the scene the run saves nothing, so the HUD carries a persistent "Stress scene: not saved" marker, and the results screen says nothing from the run was saved and offers no Keep progress. The HUD's Essence and Gold keep accruing as the sim computes them: they are what the gate measures, so the marker, not a hidden value, is what keeps the screen truthful. Main Menu leaves the scene by reloading the page without `scene`, because the controller holds the scenario for its whole life and a hub shown after a quit would start the scene again. Settings changed from the scene's pause menu are saved as usual: they are not progress.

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
| Pool utilisation | `liveCount / capacity` per pool (§5.1) | `sim/ecs/pools`, `render` pools |
| Grid query cost | `grid.queryMs` aggregate (queries only, §4.4) — not built: no grid timer exists | §4.5 |
| Grid rebuild cost | `grid.rebuildMs` aggregate (the per-tick bucket rebuild, §4.3) — not built; when built, reported, **not gated**; the rebuild is headroom-funded until `02` §12.1 gives it a row | §4.3 |
| Overflow counters | drops per cap, `poolGrowthEvents` | §3, §5.3, §6.3 |

### 11.2 Collecting without perturbing

- **Marks, not allocations.** Phase timing uses `performance.mark`/`performance.measure` around coarse phase boundaries (once per phase per frame), never per entity, and writes results into a **fixed-size ring buffer** of numbers (§6.1: no allocation, no strings). Aggregation (percentiles) runs off the ring buffer on a low cadence, not per frame.
- **Sampled, not every frame for expensive metrics.** Heap and pool utilisation are sampled at ~2 Hz; frame-time percentiles update every frame from the ring buffer.
- **The overlay is the only consumer.** Nothing in the hot path formats or displays a metric; the hot path only writes a number into the ring buffer.

### 11.3 The in-game overlay and its toggle

State: not built (§12.1).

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
| A5 | Sim time (per tick) p95 | **≤ 5.45 ms** (`PERF_SIM_BUDGET_MS`, §2.1 — the binding cap over `02` §12.1's rows, derived in `02` §12.1) |
| A6 | Player kinematic step (the row's name follows `PERF_RAPIER_STEP_BUDGET_MS`, §8.1 note) | **≤ 0.30 ms**/tick (§8.5) |
| A7 | Draw calls | **≤ 150** (§7.1, High) |
| A8 | Triangles | **≤ 1,500,000** (§7.2, High) |
| A9 | Hot-path allocations | **= 0** (asserted at the primitive by the allocation-guard tests, §6.3) |
| A10 | Pool growth events | **= 0** (`poolGrowthEvents`, §5.3) |
| A11 | Overflow counters | reported non-negative, and **no correctness-breaking drop** (damage instances never dropped, §5.3) |
| A12 | Hold duration | A1–A11 hold for the **entire 120 s window**, and across **3 consecutive runs** of the scene (no run-to-run regression beyond noise) |

**Long-session memory criterion (the leak check).**

| # | Criterion | Threshold |
|---:|---|---|
| L1 | Continuous-run heap growth | After a **30-minute** uninterrupted stress-scene run, `usedJSHeapSize` growth **≤ 5 MB** (`PERF_GC_HEAP_GROWTH_MAX_MB`) relative to the t = 10 s baseline |
| L2 | Pool-cycle stability | Over **10 wave cycles**, live pool counts return to baseline between waves — no monotonic growth (§5.5) |
| L3 | Region-transition stability | Heap after 3 region transitions (cycles) does not exceed heap after 1 (pools retained, not reallocated, R-13.5) |

A failed L-gate blocks release; a failed A-gate blocks the phase it gates in `15-roadmap.md`.

> **What this table does *not* gate, stated so no prose can claim otherwise.** §11.1 reports several counters that have **no gate row here**: `grid.queryMs` and `grid.rebuildMs` (§4.3, §4.5), the per-pool `liveCount / capacity` utilisation figures, and the per-subsystem breakdown of `02` §12.1. They are **diagnostics, not gates** — a regression in any of them is caught *through* A5 (sim time per tick p95 ≤ 5.45 ms), which is the error budget they all live inside. This is deliberate and matches §15's split of ownership: the *binding total* is this document's, the *per-subsystem rows* are `02`'s, and a per-row gate would make this document fail on a number it does not own. If a per-counter gate is ever added, it must be **failable** and must name the row it gates (AGENTS.md §5: a gate that cannot fail is a defect); `grid.queryMs ≤ 0.4` would fail that test, because the 0.40 is `02`'s indicative allocation rather than a cap this document can hold `02` to.


### 12.1 What each row needs, and the status word P3 may use (`DECISIONS.md` D-306, D-309)

The thresholds above are for the target machine class (§1.2). Not every row can be evidenced on every machine, so each row has one of three evidence classes, and P3's report uses the word of its class and no other (`15` §12 P3, `DESIGN-CHARTER.md` §6.5).

| Rows | Evidence class | Where it runs | Status word |
|---|---|---|---|
| A7, A8 | **hardware-independent counter**: CPU-side draw-call and triangle submission counts, identical under software GL (`14` §15.2) | the production build in headless Chromium, read by an init script that wraps the page's own WebGL calls (`14` §15.3); no test API ships | `counters-verified` |
| A9 | primitive allocation guards (§6.3) | Vitest | `counters-verified` |
| A10, A11, L2 | **headless counter**: pool growth, overflow counters, pool return to baseline | Vitest, the stress tape of `14` §9 | `counters-verified` |
| A5, A6, L3 | **host-measured**: real time on whatever machine runs it, here an arm64 server, not the target class (§1.2) | Node, the stress tape; the report names the host | `host-measured (arm64 server), not target`: a pass is necessary and not sufficient, a fail is a real signal. L3's heap read is Node's, a proxy for the browser's |
| A1, A2, A3, A4, A12, the GPU line and the render-submission line of §2.1, L1 | **needs real hardware**: frame times need a GPU, and software GL timings are not evidence (`14` §15.2) | the owner runs one Playwright command on a GPU machine (`14` §15.5, P3 row); the spec records frame times and writes `artifacts/perf/P3-target-timings.json` | `unmeasured` until that file exists; never asserted off the target |

The degradation tiers of §9 and the dev `PerfOverlay` (`08` N13) are **not built in P3**: the run renderer stays at the High plan (§7.5, State), the Low re-measure of §10's "Tiers measured" row is `unmeasured`, and P3's report says "tiers not built". Building the detector is a later milestone and adds the §9.5 hash obligation with it.

**Overall P3 word** when every machine-evidenced row passes: `complete-sim, production-build-gated / owner-pending` with the owner-pending list named (`15` §12 P3). It is never "done" while a row of the last line of the table is `unmeasured`.

---

## 13. Known risks and the mitigation plan

| # | Risk (what blows the budget) | Mitigation | The measurement that catches a regression |
|---:|---|---|---|
| R1 | **Many enemies steering** — separation is per-neighbour work for up to `MAX_ENEMIES_ALIVE` enemies (R-11.14). | Think staggered over `AI_THINK_INTERVAL_TICKS` and per-entity modulo (R-11.7); separation via grid radius query at `SEPARATION_RADIUS_M` (R-11.8); `06` §4.3 budget statement bounds queries/tick. | `sim` AI subtotal + `grid.queryMs` (§11.1); gate A5. |
| R2 | **Projectile count** — up to `MAX_PROJECTILES_ALIVE` projectiles (R-11.14), motion + collision every tick. | Custom collision (never Rapier bodies, §8.2); grid broad phase; cheap sphere probe `PROJECTILE_PROBE_RADIUS_M` (R-2.7); dropped at cap (R-11.14). | `Projectiles` subtotal; projectile drop counter (§3 row 5); gate A5. |
| R3 | **Damage numbers** — hundreds of floating labels. | Pooled + capped at 64 live (§3 row 8); batched/instanced text; older numbers age out; low tier cuts to 16. | `PERF_DAMAGE_NUMBERS_LIVE_MAX` eviction count; render-submit ms; gate A9. |
| R4 | **Effect spam / overdraw** — AoE + explosion VFX stacking additively. | Global particle cap 4096 + per-effect 64 (§3 rows 9–10); overdraw ≤ 2.5× (§7.3); effect-density multiplier per tier (§9.2). | GPU frame ms + active-particle count; gate A2/A3. |
| R5 | **Boss summons** — a phase spawning `BOSS_SUMMON_CAP` adds on top of `MAX_ENEMIES_ALIVE`. | `BOSS_SUMMON_CAP` (R-12.12) bounded by the global cap (R-11.14); spawn deferred, never bursts past the cap. | Enemy-count spike + sim ms around summon ticks; gate A5. |
| R6 | **GC pauses from hot-path allocation.** | Allocation discipline §6; all pools preallocated §5.4; event ring buffer §6.1. | The primitive allocation-guard tests (§6.3, gate A9); heap-growth trend (gate L1); long-task observation. |
| R7 | **Overdraw from large telegraph fills.** | Telegraphs bounded in area/alpha (§7.3); `reduceMotion` halves framing (R-4.6) and shake is pure render (R-4.5). | GPU frame ms; gate A3. |
| R8 | **Frame hitches crossing region transitions** (arena rebuild). | Pools retained (R-13.5); static grid built at load; the transition is a discrete state (R-1.14), not a steady frame. | Region-transition frame-time spike in the profiler; gate L3. |

---

## 14. Traceability

Each in-scope `R-` ID mapped to the section here that implements it and the module/file that will own it.

| R-ID | Section in this doc | Owning module/file |
|---|---|---|
| R-1.1 (timestep base) | §2.1 | `core/time`, `services/clock/sim-loop.ts` |
| R-2.9 (physics authority) | §8 | `sim/player/kinematics`, `sim/world`, `03` §6 (Collision) |
| R-2.10 (spatial hash, cell 4.0 m) | §4.1, §4.3 | `sim/spatial/spatial-hash.ts` (`02` §13) |
| R-2.11 (ascending-index order) | §4.2, §4.4 | `sim/spatial`, `sim/ecs` |
| R-2.12 (render interpolation) | §2.1, §2.3 | `sim/snapshot` (alpha), `render` blend |
| R-5.1 (active slots → zone bound) | §3 row 13, §4.5 | `sim/abilities/ability-system.ts` |
| R-5.6 (targeting queries) | §4.4 | `sim/systems/targeting-system.ts`, `sim/combat/targeting.ts` |
| R-5.16 (summon cap) | §3 row 3 | `sim/combat/summon-store.ts`, `sim/abilities/ability-system.ts` |
| R-7.7 (reset on pool reclaim) | §5.2 | `sim/ecs/pools/pool.ts` `reset()`, `sim/ecs/entity.ts`, `core/ecs` |
| R-7.9 (cull distance, not tier) | §7.5 | `sim/systems/CleanupSystem.ts` |
| R-8.1 (status instances/entity) | §3 row 12 | `sim/ecs` (`StatusEffects` inline row) |
| R-11.7 (think cadence) | §2.2, §9.2 | `sim/ai/enemy-movement-system.ts` |
| R-11.14 (enemy/projectile caps) | §3 rows 1–5, §5.5 | `sim/spawn/caps.ts`, `content/balance/caps.ts`, `sim/systems/spawn-system.ts` |
| R-11.15 (spawn rejection queries) | §4.4 | `sim/systems/spawn-system.ts`, `sim/spawn` |
| R-11.18 (elites) | §10 | `sim/systems/spawn-system.ts`, `sim/spawn` |
| R-12.12 (boss summon cap) | §3 row 4 | `sim/boss/boss-system.ts`, `sim/boss/boss-summons.ts` |
| R-13.5 (pools retained on transition) | §5.4, §12 L3 | `sim/ecs/pools/registry.ts` |
| R-14.1 (frame loop / accumulator) | §2.3 | `services/clock/sim-loop.ts` |
| R-14.2 (sub-step clamp) | §2.3 | `services/clock/sim-loop.ts` |
| R-16.5 / R-16.8 (state hash) | §6.3, §9.5 | `sim/hash` |
| R-16.7 (handles, generations) | §4.2, §5.2 | `sim/ecs/entity.ts`, `core/ecs` |
| R-18.4 (cap saturation behaviour) | §3 rows 1, 5 | `sim/systems/spawn-system.ts`, `sim/systems/projectile-system.ts`, `sim/combat/projectile-store.ts` |
| R-18.17 (pool exhaustion) | §3, §5.3 | `sim/ecs/pools/registry.ts` |

---

## 15. What this document does not own

- **The per-subsystem sim millisecond breakdown** (the rows that sum to `PERF_SIM_BUDGET_MS`) → `02-simulation.md` §12.1. This document owns only the **binding total** and the gates.
- **The damage pipeline, status stacking, targeting definitions, zone semantics, collider shapes** → `03-combat.md`. This document owns the **capacities** of their pools, not their mechanisms.
- **Enemy archetypes, behaviour modules, the spawn director, steering behaviour** → `06-enemies-bosses.md`. This document owns the **caps and the cost model**, not the behaviour.
- **The static-obstacle grid's construction, arena authoring, decoration set** → `07-world-stages.md` §3.3. This document owns its **allocation strategy** and draw budget.
- **Rendering strategy, instancing *technique*, VFX art, camera feel, audio playback** → `09-presentation.md`. This document owns the **numbers** `09` must satisfy (§7) and the tier knobs; `09` §12 adopts them by citation.
- **Module map and boundary enforcement** (where the pools/grid/profiler physically live) → `10-modules.md`.
- **Content schema and validation** (including budget-value validation at load) → `11-content-schemas.md`.
- **The test harness, the automated gates, the CI wiring** for §12/§13 → `14-testing.md`.
- **The phase exit gates that reference these numbers** → `15-roadmap.md`.

This document owns only: the frame budget and its decomposition, the consolidated cap table, the spatial-grid specification and query API, the pool framework and capacities, the allocation-discipline rules, the render-cost numbers, the physics scope, the degradation tiers and detector, the stress-scene definition, the profiler, the acceptance criteria, and the performance risk plan.

---

## 15a. Performance and the multiplayer seam

**Scope: this section makes the cost of a future realtime co-op mode *visible and bounded*. It
adds no budget, no cap, no tier, no test, and no code.** The seams the client keeps open are
listed in `17-backend-and-services.md` §2; this section owns only the **performance
consequences** of crossing it, because every number in this document was measured under an
assumption that co-op would break.

### 15a.1 The three assumptions every budget here rests on

Stated explicitly because they are currently implicit, and each one is load-bearing:

| # | Assumption | Where it is baked in | Broken by co-op? |
|---|---|---|---|
| A1 | **One viewport.** §1.2 measures *"in a single foreground tab"*, and the render lines (submit 2.50, GPU 6.00, animation 0.60, VFX 0.50) are per-frame for one camera | §2.1's decomposition; §7's draw-call and triangle tiers | **Yes — directly.** N players on one screen means N viewports (split-screen) or N clients (netcode). Split-screen multiplies the **viewport-dependent** lines — render submit (2.50), GPU (6.00), animation (0.60) and VFX (0.50), which sum to 9.60 ms — and does **not** multiply the sim line. A 2-player split-screen frame is therefore `5.45 (sim) + 0.15 (audio) + 0.05 (profiler) + 2 × 9.60` = **24.85 ms** against a 16.67 ms budget — **8.18 ms over**, with no tier able to recover it. **No tier in §9 recovers this**: §9 degrades resolution and effects *within* one viewport's cost, not viewport count. (Derived from this document's own §2.1 lines; not a new measurement.) |
| A2 | **One input frame per rendered frame, one player's worth of intent** | `01` R-14.6; `02` §2.2's `input` field | Yes — but **this one is nearly free.** `InputFrame` is a small POD latched once per frame; N of them is N latches, not N of anything expensive. The cost is in *transport*, not in the sim. |
| A3 | **The sim's per-tick cost is independent of player count.** §3's caps (`MAX_ENEMIES_ALIVE` etc.) and `02` §12.1's per-subsystem rows assume exactly one player entity to move, one `PlayerMovementSystem` row, one aim derivation, one lock-on resolution | `02` §12.1; §2.1's 5.45 ms sim line | **Partially.** `02` §4.4 says `Player` is a store with *"exactly one live instance but hot every tick"*. A second player is a second row in that store — so the **marginal** sim cost per extra player is small, but it is **not zero**, and it comes out of a sim line that §2.1 already shows has **1.42 ms of headroom** (`PERF_HEADROOM_MS`) against a 5.45 ms budget. |

### 15a.2 The honest numbers

- **The 1-tick frame has 1.42 ms of headroom, total.** That is the entire margin between the
  budget and the sum of the phase lines. **Any co-op work that costs per-tick CPU spends from
  that 1.42 ms**, and §2.1 already establishes that headroom is *derived*, not additive capacity —
  it is the residual of the 1-tick frame, and there is no intra-frame path back to 60 FPS once a
  frame runs 2 ticks.
- **The sim line is the binding constraint, and it is shared.** N players do not get N sim
  budgets; they get one 5.45 ms line between them. A per-player subsystem that costs even 0.2 ms
  across the tick is ~15% of the headroom, for one player.
- **Split-screen is a render-line problem with no current mitigation.** §9's ladder degrades
  *within* one viewport's cost; nothing in this document contemplates two. Recording that plainly
  is the point — a future milestone that adds split-screen will find no tier to lean on.
- **Network transport is not in this budget at all.** Serialisation, delta compression, and the
  receive/send paths are real per-frame CPU costs that §2.1 has **no line for**. They would have to
  come from the 1.42 ms headroom or force a re-derivation of §2.1 — and a re-derivation means
  changing every number downstream of it, including gate A5.

### 15a.3 What this document therefore requires of any future co-op change

1. **A co-op performance budget is a new §2.1, not an amendment to it.** The current decomposition
   assumes A1–A3; changing any of them invalidates the table, and the honest move is to add a
   second measured table (e.g. "2-player split-screen", "2-player networked") rather than widen
   the existing lines and pretend the same numbers cover both.
2. **The stress scene must be re-measured, not extrapolated.** §10's scene is a single-player
   stress case. A co-op claim backed by single-player measurements is exactly the unverifiable
   assertion `AGENTS.md` §6 exists to prevent.
3. **Gates A5 (sim ≤ 5.45 ms) and A1–A4 (frame/GPU)** are single-player gates. They stay valid and
   must keep passing — a co-op change that regresses them is a regression, not a trade.
4. **Do not pre-optimise for co-op now.** Building for a future co-op mode today would be pure
   scope addition (`AGENTS.md` §5). The seams `17` §2 lists are the ones to *preserve*, which costs
   documentation rather than code. This section exists so the cost is *known* when the decision
   comes, not so it is paid early.

### 15a.4 What this section does not do

It adds **no** budget line, cap, pool, tier, gate, or test. There is no co-op performance test to
write because there is no co-op (`14-testing.md` §11). The numbers above are **derived from this
document's own §2.1** (`16.67 − 15.25 = 1.42`) — they are not new measurements, and they are marked
as derived.

---

## Deferred (needs a decision)

One line each; the minimal default used inline is marked `[DEFAULT]`.

1. **Exact GPU-vs-CPU split attribution.** §2.1 attributes 6.00 ms to the GPU and treats CPU phases separately, but browsers expose GPU timing inconsistently (`EXT_disjoint_timer_query_webgl2` is not universally available). `[DEFAULT]` infer GPU time as `totalFrame − (sim + render-submit + animation + VFX + audio)` when no timer query is available. **Needs a decision** on whether to gate on inferred GPU time or on total frame time only.
2. **Whether the Low tier may drop simulation caps on genuinely incapable hardware.** §9.5 forbids it (gameplay identical across tiers) to protect the replay hash. `[DEFAULT]` never change sim caps; degrade presentation only. **Needs a decision** if a future "potato mode" that lowers `MAX_ENEMIES_ALIVE` is ever wanted — it would require an explicit rulebook carve-out and a hash-domain change.
3. **Particle simulation location (CPU vs GPU).** §2.1 budgets VFX update on the CPU; GPU particle systems (instanced point sprites updated in a shader) would move that cost. `[DEFAULT]` CPU simulation for determinism-adjacent simplicity and debuggability. **Needs a decision** in `09-presentation.md`.
4. **The stress scene's exact projectile-driving script.** §10 specifies the target projectile load and the loadout but not the exact input-tape key sequence. `[DEFAULT]` a synthetic auto-aim tape generated at test load. **Needs a decision** when `14-testing.md` records the tape.
5. **Auto-tier default and starting tier.** §9.1 defaults to Auto starting at High. `[DEFAULT]` Auto → High start. **Needs a decision** if a slower-start policy (Auto → Medium) is preferred for unknown hardware.
6. **`performance.memory` availability outside Chromium.** §11.1's heap metric relies on a non-standard Chromium API. `[DEFAULT]` gate L1 (leak check) on Chromium only; other engines run A-gates without heap sampling. **Needs a decision** on an alternative heap proxy (e.g. pooled live-count stability as the cross-engine leak signal).