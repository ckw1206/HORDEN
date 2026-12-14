# 09 — Presentation (rendering, VFX, audio, art direction, asset pipeline)

**Status:** authoritative for the presentation design. **Build status:** built: the three.js run renderer (`src/render/scene/`: instanced actors from the snapshot, the camera rig, sky, ground and props), the procedural model recipes (`src/render/models/`: every lane without a `.glb`, and the fallback when a class or boss `.glb` is missing or fails to load), the rigged `.glb` player classes, bosses and map props (`23`; `render/scene/character-actors`, `boss-actors`, `nature-props`), the skill effects and sprite atlas (`src/render/effects/`, `22`), the loot beams, rings and gold sparkles (`render/scene/loot-actors`), the damage numbers and Essence wisps (`render/feedback`), the material library (`src/render/materials/`), the static world with hazard and portal decals and the attack telegraphs by shape, severity and wind-up, with the attacker's tell (`src/render/world/`, `01` §30), the status looks (`src/render/effects/status-fx.ts`, `01` §30), the shake controller and its cue table (`src/render/shake/`, wired to events through the render sink, `01` §28), the blob shadows, death ghosts, death puff and hit pause (`01` §28; `render/scene/shadow-mesh`, `death-ghosts`, `hit-pause`), the hit flash and impact queue (`src/app/run/hit-flash-sink.ts`), the input and settings services (`src/services/input/`, `src/services/settings/`), the in-run React UI (`src/ui/`), the run composition (`src/app/run/`), the lab renderer (`src/render/harness/`) and the debug overlay. **Not built:** the generic particle system and effect registry of §6 (the skill effects are built, §15.4), audio (§9, out of scope under `DECISIONS.md` D-32), the asset manifest, intake tooling and loading strategy (§11.1–§11.9; the `.glb` loaders are built), `services/audio`, `services/assets`, real-time shadow maps, and lock-on (`docs/STATUS.md`). **Adopted stack** (`DECISIONS.md` D-14, D-18): three.js used directly (no `@react-three/*`), React for menus/HUD with a Zustand view-model store; Rapier is adopted for the static world (D-527, which reverses D-90).
**Owner layer(s):** L4 `render` (owner) and the L3 `services` modules it consumes (`services/input`, `services/settings`, `services/audio` (§9); `services/assets` is not built). Consumes L0 `core` contracts and the L2 `sim` read-only projections (`RenderSnapshot`, `UiProjection`, `EventSource`). Owns no simulation state. The UI projection is pushed into `ui/store` by **`ui/sim-bridge` (L5)**, never by a `services`-layer module (`10` §3.2 LAY-1, IR-5a); this doc names it only because §2 reads the same snapshot cadence.
**Depends on:** `DESIGN-CHARTER.md` §2.1 (metres, Y-up, `1/60 s`, seconds/metres authoring), §2.3 (the layer model — `render` sits *above* `sim`), §2.5 (pinned stack), §3 (house style); `01-core-rules.md` (all numbers; this doc cites `R-*` and restates none); `docs/horden_spec_and_development_plan_init.md` §13 (visual and audio direction), §16.1–§16.2 (entity rendering, pooling), §20 (MVP ceiling); `02-simulation.md` §9.1 (snapshot + interpolation model), §8.2 (the **frozen** event catalogue — names used verbatim), §7.1 (RNG streams; `STREAM_COSMETIC` excluded from the state hash), §7.4 (what is not hashed); `13-performance.md` §7 (the rendering-cost numbers this doc **adopts**), §3 (the consolidated caps table), §9 (degradation tiers); `03-combat.md` §6 (Collision — collision layers, shapes per entity class); `07-world-stages.md` §2 (the region data model and its presentation-only fields), §3 (authoring, the region record); `10-modules.md` (the module map this doc places its modules in).

**Rule IDs owned:** **none new.** This document introduces no rulebook number. It cites `R-2.6`, `R-2.7`, `R-2.12`, `R-4.1`–`R-4.7`, `R-5.8`, `R-5.10`, `R-7.6`, `R-9.2`, `R-9.3`, `R-9.8`, `R-10.12`, `R-11.10`, `R-11.18`, `R-12.5`, `R-12.6`, `R-12.7`, `R-12.9`, `R-13.4`, `R-14.6`, `R-14.7`, `R-14.11`, `R-16.1`, `R-18.16`. It **adopts** every numeric budget in `13-performance.md` §3/§7/§9 rather than restating a competing one, and its own presentation tunables (new values only where `13` is silent) are named `PRES_*` and marked **new (this document)**.

---

## 1. Purpose and the read-only rule

This is the authoritative document for **how the game is drawn, heard and felt**: the three.js scene composition (three.js used directly, `DECISIONS.md` D-18), the per-entity-class rendering strategy, the instance-data bridge, the camera rig, VFX, damage numbers, telegraphs, audio, art direction, and the asset pipeline.

**The governing rule (restated from charter §2.3, and binding here):** rendering is a **pure consumer of interpolated snapshots**. It reads the sim's `RenderSnapshot` (`02` §9.1) and subscribes to the sim's typed events (`02` §8.2); it holds **no gameplay truth** and **never writes sim state**. `render` sits at L4, *above* `sim` at L2, so the read direction is legal and the write direction is impossible (charter §2.3, IR-4 in `10-modules.md`: `render` may import `sim` only through `sim/index`'s read-only surface — `RenderSnapshot`/`UiProjection` readers and `EventSource`).

*Why, in one line:* keeping rendering a read-only consumer means the simulation stays **deterministic** (a tier change or a renderer swap cannot alter a single gameplay outcome — `13` §9.5), **headless-testable** (Vitest runs the whole sim with no WebGL context, `02` §1.3), and the renderer **swappable** (the contract is the snapshot + event types, not the scene graph).

Consequences that shape every decision below:

- **No per-frame React state.** React owns menus, overlays and the *static* scene skeleton; it never owns entities or positions (AGENTS §4).
- **No simulation read of anything presentation.** The camera object, the animation graph, the shake, the particle pools, the audio graph — all live in L4/L3 and are invisible to `sim` (R-4.7: "the camera object itself is never read by the sim").
- **A missing or failed asset never changes sim state** (R-18.16); the render layer substitutes a placeholder and continues (§11.9).

### 1.1 Scope — what is in this document

| In scope | Out of scope (owner) |
|---|---|
| three.js scene composition (three.js direct, D-18), render-driver loop, instancing strategy | HUD widgets, menus, overlays, settings screens (`08-ui-ux.md`) |
| Camera rig (follow, clamp, push-in, lock-on, boss framing, shake) | Camera-*affecting* gameplay values and aim derivation semantics (`01` R-4, R-14.7; `02` §3.5) |
| VFX, particle pools, damage numbers, hit feedback, telegraph visuals | The **timing** of hit feedback and telegraph windows (sim ticks, `01` R-12.6; `02` §5) |
| Audio bus graph, cue registry, music state machine, unlock policy | What a cue *represents* in gameplay (the emitting event, `02` §8.2) |
| Art direction, asset pipeline, GLB contract, loading, placeholders | Content **schema** definitions for presentation fields (`11-content-schemas.md`) |
| The render-side halves of `13-performance.md` §7 numbers | Ownership of those numbers (`13-performance.md`) and the tier detector (`13` §9.3) |

---

## 2. Render tree composition

### 2.1 One canvas, one loop, one skeleton

There is **exactly one WebGL canvas and exactly one frame loop.** The canvas host is mounted by the app shell (`src/app/shell/app-shell.tsx`, L6), which hands `createRunRenderer` (`render/scene/create-run-renderer.ts`) to the run; the canvas is torn down when leaving a run. The frame loop is the L3 `SimLoop` (`services/clock/sim-loop.ts`, `02` §3.1); the render layer does **not** keep a second loop. There is no R3F (D-18): the scene is drawn by an explicit render call from the render driver (`src/app/run/run-driver.ts`) at the end of each frame, after the sim has stepped and the snapshot has been published.

*Why:* two loops (a renderer's own rAF and the sim's accumulator) would race, double-render, and make `alpha` ambiguous. One loop makes the frame a single, ordered, testable unit: step ticks → publish snapshot (`02` §9.1) → publish UI projection (`02` §9.2) → drain events → drive render → `gl.render()`.

### 2.2 What is built once versus what the driver mutates (every frame)

React only mounts the canvas host; `createRunRenderer` builds the scene once, imperatively.

| Element | Owner | Lifecycle |
|---|---|---|
| Canvas host, error boundary | React (`app/shell/app-shell.tsx`, L6) | Mount/unmount per run |
| Renderer, scene, sky, lights (`LIGHT_CONFIG`, `render/scene/scene-config.ts`) | `createRunRenderer` (`render/scene`) | Built once per run |
| Floor, boundary walls, platform and obstacle boxes, hazard patches, portal | `render/world` (`create-world.ts`), from `buildColliderSet` and the region's `hazards` | Rebuilt when the snapshot's `regionIndex` changes |
| Props | `render/scene/props.ts`, placed by a position hash from `PROP_CONFIG` | Built once per run |
| One body `InstancedMesh` (plus outline hull) per mesh-kind | `createRunRenderer`, geometry from `render/models` | Created at run start; capacity from `13` §5.5 |
| Camera rig | `render/scene/camera-rig.ts` | Created once per run |
| Instance matrices, per-instance colour/tint, decal transforms, shake offsets | **Imperative render driver** (`src/app/run/run-driver.ts`), mutating preallocated buffers | Every frame, zero React re-renders |
| Any React state change during a run | **Forbidden** (AGENTS §4, `02` §1.2) | — |

**The handoff, explicitly:** `createRunRenderer` builds the scene **once** at run start — the canvas, the world, and one `InstancedMesh` per mesh-kind sized to the `13` §5.5 pool capacities. Then the run driver (`src/app/run/run-driver.ts`, L6) calls the renderer each frame with the current `RenderSnapshot` and the drained event buffer, and the renderer **mutates pooled objects directly** — writing instance matrices, colours and decals into preallocated buffers. React does not re-render for the remainder of the run.

### 2.3 The explicit rule from the init brief: never one React component per enemy

**There is never one React component per enemy, projectile, orb, particle, or damage number** (init brief §16.1; `13` §7.4: "No React component per enemy"). Entities are not React nodes. The render layer reads the **packed** snapshot block (`02` §9.1: `entities: Float32Array` of `[handle, x, y, z, rotY, meshKind, tint]` rows) and writes instance matrices directly. At `MAX_ENEMIES_ALIVE` (R-11.14) plus up to `MAX_PROJECTILES_ALIVE` (R-11.14), a component per entity would be thousands of mounted nodes and would blow both the frame budget and React's reconciler; the packed-snapshot path is what makes the `13` §7.1 draw-call budget reachable at all.

### 2.4 The scene-graph roots

The design has three top-level children under the scene root, which keeps the draw structure legible and the tiers easy to apply. All three are built (`create-run-renderer.ts`); the post-processing pass under `EffectsRoot` is not.

1. **`WorldRoot`** — sky, lights, the region's world (`render/world`: floor, walls, platform and obstacle boxes, hazard patches, portal, telegraph decals) and the props. The world is drawn from the region's collider set (`buildColliderSet`) and its hazard AABBs and is rebuilt when the snapshot's `regionIndex` changes; lighting comes from `LIGHT_CONFIG`; props are scattered by a position hash (`PROP_CONFIG`). Draws inside `13` §7.1's draw budget.
2. **`ActorsRoot`** — the `InstancedMesh` set for dynamic entities (player, enemies, elites, bosses, projectiles, orbs, heal globes). One `InstancedMesh` per mesh-kind (§3), all driven by the instance data bridge (§4).
3. **`EffectsRoot`** — the damage-number mesh (`render/feedback`, §7), the skill effect sets (`render/effects`, §6.4) and the ground-loot meshes. The post-processing pass (§6) is not built.

The camera rig (`render/scene/camera-rig.ts`) and the shake controller (`render/shake`) sit outside `WorldRoot` (they transform the camera, not the world).

### 2.5 Render modules (placement)

Per `10-modules.md` §3.1, this layer's code lives in `src/render/` — `scene/` (renderer, camera rig, snapshot bridge, props, visuals), `models/` (procedural recipes, `16` §12), `materials/`, `world/` (static world and decals), `shake/`, `harness/` (the lab renderer). The presentation registries are **R14 mesh-kind visuals** (`src/render/scene/visuals.ts`) and **R20 model recipes** (`src/render/models/registry.ts`); **R15 audio cues** is not built (no audio, D-32). The registries are **presentation-only and inert with respect to the simulation** (`10` §8): adding to them can change what a player *sees*, never what the sim *computes*.

---

## 3. Per-entity-class rendering strategy

The entity classes below are exactly the ones `03-combat.md` §6 (Collision) classifies: the render representation must **match `03`'s shape per class** (a capsule-bodied enemy renders as a capsule-proportioned mesh; a sphere projectile renders as a small mesh inside its `PROJECTILE_PROBE_RADIUS_M` probe, R-2.7). "Representation" is driven by `13` §7.4: **any mesh-kind with more than `PERF_INSTANCE_THRESHOLD = 24` concurrent instances in the frustum must be a single `InstancedMesh`**; below 24, individual meshes are permitted.

### 3.1 The strategy table

The table is the **target representation once a GLB lands**; what is drawn today is the paragraph after it.

| Entity class | Representation | Material strategy | Per-frame data transferred | LOD policy (`13` §7.5) | Culling |
|---|---|---|---|---|---|
| **Player** (1 per run, 3 creatures) | Individual `SkinnedMesh` (count 1, always < threshold); rig + `AnimationMixer` | 1–2 PBR materials, per-creature texture atlas | `snapshot.player` (x, y, z, rotY, grounded) + `alpha` | none (always near camera) | none |
| **Basic enemies** (`basic_crawler` Gloomimp, `fast_skitter` Flitfiend) | `InstancedMesh`, one per archetype mesh-kind | 1 PBR material per archetype; per-instance tint via instance colour attribute (elite/status read-out) | packed `[handle…rotY, meshKind, tint]` rows → matrices | 2 levels (LOD0 ≤2.5k tris, LOD1 ≤800) | frustum + distance (`PERF_RENDER_DISTANCE_M`) |
| **Tank enemy** (`tank_bulwark` Obsidian Brute) | `InstancedMesh` (its own mesh-kind) | 1 PBR material | as above | 2 levels (LOD0 ≤4k, LOD1 ≤1.2k) | frustum + distance |
| **Ranged enemy** (`ranged_spitter` Bogcaster) | `InstancedMesh` (its own mesh-kind) | 1 PBR material | as above | 2 levels (LOD0 ≤3k, LOD1 ≤1k) | frustum + distance |
| **Explosive enemy** (`explosive_bloom`, R-11.10) | `InstancedMesh` + a **separate** windup emissive overlay mesh-kind (telegraph, §8) | 1 PBR material; overlay is additive unlit | matrix rows + windup phase from `TelegraphStarted` | 2 levels | frustum + distance |
| **Elites** (`elite_alpha` Gloomlord, `elite_stormshell` Thunderhorn, R-11.18) | `InstancedMesh` (own mesh-kind; **not** a per-instance scale of a basic) | 1 PBR material + a rim/emissive elite overlay mesh-kind | matrix rows; elite flag from the entity's `tint` lane | 2 levels (LOD0 ≤5k, LOD1 ≤1.6k) | frustum + distance; never distance-culled below `PERF_RENDER_DISTANCE_M` when the HUD boss/elite marker is active |
| **Bosses** (`guardian_rootbeast`, `finalboss_rootheart`) | Individual `SkinnedMesh` (count ≤ 2, always < threshold); rig + `AnimationMixer` + phase material swap | 2–4 PBR materials; per-phase emissive swap on `BossPhaseChanged` | `snapshot.bosses[]` (handle, hp, hpMax, phase) + transform | 2 levels (LOD0 ≤25k, LOD1 ≤8k) | never culled (focal entity; `R-4.6` framing keeps it in view) |
| **Summons** (player-owned, ≤ `SUMMON_MAX_ACTIVE` = 6, R-5.16) | `InstancedMesh` (own mesh-kind, per summon type) | 1 PBR material | matrix rows | 2 levels | frustum + distance |
| **Projectiles** (player + enemy faction) | `InstancedMesh` per projectile mesh-kind (once a kind exceeds 24 live); emissive unlit | unlit emissive; additive trail billboard in a separate mesh-kind | matrix rows (pos, rotY). Trail is a screen-space/afterimage effect (§6), not per-projectile geometry | 1 level (projectiles are small; none > 500 tris → no LOD required per `13` §7.5) | frustum + distance |
| **XP orbs** (`ORB_RADIUS_M = 0.15`, R-9.2) | `InstancedMesh`, one mesh-kind; billboard-emissive | unlit emissive + a soft glow sprite | matrix rows; magnet state is **not** transferred — the visible motion *is* the interpolated position | 1 level (≤150 tris) | frustum; distance cull tighter than `PERF_RENDER_DISTANCE_M` (new `PRES_ORB_CULL_M` = 40 / 30 / 20 by tier) |
| **Heal globes** (elite drop, R-9.3) | `InstancedMesh`, own mesh-kind (visually distinct from XP orbs) | unlit emissive, different hue | matrix rows | 1 level | as orbs |
| **Damage numbers** | Pooled **sprites** (one `InstancedMesh` of billboard quads with a glyph atlas) | unlit, depth-tested-off, additive | sprite transform + glyph index + crit flag (§7) | none | screen-space frustum + `PERF_DAMAGE_NUMBERS_LIVE_MAX` cap |
| **Zones / hazards** (persistent AoE, `lava`/`spikes`, R-2.6; `slamZone`, R-12.8) | Individual meshes (count ≤ `POOL_ZONE_CAPACITY` = 32, `13` §3 row 6) + ground decals | unlit decal (alpha-blended) + optional animated emissive | transform + a phase clock from the telegraphed windup | none (few, screen-covering) | never culled when active (readability) |
| **Decorations** (prop recipes, `16` §4.8) | `InstancedMesh` per prop mesh-kind; merged where a kind has one instance per region | 1 material per prop kind; region palette | static matrices (built once) | 2 levels for props > 500 tris; others none | frustum + distance; **culled hardest first** under degradation (§12.6) |
| **Portals** (`R-13.4`, one per wave region) | Individual mesh + a glow shader-free billboard | unlit emissive | snapshot `portal` (position, `chargeTicks / chargeTicksMax`) while `portalLive` | none (single) | never culled when charged |
| **Projectile trails / afterimages** | Screen-space afterimage / additive trail ribbon mesh-kind, pooled | unlit additive | per-trail vertex ring | none | frustum |

**Representation.** Every row above names the target representation for an imported GLB. The eight horde lanes are drawn from rigged `.glb` models with instanced skinning over a baked bone texture (`23` §8.1, `R-27.17` to `R-27.19`): one `InstancedMesh` per lane and level whatever the crowd, which is how §3.3's path 2 is met for them. The three player classes and the two bosses are drawn from their rigged `.glb` models (`23` §8), loaded at run start; their lane's instanced copy stays at zero size while the model draws or loads, and a lane whose model failed to load keeps its procedural model (§11.9). Every other kind is drawn from its procedural model (§11.11): one rigid merged geometry per mesh-kind with a toon material (§10.9, `render/scene/toon.ts`), one `InstancedMesh` for the body and one for its outline, animated by the instance matrix (§10.10). The lanes are `MESH_KIND` (`core/contracts/mesh-kind.ts`). Not built: the explosive and elite overlay mesh-kinds, a summon lane, damage-number sprites, projectile trails and glow sprites, and PBR materials. The portal is drawn by `render/world` from the snapshot's `portal`/`portalLive`. Props are scattered by `render/scene/props.ts`. That includes the player and the bosses, whose count is below the §3.2 threshold: the threshold says when instancing is required, not when it is forbidden. The `SkinnedMesh` and vertex-bake paths of §3.3 apply only once a GLB with a skeleton is imported.

### 3.2 Justifying the instancing choices

- **Instancing is chosen by *count*, not by importance** (`13` §7.4). At the `13` §10 stress scene, ≥250 enemies and up to 900 projectiles are on screen; individual meshes for those classes would be thousands of draw calls against a `PERF_DRAW_CALL_BUDGET_HIGH = 150` budget. The measured test is simply: does a mesh-kind *ever* exceed `PERF_INSTANCE_THRESHOLD` in the frustum? If yes, it is instanced by construction, not by judgement.
- **The player and the bosses are deliberately *not* instanced.** Their counts are 1 and ≤2 (the boss pool holds a handful of AoS rows, `02` §4.4), they need skeletal animation and per-entity material swaps (`BossPhaseChanged` → phase emissive), and their draw cost (2–4 calls) is negligible inside the budget. Instancing a count-1 mesh buys nothing and costs the animation graph.
- **Zones and hazards are individual meshes** because `13` §5.5 caps the zone pool at 32 and hazards are region-static; their cost is fill rate (overdraw, bounded by `PERF_OVERDRAW_BUDGET`), not draw calls.
- **Decorations are instanced per prop kind** and static — their matrices are written once at region load, never per frame, so they cost draw calls (`07` §5.6's ~120/150/70 props collapse into a few instanced kinds) but no per-frame submission work.

### 3.3 The mesh-variant threshold — when instancing is the wrong answer

`13` §7.4's threshold governs **how many instances share one mesh**. A different question is **how many distinct meshes one archetype needs** — because `InstancedMesh` carries exactly one geometry and one material set, and an archetype that is "one creature made of many animated parts" does not fit the model.

**Rule (new, this document):** an archetype whose visual decomposes into ≤ `PRES_MESH_VARIANTS_MAX = 8` distinct geometry+material pairs of **static** parts (rigid limbs, bone-baked poses, or a single shared pose) is instanced — one `InstancedMesh` per part, one draw call per part, all reading the same per-instance transform. (The procedural jointed characters of `23` do not take this path: their parts turn about joints in the vertex shader of one merged geometry, one draw per lane, `23` §6, so the part-count and draw-call cost here does not apply to them.) Example: the Gloomimp is a body + a jaw + two legs + a tail = 5 parts, so it is 5 instanced draws for the whole population, not 250.

**When instancing cannot carry per-instance animation.** `InstancedMesh` cannot run a different skeletal pose per instance — all instances of one mesh share one bone pose. Skeleton-animated enemies are therefore handled in exactly two ways, size-gated by `PERF_INSTANCE_THRESHOLD`:

1. **≤ `PERF_INSTANCE_THRESHOLD` (24) concurrent instances** → **individual `SkinnedMesh`** with a per-entity `AnimationMixer`. At ≤24 the draw-call and CPU-animation cost fits inside `PERF_ANIMATION_BUDGET_MS` (`13` §2.1) and no bake is needed. (Bosses, elites early in a run, and the player fall here — and the rule scales: as an archetype's live count crosses 24, it switches to path 2.)
2. **> 24 concurrent instances** → **vertex-animation bake with phase buckets.** The archetype's clips are baked to a **vertex-animation texture** (per-vertex offset or a pose texture) at build time, and a single `InstancedMesh` samples the texture with a per-instance animation-phase attribute. Because a per-instance *continuous* clock would need a per-instance clip uniform that `InstancedMesh` does not expose cheaply, each instance is quantised into one of `PRES_ANIM_PHASE_BUCKETS = 4` phase buckets; the population is drawn as at most 4 `InstancedMesh` draws per clip (idle/move/attack), which is why the archetype must have ≤ `PRES_MESH_VARIANTS_MAX` parts *and* a small animation set to qualify. Animations that are gameplay-critical to read (a windup, a telegraph) are **not** baked — they are drawn by the telegraph layer (§8), so a coarsely phased idle/walk loop never hides a threat.

**Consequence for authoring:** an archetype that wants more than `PRES_MESH_VARIANTS_MAX` distinct *static* parts, *or* needs genuinely per-instance skeletal animation across a large population, cannot be instanced and must be redesigned (fewer parts, a shared pose) or accept path 1's ≤24 ceiling. This is an art-and-engineering contract, checked at asset intake (§11.3), not a runtime fallback. (Both `PRES_*` values are **new (this document)** — presentation tunables, not rulebook numbers; `13` is silent on variants-as-opposed-to-instances and its Deferred list does not claim the question.)

### 3.4 Representation must not change gameplay reading

Because `03-combat.md` fixes the collision shape per class (capsule for every mobile unit, sphere for projectiles, AABB for static/pickups, circle-on-XZ for AoE), the **visible silhouette must be at least as large as the collision shape** so a player is never hit by something that looked smaller than it was. A render mesh may be *larger* than its collider (an over-hanging limb) but never *smaller*; this is a render-side invariant checked at asset intake against the archetype's `R-2.7` capsule, and it never feeds back into the sim.

---

## 4. Instance data bridge (snapshot → GPU)

### 4.1 The input: the published snapshot

Per `02` §9.1, the sim publishes a **double-buffered** `RenderSnapshot` once per rendered frame, after the tick batch, with the interpolation factor `alpha ∈ [0,1)` (R-2.12):

```ts
// OWNED BY 02 §9.1 — this is a consumer's view of the boundary, NOT a declaration.
// Do not add fields here. If this layer needs one, request it from 02 (Deferred item 5).
// Authoritative: `02-simulation.md` §9.1; type `RenderSnapshot` in `core/contracts` (L0), published by `sim/snapshot/publish-render-snapshot.ts` (L2).
// Fields this layer consumes:
//   tick, alpha (R-2.12), entities (packed rows), player, lockOnHandle (R-4.4), bosses
```

Render never reads component stores directly; it reads the published buffer. The buffers are swapped after each completed tick batch, so render never observes a partially-updated world (`02` §9.1).

This block is a **field list with a pointer to the owner** (`02` §9.1 owns `RenderSnapshot`), not a declaration. `lockOnHandle` is listed because §5.5's lock-on camera consumes it; the field itself is owned by `02` §9.1. It must exist because otherwise render has to select the lock target itself, and a render-side selection reaching the input frame becomes gameplay aim through R-14.7 and is hashed by R-14.8.

### 4.2 Interpolation of `alpha` between the two most recent sim states

The sim stores `prevPos`/`prevRotY` (`Transform`, `02` §4.4) precisely so a snapshot can carry enough for render to interpolate; **the sim never computes an interpolated value** and render never writes one back (`02` §9.1, R-2.12). The bridge holds **two** packed entity blocks — `prev` and `curr` — and, for each entity row present in both:

- `pos = lerp(prev.pos, curr.pos, alpha)`
- `rotY = angleLerp(prev.rotY, curr.rotY, alpha)` (shortest-arc, to avoid a 359°→1° spin)

An entity present only in `curr` (spawned this batch) is drawn at its `curr` position with no interpolation and **pops in**: it scales from nothing over `PRES_SPAWN_POP_S`, eased out (the value and the curve are §10.10's rows); an entity present only in `prev` (despawned) is drawn at `prev` and fades out. Matching is by the packed `handle` lane (index+generation, `02` §4.1), so a recycled slot never blends one entity's old position into another's new one — a stale handle cannot match across lives (`02` §4.1, R-16.7). This is the render-side use of the generation check; it protects a *visual* here, not gameplay.

`alpha` is frame-local (`02` §3.4) and is used by **all** interpolated consumers (camera pivot, instance matrices, telegraph decals), so everything on screen is blended by the same factor in the same frame.

### 4.3 The batching update path

For each mesh-kind, once per frame:

1. Read the number of live rows for that kind from the snapshot's `meshKind` lane (counted in one pass, no allocation).
2. For `i` in `0..n-1`: compute the interpolated transform, compose into a preallocated `Float32Array` of 16-float matrices at offset `i*16` (a direct write into the `InstancedMesh.instanceMatrix.array`, never a `Matrix4` per entity), and write the tint lane into the instance-colour attribute.
3. Set `instanceMesh.count = n`, push the preallocated live-prefix record (`start` 0, `count n × itemSize`) into `instanceMesh.instanceMatrix.updateRanges` — `three` clears that array after each upload — and set the attribute's `needsUpdate = true` (and the colour attribute's), so each frame's upload covers the live rows only.
4. LOD selection (`13` §7.5): pick the level by squared camera distance × `PERF_LOD_BIAS` and write into the LOD's own `InstancedMesh`.

The camera-frustum cull and the distance cull (`PERF_RENDER_DISTANCE_M`, `13` §7.5) are applied as a **compaction pass**: rows beyond the distance are skipped and `n` is the count of survivors, so culling costs one branch per row and never a separate pass over the scene graph. Frustum culling for instanced meshes is by the mesh's bounding sphere; per-instance frustum rejection is the compaction pass's job.

### 4.4 The hard rule: the bridge allocates nothing per frame

**Binding (AGENTS §4: code reached from the fixed-step update or the render loop does not allocate):** the instance data bridge **allocates nothing per frame.**

- Instance matrices, colour attributes, interpolation scratch, the `prev`/`curr` block references, the per-kind counters and the LOD-selection scratch are all **preallocated once** at run start, sized to the `13` §5.5 pool capacities — render-side pool memory target **≤ 32 MB** (`13` §7.7).
- No `new`, no object/array literals, no `Matrix4`/`Vector3` temporaries, no `.map/.filter/.slice`, no closure per frame (per-entity work is an indexed loop, not a callback). Reusable `Matrix4`/`Quaternion`/`Vector3` scratch values are created once and reused.
- The only per-frame writes into three.js objects on the batching update path (§4.3) are the interpolated matrices and tints composed into the preallocated instance attribute arrays (step 2), the `needsUpdate` flags and the live-prefix upload ranges pushed into each instance attribute's `updateRanges` (step 3) — from a record preallocated once, since `three` clears the array after each upload — and the `count` and `visible` set on every drawn `InstancedMesh` (body, outline hull and LOD level); the buffers themselves are never reallocated. A capacity change is a design change (§12.7), never a runtime `resize`.
- The `13` §6.3 allocation-guard tests and the `13` §11.1 profiler counter (`pool.grow`) cover the render loop's allocation surface as well as the sim's; a non-zero render-side allocation counter fails the gate. There is no second hot-path allocation counter: the render loop's allocation surface is not covered by a counter, and `13` §6.3's per-surface guard tests are sim-side only. **A render-side allocation instrument is open work, not a covered surface.**

---

## 5. Camera rig

The camera is entirely L4 (`render/scene/camera-rig.ts`), reads only the read-only snapshot, and **never writes sim state** (`01` §4 preamble; R-4.7). All numeric constants below are **cited** from the rulebook's camera-constants table (`01` §R-4.1–R-4.6) and are not restated with values here.

**Built so far:** `src/render/scene/camera-rig.ts` holds the follow spring, the yaw/pitch smoothing and the pitch clamp as pure maths, and `create-run-renderer.ts` places the three.js camera from its pose. The `PitchNode`/`Camera` object hierarchy below is the design's shape, not the code's: the code computes one eye position and a look-at point. Collision push-in (§5.4) and boss framing (§5.5) are built (`setColliders` and `setBossFocus` on the rig; `render/world` feeds them, `DECISIONS.md` D-170); lock-on (§5.5) is not built. The shake controller (§5.6) is built as `render/shake` (`R-4.5`'s budget, the offset applied to the pose the rig returns) but is not yet wired to the events that would drive it, because no shake event exists (`02` §8.2). The default pitch before the first input frame is `DEFAULT_CAMERA_PITCH_RAD` (`src/core/contracts/camera.ts`), shared with `services/input` so the camera does not jump on the first sample; it has no rule ID and is the owner's to confirm.

### 5.1 Rig hierarchy

```
WorldRoot-independent:
  CameraRig        (Object3D at the smoothed pivot; yaw applied here, R-4.1/R-4.2)
    └ PitchNode    (Object3D; pitch applied here, clamped per R-4.2)
        └ Camera   (PerspectiveCamera, CAM_FOV_DEG, R-4.1; pushed position, R-4.3)
  ShakeController  (adds a post-transform positional + yaw offset to Camera, R-4.5; §5.6)
```

The rig is built once by `createRunRenderer` (§2.2) and then updated imperatively by the render driver each frame. The rig owns exactly three things: the pivot position, the yaw, and the pitch — plus, transiently, the pushed-in distance and the shake offset.

### 5.2 Follow spring and its parameters

The pivot tracks `playerPos + (0, CAM_HEIGHT_M, 0)` with **exponential smoothing** in exactly the rulebook's form (R-4.1): `p += (target − p) × (1 − exp(−dt / CAM_POS_SMOOTH_S))`, where `dt` is the real frame delta **in seconds** and `CAM_POS_SMOOTH_S` is the rulebook constant. Yaw/pitch smoothing uses `CAM_ROT_SMOOTH_S` (R-4.1, R-4.4). The pivot target is the **interpolated** player position (§4.2), so the camera is smooth even though the sim steps at 60 Hz. Note this is a *render* spring driven by real elapsed time — it is a presentation feel, not sim state, and is explicitly outside the sim's determinism domain (a camera difference between two runs is not a defect because the camera feeds nothing into the sim except the aim yaw that goes through the input frame, R-4.7).

**The render-side frame ceiling.** `renderer.draw` is handed at most `CAMERA_CONFIG.maxDrawDtS` = `PRES_DRAW_DT_MAX_S` (§10.10; a presentation tunable with no rulebook ID — the sim's own frame-delta clamp and discard policy stay owned by `services/clock` under R-14.2, and this ceiling must not reuse that constant). A stall longer than the ceiling must not move the follow springs or the framing blend a whole step; when it bounds, and when the tab returns from hidden, the driver calls `renderer.resetView()` (`run-renderer.ts`), which drops the rig's smoothed state so the next frame snaps to its goal instead of easing across the gap. Plain pause/resume resets nothing (§4.2's accumulator rule already covers it, R-14.9).

**The look-ahead lead (reserved; default off).** `CAMERA_CONFIG.lookAheadM` = `PRES_LOOKAHEAD_M` (§10.10) bounds a lead offset eased into the pivot's **target** along the player's rendered movement — never the aim, which input owns (R-14.7). Its goal is the movement velocity times the follow spring's time constant (R-4.1 — reusing it, so no new smoothing tunable), capped at the reach, and the offset eases toward that goal on the same spring, so a direction flip pulls the camera without whipping it; boss framing is excluded by fading the offset with the framing blend (R-4.6), and a reset or a non-positive frame delta seeds it at zero, so no first-frame whip. Zero ships, which leaves the pivot exactly at the R-4.1 law point; a nonzero value moves the pivot off R-4.1's wording, so adopting one is a rulebook change (01 §4), which this document does not own.

### 5.3 Pitch/yaw clamps and the mouse input path

- **Pitch clamp:** elevation is clamped to `[CAM_PITCH_MIN_RAD, CAM_PITCH_MAX_RAD]` (R-4.2). Yaw is unclamped.
- **Sensitivity:** mouse sensitivity is the player setting `camSensitivity ∈ [0.1, 5.0]`, default 1.0 (R-4.2); it scales the yaw/pitch *deltas* and never the clamp or distance constants.
- **Input path (this is the one place render and sim meet, and it is one-directional):** the pointer's raw deltas are captured by `services/input` (L3, R-14.6). The **yaw/pitch accumulator lives in `services/input`**, which owns sensitivity, the pitch clamp (R-4.2), and any yaw bias the player's own input selection applies, and publishes `InputFrame.aimYaw`/`aimPitch` each frame (R-14.7). `render/scene/camera-rig.ts` **reads** those values to orient the rig and never writes the sim. **Render contributes nothing to `aimYaw`.** Anything render-derived inside `InputFrame.aimYaw` would become a gameplay aim term through R-14.7, and R-14.8's guarantee — the same `InputFrame` sequence plus `runSeed` produces the same state hash — would stop holding, because the render camera is driven by real elapsed frame time, not by the fixed tick. Lock-on needs no such push: the **sim owns target selection and publishes its result**, and the camera reads that handle (§5.5).

### 5.4 Collision push-in

R-4.3 fixes the mechanism: each frame, a sphere-cast from the pivot toward the desired camera position at radius `CAM_PROBE_RADIUS_M`; if blocked, the camera is placed at the first-hit distance minus `CAM_COLLISION_PAD_M`, floored at `CAM_MIN_DISTANCE_M`. Push-in is **instant**; push-out returns to `CAM_DISTANCE_M` smoothed over `CAM_PUSHOUT_SMOOTH_S`.

**What it queries (and how it stays in budget):** the sphere-cast is against the **region's static geometry only** — the same AABB set the sim builds from the region record (`buildColliderSet`, `07` §3.2). Render does not own a physics world; it reads the static AABB list once at region load and runs a **custom ray-vs-AABB sweep** over it in the render driver (`sweepDistance` in `render/scene/camera-rig.ts`), sized by the obstacle budget of `07` §5.6 (blocking and step obstacles, platforms and walls — a few dozen AABBs). A linear sweep over a few dozen AABBs once per frame is well inside `PERF_RENDER_SUBMIT_BUDGET_MS` (`13` §2.1) and needs no spatial structure. It must **not** query the sim's dynamic grid (`03` §6, Collision — "Broad phase") — enemies do not push the camera, which matches R-4.3's "blocked" being about geometry, not creatures. The static AABB list is a read-only presentation copy; the authoritative collider set remains the sim's (`07` §3.2 "no collider data originates in a mesh").

### 5.5 Lock-on and boss framing

- **Lock-on (R-4.4):** toggle is the `LOCK_ON` button bit in `InputFrame` (R-14.6, `02` §3.5). While locked, the rig yaws toward the target using `CAM_ROT_SMOOTH_S`; the target is a valid target within `LOCKON_MAX_RANGE_M` and within `LOCKON_MAX_ANGLE_DEG` of camera forward; it is released when it dies, exceeds `LOCKON_RELEASE_RANGE_M`, or the player re-toggles; a horizontal mouse delta beyond `LOCKON_BREAK_DELTA_DEG` re-acquires (all R-4.4). **Target selection is sim-owned and this layer never performs it.** R-4.4 governs what the camera does with a lock; *which* entity is locked is selected by the sim's `nearest` query (`13` §4.4's `queryNearest`, R-5.6's tie-break), so there is exactly one selection authority. Render therefore re-derives **nothing**: it reads the handle the sim publishes (`lockOnHandle`, `02` §9.1) and anchors the rig to that entity's interpolated transform (§4.2). A render-side target guess would change the aim the sim receives through R-14.7 and is forbidden.
- **Boss framing (R-4.6, gated by `BOSS_INTRO`, R-12.9):** during `BOSS_INTRO` the rig lerps over `BOSS_INTRO_FRAME_S` to a two-shot: pivot → the midpoint of player and boss, distance → `BOSS_FRAME_DISTANCE_M`, pitch → `BOSS_FRAME_PITCH_DEG`. When `reduceMotion` is on (R-14.11) framing is **skipped** and the intro duration is halved (R-4.6/R-12.9).

### 5.7 Camera feel (R-4.8–R-4.12, R-28.12)

Built in `camera-rig.ts` (the springs) and `feel.ts` (the inputs), all damped and none moving the pivot or eye by a step:

- **Look-ahead (R-4.8)** is on: `CAM_LOOKAHEAD_M` along the render-side movement, `CAM_LOOKAHEAD_LEAD_S` of lead, on the follow spring; boss framing fades it.
- **Field-of-view kick (R-4.9)** from a dash (the render-side dash detection the animation state machine uses, R-27.13), an ultimate (`UltimateUsed`) and a level-up (`LevelReached`); the rig returns `pose.fovDeg` and the renderer sets the camera's `fov` when it moves.
- **Density pull-back (R-4.10):** `crowdDensity` counts the non-boss enemy rows near the player each frame, with no allocation.
- **Threat lean (R-4.11):** a living boss or the snapshot's lock-on handle leans the pivot toward it. The lock-on yaw (R-4.4) is still not built.
- **Run-end push-in (R-28.12)** closes the eye in and, after a victory, moves the pivot toward the last boss seen by at most `RUN_END_FOCUS_MAX_M`; the eye is walked back along its ray until it sees the player's feet over any low solid (`segmentBlocked`), and the player ends inside `RUN_END_FRAME_BOUND` of the frame's centre.
- **Run-end readability (R-28.14):** the defeat beat starts on the player's death event (the renderer's `impact`, `self` death) instead of at `RUN_RESULTS` `PLAYER_DEATH_LOCKOUT_S` later (R-7.8); `app/run/presentation-hold` keeps the results hold to what is left of the beat. The rig's pitch rises to `RUN_END_PITCH_RAD` over the beat and `clearCrowdAround` (`feel.ts`) shrinks the crowd rows near the player out of the eye's line, on the near and far pools, and each one's blob shadow by the same factor (the shadow whose centre is the row's `(x, z)`, taken once); the factor is recorded by handle (`createCrowdClear`, emptied at the start of each clearing) for the status sprites, the telegraph decals and the head a damage number is placed at, never on a held frame. `tests/unit/render/scene/run-end-readability.test.ts` packs a crowd around the player on both maps' solids and checks the eye-to-chest segment; real-run frames are in `artifacts/run-end-camera/` (`tests/browser/run-end-camera.spec.ts`).
- **Frame bound (R-4.13):** a dash with the look-ahead keeps the player within the central 60 % of the frame; `camera-feel.test.ts` runs it for eight directions, two aims and three run speeds.
- All of it is off under `reduceMotion` (R-4.12).

### 5.6 Screen shake — a pure render effect derived from events

**The sim emits no shake event.** `02` §8.2 states it explicitly: "No screen-shake event exists: shake is pure render (R-4.5) and is derived by the render layer." The app's render sink (`app/run/hit-flash-sink`) queues the events that cue a shake and the run driver hands them to the renderer (`RunRenderer.flashHit`, `RunRenderer.impact`), which turns each into one `addImpulse` call through the cue table of `render/shake/cues` (`01` R-28.4):

| Derived from | Impulse | Notes |
|---|---|---|
| `DamageDealt` (`targetHandle` = player) | `SHAKE_HURT_MIN` to `SHAKE_HURT_MAX` by the damage | player-taken hits only; enemy-taken hits do not shake |
| `KnockbackApplied` on the player | `SHAKE_HEAVY` | a boss slam or charge |
| `DamageDealt` (by the player, `wasCrit`) | `SHAKE_CRIT` | crit impact feedback |
| `UltimateUsed` | `SHAKE_ULTIMATE` | the largest non-boss impulse |
| `BossDefeated` | `SHAKE_BOSS_DEFEAT` | encounter punctuation |

Hurt, heavy and crit cues carry cooldowns so a crowd cannot flush the larger impulses out of the ring. The offset is applied to a copy of the rig's eye and yaw each frame (the rig's own pose is its smoothed state), and the yaw part turns the camera after it looks at the pivot. Shake is off under `reduceMotion` and scaled by the `shakeIntensity` setting (R-28.15).

The player's `shakeIntensity` setting (R-28.15: off, low or normal) multiplies every request before it enters the ring, so the budget below is unchanged; the same section's camera distance (R-4.14), bloom (R-29.14) and damage-number (R-24.16) settings are read by the renderer through `RunRenderer.setLook`, once a frame, and are render only.

The budget is exactly R-4.5: impulses are additive, at most `SHAKE_IMPULSE_CAP` (8) impulses live with the oldest dropped on overflow, each decaying exponentially over `SHAKE_DECAY_S`; total displacement is clamped to `SHAKE_MAX_AMPLITUDE_M` and total yaw to `SHAKE_MAX_YAW_RAD`. **Shake is disabled entirely when `reduceMotion` is on** (R-14.11/R-4.5) and scaled by the `shakeIntensity` setting (R-28.15). The shake controller applies its offset **after** all other camera transforms (pivot, push-in, framing) so a shake can never fight the push-in floor or the framing lerp; it is added to the camera's local position/yaw and never to the pivot.

---

## 6. VFX system

**Built in part** (§15.4; `22` for the skill sets): `render/effects` holds the effect pool, the shapes and the sprite atlas. The generic registry, particle system and post-processing pass of this section are the design for what is not built.

### 6.1 Effect definition shape

Every effect is a **data record** in the presentation effect registry; an effect is never a code branch. Per `10` §8 the effect registry is presentation-only.

```ts
interface EffectDef {
  id: string;                    // stable, e.g. "fx_explosion_fire", referenced by content/07 fields
  kind: "particles" | "afterimage" | "decal" | "trail" | "screenflash";
  emitter: EmitterSpec;          // spawn pattern; see §6.3
  lifetimeS: number;             // authored in seconds; converts to frames in render only
  blendMode: "additive" | "alpha";
  textureId: string;             // public/assets/fx/*
  priority: 0 | 1 | 2;           // 0 = drop-first under saturation, 2 = never dropped (§6.5)
  tierFloor: Tier;               // minimum tier at which this effect plays at all
}
```

Effect ids are authored as **string ids** in content (the `portalFxId` field of `RegionDef`, `07` §2.2) and in the event bindings below; none of them is a rulebook number, so this doc does not restate a value.

### 6.2 The effect registry, keyed by effect id

`render/effects/registry.ts` maps `EffectDef.id → EffectDef`. It is the single place effects are declared. Adding an effect is **one record + one registry line** — no existing system or effect changes (`10` §7.6 pattern, the add-a-status-effect recipe). The registry is a presentation registry (compare `10` §8 registry class); it is inert with respect to the simulation.

### 6.3 Particle/emitter strategy and limits

Particles are **CPU-simulated** into pooled instance attributes (positions/velocity/life in preallocated typed arrays) and rendered as one or a few `InstancedMesh` point/quads draws. This resolves `13-performance.md` Deferred item 3 ("Particle simulation location (CPU vs GPU) … Needs a decision in `09-presentation.md`"): **decision — CPU simulation**, for one reason: it matches the `13` §2.1 budget line (`PERF_VFX_BUDGET_MS` is a *CPU* VFX-update budget) and keeps particle state debuggable and deterministic-adjacent with no shader-authoring surface, at a particle count (`PERF_PARTICLES_TOTAL_MAX = 4096`) that CPU simulation handles comfortably. GPU particles would move that cost off the budget line and reintroduce a shader-variant surface this MVP does not need. (Recorded here so the `13` deferred item can be closed.)

Limits are **adopted from `13`** and never re-invented:

| Limit | Value | Source |
|---|---|---|
| Particles per effect | `PERF_PARTICLES_PER_EFFECT_MAX` | `13` §3 row 9 (High 64 / Med 32 / Low 16 per `13` §9.2) |
| Total live particles | `PERF_PARTICLES_TOTAL_MAX` | `13` §3 row 10 (High 4096 / Med 2048 / Low 1024) |
| Particle pool capacity | `POOL_PARTICLE_CAPACITY` = 8192 | `13` §5.5 |
| Effect density multiplier | `PERF_EFFECT_DENSITY` | `13` §9.2 (High 1.0 / Med 0.6 / Low 0.35) |
| Overdraw budget | `PERF_OVERDRAW_BUDGET` | `13` §7.3 (High 2.5× / Med 2.0× / Low 1.7×) |

`PERF_EFFECT_DENSITY` scales the **spawn count** of every effect (a density-0.6 explosion emits 60% of its particles); it never changes an effect's lifetime or timing, so readability of the *window* is preserved while the *fill* drops.

### 6.4 The effect-to-event binding table (event names verbatim from `02` §8.2)

`render/effects` subscribes to the sim's `EventSource` and dispatches to the effect registry. Event names below are **verbatim** from `02` §8.2, which is the frozen owner of the catalogue; no event is invented here.

| Triggering event (`02` §8.2) | Effect (registry id) | Priority | Attachment |
|---|---|---|---|
| `AbilityFired` (a skill with an effect set, `22`) | `vfx_<skillId>` cast phase, then its travel phase | 1 | scene-anchored at `origin`, the travel flying to the target's position at the cast |
| `DamageDealt` (a skill with an effect set, `22`) | `vfx_<skillId>` impact phase; impacts of one set on one target within `VFX_IMPACT_COALESCE_S` play once (R-25.4) | 1 | scene-anchored at the target's position in the snapshot drawn last frame |
| `DamageDealt` with `wasCrit` | the crit burst of R-24.2, `CRIT_BURST_S` long, in the hit element's colour | 1 | as above |
| `AbilityFired` | `fx_<abilityId>_cast` (muzzle + emissive flash at `origin`) | 1 | scene-anchored at `origin`; not entity-attached |
| `AbilityFired` (projectile-spawning) | `fx_trail_<element>` (afterimage/trail) | 1 | attached to the projectile entity by handle |
| `EntityDied` | `fx_death_<archetype>` (dissolve/puff at the entity's last transform) | 1 | scene-anchored at the death position (survives the entity, §6.6) |
| `DamageDealt` | `fx_hit_<element>` (impact sparks); crit variant when `wasCrit` | 1 | attached to `targetHandle` if alive, else scene-anchored |
| `DamageDealt` (`amount` over a threshold) | `fx_hit_heavy` | 1 | as above |
| `KnockbackApplied` | `fx_knockback` (directional dust) | 0 | attached to `targetHandle` |
| `StatusApplied` | The status's look (R-30.7): the body colour multiplier and a looping sprite, from `STATUS_LOOKS` | 0 | the drawn entity, by handle; sprites within `STATUS_FX_RANGE_M` of the player |
| `StatusExpired` | The look is removed (R-30.7) | 0 | as above |
| `InvulnerabilityConsumed` | `fx_invuln_pop` | 0 | attached to `handle` |
| `TelegraphStarted` | `fx_telegraph_<kind>` (the indicator, §8) | 2 | attached to `handle` for the whole windup |
| `BossPhaseChanged` | `fx_boss_phase_<phaseIndex>` | 2 | attached to `handle` |
| `BossEnraged` | `fx_boss_enrage` | 2 | attached to `handle` |
| `BossDefeated` | `fx_boss_death` | 2 | scene-anchored at the boss position |
| `SummonCreated` | `fx_summon_spawn` | 0 | attached to `summonHandle` |
| `XpCollected` | `fx_xp_collect` (absorb flash on the player) | 0 | attached to the player |
| `LevelUpOffered` | `fx_levelup` (full-screen rise; §7.4) | 2 | player-anchored, never dropped |
| `UpgradeApplied` | `fx_upgrade_selected` | 1 | player-anchored |
| `AbilityEvolved` | `fx_evolution` (the evolution effect; §7.4, R-10.12) | 2 | player-anchored, never dropped |
| `PortalSpawned` | `fx_portal_open` (via `portalFxId`, `07` §2.2) | 1 | attached to `handle` |
| `PortalChargeChanged` | `fx_portal_charge` (charge fraction drives emissive) | 1 | attached to `handle` |
| `RegionTransitionStarted` | `fx_region_fade` (screen fade; §12.6) | 2 | screen-anchored |
| `RunEnded` | `fx_boss_death`-class victory/defeat flourish | 2 | screen-anchored |
| `WaveStarted` | `fx_wave_start` (edge flourish) | 0 | screen-anchored |
| `RoundEventStarted` | `fx_event_<eventId>` (the banner is UI, `08`; this is the world effect: `blessing_aura` a pulsing ground ring that follows the player, `demon_surge` a violet screen-edge tint, `treasure_imp` a gold sparkle trail on the imp, `star_fall` none until a telegraph) | 2 | player-anchored or screen-anchored; ends on `RoundEventEnded` |
| `RoundEventEnded` | `fx_event_<eventId>_end` | 0 | as the start effect |
| `RoundCleared` | `fx_round_clear` (edge flourish) | 0 | screen-anchored |
| `TelegraphStarted` (`telegraphKind: starfall`) | `fx_telegraph_starfall`: the ground circle fills over the windup while a star descends to it, then an impact burst (`render/effects/skill-star-fall`, D-712) | 2 | attached to `handle` for the whole windup |

Events not listed (e.g. `EntitySpawned`, `EssenceBanked`, `RerollUsed`) have **no VFX binding** in the MVP and are handled by UI or by nothing. The indicator's duration stays sim-owned (§8.1).

### 6.5 The global effect budget and the overflow policy

The presentation effect budget is bounded by the `13` counters, and overflow follows a **priority-first** policy because several effects can request particle spawns in the same frame:

1. Sum the frame's requested particles across all spawning effects (each already capped at `PERF_PARTICLES_PER_EFFECT_MAX` × `PERF_EFFECT_DENSITY`).
2. If the total request would exceed `PERF_PARTICLES_TOTAL_MAX`, **drop requests in ascending `priority`** (priority 0 first), then oldest-effect-first within a priority, until the request fits. This is the concrete meaning of "which effects drop first under saturation": **priority 0 (status ticks, knockback dust, wave flourishes) drop first; priority 2 (telegraphs, boss phase/death, level-up, evolution, region fade) never drop.** Priority 1 (impacts, cast flashes, trails) is the middle band and drops only after all priority-0 requests are gone.
3. At the pool level, if `POOL_PARTICLE_CAPACITY` is exhausted, the oldest particle is **recycled** (age-based eviction) and counted, exactly as `13` §3 row 10 specifies. The counter is reported to the `13` §11 profiler.

Rationale for the priority ordering: the brief requires attacks to be **telegraphed and avoidable** (`01` R-12.6 `_Why`; init brief §7). A telegraph that flickered out under load would break a gameplay promise, so telegraphs sit at priority 2 and are never evicted; a decorative wave flourish is safe to lose. Readability outranks beauty (§10.4).

### 6.6 Effects attached to entities that may die mid-effect

An effect can outlive its entity. Rules:

- **Attachment is by handle, and the handle is re-validated each frame** against the snapshot's entity block. If the handle is absent or its generation no longer matches (`02` §4.1), the effect **detaches and continues in world space** from its last known transform. It never reads a freed slot, and it never follows a recycled slot to a new entity.
- **`EntityDied` effects are always scene-anchored**, not attached (a `DYING` entity is removed from targeting/collision and despawns at `CleanupSystem`, `02` §4.3; its death VFX must survive the despawn).
- **A killed enemy leaves a death ghost and a puff (`01` R-28.2, R-28.3).** On `EntityDied` of a drawn non-boss enemy the renderer copies the row's last drawn matrix, colour and joint pose from its lane's pool into a fixed ring of `DEATH_GHOST_POOL_MAX` ghosts (the oldest dropped). The ghost widens while it flattens and shrinks away over `DEATH_GHOST_S`, written back into the same lane pool each frame, so it draws through the lane's own mesh with no extra call; the `death_puff` effect shape (smoke and debris cells of the Kenney atlas) plays at the spot. A boss keeps the dying model its own actor draws.
- **The render layer's `DYING` window is a presentation choice, not a sim state.** The sim holds a `DYING` entity for `DEATH_DURATION_S` (R-7.6) and only then emits `EntityDespawned`; the render layer may play a death animation across `EntityDied`→`EntityDespawned` and, once despawned, the instance slot is released. The sim owns the *duration*; render owns the *visual*.
- **No effect may extend an entity's life or block its removal.** Effects hold pooled visual state only (§4.4), never a sim handle that keeps something alive.

---

## 7. Damage numbers and hit feedback

### 7.1 Ownership boundary with `08-ui-ux.md`

**This document owns the world-space floating combat text and the hit-feedback effects; `08-ui-ux.md` owns the HUD.** The line, stated explicitly:

| Concern | Owner |
|---|---|
| Floating damage/crit numbers in world space, their pool, cap, spawn position, motion, glyph atlas | **`09` (this doc)** |
| Hit flash on the entity mesh, crit indicator flash, screen flash | **`09` (this doc)** |
| The **live-count cap** `PERF_DAMAGE_NUMBERS_LIVE_MAX`, the pool `POOL_DAMAGE_NUMBER_CAPACITY`, and the **overflow policy** at that cap | **`13-performance.md`** §3 row 8 / §5.5 (adopted here, not re-set). `08-ui-ux.md` §9.2 conforms to `13` | |
| The HUD's health/XP/cooldown readouts, the boss HP bar, the level-up overlay contents | **`08-ui-ux.md`** (consumes the `02` §9.2 `UiState` projection) |
| The **painterly** presentation of the level-up overlay and evolution card | **`08-ui-ux.md`**; the *in-world* level-up/evolution VFX is `09` |

So: a number that floats over an enemy is `09`; a number that sits in the HUD is `08` (and it arrives via the projection, never via the render layer).

### 7.2 World-space damage numbers

**Built** (`render/feedback`: `damage-numbers`, `number-mesh`; §15.1). The design below is what it follows.

- **Pool and cap:** pooled sprites, `POOL_DAMAGE_NUMBER_CAPACITY = 128` (`13` §5.5), live cap `PERF_DAMAGE_NUMBERS_LIVE_MAX` (64 High / 32 Med / 16 Low, `13` §3 row 8 / §9.2). **At the live cap, the *newest* number is dropped and counted** (exactly `13` §3 row 8's policy); existing numbers age out on their own lifetime. Numbers are never allowed to displace a telegraph or a hit flash.
- **Spawn:** on `DamageDealt`, at the `targetHandle`'s interpolated head position in world space. `amount` and `wasCrit` come from the event payload (`02` §8.2: `sourceHandle, targetHandle, amount: f64, overkill: f64, element, wasCrit: bool, abilityId | null, tick`; `abilityId` is `null` for an enemy hit).
- **Crit presentation:** a crit number is larger, a distinct hue, and carries the crit indicator; a normal number is plain. The **crit indicator** (init brief §13.2) is a short-lived emissive burst at the target plus the enlarged crit glyph — a render-side flourish keyed off the existing `wasCrit` field, requiring no new event.
- **Aggregation/cap policy:** rapid multi-hit from one source within a short window (e.g. a multi-tick zone) may be **aggregated** into one accumulating number for `PRES_DMG_NUM_AGGREGATE_S` = 0.25 s (**new**) so a burning enemy does not spawn dozens of overlapping glyphs; aggregation is a render-side merge keyed by `(targetHandle, sourceHandle)` and never changes the damage the sim applied. Aggregation happens **below** the cap — it reduces how fast numbers are created, so the cap is reached less often; it is not an overflow behaviour. **The overflow policy is exactly `13`'s:** at the cap no aggregation is attempted and the newest number is dropped and counted (`13` §5.5's capacity table owns it; this layer is a consumer and has no accumulate-on-overflow path).
- **Motion:** a short world-space rise with a fade, billboarded to camera; the glyph set is an atlas texture (digits, `x`-multiplier, `CRIT`), so a number is one instanced quad with a glyph-index (and therefore one draw for all numbers).

### 7.3 Hit flash and crit indicators

- **Hit flash** (built: `app/run/hit-flash-sink.ts` queues each frame's `DamageDealt` hits for the run renderer)**:** on `DamageDealt`, the target entity's instance tint lane is pulsed bright for `PRES_HIT_FLASH_S` (the value is §10.10's row) and decays. Because enemies are instanced (§3), the flash is written into the **instance colour attribute**, not a per-entity material — so a flash costs zero extra draw calls and zero React work.
- **Crit indicator:** as above, keyed off `DamageDealt.wasCrit`; adds a brief emissive rim/burst at the target and a distinct number style.
- **Element read-out:** the `element` lane of `DamageDealt` selects the flash hue (Fire/Physical/etc. per the content's `Element`), keeping damage type readable at a glance.

### 7.3a Hit pause (`01` R-28.8)

On a player critical kill, a critical hit on a boss and a boss defeat the renderer holds the picture for `HIT_PAUSE_CRIT_KILL_S`, `HIT_PAUSE_BOSS_HIT_S` and `HIT_PAUSE_BOSS_DEFEAT_S` of real time, with a cooldown of `HIT_PAUSE_COOLDOWN_S` between starts. A held frame draws the last frame's instance pools again, without calling the bridge, with the animation clock, effects, damage numbers and the class and boss models held; the camera shake still runs. The sim is never paused and no tick is skipped, so the picture catches up when the hold ends. Off under `reduceMotion`. The kill is known to be critical because the sink drains hits before impacts and the renderer remembers the targets of the frame's critical hits.

### 7.4 Level-up and evolution effect presentation

**Level-up: built (R-28.9). Evolution: not built.** A `LevelReached` plays `level_up_burst` (rings, a ring of light shafts and sparks, in gold) on the player with a shake impulse, a field-of-view kick and a HUD flash, and the upgrade overlay arrives `LEVEL_UP_BEAT_S` later (`08` §6.9). The rest of this section is the design for the evolution flourish and for the world desaturation, neither built. Pickups (R-24.12–R-24.15): XP orbs curve in, each collection sparkles on the player (rate-limited), a loot drop plays a ring on collection, and an Essence wisp trails, pulses and carries a halo. Dash and ultimate cues are R-28.10 and R-28.11; the run-end beat is R-28.12.

- **Level-up (R-9.8, `LevelUpOffered`):** the in-world effect is a rising column/ring at the player plus a brief desaturation of the world behind it, and the **overlay itself is `08-ui-ux.md`'s** (React). The in-world effect is priority 2 (§6.5) — it is never dropped. During the level-up grace window the sim keeps stepping (`02` §6, R-14.4), so the effect plays over live motion, not a freeze.
- **Evolution (R-10.12, `AbilityEvolved`):** a distinct, larger flourish (priority 2), visually distinguishable from a normal level-up so an evolution reads as a milestone; the card that names it is `08`'s. The effect is keyed off `AbilityEvolved`'s payload only (no new event).

---

## 8. Telegraph presentation

### 8.1 Timing is locked to sim ticks, never frame time

R-12.6 owns telegraph timing: every boss attack declares **windup / active / recovery** in ticks (authored in seconds, converted at load), the indicator **appears at windup start and must be visible for the entire windup**, heavy attacks extend the windup to the heavy value, and enrage scales windups (R-12.7) but never below the rulebook's minimum. The sim emits `TelegraphStarted` with `{ handle, kind, windupTicks: u32, tick }` (`02` §8.2) — the *window* is sim state.

**The rule this doc enforces:** the telegraph indicator's progress is computed **from the sim tick count and `windupTicks`**, not from a render-side timer and not from wall-clock. Concretely, the indicator's fill fraction is `(currentTick − startTick) / (endTick − startTick)` where `currentTick` is the snapshot's tick lane and `startTick`/`endTick` come from the snapshot's `telegraphs` row or `attackRows` row (`02` §9.1, R-30.1). The visual therefore advances in **whole-tick steps** (interpolated by the same `alpha` as everything else, §4.2), so the indicator reaches full exactly when the sim's active window begins, on every machine and every replay, regardless of frame rate. A render timer would drift from the sim and lie to the player about when the hit lands — which would break R-12.6's avoidability promise. No telegraph effect may use `performance.now`, a `setTimeout`, or an elapsed-since-mount value.

### 8.2 How telegraphs are drawn

| Telegraph kind | Visual | Layer |
|---|---|---|
| Enemy attack wind-up (`telegraphStyle`: `tlg_melee_arc`, `tlg_melee_slam`, `tlg_ranged_aim`, `tlg_detonate_bloom`, R-11.10) | A ground decal from the attack's own reach (R-30.1) in the shape the registry names (R-30.3): a sector, a circle, an aim line, a detonation circle. Fill sweeps 0→1 over the wind-up, bright leading edge, pulsing rim, a flash when it appears, an eruption burst when the attack lands (R-30.2). Colour by severity (R-30.4). The attacker's body brightens and reddens as the hit nears (R-30.6) | `render/world/telegraph-decals`, `telegraph-registry`, `render/models/animate` |
| Boss attack wind-up (`rb_swipe`, `rh_cleave`, `rh_lash`, `rb_rootquake`, `rh_heartburst`, `rb_seedpack`, `rh_riftpulse`, and the moving moves `rb_charge`, `rb_leap`, `rh_rush`, `rh_heartfall`, D-685) | The same decal from the move's effect record (`content/bosses/moves`: arc, line, circle, or a summon's spread as a ring; a leap's circle is drawn at its marked landing), heavy colour; the rigged boss model glows with the tell (R-30.6) | as above, `render/scene/boss-actors` |
| Elite skill wind-up (`elk_lunge`, `elk_pounce`, `elk_charge`, `elk_backstep`, `elk_stomp`, D-685) | A line (dash, hop) or a circle at the marked landing (leap) from the telegraph registry, ordinary or heavy colour; a boss or elite in the air of a leap is drawn on an arc (publish-only) | as above, `sim/snapshot` attack rows |
| `slamZone` (R-12.8, `SLAM_ZONE_WINDUP_S`) | Ground circle at the hazard origin from the snapshot's `telegraphs` row (key `slam_zone`), unavoidable colour, filling over the wind-up, then the eruption burst | `render/world/telegraph-decals` |
| Star Fall (R-19.7) | Ground circle from the `telegraphs` row (key `starfall`), unavoidable colour, then the burst. The falling star, its trail, a gold ring closing on the centre and the impact (flash, ring, eight-point burst, ink-cracked scorch, star shards) are a cue on the skill stage (`render/effects/skill-star-fall`, D-712) | as above |
| Phase transition (R-12.5) | A ring of `TELEGRAPH_TRANSITION_RADIUS_M` around the boss over the transition (key `boss_phase_transition`), unavoidable colour, ending in the burst. The `phase_break` clip still plays | as above |
| Hazard regions (`lava`/`spikes`, R-2.6) | Persistent ground patch drawn from the region's `hazards` AABBs, always-on, not a windup telegraph | `render/world/decals.ts` |

The sim emits `TelegraphStarted` for Star Fall only, so an enemy's or a boss move's wind-up reaches the renderer as an attack row (R-30.1), built by the publisher from the AI record's wind-up timer and the boss FSM's move phase. `TelegraphStarted` is not routed to the renderer: Star Fall's window and size already arrive in `telegraphs`.

Decals are alpha-blended ground quads; indicator geometry is the AoE shape's outline plus a fill at **bounded alpha** so the `13` §7.3 rule ("no effect may cover more than 60% of the screen for more than 0.5 s; telegraphs are outlines/fills at bounded alpha") holds. The decal's fill is the one place overdraw is deliberately allowed to climb, which is exactly why `13` §13 risk R7 budgets it and why telegraphs sit at priority 2 for particle admission.

### 8.4 Status looks

Each status of R-8.3 has a look (R-30.7, `render/effects/status-looks`): a colour multiplier on the afflicted body (Burn orange and flickering, Slow cold grey-blue, Shock yellow and flickering, Poison green, Freeze a flat icy blue that overrides the rest, Vulnerability violet) and a looping atlas sprite (flame, swirl, lightning, wisp, sparkle, halo). The tint rides the instance colour through the animator, so it costs no extra draw call; the sprites are one instanced mesh capped at `STATUS_FX_LIVE_MAX`, drawn within `STATUS_FX_RANGE_M` of the player, the player's first. The player's own statuses glow its rigged class model through its emissive. A crowd of 250 burning enemies therefore draws the tint on all of them and sprites on the nearest 96 at most.

### 8.3 Readability with many enemies present

Telegraphs must stay readable when 250 enemies and heavy VFX are on screen:

- **Render order and depth:** telegraph decals render **above** the ground and hazard decals and **below** the entity layer, with depth-write off, so they are never occluded by a crowd of small enemies but never hide an incoming attack's own body.
- **Contrast against the region palette:** telegraph colour is chosen to contrast the region's ground and current effect hues (a Fire realm's telegraph is not Fire-orange on an orange floor); the specific pairs are an art-direction rule (§10.3), applied via `RegionDef.lighting` (`07` §2.4).
- **One indicator per attack, never per enemy that batched it:** if many enemies share one telegraph (a boss's field attack), the sim emits one `TelegraphStarted` and render draws one decal; there is no per-enemy duplication.
- **Enemy windups are shape-coded, not just colour-coded:** the explosive enemy's windup pulse and the boss's ground decal are different *shapes*, so colour-blind players read them by silhouette (a11y is `08`'s, but the shape-coding is an art rule this doc sets).
- **Budget interaction:** under degradation (§12.6), particle density drops but **telegraph decals are priority 2 and never drop** (`13` §9.2 "post-processing/particles change; gameplay visuals do not"), preserving the R-12.6 promise on low-end hardware.

---

## 9. Audio architecture

**Status: built (`DECISIONS.md` D-540, which lifted D-32's exclusion; the attack cues D-580).** Every number is in `01` §31 (`R-31.*`); this section is the design they tune. Presentation only: the mixer reads events and the drawn snapshot, never sim state, and uses no sim clock or stream. **Nobody has listened to the mix**: the cue choices were made from file names and packs, and the gains and caps are starting values for an owner playtest. Looping music is not built (an open item, §9.4); the music bus carries stingers.

### 9.1 Howler versus raw Web Audio — the decision

**Decision: the raw Web Audio API** (unchanged from the design; now built). Independent bus volumes, a limiter and per-voice panning are a `GainNode` graph, and building it by hand removes a third-party dependency (none was added). `services/audio` owns the `AudioContext`, the graph and the cue rules; `app/run/audio-sink` and `app/shell/audio-host` map events and menu elements to cues. The module is its own bundle chunk, requested at page load, so the main chunk does not carry it.

### 9.2 Bus layout

```
AudioContext
  └ MasterGain (master slider; 0 when muted)
      └ Compressor as limiter (R-31.4)
          ├ sfx   (SFX slider)            — hits, casts, deaths, pickups, locomotion
          ├ ui    (SFX slider × trim)     — menu sounds, level-up card deal, upgrade chosen
          └ music (music slider × trim)   — stingers
```

- **Volumes:** the master, music and SFX sliders and a mute are saved settings (`08` §11.1, `12` §5.2) and apply as they move, scaled in decibels (`R-31.2`). The UI bus follows the SFX slider; there is no separate UI or ambience slider.
- **Spatial versus centred:** a cue is spatial or not (`R-31.14`). A spatial cue with a position (a hit, a death, a cast origin, a telegraph, an essence wisp, a loot drop) is attenuated by distance and panned by bearing off the camera yaw, with a computed gain and a `StereoPannerNode` (`R-31.8`), not a `PannerNode`, so the rule is testable without a browser. Everything else plays centred at full level.
- **No ambience bus:** the `audioCueId` on hazard records (`amb_spike_rasp`, `amb_lava_bubble`) stays unused; ambience beds need looping files (§9.4).

### 9.3 The event-to-sound binding table (event names verbatim from `02` §8.2)

`app/run/audio-sink` queues the events that have a binding and, after the frame is drawn, hands each to its entry in `EVENT_BINDINGS` (`services/audio/bindings.ts`, `R-31.15`); a world sound is placed from the drawn snapshot. A cue's files are the variants a play picks from (`R-31.7`).

| Triggering event | Cue | Bus | Placed at |
|---|---|---|---|
| `DamageDealt` on the player | `player_hurt` | sfx | centred |
| `DamageDealt`, critical | `hit_crit_ping`, layered over the hit's own cue (below) | sfx | the target |
| `DamageDealt` with no element (`Physical`), at least `AUDIO_HEAVY_HIT_AMOUNT` | `hit_slam` | sfx | the target |
| `DamageDealt`, otherwise, an elemental hit at any damage included (`R-31.12`, `R-31.18`) | the skill's hit cue: `hit_slash`, `hit_slam`, `hit_arrow`, `hit_fire`, `hit_explosion`, `hit_frost`, `hit_shock`, `hit_earth`, `hit_poison`, `hit_shadow`, `hit_projectile`, `hit_area`, `hit_ultimate`, or `hit_light` for no known skill | sfx | the target |
| `EntityDied` (not the player) | `enemy_death` | sfx | the unit |
| `TelegraphStarted`, `telegraphKind: starfall` | `star_fall` (its whistle falls over the 1.2 s windup) | sfx | the star |
| `TelegraphStarted`, otherwise | `boss_telegraph` | sfx | the boss |
| `BossPhaseChanged` | `boss_impact` | sfx | the boss |
| `KnockbackApplied` on the player | `boss_impact` | sfx | centred |
| `BossDefeated` | `stinger_boss_defeated` | music | centred |
| `AbilityFired` (`R-31.12`, `R-31.18`) | the skill's cast cue: `cast_slash`, `cast_heavy`, `cast_bow`, `cast_fire`, `cast_frost`, `cast_shock`, `cast_earth`, `cast_poison`, `cast_shadow`, `cast_ember`, `cast_thunder`, `cast_glacial`, `cast_fire_pillar`, `cast_projectile`, `cast_area`, `cast_support`, or `cast_ultimate` (once per ultimate: `UltimateUsed` has no binding) | sfx | the cast origin |
| `XpCollected` | `xp_pickup` (pitch rises with a streak, `R-31.9`) | sfx | centred |
| `EssenceBanked` | `essence_pickup` (streak) | sfx | the award position |
| `LootDropped` | `loot_drop` | sfx | the drop |
| `LootCollected`, `GoldMerged` | `loot_pickup` | sfx | centred |
| `LevelUpOffered` | `stinger_level_up` and `card_deal` (the deal is on the UI bus, so it sounds with the music slider down) | music, ui | centred |
| `AbilityEvolved` | `stinger_level_up` | music | centred |
| `UpgradeApplied` | `upgrade_chosen` | ui | centred |
| `RunEnded` victory / failure | `stinger_victory` / `stinger_defeat` | music | centred |
| (drawn player: `stunned` turns true; `R-30.8`) | `player_stun` | sfx | centred |
| (drawn snapshot: a `starfall` telegraph row is gone on or after the tick before its end; `R-19.7`) | `star_impact` | sfx | where the star lands |
| (drawn player: dash, landing, stride; `R-31.11`; a jump is silent, D-705) | `dash`, `land`, `step` | sfx | centred |
| (menu pointer and click; `R-31.16`) | `ui_hover`, `ui_click`, `ui_confirm`, `ui_back`, `ui_tab`, `ui_error` | ui | centred |
| (Armory upgrade attempt committed: success / fail / reset / break; repair committed; `R-31.19`, reported by the hub port to `app/shell/audio-host`) | `forge_success` / `forge_fail` / `forge_reset` / `forge_break`; `forge_repair` | ui | centred |

Every other event is silent. `RunStarted`, `RewardGranted`, `WaveStarted`, `StatusApplied`, `PortalSpawned`, `BossIntroStarted`, `BossEnraged`, `SummonCreated` and the reroll and banish events have no cue yet: adding one is a cue record plus a binding entry.

#### The cue-to-file table

Pack files are Kenney `.ogg` files (CC0, `public/assets/audio/LICENSE-NOTE.md`), unmodified but renamed for what they play (D-705); the folder is the pack: `impact/` Impact Sounds, `rpg/` RPG Audio, `ui/` Interface Sounds, `jingle/` Music Jingles. `custom/` holds the sounds the owner picked (D-705), trimmed and level-matched. A `synth` row is rendered in code at preload (`R-31.17`, `services/audio/synth.ts`), each recipe as two variants `synth:<recipe>_a` and `_b`; it is original work. **Chosen from names, sizes and recipes, not by ear.** The pack has no glass impact or mining file, so the frost hit is synthesized and the earth hit uses the wood impacts; the arrow hit is synthesized rather than the soft impacts, which are the kill cue's.

| Cue | Pack | Files (`.ogg`) |
|---|---|---|
| `hit_light` | impact/ | hit-light-1, hit-light-2, hit-light-3, hit-light-4 |
| `hit_projectile` | impact/ | hit-projectile-1, hit-projectile-2, hit-projectile-3 |
| `hit_area` | impact/ | hit-area-1, hit-area-2, hit-area-3 |
| `hit_ultimate` | impact/ | hit-ultimate-1, hit-ultimate-2, hit-ultimate-3 |
| `player_hurt` | impact/ | player-hurt-1, player-hurt-2, player-hurt-3 |
| `player_stun` | impact/ | player-stun, played 0.70 to 0.75 times speed (no other cue plays it, so a stun never sounds like an ultimate, D-700) |
| `enemy_death` | impact/ | enemy-death-1, enemy-death-2, enemy-death-3 |
| `boss_telegraph` | impact/ | boss-telegraph-1, boss-telegraph-2 |
| `boss_impact` | impact/ | heavy-plate-1, heavy-plate-2, heavy-plate-3 |
| `star_fall` | synth | star_whistle: a high sine falling from 2600 to 620 Hz and a falling band-passed rush, both swelling over 1.05 s to the impact, under two soft twinkling high notes at the start |
| `star_impact` | synth | star_impact: a falling sub-bass boom, low-passed noise and debris crackle, with three ringing high partials (G6, D7, G7) for the star shattering |
| `cast_projectile` | rpg/ | cast-projectile-1, cast-projectile-2, cast-projectile-3 |
| `cast_area` | impact/ | wood-knock-1, wood-knock-2, wood-knock-3 |
| `cast_support` | ui/ | chime-1, chime-2 |
| `cast_ultimate` | impact/ | cast-ultimate-1, cast-ultimate-2 |
| `dash` | rpg/ | dash-1, dash-2, dash-3 |
| `land` | custom/ | land (starts on the thud, so it sounds as the landing pose begins) |
| `step` | impact/ | footstep-grass-1, footstep-grass-2, footstep-grass-3, footstep-grass-4, footstep-grass-5 |
| `xp_pickup` | ui/ | xp-pickup-1, xp-pickup-2 |
| `essence_pickup` | ui/ | essence-pickup-1, essence-pickup-2, essence-pickup-3 |
| `loot_drop` | ui/ | loot-drop-1, loot-drop-2, loot-drop-3 |
| `loot_pickup` | rpg/ | loot-pickup |
| `upgrade_chosen` | ui/ | confirm-1, confirm-2 |
| `ui_hover` | ui/ | hover-1, hover-2 |
| `ui_click` | ui/ | click-1, click-2, click-3 |
| `ui_confirm` | ui/ | confirm-1, confirm-2 |
| `ui_back` | ui/ | back-1, back-2 |
| `ui_tab` | ui/ | tab-1, tab-2 |
| `ui_error` | ui/ | error-1, error-2 |
| `stinger_level_up` | custom/ | level-up |
| `stinger_victory` | jingle/ | victory-1, victory-2 |
| `stinger_defeat` | jingle/ | defeat |
| `stinger_boss_defeated` | jingle/ | boss-defeated-1, boss-defeated-2 |
| `cast_slash` | synth | slash_swish: band-passed noise falling fast from high to low over a low-passed air layer, peaking within 15 ms |
| `hit_slash` | impact/ | hit-slash-1, hit-slash-2, hit-slash-3 |
| `cast_heavy` | synth | heavy_thump: a falling sub-bass thump with a low-passed noise click |
| `hit_slam` | impact/ | heavy-plate-1, heavy-plate-2, heavy-plate-3, heavy-punch-1, heavy-punch-2, heavy-punch-3 |
| `cast_bow` | synth | bow_twang: a short plucked string with a band-passed noise snap and a low wooden body tone |
| `hit_arrow` | synth | arrow_thunk: a low-passed noise knock over a falling low tone |
| `cast_fire` | synth | fire_whoosh: noise through a rising band-pass, peaking within 50 ms |
| `hit_fire` | synth | fire_crackle: a light crackle of noise pops over warmer low noise |
| `cast_frost` | synth | frost_cast: an airy rising band-passed noise under two rising high sine glints (the glass files are the essence pickup's, D-700) |
| `hit_frost` | synth | frost_shatter: a high noise burst, three ringing partials and a fast crackle |
| `cast_shock` | synth | shock_zap: a falling square buzz, a falling saw and a crackle |
| `hit_shock` | synth | shock_crackle: a short dense crackle over band-passed noise |
| `cast_earth` | synth | earth_rumble: falling low-passed noise under a sub-bass tone |
| `hit_earth` | impact/ | wood-knock-1, wood-knock-2, wood-knock-3 |
| `cast_poison` | synth | poison_bubble: three rising sine blips |
| `hit_poison` | synth | poison_splat: a low-passed noise splat over a falling low tone |
| `cast_shadow` | synth | shadow_swell: two detuned low tones and resonant noise, played backwards (a 0.22 s swell) |
| `hit_shadow` | synth | shadow_hit: two detuned falling low tones and band-passed noise |
| `hit_crit_ping` | impact/ | crit-ping-1, crit-ping-2, crit-ping-3 (its `R-31.14` pitch range is high, so it rings over the hit's own cue) |
| `hit_explosion` | synth | explosion: noise under a falling low-pass, a falling sub-bass tone and sparse pops |
| `cast_ember` | custom/ | ember-fireball-1, ember-fireball-2 (`ember_mote`; each starts as the shot leaves and peaks about 0.2 to 0.3 s in, mid-flight, fading out by 0.66 s, about when the 0.5 s flight ends, D-706) |
| `cast_thunder` | custom/ | thunder-storm (`thunderfall`; its thunder crack is placed 0.30 s in, as the bolt lands after the skill's `impactDelayS`, with the storm's rumble rising under the fall) |
| `cast_glacial` | custom/ | glacial-bloom (`glacial_bloom`; its swell peaks about 0.32 s in, as the ice blades finish growing) |
| `cast_fire_pillar` | custom/ | fire-pillar (`cinder_bolt`; the whoosh starts on the cast and swells about 0.43 s in, while the pillar is in flight) |
| `card_deal` | custom/ | skill-card (its swell peaks about 0.32 s in, as the three cards finish dealing in) |
| `forge_success` | synth | forge_chime: a short high anvil ping, then a rising major arpeggio (C5, E5, G5, C6) with an octave shimmer on the top note |
| `forge_fail` | synth | forge_fizzle: two soft square notes stepping down (G4, then E4 sagging to E♭4) over a low-passed noise puff; short and light |
| `forge_reset` | synth | forge_slide: a falling saw sweep under three square notes stepping down (G4, E♭4, C4 sagging to G3); longer and lower than the fail |
| `forge_break` | synth | forge_shatter: a falling sub-bass boom, low-passed noise, a high band-passed shatter burst, debris crackle and a falling saw growl; the heaviest forge sound |
| `forge_repair` | ui/ | chime-1, chime-2 (the files of `cast_support`, which plays only in a run; no menu cue uses them) |

### 9.4 Music

**Not built: there is no looping music.** No verified CC0 looping track has been found, so the music bus carries the four stingers (`stinger_level_up`, `stinger_victory`, `stinger_defeat`, `stinger_boss_defeated`) and its slider works on them. The earlier state machine (menu, explore, boss, victory and defeat tracks crossfading over the old `PRES_MUSIC_XFADE_S`) is **an open item**, to be designed with the first loop that is licensed: it needs a crossfade rule, a track per region and boss, and a pause duck beyond the one `R-31.10` already gives the bus. Until then `BossIntroStarted` and `RegionTransition*` are silent.

### 9.5 Voice limits, rate limits and variation

`R-31.5` (caps and eviction by priority: a boss telegraph, the player's hurt cue, an ultimate and the stingers are priority 2 and never evicted), `R-31.6` (cooldowns, a per-bus plays-per-second limit; excess plays are **dropped, not queued**, so sound never lags the game) and `R-31.7` (random variant that never repeats back to back, pitch and gain jitter) turn fifty hits in a frame into the few the cooldowns admit. The jitter comes from a private seeded generator in the mixer, **not `STREAM_COSMETIC`** as the earlier design said: the mixer lives in `services`, which has no stream to take, and a private one cannot touch the sim either. The mixer counts plays and drops by reason (`Mixer.state()`, used by the headless tests); the shipped page publishes no test API, so the browser spec observes the real `AudioContext` from outside (`tests/browser/p1-audio.spec.ts`).

### 9.6 Browser autoplay-unlock handling

1. The host requests the mixer chunk at page load, but the `AudioContext` is **created on the first user gesture** (`pointerdown`, `keydown` or `touchend`, in the capture phase), so no browser blocks it; later gestures resume it after an interruption (`R-31.1`).
2. Before the unlock a play is **dropped and counted** (`locked`), never queued, so no burst of missed sounds plays on unlock.
3. A hidden tab suspends the context and showing it resumes it (`R-31.10`); a pause does not suspend it (the pause menu's clicks must sound), it silences the world's SFX and ducks the music instead. The sim's accumulator already zeroes on return (`02` §3.3), and audio holds no sim state, so neither can desync anything.
4. Without WebAudio, or if the chunk or any file fails to load, the game runs unchanged and silent.

---

## 10. Art direction

### 10.1 The visual target in words

**Stylized 3D fantasy** (init brief §13.1): colourful but coherent environments, distinct creature silhouettes, readable enemy animations, high-visibility attack effects, clear damage feedback, unique boss identities, smooth character animation. The look is **low-poly with flat-ish shading and strong value contrast** — a look that reads at a glance from a third-person distance, matches the low triangle budgets (§12), and renders fast on the target machine class. **Favour a consistent art direction over realistic graphics** (init brief §13.1, verbatim).

**The shipped look (P1.5)** is the original, bright, anime-inspired fantasy-MMO style defined in §10.7–§10.12: chibi proportions, cel shading, ink outlines, a saturated pastel palette, a gradient sky and grassy fields. §10.1's init-brief list stays the checklist; §10.7 is how it is met.

### 10.2 Readable silhouettes and distinct creature identities

- **Silhouette first, detail second.** Every archetype must be identifiable from its **outline alone** at `PERF_RENDER_DISTANCE_M`: the Gloomimp is squat and wide-jawed, the Flitfiend is tall and thin-limbed, the Obsidian Brute is a broad block, the Bogcaster has an elongated snout/barrel, the explosive enemy is a bulbous sac. No two archetypes share a silhouette class.
- **Distinct creature identities** extend to **animation personality**: the Flitfiend's walk is a fast scuttle, the Obsidian Brute's is a deliberate plod, the boss is heavy and weighty. Motion is part of identity, not decoration.
- **Elites read as elites:** a distinct rim/emissive and a slight scale-up over their base archetype (R-11.18 stat multiplier carries to the visual), never merely a recolour of a basic.

### 10.3 Colour usage that keeps threats readable

- **Threat colour is reserved.** The palette assigns telegraph/warning hues to *nothing else*: hostile telegraphs, hazard decals, and incoming projectiles use the warning band; friendly and neutral props never do. This keeps "orange means danger" true everywhere.
- **Element colour is consistent** across VFX, trails, damage numbers and hit flashes (Fire = one hue family, Physical = another, etc.), so a player learns the vocabulary once.
- **Value contrast over saturation:** readability comes from light/dark contrast, not from maximum saturation (the pastel palette of §10.8 is bright but keeps a dark ink outline on every unit, so every silhouette keeps its value contrast); a busy arena at 250 enemies stays legible because the crowd is mid-value and the threats are high-value against a low-value floor.
- **Region palettes are differentiated but share a warning band:** the three MVP regions (`07` §7) each get a distinct ambient/bed palette, but the warning/telegraph band is identical across them so the "danger" signal transfers between regions unchanged.

### 10.4 The constraint: readability outranks beauty

**Binding:** where a beauty choice and a readability choice conflict, **readability wins.** Concretely: a telegraph's fill is never lowered for elegance; a damage number is never made so subtle it can be missed; an enemy's attack wind-up is never hidden by an attractive idle flourish; a region's ambience never tints the warning band into the floor. Any VFX that a playtest shows to be *unreadable* at 250 enemies is a defect the same way a missing telegraph is, and is fixed before release.

### 10.5 Anti-goal — do not pursue realism

**The anti-goal is realism.** No photoreal materials, no physically accurate lighting, no motion-captured animation, no material captures, no ray tracing, no cinematic systems, no post-processing suite beyond the bloom/vignette the performance tiers name (`13` §9.2). Realism costs triangle budget, texture memory and artist time, and delivers nothing this game's readability-first brief asks for. The MVP deliberately ships a **stylized** look that the low-poly budgets can afford.

### 10.6 Original IP only

Per AGENTS §5: **original intellectual property only.** No franchise names, designs, silhouettes, sounds, maps or lore — and nothing recognizably derivative. Every creature, boss, region, effect and cue is original. Asset intake (§11.3) rejects anything that fails this check; there is no "homage" exception.

### 10.7 The style, in generic terms

The look is **original** and described only by its properties. Nothing in the repository, its docs or its commits names an existing work, studio or franchise as a reference, and no shape, name, palette or composition is copied from one (`AGENTS.md` §5, §10.6; `DECISIONS.md` D-30).

| Property | Specification |
|---|---|
| Proportions | **Chibi (super-deformed):** the head is at least `PRES_CHIBI_HEAD_FRAC` of the model's visual height, the body is short and rounded, limbs are stubs, eyes are large. Applies to the three creatures and to the demons; bosses keep a large head but a taller body. |
| Shading | **Cel shading:** `PRES_TOON_BANDS` discrete light bands from a nearest-filtered ramp (§10.9), no specular, no normal maps. |
| Line | A **dark ink outline** on every lit unit (inverted hull, §10.9), thicker on bosses. |
| Colour | A saturated **pastel** palette (§10.8): light, clean hues, with the ink line carrying the value contrast. |
| Light | A warm key light, a sky/ground hemisphere ambient, and a soft **rim light** (`PRES_RIM_STRENGTH`) on lit units. |
| World | A **gradient sky** dome (no texture), horizon fog in the sky's horizon colour, and **grassy fantasy fields** with scattered flowers, rocks and round-crowned trees. |
| Motion | Bouncy and readable: idle bob, walk squash and stretch, a short hit flash (§10.10). |

### 10.8 Palette tokens

Colours are tokens, each an sRGB hex. A token name is the key `11` §5.18's `paletteId` and §5.21's `tint` resolve against. The `src/render/models/palette.ts` table is the only place a hex appears in code; the run UI's stylesheet generates its `--hz-*` custom properties from it (`src/ui/root/ui-tokens.ts`), and a test scans every file under `src/render`, `src/ui` and `src/app` (except `palette.ts`) for a 3-, 4-, 6- or 8-digit hex literal.

| Token | Hex | Use |
|---|---|---|
| `ink` | `#14122b` | the one shared outline colour on every world object; eyes, noses |
| `sky_top` / `sky_mid` / `sky_horizon` | `#2f3d7a` / `#6f78b8` / `#f1d8b6` | three-stop dusk dome and fog |
| `ridge` | `#2c3a5e` | the boundary walls, faded to `sky_mid` at the crest |
| `rim` | `#b4aee8` | the rim light on lit models |
| `sun_warm` | `#fff1cf` | key light colour |
| `grass_light` / `grass_mid` / `grass_dark` | `#a6d67d` / `#7abf6c` / `#4d9358` | field patches |
| `grove_light` / `grove_mid` / `grove_dark` | `#8bcaa3` / `#4f9e82` / `#316c63` | region 2 ground |
| `sanctum_light` / `sanctum_mid` / `sanctum_dark` | `#cbc0e8` / `#9588c4` / `#615692` | region 3 ground |
| `path_sand` | `#e3d5b4` | arena edge, trodden ground |
| `flower_pink` / `flower_gold` / `flower_white` | `#ff8fc2` / `#ffd45e` / `#fff6ee` | meadow detail |
| `bark` / `leaf_light` / `leaf_dark` / `stone` | `#a9783f` / `#7fe07a` / `#43b05b` / `#b8b2c7` | props |
| `ember_body` / `ember_flame` / `ember_cream` | `#ff9d63` / `#ffd36e` / `#fff0d6` | Maren |
| `aqua_body` / `aqua_fin` / `aqua_pale` | `#63c9ff` / `#a58bff` / `#d2f4ff` | Wren |
| `thorn_body` / `thorn_shell` / `thorn_belly` | `#8fd36e` / `#c99a5b` / `#f3e6b8` | Bram |
| `demon_imp` / `demon_fast` / `demon_tank` / `demon_ranged` / `demon_blast` | `#b878e0` / `#f08ac0` / `#7d74d6` / `#6fd1c0` / `#9a7ae8` | the five demon archetypes |
| `demon_horn` / `demon_glow` | `#f7efe0` / `#fff3a0` | horns, eyes, mouths |
| `demon_dark` / `demon_pale` | `#5b4390` / `#e6d2f2` | demon shadow skin, bellies |
| `demon_fast_dark` / `demon_ranged_dark` / `demon_gold_dark` | `#a94a82` / `#3b8a82` / `#b8892c` | the second skin tone of the fast, ranged and treasure kinds |
| `demon_storm` | `#5b82d6` | the Thunderhorn |
| `elite_gold` | `#ffd45e` | elite crown and trim |
| `boss_main` / `boss_dark` / `boss_glow` | `#6a52c2` / `#3a2d78` / `#ffe27a` | bosses |
| `boss_bark` / `boss_moss` / `boss_heart` | `#8a5f3a` / `#6aa84a` / `#ff6fb4` | boss wood, growth and the root-heart |
| `tint_imp_gold` | `#ffcf4d` | Gilded Imp |
| `orb_xp` / `orb_heal` | `#59e0ff` / `#7dffb0` | pickups |
| `fire` / `water` / `lightning` | `#ff9040` / `#4fb9ff` / `#ffe84d` | friendly projectile elements, hit flashes |
| `earth` / `shadow` / `physical` | `#d1ac60` / `#a070ff` / `#f6f2ea` | friendly projectile elements, hit flashes |
| `warning` | `#ff4a2e` | **reserved:** hostile telegraphs, hazard decals, hostile projectiles (§10.3) |
| `hp_red` / `hp_light` | `#e23a4a` / `#ff7a80` | **UI only:** the HUD health bar and heart, enemy pins on the minimap (`08` §6.5, §6.10); never on a model |
| `plum_900` / `plum_700` / `plum_500` | `#1f1730` / `#3d3058` / `#6a5a8c` | **UI only:** HUD glass, slot wells, dark rules |
| `ink_soft` / `ink_faint` | `#5c5270` / `#8a7f99` | **UI only:** secondary and disabled text on cream |
| `on_dark_soft` | `#cfc6e0` | **UI only:** secondary text on HUD glass |
| `focus_green` | `#2e8a42` | **UI only:** the keyboard focus ring |
| `status_burn` | `#ff7a2a` | **Effects only:** the Burn sprite (`R-30.7`) |
| `status_slow` | `#dbe8ff` | **Effects only:** the Slow ground ring, paler than Freeze (`R-30.7`) |
| `status_shock` | `#f5f06a` | **Effects only:** the Shock sprite (`R-30.7`) |
| `status_poison` | `#7bd34a` | **Effects only:** the Poison sprite (`R-30.7`) |
| `status_freeze` | `#b8ecff` | **Effects only:** the Freeze sprite (`R-30.7`) |
| `status_vulnerability` | `#d35bff` | **Effects only:** the Vulnerability sprite (`R-30.7`) |
| `status_stun` | `#cfd4ff` | **Effects only:** the player's Stun icon (`R-30.7`) |

The demon hues avoid the `warning` band, so "red-orange means danger" stays true (§10.3). A model never uses `warning`. This table is the machine-readable vocabulary `11` Deferred item 31 asked for.

### 10.9 Toon shading, outline, light, sky and ground

- **Body material.** `MeshToonMaterial` with `vertexColors: true` and a `gradientMap`: a `DataTexture` of `PRES_TOON_BANDS` texels, `NearestFilter` for `minFilter` and `magFilter`, no mipmaps, the default `NoColorSpace` (three.js requires this of a gradient map). The `InstancedMesh`'s per-instance colour multiplies the vertex colour; the snapshot's `tint` lane writes it (white is untinted).
- **Rim light.** A fresnel term added to the toon fragment stage (an `onBeforeCompile` patch), strength `PRES_RIM_STRENGTH`, in `rim` (a soft lilac, never cream-white). Render only.
- **Outline.** A second `InstancedMesh` per kind sharing the body's instance matrices, drawn with a `BackSide` `MeshBasicMaterial` in `ink`. The outline width is baked into the hull geometry: `buildOutlineGeometry` copies the body's geometry, gives the copy creased smooth normals (`toCreasedNormals`, so the line has no gaps at hard edges) and offsets each vertex along its normal by `PRES_OUTLINE_WIDTH_M` (`PRES_OUTLINE_WIDTH_BOSS_M` for bosses), once, when the renderer is built. The material therefore has no width uniform and the line costs no per-frame vertex work. Pickups, projectiles and telegraphs have no outline.
- **Light.** One directional key light and one hemisphere light (a cool sky colour above, `grass_dark` below), graded by `R-29.5`: a darker shadow band in the toon ramp, a stronger rim and intensities that keep a fully lit mid-tone under the bloom threshold. A map's `worldLighting` is read in full (`R-29.6`): sun direction, fog range and exposure as well as the three colours. **Real-time shadow maps are not built**; when built they follow the tier table (`13` §9.2). What grounds an actor today is the blob shadow lane below. The renderer is fixed at the High plan until a tier selector exists.
- **Sky.** One inside-out sphere with a three-stop vertical gradient `sky_horizon` → `sky_mid` → `sky_top`, drawn first with depth writes off, and linear fog in `sky_horizon`. One draw call.
- **Ground.** A single plane for the arena extent with a vertex-colour patchwork of the region's three ground tokens, the patch pattern a pure function of position (a hash, not a random draw), plus one instanced mesh of grass tufts (`PRES_GRASS_TUFT_MAX` at most) and flower dots. Props (round trees, rocks, bushes, crystals, flowers) are instanced per prop kind and scattered by a position hash from `PROP_CONFIG` (`render/scene/props.ts`). On the Verdant Wilds and the Ashen Highlands the props are modelled files built by script (`23` §11, `R-27.8`, `render/scene/nature-props.ts`), one instanced mesh per kind placed from the same hash; the code-built props are the fallback while a set has not loaded. Region 1 uses the `grass_*` tokens, region 2 the `grove_*`, region 3 the `sanctum_*`.
- **Post and output (`01` §29, §10.9b).** Built. Every run is tone mapped (`NeutralToneMapping`, per-map exposure) and sRGB encoded; on the High plan the scene also passes through bloom and a vignette. Bloom and vignette only, as `13` §9.2 allows.

### 10.9a Blob shadows (`01` R-28.1)

Every drawn player and enemy row, bosses included, has one soft dark disc under it. The snapshot bridge writes them into a dedicated instance pool as it emits each row (so they reuse the row's interpolated position and drawn width), and `render/scene/shadow-mesh` draws the pool as one `InstancedMesh`: a unit disc with a radial alpha `DataTexture`, flat black, depth writes off, a polygon offset and `SHADOW_LIFT_M` of height over the ground, rendered before every other transparent object so decals and effects blend on top. The instance colour's red channel is each disc's opacity, multiplied into the alpha by a one-line fragment patch. An enemy's disc sits at its row's height; the player's sits at the height of its last grounded tick, so a jump leaves the disc on the ground, fading and shrinking to nothing at `SHADOW_FADE_HEIGHT_M`. The disc's radius comes from the model's footprint (`footprintM` of `render/scene/visuals`, derived from the recipe's parts) and the row's drawn width. Props and loot have no disc. The pool holds `SHADOW_INSTANCES_MAX` discs; its buffer length differs from every lane's on purpose, because the browser gates tell lanes apart by matrix buffer length.

### 10.9b Output pipeline (`01` §29)

`render/scene/post` builds the chain. The scene draws into a multisampled half-float target (`POST_MSAA_SAMPLES`), which a copy pass resolves into the composer's own buffer: the bloom blends additively into a buffer that is not multisampled, because three.js invalidates a multisampled target's contents once it has resolved it. Then `UnrealBloomPass` (its bright pass is half resolution, `BLOOM_THRESHOLD` on the brightest channel, so only values above 1 glow; the stock bright pass keys on luminance and is patched, `patchBrightPass`), then three's `OutputPass`, whose shader is patched to apply the vignette in linear light before the renderer's tone mapping and the sRGB transfer. The order is the one three.js documents: every effect that wants linear HDR comes before `OutputPass`, which is last. Neutral (Khronos PBR Neutral) is the operator: it leaves a stylised palette's base colours alone below its shoulder and only compresses and desaturates highlights, where ACES and AgX shift hue and flatten the toon bands (`DECISIONS.md` D-533 has the sources).

What glows: the hot cores of the effect shader's families (`22` §4: its colour is converted to linear and only the glow's centre, a ribbon's centre line and a flame's core are scaled by `FX_CORE_GAIN`; the bodies and ground rings are not, so they keep their hue and do not bloom as a whole), a material's `glow` slot and a loaded model's emissive slot (`EMISSIVE_GAIN`), and loot beams, rings and sparkles (`LOOT_LIGHT_GAIN`). The toon-lit world is graded to stay under the threshold, so it does not. The damage numbers are on camera layer 1: the chain draws the scene without them and a second pass draws them straight onto the canvas after the output pass, so they keep their palette colours and Silkscreen outlines (`R-29.8`: a 128 px atlas in the HUD's face, redrawn once when the font has loaded). Blob shadows are black and unlit; they stay in the HDR pass, where black neither blooms nor tones.

The quality switch (`R-29.7`): post runs on a WebGL2 GPU and not on a software rasteriser; `?post=on` and `?post=off` override it (the headless browser gates are software, so a spec forces it on). With post off the scene draws straight to the canvas with the same tone mapping, and the canvas keeps its own multisampling on a GPU. `RunRenderer.post` reports the state, and `?gputime=1` adds GPU timing from `EXT_disjoint_timer_query_webgl2` where it exists (`13` §10).

### 10.10 Procedural animation (render only)

Animation is a function of the snapshot, the events and the **render clock** (the frame time), never of sim state it could change, and it writes only the instance matrix and the instance colour lane. It reads no sim stream (`STREAM_COSMETIC` is the only random source the layer may use, §12.3, and a per-instance phase comes from the entity handle instead).

| Motion | Rule |
|---|---|
| Idle bob | `y += PRES_BOB_AMP_FRAC × height × sin(2π × bobHz × t + φ)`, `φ` a hash of the handle index so a crowd does not bob in step. `bobHz` is the recipe's. |
| Walk squash and stretch | The speed comes from the displacement between the previous and current snapshot positions. The walk phase advances by `2π × cyclesPerM × distance`, so feet do not skate. Scale `Y × (1 + k·s)` and `XZ × (1 − k·s/2)` with `s = sin(phase)` and `k = PRES_WALK_SQUASH_FRAC × recipe.squash`, faded in with speed. |
| Lean | The model leans toward its heading by up to `PRES_LEAN_MAX_DEG × recipe.lean`, proportional to speed. |
| Hit flash | `DamageDealt` on a handle sets its instance colour to flash white for `PRES_HIT_FLASH_S` (`09` §7.3 owns the trigger). |
| Hit recoil | The same hit starts a separate timer of `RECOIL_S` (`01` R-28.5). Its eased fraction `f²(3 − 2f)` is the joints' hit channel and squashes the model: scale `Y × (1 − p)` and `XZ × (1 + p/2)` with `p = PRES_HIT_PUNCH_FRAC × the eased fraction`, so it holds for a beat and springs back after the flash has faded. |
| Walk phase | The phase starts at `2π × hash01(slot + ANIM_SLOTS)`, not 0, so a wave does not march in step (R-28.7). |
| Enemy turn | The snapshot bridge, not the animator: a non-boss enemy's yaw follows its heading through a critically damped spring (`YAW_SMOOTH_S`) with a rate cap (`YAW_RATE_MAX_DEG_S`) and a dead-zone (`YAW_DEADZONE_DEG`), R-28.6. |
| Waddle | The model rolls about its own forward axis by `PRES_WADDLE_MAX_DEG × recipe.waddle × cos(phase)`, faded in with speed like the squash: one roll left and right per walk cycle, a quarter cycle off the squash. A standing model does not roll. |
| Spawn pop | A newly seen handle scales from 0 to 1 over `PRES_SPAWN_POP_S`, eased out: most of the growth lands in the first third of the window and the last of it settles. |
| Joint swing | A jointed model's head, arms, legs and tail turn about their pivots by the walk, idle and hit channels of `R-27.3`, in the vertex shader, from a per-instance pose the animator writes next to the matrix (`23` §6). The walk channel uses the same walk phase as the squash, so feet do not skate. |
| Loot pickups | Spin, bob, the Epic and Ultimate pulse and the gold heap's sparkle blink (§15.3) run on the render clock; spin, bob and sparkle take a phase from the entity handle. A held frame (R-28.8) does not apply them again. The pulse scales the pickup and the Ultimate's ring, never the beam's width. Nothing on a pickup swings its brightness at `LOOT_FLICKER_BAND_HZ` or faster by more than `LOOT_FLICKER_AMP_MAX` (R-24.17, `DECISIONS.md` D-574), and reduced motion (R-25.6) stills all of it. `tests/browser/loot-flicker.spec.ts` holds R-24.17's pop, blink and flicker limits. |

Per-instance state (phase, flash-until, recoil-until, pop-start) and the pose lane (`23` §6) live in typed arrays preallocated at each kind's instance capacity, so the animation driver allocates nothing per frame (§4.4).

| Tunable (new, this document) | Value |
|---|---|
| `PRES_CHIBI_HEAD_FRAC` | 0.42 (a recipe-authoring guide; no code constant) |
| `PRES_TOON_BANDS` | 3 (ramp texels 0.55, 0.8, 1.0) |
| `PRES_RIM_STRENGTH` | 0.25 |
| `PRES_OUTLINE_WIDTH_M` | 0.035 |
| `PRES_OUTLINE_WIDTH_BOSS_M` | 0.06 |
| `PRES_GRASS_TUFT_MAX` | 600 |
| `PRES_BOB_AMP_FRAC` | 0.03 |
| `PRES_WALK_SQUASH_FRAC` | 0.10 |
| `PRES_LEAN_MAX_DEG` | 10 |
| `PRES_HIT_FLASH_S` | 0.08 |
| `PRES_HIT_PUNCH_FRAC` | 0.15 (the recoil's squash, R-28.5) |
| `PRES_WADDLE_MAX_DEG` | 6 |
| `PRES_SPAWN_POP_S` | 0.2 |
| `PRES_EVENT_BANNER_S` | 3.0 (how long the round-event banner stays; presentation, `08` owns the widget) |
| `PRES_MAX_DPR` | 1.5 (interim cap on the device pixel ratio the drawing buffer renders at, until the `13` §9.2 tier ladder ships — `13` §1.3 routes a high-DPR panel to that ladder and `13` §12.1 records it as not built; replace this row when the ladder lands) |
| `PRES_LOOKAHEAD_M` | 0 (default off, §5.2: the reach, metres, of a lead offset eased along the player's movement into the camera pivot's target; the easing reuses the follow spring's time constant (`R-4.1`), so no new smoothing tunable. A nonzero value moves the pivot off the `R-4.1` law point, so adopting one is a rulebook change this document does not own) |
| `PRES_DRAW_DT_MAX_S` | 0.25 (§5.2: the ceiling, seconds, on the frame delta the presentation may see — the field `CAMERA_CONFIG.maxDrawDtS`. A stall longer than it must not move the follow springs or the framing blend a whole step; the sim's own frame-delta clamp and discard policy stay owned by `services/clock` under `R-14.2` and are not reused here) |
| `PRES_DETAIL_TEX_PX` | 64 (§10.13: the edge, texels, of every procedural detail texture; one luminance byte per texel) |

These are presentation tunables with no rulebook ID, in the register of `PRES_MESH_VARIANTS_MAX`.

### 10.11 Readability under the style

- Outline plus the demon hues keep the player distinct from the crowd; the creatures are warm or cool and glossy, the demons are violet, magenta and teal with glowing eyes (§10.8).
- Elites carry the `elite_gold` crown or horn trim; bosses are larger and use the thicker outline. Neither is a recolour of a basic (`09` §3.1).
- A hostile projectile is `warning` with a pale core; a friendly projectile is its element colour with a white core.
- Where this section's beauty and §10.4's readability conflict, readability wins.

### 10.12 What the style does not include

No authored texture files, no normal or specular maps, no skeletal animation in the procedural tier (its joints are `23`'s named parts turned in the vertex shader; a rigged glTF is `23` §8), no per-instance unique geometry, no post-processing beyond §10.9. The look is the P1.5 deliverable, not final art: the models keep `status: placeholder` in `16` and a GLB replaces any of them by the swap contract (`16` §6) with no code change. The procedural detail textures of §10.13 are generated in code, carry no colour of their own and keep the cel look.

### 10.13 Material library and detail textures

Surface detail comes from a small set of shared materials, each a §10.9 body material (ramp, rim, vertex colours) plus a procedural **detail texture**, chosen by id from one registry (`src/render/materials`).

- **Detail textures.** One per pattern (`grain`, `blades`, `mottle`, `cells`, `speckle`), each `PRES_DETAIL_TEX_PX` square, one luminance byte per texel, repeat-wrapped, linear-filtered with mipmaps, in no colour space. Texels are a pure function of the pattern (a lattice hash, never a random draw), every pattern is periodic over the texture so it tiles without a seam, and the texels are normalised to a mean of one half.
- **Projection.** The geometry has no UVs (§11.11), so the shader projects the texture from the object-space position on the three axes and blends the three samples by the object-space normal. An instanced model carries its pattern as it moves; the floor and the box set, whose object space is the world, keep theirs fixed.
- **Shading.** The texel `t` multiplies the diffuse colour by `1 + strength × (2t − 1)`, after the vertex and instance colours, so the tint lane and the hit flash still apply and the average colour is the §10.8 token. A row's `glow` adds `glow × diffuse` to the emission, so a glowing pickup or projectile keeps its own hue (`warning` stays `warning`, §10.3). No normal, specular or colour map is added; the ramp still sets the light bands.
- **Registry.** `render/materials/registry.ts` owns the `MaterialId` union and one row per id: `pattern` (or none), `tileM` (metres per tile), `strength`, `glow`. Its values are presentation tunables in the register of §10.10's table. Adding a material is one row.
- **Binding.** `render/scene/material-binding.ts` is the one place the run renderer picks ids: one material per lane class (`creature.player`, `creature.enemy`, `pickup.orb`, `vfx.projectile`), one terrain per region (`terrain.meadow`, `terrain.grove`, `terrain.sanctum`, rebound on a region change), `world.obstacle` for the box set and the portal, `world.prop` for the props.
- **Budgets.** Every mesh that binds an id shares that id's one material and every row naming a pattern shares that pattern's one texture: a horde lane never clones a material, and draw calls are unchanged (§11.11). The detail textures total well under 0.1 MB with their mip chains, against `13` §7.6's ceilings; a headless test measures it.
- **Lifetime.** The library builds every material and texture once at scene creation and disposes all of them at teardown; the ramp belongs to the caller.
- **Not covered.** The sky stays untextured (§10.7). The decals, telegraphs and hazard patches of `render/world` keep their own `MeshBasicMaterial`s. There is no particle system yet, so no particle sprite texture is defined.

---

## 11. Asset pipeline

**Built in part.** The player classes, the bosses, the gear loot and the two maps' props are committed `.glb` files under `public/assets/models` (`23`), loaded by `render/models/gltf`; every other model is procedural (§11.11, `DECISIONS.md` D-31). The manifest, intake tooling and loading strategy of §11.1–§11.9 are not built; they are the contract a future GLB must meet.

### 11.1 Folder layout under `public/assets`

Per `10-modules.md` §3.1, all presentation and data assets live under `public/assets/`. The layout mirrors the content-id namespace so an asset is found by the same id it is authored under:

```text
public/assets/
├── models/
│   ├── characters/<classId>.glb           # the three player classes (R-27.5, 23 §8)
│   ├── enemies/<objectId>.glb             # the eight rigged horde models (R-27.17)
│   ├── bosses/<bossId>.glb                # guardian_rootbeast, finalboss_rootheart
│   ├── projectiles/<projectileId>.glb     # fireball, spitter_bolt, ...
│   ├── summons/<summonId>.glb
│   └── props/<propId>.glb                 # instanced map props (R-27.8, 23 §11)
├── textures/
│   ├── characters/<assetId>_{albedo|normal|orm}.ktx2
│   ├── props/<assetId>_{albedo|orm}.ktx2
│   └── fx/<textureId>.ktx2                # particle/atlas/ramp textures
├── audio/
│   ├── music/<cueId>.ogg
│   ├── ambience/<cueId>.ogg
│   └── sfx/<cueId>.ogg
└── fx/                                    # effect def JSON if authored outside code (optional)
```

Regions have no asset files: the region record stays in **L1 `content`** (`07` §3.1), and `render/world` draws the region from its collider set.

### 11.2 Naming conventions

- **lower-kebab-case** for every file and directory, matching `10-modules.md` §3's naming convention; a file's name equals the content id it belongs to (`basic_crawler.glb` ↔ `basic_crawler` `EnemyDefId`), so no id-mapping table is needed.
- **Texture suffix convention:** `_albedo` (sRGB), `_normal` (linear), `_orm` (linear, packed occlusion/roughness/metallic), `_emissive` (sRGB) when present. One naming rule across character, prop and fx textures.
- **Audio cues** are named `<bus>_<name>` (`mus_`, `sfx_`, `amb_ui_*` for UI), matching the R15 cue registry keys (`services/audio/cues.ts`); a cue key with no file is a load-time warning, not a crash (§11.9).
- No content id may collide across kinds in a way that makes an asset ambiguous; the directory disambiguates (`models/enemies/x.glb` vs `models/props/x.glb`).

### 11.3 The GLB contract, and where it is enforced

**The contract below is enforced at intake, by the build-time conversion step in §11.4 — not by hoping an exporter happened to produce it.** A file that reaches `public/assets/` as a `.glb` has already been through §11.4 and §11.5; a file that violates any line is rejected there, with a named error, and never lands. An authoring tool that emits a conforming GLB directly (or a hand-edited one that already conforms) passes through the converter unchanged.

**A conforming GLB is what ships.** The runtime never sees FBX, OBJ or a raw glTF bundle (§11.6.2); the shipped artifact is always a GLB satisfying every row below.

Every GLB is authored to the same contract; asset intake rejects a file that violates any line.

| Rule | Value | Why |
|---|---|---|
| **Units** | 1 GLB unit = 1 metre (charter §2.1); no exported scale factor, no runtime scaling | The sim is in metres; a model authored in centimetres would silently mismatch every collider |
| **Up axis** | Y-up (charter §2.1: right-handed, Y-up) | Matches the sim's coordinate frame |
| **Forward axis** | **+Z** (glTF convention: the front of an asset faces +Z); a unit at `rotY = 0` faces +Z with **no per-asset reorientation** | One convention means the render layer never carries a per-archetype yaw offset |
| **Pivot** | At the **feet centre** — origin at the ground-contact point between the feet, horizontally at the capsule centre | An instance's origin is the entity's XZ position; `y = 0` is the ground; no per-asset pivot correction at runtime |
| **Scale** | Uniform 1.0; the mesh is authored at its real size | Anchors the triangle/texture budgets to a known size |
| **Animation naming** | Clips named from a fixed set: `idle`, `move`, `attack`, `cast`, `hit`, `death` (`R-27.4`); bosses add `windup`, `active`, `recovery`, `phase_break`. One clip per name per asset | The render layer selects by name; no per-asset animation wiring |
| **Materials** | Flat `slot_<token>` materials of palette colours only (`R-27.5`, `R-27.8`): at most `MODEL_GLTF_MATERIALS_MAX` per glTF model, at most 4 per boss (`23` §8) | Material count drives draw calls under instancing (`13` §7.1) |
| **Textures** | None authored (`R-27.5`, `R-27.8`, `R-27.17`): colour comes from the palette slot of each material, so there is no texture memory to budget (`13` §7.6 applies only if a texture is ever added) | Texture-memory budget (`13` §7.6) and low-poly look |
| **Triangles** | Per asset class (below), which sum inside the `13` §7.2 frame budget | `13` §7.2 is the ceiling; per-asset budgets are its division |
| **Skeleton** | The bone caps are `MODEL_BONES_ENEMY_MAX` and `MODEL_BONES_HERO_MAX` (`R-27.5`); bones named `head`, `leg_l`, `leg_r` (and the `arm_l`/`arm_r` pair, `tail`) exist (`R-27.2`, `R-27.6`; `23` §8). Bone count is a `13` §2.1 animation-budget input | Keeps skinning cost inside `PERF_ANIMATION_BUDGET_MS` |
| **Original IP** | §10.6; confirmed at intake | AGENTS §5 |

**Where the rulebook sets a row it wins:** a rigged horde model (every non-boss enemy, an elite included) is held to `MODEL_ENEMY_TRIANGLES_MAX` and `MODEL_ENEMY_COARSE_TRIANGLES_MAX` (`R-27.17`), a map prop to `MODEL_PROP_TRIANGLES_MAX` (`R-27.8`) and a player class to `MODEL_PLAYER_TRIANGLES_MAX` (`R-27.5`); the rows below that are larger are ceilings no shipped model reaches.

**Per-asset triangle budgets** (**new (this document)**, constrained so that a worst-case frame fits `13` §7.2's `PERF_TRIANGLE_BUDGET_HIGH = 1,500,000`):

| Asset class | LOD0 max tris | LOD1 max tris | Arithmetic check (High tier, `13` §10 scene) |
|---|---:|---:|---|
| Player | `MODEL_PLAYER_TRIANGLES_MAX` (`R-27.5`) | 3,000 | ×1 |
| Basic enemy | 2,500 (a rigged horde model: `MODEL_ENEMY_TRIANGLES_MAX`, `R-27.17`) | 800 (a rigged one: `MODEL_ENEMY_COARSE_TRIANGLES_MAX`) | ×250 (worst case, all basic) = 625,000 |
| Tank enemy | 4,000 | 1,200 | mixed into the 250 budget above |
| Ranged enemy | 3,000 | 1,000 | mixed into the 250 budget above |
| Explosive enemy | 3,000 | 1,000 | mixed into the 250 budget above |
| Elite | 5,000 | 1,600 | ~26 alive worst case ≈ 130,000 |
| Boss | 25,000 | 8,000 | ×1–2 = ≤50,000 |
| Summon | 2,000 | 700 | ×6 = 12,000 |
| Projectile | 300 | — (no LOD, `13` §7.5) | ×900 = 270,000 |
| XP orb / heal globe | 150 | — | ×~600 visible = 90,000 |
| Prop (decoration) | 1,500 | 500 | `07` §5.6 props, instanced |
| Portal | 3,000 | — | ×1 |
| Ground / walls | (region mesh; budgeted so the sum stays under the ceiling) | — | — |

The measured rule is the frame budget, not the per-asset number: `14-testing.md` asserts `renderer.info.render.triangles ≤ 1,500,000` on the `13` §10 stress scene (gate A8), and a per-asset budget is a *planning* target that keeps a naive content ramp from blowing it. If a per-asset budget and `13` §7.2 conflict, **`13` §7.2 wins** and LOD/density absorb the difference (§12).

### 11.4 Accepted source formats and the build-time conversion step

**The intake question this section answers:** an artist or a store hands over a model in a format that is not the §11.3 contract. Either a **build-time** step normalises it into a conforming GLB, or the format is **rejected**. There is no third answer, and none of it runs at runtime (§11.6.2).

#### 11.4.1 Accepted source formats

| Source format | Status | Why |
|---|---|---|
| **glTF 2.0 — `.gltf` + `.bin` + textures** | **Build-time convertible** | Same data model as GLB, just unbundled. Re-bundled to GLB by the converter with no lossy step, so this is the *preferred* interchange form for a store purchase that ships loose textures. |
| **`.glb`** | **Build-time convertible (pass-through or normalise)** | Already an accepted container. It still goes through the normalisation pass, because "is a GLB" does not mean "satisfies §11.3" — a GLB exported from a DCC at centimetre scale or Z-up is exactly the common failure. |
| **`.fbx`** | **Build-time convertible, with caveats** | The one format a DCC reliably exports *with skeletal animation and skinning*, so it is accepted for rigged characters. It is normalised through a Blender-headless pass (§11.4.4); the caveat is that FBX carries no single authoritative unit, so its scale **must** be declared in the manifest (§11.6.1) or the asset is rejected. |
| **`.obj` (+ `.mtl`)** | **Build-time convertible, placeholder-only** | OBJ carries geometry and a material *reference list* and **nothing else: no skeleton, no skin weights, no animation clips, no PBR factors.** An OBJ can therefore only ever produce a **static placeholder** (§11.10): it can stand in for a prop, an obstacle, or a greybox silhouette, and it **cannot** satisfy §11.3's animation-naming row, so it can never be a shipped unit/boss asset. This limitation is stated here so it is not discovered later as a bug. |
| **Anything else** (`.blend`, `.dae`, `.3ds`, `.stl`, `.usd`, `.max`, `.ma`) | **Rejected** | Not a format this pipeline reads. `.stl` in particular has no materials and no scale semantics at all. The error names the format and tells the author to export glTF or FBX. |

**No format is accepted at runtime, and no importer ships in the bundle.** This is the owner's "keep it lightweight" constraint taken literally: the formats above are read by a Node build step on a developer machine, not by the game.

#### 11.4.2 The normalisation pass

Each step below is what turns a *conforming source* into a *§11.3-conforming GLB*. Every step that cannot be derived from the file is a **manifest declaration** (§11.6.1) — the converter never guesses.

- **Unit scale.** 1 GLB unit = 1 metre (charter §2.1). A source authored in centimetres, inches or "generic units" must be brought to metres by an explicit **`sourceScale`** in the manifest, or by a declared scene unit the converter reads. **It is never silently inferred from mesh bounds** — inferring scale from bounds is how a 40 cm prop becomes a 40 m prop, and that failure looks like a plausible model in the wrong size rather than an error. An asset with no declared scale **and** no verifiable scene unit is **rejected** (`UNIT_UNDECLARED`, hard, §11.5.2).
- **Up axis and forward axis.** The target is Y-up with **+Z forward** (§11.3). A source authored Z-up (Blender's default, and most CAD exports) is rotated at conversion. The **forward axis is declared per-asset in the manifest (`forwardOverride`), never auto-detected** — auto-detection would have to guess which end of the mesh is the "front" from geometry, and a wrong guess is a model that walks sideways with no error anywhere. When `forwardOverride` is absent the converter assumes the source is already +Z-forward, which is a *declared default*, not an inference, and is flagged as a warning (§11.5.2).
- **Pivot to feet centre.** The hardest normalisation. Most sources pivot at the world origin, at the mesh centre, or at a DCC-specific point, and none of those is "the ground-contact point between the feet" (§11.3). The rule, in order: **(a)** if the manifest declares a named bone or empty as the ground anchor (`pivotBone`), the pivot is baked to that point — the accurate case, and the one to prefer for rigged units; **(b)** otherwise the pivot is **derived from the mesh's world-space bounds** — minimum Y becomes `y = 0`, and the pivot is centred on XZ over the footprint of the lowest-Y geometry (exact for a symmetric biped, approximate for anything else); **(c)** if neither is available — an asymmetric mesh whose footprint will not resolve — the asset is **rejected** (`PIVOT_UNDERIVABLE`, hard) and the artist must declare `pivotBone`. Nothing here is silent: the emitted manifest records `pivotSource` as `declared` or `derived`, so a reviewer can always see which case applied.
- **Clip renaming to the fixed set.** Clips are renamed to `idle`, `move`, `attack`, `cast`, `hit`, `death` (bosses add `windup`, `active`, `recovery`, `phase_break` — §11.3) **through an explicit `clipMap` in the manifest**, never through fuzzy matching. `Idle_Loop_01`, `Armature|walk`, `Take 001` and a localised name all map only because the manifest says so. A source clip with no mapping entry is **rejected** (`CLIP_UNMAPPED`, hard) and a required clip name with no source clip is **rejected** (`CLIP_MISSING`, hard). Fuzzy matching would fail as a unit whose `move` clip silently became `idle` — which reads as an animation-quality problem and is actually an intake bug.
- **Materials and textures → PBR metallic-roughness.** Phong/Blinn/Lambert conversions are mapped onto glTF metallic-roughness (`metallicFactor`/`roughnessFactor` plus a packed ORM texture), non-PBR paths are dropped, and unlit/emissive-only materials stay unlit. Textures are resized to power-of-two, capped at 2048² per §11.3, and re-encoded to **KTX2/Basis with build-time mip generation** (§11.7). Missing ORM channels are synthesised from the declared metallic/roughness factors rather than left absent.
- **Naming.** The output GLB takes the content id as its filename (§11.2), so the converter is also where `SomeStoreAsset_v3_final.fbx` becomes `basic_crawler.glb`.

#### 11.4.3 What the pass does *not* do

It does not retopologise, decimate, re-rig, re-weight, UV-unwrap, or author animation. A source that is over budget stays over budget and is **rejected** (§11.5.2), with the numbers in the error, so the fix happens at the source. An intake step that silently decimated would be a modelling tool, which is explicitly out of scope (§11.6.3).

#### 11.4.4 Toolchain

Kept deliberately small — all build-time, no DCC plugin, no runtime dependency.

| Tool | Covers | Why this one |
|---|---|---|
| **glTF-Transform** (Node) | `.gltf`+`.bin`+textures, `.glb` | The normalisation workhorse: unit/axis transforms, clip rename, material flattening, texture re-encode to KTX2 and GLB re-bundling in one scriptable pass. It is the same format family as the output, so the glTF path has no lossy intermediate. |
| **Blender headless** (`blender --background --python`) | `.fbx`, plus the pivot and clip work FBX needs | FBX's rigging and animation import is genuinely hard to get right outside a DCC, and Blender's FBX path is the well-trodden one. It is invoked **headlessly as a build step**, never as an interactive tool, and it is not shipped. |
| **FBX2glTF** | `.fbx` (fallback) | A single-binary alternative where a Blender install is not available on the build machine. Simpler to provision, weaker on exotic rigs — which is why Blender is the primary and this is the documented fallback. |
| **OBJ** | — | No tool is named, because OBJ has no animation (§11.4.1) and its only path is a static placeholder import. |

**Which FBX tool is primary is a tool choice the owner has not ratified** — recorded as a Deferred item with a recommended default (Blender headless primary), because provisioning a DCC on a build machine is an owner call, not a design call.

### 11.5 Intake validation

**A non-conforming file is rejected with a named error — file, field, violated contract line — and is never silently fixed and never silently accepted** (AGENTS §4's load-validation posture, applied at build time). The policy has the same shape as `11` §8.1: **hard** failures abort the conversion and fail the build; **warning-class** failures let the asset through, are logged, and are flagged for the art pass.

#### 11.5.1 Error shape

Following `11` §8.2's report shape, each error is `{ assetPath, sourceFormat, fieldPath, code, message, contractLine }`; all errors are collected in one pass rather than stopping at the first; and the report is grouped by `assetPath` so an artist fixes one asset's problems at once. `contractLine` names the §11.3 row that was violated (`units`, `up axis`, `forward axis`, `pivot`, `animation naming`, `materials`, `textures`, `triangles`, `skeleton`, `original IP`), so the error is traceable to the contract rather than to a tool quirk.

#### 11.5.2 The checks

| Check | Field / source | Failure class | Rationale |
|---|---|---|---|
| **Units declared or resolvable** | manifest `sourceScale`, or the source's scene unit | **hard** — `UNIT_UNDECLARED` | §11.4.2; a wrong scale silently mismatches every collider (R-2.7) |
| **Converted scale is 1.0 in metres** | post-conversion bounds vs the declared class | **hard** — `SCALE_OUT_OF_RANGE`, beyond `PRES_IMPORT_SCALE_TOLERANCE` = ±2% (**new**) | Catches a declared scale that is simply wrong, e.g. a "cm" declaration on a metre file |
| **Forward axis declared or defaulted** | manifest `forwardOverride` | **warning** — `FORWARD_ASSUMED_Z` | The +Z default is a declared default, not a guess; flagged so the art pass confirms the model faces +Z |
| **Pivot declared or derivable** | manifest `pivotBone`, else bounds | **hard** — `PIVOT_UNDERIVABLE` when neither resolves | §11.4.2(c) |
| **Pivot derived rather than declared** | manifest `pivotSource = derived` | **warning** — `PIVOT_DERIVED` | Legal, but the approximate case; flagged for the art pass |
| **Required clips present and complete** | `clipMap` vs the §11.3 fixed set | **hard** — `CLIP_MISSING`, `CLIP_UNMAPPED` | The render layer selects clips by name (§3.1); a missing name is a runtime hole |
| **Triangle budget per class** | §11.3's per-asset table | **hard** — `TRIANGLES_OVER_BUDGET` above `PRES_IMPORT_TRI_WARN_RATIO` × 1.5 (**new**) of the class budget; **warning** — `TRIANGLES_NEAR_BUDGET` between 1.0× and 1.5× | The budgets are planning targets (§11.3); a 1.5× breach cannot be absorbed, a 1.2× one can by LOD and density (§12) |
| **Material count** | §11.3 (≤2 per enemy/projectile mesh, ≤4 per boss) | **hard** — `MATERIALS_OVER_LIMIT` | Draw calls under instancing (`13` §7.1); a 7-material enemy cannot be instanced |
| **Texture size** | §11.3 (power-of-two, max 2048²) | **hard** — `TEXTURE_NOT_POT`, `TEXTURE_OVER_2048` | `13` §7.6's per-tier texture-memory ceilings |
| **Bone count** | §11.3 (≤40 enemies, ≤80 bosses/player) | **hard** — `BONES_OVER_LIMIT` | A `13` §2.1 animation-budget input (`PERF_ANIMATION_BUDGET_MS`) |
| **Mesh variant count** | `PRES_MESH_VARIANTS_MAX` (§3.3) | **warning** — `VARIANTS_OVER_MAX` | Over the threshold the archetype takes path 1's ≤24 ceiling (§3.3) rather than failing outright |
| **Original-IP confirmation** | manifest `originalIpConfirmed` (§10.6) | **hard** — `IP_UNCONFIRMED` | AGENTS §5; §10.6 states there is no "homage" exception |
| **Collision-shape fit** | visible silhouette vs the class's `R-2.7` capsule | **warning** — `SILHOUETTE_SMALLER_THAN_COLLIDER` | §3.4's invariant, checked at intake; over-hanging geometry is legal, under-sized is not |
| **Source-format acceptance** | §11.4.1 | **hard** — `FORMAT_REJECTED` | Anything outside the accepted table |

**Only the hard class fails the build.** The warning class is the art-pass queue: the asset ships, the warning is recorded against the asset in the intake report, and it stays visible rather than being buried.

#### 11.5.3 What is never done

Not silently rescaled, not silently re-pivoted, not silently renamed to the nearest clip, not silently decimated into budget, and not silently accepted with a warning treated as silence. Every legal automatic step is recorded in the emitted manifest (`pivotSource`, the applied axis/scale transforms), so the intake report can always state what the converter did.

### 11.6 Why build-time and not runtime; the manifest; and what is out of scope

#### 11.6.1 The per-asset manifest

The manifest carries only what the converter **cannot infer**. It is deliberately minimal: an asset that already conforms needs no entry beyond its class and its IP confirmation.

- **Location:** `content/assets/<assetId>.asset.json`, beside the other content records and under the same naming rule (§11.2), so the asset id joins the manifest, the source file and the emitted GLB.
- **Format:** JSON, hand-editable, one file per asset. A field that is absent is absent — it is not defaulted to a fabricated value.

| Field | Purpose | Required? |
|---|---|---|
| `assetId` | content id; also the output filename | yes |
| `class` | `player` / `enemy` / `elite` / `boss` / `summon` / `projectile` / `prop` / `portal` / `map` — selects the §11.3 triangle/material/bone budget row | yes |
| `sourceFormat` | `gltf` / `glb` / `fbx` / `obj` (the §11.4.1 set) | yes |
| `sourcePath` | the source file — the authoring location, outside `public/assets/` | yes |
| `sourceScale` | the declared source→metre scale | yes, unless the source declares a verifiable scene unit |
| `forwardOverride` | per-asset forward-axis rotation; **declared, never auto-detected** | no — absent means the source is already +Z-forward |
| `pivotBone` | named bone or empty used as the ground anchor | no — absent means the pivot is derived from bounds |
| `clipMap` | source clip name → §11.3 clip name | yes for any rigged asset |
| `lodDecimation` | declared LOD1 budget as a fraction of LOD0 | no |
| `originalIpConfirmed` | the §10.6 confirmation | yes |
| `notes` | free text for the art pass | no |

**It is a build-tooling record, not a content record.** It defines no gameplay value, is never read by `sim`, and is not part of `11-content-schemas.md`'s registry. If it ever grows a gameplay field, that field belongs in `11`'s schema and not here.

#### 11.6.2 Why build-time, not runtime

Four reasons, in order of weight:

1. **A runtime importer ships parsers the game never needs.** An FBX or OBJ parser in the bundle is dead weight for every player on every run, forever, to serve a path only an author uses.
2. **It contradicts `13`'s budget posture.** The bundle has a size and parse-time budget; adding two or three format parsers for a build-time need is exactly the trade `13` §7 exists to prevent.
3. **It adds a non-deterministic parse path.** A file parsed at load time can fail on a player's machine in ways that never reproduce on the author's — a partially-valid FBX, an encoding quirk, an enormous texture. Build-time conversion turns that class of failure into a **build failure**, which is the only place it is cheap.
4. **It keeps the shipped artifact uniform.** Because the loader only ever sees a conforming GLB, §11.8's loading strategy and §11.9's fallback policy have exactly one format and one failure mode to reason about. Every "support X at runtime" request would double that.

**The contract is therefore "conforming source in, conforming GLB out, enforced by the build."** The requirement that motivated this section — support importing common 3D model formats so the model can be replaced afterward — is satisfied by the converter: a replacement source in FBX or glTF becomes a conforming GLB with no runtime change at all.

#### 11.6.3 What is not in scope

Explicitly out, so that it is not built later by accident (AGENTS §5):

- **No runtime import UI.** No drag-and-drop, no file picker, no "load a model" screen.
- **No in-game asset browser or viewer.** The game never lists, previews or inspects source formats.
- **No modelling tools** — no editor, no decimation, no retopology, no UV or material authoring, no rig editing (§11.4.3).
- **No DCC plugin or exporter.** Blender is invoked as a *headless build step*; it is not extended, and no artist-side add-on is shipped or supported.
- **No runtime FBX/OBJ/glTF parsing, and no fallback importer** for any format in §11.4.1.

That is the whole scope of the pipeline: **convert, validate, reject or emit.**

### 11.7 Texture compression and mipmaps

This section governs authored or imported texture files. The procedural detail textures of §10.13 are built in code at scene creation, as `DataTexture`s with runtime mipmaps, and are not shipped as KTX2.

- **Compression:** textures ship as **KTX2 / Basis Universal** (transcoded at load to the GPU's native format — BC on desktop, ASTC/ETC where available), which keeps the decoded footprint inside `13` §7.6's per-tier texture-memory ceilings (High 256 MB / Med 128 MB / Low 64 MB).
- **Mipmaps:** generated for every texture with a minification use; the low tier may **mip-cap to 1024²** (`13` §7.6) to halve memory on weak GPUs. Mip generation happens at build time and is baked into the KTX2, not at runtime.
- **Colour space:** albedo/emissive sRGB; normal/ORM linear (the `_albedo`/`_normal`/`_orm`/`_emissive` suffix convention enforces this at import).
- **Upload policy:** textures are decoded/uploaded at load (a `13` §6.2 permitted-allocation point), never per frame; the render loop only binds already-uploaded textures.

### 11.8 Loading strategy: preloaded per screen versus streamed

| Screen | Preloaded before it is shown | Streamed / lazy |
|---|---|---|
| **Hub** (menu, char select, tabs) | menu music, UI sfx, the three player creature GLBs (small), hub environment | — |
| **Run — region entry** | the region's `models/maps/verdant_wilds/<regionId>.glb` + its textures, the enemy archetypes that region's spawn table can produce, the shared VFX textures, the region's ambience/music beds | boss GLB + boss music streamed on `BossIntroStarted` (with a fallback, §11.9); next region's GLB prefetched during the current region's play |
| **Region transition** | — | the next region's GLB is **prefetched** during the current region so the transition is a swap, not a load; `RegionTransitionStarted` may begin a crossfade while the prefetch completes |

**The loading-screen contract:**

- A run cannot start until a region's **required** set (region GLB + spawnable enemy archetypes + shared VFX + audio) is loaded; the run route shows a loading screen until then, with a progress read from the `services/assets` loader.
- **Boss assets are optional at region start** (a boss does not appear until the encounter triggers, `13` §10); if the boss GLB has not streamed in when `BossIntroStarted` fires, that boss renders with its **fallback primitive** (§11.9) *visually* while the GLB finishes — the sim is unaffected (R-18.16) and the boss's telegraphs and gameplay are identical.
- Per AGENTS §5, an unfinished asset is **not described as finished**: the loading screen labels prototype art as "prototype art" (§11.10).
- The loading screen is a `ui`/`app` surface; it reads the asset loader's progress, which is L3, and holds no sim state.

### 11.9 Fallback policy when an asset fails to load

**Binding (R-18.16: "a missing asset never alters sim state"):** a failed load **never** changes gameplay and **never** crashes the run.

- A failed GLB → the render layer substitutes a **placeholder primitive** (a capsule for a unit, a sphere for a projectile/orb, a box for a prop/obstacle) sized to the entity's `R-2.7` collision shape, tinted with a warning/debug colour so it is obviously a stand-in, and logs a diagnostic naming the file **and** the region/asset id.
- A failed texture → the material falls back to a flat region-palette colour for that slot.
- A failed audio cue → the cue is skipped (silent), counted, and logged; audio is never blocking.
- A failed region GLB → the region's **collision** still loads from the JSON/`.colliders.json` (`07` §3.2, the gameplay source is not the GLB), so the arena is playable with placeholder visuals.
- A missing asset in content validation (a referenced `portalFxId` with no effect record) is a **load-time warning** surfaced by `11-content-schemas.md`'s validation, not a runtime branch.

The fallback path exists so that a content/asset mismatch degrades to "ugly but correct", never to "broken or different".

### 11.10 Placeholder strategy for the MVP

**Final art may not exist yet, and this document says so.** The MVP ships with what it actually has:

- **Units and bosses:** the procedural models of §11.11 (from P1.5; before it, greybox primitives), drawn in the style of §10.7. Their idle, walk and hit motion is procedural (§10.10), not clip playback. The dev feel harness labels its surface "prototype art" (`app/dev/feel-harness.ts`); the run build carries no such label.
- **Orbs, projectiles, particles, decals, telegraphs:** procedural unlit primitives (spheres, quads, rings) — these are cheap to author well even as placeholders and often survive into the final build.
- **Environments:** arenas built directly from the region record's `obstacles`/`elevation` AABBs (`render/world`), with a region-palette ground and instanced props scattered by `render/scene/props.ts`.
- **There is no finished art to describe.** This document does **not** describe art that does not exist as if it were done (AGENTS §5). The art-direction rules in §10 are the **target** the placeholder work moves toward; a reader must not mistake §10's descriptions for shipped assets.
- **Fake functionality is forbidden:** an effect record, cue record, or renderer entry that is registered but does nothing is a defect; every registered effect/cue either plays or is not registered.

### 11.11 Procedural models

**Decision** (`DECISIONS.md` D-31): the units, pickups, projectiles, props and ground of the MVP are built in code from three.js primitive geometry. There are no external asset files and no new dependency; the helpers used ship inside `three` (`three/examples/jsm/utils/BufferGeometryUtils.js`).

**The recipe.** One `ModelRecipe` per mesh-kind, in `src/render/models/` (registry R20, `10` §8):

```ts
interface ModelRecipe {
  meshKind: MeshKindId;            // the snapshot lane (16 §12.1)
  id: string;                      // the roster objectId (16 §4)
  parts: ModelPart[];              // merged into one geometry
  outline: "none" | "unit" | "boss";
  anim: { bobHz: number; squash: number; cyclesPerM: number; lean: number; waddle: number }; // §10.10 multipliers
  joints?: Partial<Record<JointName, { pivot: [number, number, number]; amp?: number }>>; // 23 §4: absent is a rigid model
}
interface ModelPart {
  shape: "sphere" | "box" | "cylinder" | "cone" | "capsule" | "torus" | "octahedron" | "icosahedron" | "wedge";
  size: [number, number, number];  // extents in metres
  offset: [number, number, number];
  rotationDeg?: [number, number, number];
  color: PaletteToken;             // §10.8; written to the vertex colour attribute
  segments?: number;               // radial segments; default from the class budget
  detail?: boolean;                // a small accent the coarse level leaves out (13 §7.5)
  joint?: JointName;               // 23 §4: the joint this part moves with; absent is the torso
}
```

**The build.** At scene creation, once per kind and never per frame: build each part from the matching three.js primitive, apply its transform, write its token as a linear-light vertex colour, and merge the parts with `mergeGeometries` into one `BufferGeometry` (all parts carry the same attribute set, which `mergeGeometries` requires). The outline hull is a clone with `toCreasedNormals` applied. Geometry is disposed at teardown.

**Rules.**
1. **One geometry per kind.** Instancing is preserved (`13` §7.4): per kind, one `InstancedMesh` for the body and one for the outline.
2. **Pivot and axes** are `09` §11.3's: feet centre, Y-up, forward `+Z`, uniform scale 1.
3. **Fit.** The model's lateral extent is at least the collider's (`09` §3.4); the roster tables of `16` §12 size parts from the `R-2.7` and `R-11.2` capsule so this holds by construction.
4. **Budget.** Triangles per kind are within `09` §11.3's class row, counted from the built geometry in a headless test (the builder uses no WebGL).
5. **Fallback.** A lane with no recipe draws as kind 0 (`09` §11.9), never as another archetype.
6. **Swap.** A GLB that conforms to §11.3 replaces a recipe through the same lane with no code change (`16` §6).
7. **Coarse level.** The coarse level (`13` §7.5) is the parts not marked `detail`, at half the radial segments. Fangs, claws, gems and similar accents are `detail`: they read up close and vanish at the coarse level's distance anyway.
8. **Enemy-lane bound.** The LOD plan bounds every enemy-pool row by the heaviest enemy-class lane, bosses and elites included (`render/scene/lod`). A boss or elite recipe therefore stays within the triangle count of the heaviest basic-or-elite lane rather than its own `09` §11.3 row, until that plan bounds the boss lanes by the boss cap; the pinned per-lane table in `tests/unit/render/scene/lod.test.ts` is the check.
9. **Joints.** A character recipe declares `joints` and tags its parts (`23` §4, `R-27.2`); the builder adds the two per-vertex joint attributes and the lane still draws as one instanced mesh (`23` §6). The registry validates every recipe before a run starts, naming file, field and rule (`23` §7, `R-27.6`).

**Draw cost.** Two draws per outlined kind and one per un-outlined kind. With the roster of `16` §12 the models cost well under the Medium budget of `13` §7.1, before the sky, the ground, the tufts, the props, the portal and the zones; the P1.5 gate reads `renderer.info.render.calls` and asserts the measured value against `13` §7.1.

**Sources (verified).** `MeshToonMaterial.gradientMap` must be a nearest-filtered texture in `NoColorSpace`, and `InstancedMesh.instanceColor` exists: `node_modules/three/src/materials/MeshToonMaterial.js` and `src/objects/InstancedMesh.js` at the pinned `three` 0.186.1 (`DECISIONS.md` D-18). `mergeGeometries` and `toCreasedNormals` are exported by `examples/jsm/utils/BufferGeometryUtils.js` at tag r186: https://raw.githubusercontent.com/mrdoob/three.js/r186/examples/jsm/utils/BufferGeometryUtils.js . The `BackSide` constant is in `src/constants.js` of the same package. Whether `instanceColor` values above 1.0 brighten a toon material enough to read as a flash is not verified; the renderer task proves the flash by capture and falls back to a white-mix uniform if it does not.

---

## 12. Performance obligations of this layer

### 12.1 This layer adopts `13-performance.md` §7 verbatim

The rendering-cost budgets are **owned by `13-performance.md` §7** and are **adopted here unchanged**. This section **reconciles by citation, not by restatement of a different value**: every number below is `13`'s, and where this doc references one it points at the §7 sub-section that sets it. (`13` §7.8 records that it *set* these numbers for `09` to adopt; this section is that adoption.)

| Knob | Source (`13` §7/§9; values per tier there) | Built here |
|---|---|---|
| Max draw calls / frame | §7.1 `PERF_DRAW_CALL_BUDGET_*` | yes |
| Max visible triangles / frame | §7.2 `PERF_TRIANGLE_BUDGET_*` | yes |
| Overdraw budget | §7.3 `PERF_OVERDRAW_BUDGET` | yes |
| Instancing threshold | §7.4 `PERF_INSTANCE_THRESHOLD` | yes |
| LOD bias | §7.5 `PERF_LOD_BIAS` | yes (High only) |
| Render distance cull | §7.5 `PERF_RENDER_DISTANCE_M` | yes (High only) |
| Texture memory ceiling | §7.6 `PERF_TEXTURE_MEMORY_BUDGET_*` | yes |
| Per-texture max resolution | §7.6 | yes |
| Render-side buffer memory | §7.7 | yes |
| Resolution scale | §9.2 `PERF_RESOLUTION_SCALE` | no (no tier selector) |
| Particles total | §3 row 10 / §9.2 | no (no particles) |
| Particles per effect | §3 row 9 / §9.2 | no (no particles) |
| Damage numbers live | §3 row 8 / §9.2 | no (no damage numbers) |
| Shadows | §9.2 | no |
| Post-processing | §9.2 | no |
| Effect density | §9.2 `PERF_EFFECT_DENSITY` | no (no effects) |

The renderer is fixed at the High tier (`PERF_TIERS` in `render/scene/scene-config.ts`) until a tier selector exists.

### 12.2 The render-side frame-budget lines

Adopted from `13` §2.1: render submission ≤ `PERF_RENDER_SUBMIT_BUDGET_MS` (2.50 ms), GPU frame ≤ `PERF_GPU_BUDGET_MS` (6.00 ms), animation ≤ `PERF_ANIMATION_BUDGET_MS` (0.60 ms), VFX update ≤ `PERF_VFX_BUDGET_MS` (0.50 ms), audio ≤ `PERF_AUDIO_BUDGET_MS` (0.15 ms), profiler ≤ `PERF_PROFILER_BUDGET_MS` (0.05 ms). This layer **spends** those lines; it does not redefine them.

### 12.3 What this layer must not do

- **Never exceed `13` §7's draw-call or triangle budgets** at the `13` §10 stress scene. The instancing strategy (§3), LOD (§3.1), and the distance/frustum culls (§4.3) are the mechanisms.
- **Never allocate in the render loop** (§4.4); the `13` §6.3 allocation guard and the §11.1 counters cover it.
- **Never let a presentation change move the state hash.** `STREAM_COSMETIC` (`02` §7.1) is the only sim stream the render layer may draw from, and the audio mixer draws from its own seeded generator instead (`R-29.7`); render never writes sim state (charter §2.3, R-2.12), so a tier change is a render-configuration mutation only (`13` §9.5).
- **Never change what is simulated.** Distance/effects culls reduce what is *drawn*; the sim keeps simulating everything (`13` §7.5, §9.5). Notably `PERF_RENDER_DISTANCE_M` is a *render* cull and is **not** `ENEMY_CULL_DISTANCE_M` (R-7.9), which is a sim despawn rule and is not tier-dependent.

### 12.4 Tier application points in this layer

The tier value is read **only** by `render` and `services` (`13` §9.5); the sim has no import path to it. In this layer the tier applies at: mesh-kind LOD selection (§4.3), the distance-cull pass (§4.3), shadow/post-processing enablement (`render/scene`), particle caps and `PERF_EFFECT_DENSITY` (§6.3), damage-number cap (§7.2), and the resolution scale (§11.5 renderer size). None of these touches sim state.

### 12.5 Render-side acceptance gates (delegated to `14-testing.md`)

This layer is done when, on the `13` §10 stress scene, `14-testing.md` observes: gate A7 (`renderer.info.render.calls ≤ 150`), A8 (`triangles ≤ 1,500,000`), A9 (hot-path allocations = 0, render loop included), and A2/A3 (frame-time p95/p99) as `13` §12 defines them; plus the render-side pool-utilisation and limit counters from `13` §11.1. There are **no new gates invented here** — the gates are `13`'s.

### 12.6 Degradation behaviour of this layer (`13` §9.2, §11.5)

When the auto tier steps down, this layer sheds **presentation only**: it lowers resolution scale, drops decorations and distant instances first (compaction pass, §4.3), lowers particle density (§6.3), cuts damage-number live count (§7.2), disables shadows then post-processing, and raises LOD bias. It **never** drops telegraph decals or hit feedback that carries gameplay reading (`§8.3`), and it never changes a sim cap.

### 12.7 Where a number would be wrong (disagreements with `13`)

**None logged.** Every `13` §7 number is adopted as-is. This document's own new numbers (`PRES_*`, §10.10 and inline) are additions in areas `13` does not cover (mesh variants, animation phase buckets, presentation timing constants, per-asset triangle planning targets, voice limits) and do not override any `13` value. If a future measurement shows a `13` §7 number is wrong (e.g. the draw budget is unreachable even fully instanced), the correction is a `13` change, recorded in `13`'s Deferred, not a silent divergence here. The one thing this doc resolves rather than defers is `13`'s Deferred item 3 (particle CPU vs GPU), decided CPU in §6.3.

---

## 13. Traceability

Each in-scope `R-` ID mapped to the section implementing it and the owning module (per `10-modules.md` §3).

| R-ID | Section in this doc | Owning module/file |
|---|---|---|
| R-2.6 (hazard kinds `lava`/`spikes`) | §3.1, §8.2 | `render/world` (hazard patches from the region's `hazards`) |
| R-2.7 (shapes per entity class) | §3.1, §3.4, §11.9 | `render/models` (recipe sizing), `render/models/registry.ts` (lane-0 fallback) |
| R-2.12 (render interpolation) | §4.2, §4.3 | `render/scene/snapshot-bridge.ts` |
| R-4.1 (follow rig constants) | §5.1, §5.2 | `render/scene/camera-rig.ts` |
| R-4.2 (pitch clamp / sensitivity) | §5.3 | `render/scene/camera-rig.ts`, `services/input` |
| R-4.3 (camera collision push-in) | §5.4 | `render/scene/camera-rig.ts` |
| R-4.4 (lock-on) | §5.5 | `render/scene/camera-rig.ts` |
| R-4.5 (shake budget) | §5.6 | `render/shake` |
| R-4.6 (boss framing) | §5.5 | `render/scene/camera-rig.ts` |
| R-4.7 (camera never drives damage) | §1, §5.3 | `render/scene/camera-rig.ts`, `services/input` |
| R-5.8 / R-5.10 (projectile visuals) | §3.1 | `render/models` |
| R-7.6 (`DYING` window → death visual) | §6.6 | `render/scene/death-ghosts`, `render/scene/shadow-mesh` |
| R-9.2 (orb visuals) | §3.1 | `render/models` |
| R-9.3 (heal globes) | §3.1 | `render/models` |
| R-9.8 (level-up effect) | §7.4 | built (R-28.9): `level_up_burst`, shake, FOV kick, HUD flash, overlay beat |
| R-10.12 (evolution effect) | §6.4, §7.4 | not built |
| R-11.10 (explosive enemy telegraph) | §3.1, §8.2 | `render/world/telegraph-decals` (`tlg_detonate_bloom`, R-30) |
| R-11.18 (elites) | §3.1, §10.2 | `render/scene/visuals.ts` (R14), `render/models` |
| R-12.5 (phase-transition VFX) | §6.4, §8.2 | the boss's `phase_break` clip (`render/scene/boss-actors`); the transition ring and burst (`render/world/telegraph-decals`, R-30.3) |
| R-12.6 (telegraph windows) | §8.1, §8.2, §8.3 | `render/world/telegraph-decals.ts` |
| R-12.7 (enrage windup scaling) | §8.1 | `render/world/telegraph-decals.ts` (reads the row's ticks) |
| R-30.1–R-30.7 (attack telegraphs, tell, status looks) | §6.4, §8.2, §8.3 | `core/contracts/attack-rows`, `sim/snapshot`, `render/world/telegraph-*`, `render/effects/status-*`, `render/models/animate` |
| R-12.9 (boss intro / framing gate) | §5.5 | `render/scene/camera-rig.ts` |
| R-13.4 (portal visuals) | §3.1, §6.4 | `render/world` |
| R-14.6 (input frame) | §5.3 | `services/input` |
| R-14.7 (aim derivation from camera yaw) | §5.3 | `services/input` (owns `aimYaw`; nothing render-derived enters it) |
| R-14.8 (determinism of control) | §5.3 | `services/input`, `sim/snapshot` (`lockOnHandle` is sim-authored, never render-authored) |
| R-14.11 (`reduceMotion`) | §5.5, §5.6 | `render/scene/camera-rig.ts`, `render/shake` |
| R-16.1 (`STREAM_COSMETIC` cosmetic-only) | §9.5, §12.3 | no effect draws from it; audio uses a private seeded generator (`R-31.7`) and never a sim stream |
| R-18.16 (missing asset never alters sim) | §11.8, §11.9 | `render/models/registry.ts` (lane-0 fallback); `services/assets` not built |
| R-2.7 + R-11.2 (per-class collision shape) | §11.5.2 (intake silhouette check) | build tooling (`tools/assets`, not built), `render/models` (consumes) |

**Coverage: 29 R-IDs mapped.** The `R-14.8` row (§5.3) records this document's obligation: **nothing render-derived may reach `InputFrame.aimYaw`**, which keeps R-14.8's guarantee. The count covers single-ID rows only; `R-4.1`–`R-4.7` also appear individually. The `R-2.7`/`R-11.2` row above is a **second citation of already-counted IDs** (they are mapped at §3.1/§3.4/§11.9 and §3.1 respectively), naming the additional section — §11.5.2 — that now enforces them at intake, so the coverage total is unchanged.

---

## 14. What this document does not own

Pointers to the sibling docs that own the referenced subject matter:

- **HUD, menus, level-up overlay, pause, results, settings screens, the accessibility UI** → `08-ui-ux.md`. This document owns only the *world-space* damage numbers, and the *in-world* level-up/evolution VFX; the HUD's numbers arrive via the `UiProjection` and are `08`'s.
- **Simulation internals** — the fixed-timestep loop, the snapshot mechanism, the event catalogue, the RNG streams, the pause matrix → `02-simulation.md`. This doc **consumes** `02` §9.1's snapshot and `02` §8.2's events verbatim; it never declares one.
- **Combat arithmetic, the damage pipeline, status semantics, targeting definitions, zone semantics, collider shapes** → `03-combat.md`. This doc's rendering must *match* the shapes `03` fixes; it never redefines them.
- **Which enemy/boss exists and what it does** → `06-enemies-bosses.md`; **regions, arenas, hazards, portals, stage FSM** → `07-world-stages.md` (this doc reads `07`'s region record).
- **The numeric budgets, caps, pooling framework, spatial grid, degradation tiers, profiler** → `13-performance.md` (this doc **adopts** the §7 numbers).
- **The module map, layer rules, barrel/import policy, registry list** → `10-modules.md` (this doc **places** its modules there).
- **Content schemas and validation for the presentation fields** (`worldLighting`, `musicCueId`, `portalFxId`, …) → `11-content-schemas.md`.
- **The test harness and the gates** → `14-testing.md`; **the phase exit gates** → `15-roadmap.md`.

This document owns only: the render-tree composition, the per-entity-class rendering strategy and instancing choices, the instance-data bridge, the camera rig, VFX, damage numbers and hit feedback, telegraph presentation, audio architecture, art direction, and the asset pipeline.

---

## 15. Combat feedback and loot presentation (P4)

**Status:** designed for P4 (`15-roadmap.md` §13). **B1: built** — the damage numbers of §15.1
(normal, crit, player-hurt and `EVADE` styles, R-24.1–R-24.4) and the XP orb tiers of §15.2 (R-24.5), in
`render/feedback`. The `EVADE` number of R-24.3 is drawn on a `DamageEvaded` event (the event is declared in
`core/events`; the sim emits it from B2's evasion stage, R-21.5). **Built in B6:** the element tint (R-24.1), §7.2's aggregation (R-24.11), §7.3's crit burst of `CRIT_BURST_S` and the Essence wisps of R-24.6. **Not built yet:** the `08` §12
damage-number off switch and tier selection (neither a settings control nor a graphics tier selector
exists; the live cap is fixed at High's `PERF_DAMAGE_NUMBERS_LIVE_MAX`). Every number is `01` §24's. This
section extends §7 and keeps its ownership line: world-space feedback is this document's, toasts
and panels are `08`'s.

### 15.1 Damage numbers

§7.2's pooled, instanced number is the base; R-24.1–R-24.4 fix its sizes, motion, format and the
crit style. Implementation shape:

- **One instanced quad set** for all numbers, glyphs from one atlas (digits, `.`, `k`, `m`, `!`,
  `EVADE`); per-instance attributes carry glyph indices, colour, scale and age, so normal, crit and
  player-side numbers are one draw.
- **Spawn** on `DamageDealt` (enemy targets), on `DamageDealt` with the player as target (hurt
  style), and on `DamageEvaded` (`EVADE`). Position is the target's head in the snapshot being drawn and the jitter is derived from the target's slot index and
  the tick (R-24.1), never from a sim stream (R-16.1's `STREAM_COSMETIC` belongs to the sim).
- **Crit**: scale, colour, `!`, outline and pop (R-24.2), plus §7.3's crit burst lasting
  `CRIT_BURST_S`. Crits bypass aggregation; normal hits keep §7.2's.
- **Caps and pool**: `13` §3 row 8 and §5.5 unchanged: the live cap is the tier's
  `PERF_DAMAGE_NUMBERS_LIVE_MAX`, the pool `POOL_DAMAGE_NUMBER_CAPACITY`, and at the cap the newest
  number is dropped and counted, crit or not. The pool's invariant test (`AGENTS.md` §4) covers the
  crit path too.
- **Off switch and motion**: the `08` §12 damage-number toggle hides all of them; reduced motion
  replaces the rise and the crit pop with a fade at a fixed height.

### 15.2 XP orbs, Essence wisps and gold

**Status:** XP orb tiers are built; gold pickups are built in branch B4; Essence wisps are built (`render/feedback`).

- **XP orbs** pick one of three looks by value at spawn (R-24.5): size and colour change together.
  All tiers share the one XP orb instanced mesh; the tier sets each instance's scale and its
  instance colour, so the tiers cost no extra draw. The render reads the orb's value from the
  snapshot's optional `orbValues` array (`02` §9.1), parallel to the entity rows, not a lane of the
  packed row.
- **Essence wisps** (R-24.6) spawn on `EssenceBanked` events that carry a position (`02` §8.2), fly
  to the player's interpolated position on an arc, and vanish. They are a pooled effect of capacity
  `ESSENCE_WISP_LIVE_MAX`, dropped-newest at the cap, with their own pool invariant test.
- **Gold pickups** (R-24.9) render from the snapshot like loot, in three instanced sets (coin, pouch,
  heap) in the gold colours at `GOLD_PICKUP_SCALE`. The snapshot row's lane is picked from the pickup's
  current amount (`sim/snapshot/mesh-kind-lanes` `laneForLoot`), so a merge (R-23.19) that crosses a
  tier moves the pickup to the next set on the next frame, with no event needed; `GoldMerged` is not
  read by the renderer. The heap carries a pooled sparkle. No beam.

### 15.3 Loot pickups

**Status:** pickup actors built in branch B4: the lanes, the pooled instances, the beams, the pulse, the
Ultimate ground ring and the heap sparkle. The `LootCollected` pull-in streak and the `08` §16.4 toast
are not built.

Loot pickups (R-23.12) render from the snapshot like orbs, in instanced sets per (kind, rarity), nine
`MESH_KIND` lanes in all (`core/contracts/mesh-kind.ts`), each pool holding `LOOT_PICKUP_LIVE_MAX` plus
`GOLD_PICKUP_LIVE_MAX` instances. A pickup's row keys on its drop index, so the renderer matches it
across ticks. Beams, rings and sparkles are three more pooled sets (`render/scene/loot-actors.ts`,
`loot-meshes.ts`) filled each frame from the lane pools:

- the rarity's container (R-24.7: a parcel, a satchel, a banded chest, an ornate chest; one mesh per
  rarity lane, whatever the slot or base item) in the rarity colour, slowly spinning and bobbing
  (render-only, §10.10);
- the rarity's light beam (R-24.7), an additive unlit cylinder of the rarity's height, absent for
  common;
- Epic pulses slowly (0.8 Hz, 15% either side); Ultimate pulses faster (1.2 Hz, 8% either side) and
  adds a ground ring that swells with it. The beam's width never pulses (`DECISIONS.md` D-574);
- the gold heap's sparkle blinks at 1.2 Hz, under R-24.17's `LOOT_FLICKER_BAND_HZ` (`DECISIONS.md` D-574);
- materials use their crystal meshes and colours.

`LootCollected` triggers a short pull-in streak to the player and the `08` §16.4 toast. Colour
tokens join §10.8's palette under the names of R-24.7. Beam height, pulse and the container's shape carry
the tier without colour (`08` §12).

### 15.4 Skill effects

**Built (branch B6), in part.** `render/effects` holds the pool (`POOL_SKILL_VFX_CAPACITY`), the shape union and one set per skill in the catalogue. The run renderer plays cast, travel and linger on `skillCast`, and impact and the crit burst on `flashHit`, both fed by the app's hit sink from `AbilityFired` and `DamageDealt`. A zone's or buff's linger lasts the content record's `areaDurationS` or `buffDurationS` (R-25.3); a ground zone lingers at the target, every other linger at the origin, all starting at the cast. Essence wisps spawn on an `EssenceBanked` that carries `x` and `z` and nothing otherwise; the event gains those fields in branch B4. A hit is anchored at its target's position in the snapshot drawn last frame, so a hit that kills its target in the same tick batch still shows its number. Not built: the dash-style effects' trigger (the snapshot exposes no dash, blink or leap state and no event marks one); see `22` §7.

Every class skill has its own effect set (R-25.1–R-25.7). The per-skill specification, the data shape,
the event bindings that extend §6.4 and the tests are `22-skill-vfx.md`; this document's §6 registry,
emitters and overflow policy apply to them unchanged.

### 15.5 Class models

The three player classes are human rigged glTF models (`23` §8, `DECISIONS.md` D-513); the
creatures keep their procedural models as familiars. The text below describes the creature models and
still holds for them. Class identity is shown by the
creature's held prop, attached at a hand anchor that branch B2 adds to each creature's spec in `16-object-specs.md`: a bow for the Archer, a staff
for the Mage, and the equipped weapon type's sword and shield or greatsword for the Warrior (R-23.3). The props
are original procedural meshes (§11.11) until authored assets exist.

The class models carry their weapons baked into the `.glb`, each weighted to one hand bone
(`23` §8). The Archer's bow is held with its grip in the left palm and its string toward the
archer, so the bow's back faces the target. The shipped `archer.glb` has the bow turned the
other way round; `render/models/gltf-fixups` turns it half a revolution about its long axis
when the file is loaded, once, before any view clones it, so the run, the hub preview and the
model views all draw it the same way (`DECISIONS.md` D-595).

---

## Deferred (needs a decision)

One line each; the minimal default used inline is marked `[DEFAULT]`. Nothing here blocks the MVP; each is a seam to confirm during implementation.

1. **Render driver loop integration with R3F.** Resolved by `DECISIONS.md` D-18: three.js is used directly, with no `@react-three/*`, and the run driver calls the renderer once per frame (§2.1).
2. **Vertex-animation bake specifics.** §3.3 specifies a vertex-animation texture with `PRES_ANIM_PHASE_BUCKETS = 4` for skeleton-animated archetypes past `PERF_INSTANCE_THRESHOLD`, but the exact bake format (per-vertex offset texture vs pose texture) and whether three.js `BatchedMesh` could carry per-instance animation instead is unproven. `[DEFAULT]` the vertex-animation-texture bake. **Needs a decision** at the first archetype that must render >24 animated instances.
3. **Exact `PRES_*` values.** §3.3 (`PRES_MESH_VARIANTS_MAX`, `PRES_ANIM_PHASE_BUCKETS`), §7.2 (`PRES_DMG_NUM_AGGREGATE_S`), §9.4 (`PRES_MUSIC_XFADE_S`, `PRES_MUSIC_PAUSE_GAIN`), §9.5 (`PRES_SFX_RATE_PER_CATEGORY`), §3.1 (`PRES_ORB_CULL_M`), §11.5.2 (`PRES_IMPORT_SCALE_TOLERANCE`, `PRES_IMPORT_TRI_WARN_RATIO`) are this doc's tunables with proposed defaults; they configure features that are not built and apply only when those are built. `[DEFAULT]` the values printed inline. **Needs a decision** at first playtest tuning; none is a rulebook number. The two §11.5.2 values are *intake* tunables, not runtime ones — changing them changes what the build accepts, never what the game does.
4. **The lock-on aim seam.** `render/scene/camera-rig.ts` never pushes a lock-on yaw bias into `services/input`: a render-derived value inside `InputFrame.aimYaw` would become gameplay aim through R-14.7 and be hashed by R-14.8, a determinism defect. The yaw/pitch accumulator stays in `services/input` and render reads it. **Needs a decision only** if playtest shows the lock-on *camera* reads oddly, which is a camera-only tuning question.
5. **Lock-on target handle in the snapshot.** The sim publishes `lockOnHandle` (`EntityHandle | null`, the packed handle of R-16.7) beside `player` in `RenderSnapshot` (`02` §9.1 owns the field and `02` §9.3 states render never writes sim state). It is the sim's own R-4.4 selection (`13` §4.4's `queryNearest`, R-5.6's tie-break), publish-only, read by `render/scene/camera-rig.ts` (§5.5) and nothing else. Render selects no target itself.
6. **Region-transition visual sequence.** §11.8 prefetches the next region and `RegionTransitionStarted` begins a fade/crossfade, but the exact transition visual (fade-to-black duration, whether the player sees a load bar) overlaps `08-ui-ux.md`'s transition screen. `[DEFAULT]` a `fx_region_fade` with the screen handled by `08`. **Needs a decision** jointly with `08`.
7. **Post-processing scope.** §10.5 and §12.1 restrict post-processing to the bloom/vignette the `13` §9.2 tiers name. `[DEFAULT]` bloom + vignette only. **Needs a decision** if a legibility need (e.g. an outline pass for silhouettes at distance) arises; any addition must be a presentation-only pass that fits the `13` §2.1 GPU budget and be approved as a `13` tier change.
8. **Audio asset format specifics.** §11.1 uses `.ogg`; whether to add a second codec for Safari coverage (`.m4a`) is open. `[DEFAULT]` `.ogg` with a browser-feature check that drops audio rather than the run if unsupported. **Needs a decision** before the first non-developer build.
9. **A canonical `Element`-to-hue table.** §7.3 and §10.3 require element colour consistency across VFX/numbers/flashes, but the exact hues are an art deliverable not fixed here. Resolved by §10.8's element tokens (`fire`, `water`, `lightning`, `earth`, `shadow`, `physical`) in `render/models/palette.ts`.
10. **The FBX tool, and whether a DCC is provisioned on the build machine.** §11.4.4 names **Blender headless as primary** with **FBX2glTF as the documented fallback**, but "install a DCC on the build machine / CI image" is an environment and provisioning decision, not a design one, so it is **not** asserted here. `[DEFAULT]` Blender headless primary, FBX2glTF fallback. **Needs a decision** before the first FBX asset is converted: the choice determines the CI image, the build time, and which FBX rigs are actually supported. Tooling only — it changes no runtime artifact and no `13` budget.
11. **`content/assets/<assetId>.asset.json` is a new build-input directory with no owner yet.** §11.6.1 places the per-asset manifest in `content/assets/`, beside the content records, and §11.6.1 states explicitly that it is **build tooling input, not a content record** — it defines no gameplay value, is never read by `sim`, and is not part of `11-content-schemas.md`'s registry. `content/` currently belongs to `11`/`07` (region records) as an L1 layer, so placing a non-schema, non-`sim` directory there is a boundary question that `11`'s owner may want to answer rather than assume. It applies only when the asset pipeline is built (§11, not built). `[DEFAULT]` the manifest stays under `content/assets/` as build-only input. **Needs a decision** jointly with `11` if the directory is judged to be inside the content schema's remit; the alternative is a top-level `assets-src/` or `tools/assets/manifests/`. This document raises it rather than editing `11` (AGENTS §1: one owner per artifact).
12. **Cross-document citation break caused by this section's renumbering — `16-object-specs.md`.** This section was inserted at §11.4, which moved the old §11.4–§11.7 to §11.7–§11.10. `16-object-specs.md` (an untracked, in-flight document, `git status` shows `?? docs/design/16-object-specs.md`) cites the **old** numbers in seven places: its line 5 cites `09` §11.5/§11.6/§11.7 and its lines 22, 46 and 47 cite `09` §11.6 (failure fallback) and §11.7 (placeholder). Those targets are now §11.8 (loading), §11.9 (failure fallback) and §11.10 (placeholder). **The fix is mechanical and outside this document's write scope** (the dispatch for this edit was `09` only), so it is recorded here rather than silently edited. **Needs a decision:** dispatch the six-line citation update to the `16` owner, or have `16` cite by section *name* rather than number. No `16` content changes — only its `09` pointers.