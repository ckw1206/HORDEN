# Collision & physics review — enemies passing through walls, trees, platforms

Branch `wip/collision-review-70fb17` (base `35bd6ae`). No source changed; nothing committed. Scratch probes: `tests/unit/ai/collision-review{,2,3,4}.scratch.test.ts` (untracked; copies in the shared notes folder). All numbers below come from running them on darwin/arm64 Node 26.13.1 (sim is deterministic; positions are not platform-sensitive at this precision, but nothing here was run on linux/amd64).

## Verdict

Enemies do **not** tunnel. The sweep is sound from any legal start. Enemies cross walls through **four distinct mechanisms**, ranked by how much the owner will see them:

| # | Mechanism | Evidence | Root cause (file:line) |
|---|---|---|---|
| 1 | **Enemies are spawned inside / within a radius of blockers, then the sweep ignores a box they already overlap and they walk straight out the far side.** | Live runs, 8 seeds × 3000 ticks × 6 regions: Verdant Deep 11/107 director spawns land strictly inside a blocker (0–3 per seed), Ashen Foothills 4/116, Outer 1/123; each walks through the rock/wall. Controlled: 100% (70/70 blockers, all 6 regions) of enemies started 0.1 m outside a face (inside the 0.4 m capsule margin) or at a box centre cross it completely. | `src/sim/spawn/placement.ts:200-201` tests the ring **point** against the raw box (no capsule radius); the director feeds it `ARENA_SURFACE` with `obstacles: []`, `anchors: []`, bounds hard-coded ±70 (`src/sim/systems/spawn-system.ts:113-118`, wired at `:139`), so **no real obstacle is ever consulted for a director spawn**. The drain then `place()`s the enemy there (`src/sim/spawn/spawn-drain.ts:707`). The sweep skips any box whose expanded footprint already contains the start (`src/sim/world/sweep.ts:152-153`: `start <= lo` / `start >= hi` gates), so an overlapped box never blocks, and nothing pushes the enemy out. `06` §4.4 and `R-3.10` say "correct out of penetration along the surface normal"; the code has no penetration correction. |
| 2 | **Platforms/ramps never block enemies and enemies never rise onto them** (y stays 0), so on every raised platform the enemy walks through a solid-looking 1.5–4.5 m block. | 20/20 flat platforms in all 6 regions: enemy spends 210–480 ticks inside the footprint with max y = 0.00. Platform area is 2–3× blocker area (e.g. Deep 1412 m² vs 565 m²). | `enemySolidsFor` drops all platforms by design (`src/sim/world/solids.ts:62`, D-451). `07` §4.4 says "their capsule rides the surface top" using `sampleGroundHeight`; that function has **no caller outside `sim/world`** (grep), and the enemy writer only writes x,z (`src/sim/ai/enemy-movement-system.ts:577` `moveTo`). The render draws platforms as boxes (`src/render/world/boxes.ts:97-104`). Player and boss ARE blocked by platform sides (`solidsFor`, `boss-system.ts:563`) — an asymmetry visible side by side. |
| 3 | **Projectiles never hit the world** (player and enemy). | `worldHit: false` is a literal; `queryStatic(..., "blocksProjectiles")` has zero callers in `src/sim`. | `src/sim/systems/projectile-system.ts:144`; the only consumer is `src/sim/combat/projectiles.ts:338`. Contradicts `R-5.11`, `03` §437/§460, `07` §5.5. |
| 4 | **Decorative trees/rocks are solid-looking but have no collider, and the authored colliders that do exist are drawn as plain stone boxes.** | Props are hash-scattered over ±110 m (`scene-config.ts:212-224`, `props.ts:placeProps`), independent of region and of authored obstacles; authored `tree_*`, `rock_*`, `ruin_*` obstacles are all drawn with the same `stone` token (`src/render/world/config.ts:41`, `boxes.ts:103`). | Expected by `07` §5.6 ("render-only decoration"), but see §3 below. |

Ruled out (each with evidence): tunnelling at speed (fuzz: 12 × ~190k legal-start steps of up to 12 m in one step, both enemy and boss/player solid sets, 0 ended inside an inflated solid); knockback/dash skipping the sweep (knockback only adds to `Velocity`, `area.ts:105`, which is integrated through the same `slideXZ`); separation pushing through (it is a velocity term inside the same slide); stuck-release placing across walls (it rejects capsule overlap, `spawn-system.ts:313-338`; no stuck-release `place` landed in a blocker in any run); authored data errors (scan below); Ashen walls classed as platforms (all Ashen `basalt_*`/`spire_*`/`pillar_*`/`buttress_*` are `blocking()` obstacles; only the terraces/rims are platforms, and those are mechanism 2).

Data scan (all six regions): no tall obstacle with `blocksMovement=false`, no step-height obstacle flagged blocking, no overhead boxes, no obstacle thinner than 1.5 m, no `enemyReachable=false` platform. Note `blocksMovement` is **never read by the sim** (`buildSolidSet` takes every obstacle); harmless today, a trap if a designer ever sets it false.

## 1. Collision pairs

Legend: OK = code matches docs. **MISMATCH** = flagged. Rule IDs from `01-core-rules.md`; `06`/`07`/`03` are the design docs.

| Mover → against | What the code does | What docs/rules say | Verdict |
|---|---|---|---|
| Player → obstacles | Per-axis continuous sweep vs AABB expanded by radius, X then Z; steps ≤0.4 m; ramps by slope-at-target (`sim/world/sweep.ts:130-160`, `rampBlocks`). Fuzz clean. | `R-2.9` amendment (D-90), `R-2.5`, `R-3.10` | OK |
| Player → platforms | Platform sides block (`solidsFor` includes elevation); top supports (`R-2.13`) | `07` §5.1 "blocks sides, top walkable" | OK |
| Player → ramps | Ramp side blocks only if slope at the **target point** is > step above feet (`rampBlocks`); not swept | `07` §4.2 | OK at real speeds (dash ≈ sub-metre per tick); not fuzzed (not verified) |
| Player → map bounds | Clamp `[min+r, max-r]` | `R-2.4` | OK |
| Player → enemies | Not blocked (overlap allowed) | `06` §4.4 says enemies not blocked by player; `R-2.8` mask says player tests `WORLD\|ENEMY` | Doc-internal inconsistency (`R-2.8` vs `06` §4.4); code follows `06` |
| Enemy → obstacles | Slide (X then Z sweep) + forward probe + steer (`enemy-movement-system.ts:553-570`, `slide.ts:42-71`) against `enemySolidsFor` | D-451, `06` §4.4, `R-3.10` | OK **from a legal start**; **MISMATCH** when overlapping: `06` §4.4 / `R-3.10` require penetration correction; `sweep.ts:152-153` ignores overlapped boxes (mechanism 1) |
| Enemy → platforms/ramps | Never blocked (D-451); y never changes | `07` §4.4 "capsule rides the surface top" via `sampleGroundHeight`; `07` §5.1 "platform blocks sides" | **MISMATCH** with `07` §4.4 text (rides top) — only the "never blocks" half is implemented (mechanism 2) |
| Enemy → map bounds | Clamp after slide (`slide.ts:63-64`) | `R-2.4` | OK. But director spawns use stub bounds ±70 (`spawn-system.ts:115`), so in the 90 m boss arenas the ring can place outside `bounds` (seen: (-60.5, 3.6) at tick 1, Rootheart & Cinder Throne seed 999) and the first slide snaps it to the wall |
| Enemy → player | No blocking; separation only vs enemies | `06` §4.4, `R-3.10` | OK |
| Enemy → enemy | Separation force, no hard collision (`steering.ts` `SEPARATION_*`) | `06` §4.1, `R-11.8` | OK |
| Enemy → projectiles (hit by) | Spatial-hash probe, sphere vs capsule | `R-5.11` | OK |
| Enemy spawn → solids/bounds | Ring point vs `ARENA_SURFACE` (empty obstacles, ±70) | `R-11.15`, `R-18.3` "never spawned inside geometry"; `06` §4.6 "ring/anchor placement so enemies never start behind walls" | **MISMATCH** (mechanism 1). The stub's own header calls this "safe by design" assuming failure ⇒ skip; with no obstacles nothing ever fails |
| Stuck-release → solids | Real region surface (`stuckSurfaceFor`) + capsule-overlap rejection | `06` §4.5, `R-18.3` | OK (note: it is the **only** placement path that uses the real surface) |
| Boss → obstacles/platforms | Feelers + sweep vs `solidsFor` = platforms **and** obstacles; ramps skipped (`slide.ts:149`, `boss-system.ts:563`) | D-504, `R-12.15` | OK vs D-504. Differs from enemies (platform sides block a boss, not a crawler) — decide if intended |
| Boss → map bounds | Clamp in the shared slide | `R-2.4` | OK |
| Boss spawn | Anchor fallback, no ring | `R-11.15`, `boss-materialisation.ts:60` | OK |
| Boss → knockback | Immune | `R-12.10` | OK |
| Projectile → obstacles/walls | **None** (`worldHit: false`) | `R-5.11`, `03` §437/§460, `07` §5.5 (despawn on `blocksProjectiles` obstacle) | **MISMATCH — breaks a binding rule** (mechanism 3) |
| Projectile → map bounds | None; dies on lifetime/range only | `R-5.9`/`R-5.11` (WORLD includes walls, `R-2.4`) | **MISMATCH** (same cause) |
| Projectile → units | Probe sphere vs capsule via hash, once per instance | `R-5.11`, `R-18.1` | OK |
| Projectile step vs wall thickness | n/a (no world test). Authored obstacles are ≥ 2 m thick, so a future swept test is not tunnelling-limited unless a projectile exceeds ≈1 m/tick (60 m/s) | `R-5.11` | n/a |
| LoS (player auto-target) | `segmentBlocked` vs `solidsFor` at capsule-centre height (`targeting-system.ts:150`) — **platforms block LoS** | `07` §5.4: platforms do **not** block LoS; flags `blocksLineOfSight` per obstacle | **MISMATCH**: sim reads raw geometry, not the flags (the doc admits it is "thinner than this rule") |
| LoS (enemy attacks) | `hasLineOfSight = true` always (`enemy-movement-system.ts:335`); attacks are range-only | `R-11.7` "detection ignores LoS" | OK for detection; attacks through a wall are limited by melee range vs ≥2 m-thick blockers (not probed) |
| Pickups/orbs → obstacles | Magnet moves straight to the player ignoring solids (`xp-orb.ts:153`); Shy-Gems flee does respect solids (`:207`) | `R-9.4` (silent), `R-1.19` (solids respected) | OK per rules; orbs visibly fly through walls (cosmetic) |
| Pickups → bounds | Spawn at kill point (already clamped) | `R-2.4` | OK |
| Orbs vs platforms | `solidsFor` incl. platforms in the flee test | `R-1.19` says "obstacles" | minor: a platform blocks a fleeing orb |
| Props (render) → sim | None | `07` §5.6, `R-27.8` | by design; see §3 |

## 2. Wall bug — repro

Scratch test: `tests/unit/ai/collision-review.scratch.test.ts` (runs the real `EnemyAISystem` per tick with a straight chaser, as in `tests/unit/ai/enemy-layout-reach.test.ts`). Command:

    pnpm vitest run tests/unit/ai/collision-review.scratch.test.ts   # writes results next to the scratchpad; ~11 s

Results (verbatim summary of the output files):

- **A. Legal start behind every blocker** (every blocker × 4 sides, 3 m clearance, speeds 4 and 8 m/s, 700 ticks; 540 runs): 0 entered an inflated blocker. The sweep is correct.
- **B. Start 0.1 m outside a face (inside the 0.4 m radius margin), player on the far side**: 14/14 (Outer), 26/26 (Deep), 7/7 (Sanctum), 8/8 (Foothills), 8/8 (Caldera), 7/7 (Throne) walked completely through, e.g. `rock_deep_01: start x=-24.10 (face -24) ended x=-12.39, far face -16`. **Centre-start**: same 70/70 walk out the far side.
- **C. Live director, fixture content, 3000 ticks × 8 seeds × 6 regions**: spawn trace (hooked `Transform.place`) attributes every in-blocker placement to `spawn-drain.ts:707` ← `boss-start-system.ts:233`, none to stuck-release. Strictly-inside counts per 8 seeds: Verdant Deep 11 (of 107 spawns), Ashen Foothills 4 (of 116), Verdant Outer 1 (of 123), Caldera/Sanctum/Throne 0 (obstacle footprint is small there). The ones landing in the 0.4 m margin are counted separately (e.g. Deep seed 4: 4 inside inflated, 2 strictly). Rate scales with blocker area; the root-ring walls of Verdant Deep are the worst case, which matches the owner's report. Outside-bounds spawn: 1 case per boss arena (seed 999).
- **D. Platforms**: all 20 flat platforms: enemy inside footprint 210–480 ticks, max y 0.00.
- **Fuzz** (`collision-review3`): 0/2.3 M legal-start steps ended inside, both solid sets.

Caveats: fixture content (`createFixtureSpec`), not the shipped enemy roster — spawn *positions* come from the same placement code, but archetype mix, speeds and counts differ. The wall-crossing mechanism does not depend on archetype. Not checked: the real in-browser look.

## 3. Visual vs sim mismatches

- **Trees/rocks/logs/stumps (Nature Kit)** are 100% render-only and hash-scattered, independent of the region and of authored obstacles: Verdant 56 trees + 26 rocks + 8 logs + 10 stumps + 40 bushes; Ashen 36 dead trees + 20 stumps/logs + 32 rocks. They are scattered over ±110 m (`PROP_CONFIG.spreadM`) while the arena is ±70 (≈40% of positions are inside the 140 m arena) and ±45 for the boss arenas (≈17%), so roughly 40 solid-looking props sit in a main arena. Sizes (glb bounds, ×0.8–1.3 scale): trees 1.5–2.6 m wide × 4.4–6.6 m tall; rocks 1.5–3.4 m; logs 3.2 m — all clearly solid, all walk-through for player, enemies and projectiles. Players will expect collision on trees and big rocks (`rock_tall`, `rock_spire`, `tree_*`, `log`); bushes, grass, flowers, stones, stumps (≤1.3 m, ≤0.72–1.08 m tall) read as scenery.
- **Authored colliders are drawn as plain stone boxes** with no model (`render/world/config.ts:41`, `boxes.ts:103`): `tree_outer_09`, `rock_deep_08`, `ruin_*`, `root_wall_deep_*` are all the same grey cuboid. So the solid things have no tree/rock model and the tree/rock models are not solid. (This is from code; not confirmed with a screenshot.)
- **Platforms/ramps** are drawn as solid boxes (`boxes.ts:97-104`), the player is blocked by them and an enemy walks through them at y=0 (mechanism 2). A ramp is drawn but an enemy never climbs it.
- **Boundary walls**: drawn at `bounds ± 0.5 m` (`colliders.ts:BOUNDARY_WALL_THICKNESS_M`), sim clamps units to `bounds - r`; consistent. Projectiles pass through them (mechanism 3).
- Collider not drawn: none found (render draws the whole `buildColliderSet`).

## 4. Proposed fixes (coordinator decides; none implemented)

Cost key: **hash** = moves the golden hash → fixtures re-recorded on linux/amd64 via docker `node:26.13.0-slim` + `pnpm@10.33.0` (`golden.bin`, `rich.bin`, M2 lab). **perf** = against `13`'s per-tick budget (D-451 measured p50 ≈ +0.15 ms for the solid scan; `PERF_SIM_BUDGET_MS` 5.45 ms).

**F1 — Real placement surface for director spawns (fixes mechanism 1 at the source).** Replace `ARENA_SURFACE` with the region's surface: `stuckSurfaceFor(region)` already builds exactly this (bounds, tall obstacle boxes, anchors). Inflate each box by the largest enemy capsule radius (0.55 m, `archetype-stats.ts`) before the point test so a legal point is also a legal capsule position. One caller to change (`spawn-system.ts:139` → set `worldView.surface` per tick from the region, like `regionWeightColumn`), `placement.ts` unchanged. *Hash:* yes (rejections consume RNG draws; real anchors make the fallback live; boss arenas stop spawning outside bounds). *Perf:* negligible (≤ `SPAWN_PLACEMENT_MAX_TRIES` × ≤26 boxes per spawn, not per tick). Existing tests that pin the empty surface (`tests/unit/spawn/budget-wiring.test.ts:449` comment) need updating. **Smallest reversible: this one.**

**F2 — Penetration correction in the shared slide (defence in depth).** In `slideXZ`, if the start is inside a box's expanded footprint, push out along the axis of least penetration before sweeping (what `06` §4.4 / `R-3.10` already prescribe); alternatively make `sweepAxis` clip against a box the mover is inside. Covers every other way an enemy can end up inside (future spawners, round effects `spawn-fleeing-enemy.ts:113` which also calls `placeSpawn` with the surface it is given, summons, boss adds). *Hash:* yes only if some run has an overlapped enemy today (it does: the live-spawn runs above), so treat as yes. *Perf:* one extra compare per box inside the loop that already runs, no new loop. Needs a `sweep.ts` unit test: start inside a box → ends outside after one tick, plus the legal-start fuzz kept as a regression.

**F3 — Enemies ride platforms (fixes mechanism 2).** Options, cheapest first:
 a. *Render-only:* lift the enemy instance y by `sampleGroundHeight(region, x, z)` in the snapshot→render bridge. No sim change, no hash move, perf ≈ 250 enemies × ≤8 boxes per frame. Sim y stays 0 (projectile/LoS heights unchanged).
 b. *Sim:* write `y = sampleGroundHeight` in `enemy-movement-system.ts` next to `moveTo` (matches `07` §4.4 text). *Hash:* depends on whether `Transform.y` is folded (`transform-store.ts` header says "Folded (02 §7.4.1)"), assume yes. *Perf:* same O(boxes) per enemy per tick; budget impact small, measure with `tools/perf-sim.mjs`.
 c. *Not recommended:* let platform sides block enemies — D-451 records it broke the no-cheese rule (chasers stopped 5–7 m short).
 Recommend (a) now, (b) when ramps/height should matter for gameplay (melee reach, projectile height).

**F4 — Projectile world hit (fixes mechanism 3, a binding-rule breach).** Build the `StaticSet` per region (already implemented and unused: `sim/world/static.ts`, `queryStatic(..., "blocksProjectiles")`) and set `worldHit` from it per projectile each tick (probe sphere `PROJECTILE_PROBE_RADIUS_M` vs obstacle AABB, per `07` §5.5); bounds hit = outside `bounds`. *Hash:* yes (projectile life and hits change). *Perf:* one 4 m-cell lookup per live projectile per tick (cap `MAX_PROJECTILES_ALIVE`), allocation-free by design; measure. *Gameplay:* player shots stop at rocks/trees/walls, enemy spitter shots too; confirm this is what the owner wants before landing, as it changes build balance. Smallest reversible: bounds-only hit first (projectiles stop at arena edge), obstacles second.

**F5 — Props (mechanism 4), design call for the owner.**
 a. *Render-only, recommended:* draw solid-kind Nature models (trees, tall/large rocks, logs) **on the authored obstacle footprints** (obstacle box → model scaled to fit, box hidden) and keep hash scatter only for ground cover and bushes/stones/stumps, plus out-of-arena scatter for horizon. No sim change, no hash move; the authored `tree_*`/`rock_*`/`ruin_*` colliders already exist (Verdant: 14/26/8 blockers; Ashen: 8–12). Needs a model→obstacle mapping in `content/maps` (e.g. an optional `model` id on `ObstacleDef`) and a visual check.
 b. *Make scatter solid:* the hash placement lives in render (`placeProps`), so sim cannot see it. It would need authored positions in `content/maps/**` (~40 in-arena solids per main arena, 17 in boss arenas) and render reading them. Cost: hash yes; the enemy solid set grows from 14–26 to ~55–65 boxes, `sweepAxis`/`probeBlocked` scan linearly (`sweep.ts:130`), so per-enemy per-tick cost roughly ×2.5 — re-measure against D-451's +0.15 ms, or use the unused static grid. Also more spawn rejections (F1) and more boss feeler pressure (D-504).
 c. *Do nothing / make props visibly non-solid* (lower, no-collider scenery only). Not recommended for trees.

**Suggested order:** F1 + F2 together (one amd64 re-record), F4 behind an owner check, F3a and F5a as render-only changes that need no re-record.

## Not verified / limits
- No browser/screenshot check of any visual claim (props vs boxes, enemy-in-platform look). Everything visual is from reading render code.
- Fixture content, darwin/arm64; no linux/amd64 run; no perf measurement of any proposed fix.
- Player ramps/dash not fuzzed; summons and creature movers not traced (`summon-store`/`creatures` have no movement writers matching `moveTo`/`setXZ` in `src/sim`, so they appear stationary or follow elsewhere — not confirmed).
- `Transform.y` hashing assumed from a header comment, not checked.
- Per AGENTS.md §6 I did not run typecheck/lint/determinism suites: only scratch probes were added (untracked) and no source file was changed.

---

# Addendum — owner rulings (big props block; engine spike)

## A. Big props block movement: how the current custom system does it

Rule: trees, large rocks, cliffs block; grass, flowers, small stones, bushes stay decoration.

**The constraint.** Prop positions exist only in render: `placeProps` (`src/render/scene/props.ts`) turns `(kindIndex, instance i)` into x,z by `hash01` over a ±110 m square (`PROP_CONFIG.spreadM`), rejecting a 6 m clear radius round the origin (8 tries), plus yaw and scale. `sim` cannot import `render` (AGENTS.md §3), and the hash is region-independent. So colliders must be sourced from a placement function that both sides share.

**Design (smallest reversible):**
1. Move the placement function (and `hash01`) down to a layer both can import (`content/maps`, or `core` for the hash). Render keeps calling it; sim calls it at region load. One owner, so drawn and solid props cannot drift (same trick as `buildColliderSet`, `07` §3.2).
2. Add a small data table in `content` listing the **solid kinds** per map with a collider footprint each: Verdant `tree_round/oak/tall/pine` (56 instances), `rock_large`, `rock_tall` (26), optionally `log` (8); Ashen `dead_oak/thin/round` (36), `rock_tall/large/spire` (32). Footprint is the trunk/base, not the canopy (glb bounds are 1.5–2.6 m wide for trees, 1.5–3.4 m for rocks), so e.g. a tree gets a ~0.6–0.8 m half-square, a rock about 0.45× its width, times the instance scale 0.8–1.3. Axis-aligned boxes (yaw ignored, `R-2.7` AABB-only); height = model height × scale so `R-2.5` step logic and the `blocksProjectiles`/LoS flags work unchanged.
3. At region load, for each solid instance whose centre lies inside `bounds` (≈40% of 82 Verdant big props ≈ 33 per main arena, Ashen ≈ 27; boss arenas ≈17% ≈ 14 / 12), append an `ObstacleDef` (`blocksMovement/LoS/projectiles = true`) to the region's obstacle list, **after dropping any instance that overlaps** an authored obstacle/platform/hazard, the player start, a spawn anchor or the portal anchor (`R-13.4` clearance). The same filter must run in render so a dropped prop is also not drawn (otherwise a visible prop has no collider).
4. Everything downstream already consumes obstacles: `enemySolidsFor`, `solidsFor` (player, boss), the spawn surface (once F1 lands), LoS, orb flee. No new system.

**Cost.**
- **Hash: moves** (new solids change enemy paths, spawn rejections consume RNG draws, boss feelers). Re-record `golden.bin`, `rich.bin`, M2 lab on linux/amd64 (docker `node:26.13.0-slim`, `pnpm@10.33.0`), together with F1/F2 so it is one re-record.
- **Perf:** enemy solid set grows from 14–26 to roughly 45–60 boxes. `sweepAxis`, `probeBlocked` and `segmentBlocked` scan linearly (`sweep.ts:130`), so per-enemy per-tick cost is roughly ×2–2.5 on the part D-451 measured at +0.15 ms p50 (budget `PERF_SIM_BUDGET_MS` 5.45 ms); re-measure with `tools/perf-sim.mjs`. If it bites, use the already-built, currently unused static grid (`sim/world/static.ts`) to narrow the candidate boxes. Boss feelers (5 rays/tick) and the player are single movers, negligible.
- **Gameplay risks:** hash-scattered blockers can wall off a pocket or anchor (the ring, `06` §4.5 unstick and D-504 cover mild cases; add a test that every spawn anchor still reaches `playerStart` using the existing `enemy-layout-reach` harness); chokepoints change difficulty, so an owner playtest is needed.
- **Tests:** a test that each solid prop kind produces colliders, that drawn set == collider set, and the legal-start fuzz (`collision-review3`) over the enlarged set.
- **Content-ID:** colliders sourced from the placement are generated, not authored; they need stable ids (e.g. `prop_<kind>_<i>`) for the `07` §3.2 drift check.

Alternative if the owner prefers authoring: author a fixed list of tree/rock positions per region in `content/maps/**` and make render place models from that list (replacing hash scatter for solid kinds). More deterministic and per-region tunable, more content work, same hash/perf cost. F5a (draw models on the ~14–26 existing authored obstacles) is the cheap partial step: it gives the existing blockers tree/rock looks but adds no new solids.

## B. Split for the physics-engine spike

Caveat: with Rapier adopted, `R-2.9`'s original text and `R-16.5/R-16.6`'s engine clauses become live again (D-90 amendment says they are conditional); cross-platform determinism of the WASM build would need its own proof. Static colliders as AABBs (all of the above) map one-to-one onto Rapier cuboids, so data work survives an engine.

**(a) Land now, whatever the engine decides** (engine-agnostic: placement, data, render, tests):
- **F1** — real spawn surface for the director (spawn legality is gameplay placement, not physics; an engine would not fix it either, a spawn inside a collider is still wrong). Needed for the wall bug.
- Prop placement moved to a shared layer + solid-kind table + footprint colliders (§A). Output is AABBs, usable by either engine.
- **F5a** (draw models on authored obstacles) and **F3a** (render-only enemy y lift), both render-only, no re-record; F3a is a stopgap if the engine later owns y.
- Invariant tests that outlive any engine: legal-start fuzz over every region, "no director spawn within a capsule of a solid", "drawn collider set == sim collider set", "every anchor reaches `playerStart`".
- Cheap partial: **F4 bounds-only** projectile despawn (outside `bounds`); trivial, engine-independent.

**(b) Work the engine would replace** (don't invest more if the spike is a go):
- **F2** penetration correction in `slideXZ` (engine depenetration does this).
- **F4 obstacle half** (projectile world hit via `StaticSet`/`queryStatic`): replaced by a shape cast/sensor.
- **F3b** sim-side `sampleGroundHeight` for enemies: replaced by ground contact/raycast.
- The custom sweep/slide/probe stack: `sim/world/sweep.ts`, `slide.ts` (`slideXZ`, `probeBlocked`, `segmentBlocked`), `rampBlocks`, boss feelers (D-504, `boss-movement.ts`), orb flee test, targeting LoS. All are currently correct from a legal start (fuzz), so they are not urgent to rewrite for correctness, only for the engine's sake.
- The enemy-solid-set perf concern in §A (the engine's broad phase would replace the linear scan).

**Recommended (a) order:** F1 → prop placement/colliders → one amd64 re-record; F3a/F5a/bounds-only F4 alongside with no re-record. Hold F2 and obstacle-F4 until the engine decision.

---

# Shareable repro: `tests/headless/collision-repro.test.ts`

Scenarios are data (seed, region id, solid id, from/to positions, radius, speed). One adapter pair (`driveEnemy`, `driveProjectile`) is the only code that touches the current sim; a different physics backend replaces those and keeps the scenarios. Assertion: the body's trace never gets inside solid X (grown by its radius), or, for straight flights, past its far face. Run: `pnpm vitest run tests/headless/collision-repro.test.ts` (about 4 s).

Result today: 9 pass, 27 `it.fails` (each confirmed, with `.fails` removed, to fail on the stated assertion, not on an error).
- Pass today: `LEGAL_START` ×6 regions (enemy 3 m clear of every blocker never enters it, 8 m/s), and `DIRECTOR_SPAWN` ×3 regions with little blocker area (Sanctum, Caldera, Throne).
- `it.fails`, SPAWN_MARGIN ×6: enemy 0.1 m outside a face gets its centre into the solid by tick 7.
- `it.fails`, SPAWN_CENTRE ×6: enemy placed inside a solid is still inside at tick 31.
- `it.fails`, PLATFORM ×6: enemy walks through every raised platform at y=0 (tick 51).
- `it.fails`, PROJECTILE ×6: a 30 m/s player shot passes through every blocker (tick 6).
- `it.fails`, DIRECTOR_SPAWN ×3 (Verdant Outer, Verdant Deep, Ashen Foothills; seeds 3, 4, 999): the live director spawns an enemy within its radius of a solid.
When a fix lands, the matching `.fails` starts failing: drop it.

## 1a. Collision pairs on the engine backend (D-528)

The static world of `sim/physics` answers each pair below behind the enemy-move seam; the stock system is unchanged and is still what a run uses. "Engine" is what the repro suite asserts with the backend installed (`tests/headless/collision-repro.test.ts`, 36 scenarios on each backend; the engine run passes all 36, the custom run has 18 expected failures: SPAWN_MARGIN, SPAWN_CENTRE and PLATFORM in six regions each).

| Pair | Stock system | Engine backend | Evidence |
|---|---|---|---|
| Enemy -> obstacles, legal start | slides, OK | slides, OK | LEGAL_START passes on both |
| Enemy -> obstacle it already overlaps (spawn within a capsule radius, or inside) | walks through (no penetration correction) | pushed out along the contact normal, then slides | SPAWN_MARGIN, SPAWN_CENTRE: engine passes; `physics-static-world.test.ts` starts a capsule inside the largest rock |
| Enemy -> platforms | never blocks (D-451), y stays 0 | platform sides block (ramps are not colliders) | PLATFORM: engine passes; owner to confirm whether enemies should be blocked (D-528 item 1) |
| Enemy -> map bounds | clamp after the slide | clamp after the slide, plus four boundary colliders for casts | `physics-static-world.test.ts` (cast stops at the wall) |
| Projectile -> obstacles and walls | custom sphere probe (D-526) | swept sphere cast per step | PROJECTILE passes on both |
| Enemy spawn -> solids | the director places on the region's real surface (D-526) | unchanged; a spawn that lands inside is pushed out on its first move | DIRECTOR_SPAWN passes on both |
| Solid props | obstacles generated from `MAP_PROP_SETS` | the same obstacles as colliders, last in creation order | `physics-static-world.test.ts` (a cast stops at every solid prop) |
| Player, boss, pickups, LoS | custom | not moved to the engine yet | not covered |

## 1b. Collision pairs after enemies and bosses moved to the engine (D-529)

Every run now resolves enemy and boss steps through the engine's static world (the seam is installed by `initPhysics`). What each pair does in a run:

| Pair | Before | Now | Evidence |
|---|---|---|---|
| Enemy -> obstacles and solid props | custom slide; walked through a solid it began inside | engine slide, 1 cm skin, push-out of a capsule that begins inside | repro suite on both backends; meter: 0 of 1.74 M landings inside (stock 7,432, 28 entries from outside); `physics-static-world.test.ts` starts inside every blocker kind in every region |
| Enemy -> step-height obstacle | walked over | walked over (not a collider) | `physics-static-world.test.ts` (collider count) |
| Enemy -> platforms | never blocks (D-451) | never blocks: a platform is in a group an enemy does not see | PLATFORM scenarios stay expected failures on both backends; `physics-static-world.test.ts` (group control) |
| Enemy -> map bounds | clamp after the slide | clamp after the slide (the walls are not in a mover's groups) | repro suite |
| Boss -> obstacles, props, platform sides | per-axis sweep, feelers by sweep | controller slide, feelers by capsule cast | `enemy-layout-reach.test.ts` (both movers); boss run and determinism tests |
| Boss feeler vs the arena edge | the edge alone never blocks | unchanged: the walls are not in a feeler's groups | `physics-static-world.test.ts` |
| Enemy spawn ring point | `sin`/`cos` of a drawn angle | one of 1,024 table directions | `tests/unit/core/unit-circle.test.ts`; `engine-input-math.test.ts` |
| Projectile, player, pickups, LoS | custom | custom (later steps) | not covered |

## 1c. The player (D-530, superseded by D-550)

Superseded: the player's step now goes through the installed mover (`env.region` is set). The engine's broad phase returns the boxes whose bounds meet the step's swept, expanded box; the contact is the stock sweep's per-box clip in double precision (D-550). The character controller is not used, so a capsule still rests exactly at `wall - radius`. The table below is the D-530 state, kept for the record.

| Pair | In a run | On the engine world (tested, not installed) |
|---|---|---|
| Player -> obstacles, solid props, platform sides | stock per-axis sweep (X then Z), contact exactly at `wall - radius` | per-axis engine slide; rests 1 cm short of a wall |
| Player -> ramps | analytic: a ramp side blocks when the slope at the target exceeds a step; support height analytic | unchanged (ramps are not colliders) |
| Player -> platform tops, ground | analytic `sampleSupportHeight` (exact closed forms for `y`) | unchanged |
| Player -> map bounds | clamp after both axes | unchanged |
| Aim yaw -> direction | `sinCosOf` (platform-safe) | the same |

