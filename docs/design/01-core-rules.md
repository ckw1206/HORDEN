# 01 — Core Rules (the HORDEN rulebook)

**Status:** authoritative, complete for MVP.
**Owner layer(s):** L2 `sim` (enforcement), L1 `content` (all values are data), L0 `core` (math/rng/ids/time).
**Depends on:** `DESIGN-CHARTER.md` (binding), `docs/horden_spec_and_development_plan_init.md` v1.1 (intent).
**Rule IDs owned:** all `R-*` in this document. IDs are stable and unique within this document.

Every tunable in the game exists here as a named constant with a value and a unit. Balance work means editing this document and the `src/content/` data files, never editing system code. Constants are `UPPER_SNAKE_CASE`. Rules are `R-<section>.<n>`.

Anything marked `[DEFAULT]` is a decision this document made where the init brief was silent; the one-line rationale is the minimal-MVP choice. The marker is **operable**: `grep '\[DEFAULT\]' docs/design/01-core-rules.md` locates every such decision, including each item in `## Deferred (needs a decision)` at the bottom, which carries its minimal default inline behind the same marker.

Scope: this rulebook specifies the **MVP** (init brief §20) plus Survival mode. Challenge Mode, co-op, regions beyond the first map, and creatures beyond the MVP three are **out of MVP**; where they appear they carry the smallest possible rule footprint and are explicitly marked.

---

## 1. Run structure and modes

**R-1.1 — Time base.** One simulation tick is exactly `1/60 s`; `TICKS_PER_SECOND = 60`. All durations in this document are authored in seconds and converted to ticks at load with `secondsToTicks(s) = round(s × 60)`. Content data never stores ticks.
_Why: single authoritative conversion point keeps balance numbers readable and replay-stable._

**R-1.2 — Run definition.** A *run* is one session from character confirmation to either run failure or run completion. A run owns exactly one deterministic `runSeed` (uint32) generated from the session RNG at run start.

**R-1.3 — Modes.** The MVP ships two modes:
`RUN_MODE_CLASSIC` and `RUN_MODE_SURVIVAL`. `RUN_MODE_CHALLENGE` and co-op are declared out of MVP; no rules in this document may require them.
**Amendment (`DECISIONS.md` D-452): Challenge ships as an optional modifier layer, not a third mode.** The run modes stay the two above. A run may also carry one *challenge*, a named set of modifiers laid over a Classic or a Survival run (R-1.17–R-1.19). Co-op stays out of MVP.

**R-1.4 — Classic mode skeleton.** A Classic run is `REGION_COUNT_CLASSIC = 3` connected regions played in order within a single map (init brief §11.2 MVP: one polished map, three connected encounter regions).

**R-1.5 — Region kinds.** Region 1 is a **wave region**. Region 2 is a **wave region with a Guardian gate**. Region 3 is the **final-boss region**. Region index is 1-based.

**Amendment (`DECISIONS.md` D-569): the spawn director runs in every Classic region.** Region-scoped state resets at each region transition (R-13.5), and the spawn director's wave clock (R-1.6, R-11.17) is region-scoped: it restarts at wave 1 when region 2 and when region 3 is entered. The final-boss region therefore also runs the director's `WAVES_PER_WAVE_REGION` timed waves of trash (R-11.13) beside the final boss, though its stage machine has no waves of its own (R-1.8, R-13.6).

**R-1.6 — Waves per region.** A wave region consists of `WAVES_PER_WAVE_REGION = 5` sequential waves. Each wave has `WAVE_DURATION_S = 30` seconds during which the spawn system (R-11.13) spends the wave's spawn budget. A wave completes when its duration elapses; the region completes when all waves complete.

**Amendment (`DECISIONS.md` D-569): two wave clocks.** The stage machine counts a wave region's waves (its `WAVE_ACTIVE` and `WAVE_COMPLETE` states; R-11.22 and R-19.1 read them); the spawn director keeps its own clock of the same waves, durations and pauses, which throttles the spawn rate (R-11.17). Both start on entry to a region (R-13.5). In region 3 only the director's clock runs: five waves with their pauses, after which the director's rate is 0 for the rest of the region.

**R-1.7 — Elite wave rule.** The final wave of each wave region (`waveIndex == 5`) is an **elite wave**: its spawn budget is multiplied by `ELITE_WAVE_BUDGET_MULT = 1.5` and `ELITE_WAVE_GUARANTEED_ELITES = 1` elite is force-spawned at wave start (R-11.18).

**Amendment (`DECISIONS.md` D-569):** the elite wave is the director's fifth wave, so it applies in region 3 as well: there the fifth wave's rate is multiplied by `ELITE_WAVE_BUDGET_MULT` and `ELITE_WAVE_GUARANTEED_ELITES` elite is force-spawned at its start. A guaranteed elite still pending at a region transition is dropped with the rest of the old region's wave state (R-13.5).

**R-1.8 — Boss gate.** A gate is a single-entity encounter that must be defeated to open the region portal.
- Region 1 gate: none (region ends on wave completion).
- Region 2 gate: the **regional Guardian** `guardian_rootbeast` (R-12, R-13).
- Region 3 gate: the **final boss** `finalboss_rootheart` (R-12, R-13). Defeating it completes the run.

**R-1.9 — Portal.** On a region's gate clear (or wave-region completion for region 1), a portal spawns at the region's `portalAnchor` (R-13.4). A portal is activated by the player walking into it: being within `PORTAL_ACTIVATION_RADIUS_M = 3.0` m of its centre for `PORTAL_CHARGE_TIME_S = 0.8` s continuously (charge resets to zero if the player leaves the radius). The player need not stop; the HUD prompt reads "走進傳送門" and the portal's ring fills over the charge (D-650). The charge latches: once it completes the portal holds for `PORTAL_HOLD_TIME_S = 4.0` s, wherever the player stands, and the ring keeps filling; the vacuumed loot (R-23.30) flies to the player during the hold (D-651). On activation, at the end of the hold, the run transitions to `REGION_TRANSITION` and the next region loads.

**R-1.10 — Between-region reward.** On each portal entry the player is granted a **region clear reward**: a level-up choice (R-9.8) is forced, and `ESSENCE_REGION_CLEAR = 20` Essence is banked (R-15.3). Regions 2 and 3 additionally apply their difficulty step (R-13.6). The region clear reward is granted once per portal entry, so a Classic run grants it exactly twice (region 1 to region 2, and region 2 to region 3); the third region is the final-boss region and is rewarded by the run-completion reward (R-15.3), not by a third region-clear award.

**R-1.11 — Classic run end conditions.** A Classic run ends (state `RUN_RESULTS`) when any of:
(a) the final boss dies → **victory**;
(b) the player dies → **failure**;
(c) the player confirms "Exit run" from the pause menu → **abandoned** (counts as a failure for statistics, R-15.1).
There is no timer-based end in Classic.

**R-1.12 — Survival mode rules.** `RUN_MODE_SURVIVAL` is endless on a single arena (region 1's, `region_verdant_outer`; `07` §10.6). It has no regions and no portals. Rules:
- Difficulty scalar `D(t)` (R-11.5) ramps with elapsed run time without a region term.
- An **elite wave** spawns every `SURVIVAL_ELITE_PERIOD_S = 60` s, adding `SURVIVAL_ELITE_BUDGET_MULT = 2.0` × the current spawn rate for `SURVIVAL_ELITE_WINDOW_S = 10` s.
- A **periodic boss** spawns every `SURVIVAL_BOSS_PERIOD_S = 180` s. The boss is drawn in cycle order from `[guardian_rootbeast, finalboss_rootheart]`; its HP and damage are scaled by `D(t)` (R-12.11). Bosses do not award region Essence.
- The run ends only on player death or manual exit. There is no victory state; results are scored by R-1.13.

**R-1.13 — Survival scoreboard.** Survival run score is computed at results:
`score = floor(SURVIVAL_SCORE_PER_SECOND × survivalSeconds) + killScore + bossScore`
where `SURVIVAL_SCORE_PER_SECOND = 10`, `killScore = Σ enemyTierScore` (R-15.2) over all kills, and `bossScore = 1000 × bossesDefeated`. The score feeds the Essence award (R-15.6) and the persisted best-score statistic.

**R-1.14 — Run session lifecycle.** The run session is a finite-state machine. States and legal transitions:

| State | Meaning | Legal exits |
|---|---|---|
| `BOOTSTRAP` | load content, build world, place player | → `RUN_ACTIVE` on first tick |
| `RUN_ACTIVE` | normal gameplay update | → `LEVEL_UP`, `PAUSED`, `BOSS_INTRO`, `REGION_TRANSITION`, `RUN_RESULTS` |
| `LEVEL_UP` | choice overlay open (R-9.8, or a round-end choice, R-19.9) | → `RUN_ACTIVE` on selection |
| `PAUSED` | pause menu open | → `RUN_ACTIVE`, `RUN_RESULTS` |
| `BOSS_INTRO` | boss entrance framing (R-12.9) | → `RUN_ACTIVE` on intro end |
| `REGION_TRANSITION` | portal load, region swap | → `RUN_ACTIVE`, `RUN_RESULTS` |
| `RUN_RESULTS` | results screen | → `BOOTSTRAP` (new run) or back to hub |

Transitions are the only way state changes; each state's tick behavior is exactly as defined in R-14.

**R-1.15 — Run timer.** Elapsed gameplay time `runTimeS` accumulates only while the session is `RUN_ACTIVE` or `BOSS_INTRO` (R-14.3). It is the time basis for all spawn scaling (R-11.5) and for survival score.

**R-1.16 — Minimum run duration guard.** A run may not enter `RUN_RESULTS` during `BOOTSTRAP` or before `MIN_RUN_TICKS = 60` ticks have elapsed; a death in that window is still processed normally on the following tick.

**R-1.17 — Challenge layer.** *(owner-to-confirm: the shape is the owner's approved option, D-452; the values in R-1.18 and R-1.19 are proposals.)* A run may carry one optional `challengeId` (`RunSetup`, `RunConfig`), naming a `ChallengeDef` in `content/challenges`. A challenge lists one or more registered modifiers. A modifier sets one or more of seven effect fields, each with a neutral value: `healingMult` (1), `playerMaxHealthMult` (1), `enemyRenderScale` (1), `orbFleeSpeedMps` (0), `orbFleeRadiusMult` (0), `enemyDamageMult` (1) and `spawnRateMult` (1) (the last two, R-1.20, `DECISIONS.md` D-584). The challenge's modifiers fold, in listed order, into one record that is frozen at run start and never written: the multipliers multiply, and the two flee fields take the largest value. With no `challengeId` every field is neutral and the run is exactly the run it was before this rule. The challenge does not change the mode, its stage graph or its scoring; it changes rewards only as R-1.21 states. The record's sim fields (all but `enemyRenderScale`, in the order `healingMult`, `playerMaxHealthMult`, `orbFleeSpeedMps`, `orbFleeRadiusMult`, `enemyDamageMult`, `spawnRateMult`) are a hashed run constant (R-16.5), folded only when a challenge is present, so a run with no challenge keeps its hash. The catalogue is validated at load: an unknown or repeated modifier, an empty list, a duplicate id, a modifier with no effect or a negative value fails, naming the file, the field and the rule.

**R-1.18 — Challenge modifier values.** *(owner-to-confirm)* `no_healing` sets `healingMult = NO_HEALING_MULT = 0`, which multiplies the healing-effectiveness term of every player heal (R-7.10). `glass_jaw` sets `playerMaxHealthMult = GLASS_JAW_MAX_HEALTH_MULT = 0.5`, which joins R-7.1's last factor: `maxHealth = (base × (1 + ΣmaxHealthPct) + ΣmaxHealthFlat) × k`. `puffed_up` sets `enemyRenderScale = PUFFED_UP_RENDER_SCALE = 1.6`, which multiplies the drawn size of every non-boss enemy and nothing else: hit areas, collision and every sim value are unchanged. Shipped challenges: `iron_diet` = `glass_jaw` + `no_healing` (init brief §8.3 "limited health", "no healing"); `carnival` = `puffed_up` + `shy_gems` (the light-hearted set).

**R-1.19 — Shy Gems.** *(owner-to-confirm)* `shy_gems` sets `orbFleeSpeedMps = SHY_GEMS_FLEE_SPEED_MPS = 4.0` and `orbFleeRadiusMult = SHY_GEMS_FLEE_RADIUS_MULT = 2.0`. While the flee speed is above 0, each tick every orb, XP orbs and heal globes alike (R-9.3), is first tested for collection (R-9.2). If it is not collected and lies within `pickupRadius × orbFleeRadiusMult` of the player, it moves `orbFleeSpeedMps × dt` straight away from the player on the XZ plane. The move is clamped to the region's bounds less `ORB_RADIUS_M` (R-2.4), and a move whose segment would cross one of the region's obstacles (R-2.2) is not taken, so the orb stays where it was. The magnet (R-9.4) does not act. Validation requires `0 < orbFleeSpeedMps < PLAYER_MAX_SPEED_MPS` (R-3.1) and `orbFleeRadiusMult > 1`. An orb therefore never leaves the arena, never enters an obstacle, and is outrun in the open; one pinned against the arena wall or an obstacle stops, so the player can walk up to it.

**R-1.20 — Brutal, Swarm and Gauntlet.** *(owner-to-confirm, `DECISIONS.md` D-584)* `brutal` sets `enemyDamageMult = BRUTAL_ENEMY_DAMAGE_MULT = 1.75` (`DECISIONS.md` D-598). It is one more factor in R-6.13's `5b`: `D5b = D5c × M × enemyDamageMult` for every instance whose defender is the player and that has an attacker (an enemy, an elite, a boss, or a hazard an enemy owns); an instance with no attacker (a status tick, R-8.5; a round event, R-19.7) keeps `D5b = D5c × M`, as does every instance aimed at anything but the player. A friendly instance never reaches `5b` (R-6.11). `swarm` sets `spawnRateMult = SWARM_SPAWN_MULT = 1.5`, one more factor in R-11.17's effective rate: `spawnBudgetRate(t) × waveSpawnMult × eventSpawnMult × spawnRateMult`. Nothing else changes: the caps (R-11.14) and the backlog clamp (R-11.13) hold, and R-11.24's round-start burst, R-1.7's guaranteed elites and R-1.12's Survival elite window are untouched. Load-time validation requires a set `enemyDamageMult` or `spawnRateMult` to be a finite number > 0, since 0 would leave the player unhurtable or spawn nothing; a failure names the file, the field and R-1.20. Shipped challenges: `brutal` = `brutal`; `swarm` = `swarm`; `gauntlet` = `brutal` + `swarm`, so it folds to `enemyDamageMult = 1.75` and `spawnRateMult = 1.5`.

**R-1.21 — Challenge rewards.** *(owner-to-confirm, `DECISIONS.md` D-585)* A `ChallengeDef` may carry two reward fields of its own, not of its modifiers: `rewardMult` (omitted means 1) and `victorySigils` (omitted means 0). They are copied into the frozen record and appended, in that order, to its hashed vector after the six fields of R-1.17. Shipped values: `brutal` `rewardMult = BRUTAL_REWARD_MULT = 1.5`; `swarm` `rewardMult = SWARM_REWARD_MULT = 1.5`; `gauntlet` `rewardMult = GAUNTLET_REWARD_MULT = 2` and `victorySigils = GAUNTLET_VICTORY_SIGILS = 1`; `iron_diet` and `carnival` keep 1 and 0. Because the fields are the challenge's own, Gauntlet pays exactly 2, not the product of its modifiers. Load-time validation requires a present `rewardMult` to be a finite number > 0 and a present `victorySigils` to be a whole number ≥ 0; a failure names the file, the field and R-1.21. In both modes, every Essence award and every gold drop is multiplied by `rewardMult`, each award on its own. Essence is not rounded: an award pays `award × rewardMult`, a fraction included, as in-run Essence already may (R-9.6's cap conversion). Gold is paid in whole units with a per-run carry: the run holds `goldRewardRemainder`, 0 at run start and a hashed run field (R-16.5), and each drop pays `floor(amount × rewardMult + goldRewardRemainder)` and keeps the rest as the new remainder, so a run's gold is its drops' sum × `rewardMult` less a fraction under one (two 1-gold drops at 1.5 pay 1, then 2). The multiply sites are three, and each award passes through exactly one: `bankEssence` (`sim/progression/essence-ledger`) for every banked source (R-15.2, R-15.3, R-15.6, R-9.6); `grantKillRewards` (`sim/combat/drops`) for kill and elite Essence (R-9.3), which is written to the total there and attributed to the ledger by the delta, so R-15.4's `Σ ledger = essenceEarned` holds; and `dropGold` (`sim/loot/sources`) for every gold drop, after R-23.18's difficulty multiplier and its floor. With `rewardMult = 1` no award is touched and the carry is neither read nor written. Challenge Essence settles through R-15.4's `settledEssence`, as a plain run's does (`DECISIONS.md` D-586). Materials, gear, Lodestones and Mending Sigil drops (R-23.9, R-23.29, R-23.31) are not multiplied. On a Classic victory, `victorySigils` is added to the run loot ledger's `mendingSigils` after that tick's deaths are settled and the remaining loot is collected (R-15.4, R-14.10) and before the run result is built, so the result and the settle (R-23.14) carry it; a failure or an abandoned run adds none. The ledger is frozen once the run has settled, so nothing is banked after `RunEnded`.

**R-1.21 amendment (`DECISIONS.md` D-696): two fields outside the vector.** A `ChallengeDef` may also carry `hardenedSeals` (omitted means 0, a whole number ≥ 0, R-23.37) and `forcedDifficulty` (R-23.38). Neither is copied into the frozen record or its hashed vector: the seals are paid camp-side at the settle and the difficulty is chosen before the run is built, so adding them changes no existing challenge's hash. Shipped: `gauntlet` `hardenedSeals = GAUNTLET_HARDENED_SEALS = 1`; `proving_grounds` as R-23.38 states.

**R-1.22 — Run-start floor.** *(owner-to-confirm: the values are `08` §13's shipped floor; what is guarded and what is exempt is recorded in `DECISIONS.md` D-602.)* A guarded run start reads the window size in CSS px first and is refused when the window is narrower than `VIEWPORT_FLOOR_W_PX` or shorter than `VIEWPORT_FLOOR_H_PX`; at or above both it proceeds. Two starts are guarded: the hub's Begin run and the results screen's Retry. A refused start builds nothing of a run (no host, no lifecycle, no renderer, no input service) and shows one notice naming the required minimum and the measured window in the player's locale; a newer refusal replaces the standing notice. A refused Begin run leaves the player on Camp; a refused Retry ends the run it would have replaced and returns to Camp. The hub screens stay navigable throughout. Exempt, as tooling, and never refused: a scripted run (the stress scene, `?scene=stress`, D-557), including its Retry, and the dev admin's restart. The window is read at a guarded start only; a window resized below the floor while a run lives stops nothing.

---

## 2. World model and units

**R-2.1 — Units, axes, time.** Per charter §2.1: right-handed, **Y-up**, **1 world unit = 1 metre**, world is XZ-planes with +Y up, angles in radians in code, degrees only in UI text.

**R-2.2 — Arena model.** An arena is an axis-aligned rectangular floor plus explicit obstacle volumes. Fields (`ArenaDef`): `bounds: {minX,maxX,minZ,maxZ}` in metres, `floorY = 0`, `obstacles: ObstacleDef[]`, `hazards: HazardDef[]`, `spawnAnchors: Vec3[]`, `portalAnchor: Vec3`, `playerStart: Vec3`.

**R-2.3 — MVP arena bounds.** All three Classic regions share one arena footprint rebuilt per region with different obstacle sets. `ARENA_EXTENT_MAIN = 240 × 240 m` centred on origin (`minX=-120, maxX=120, minZ=-120, maxZ=120`; 140 × 140 before D-672). The final-boss region uses `ARENA_EXTENT_BOSS = 90 × 90 m`. Survival uses `ARENA_EXTENT_MAIN`.

**R-2.4 — World boundary.** The arena edge is a hard wall `ARENA_WALL_HEIGHT_M = 6.0` m. A unit whose capsule intersects a wall plane has its penetration resolved by pushing it back along the plane normal (R-3.10). No unit may leave `bounds`; positions are clamped to `[minX+r, maxX-r] × [minZ+r, maxZ-r]` where `r` is the unit's collision radius.

**R-2.5 — Elevation model.** Static geometry is either **ground** (`y = 0`), **platform** (flat top at a defined `y ∈ [0, MAX_ELEVATION_M]`), or **blocking obstacle** (no walkable top). `MAX_ELEVATION_M = 8.0`. `MAX_STEP_HEIGHT_M = 0.4` — the player auto-steps obstacles of height ≤ 0.4 m without jumping. Platforms are axis-aligned boxes; a unit is "grounded" when its capsule bottom is within `GROUND_SNAP_TOLERANCE_M = 0.05` m of a surface top and moving downward or stationary.

**R-2.6 — Hazard model (MVP).** `HazardDef { id, kind, aabb, tickDamage, tickIntervalS, element }`. MVP hazard kinds: `lava` (element Fire, `HAZARD_LAVA_TICK_DAMAGE = 8`, `HAZARD_LAVA_TICK_INTERVAL_S = 0.5`) and `spikes` (element Physical, `HAZARD_SPIKE_TICK_DAMAGE = 12`, `HAZARD_SPIKE_TICK_INTERVAL_S = 0.5`). Hazard damage bypasses the crit and additive/multiplicative attacker pools (there is no attacker) and goes straight to defender mitigation (R-6, steps 4–8).

**R-2.7 — Collision volumes.** Gameplay collision uses two primitives only: **vertical capsule** (`radius`, `height`) for every mobile unit, and **AABB** for static geometry, obstacles, portals, and pickups. `PLAYER_CAPSULE_RADIUS_M = 0.4`, `PLAYER_CAPSULE_HEIGHT_M = 1.7`. Enemy capsules are per-archetype (R-11.2). Projectiles use a **sphere** probe of `PROJECTILE_PROBE_RADIUS_M = 0.15` (R-5.11).

**R-2.8 — Collision layers.** Layer bitmask: `LAYER_WORLD=1`, `LAYER_PLAYER=2`, `LAYER_ENEMY=4`, `LAYER_PROJECTILE_PLAYER=8`, `LAYER_PROJECTILE_ENEMY=16`, `LAYER_PICKUP=32`, `LAYER_TRIGGER=64`. Movement collisions test `(LAYER_WORLD | LAYER_ENEMY)` for the player and `(LAYER_WORLD | LAYER_PLAYER | LAYER_ENEMY)` for enemies. Projectile hits test only their target-faction layer plus `LAYER_WORLD`.

**R-2.9 — Physics authority.** Rapier owns the player capsule, the static environment, platforms, and ground detection. Every other entity (enemies, projectiles, pickups, effects) uses the custom collision system (charter §2.5, init brief §15). Rapier's timestep is driven by the sim fixed step, never by the render loop.
**Amendment (`DECISIONS.md` D-90): Rapier is not adopted, and the first and third sentences above are superseded.** The player capsule, the static environment, platforms and ground detection are resolved by `sim` code, a custom kinematic controller, against the AABB collider set of R-2.7 (`07` §3.2). The controller advances the player one axis at a time in a fixed order (X, then Z, then Y). Each axis is a **continuous sweep**: the displacement for the tick is clipped at the first collider face it reaches, so no displacement, however large (a dash, R-3.8), can pass through a collider thinner than that displacement. The horizontal cross-section is tested as the capsule radius (R-2.7) against each AABB expanded by that radius, using `+ - * / sqrt` and comparisons only (R-16.6), and collider candidates are visited in ascending index order (R-2.11). The response is R-3.10's slide. Every other entity keeps the custom collision system, as before. The R-16.5 "Physics artifact constraint" and R-16.6's "Rapier is in scope" clause are conditional on a physics engine being adopted; while none is, they have no subject and add no dependency, artifact or pin.
**Amendment (`DECISIONS.md` D-527): Rapier is adopted, migrating in phases (`docs/design/research/physics-engine-spike.md` §7), and D-90's amendment above is superseded phase by phase.** The engine is `@dimforge/rapier3d-deterministic-compat` 0.21.0 (R-16.5's physics artifact constraint). Phase 1 only pins it and proves cross-platform determinism; until a later phase lands, the custom controller and collision system described in D-90's amendment remain the authority for every entity, the engine is not in the tick, and no hash changes. Each later phase amends the rule it moves (R-2.7, R-2.10, R-5.11, R-11.2, R-11.15) when it lands. Rapier's timestep, when it is used, is the sim fixed step, never the render loop.
**Amendment (`DECISIONS.md` D-528): the engine's static world exists behind a seam.** `sim/physics` builds a static world from the region's solids (platforms, obstacles with the generated solid-prop obstacles, the four boundary walls) and answers capsule slides and sphere casts; `sim/world/move-backend.ts` is the seam. No entity uses it in a run yet: the player, enemies, bosses, projectiles and pickups still move on the custom system of D-90's amendment, so this changes no hash. A later step moves each entity and amends R-2.7, R-2.10, R-5.11, R-11.2 and R-11.15 as it does.
**Amendment (`DECISIONS.md` D-529): enemies and bosses resolve in the engine's static world, in every run.** The enemy movement system and the boss movement code resolve each step and each feeler through the engine mover that `initPhysics` installs behind the seam; the player, projectiles and pickups still use the custom system. Collision groups decide what each mover sees: an enemy sees obstacles and solid props, a boss also sees platform sides, a projectile's cast sees everything including the arena walls. A step-height obstacle is walked over and is no collider. The engine keeps a capsule 1 cm from a surface (the controller's skin) and pushes out a capsule that begins inside a solid.
**Amendment (`DECISIONS.md` D-550, superseding D-530): the player's step uses the engine's broad phase and the rulebook's exact contact.** In a run `env.region` is set, so each horizontal axis of the player's step is asked of the mover that `initPhysics` installs. The engine's static world answers it in two parts. The engine's broad phase returns the solid colliders (obstacles, solid props, platform sides) whose bounds meet the step's swept box grown by the capsule radius (R-2.7), sorted by solid index so no engine order reaches the result. The contact itself is the stock sweep's per-box clip (`sim/world/sweep`) in double precision, as D-90's amendment states: the capsule radius against each box expanded by that radius, a square-cornered box. The engine's character controller is not used for the player: it keeps a skin gap from a surface and rounds a box corner, and no collider shape or offset it offers gives the square contact to a billionth (D-550). So a capsule rests exactly on a wall's contact (`wall - radius`, R-3.8, R-3.10), stops at a convex corner where the expanded box does with no sideways drift, steps over a box no higher than a step above its feet even in the air (R-2.5), and passes under a box whose underside is above its head. The contract's expected values are unchanged, and the engine path and the stock full scan give identical positions. Ramps and the ground height stay analytic. The aim yaw is a direction through `sinCosOf` (R-16.6's platform-safe set, D-530).

**R-2.10 — Spatial hash.** Broad-phase queries use a uniform grid of `SPATIAL_HASH_CELL_M = 4.0` m, rebuilt each tick, keyed by XZ cell. Targeting (R-5.6) and collision broad phase must query this grid; no system may iterate all entities to find neighbours when a radius query suffices.
_Why: init brief §16.3 mandates spatial partitioning; fixed cell size keeps the hash deterministic._

**R-2.11 — Iteration order.** All systems iterate entity stores in ascending entity-index order (charter §2.1). The spatial hash returns candidate handles in ascending index order. No system relies on Map/Set insertion order for simulation outcomes.

**R-2.12 — Render interpolation.** Simulation runs at 60 Hz; the renderer interpolates transforms with a factor `alpha = accumulatorRemainder / tickDuration ∈ [0,1)`. The drawn moment is always `tick - 1 + alpha`: when a frame steps several ticks, the previous drawn tick is further back and the blend factor spans that gap, so the picture never holds near the old tick and then jumps. Interpolation is a render-only concern and never writes sim state (charter §2.3).

**R-2.13 — Obstacle tops are standable by the player.** The top face of every static AABB, `blocking` obstacles included, is a support surface for the player capsule: a capsule that arrives from above, bottom at or above the top face within `GROUND_SNAP_TOLERANCE_M`, is grounded on it (R-2.5). Whether the player can reach a given top is decided only by the jump arc (R-3.6, R-3.7) and `MAX_STEP_HEIGHT_M` (R-2.5), never by a per-obstacle flag. R-2.5's "no walkable top" is read as "contributes nothing to `sampleGroundHeight`" (`07` §4.1): an enemy, which never jumps (`07` §4.4), is never supported by an obstacle top. The sides of a `blocking` obstacle still block (R-3.10), and an obstacle taller than the jump can clear stays uncrossable and unclimbable (`07` §4.2).
_Why: resolves R-2.5 for P2's jump. R-2.5 gives a `blocking` obstacle "no walkable top" but R-3.6 lets a jump clear a short one, and the capsule has to land somewhere. Letting it stand is the smallest rule that needs no new content field. It makes a short obstacle's top a player-only perch; `07` §4.4 covers `elevation[]` platforms, not obstacles, and the perch's footprint is that of one obstacle._

---

## 3. Player kinematics

All base values below are for the reference creature profile `kinematics_default`; per-creature modifiers are additive percentage or flat overrides declared in the character data record (R-15.8) and applied before these constants are read.

**R-3.1 — Base max speed.** `PLAYER_MAX_SPEED_MPS = 6.0` m/s on the ground. Maximum speed is `PLAYER_MAX_SPEED_MPS × (1 + ΣmoveSpeedPct)`, clamped to `PLAYER_MAX_SPEED_CAP_MPS = 14.0`.

**R-3.2 — Ground acceleration / deceleration.** Linear-in-velocity control: acceleration toward the desired velocity at `PLAYER_ACCEL_MPSS = 42.0` m/s², deceleration when input opposes velocity at `PLAYER_DECEL_MPSS = 34.0` m/s². When there is no input, velocity decays to zero at `PLAYER_FRICTION_MPSS = 26.0` m/s². The simulation steps velocity toward the target with `v' = moveTowards(v, vTarget, rate × dt)`.

**R-3.3 — Input-to-direction.** WASD input is camera-relative: the desired direction is `normalize(camForward × inputY + camRight × inputX)` projected onto the XZ plane. Simultaneous opposite keys cancel; simultaneous perpendicular keys produce a normalized diagonal (magnitude is never > 1, so no diagonal speed bonus).

**R-3.4 — Air control.** While airborne the player may steer but with reduced authority: acceleration is capped at `AIR_CONTROL_ACCEL_MPSS = 18.0` m/s² and the horizontal speed target is clamped to `AIR_CONTROL_SPEED_MULT × ground speed` with `AIR_CONTROL_SPEED_MULT = 0.85`.

**R-3.5 — Gravity.** `GRAVITY_MPSS = -22.0` m/s² applied every tick to airborne velocity. Terminal fall speed `TERMINAL_FALL_MPS = 40.0`. Grounded units have vertical velocity clamped to `≥ 0` (no sink).

**R-3.6 — Jump.** Base jump instant velocity `JUMP_VELOCITY_MPS = 8.9`, giving an apex height of `JUMP_APEX_HEIGHT_M = v²/(2|g|) = 1.80` m and an apex time of `JUMP_APEX_TIME_S = v/|g| = 0.405` s. Jump is only legal when grounded (coyote time `COYOTE_TIME_S = 0.10` s after leaving ground) and `jumpBufferS ≤ JUMP_BUFFER_S = 0.12` s.

**R-3.7 — Variable jump height.** If the jump key is released before apex, upward velocity is instantly clamped to `JUMP_RELEASE_VELOCITY_MPS = 3.0`; gravity then applies normally. This yields a minimum hop height of `JUMP_MIN_HEIGHT_M = 3.0²/(2×22) = 0.205` m.

**R-3.8 — Dash.** Dash is a discrete impulse with fixed duration:
| Constant | Value | Unit |
|---|---|---|
| `DASH_DISTANCE_M` | 5.5 | m |
| `DASH_DURATION_S` | 0.20 | s |
| `DASH_COOLDOWN_S` | 2.50 | s |
| `DASH_IFRAME_WINDOW_S` | 0.20 | s (the full dash) |
| `DASH_CHARGES_BASE` | 1 | count |
| `DASH_CHARGE_RECHARGE_S` | 2.50 | s |
Dash direction is the current movement input direction, or the player's facing if no input. Dash velocity is constant `DASH_DISTANCE_M / DASH_DURATION_S = 27.5` m/s along the dash direction (lengthened by R-3.18), ignoring gravity (dash is a ground-and-air horizontal move; vertical velocity is preserved). During `DASH_IFRAME_WINDOW_S` the player is invulnerable (R-7.5).

**R-3.9 — Dash charges.** Charges regenerate independently: when `charges < DASH_CHARGES_BASE + ΣbonusCharges`, a recharge timer of `DASH_CHARGE_RECHARGE_S` runs and grants one charge on completion. Using a dash while charges > 0 consumes one charge. Dash is blocked while `STUNNED` (R-8.9) or `FROZEN` (R-8.6).

**R-3.10 — Collision response.** On world collision the player's position is corrected out of penetration along the surface normal and the velocity component into the surface is removed (slide, do not stop): `v -= n × min(0, dot(v, n))`. Enemy-vs-player contact does **not** push or damage the player by itself; only enemy attacks and explicitly-tagged contact damage (explosive enemies, R-11.2) deal damage. Enemies are not blocked by the player capsule.
_Why: init brief §3.3 requires "sensible interaction with enemies" without body-blocking the survivor-style movement loop._

**R-3.11 — Stun and knockback resistance.** The player has a status-resistance scalar `playerStatusResist ∈ [0, 0.9]` (default 0, increased by passives).
- Knockback impulse applied to the player is scaled by `(1 - playerStatusResist)`.
- Stun duration applied to the player is scaled by `(1 - playerStatusResist)`.
- Freeze (R-8.6), Shock, Burn, Poison, Vulnerability, and Slow are unaffected by `playerStatusResist` in the MVP (resistance to those is not designed in; see Deferred).
- The player always retains `PLAYER_MIN_KNOCKBACK_IMMUNITY_S = 0.5` s of knockback immunity after any knockback (R-3.12). This is a **floor**, not a second timer: `KNOCKBACK_IMMUNITY_S` (R-3.12) is the base window and `PLAYER_MIN_KNOCKBACK_IMMUNITY_S` is the guaranteed minimum the player keeps, so `playerKnockbackImmunityS = max(KNOCKBACK_IMMUNITY_S, PLAYER_MIN_KNOCKBACK_IMMUNITY_S)`. Both are 0.5 s in the MVP, so the two coincide; a modifier may raise either and the max governs.
_Why: minimal-MVP choice — one resist scalar, no per-effect player resistance table._

**R-3.12 — Knockback model.** A knockback is an instantaneous velocity impulse `K = baseForce × (1 - statusResist)` along the direction from attacker to victim, capped at `KNOCKBACK_MAX_MPS = 18.0`. After applying K the victim ignores further knockback for `KNOCKBACK_IMMUNITY_S = 0.5` s. For the **player** the window is `max(KNOCKBACK_IMMUNITY_S, PLAYER_MIN_KNOCKBACK_IMMUNITY_S = 0.5)` — the base window and the player's guaranteed floor (R-3.11); both are 0.5 s in the MVP. Knockback does not cancel the victim's own dash and does not alter vertical velocity beyond a fixed `KNOCKBACK_POPUP_MPS = 0` (no vertical popup in MVP).

**R-3.13 — Movement during abilities.** Ability casting never stops or slows player movement (init brief §3.3: movement must remain responsive while abilities run). Ultimates are the single exception: `ULTIMATE_ROOT_SELF_S = 0` — ultimates also do not root the player in the MVP.

**R-3.14 — Player desire vector and tick order.** Per tick the player resolves: (1) read `InputFrame`, (2) apply stun/freeze gating, (3) compute dash state, (4) integrate desired velocity with accel/decel, (5) apply gravity if airborne, (6) move-and-collide, (7) ground snap. Abilities are resolved after movement.

**R-3.15 — Dash direction without input.** R-3.8's "the player's facing if no input" means the aim direction of R-14.7: with no movement input, the dash runs along `(sin(aimYaw), 0, cos(aimYaw))` of the latched `InputFrame`. The direction is fixed at the tick the dash starts and does not change while it runs.
_Why: R-3.8 says "facing" and the sim has no facing field besides `aimYaw` (R-14.7); using it adds no state._

**R-3.16 — Dash cooldown and bonus charges.** `DASH_COOLDOWN_S` and `DASH_CHARGE_RECHARGE_S` (R-3.8) name one timer: the base charge's recharge. There is no second lockout between dashes. A dash cannot start while another dash is running (`DASH_DURATION_S`). Charges come back one at a time on a single chained timer: while `charges < DASH_CHARGES_BASE + ΣbonusCharges` the timer runs, and each completion grants one charge and, if charges are still below the maximum, restarts the timer. Spending a charge while the timer is already running does not restart it. R-3.9's "independently" means that charge regeneration is not tied to any other cooldown.

**Recharge speed-up (D-111).** The chained timer's period is `DASH_CHARGE_RECHARGE_S × (1 − ΣdashRechargePct)`, floored at `DASH_RECHARGE_FLOOR_MULT × DASH_CHARGE_RECHARGE_S`, rounded to whole ticks. `swift_stride` adds `SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL` per level (04 §7.6), at most 48% at `PASSIVE_LEVEL_MAX`.
_Why: R-3.8 lists a cooldown and a recharge with the same value and R-3.9 never says how a second charge refills. One chained timer needs one number and one field, and with one charge it is the cooldown._

**R-3.17 — Airborne dash.** A dash started in the air holds the vertical velocity it had at its first tick for the whole of `DASH_DURATION_S` and applies no gravity during it (R-3.5's gravity is suspended, R-3.14 step 5 is skipped). When the dash ends, gravity resumes from that held value. A dash on the ground keeps `vy` at 0 and the player stays grounded unless the sweep leaves the ground (R-2.9). R-3.7's release clamp does not apply during a dash.
_Why: R-3.8 says both "ignoring gravity" and "vertical velocity is preserved"; this reads them together as a glide, the one reading in which neither sentence is false._

**R-3.18 — Dash distance bonus (D-567).** The dash distance of a run is `min(DASH_DISTANCE_M × (1 + ΣdashDistancePct), DASH_DISTANCE_MAX_M)`. The `dash` style (R-3.8) covers it in `DASH_DURATION_S`, so its speed is `DASH_DISTANCE_M / DASH_DURATION_S` times the same factor; the `blink` style (R-21.3) reaches it on its one tick. The `leap` (R-21.4) keeps `LEAP_DISTANCE_M`: `dashDistancePct` does not act on it. `dashDistancePct` is an in-run stat key only: `swift_stride` adds `SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL` per level (04 §7.6), and it has no R-22.5 weight, so no tree node or gear line carries it. `DASH_DISTANCE_MAX_M` bounds the dash R-4.13 is held to.
_Why: the owner asked for a shorter base dash that skills can lengthen; the cap is the distance R-4.13's frame bound was measured at._

---

## 4. Camera rules

The camera is `render` layer (L4) and never writes sim state. It reads the player transform and a lock-on target id from the read-only sim snapshot.

**R-4.1 — Follow rig.** Third-person orbit rig. Constants:
| Constant | Value | Unit |
|---|---|---|
| `CAM_DISTANCE_M` | 7.0 | m |
| `CAM_HEIGHT_M` | 1.6 | m (pivot above player origin) |
| `CAM_POS_SMOOTH_S` | 0.10 | s (exponential follow time constant) |
| `CAM_ROT_SMOOTH_S` | 0.06 | s |
| `CAM_FOV_DEG` | 60 | degrees |
The pivot tracks a point `playerPos + (0, CAM_HEIGHT_M, 0)` with exponential smoothing `p += (target - p) × (1 - exp(-dt / CAM_POS_SMOOTH_S))`.

**R-4.2 — Pitch clamp.** Camera pitch (elevation) is clamped to `[-35°, +65°]` (`CAM_PITCH_MIN_RAD`, `CAM_PITCH_MAX_RAD`). Yaw is unclamped. Mouse sensitivity is a player setting `camSensitivity ∈ [0.1, 5.0]`, default 1.0; sensitivity scales yaw/pitch deltas, never the constants above.

**R-4.3 — Camera collision push-in.** Each frame, sphere-cast from the pivot toward the desired camera position at radius `CAM_PROBE_RADIUS_M = 0.3`. If blocked, place the camera at the first hit distance minus `CAM_COLLISION_PAD_M = 0.2`. Minimum camera distance `CAM_MIN_DISTANCE_M = 1.5`. Push-in is instant; push-out (returning to `CAM_DISTANCE_M`) is smoothed over `CAM_PUSHOUT_SMOOTH_S = 0.25` s.

**R-4.4 — Lock-on rules.** Lock-on is optional and toggleable (default key `Q`). On lock-on the camera yaws toward the nearest valid target within `LOCKON_MAX_RANGE_M = 25.0` m and within `LOCKON_MAX_ANGLE_DEG = 70°` of camera forward. The locked target is released when it dies, leaves `LOCKON_RELEASE_RANGE_M = 35.0` m, or the player re-toggles. While locked, yaw smoothing uses `CAM_ROT_SMOOTH_S`; the player may re-acquire with a horizontal mouse delta exceeding `LOCKON_BREAK_DELTA_DEG = 45°`. The rule and its constants stand, but in the MVP **no code path consumes the `LOCK_ON` bit and `Q` is bound to no key**; lock-on is deferred (see Deferred).

**R-4.5 — Shake budget.** Screen shake is composed of additive impulses. Global caps:
| Constant | Value | Unit |
|---|---|---|
| `SHAKE_MAX_AMPLITUDE_M` | 0.35 | m (linear) |
| `SHAKE_MAX_YAW_RAD` | 0.0175 | rad (1°) |
| `SHAKE_DECAY_S` | 0.35 | s (per-impulse exponential decay) |
| `SHAKE_IMPULSE_CAP` | 8 | concurrent impulses |
At most `SHAKE_IMPULSE_CAP` impulses are live; the oldest is dropped when exceeded. Total displacement is clamped to `SHAKE_MAX_AMPLITUDE_M`. Shake is pure render; it is disabled entirely when the accessibility setting `reduceMotion` is on (R-14.11).

**R-4.6 — Boss framing.** During `BOSS_INTRO` (R-12.9) the camera lerps to a two-shot framing over `BOSS_INTRO_FRAME_S = 1.5` s: pivot moves to the midpoint of player and boss, distance widens to `BOSS_FRAME_DISTANCE_M = 12.0`, and pitch biases to `BOSS_FRAME_PITCH_DEG = 25`. Framing is skipped when `reduceMotion` is on, in which case the intro duration is halved.

**R-4.7 — Camera never drives damage.** No camera state may influence hit detection, targeting, or spawn placement except the player's aim direction, which is derived from camera yaw via the input frame (R-14.7), not read from the render camera object.

**R-4.8 — Look-ahead.** While the player moves, the pivot's goal leads the player by the render-side movement velocity × `CAM_LOOKAHEAD_LEAD_S`, capped at `CAM_LOOKAHEAD_M`, in the direction of travel (never the aim, R-14.7). The lead eases toward its goal on the R-4.1 follow spring, so a direction flip pulls the camera without whipping it, and boss framing (R-4.6) fades it out. A frame with no time step carries no velocity and re-seeds the lead at zero.

**R-4.9 — Field-of-view kick.** A dash, an ultimate and a level-up open the vertical field of view by `CAM_FOV_KICK_DASH_DEG`, `CAM_FOV_KICK_ULT_DEG` and `CAM_FOV_KICK_LEVEL_DEG` on top of `CAM_FOV_DEG` (R-4.1). The largest kick in flight is the goal, never above `CAM_FOV_KICK_MAX_DEG`; the field follows it on a spring of `CAM_FOV_KICK_RISE_S`, the goal is held `CAM_FOV_KICK_HOLD_S` and then relaxes, and the field closes on a spring of `CAM_FOV_KICK_RETURN_S`, so it opens fast and returns eased, with no pop in either direction.

**R-4.10 — Density pull-back.** The enemies (a boss excluded) within `CAM_DENSITY_RADIUS_M` of the player are counted each frame; the count maps linearly from 0 at `CAM_DENSITY_LOW` to 1 at `CAM_DENSITY_HIGH`. The camera's wanted distance grows by `CAM_DENSITY_PULLBACK_M` × that fraction, the fraction itself following the count on a spring of `CAM_DENSITY_SMOOTH_S`. The R-4.3 sweep still applies to the wanted distance.

**R-4.11 — Threat lean.** While a boss is alive, or the snapshot's lock-on target (R-4.4) is set, and it lies within `CAM_THREAT_BIAS_RANGE_M` of the player, the pivot's goal moves toward it by `CAM_THREAT_BIAS_FRAC` of the way, at most `CAM_THREAT_BIAS_MAX_M`, on a spring of `CAM_THREAT_BIAS_SMOOTH_S`; boss framing (R-4.6) fades it out. This is the pivot lean only: the lock-on yaw of R-4.4 stays unbuilt, and the lean reads the snapshot's `lockOnHandle`, which the MVP never sets (Deferred item 16).

**R-4.12 — Camera feel under reduced motion.** With `reduceMotion` on (R-14.11), the look-ahead (R-4.8), the field-of-view kick (R-4.9), the density pull-back (R-4.10), the threat lean (R-4.11) and the run-end push-in (R-28.12) are off: each one's goal is zero, so any that was in flight eases back on its own spring and nothing jumps.

**R-4.13 — Frame bound.** With the look-ahead (R-4.8) at its full reach, in any of the eight directions of travel relative to the aim and at any run speed, a dash (R-3.8, at its longest R-3.18 distance `DASH_DISTANCE_MAX_M` in `DASH_DURATION_S`) with its field-of-view kick (R-4.9) keeps the player's centre (0.9 m above the feet) within the central 60 % of the frame in both width and height: its normalised screen offset (0 at the centre, 1 at an edge) is never more than `CAM_FRAME_BOUND` at any frame, through the dash and the settling after it. The follow spring (R-4.1) lags a dash; the look-ahead's lead is what holds the bound, so a change to R-4.1 or R-4.8 must keep it.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `CAM_LOOKAHEAD_M` | 1.2 | m | R-4.8 |
| `CAM_LOOKAHEAD_LEAD_S` | 0.2 | s | R-4.8 |
| `CAM_FOV_KICK_DASH_DEG` | 3 | deg | R-4.9 |
| `CAM_FOV_KICK_ULT_DEG` | 4 | deg | R-4.9 |
| `CAM_FOV_KICK_LEVEL_DEG` | 2 | deg | R-4.9 |
| `CAM_FOV_KICK_MAX_DEG` | 4 | deg | R-4.9 |
| `CAM_FOV_KICK_RISE_S` | 0.05 | s | R-4.9 |
| `CAM_FOV_KICK_HOLD_S` | 0.12 | s | R-4.9 |
| `CAM_FOV_KICK_RETURN_S` | 0.3 | s | R-4.9 |
| `CAM_DENSITY_RADIUS_M` | 12 | m | R-4.10 |
| `CAM_DENSITY_LOW` / `CAM_DENSITY_HIGH` | 8 / 40 | enemies | R-4.10 |
| `CAM_DENSITY_PULLBACK_M` | 1.5 | m | R-4.10 |
| `CAM_DENSITY_SMOOTH_S` | 0.8 | s | R-4.10 |
| `CAM_THREAT_BIAS_FRAC` | 0.15 | fraction | R-4.11 |
| `CAM_THREAT_BIAS_MAX_M` | 2.5 | m | R-4.11 |
| `CAM_THREAT_BIAS_RANGE_M` | 25 | m | R-4.11 |
| `CAM_THREAT_BIAS_SMOOTH_S` | 0.4 | s | R-4.11 |
| `CAM_FRAME_BOUND` | 0.6 | normalised offset | R-4.13 |

**R-4.14 — Camera distance setting.** The player setting `cameraDistance` is one of `CAM_DISTANCE_SCALE_CHOICES` (0.8 close, 1 normal, 1.25 far), default `CAM_DISTANCE_SCALE_DEFAULT`, saved with the other settings (`12` §5.2 A5) and applied at once. It scales the rig's base distance `CAM_DISTANCE_M` (R-4.1) and nothing else: the boss framing distance (R-4.6), the density pull-back (R-4.10), the run-end push-in (R-28.12) and the minimum distance (R-4.3) keep their own values, and the collision push-in (R-4.3) still wins. At the default the rig is exactly as R-4.1 states it. A value outside `[0.8, 1.25]` is clamped into it, and a value inside it but not a choice is snapped to the nearest choice, a value midway between two choices going to the larger, so the applied value is always one of the choices. Render only; the sim and its hash are untouched (R-4.7). R-4.13's frame bound is stated for the default.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `CAM_DISTANCE_SCALE_DEFAULT` | 1 | × `CAM_DISTANCE_M` | R-4.14 |
| `CAM_DISTANCE_SCALE_CHOICES` | 0.8, 1, 1.25 | × `CAM_DISTANCE_M` | R-4.14 |

---

## 5. Offense model

**R-5.1 — Ability slots.** A run grants:
- `SLOTS_ACTIVE_MAX = 4` active ability slots. The creature's **starting ability** occupies slot 1 and cannot be removed.
- `SLOTS_PASSIVE_MAX = 6` passive slots.
- `SLOTS_ULTIMATE = 1` ultimate slot (always the creature ultimate; not replaceable).

If a new-ability upgrade is offered while all active slots are full, the generator does not offer it as a "new ability" but may offer an "ability upgrade" for an owned ability (R-10.9).
**Amendment (`DECISIONS.md` D-568): the last sentence above is superseded.** While all active slots are full a new-ability upgrade stays eligible; applying it replaces a learned skill (R-10.9's amendment). The starting ability (the basic attack, active index 0 in code) is never replaced.

**R-5.2 — Starting loadout.** A run begins with the creature's starting ability at level 1 and its passive trait active. The ultimate is available from run start with cooldown ready.
**Amendment (`DECISIONS.md` D-461; built in branch B2).** From branch B2 the starting ability is the class's basic attack (R-20.6): `swiftshot`, `ember_mote` or `cleave`. `cinder_bolt`, `tide_lance` and `bramble_sweep` move to their class pools (R-21.1), and the ultimate is the class's (R-21.1).

**R-5.3 — Attack interval vs cooldown.** Two mutually exclusive trigger semantics per ability:
- **Interval trigger** (`trigger: "interval"`): the ability fires automatically every `attackIntervalS` seconds while a valid target exists (R-5.6) — the default for standard attacks.
- **Cooldown trigger** (`trigger: "cooldown"`): the ability fires on the first valid tick after `cooldownS` elapsed since its last fire.
`attackIntervalS` and `cooldownS` are both authored in seconds and converted to ticks. An ability declares exactly one. All cooldowns tick down only while the session is `RUN_ACTIVE` or `BOSS_INTRO` (R-14.3).

**R-5.4 — Global cooldown.** `GLOBAL_COOLDOWN_S = 0.0` — there is no global cooldown in the MVP. Multiple abilities may fire on the same tick.
_Why: minimal-MVP choice; the survivor genre expects simultaneous auto-attacks and staggered only by each ability's own interval._

**R-5.5 — Fire ordering.** When several abilities are ready on the same tick, they resolve in ascending `abilitySlotIndex`, then ascending `abilityDefId` (lexicographic) as a stable tie-break.

**R-5.6 — Targeting strategies.** Seven strategies exist. Each is resolved against the spatial-hash candidate set (R-2.10) within `range` metres of the ability origin, filtered by the ability's `targetFilter` (`enemy` for player abilities; `player` for enemy abilities), line-of-sight (R-5.7), and `alive` state. Ties are broken **by ascending entity index** (lowest id wins) for every strategy.

| # | Strategy | Definition | Tie-break |
|---|---|---|---|
| 1 | `nearest` | minimum squared distance to origin | lowest id |
| 2 | `lowest_health` | minimum current HP | lowest id |
| 3 | `highest_health` | maximum current HP | lowest id |
| 4 | `random_valid` | uniform pick over the candidate set using stream `STREAM_COMBAT` | (random; id order defines the candidate array) |
| 5 | `directional` | candidates within a `DIRECTIONAL_CONE_DEG = 45°` half-angle of aim, nearest first | lowest id |
| 6 | `ground_targeted` | point = the centroid of candidates within `range`, clamped to legal ground; ability detonates there | lowest id of the centroid's nearest candidate |
| 7 | `self_centered` | origin = the caster; no target id | n/a |

`random_valid` must index into a candidate array built in ascending-id order so the pick is reproducible.

**R-5.7 — Range and line of sight.** If `requireLineOfSight = true` on the ability, a candidate is valid only when a ray from ability origin to the candidate's capsule-centre is unobstructed by `LAYER_WORLD` geometry. LoS is evaluated at fire time only; a projectile in flight is not re-validated. `RANGE_EPSILON_M = 0.05` is added to every range check to avoid float-boundary misses.

**R-5.8 — Projectile motion model.** A projectile stores `position`, `velocity`, `lifetimeTicks`, `pierceRemaining`, `homingTarget`, `behaviorKind`. Motion per tick: (1) if `homingTarget` valid, steer velocity toward the target's capsule-centre by at most `HOMING_TURN_RATE_RAD_PER_S = 3.0` rad/s × dt; (2) `position += velocity × dt`; (3) resolve collision (R-5.11); (4) decrement `lifetimeTicks` and despawn at zero. Projectiles ignore gravity unless `ballistic = true`, in which case `GRAVITY_MPSS` applies.
_Why: separate homing steering from integration keeps homing, straight, and ballistic projectiles one behavior family._

**R-5.9 — Projectile speed and lifetime.** `projectileSpeed` is authored in m/s. `lifetimeS` defaults to `DEFAULT_PROJECTILE_LIFETIME_S = 3.0` when omitted; a projectile past `DEFAULT_PROJECTILE_MAX_LIFETIME_S = 8.0` is hard-despawned regardless.

**R-5.10 — Spread and projectile count.** When `projectileCount > 1`, projectiles are emitted in a fan of total angle `(projectileCount - 1) × SPREAD_PER_EXTRA_PROJECTILE_DEG` centered on aim, with `SPREAD_PER_EXTRA_PROJECTILE_DEG = 8°`. Per-projectile jitter of up to `SPREAD_JITTER_DEG = 2°` is drawn from `STREAM_COMBAT`. Emission order is by ascending projectile index.

**R-5.11 — Collision and pierce.** Each projectile has `pierceRemaining` (init = the ability's `piercing` value). Broad-phase against the target-faction layer + `LAYER_WORLD`. On a world hit, the projectile despawns. On a unit hit:
- Apply the damage instance (R-6).
- `pierceRemaining -= 1`; if `< 0`, despawn; else mark that unit id as already-hit by this projectile and continue.
- A single projectile instance may damage a given unit **at most once** (the hit-set test is by entity handle, R-18.1).

**R-5.12 — Multi-hit abilities.** Abilities with `ticks: n` deal `n` damage instances spaced by `multiHitIntervalS`. Each instance rolls crit and status independently. Area-of-effect ticks resolve in ascending target id order, all instances in ascending tick index order.

**R-5.13 — Area of effect.** AoE shapes are `circle` (radius on XZ) or `sphere` (radius 3D) centred on the ability origin or the ground-targeted point. Every unit whose capsule intersects the shape takes one damage instance per tick. AoE hits do not apply pierce.

**R-5.14 — On-hit / on-kill trigger ordering.** After every damage instance the pipeline emits, strictly in this order:
1. `DamageDealt` (fires defender on-damaged triggers, vulnerability consumption where applicable),
2. **attacker** on-hit triggers,
3. status-effect applications,
4. if the defender reached 0 HP: `EntityDied` → **attacker** on-kill triggers, then defender on-death effects (explosive detonation, death summons), then reward drops (R-9.3).
On-kill trigger effects that themselves deal damage are queued to the **next tick** and never nested within the current instance (R-18.6).
_Why: deterministic, non-recursive trigger ordering prevents infinite chains and makes combat reproducible._

**R-5.15 — Ultimate.** Each creature has exactly one ultimate, default key `R`. Ultimates use `trigger: "manual"` with a dedicated `ultimateCooldownS` (creature-defined; MVP reference value `ULTIMATE_COOLDOWN_S = 30.0`). An ultimate is blocked while `FROZEN`, `STUNNED`, or during `BOSS_INTRO`/`LEVEL_UP`/`PAUSED`. Ultimates declare their interaction with boss CC immunity (R-12.10).

**R-5.16 — Summons.** A summon is an entity with `LAYER_ENEMY` faction = player-owned, a lifetime, its own ability, and a target filter of `enemy`. Summon cap: `SUMMON_MAX_ACTIVE = 6`; spawning beyond the cap replaces the oldest summon. Summons do not count toward the enemy concurrency cap (R-11.14) and do not drop loot.

**R-5.17 — Ability cooldown persistence.** Cooldowns are per-ability-instance state that survives level-up, pause, and region transitions; they are reset to ready only at run start and on ability evolution (R-10.12).
**Amendment (`DECISIONS.md` D-568):** "…and on replacement, for the new instance" (R-10.9's amendment): the ability that takes a replaced slot starts ready; the replaced instance's cooldown is dropped with it.

**R-5.19 — Delayed first wave.** An `aoe_burst` or `summon` ability may set `impactDelayS`: the first wave of its area (damage, status, knockback, hit flash; for a cone burst the one sector strike; for a summon its damage zone, the summon entity itself still spawning at the cast) lands that many seconds after the cast tick, as `secondsToTicks(impactDelayS)` ticks, and later waves follow at `multiHitIntervalS`. It is a tick offset on the zone record (no clock, same ascending-id order); absent means the cast tick. `pyre_cataclysm`, `sundering_arc` and `verdant_maw` set it to their presentation's cast plus fall time.

**R-5.20 — Pending summon spawn.** A `summon` ability with `impactDelayS` spawns its guardians that many ticks after the cast, not on the cast tick. The spawn is a one-shot record in the ability-zone pool (`spawnAbilityZone` with `summon: true`, a tick offset, no clock), delivered in ascending slot order; it is folded into the R-16.5 hash (`summon`, `y`). When it is due it places `summon.count` guardians whose lifetime counts from that tick (R-5.16). If the caster no longer exists on the due tick the spawn is cancelled and nothing is placed; the run ending drops the pool with the world. The summon damage zone starts on the same tick and ends with the guardian. `verdant_maw` sets `impactDelayS` 0.9.

**R-5.18 — Line-of-sight query.** `hasLineOfSight(from, to)` of R-5.7 is true when the horizontal segment at the ray height crosses no static volume whose `blocksLineOfSight` is true and whose vertical extent holds that height. The ray height is the caster's `y` plus `PLAYER_CAPSULE_HEIGHT_M ÷ 2` (0.85 m; R-2.7, derived, no constant of its own). A segment that only touches a face grazes and stays clear. Obstacles and generated solid props carry the flag as authored (`07` §5.1); a step obstacle carries it false. Platforms and ramps never block (`07` §5.4). The query is a grid broad phase over the segment's box (`queryStatic`, ascending record index, R-2.11) and a slab test per candidate; arithmetic is `+ − × ÷` and comparisons (R-16.6) and it allocates nothing. It is evaluated at fire time only (R-5.7) and no cache is kept. `LOS_QUERY_BUDGET_MS` applies to the queries a tick really asks at the R-11.14 stress load (`13` §10): none as authored (no record requires line of sight), and at most 52 a tick (mean 14) when every ability does; `tests/headless/los-query-count.test.ts` counts them and fails when that load costs more than five times the row. The 1,000-queries-a-tick ceiling (`tests/headless/los-cost-probe.test.ts`) is reported, not gated (`13` §12). No ability record sets `requireLineOfSight` and the enemy path (R-11.7) ignores line of sight, so no run's hash depends on the answer.

---

## 6. Damage pipeline

**R-6.1 — Shape of the pipeline.** Every damage instance passes through these numbered stages in order. Steps 5 and 6 are **not adjacent**: `R-6.13` fixes the three sub-stages that run between them (the minimum-damage floor, the boss per-hit damage cap, and the incoming-damage amplifier), which carry no step number in the table below and are ordered by `R-6.13`. The output of the instance is a single float `finalDamage ≥ MIN_DAMAGE`, set at the **last** of those sub-stages and never rewritten afterwards.

| Step | Stage | Arithmetic |
|---|---|---|
| 0 | resolve | instance carries `baseDamage`, `element`, `sourceHandle`, `targetHandle`, `flags` (crit-eligible, etc.) |
| 1 | additive (attacker) | `D1 = baseDamage + Σ flatAdds` where `flatAdds` are flat damage bonuses from attacker modifiers |
| 2 | multiplicative (attacker) | `D2 = D1 × Π(1 + pctAdd)` over attacker percentage bonuses (damage%, element%, ability%, evolution%) — one multiplicative pool |
| 3 | crit roll | if `critEligible` and `rng(STREAM_COMBAT) < critChance` then `D3 = D2 × critMultiplier`, else `D3 = D2` |
| 4 | defender damage reduction | `D4 = D3 × (1 - defenderDR)` with `defenderDR` clamped to `[0, DR_CAP]` |
| 5 | defender resistance | `D5 = D4 × (1 - resistance[element])`, `resistance` clamped to `[RESIST_FLOOR, RESIST_CAP]` |
| 6 | shield absorb | shields absorb up to their remaining value before health (R-7.3) |
| 7 | apply | health is reduced; overkill is recorded against `healthDamage` (R-6.9) |
| 8 | events | emit `DamageDealt` then trigger ordering (R-5.14) |
| 9 | death | if health ≤ 0, process death (R-7.6) |

**R-6.2 — Additive vs multiplicative ordering.** Flat adds are summed first, then the single multiplicative percentage pool is applied once. All percentage damage bonuses from all in-run sources (ability level, passives, evolution, crit excluded) live in the **one** multiplicative pool and are summed before multiplying: `Π(1 + pctAdd)` is diagonal only in the sense that each distinct bonus adds its own `pctAdd`; the pool is evaluated once.
_Why: init brief §4.4 step 4 requires "additive and multiplicative modifiers in a documented order"; one flat pool then one percentage pool is the simplest non-exploding scheme._
**Amendment (`DECISIONS.md` D-300).** Permanent upgrades are **not** in this pool. They form a separate, last term, `1 + m`, where `m` is the capped meta sum for the stat (R-15.9, R-15.13), multiplied onto the in-run result: the damage a player instance carries is `base × (in-run pool) × (1 + m_damage)`. The in-run pool is still evaluated once and never contains a meta entry.
**Amendment (`DECISIONS.md` D-576).** The meta term no longer exists: the Lab is retired (R-15.15), so `m = 0` for every stat. The in-run pool, holding the permanent-build entries of R-22.8 as run-start entries, is the whole formula.

**R-6.3 — Crit.** `critChance` is clamped to `[0, CRIT_CHANCE_CAP]` with `CRIT_CHANCE_CAP = 1.0`. `critMultiplier` is clamped to `[1.0, CRIT_MULT_CAP]` with `CRIT_MULT_CAP = 10.0`. Crit is rolled exactly once per damage instance and never on hazard ticks or DoT ticks. A player instance's chance is first held at or below its class's ceiling (R-20.12).

**R-6.4 — Damage reduction cap.** `defenderDR` is clamped to `[0, DR_CAP]` with `DR_CAP = 0.80`. Percentages from all sources are summed before this clamp.

**R-6.5 — Elemental resistance.** Six elements: `Physical`, `Fire`, `Water`, `Lightning`, `Earth`, `Shadow`. Resistance per element is a scalar in `[RESIST_FLOOR, RESIST_CAP]` with `RESIST_FLOOR = -1.0` (weakness: double damage) and `RESIST_CAP = 0.90` (near-immunity). Positive resistance is mitigation; negative is amplification.

**R-6.6 — Damage types.** A damage instance carries exactly one element. Untyped damage defaults to `Physical`. Resistance applies only to the matching element; there is no secondary type system in the MVP.

**R-6.7 — Minimum damage.** `MIN_DAMAGE = 1.0`. After steps 1–5, if `D5 < MIN_DAMAGE`, `D5 = MIN_DAMAGE` (but only if the instance was eligible to deal damage at all; a fully-resistant 0 is still 1). Shields and hazard ticks are subject to the same floor.

**R-6.8 — Damage value representation.** Damage is carried as IEEE-754 float 64-bit and applied as a float. The HUD displays `round(finalDamage)`. Determinism relies on deterministic float arithmetic (no `Math.random`, no transcendentals whose results vary across engines beyond the specified tolerance — R-16.6); no rounding occurs mid-pipeline.

**R-6.9 — Overkill.** `healthDamage` is the damage that actually reaches health: `healthDamage = finalDamage − absorbed`, where `absorbed` is the shield absorption of step 6 (`R-7.3`). Overkill is `max(0, healthDamage − healthBefore)`. Overkill is recorded per instance for statistics and for `on-overkill` triggers. Overkill never heals, never spawns a second instance, and never rolls again.

**This formula is a rulebook decision, and it is recorded as one.** It is not derived from `R-6.7`, `R-6.13` or the arithmetic of the preceding steps; it is chosen, because the alternative `max(0, finalDamage − healthBefore)` measures the wrong quantity. `finalDamage` is the value leaving step `5b`, which is **before** step 6 lets shields absorb (`R-7.3`: *"absorbed = min(shield, finalDamage), shield -= absorbed, remaining damage hits health"*). Subtracting `healthBefore` from a pre-shield value therefore reports **overkill plus absorbed damage**, not overkill. Overkill means damage in excess of what was needed to kill, so the quantity to measure is the damage that reached health.

The two readings differ **whenever `absorbed > 0`**, and agree exactly when `absorbed = 0` — so for an unshielded defender, or any instance whose target carries no shield, the shield term changes nothing. Worked consequence, using the instance in `03-combat.md` §Worked numeric example (`finalDamage = 177.606`, `absorbed = 50`, `healthBefore = 100`): `healthDamage = 177.606 − 50 = 127.606`, so overkill is `max(0, 127.606 − 100) = 27.606`. The formula `max(0, finalDamage − healthBefore)` would report `77.606`, counting the 50 points the shield absorbed as if they had reached health.
_Why: a rule that reports absorbed damage as overkill contradicts `R-7.3`, and a rulebook that disagrees with its own shield rule cannot be implemented consistently — two implementers reading the two rules literally produce different numbers for the same hit. The shield-aware reading is the one that matches the meaning of the word._

**R-6.10 — Determinism invariant.** Given only `(rngStreamStates, attackerStats, defenderStats, instanceFlags)`, `finalDamage` is fully determined. No wall-clock, no frame time, no iteration order outside R-2.11 may influence the result.

**R-6.11 — Self and friendly damage.** The player cannot damage the player or their summons. Player-owned summons cannot damage each other or the player. Enemy-vs-enemy friendly fire is **off** in the MVP.
_Why: minimal-MVP choice; friendly fire adds a targeting/relations layer the brief does not ask for._

**R-6.12 — Damage event payload.** `DamageDealt { sourceHandle, targetHandle, amount: float, overkill: float, element, wasCrit: bool, abilityId | null, tick }`; `abilityId` is `null` for an enemy hit (`02` §8.2 owns the payload). This is the only damage signal the UI, audio, and effects layers consume.

**R-6.13 — Sub-stages between steps 5 and 6.** `R-6.1`'s table names the pipeline's numbered stages; three operations mandated elsewhere in this section and in §8 and §12 sit **between** its steps 5 and 6 and therefore carry no step number. This rule fixes their order and their names, so that every document can cite them instead of restating the sequence. Write `D5` for step 5's output, then:

| Sub-stage | Name | Arithmetic | Source |
|---|---|---|---|
| `5f` | floor | `D5f = max(D5, MIN_DAMAGE)` | `R-6.7` |
| `5c` | per-hit cap | `D5c = D5f` if `damageCapPerHit = 0`, else `D5c = min(D5f, damageCapPerHit)` | `R-12.10` |
| `5b` | incoming amplifier | `D5b = D5c × M` where `M = 1 + SHOCK_DAMAGE_TAKEN_PCT × shockStacks + VULN_DAMAGE_TAKEN_PCT × vulnStacks` | `R-8.7` |

An attacker's hit on the player under a Brutal challenge takes one more factor at `5b`, `enemyDamageMult` (R-1.20; `1` with no challenge).

`D5f`, `D5c` and `D5b` are the sub-stage outputs, named here and nowhere else. `D5f` is step 5's output after the floor, `D5c` is that value after the cap, and `D5b` is `finalDamage`. `damageCapPerHit` is a boss record field whose default is `BOSS_DAMAGE_CAP_PER_HIT = 0` (`R-12.10`); **a value of `0` means "uncapped", so `5c` is a pass-through and is not a cap of zero** — see the note on `R-8.11` below.

**The order is fixed: step 5 (defender resistance) → `5f` (floor) → `5c` (per-hit cap) → `5b` (amplifier) → step 6 (shield absorb).** The floor applies to the post-resistance value, the cap to the floored value, and the amplifier to the capped value, so a fully-resisted instance is floored to `MIN_DAMAGE`, capped, and *then* amplified by `M`.

**This ordering is normative, and this rule does not derive it.** It is fixed here because it must be fixed somewhere: `R-6.7` states only its own application point (*"After steps 1–5"*), `R-12.10` states only that its clamp happens *"before step 6"*, and `R-8.7` states only *"between pipeline steps 5 and 6"*. Those three anchors place all three operations inside the window and do **not** order them, because none of the three rules names the others' outputs — `R-12.10` in particular introduces no variable for its result. A reader looking for a proof will not find one, and should not: the sequence is a rulebook decision, not a consequence of the surrounding text. What *is* checkable is that the choice is observable rather than arbitrary, which the paragraph below establishes.

**The alternative order is observable, so this is not a don't-care.** The rejected sequence is `5f` → `5b` → `5c` (floor, then amplifier, then cap). Writing `f = max(MIN_DAMAGE, D5)` for the floored value, the two orders give

- adopted (`5f`→`5c`→`5b`): `A = M × min(damageCapPerHit, f)` — or `M × f` when `damageCapPerHit = 0`;
- rejected (`5f`→`5b`→`5c`): `B = min(damageCapPerHit, M × f)` — or `M × f` when `damageCapPerHit = 0`.

**They differ if and only if `M > 1` and `damageCapPerHit > 0` and `damageCapPerHit < M × max(MIN_DAMAGE, D5)`.** When `M = 1` (no Shock or Vulnerability stacks) the two agree for every cap — the amplifier is the identity, so capping before or after it is the same. When `damageCapPerHit = 0` the cap is absent and the two agree trivially. When the cap is at or above `M × f` it does not bind in either order, and they agree again. Cases on both sides:

| `D5` | `damageCapPerHit` | `M` | adopted `A` | rejected `B` | differ? |
|---|---|---|---|---|---|
| `0.005` | `0.25` | `1.0` | `0.25` | `0.25` | no — `M = 1` |
| `0.005` | `0` | `2.2` | `2.2` | `2.2` | no — uncapped |
| `0.005` | `10.0` | `2.2` | `2.2` | `2.2` | no — cap never binds (`10.0 ≥ 2.2`) |
| `0.005` | `1.0` | `2.2` | `2.2` | `1.0` | **yes** |
| `5.0` | `2.0` | `2.2` | `4.4` | `2.0` | **yes** |

**`R-8.11`'s zero case is not reached through `5c`.** `R-8.11` requires that *"an instance that is capped to 0 deals no damage and applies no status"*. That is a statement about an instance whose damage resolves to `0` — a phase-wide damage lock, which `R-12.10` expresses through the i-frame path (`R-12.5`, `R-7.5`), not by declaring `damageCapPerHit = 0` (which means uncapped). `5c` therefore has no zero-clamp branch, and the two rules do not conflict: `5c` never produces a `0` from a `0` cap, and an instance that reaches `5c` with `D5f` already `0` stays `0` under both the cap and the amplifier.

> The three labels are ordered by **sequence, not alphabetically**: `5f` (floor) executes *before* `5c` (cap), which executes *before* `5b` (amplifier). The mnemonics are `f` = floor, `c` = cap, `b` = bonus taken. These are sub-stage labels, not step numbers — steps `0`–`9` in `R-6.1` are unchanged and nothing is renumbered.

**`finalDamage` is set once, at the end of `5b`** — after the floor and after the last multiplier — and is never rewritten by steps 6–9. Steps 6–9 consume it: step 6 (shield absorb) splits `finalDamage` into `absorbed` and `healthDamage` (= `finalDamage − absorbed`, `R-7.3`); step 7 reduces health by `healthDamage` and records overkill against `healthDamage`, not against `finalDamage` (`R-6.9`); step 8 publishes `finalDamage` as `DamageDealt.amount` (`R-6.12`). It is therefore `D5b`, and it satisfies `finalDamage ≥ MIN_DAMAGE` as `R-6.1` requires. A hazard tick, which skips steps 1–3 (`R-2.6`), enters at step 4 and passes through all three sub-stages identically — `R-6.7`'s "shields and hazard ticks are subject to the same floor" is unaffected.

This rule introduces no new value and changes no existing one: `MIN_DAMAGE` (`R-6.7`), `SHOCK_DAMAGE_TAKEN_PCT` and `VULN_DAMAGE_TAKEN_PCT` (`R-8.3`), and `damageCapPerHit` / `BOSS_DAMAGE_CAP_PER_HIT` (`R-12.10`) are consumed exactly as their owning rules state them. It fixes an ordering and names three intermediate values; it does not restate any of those rules' numbers.

---

## 7. Health, death, and revival

**R-7.1 — Health model.** Every damageable entity has `{ health, maxHealth, shield, shieldMax }`, all floats, all `≥ 0`. `maxHealth` is `(baseMaxHealth × (1 + ΣmaxHealthPct) + ΣmaxHealthFlat) × k`, where `k = 1 + maxHealthLastTerm` is the last factor: `k = playerMaxHealthMult` (R-1.18; 1 when no challenge modifier sets it, 0.5 under `glass_jaw`).

- **Amended (D-576):** the formula now states its last factor `× k` (`computeMaxHealth` in `src/sim/combat/health.ts`), which R-1.18's `glass_jaw` already used; R-7.11's `PLAYER_BASE_HEALTH` form is this formula with `k = 1`.

**R-7.2 — Health regen.** Entities may carry `healthRegenPerSecond` (default 0 for enemies; the player's base is `PLAYER_BASE_REGEN_PER_S = 0.0` with regen supplied by upgrades). Regen applies once per tick as `health = min(maxHealth, health + regenPerSecond × dt)` and never revives a dead entity.

**R-7.3 — Shields.** Shields absorb damage before health within a single instance: `absorbed = min(shield, finalDamage)`, `shield -= absorbed`, remaining damage hits health. Shield overflow never carries between instances. Shields do not regenerate unless a modifier states a rate. Damage-over-time **bypasses shields** and hits health directly; hazard ticks do **not** bypass shields.

**R-7.4 — Damage reduction sources.** `defenderDR` (R-6.4) is the sum of armour-derived reduction, temporary buffs, and passive DR. It does not stack with shields multiplicatively — shield absorption happens after DR is already applied to the instance (step 6 follows step 4).

**R-7.5 — Invulnerability.** An entity is invulnerable during: player dash (`DASH_IFRAME_WINDOW_S`, R-3.8), post-hit i-frames granted by a specific upgrade, entity spawn i-frames (`SPAWN_IFRAME_S = 0.25` for the player at run start), and boss phase-transition i-frames (R-12.5). While invulnerable, an instance is discarded before step 1 and no events fire.

**R-7.6 — Death timing.** When `health` reaches `≤ 0` the entity enters `DYING` for `DEATH_DURATION_S = 0.4` s. During `DYING` the entity stops acting, is excluded from targeting and collision, and its collider is disabled. At the end of `DEATH_DURATION_S` it is despawned (returned to the pool) and `EntityDespawned` is emitted. The same tick `health ≤ 0` is first observed, `EntityDied` fires and rewards are resolved (R-5.14); death rewards are granted once.
_Why: a short dying window gives VFX/audio a lifeline while keeping loot timing deterministic._

**R-7.7 — Corpse and cleanup.** There are no persistent corpses. The `DYING` entity is the corpse; it is pooled. Pooled entities have all components reset through the component's declared `reset()`; no stale id survives because generation increments on reclaim (charter §2.2).

**R-7.8 — Player death.** When the player's health reaches 0, the run immediately transitions to `RUN_RESULTS` with outcome `failure`, after a `PLAYER_DEATH_LOCKOUT_S = 1.2` s death animation during which the sim continues for `DEATH_DURATION_S` then freezes gameplay systems (R-14). No revive exists in the MVP.

**R-7.9 — Enemy despawn by distance.** Enemies farther than `ENEMY_CULL_DISTANCE_M = 120.0` m from the player are despawned without reward. This is a safety valve, not a mechanic.
_Why: bounds memory when the player sprints across a 140 m arena._

**R-7.10 — Healing.** Instant heals apply immediately (`health = min(maxHealth, health + amount)`) and are clamped; they never overflow to shields. Healing effectiveness is scaled by the `healingEffectiveness` stat (default 1.0, raised by in-run and permanent-build entries, R-6.2, R-22.8). A pending heal on an entity that dies the same tick is discarded (R-18.5).

**R-7.11 — Player base health.** The player's `baseMaxHealth` is `PLAYER_BASE_HEALTH = 100.0` HP. It is the `baseMaxHealth` term of R-7.1's model — `maxHealth = PLAYER_BASE_HEALTH × (1 + ΣmaxHealthPct) + ΣmaxHealthFlat` — with the stat sums supplied by upgrades and meta progression; with no upgrades the player's `maxHealth` is exactly `PLAYER_BASE_HEALTH`. The player begins a run at full health, and this is the value R-7.8's death rule is evaluated against.
**Amendment (`DECISIONS.md` D-461; built in branch B2).** From branch B2 `baseMaxHealth` is `PLAYER_BASE_HEALTH × CLASS_HEALTH_MULT` of the run's class (R-20.2), so an unupgraded Archer has 100 HP, a Mage 80 and a Warrior 130; `PLAYER_BASE_HEALTH` stays the reference value.
_Why: R-7.8 specifies what happens at zero health and R-7.2 declares the player's base regen; this rule gives the starting health both need, and the base every `maxHealthPct` upgrade in `src/content/upgrades` scales. `100.0` is sized from the rulebook's own numbers, not from playtest: against R-11.2's `basic_crawler` (6 damage) it is ~16 hits and against `tank_bulwark` (12 damage) ~5, and under R-11.5's ramp with R-11.6's scaling it survives the first elite wave (t = 60 s) and the first periodic boss (t = 180 s) while death stays reachable — a lower base would make the first early pull terminal regardless of skill, contradicting the learning window R-11.5's `D = 1.0` at t = 0 exists to create, and a higher one would make death unreachable, leaving R-1.12's Survival with no failure mode. It matches the rulebook's round-constant register (`PLAYER_MAX_SPEED_MPS = 6.0`, `PLAYER_CAPSULE_HEIGHT_M = 1.7`, `PLAYER_LEVEL_CAP = 50`), and it makes the existing `maxHealthPct` records meaningful immediately (`+8%` → +8 HP). It is a reasoned default with a named assumption, not a measured result, and is revisitable by a one-line amendment once playtest data exists._

---

## 8. Status effects

**R-8.1 — Effect container.** Each entity carries at most `STATUS_MAX_INSTANCES = 12` concurrent status instances across all kinds (`StatusEffect` components). Each instance holds `{ kind, stacks, sourceHandle, sourceDamage, remainingTicks, nextTickAt, element }`. Expiry is evaluated after damage application each tick, in ascending instance creation order.

**R-8.2 — Global effect rules.** Status effects have no effect on `DYING` or invulnerable entities. Applying an effect emits `StatusApplied`; expiring one emits `StatusExpired`. Tick damage from a status **is** subject to defender DR and resistance (R-6 steps 4–5) but **not** to attacker pools or crit.

**R-8.3 — Status roster (MVP).** Six effects are implemented: `Burn`, `Slow`, `Shock`, `Poison`, `Freeze`, `Vulnerability`. Definitions:

| Effect | Element | Stacking model | Max stacks | Base duration | Tick interval | Tick damage / effect |
|---|---|---|---|---|---|---|
| Burn | Fire | independent instances | 5 | 4.0 s | 0.5 s | `0.05 × sourcePostMitDamage` per instance, Fire |
| Slow | — | strongest-wins, refresh | 1 | 3.0 s | — | movement speed × (1 − slowMagnitude); default slowMagnitude = `SLOW_DEFAULT_MAGNITUDE = 0.30` |
| Shock (麻痺, Paralysis) | Lightning | independent instances | 3 | 3.0 s | — | `+SHOCK_DAMAGE_TAKEN_PCT = 0.15` damage taken while active; the bearer acts at `SHOCK_PARALYSIS_ACTION_RATE = 0.7` (D-662): movement speed × 0.7 and its attack wind-up, recovery and cooldown timers advance on 7 of every 10 ticks (bosses excepted, R-12.1); on apply, arc to nearest enemy within `SHOCK_ARC_RANGE_M = 4.0` for `SHOCK_ARC_DAMAGE_FRACTION = 0.5` × sourcePostMitDamage, Lightning |
| Poison | Earth | independent instances | 8 | 6.0 s | 1.0 s | `0.03 × sourcePostMitDamage` per instance, bypasses shields (R-7.3) |
| Freeze | Water | refresh + post-immunity | 1 | 1.5 s | — | target cannot move or act; subject to R-8.6 |
| Vulnerability | — | independent, additive | 3 | 6.0 s | — | each stack: `+VULN_DAMAGE_TAKEN_PCT = 0.25` damage taken; effect = `1 + VULN_DAMAGE_TAKEN_PCT × stacks` |

**R-8.4 — Stacking resolution table.** When an instance is applied to an entity that already carries that kind:

| Effect | New application behavior | When at max stacks |
|---|---|---|
| Burn | add a new independent instance | remove the instance with the least remaining ticks, then add |
| Slow | if new magnitude > current, replace magnitude; else keep magnitude, refresh `remainingTicks` to base | n/a |
| Shock | add a new independent instance | remove the oldest; add new |
| Poison | add a new independent instance | remove the oldest; add new |
| Freeze | if target is Freeze-immune, apply Slow (R-8.6) instead; else refresh duration | n/a |
| Vulnerability | add a new independent stack (own timer) | remove the oldest stack; add new |

**R-8.5 — Burn and Poison tick formula.** A tick instance with `sourcePostMitDamage = S`, `stacks` relevant count, applies: Burn tick = `BURN_TICK_FRACTION × S` with `BURN_TICK_FRACTION = 0.05`; Poison tick = `POISON_TICK_FRACTION × S` with `POISON_TICK_FRACTION = 0.03`. `S` is the post-mitigation damage of the instance that applied the effect, captured once at application and never recomputed. Freeze, Slow, Shock, and Vulnerability deal no periodic damage.

**R-8.6 — Freeze immunity.** Directly after a Freeze instance expires on an entity, that entity gains **Freeze Immunity** for `FREEZE_IMMUNITY_S = 3.0` s (a flag, not a status instance). While immune, an incoming Freeze application instead applies Slow (`slowMagnitude = SLOW_DEFAULT_MAGNITUDE = 0.30`, R-8.3; duration = Slow's base 3.0 s per R-8.3) and emits no Freeze. Boss entities and elites use modified values (R-12.10, R-11.18).

**R-8.7 — Shock interactions.** Shock's damage-taken bonus and Vulnerability's bonus are additive within the defender's incoming-damage multiplier set: total incoming multiplier `M = (1 + SHOCK_DAMAGE_TAKEN_PCT × shockStacks + VULN_DAMAGE_TAKEN_PCT × vulnStacks)` with `SHOCK_DAMAGE_TAKEN_PCT = 0.15` (R-8.3) and `VULN_DAMAGE_TAKEN_PCT = 0.25` (R-8.3), applied between pipeline steps 5 and 6 as a distinct stage. It is not a `defenderDR` replacement.
_Why: keeps Shock and Vulnerability orthogonal to armour so their combined effect is legible and testable._

**R-8.8 — Slow interactions.** Multiple Slow sources never stack magnitude; the strongest live magnitude wins. Slow affects enemies, summons, and bosses (unless a boss phase is flagged `slowImmune`). Slow never affects attack intervals or cooldowns; Shock's paralysis (R-8.3) does, and the stronger of it and Slow sets movement speed.

**R-8.9 — Stun.** `Stun` is applied by knockback abilities and heavy boss attacks (R-8.12). A stunned entity cannot move, dash, or fire abilities; its cooldowns continue to tick. `STUN_BASE_DURATION_S = 0.7`, scaled by `(1 - statusResist)` for the player only. Stun is not a stacking status: a new application takes the max remaining duration.

**R-8.10 — Cleanse rules.** `Cleanse` removes: Burn, Poison, Slow, Shock, Vulnerability instances older than `CLEANSE_AGE_GATE_S = 0` (all instances). Cleanse never removes Freeze (Freeze is a hard lock with its own immunity window) and never removes Stun. An entity at `MAX_CLEANSES_PER_SECOND` — there is no cap on cleanse frequency in the MVP; cleanse is applied only by explicit ability effects.

**R-8.11 — Damage-type immunity windows.** Boss `damageCapPerHit` (R-12.10, applied at `R-6.13`'s sub-stage `5c`) and phase i-frames (R-12.5) are evaluated *before* status application; an instance that is capped to 0 deals no damage and applies no status.

**R-8.12 — Player stun sources and immunity.** A boss move with `heavy: true` that hits the player stuns it for `STUN_BASE_DURATION_S × (1 − playerStatusResist)` (R-8.9, R-3.11), taking the longer of that and any stun already running; a player inside an i-frame window on the tick the hit resolves (R-7.5) takes neither the damage nor the stun. A boss move with `heavy: false` never stuns. A `slamZone` eruption (R-12.8) never stuns, and no enemy other than a boss move ever stuns the player. On the tick a stun's count reaches 0 the player becomes immune to stun for `STUN_IMMUNITY_S`, counted in the `Player` row's `stunImmunityTicksLeft` (hashed, R-16.5): a stun applied while that count is above 0 is dropped, as Freeze is during `FREEZE_IMMUNITY_S` (R-8.6). The immunity does not shorten a stun already running and does not change knockback. Only heavy moves stun because only they are guaranteed a full-length telegraph (R-12.6, R-30.4). The acceptance bound is a measurement, not a rule: a player who stands still against either boss through all three phases is stunned for no more than 0.30 of the fight (`tests/headless/stun-lock-probe.test.ts`).

---

## 9. Experience and leveling

**R-9.1 — Orb values by enemy tier.** An enemy death drops one XP orb (rarely more, via `dropCount`). Base value by tier:

| Tier | XP per orb (`xpValue`) | Essence per kill (R-15.2) | Enemy tier score (R-1.13) |
|---|---|---|---|
| Basic | 4 | 1 | 10 |
| Fast | 2 | 1 | 10 |
| Tank | 6 | 2 | 20 |
| Ranged | 4 | 2 | 20 |
| Explosive | 4 | 2 | 20 |
| Elite | 25 | 5 | 100 |
| Mini-boss | 60 | 15 | 500 |
| Guardian | 250 | 50 | 2000 |
| Final boss | 800 | 150 | 10000 |

An orb's value is multiplied by the region XP multiplier `1 + 0.15 × (regionIndex - 1)` and by the active round event's XP multiplier (`SURGE_XP_MULT` during `demon_surge`, `1.0` otherwise; R-19.7) at spawn time.
_Why: Basic `xpValue` is 4 so a kiting player's first level-up (R-9.5, L1→2 = 13 XP) opens within about 13 s (median), measured with `tools/balance-probe.mjs` (`DECISIONS.md` D-52)._

**R-9.2 — Orb pickup.** Orbs are entities on `LAYER_PICKUP` with sphere radius `ORB_RADIUS_M = 0.15`. An orb is collected when its centre is within `pickupRadius` of the player. Base `PICKUP_RADIUS_BASE_M = 2.5`; effective radius `PICKUP_RADIUS_BASE_M × (1 + ΣpickupRadiusPct)`.

**R-9.3 — Drops.** On enemy death the reward step (R-5.14 step 4) creates: XP orb(s) (`dropCount`, default 1) and, with probability `essenceDropChance` (default 1.0), the Essence award is banked directly rather than dropped as an entity. Elites additionally drop a `healGlobe` with `ELITE_HEAL_GLOBE_CHANCE = 0.25` healing `ELITE_HEAL_AMOUNT = 15` HP on pickup.

**R-9.4 — Magnet.** Orbs within the *magnet* radius are pulled toward the player at `MAGNET_PULL_SPEED_MPS = 14.0`, with no orbit, until collected. Magnet radius = `pickupRadius × MAGNET_RADIUS_MULT` with `MAGNET_RADIUS_MULT = 1.0` (magnet radius equals pickup radius unless upgraded). Magnet pull is evaluated before the collection test each tick.

**R-9.5 — XP threshold formula.** XP required to advance *from* level `L` *to* `L+1`:
`xpToNext(L) = floor(XP_BASE × (L ^ XP_EXPONENT) + XP_LINEAR × L)`
with `XP_BASE = 8.0`, `XP_EXPONENT = 1.55`, `XP_LINEAR = 5.0`. Cached in a table at content load. Examples: L1→2 = 13; L10→11 = 8×10^1.55+50 ≈ 8×35.5+50 ≈ 334; L20→21 ≈ 8×104.2+100 ≈ 933.
_Why: the survivor curve wants super-linear but not explosive growth; exponent 1.55 is the minimal shape that keeps early levels fast._

**R-9.6 — Level cap.** `PLAYER_LEVEL_CAP = 50`. At the cap, XP orbs are still collected and award Essence at `XP_ORB_VALUE_TO_ESSENCE = 0.1` Essence per XP, but no level-up occurs.

**R-9.7 — Overflow XP.** XP is never lost. A single orb that crosses one or more thresholds is applied in full; the excess is carried into the next level. If the run ends with XP banked toward an unearned level, that XP does not persist (levels are per-run, not meta).

**R-9.8 — Level-up state machine.** On crossing a threshold:
1. The sim enters `LEVEL_UP` (R-1.14).
2. `LEVEL_UP_GRACE_TICKS = 6` ticks are allowed to elapse so the killing blow and orb collection resolve visually (gameplay systems still run these 6 ticks, per R-14.4).
3. The choice generator (R-9.9) produces `CHOICE_COUNT = 3` candidates.
4. The UI overlay opens; gameplay systems freeze per R-14.4.
5. On selection the upgrade applies (R-10.11), then if another threshold is crossed (multi-level from one orb) the state loops to step 3 immediately with the remaining XP.
6. On the last unspent level, the sim returns to `RUN_ACTIVE`.

**R-9.9 — Choice generation.** The generator builds the candidate pool from all upgrades where `isEligible(playerState)` holds (R-10.6), removes duplicates already offered this screen, then samples without replacement by rarity weight (R-10.5). Candidate order in the UI is ascending by drawn index; ties in weight are broken by ascending `upgradeDefId`. A round-end choice (R-19.9) uses this generator with a restricted pool and a positional composition. *Amended by R-22.17:* the run's first XP level-up screen first places the tree's guaranteed signature upgrades, which consume no random draw.

**R-9.10 — Rerolls, banishes, skips.**
- `REROLLS_BASE = 0`; the Fortune skill line may grant `rerolls`. A reroll regenerates all candidates from the same eligibility set, excluding nothing already seen this screen (reroll is a fresh draw).
- `BANISHES_BASE = 0`; a banish permanently removes one offered upgrade from this run's pool for all future screens.
- **Skip** is always available: skipping banks `SKIP_REFUND_XP = 0` (no XP refund) and grants `SKIP_ESSENCE = 2` Essence. Reroll and banish counts are per-run.
_Why: minimal-MVP choice; reroll/banish are present as settable counts but default to zero so the base loop is a pure three-choice pick._

**R-9.11 — Fewer than three valid choices.** If the eligibility set yields fewer than `CHOICE_COUNT` candidates, the shortfall is filled from the **fallback pool**, in order: (1) any attribute upgrade not yet at max level, drawn by weight; (2) if none, a generic `fallback_heal` upgrade (heals `FALLBACK_HEAL_AMOUNT = 20` HP, no level cap); (3) if the player is at full HP and no attribute remains, a `fallback_essence` choice granting `FALLBACK_ESSENCE_AMOUNT = 10` Essence. The fallback pool can always produce three valid entries because `fallback_essence` has no cap and no eligibility constraint.

**R-9.12 — Level-up during boss fight.** Level-up can occur mid-boss-fight; the boss is frozen per R-14.4 like everything else. No special case.

**R-9.13 — Level-up during `DYING`.** If the player dies while a level-up is queued, the level-up is discarded and the run proceeds to results (R-18.7).

---

## 10. Upgrade system

**R-10.1 — Upgrade categories.** Five categories exist (init brief §5.3): `NewAbility`, `AbilityUpgrade`, `Attribute`, `Passive`, `Special`. Category determines which slot accounting applies (R-10.9).

**R-10.2 — Rarity tiers.** Four tiers: `Common`, `Rare`, `Epic`, `Legendary`. Rarity scales the magnitude of the upgrade's effect and its eligibility weight; it is not the only source of interesting choices (init brief §5.4) — upgrades also differ by which mechanic they touch.

**R-10.3 — Rarity drop weights.** Base weights, adjusted by player level `L`:
| Tier | Base weight | Level term |
|---|---|---|
| Common | `w_c = 60` | constant |
| Rare | `w_r = 25` | `+ 0.20 × L` |
| Epic | `w_e = 12` | `+ 0.10 × L` |
| Legendary | `w_l = 3` | `+ 0.05 × L` |

**R-10.4 — Luck / Fortune modifier.** The `fortune` stat (default 0) multiplies the non-common weights: for `t ≠ Common`, `w_t' = w_t × (1 + FORTUNE_WEIGHT_COEF × fortune)` with `FORTUNE_WEIGHT_COEF = 0.10`. Weights are clamped to `≥ 0`, then normalized to a probability vector. `w_c` is not modified by fortune.
_Why: minimal-MVP choice — luck shifts rarity, never guarantees it, so luck does not trivialize the pool._

**R-10.5 — Draw algorithm.** For each of the `CHOICE_COUNT` draws: build the normalized weight vector over the current eligible pool, draw uniform `u ∈ [0,1)` from `STREAM_CHOICE`, walk the cumulative distribution in ascending `upgradeDefId`, take the first tier whose cumulative ≥ u, then within that tier draw uniformly among its eligible upgrades by ascending id. Remove the drawn upgrade from the pool and repeat.

**R-10.6 — Eligibility predicates.** An upgrade is eligible iff **all** hold:
- category prerequisites met (R-10.10);
- its `requiredAbility` (if any) is owned at `≥ requiredAbilityLevel`;
- its slot category has a free slot, or it is an upgrade to an already-owned ability;
- it is not at its level cap (R-10.8);
- it is banished-out is false (R-9.10);
- it is `characterCompatible` with the current creature (`compatibleTags` intersects the creature's tags or is `["any"]`).
**Amendment (`DECISIONS.md` D-568): the slot bullet.** A `NewAbility` upgrade passes the slot predicate whether or not an active slot is free: with every active slot full it replaces a skill (R-10.9's amendment). Passive upgrades keep the free-slot test.

**R-10.7 — Level-up upgrade semantics.** Selecting an upgrade applies its effect immediately and atomically at the start of the next tick; effects that alter stats recompute derived stats before the next damage resolution.

**R-10.8 — Level caps.** `ABILITY_LEVEL_MAX = 5` (evolved abilities may set `6` when the evolution def says so). Attribute upgrades cap at `ATTRIBUTE_LEVEL_MAX = 10`. Passive upgrades cap at `PASSIVE_LEVEL_MAX = 8`. Special upgrades are single-level (`max 1`) unless the definition overrides.

**R-10.9 — Slot-limit behavior.** On drawing a `NewAbility` upgrade when `SLOTS_ACTIVE_MAX` is full, the upgrade is ineligible and skipped (never offered). When the offered ability is applied, it fills the lowest free slot index. Reaching a new ability level (via `AbilityUpgrade`) does not consume a slot. Passive upgrades consume passive slots the same way. There is no "swap" UI in the MVP.
**Amendment (`DECISIONS.md` D-568, the owner's ruling; it reverses "no swap UI in the MVP" and "ineligible and skipped" above): replacing a skill.** While every active slot is full, a `NewAbility` upgrade stays eligible (R-10.6's amendment) and its R-10.5 weight is unchanged. Applying it while full needs a *replace target*: an active slot index in `1..SLOTS_ACTIVE_MAX − 1`. Index 0 holds the basic attack (R-5.1, R-20.6) and is never a target. The ability in the target slot is removed, and with it its level, its cooldown and the effect of its tree tunings (R-22.16, which apply per ability id). The new ability takes that slot at level 1 with a ready cooldown (R-5.17's amendment). An apply of a `NewAbility` while full with no target, a target outside that range or an empty slot, and an apply of any other upgrade that names a target, are refused: the offer stays open and no level is consumed. The replaced ability does not come back in the run: its `NewAbility` record stays at its applied count of 1 (R-10.8), and its `AbilityUpgrade` fails `abilityOwned` (R-10.10). Replacing an evolution ingredient disarms that recipe (R-10.12); an evolved ability can be replaced and is lost. No event is added: `UpgradeApplied` (R-10.11) and the projected slots carry the change.

**R-10.10 — Prerequisites.** `UpgradeDef.prerequisites` is a list of `{ kind: "abilityOwned" | "abilityLevel" | "upgradeCount" | "playerLevel", ref, value }`; all must hold. Evolution prerequisites are expressed as ingredient abilities + levels + a required passive (R-10.12).

**R-10.11 — Application.** `applyUpgrade(world, upgradeDef, choice)`: mutate the relevant slot/stat, emit `UpgradeApplied`, recompute derived stats (max health, max speed, crit, DR, damage pools), and, for evolutions, run R-10.12. Application is idempotent-guarded by a per-run applied-count map.

**R-10.12 — Evolution system.** An evolution is a `Special` upgrade with a recipe. Recipe shape: `{ outputAbilityDefId, ingredients: [{ abilityDefId, minLevel }], requiredPassives: [passiveDefId], }`. Example: `cinder_bolt@5` + `flame_core` → `inferno_maelstrom` (the init brief §5.5 fireball example, as shipped). An evolution is eligible only when every ingredient is owned at ≥ its `minLevel` and every `requiredPassives` entry is owned at ≥ 1. Applying an evolution:
1. Consumes the ingredient abilities (their slots are freed).
2. Places the output ability in the lowest freed slot at the output's starting level (the evolution def declares `outputStartLevel`, default 1).
3. Marks the output as `evolved = true`, which unlocks its `ABILITY_LEVEL_MAX_EVOLVED = 6` and replaces its targeting/AoE/status behaviour with the evolution def's overrides.
4. An evolution "meaningfully alters behavior, targeting, area, status effects, or visuals — not simply damage" (init brief §5.5); the definition must supply at least one behavioural override, and the content schema validator rejects evolutions that only change numbers.
Slot accounting after evolution: net slot usage strictly **decreases by (ingredients − 1)**, so an evolution can never exceed the active slot cap.

**R-10.13 — Build archetypes.** The upgrade pool must support the eight archetypes in init brief §5.5 via `synergyTags` on upgrades (`element:fire`, `element:water`, `element:lightning`, `element:earth`, `element:shadow`, `element:physical`, `crit`, `summon`, `sustain`, `mobility`, `area`, `dot`, `multiElement`; `DECISIONS.md` D-480). Synergy tags drive eligibility weighting (an upgrade whose tag matches an already-owned upgrade's tag receives `SYNERGY_WEIGHT_MULT = 1.5` on its weight, applied before normalization). Tags do not gate eligibility.

**R-10.14 — Data-driven requirement.** Every upgrade, evolution, and effect is a content record validated against the schema in `11-content-schemas.md`. No upgrade may be implemented as a special-case branch in a system.

**R-10.15 — MVP content counts.** The MVP ships exactly `MVP_STANDARD_ABILITY_COUNT = 8` standard abilities and `MVP_PASSIVE_UPGRADE_COUNT = 5` passive upgrades (init brief §20.1). These are **scope ceilings, not behaviour**: they bound what content is authored for the MVP, and are the numbers the Phase-2/3 exit gates check (init brief §21). This does not cap the *catalogue size* of a future phase — added content is a scope decision (init brief governs scope, `AGENTS.md` §1), and this rule is amended by appending, never by inserting.
**Clarification (`DECISIONS.md` D-92): the 8 standard abilities include the three creatures' starters.** The shipped pool is 8 standard abilities in all, and the three starting abilities (R-5.2) are among them; ultimates (R-5.15) remain separate per-creature records. A level-up or round offer is drawn from this pool (R-9.9) and must never be empty: a test must show that over a full run, Classic to its final boss and Survival to its first periodic boss, every offer the player is shown has at least one candidate. The same test records, per offer, how many slots R-9.11's fallback pool filled, and reports that figure in its output without gating on it, so the owner can see how often the content runs short. If an offer is ever empty, the fix is three more standard abilities, which is a scope decision for the owner (init brief §20.1), not a change to this count.
For avoidance of doubt, `MVP_STANDARD_ABILITY_COUNT` counts **standard** abilities only (the three starters among them, D-92) and excludes the creatures' ultimates (R-5.15), which are per-creature records rather than the shared pool. `SLOTS_ACTIVE_MAX = 4` (R-5.1) and `SLOTS_PASSIVE_MAX = 6` (R-5.1) are runtime slot caps and are independent of these counts — a run uses at most 4 of the 8 standard abilities and at most 6 passives total including passives from other sources.

---

## 11. Enemies, AI, and spawning

**R-11.1 — Archetype roster (MVP).** Five basic types, two elites, one Guardian, one final boss (init brief §20.1). The full brief archetype list (init brief §6.1) maps as:

| Archetype | Behavior module | Notes |
|---|---|---|
| Basic (`basic_crawler`) | `pursue_melee` | approaches and attacks |
| Fast (`fast_skitter`) | `pursue_melee` (fast) | high speed, low health |
| Tank (`tank_bulwark`) | `pursue_melee` (slow) | slow, high health |
| Ranged (`ranged_spitter`) | `kite_ranged` | maintains distance, fires projectiles |
| Explosive (`explosive_bloom`) | `rush_detonate` | rushes, detonates near the player |
| Elite (`elite_alpha`) | varies | enhanced stats + one special mechanic |
| Mini-boss | `pattern_scripted` | **post-MVP**; listed for completeness, no MVP spawns it |
| Guardian (`guardian_rootbeast`) | boss FSM (R-12) | regional boss |
| Final boss (`finalboss_rootheart`) | boss FSM (R-12) | multi-phase |

**R-11.2 — Archetype stats.** Base values at region index 1, no scaling. `spawnCost` is the spawn-budget unit cost (R-11.13).

| Archetype | maxHealth | moveSpeed (m/s) | damage | attackRange (m) | attackInterval (s) | spawnCost | capsule r×h (m) | element |
|---|---|---|---|---|---|---|---|---|
| basic_crawler | 20 | 3.0 | 6 | 1.4 | 1.2 | 1 | 0.4 × 1.2 | Physical |
| fast_skitter | 12 | 5.0 | 4 | 1.2 | 0.9 | 1 | 0.35 × 1.0 | Physical |
| tank_bulwark | 60 | 2.0 | 12 | 1.8 | 1.8 | 3 | 0.55 × 1.6 | Physical |
| ranged_spitter | 16 | 2.6 | 7 | 12.0 | 1.5 | 2 | 0.4 × 1.3 | Earth |
| explosive_bloom | 14 | 4.2 | 22 (detonation) | 2.0 (detonation) | — | 2 | 0.45 × 1.1 | Fire |
| elite_alpha | base archetype × `ELITE_STAT_MULT` (R-11.18, `DECISIONS.md` D-480) | | | | | | | |
| guardian_rootbeast | 2400 | 3.2 | 26 | 3.0 | 1.6 | — | 1.6 × 3.4 | Earth |
| finalboss_rootheart | 4200 | 3.6 | 34 | 4.0 | 1.5 | — | 2.0 × 4.2 | Shadow |

The `elite_alpha`, `guardian_rootbeast` and `finalboss_rootheart` rows follow the shipped content (`DECISIONS.md` D-480): `elite_alpha` has no absolute stats (R-11.18 is its only definition), and each boss row's maxHealth, moveSpeed, damage and capsule are its `BossDef` record's values.

All non-boss archetypes are subject to region/pass scaling (R-11.6).

**R-11.3 — Behavior modules.** Modules are registry-keyed factories (`kind → factory(ctx)`), per charter §2.4. MVP modules: `pursue_melee`, `kite_ranged`, `rush_detonate`, `flee_low_hp` (the Gilded Imp, R-19.7), `pattern_scripted` (used only by mini-bosses, post-MVP), plus the boss FSM. Behaviors may be composed: `elite_alpha` = base archetype behavior + exactly one `EliteModifier` (from region 2 on, two — R-11.26).
_The modifier an elite carries is drawn from `STREAM_SIM` when the spawn drain realises the elite, one draw per elite whose pool holds a shipped modifier, in request order (R-16.4); `R-11.26`'s second modifier is the next entry in this list after the drawn one (wrapping, as R-11.26 says) — derived, never drawn, so the one draw stays._

**R-11.4 — AI capability list.** Each behavior may use: player detection, target tracking, steering, local avoidance, attack-range check, attack cooldown, special-ability activation, stagger/hit reaction, death/reward drop. Full pathfinding is **not** used for basic enemies (init brief §6.2); the MVP uses steering + direct pursuit + local avoidance only. **Amended by D-672:** an enemy or boss whose straight route to its target crosses a blocked cell of the static nav grid follows a coarse flow field (`sim/ai/flow-field`) instead; no per-entity pathfinding, one shared field per tick-15 refresh. **Amended by D-694:** the grid is 2 m and a cell is blocked when its centre lies in a solid grown by 1.2 m (3.2 m for the boss field); only a walker whose target is the field's goal follows it.

**R-11.5 — Difficulty scalar.** `D = (1 + t / SPAWN_RAMP_TIME_S) × regionMult × roundMult × levelMult × difficultySetting` where:
| Factor | Formula | Constant |
|---|---|---|
| time ramp | `1 + t / SPAWN_RAMP_TIME_S` | `SPAWN_RAMP_TIME_S = 120.0` |
| region | `1 + 0.25 × (regionIndex - 1)` (Classic); `1.0` (Survival) | — |
| round | `1 + ROUND_DIFFICULTY_STEP × (waveIndex - 1)` while a wave region's wave is running or just completed; `1.0` in every other state (R-11.22) | `ROUND_DIFFICULTY_STEP` |
| player level | `1 + 0.02 × (playerLevel - 1)` | — |
| setting | `1.0` Normal; `0.5` Easy; `1.25` Hard | `DIFFICULTY_SETTING_MULT_EASY`, `DIFFICULTY_SETTING_MULT_NORMAL`, `DIFFICULTY_SETTING_MULT_HARD` |

`t` is `runTimeS` (R-1.15). `D` is clamped to `[DIFFICULTY_MIN = 0.8, DIFFICULTY_MAX = 6.0]`.

**Amendment (`DECISIONS.md` D-569):** `DIFFICULTY_SETTING_MULT_EASY` is `0.5`, the value at which the Easy no-build target of R-11.25 is met. While the unclamped product is below `DIFFICULTY_MIN` (early region 1 on Easy) `D` is the clamp's `0.8`, so the Easy multiplier acts once the other factors lift the product past it.

_Why: `DIFFICULTY_MAX = 6.0` is the cap at which a bot-driven Classic run on all three settings reaches a legal victory (`tools/balance-probe.mjs`, `DECISIONS.md` D-448). A late encounter reads at most `D = 6.0` through R-11.6 and R-12.11; the ramp factors still lift `D` to the cap, and R-18.19's late-Survival plateau follows the same value._

**R-11.6 — Stat scaling.** Enemy maxHealth scales with `D` as `maxHealth × (1 + 0.6 × (D - 1))`; enemy damage scales as `damage × (1 + 0.35 × (D - 1))`; move speed scales as `moveSpeed × (1 + 0.05 × (D - 1))` capped at `ENEMY_SPEED_CAP_MPS = 9.0`. Attack intervals do not scale below `ENEMY_ATTACK_INTERVAL_FLOOR_S = 0.35`.

**R-11.7 — Aggro and detection.** An enemy transitions `IDLE → ALERT → CHASE → ATTACK` (and `RANGED_KITE` for the ranged module). Detection radius `ENEMY_DETECT_RADIUS_M = 30.0`; once alerted, aggro persists until the player leaves `ENEMY_AGGRO_LEASH_M = 70.0` m, at which point the enemy returns to `IDLE` and its spawn anchor. Detection ignores line of sight in the MVP (open arenas). Aggro state changes are evaluated every `AI_THINK_INTERVAL_TICKS = 6` ticks per enemy, staggered by `entityIndex % AI_THINK_INTERVAL_TICKS` so think-cost is spread across ticks.
_Why: staggering avoids a single-tick think spike with 250 enemies alive._

**R-11.8 — Movement model (steering).** Enemy movement is: desired direction to the target, plus local avoidance, plus separation.
- `desired = normalize(targetPos - pos)` (or its inverse for kiting).
- **Separation** from other enemies within `SEPARATION_RADIUS_M = 0.9` m: sum of unit repulsion vectors scaled by `SEPARATION_STRENGTH = 2.5`.
- **Local avoidance** of `LAYER_WORLD` obstacles: sample a forward probe of `AVOID_PROBE_M = 1.0` m; if blocked, add a tangential steering component toward the freer side.
- Final velocity = `normalize(desired + separation + avoidance) × moveSpeed`, integrated with the same `moveTowards` acceleration model as the player using `ENEMY_ACCEL_MPSS = 24.0`.

**R-11.9 — Attack rules.** An enemy attacks when `distanceTo(target) ≤ attackRange + RANGE_EPSILON_M` and its attack cooldown is ready and it is in `CHASE`/`ATTACK`. Attacks resolve in R-11.10.

**R-11.10 — Enemy attack resolution.** Melee attacks apply an instantaneous damage instance to the player (no projectile) with a windup telegraph of `ENEMY_MELEE_WINDUP_S = 0.35` s during which the enemy is committed. Ranged attacks spawn a projectile per R-5.8. Explosive enemies run `rush_detonate`: on reaching `detonationRadius = 2.0` m, they wind up `EXPLOSIVE_FUSE_S = 0.8` s (visual telegraph), then detonate for `damage` in a `EXPLOSIVE_RADIUS_M = 3.5` m circle and die (self-kill counts as a normal death for reward purposes, awarding XP/Essence).

**R-11.11 — Stagger / hit reaction.** Melee and large hits apply a hit-stagger of `HIT_STAGGER_S = 0.12` s to basic enemies (interrupts wind-up), scaled by the enemy's `poise`. Tanks and elites resist stagger (`poise ≥ 1` ignores stagger). Stagger never cancels an already-active damage frame. A hit staggers only if its final damage is `≥ STAGGER_MIN_HIT_FRAC` × the target's max health (`STAGGER_MIN_HIT_FRAC = 0.25`); smaller hits never stagger, so sustained small hits cannot hold a basic enemy frozen.

**R-11.12 — Spawn budget concept.** The spawn system maintains a **budget accumulator** in points. Each tick it adds `spawnBudgetRate(t)` points (R-11.13) and spends them to spawn enemies while `aliveEnemies < MAX_ENEMIES_ALIVE` and the accumulator can afford the cheapest gated archetype.

**R-11.13 — Spawn rate formula.** `spawnBudgetRate(t) = SPAWN_BASE_RATE × D` with `SPAWN_BASE_RATE = 0.45` points/s (so at `D = 1`, 0.45 points/s ≈ one basic enemy per 2.2 s). `D` is R-11.5. The accumulator is clamped to `SPAWN_BUDGET_BACKLOG_MAX = 20` points; excess is discarded (never banked past the cap).
_Why: `SPAWN_BASE_RATE = 0.45` (0.8 until the spawn ring began following the player (R-11.15), which made every wave land on the player and so needed the rate back down; 0.6 until D-672, which raised it when the main arenas grew to 240 m and the bot could kite twice as far; 0.5 until D-663, which raised it when enemies began walking round tall platforms) is the rate at which, with the director's wave clock restarted in every region (R-13.5), the play bot's whole Classic runs meet R-11.25's Normal targets on seeds 1 to 80 (`tools/balance-probe.mjs --mode bot`, `DECISIONS.md` D-569); it is the one easing lever measured there that also thins region 1, where the earlier 0.7 was sized against regions 2 and 3 that the director left empty. `ROUND_DIFFICULTY_STEP`, the archetype unlocks (R-11.23) and `D`'s time ramp (R-11.5) still raise the pace each round._
_Why: backlog cap bounds a post-pause burst; it is the spawn analogue of the accumulator clamp in R-14.2._

**R-11.14 — Hard caps.** `MAX_ENEMIES_ALIVE = 250`, counted over the rows of the `Enemy` store: summons stay outside it (`R-5.16` excludes them and they take no `Enemy` row), while a materialised boss is inside it — the moment `R-1.8`'s gate encounter is materialised the boss takes an `Enemy` row of its own, so `R-12.1`'s single-entity encounter occupies one of the 250. When at cap, no spawns occur and the accumulator holds (clamped). Pool capacity `POOL_ENEMY_CAPACITY = 320`. `MAX_PROJECTILES_ALIVE = 900`; at cap, new projectile spawns are dropped (oldest player-faction projectile is not recycled — new spawn is simply dropped) and the event is counted for profiling.
_Why this reads as a count and not as a qualifier: a started boss takes its own `Enemy` row (`sim/spawn/boss-materialisation`), so the count must include it; a qualifier such as "non-summon, non-boss" would misdescribe the code. The cap, pool and projectile values are defined by the rule text above; summons stay outside the count._
_The alternative reading — a count that honours the `countsTowardConcurrency` flag authored on every `EnemyDef`, which would put the boss back outside the 250 — is a design change, not a wording one: no counter reads that flag today, so honouring it means changing the count's own module and re-deriving `R-16.5`'s state hash. It is an **open gap for the owner** (`src/content/balance/caps.ts` records the flag as unconsumed), not silently adopted._

**R-11.15 — Spawn placement.** A spawn picks a `spawnAnchor` or a ring position:
- **Ring spawn** (default): a point at distance `SPAWN_RING_MIN_M = 18.0` to `SPAWN_RING_MAX_M = 30.0` m from the player, uniformly random in angle (stream `STREAM_SIM`), rejected if inside an obstacle or outside arena bounds; up to `SPAWN_PLACEMENT_MAX_TRIES = 8` tries, after which the anchor list is used.
- **Anchor spawn**: nearest ranked `spawnAnchor` to the player within `SPAWN_ANCHOR_MAX_M = 45.0` m.
Never spawn within `SPAWN_MIN_PLAYER_DIST_M = 15.0` m of the player. If no valid placement after all tries, the spawn is skipped this tick (R-18.3).

**R-11.15 amendment (`DECISIONS.md` D-529): the ring direction is a table entry.** The ring picks one of `core/math`'s 1,024 unit-circle directions (a table built with `+ - * /` only) instead of computing `cos` and `sin` of a drawn angle: the point becomes an enemy's position, which the physics engine resolves, so it must not come from a platform-divergent function (R-16.6's platform-safe set). The draw count is unchanged: one `STREAM_SIM` draw selects the direction, one the radius, per attempt.

**R-11.16 — Archetype selection.** The spawn system picks which archetype to spawn by weighted table:
| Weight key | basic | fast | tank | ranged | explosive |
|---|---|---|---|---|---|
| `regionIndex 1` | 40 | 25 | 15 | 15 | 5 |
| `regionIndex 2` | 30 | 25 | 20 | 15 | 10 |
| `regionIndex 3 (final)` | 25 | 25 | 25 | 15 | 10 |
| Survival | 35 | 25 | 15 | 15 | 10 |

Weights are then gated: an archetype is only spawnable once `runTimeS ≥ ARCHETYPE_UNLOCK_S` (all 0 in the MVP), once `roundIndex ≥` its unlock round (R-11.23), and if the accumulator can afford its `spawnCost`.
_Why: raw spawn weights rather than a bespoke wave-script per region keeps the spawn table a single data-driven constant set (init brief §6.3 "explicit spawn budgets")._

**R-11.17 — Wave budget interaction.** During a wave, the budget accumulator is *throttled* rather than replaced: the wave's spawn multiplier `waveSpawnMult` = `1.0` for waves 1–4 and `ELITE_WAVE_BUDGET_MULT = 1.5` for wave 5 (R-1.7). Effective rate is `spawnBudgetRate(t) × waveSpawnMult × eventSpawnMult`, where `eventSpawnMult` is `SURGE_SPAWN_MULT` while `demon_surge` is active (R-19.7) and `1.0` otherwise. A Swarm challenge adds one more factor, `spawnRateMult` (R-1.20; `1.0` with no challenge). Between waves the rate drops to 0 for `INTER_WAVE_PAUSE_S = 3.0` s to let orbs be collected.

**Amendment (`DECISIONS.md` D-569):** the wave clock that sets `waveSpawnMult` and the pause is the spawn director's, restarted at wave 1 with no pause and no pending elite at every region transition (R-13.5), region 3 included (R-1.5, R-1.6). Once its fifth wave has run, the rate is 0 until the next transition. R-11.22's `roundMult` is `1.0` throughout region 3, which has no stage-machine waves, so there the director's waves are throttled by `waveSpawnMult` alone. The banked accumulator is not region-scoped and carries over the transition, clamped as R-11.13 says.

**R-11.18 — Elite promotion.** Elites are spawned directly on the **elite wave** (R-1.7) and, with probability `ELITE_RANDOM_CHANCE = 0.02` per normal spawn, a normal spawn is promoted to `elite_alpha` carrying the base archetype's stats × `ELITE_STAT_MULT = 3.0` (health and damage; speed ×1.0). Elite HP scales additionally with `D` per R-11.6. Elites use `FREEZE_IMMUNITY_ELITE_S = 5.0` s and `poise = 1` (stagger-immune).

**R-11.19 — Mini-boss.** `Mini-boss` is declared in the archetype list for completeness but **no MVP encounter spawns it**; it is deferred (see Deferred). It carries no MVP constants beyond the R-9.1 tier row used by the spawn/score code paths.

**R-11.20 — Elite count and composition (resolves the R-11.1/§Deferred gap).** The MVP has exactly `ELITE_TYPE_COUNT_MVP = 2` elite types: `elite_alpha` (promotion-derived) and `elite_stormshell` (fixed-stat). Both are **elite records**, not base archetypes, and both compose as `base archetype behavior + exactly one EliteModifier` (R-11.3; from region 2 on, two — R-11.26), carry `poise = 1` (R-11.11), and use `FREEZE_IMMUNITY_ELITE_S = 5.0` s (R-11.18).
Elite type selection is deterministic and total:
- **Elite wave (R-1.7):** each forced elite spawn (R-11.18) selects its type by the weighted table below, drawn from `STREAM_SIM`. There is no region or run-time gating in the MVP.
- **Random promotion (R-11.18):** a promoted spawn is always `elite_alpha`; `elite_alpha` is the promotion carrier for every base archetype.
- If a selected elite type is absent from the active content registry, the spawn falls back to `elite_alpha`; if it too is absent, promotion is skipped and the normal spawn proceeds (R-18.14).

| Elite type | Origin | Stats | Selection weight |
|---|---|---|---|
| `elite_alpha` | promotion of any base archetype (R-11.18) | base archetype stats × `ELITE_STAT_MULT = 3.0` | `ELITE_ALPHA_WEIGHT = 60` |
| `elite_stormshell` | fixed-stat elite | absolute values in its record's `baseStatOverride`, then scaled by `D` (R-11.6) | `ELITE_STORMSHELL_WEIGHT = 40` |

_Why: R-11.1 counts two elite **types** while R-11.3 constrains how an elite **composes**; those are orthogonal and were never in conflict. This rule is the selection path that makes the count reachable._

**R-11.21 — Anchor placement for a one-shot spawn.** `R-11.15`'s anchor branch names the *nearest* ranked `spawnAnchor` to the player within `SPAWN_ANCHOR_MAX_M`, gives the floor as unconditional (*"Never spawn within `SPAWN_MIN_PLAYER_DIST_M = 15.0` m of the player"*), and gives the recovery as *"the spawn is skipped this tick (R-18.3)"*. **That recovery assumes a spawn that retries**: the director's spawn runs every tick, so a skipped placement is retried on the next one.

**A one-shot spawn has no next tick.** A gate boss is materialised on exactly one tick — `R-1.8` gives one gate one encounter, and the encounter store is the guard that makes the start once per encounter. When such a spawn's nearest eligible anchor falls inside the floor, "skip this tick" does not defer the placement; it **cancels** it, and the boss is materialised with no position: absent from the spatial grid, unreachable by the player, and `R-1.8`'s gate can never open.

This rule fixes that case. For a spawn that will not be retried, the anchor search **continues past a floor-violating anchor** and selects the nearest remaining anchor that:

- lies within `SPAWN_ANCHOR_MAX_M` of the player (`R-11.15`'s own window, unchanged); and
- clears `SPAWN_MIN_PLAYER_DIST_M` (`R-11.15`'s floor, **unchanged and never waived**).

If no anchor satisfies both, the placement still fails and the spawn is skipped as `R-11.15` states — the search continues, but the floor is never crossed to satisfy it. Selection remains the *nearest* qualifying anchor, with an exact tie resolving to the lower-ranked one, so the choice is a pure function of the authored anchor set and the player's position with no RNG and no sort.

_Why: this is a rulebook silence, not a contradiction (`AGENTS.md` §8). Measured at region 2's gate, the player stands at `(23.379, −23.379)`, whose **nearest** anchor `(30, −10)` is `14.92` m away — inside the 15 m floor. Under a strict nearest-only reading the Guardian would be materialised with no `Transform` row and the run would stall in `GATE_ENCOUNTER` forever. The departure from the director path is exactly one step — the search does not stop at the first rejected anchor — which is precisely the retry a one-shot caller cannot perform. No constant changes, no cap is raised, and the floor is absolute in both readings._

_This rule adds no new constant and does not restate any existing value. It applies to any spawn the design does not retry; today that is `R-1.8`'s gate-boss materialisation, and the director's own `R-11.15` path is unchanged by it._

**R-11.22 — Round difficulty factor.** `roundMult = 1 + ROUND_DIFFICULTY_STEP × (waveIndex − 1)` while the stage machine is in `WAVE_ACTIVE` or `WAVE_COMPLETE` of a wave region (R-1.6), with `waveIndex` the stage machine's 1-based wave; in every other state — region 3, a gate encounter, the boss intro, Survival — `roundMult = 1.0`. `ROUND_DIFFICULTY_STEP = 0.05`. The factor multiplies into `D` (R-11.5), so every later round meets more demons (R-11.13: spawn rate scales with `D`) and stronger demons (R-11.6) with no second formula.
- A gate boss reads `D` at encounter start (R-12.11), which is outside a wave, so `roundMult = 1.0` there and **R-12.11's boss scaling is unchanged by this rule**.
- Survival has no waves, and its `D` already ramps with `runTimeS` (R-11.5): a round-indexed term would count the time ramp twice, so it keeps `roundMult = 1.0`.
- R-13.3's clause stands: `roundMult` is a wave term, declared in R-11.5 and here, not a hidden per-region multiplier.
_Why: R-11.5 steps difficulty per region only, so wave 5 of a region plays like wave 1. A within-region step makes each round measurably harder; at the final wave of region 2 the product `regionMult × roundMult` equals region 3's `regionMult`, so the Classic climb has no flat region._

**R-11.23 — Archetype unlock by round.** Each spawnable archetype has an unlock round. The R-11.16 weight row of the current region or mode is restricted to archetypes whose unlock round is `≤ roundIndex` (R-19.1) and renormalised over that set, walking ascending archetype id (R-16.4). The set is never empty because `basic_crawler` unlocks at round 1.

| Archetype | Unlock round |
|---|---|
| `basic_crawler` | `ARCHETYPE_UNLOCK_ROUND_BASIC = 1` |
| `fast_skitter` | `ARCHETYPE_UNLOCK_ROUND_FAST = 2` |
| `ranged_spitter` | `ARCHETYPE_UNLOCK_ROUND_RANGED = 3` |
| `tank_bulwark` | `ARCHETYPE_UNLOCK_ROUND_TANK = 4` |
| `explosive_bloom` | `ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE = 5` |

_Why: a new demon type arriving every round for the first five rounds is the visible half of "each round brings more demons" (R-11.22 is the numeric half). `ARCHETYPE_UNLOCK_S` (R-11.16) is unchanged and stays 0._

**R-11.24 — Round burst.** At each round start (R-19.2) the spawn accumulator gains `ROUND_BURST_BASE_POINTS + ROUND_BURST_STEP_POINTS × (roundIndex − 1)` points. The R-11.13 backlog clamp applies after the addition, so the burst never exceeds `SPAWN_BUDGET_BACKLOG_MAX`, and the R-11.14 caps still hold (at cap, spawns pause). The burst is spent by the ordinary director path (R-11.15 placement, `STREAM_SIM`): it draws nothing of its own. `ROUND_BURST_BASE_POINTS = 4`, `ROUND_BURST_STEP_POINTS = 1`.

**R-11.25 — Difficulty calibration targets.** *(owner-to-confirm, `DECISIONS.md` D-569)* R-11.5's formula and the values it feeds are calibrated against whole Classic runs played by the P2 gate's play bot (`tests/harness/play-bot.ts`, `driveRun`, at most 100,000 ticks a run) as Maren, over seeds 1 to 80, a contiguous range fixed before measuring. The setting is Normal unless a bullet names another. A run's win counts only when it ends in victory; a run that dies or reaches the tick cap does not. `tools/balance-probe.mjs --mode bot` measures them.

- **No build** (no tree points, no gear: `createRunSim` with neither `allocatedNodes` nor `equippedGear`): the win rate is at most `DIFFICULTY_TARGET_NOBUILD_WIN_MAX = 0.10`.
- **Mid build** (`tests/harness/mid-build.ts`: the first 25 of `TREE_POINTS_MAX` tree points of the class's witness order in `tests/harness/tree-fill.ts`, and one Rare item at +5 in every slot the class holds): the win rate is in `[DIFFICULTY_TARGET_MIDBUILD_WIN_MIN = 0.25, DIFFICULTY_TARGET_MIDBUILD_WIN_MAX = 0.50]`.
- **Easy, no build:** the win rate is in `[DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MIN = 0.25, DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MAX = 0.50]`, so Easy stays a start a new player without gear can win.
- **Order:** for each build, the Easy win rate is at least the Normal one and the Normal one at least the Hard one.
- **Challenges** (R-1.17): with the mid build, Brutal and Swarm each lower the win rate by at least `CHALLENGE_WIN_DROP_MIN = 0.10`, compared seed by seed with the same seeds played without them. They are the pressure challenges (R-1.20), the two built as difficulty raisers; Gauntlet combines both, and Iron Diet and Carnival are not built to raise difficulty (Carnival turns losses into wins), so the target does not hold them. *(owner-to-confirm, `DECISIONS.md` D-569)* R-20.2's amendment (`DECISIONS.md` D-604) applies the mid-build band to the Warrior.

**R-11.26 — Dual modifiers from region 2 on.** *(owner-to-confirm, `DECISIONS.md` D-601)* An elite realised in a region whose index is at least `DUAL_MODIFIER_REGION_MIN = 2` carries two `EliteModifierDef`s instead of one; Survival's region index is 0 (`06` §8.3), so a Survival elite carries one. The two are the drawn one (R-11.3) and the next entry after it in the elite's pool list — the list R-11.3's draw indexes: the `ELITE_MODIFIER_DEFS` indices of the pool's shipped modifiers, ascending by registry index, each listed once — wrapping from the last entry to the first. The second is derived from that list, never drawn, so R-11.3's one `STREAM_SIM` draw per elite stays. The generic applier reads the pair through one decode (content over special cases, charter §2.4): the armours add (R-6.4), the speed and attack-interval factors multiply as factors (`(1 + a)(1 + b) − 1`) and R-11.6's floor still applies to the product, and the on-death burst fires if either side declares one (the drawn side's burst when both do). The code's decoder derives the second record from the pool list, so the column carries one value and two runs agree on which enemies carry the pair (R-16.5).

---

## 12. Boss encounters

**R-12.1 — Boss entity.** A boss is an entity with a `BossPhase` component, its own dedicated HP bar (HUD), a phase FSM (R-12.3), and `poise = ∞` (never staggered). Bosses are immune to Slow, Freeze, Shock-vulnerability-stacking in the sense that R-12.10 governs; see R-12.10 for the precise windows.

**R-12.2 — Boss state machine (top level).** States: `DORMANT → INTRO → ACTIVE → PHASE_TRANSITION → ACTIVE → … → DEAD`. `DORMANT` exists until the encounter trigger (region gate) fires. `INTRO` runs the framing (R-12.9). `ACTIVE` runs the selected phase's attack script. `DEAD` runs `DEATH_DURATION_S` then despawns and resolves gate rewards.

**R-12.3 — Phases.** Every boss has up to `BOSS_PHASE_COUNT = 3` phases. Transitions at HP thresholds `BOSS_PHASE_THRESHOLDS = [0.66, 0.33]` of max HP: crossing `≤ 0.66` → phase 2; crossing `≤ 0.33` → phase 3. Thresholds are checked after each damage application (post step 5), never more than one transition per tick, and each transition is entered only once (monotonic phase index).

**R-12.4 — Phase behaviour.** Phase 1: basic attacks + minor enemy summons. Phase 2: adds area attacks, ground hazards, increased attack frequency. Phase 3: enrage (R-12.7), a signature attack, and shorter recovery windows. Attack frequencies multiply by `BOSS_PHASE_ATTACK_SPEED_MULT[2] = 1.25` and `[3] = 1.5`; recovery windows multiply by `BOSS_PHASE_RECOVERY_MULT[2] = 0.85` and `[3] = 0.65`.

**R-12.5 — Phase transition.** On a phase change the boss enters `PHASE_TRANSITION` for `BOSS_TRANSITION_S = 1.2` s: it is invulnerable (`i-frames`, R-7.5), clears its pending attack queue, plays a telegraph VFX, and the phase's `onEnter` effects run (spawn hazards, summon pack). No damage instance resolves during `PHASE_TRANSITION`.

**R-12.6 — Telegraph timing windows.** Every boss attack declares windup / active / recovery in ticks (authored in seconds, converted). Defaults:
| Window | Default | Constant |
|---|---|---|
| Windup (telegraph) | 0.80 s | `BOSS_WINDUP_DEFAULT_S` |
| Active (damage frames) | 0.30 s | `BOSS_ACTIVE_DEFAULT_S` |
| Recovery | 0.70 s | `BOSS_RECOVERY_DEFAULT_S` |
The telegraph indicator appears at windup start and must be visible for the **entire** windup (init brief §7: attacks are telegraphed and avoidable). Heavy attacks override windup to a longer `BOSS_HEAVY_WINDUP_S = 1.40` s.

**R-12.7 — Enrage.** Entering phase 3 (or surviving `SURVIVAL_BOSS_ENRAGE_AFTER_S = 240` s in Survival) triggers enrage: move speed × `ENRAGE_SPEED_MULT = 1.30`, attack interval × `ENRAGE_INTERVAL_MULT = 0.75`, and all telegraph windups × `ENRAGE_WINDUP_MULT = 0.80` (still ≥ `BOSS_MIN_WINDUP_S = 0.40` s). Enrage is monotonic and permanent for the encounter.

**R-12.8 — Arena mechanics.** A boss arena may define hazards (R-2.6) and `addsAllowed` (bool). MVP mechanics: `guardian_rootbeast` places a `slamZone` hazard telegraph (a ground AoE that erupts for `SLAM_ZONE_DAMAGE = 22` Fire damage in `SLAM_ZONE_RADIUS_M = 5.0` m after `SLAM_ZONE_WINDUP_S = 1.0` s); `finalboss_rootheart` places `bossRift` spawners that emit 3 basic enemies per `RIFT_SPAWN_INTERVAL_S = 8.0` s.

**R-12.9 — Boss intro.** The encounter trigger moves the sim to `BOSS_INTRO` for `BOSS_INTRO_S = 3.0` s (halved to 1.5 s with `reduceMotion`). During the intro the boss is dormant/invulnerable, the camera frames per R-4.6, and gameplay damage resolution is suspended (R-14.3) while spawns and the run timer continue.

**R-12.10 — Boss CC immunity and damage caps.** The boss is immune to Freeze and Slow in all phases; Shock and Vulnerability apply but their damage-taken bonus is halved (`BOSS_DEBUFF_MULT = 0.5`). A boss may declare `damageCapPerHit` (default `BOSS_DAMAGE_CAP_PER_HIT = 0` = uncapped). When non-zero, any single instance is clamped to that value before step 6 — this is sub-stage `5c` of `R-6.13`, which fixes its position as after the floor and before the incoming amplifier; capped instances still apply status. Bosses are immune to knockback and to Stun.

**R-12.11 — Boss scaling.** Boss `maxHealth` and `damage` are multiplied by the appropriate scalar: in Classic, region scaling uses R-11.6's `D` at encounter start; in Survival, `D(t)` at spawn. `BOSS_HEALTH_SCALE_COEF = 0.15` applies to `(D-1)` for boss health only (bosses scale more slowly than trash).
**Amendment (`DECISIONS.md` D-93).** (1) *Cross-reference correction:* the `D` in this rule is R-11.5's difficulty scalar. R-11.6 is the stat-scaling formula that consumes `D`; where the rule says "R-11.6's `D`", read "R-11.5's `D`". (2) *Boss damage:* boss `damage` is multiplied by `1 + BOSS_DAMAGE_SCALE_COEF × (D − 1)`, in place of the bare factor `D`. Boss `maxHealth` is unchanged (`BOSS_HEALTH_SCALE_COEF` above). `D` is still read at encounter start in Classic and at spawn in Survival, and clamped by R-11.5. At `D = 1` the damage factor is 1. A coefficient of 1.0 would reproduce the earlier bare-`D` multiplier. The slope is R-11.6's enemy-damage slope, so a boss's hits scale like every other enemy's.
_Why: with the bare factor, a boss's hit grew by the whole of `D` (up to R-11.5's ceiling) while its health grew at half that slope, and the compound result would be unplayable. The gates measure `D` at each boss (`15` §12, P2)._

_Why: `BOSS_HEALTH_SCALE_COEF = 0.15` lets a bot-driven Classic run on all three settings win (`tools/balance-probe.mjs`, `DECISIONS.md` D-448): enemy pursuit of the player's live position (`R-11.7`) lengthens boss fights, and a steeper coefficient compounds boss health faster than a survivor's damage output. A boss's health still scales more slowly than trash's (0.15 against R-11.6's 0.6), as the rule requires. The damage slope of the D-93 amendment is unchanged, and its equality wording ("scale like every other enemy's") holds._

**R-12.12 — Summon budget.** A boss may summon adds up to `BOSS_SUMMON_CAP = 12` living adds; summons are capped by the global enemy cap (R-11.14). Summoned adds award normal XP/Essence.

**R-12.13 — Boss rewards.** On boss death the gate opens (R-1.8) and the reward step grants the tier Essence (R-9.1), any declared unlock (R-15.7), and emits `BossDefeated`. The final boss additionally sets the run outcome to `victory`.

**R-12.14 — Boss move resolution (`DECISIONS.md` D-270).** (1) A boss move's `abilityRef` names a boss move record (`06` §11). On the tick the move's windup gives way to its active window, the record's shape (arc, circle or line, measured from the boss's centre and widened by the target's capsule radius) is tested once against the player's position on that tick; a player outside it takes nothing. (2) A hit enqueues one damage instance of `damageFrac × baseDamage × (1 + BOSS_DAMAGE_SCALE_COEF × (D − 1))` (R-12.11) with the record's Element, `critEligible = false`, and the record id as `abilityId`, so it runs the ordinary pipeline (R-5.14) and publishes `DamageDealt` (R-6.12). A `slamZone` eruption (R-12.8) deals its damage the same way under the id `boss_slam_zone`. (3) The boss turns to face the player through the first half of a windup and holds that aim through the second half. (4) In Survival, the enrage clock of R-12.7 starts on the tick the encounter first becomes `ACTIVE`. (5) A walking boss is swept against the region's obstacles and clamped to the arena by its capsule radius (R-2.4, R-2.9). (6) `finalboss_rootheart` hosts `slamZone` as well as `bossRift`, with R-12.8's slam numbers, so the ground hazard R-12.4 gives phase 2 exists for it. The numbers of the moves are `06` §11's boss move table.

**R-12.15 — Boss feelers and steering (`DECISIONS.md` D-504).** A walking boss probes ahead with a fixed fan of `BOSS_FEELER_COUNT = 5` feeler rays, a precomputed table with no trigonometry at runtime (R-16.3): ray 0 points at the player, rays 1 and 2 are +30° and −30°, rays 3 and 4 are +60° and −60° (an odd index is the left side). A ray sweeps the boss's capsule `BOSS_FEELER_LENGTH_M = 4.0` m (never past where the boss stops short of the player) along its direction against the region's obstacles (R-12.14 (5)) and is clear when the sweep covers the whole length; the arena edge alone never blocks a ray. (1) The boss walks the first clear ray in ascending index, the one nearest the player's heading, so ties break by index. (2) Hysteresis: on choosing a side ray it commits to that side for `BOSS_STEER_COMMIT_TICKS = 30` ticks, and while committed it tries only that side's rays; when the ticks end it tries ray 0 first again, and the commitment is renewed only by a later side choice. (3) When no ray is clear it walks along the face (a step counts when it covers `BOSS_FACE_WALK_FRACTION = 0.1` of its length) toward its committed side (or the side with the shorter way round, a tie going left), and gives way to the other side when that is blocked too. (4) The steering memory (side, ticks left) is `Boss` state and is hashed (R-16.5). The probe allocates nothing: it reuses scratch records. The lengths, the angles and the commit time are proposals, owner to confirm.

**R-12.16 — Boss spawn clearance (`DECISIONS.md` D-592).** A boss is placed only where its own capsule fits: at the candidate point, the boss's capsule radius (R-2.7, its record's `capsule.radius`) is clear of every solid a boss collides with (R-12.15's D-529 amendment: platforms, obstacles taller than `MAX_STEP_HEIGHT_M` and the generated solid props; never a ramp). Touching a face is clear. R-11.21's search and its fallback skip an anchor that fails this exactly as they skip one inside the floor; when no anchor fits, the boss takes the fallback's last step (the boss arena's centre, then `playerStart`). That last step is checked neither for fit nor for the player floor; shipped content never reaches it, since every region has an anchor that fits each boss (`tests/unit/boss/boss-spawn-clearance.test.ts` fails if a region, boss and player position on its grid reaches it). The test uses `+ - *` and comparisons only, over the region's solids in index order (R-2.11, R-16.6). It adds no constant: the margin is the boss's own radius.
_Why: a capsule that begins inside a solid is pushed out (D-529); between two solids closer than its diameter the push-out lands it in the other one, every feeler is blocked from the first tick and the boss never moves. Measured: in Survival's arena (`region_verdant_outer`) the player at (0, 30) made the anchor (0, 50) the nearest, on the north platform; the Guardian (radius 1.6) was pushed into the 3 m gap between that platform and the rock at z 56 and stayed at (0, 54.4)._

---

## 13. Regions, progression, and portals

**R-12.15 amendment (`DECISIONS.md` D-529): the feelers are engine casts.** A feeler is a capsule shape cast through the engine's static world, `BOSS_FEELER_LENGTH_M` long, clear when no blocker lies within the first thousandth-short of the end; the five-ray fan, the hysteresis and `BOSS_STEER_COMMIT_TICKS` are as written above. A boss sees obstacles, solid props and platform sides, not the arena walls; its step and face-walk slides are the character controller's slide. A fixture with no region keeps the stock sweep.

**R-13.1 — Region list (MVP).** Three regions of the single map (init brief §11.2). The full brief region table (init brief §11.2: Verdant Wilds, Ashen Highlands, Frozen Expanse, Voidlands, Celestial Realm) is the long-term plan; only the first map's three connected regions are MVP. Region IDs:

| # | id | theme | gate | arena |
|---|---|---|---|---|
| 1 | `region_verdant_outer` | forest / natural | none (wave clear) | ARENA_EXTENT_MAIN |
| 2 | `region_verdant_deep` | forest / natural | `guardian_rootbeast` | ARENA_EXTENT_MAIN |
| 3 | `region_rootheart_sanctum` | forest / sanctum | `finalboss_rootheart` | ARENA_EXTENT_BOSS |

**R-13.2 — Gating.** Region N+1 cannot begin until the portal is activated (R-1.9) in region N. There is no level gate, no prerequisite kill count, and no time gate.

**R-13.3 — Difficulty step per region.** Region index raises the difficulty scalar (R-11.5 regionMult) and the XP multiplier (R-9.1). No other per-region hidden multiplier exists — all region scaling lives in those two formulas.
_Why: one place for region difficulty prevents double-scaling bugs._

**R-13.4 — Portal.** A portal is an entity on `LAYER_TRIGGER` with an activation radius (R-1.9). Portals persist until activated. Portals are placed at the region's `portalAnchor`, chosen to be `≥ PORTAL_MIN_ENEMY_CLEAR_M = 10.0` m from any spawn anchor. Only one portal is active per region.

**R-13.5 — Region transition.** On activation the sim enters `REGION_TRANSITION`: the current region's arena is torn down (entities despawned, pools retained), the player is placed at the new region's `playerStart`, the forced level-up (R-1.10) runs, and the sim returns to `RUN_ACTIVE`. Persistent run state (build, level, XP, Essence, cooldowns) carries over; region-scoped state (alive enemies, hazards, wave index, boss FSM) resets.

**R-13.6 — Final-boss gating condition.** The final boss encounter triggers only after the region-3 arena is loaded and the player has passed the `BOSS_TRIGGER_RADIUS_M = 25.0` m mark from `playerStart`. Killing the final boss sets run outcome `victory` (R-1.11).

**R-13.7 — Region-scoped rewards.** Region clear grants `ESSENCE_REGION_CLEAR = 20` (R-1.10) and a forced level-up. The final-boss region grants the completion reward (R-15.3) additionally.

**R-13.8 — Environmental hazards by region (MVP).** Region 1 uses no hazards; region 2 places `lava` patches (Fire); region 3 places `spikes` clusters (Physical). Hazard placement is data (`ArenaDef.hazards`); no region-specific hazard logic exists in systems.

---

## 14. Time, pause, and simulation control

**R-14.1 — Fixed timestep (charter §2.1).** The sim advances in whole ticks of `1/60 s`. The frame loop accumulates real elapsed time and runs `n = floor(accumulator / tickDuration)` ticks, then renders with interpolation factor `alpha` (R-2.12).

**R-14.2 — Accumulator clamp / anti-spiral-of-death.** The accumulator is clamped to `MAX_SUB_STEPS = 5` ticks per frame (`83.3 ms`). Any frame delta beyond that is **discarded, never carried** (charter §2.1). If `n` would exceed 5, `n = 5` and the accumulator is reset to 0 for the remainder of that frame.

**R-14.3 — Systems enabled by session state.** Exactly this matrix. Ticks = per-fixed-step execution; Frozen = not executed.

| System | RUN_ACTIVE | BOSS_INTRO | LEVEL_UP | PAUSED | REGION_TRANSITION | RUN_RESULTS |
|---|---|---|---|---|---|---|
| InputSystem | tick | tick (input latched, not applied) | frozen | frozen | frozen | frozen |
| PlayerMovementSystem | tick | frozen | frozen | frozen | frozen | frozen |
| CameraFollow (render) | render | render | render | render | render | render |
| EnemyAISystem | tick | frozen | frozen | frozen | frozen | frozen |
| SpawnSystem | tick | tick | frozen | frozen | frozen | frozen |
| TargetingSystem | tick | frozen | frozen | frozen | frozen | frozen |
| AbilitySystem (player) | tick | frozen | frozen | frozen | frozen | frozen |
| ProjectileSystem | tick | frozen | frozen | frozen | frozen | frozen |
| CollisionSystem | tick | frozen | frozen | frozen | frozen | frozen |
| DamageSystem | tick | frozen | frozen | frozen | frozen | frozen |
| StatusEffectSystem | tick | frozen | frozen | frozen | frozen | frozen |
| ExperienceSystem (collection) | tick | frozen | frozen | frozen | frozen | frozen |
| UpgradeSystem | tick (resolve) | frozen | tick (only selection resolution) | frozen | tick (forced choice) | frozen |
| BossSystem | tick | tick (intro only) | frozen | frozen | frozen | frozen |
| StageSystem | tick | tick | frozen | frozen | tick | frozen |
| RoundSystem | tick | frozen | frozen | frozen | frozen | frozen |
| CleanupSystem | tick | tick | tick | tick | tick | tick |
| RunTimer | tick | tick | frozen | frozen | frozen | frozen |

_Why: pause and level-up freeze gameplay but must keep cleanup and the timer semantics specified; BOSS_INTRO keeps spawns and timer running so the ramp does not stall (R-1.15)._

**R-14.4 — Redirect of "pause" for level-up.** During `LEVEL_UP` the six `LEVEL_UP_GRACE_TICKS` (R-9.8) run gameplay systems as in `RUN_ACTIVE` *except* input is ignored; after those ticks all gameplay systems freeze except `CleanupSystem` and `UpgradeSystem`.

**R-14.5 — Tab blur / suspension.** On `visibilitychange → hidden` the session force-enters `PAUSED` (if it was `RUN_ACTIVE`/`BOSS_INTRO`) and the accumulator is reset to 0 on visibility return. No sim time elapses while hidden; `RUN_ACTIVE` timers do not advance. This is a policy of the clock service (L3), which must not use `Date.now` to advance sim state (charter §2.1).

**R-14.6 — Input frame contract.** Each render frame the input service produces exactly one `InputFrame`; the sim consumes the last latched frame for every tick it runs in that frame.

```
InputFrame {
  move: Vec2            // x = strafe (-1..1), y = forward (-1..1), already dead-zoned & clamped
  aimYaw: f32           // camera yaw in radians at frame time
  aimPitch: f32         // camera pitch in radians
  buttons: u16          // bitfield: JUMP=1, DASH=2, ULTIMATE=4, LOCK_ON=8, INTERACT=16
  pressed: u16          // rising edge this frame (same bits)
  seq: u32              // monotonic frame sequence for replay
}
```
`pressed` bits are consumed by the first tick that reads them; a press is never applied twice (R-18.2). `move` is dead-zoned at `INPUT_DEADZONE = 0.15`.

**R-14.7 — Aim derivation.** The player's aim direction is `(sin(aimYaw), 0, cos(aimYaw))` projected on XZ; directional abilities use it. The camera object itself is never read by the sim (R-4.7).

**R-14.8 — Determinism of control.** Given the same `InputFrame` sequence and `runSeed`, the simulation produces the same state hash (R-16.5). No input is sampled from the OS inside the sim; only the `InputFrame` is.

**R-14.9 — Pause.** `PAUSED` freezes all gameplay systems (R-14.3); the pause UI is React/Zustand state and does not mutate sim. Resuming clears the accumulator to 0 (never banks paused time).

**R-14.10 — Run results.** `RUN_RESULTS` freezes the sim; it reads a final snapshot to compute statistics (R-15.1). No sim mutation occurs after entering it except `CleanupSystem`.
**Amendment (`DECISIONS.md` D-583).** On the tick `RUN_RESULTS` is entered from a victory, `StageSystem` first settles that tick's deaths (`settleDeaths`, R-9.3), collects the loot still on the ground (R-23.12) and builds the run result. From then on no sim mutation occurs except `CleanupSystem`.

**R-14.11 — Accessibility-driven sim flags.** `reduceMotion` and similar settings affect only `render` and `ui`. The single exception is `BOSS_INTRO` duration (R-4.6, R-12.9); that flag is passed into sim config at run start and never read from the DOM mid-run.

**R-14.12 — Replay hook (charter §2.6).** `stepSimulation(world, dtTicks, inputFrame)` is the only entry point that advances sim state; the clock and RNG are injected via `createSim(deps)`. Tests may advance `dtTicks` manually.

---

## 15. Economy and meta progression

**R-15.1 — Tracked statistics.** Persisted: total runs, total kills, bosses defeated, stages completed, creatures unlocked, total playtime (s), best survival time (s), best run score, total Essence earned.

**R-15.2 — Essence per enemy tier.** See R-9.1 for tier Essence: Basic/Fast 1, Tank/Ranged/Explosive 2, Elite 5, Mini-boss 15, Guardian 50, Final boss 150. Essence is banked at kill time (R-9.3).

**R-15.3 — Essence run awards.**
| Event | Essence | Constant |
|---|---|---|
| Kill a normal enemy | tier value | R-9.1 |
| Kill an elite | 5 | R-9.1 |
| Kill a Guardian | 50 | `ESSENCE_GUARDIAN` |
| Kill the final boss | 150 | `ESSENCE_FINAL_BOSS` |
| Clear a region | 20 | `ESSENCE_REGION_CLEAR` |
| Complete a Classic run (victory) | 50 × regions cleared | `ESSENCE_RUN_COMPLETE_PER_REGION = 50` |
| Survival scoreboard | `floor(score / SURVIVAL_ESSENCE_DIVISOR)` | `SURVIVAL_ESSENCE_DIVISOR = 100` |

**R-15.4 — Run reward calculation.** Run rewards are the sum of (a) all Essence banked during the run (kills, elites, bosses), (b) the completion bonus (R-15.3), and (c) the survival scoreboard Essence in Survival. The total is added to the persistent Essence balance at `RUN_RESULTS` and the transaction is persisted once (R-18.8).
**Amendment (`DECISIONS.md` D-583).** "All Essence banked during the run" includes every enemy that dies on the tick the run ends. On a victory the kill rewards of R-9.3 for that tick's deaths (Essence, kill tally and loot) are settled before the result is built, so the result's `essenceEarned` and `essenceBySource` equal the run's ledger and nothing is banked after the run result is built (R-14.10 as amended).
**Amendment (`DECISIONS.md` D-586).** The in-run total may be fractional (R-9.6 converts capped XP at a fractional rate). The persistent Essence balance receives `floor(total + SETTLE_EPSILON)`, with `SETTLE_EPSILON = 1e-6`. Before a challenge's reward multiplier, every non-`xpCap` Essence source is a whole number and an `xpCap` conversion (R-9.6) of XP scaled by R-9.1's region and surge multipliers is a multiple of 0.005 (R-19.7); the shipped challenge reward multipliers (R-1.21, applied with no floor) keep a whole award a multiple of 0.5 and an `xpCap` conversion a multiple of 0.0025, so a true fractional part is a multiple of 0.0025 and is dropped. Accumulated float error for any reachable total stays far below `SETTLE_EPSILON`, which is itself far below 0.0025, so the tolerance absorbs drift and never rounds a true fraction up; a sum that drifted just under a whole number (ten awards of 0.1 sum to 0.9999999999999999) settles as that whole number. `totalEssenceEarned` (R-15.1) accumulates the same settled value, the HUD's run Essence shows it, and the results screen's Essence total is it.

**R-15.5 — Permanent upgrades. RETIRED (tombstone).** Replaced by R-15.15 (the Lab is retired). The five upgrades, their cost formulas and `META_UPGRADE_LEVEL_MAX` no longer apply.

**R-15.6 — Survival Essence.** Survival Essence is `floor(score / 100)` (R-15.3). It is awarded only at run end, never mid-run, to keep Survival from being a grind-at-death exploit.

**R-15.7 — Unlock requirements.** `UnlockDef { creatureId, requirement }`. MVP ships three creatures (init brief §20.1: "Only three creatures are required for the initial MVP"); the other two archetypes (init brief §3.2) are post-MVP. Requirements:
| creature | requirement |
|---|---|
| `emberling` | none (starter) |
| `aquafin` | defeat `guardian_rootbeast` once |
| `thornback` | complete a Classic run (victory) once |
Unlocks are one-way booleans, persisted, and never revocable.
**Amendment (`DECISIONS.md` D-561).** The player's own progress reset (R-15.14) is the one exception: it erases every unlock with the rest of the profile, back to the starter grant.
**Amendment (`DECISIONS.md` D-461; built in branch B2).** The three creatures keep these requirements and become the three classes (R-20.1): `emberling` the Mage, `aquafin` the Archer, `thornback` the Warrior. From branch B2 they no longer share one stat block or the starting abilities and ultimates of R-15.8's amendment; each takes its class's (R-20.2, R-20.6, R-21.1).

**R-15.8 — Creature stat schema.** Each creature record provides: base max health, base move speed modifier, starting ability id, passive trait id, ultimate id, per-stat modifiers, tags, and unlock requirement. Modifiers are additive percentages applied in the same pools as upgrades (R-6.2). No creature may exceed `CREATURE_STAT_MULT_MAX = 1.30` on any single derived stat relative to `kinematics_default`. The cap binds each creature or class record's own values; a default weapon's line adds on top (`DECISIONS.md` D-604).
**Amendment (`DECISIONS.md` D-91).** The three MVP creature records (R-15.7) have the **same** base max health, base move speed modifier, per-stat modifiers and tags, and differ only in their starting ability and their ultimate. Until passive content exists, a record's passive trait id may be null: a null passive grants nothing (R-5.2's "its passive trait active" applies only to a non-null id), and the character-select screen shows it as "not in this phase" (`08` §2.4). The R-15.8 cap holds trivially while the records are equal.
**Amendment (`DECISIONS.md` D-462; built in branch B2).** From branch B2 the class stat block of R-20.2 replaces D-91's equality: each creature record takes its class's values (R-20.1–R-20.3), and the R-15.8 cap binds them.

**R-15.9 — Meta multiplier cap. RETIRED (tombstone).** Replaced by R-15.15. `META_STAT_MULT_CAP` no longer applies; the permanent build is clamped by R-22.8.

**R-15.10 — Currency is never lost.** Essence banked during a run is credited even on failure (init brief §1.3 pillar 6: failed runs contribute). Only an abandoned run's **unbanked** completion bonus is forfeited; kills already banked stay.

**R-15.11 — No pay-to-win (init brief §9).** No MVP rule may require purchase of any kind; all Essence is earned in-run. This is a hard constraint on any future economy doc.

**R-15.12 — Which Essence each mode pays.** The boss tier Essence of R-9.1, `ESSENCE_GUARDIAN` and `ESSENCE_FINAL_BOSS` (R-15.3), is banked at the boss's death in **both** modes (R-12.13, R-9.3), including each periodic boss of Survival (R-1.12). Survival pays **no** region Essence: `ESSENCE_REGION_CLEAR` and `ESSENCE_RUN_COMPLETE_PER_REGION` (R-15.3) are Classic-only, and R-1.12's "Bosses do not award region Essence" means exactly this. Survival's one additional award is the scoreboard Essence (R-15.6), paid at run end. Kill Essence (R-15.2) is paid in both modes.
_Why: R-1.12 says Survival bosses "do not award region Essence" and R-12.13 says a boss death grants "the tier Essence", and neither says whether a Survival boss pays its tier value. Paying it keeps a Survival run that reaches its first boss from losing its tier Essence to a wording gap._

**R-15.13 — Meta term per stat. RETIRED (tombstone).** Replaced by R-15.15. The five meta stat keys and `RunConfig.metaStats` no longer exist.

**R-15.14 — Player progress reset (`DECISIONS.md` D-561).** Outside a run the player may erase all progress. One save transaction clears the profile, the character records, their backup slots and the quarantine; the settings records are not touched. The transaction is all or nothing: if it aborts, every store keeps its value. It is refused, erasing nothing, while a run exists (as R-18.15 refuses a purchase) and while the profile is unwritable (`12` §7.3), so a record this build could not read is never erased unseen. After it commits the profile is the first-launch default (R-15.7's starter grant, zero balances, no records) and the next load is a first launch. It is the only path that revokes an unlock (R-15.7) or removes banked currency (R-15.10).
_Why: the owner asked for a way to start over; a single transaction over every progress store is the only form that cannot leave a half-reset save, and keeping settings out of it means the player does not lose their language, audio and control choices._

**R-15.15 — The Lab is retired (`DECISIONS.md` D-576).** There are no permanent upgrades: no upgrade catalogue, no meta stat keys, no meta term and no `RunConfig.metaStats`. Essence is spent only on the skill tree (R-22.14); the permanent build of R-22.8 is the only durable stat source a run carries. A save written before this rule holds the old upgrade levels; the `1.5 → 1.6` save step drops them with no Essence refund (`12` §16.2). Replaces R-15.5, R-15.9 and R-15.13.
_Why: the owner's ruling removes the Lab; the skill tree already gives Essence a durable use, and there were no real users whose spent Essence needed a refund._

---

## 16. Determinism and reproducibility contract

**R-16.1 — RNG streams.** The sim uses `RNG_STREAM_COUNT = 6` independent streams, each an independent PRNG instance with its own state. Streams are seeded at run start from `runSeed` via `SplitMix64(runSeed ^ (streamIndex × 0x9E3779B9))` and advance independently.

| Index | Name | Used by |
|---|---|---|
| 0 | `STREAM_SIM` | spawn placement, AI think jitter, arena mechanics |
| 1 | `STREAM_COMBAT` | crit rolls, status-proc rolls, projectile spread/jitter |
| 2 | `STREAM_LOOT` | drop counts, essence/heal drops, orb value variation |
| 3 | `STREAM_CHOICE` | upgrade draw and rarity walking (R-10.5), rerolls |
| 4 | `STREAM_COSMETIC` | VFX/audio jitter — **excluded from the state hash**, may advance freely |
| 5 | `STREAM_EVENT` | round-event draw, placement and rolls of round-event effects (R-19.4) |
| 6 | `STREAM_GEAR` | every loot draw: chance, rarity, slot, affix, quality, scatter and the kill-gold roll (R-23.13) |
| 7 | `STREAM_FIND` | the Lodestone and Mending Sigil rolls (R-23.33) |

Index 5 is appended after the cosmetic stream, so the indices and seeds of streams 0–4 are unchanged.
**Amendment (`DECISIONS.md` D-467; built in branch B4).** `STREAM_GEAR` is appended as index 6 for the loot system (R-23.13), and `RNG_STREAM_COUNT` becomes 7. Streams 0–5 keep their indices and seeds.
**Amendment (`DECISIONS.md` D-578).** `STREAM_FIND` is appended as index 7 for the Lodestone and Mending Sigil rolls (R-23.33), and `RNG_STREAM_COUNT` becomes 8. Streams 0–6 keep their indices and seeds.

**R-16.2 — Why separate streams.** A system must not share a stream with another system, because the number of draws a system makes depends on runtime conditions (how many enemies are alive, how many crits are rolled). Sharing a stream would make one system's behaviour depend on another's draw count, breaking reproducibility of any individual subsystem and making unit tests non-deterministic.
_Why: this is the single most important determinism seam; state it explicitly so no author merges streams "to save memory"._

**R-16.3 — Forbidden sources.** No `Math.random`, no `Date.now`, no `performance.now` inside `sim`. Randomness comes only from the streams; time comes only from the tick counter. These are lint-enforced (charter §2.3).

**R-16.4 — Iteration-order guarantees.** All entity iteration is ascending entity-index order (R-2.11); spatial-hash candidate lists are sorted by index before use; weighted-table draws walk in ascending id order. Float accumulation order is fixed by these rules.

**R-16.5 — Replay state hash.** `stateHash` is a 64-bit FNV-1a (or xxHash64) over, in order: the tick counter; every component store in ascending entity-index order (only fields declared `=hashed`); the run state enum; the player level and XP; the round-system state (R-19.3); the run loot (R-23.14); the seven gameplay RNG stream states (indices 0–3, 5, 6 and 7); and the run's difficulty setting (R-11.5), which `02` §2.2 and §7.4 fold into the hash seed beside the content version (`DECISIONS.md` D-251). `STREAM_COSMETIC` is excluded (R-16.1). A replay test asserts the hash at a fixed tick for a recorded input tape (charter §2.6).
**Amendment (`DECISIONS.md` D-467; built in branch B4).** From branch B4 the hash folds stream 6, `STREAM_GEAR` (R-23.13), after stream 5, so six gameplay streams (0–3, 5, 6); the run loot ledger `world.loot` (R-23.14); and `RunConfig.weaponType` (R-23.3) as one byte after the difficulty setting, always folded. `RunConfig.buildEntries` is folded with the run's progression (`02` §7.4 step 4), and `RunConfig.heartwoods` (branch B5) beside it, each only when non-empty (R-22.8). The stream-6 fold moves every run's hash once, in B4, and the golden fixtures are re-recorded there (`15` §13).
**Amendment (`DECISIONS.md` D-578).** The hash folds stream 7, `STREAM_FIND` (R-23.33), after stream 6, so seven gameplay streams (0–3, 5, 6, 7).
- **Physics artifact constraint (R-2.9).** *Binding since `DECISIONS.md` D-527 (the engine is adopted; phase 1 pins it, the sim does not use it yet). Pinned artifact: `@dimforge/rapier3d-deterministic-compat` 0.21.0, wasm `rapier_wasm3d_bg.wasm`, 3 105 893 B, sha256 `4e9890fd2df60072f9db06a33e4030221249c1b3687b722b2388c21f09e97551`, the same binary as `@dimforge/rapier3d-deterministic@0.21.0` below; `tests/architecture/physics-pin.test.ts` checks the package, the version and the SHA of both the wasm file and the copy inlined in the `-compat` JS.* Because Rapier owns the player capsule, the static environment, platforms and ground detection (R-2.9), and because their state is hashed by this rule, **the physics artifact is provenance-bearing for `stateHash` and must be a determinism-bearing build.** The plain `@dimforge/rapier3d` package is **not** that build: upstream compiles and publishes its WASM in separate determinism variants, and its `non-deterministic` variant is the one named `rapier3d` — i.e. the artifact a plain `@dimforge/rapier3d` install resolves to. The determinism-bearing artifact is the separately published one built with the `enhanced-determinism` feature. **Which package name that is, and its exact version, is a dependency-pinning decision owned by `19-client-security.md` §4/§5, not by this rule** — this rule states only the constraint that the artifact must be determinism-bearing and that the plain package does not satisfy it.
  - *Source:* upstream builds every WASM variant from one template — `bindings/typescript/builds/prepare_builds/prepare_all_projects.sh` iterates `features=(non-deterministic deterministic simd)`, and `.../prepare_builds/src/main.rs` maps `FeatureSet::NonDeterministic => vec![]` (no `enhanced-determinism`) with `js_package_name = format!("rapier{dim}d")`, against `FeatureSet::Deterministic => vec!["enhanced-determinism"]` with `format!("rapier{dim}d-deterministic")` — https://github.com/dimforge/rapier/tree/master/bindings/typescript/builds/prepare_builds . Rapier's own docs state that cross-platform determinism requires the `enhanced-determinism` feature and is *not* the default (`"By default, Rapier is locally deterministic … However, doing this on two different computers may result in completely different results."`) — https://rapier.rs/docs/user_guides/rust/determinism . The registry confirms two distinct artifacts at the same version: `@dimforge/rapier3d@0.21.0` and `@dimforge/rapier3d-deterministic@0.21.0` ship **different** WASM binaries (sha256 `17cfa80e…f1dd4b`, 3 082 103 B vs `4e9890fd…e97551`, 3 105 893 B) — https://registry.npmjs.org/@dimforge/rapier3d , https://registry.npmjs.org/@dimforge/rapier3d-deterministic .
  - **What this does not claim.** It does not assert that Rapier's `sin`/`cos`/`atan2` are bit-identical across engines; R-16.6's exactness caveat stands unchanged. Satisfying this constraint buys the *same-engine* hash equality R-16.5 already requires, and removes the feature-configuration divergence that a non-deterministic build introduces.

**R-16.6 — Float policy.** Only IEEE-754 basic operations (`+ - * / sqrt`) and the **specified transcendentals** are used in sim; `Math.pow` for the XP curve is replaced by a precomputed integer table at content load so the curve is exact across engines.
The permitted transcendental set is exactly: `sin`, `cos`, `atan2`, `sqrt`. Nothing else. `Math.pow`/`**`, `exp`, `log`, `tan`, `asin`, `acos`, and `hypot` are **forbidden in sim** (R-16.3); `Math.pow` is permitted only at content-load table construction, never in a per-tick path.
Two consequences are binding:
- **Permitted uses.** `sin`/`cos` cover angle-to-vector conversion (R-14.7's aim derivation, R-11.8's steering, R-11.15's ring spawn placement, and the `06` §4.2 `wander` module's `STREAM_SIM` angle jitter). `atan2` covers vector-to-angle conversion; `sqrt` covers normalisation and distance.
- **Exactness caveat.** `sin`/`cos`/`atan2` are not required to be bit-identical across engines. A gameplay result that depends on them is therefore exact **on the pinned CI engine** (R-16.5's hash equality) but not guaranteed cross-engine; the rule is that no *tie-break, ordering, or selection* decision may be derived from a transcendental's low bits. Selection must use integer or comparison-derived keys (R-2.11, R-5.6, R-16.4).
Two runs of the same input tape must produce identical state hashes on the same engine; cross-engine equality is required only to the extent basic ops are exact.
- **Rapier is in scope for this caveat, not outside it.** *Binding since `DECISIONS.md` D-527 (Rapier adopted, migrating in phases). Measured on arm64 and linux/amd64: V8's `sin`, `cos`, `atan2`, `log`, `pow` and `tan` return different bits across the two, `exp`, `hypot`, `sqrt` and `cbrt` matched, so a value fed to the engine must not come from the first group (D-527 owner-to-confirm item 5).* The engine named in R-2.9 is a floating-point solver whose own transcendentals are pinned to a `libm`-style implementation rather than to the host's `Math`, so it is an instance of the pinned-engine rule above and not an exception to it: its results are reproducible **on the pinned artifact** (R-16.5's physics artifact constraint) and are not thereby guaranteed bit-identical cross-engine. Nothing here licenses a gameplay-affecting selection, tie-break or ordering decision to be derived from a physics-engine float's low bits; that remains forbidden by the clause above. *Source:* *"cross-platform determinism now rests on glam's shared scalar core plus `libm`-pinned transcendentals"* — https://raw.githubusercontent.com/dimforge/rapier/master/CHANGELOG.md ; and the requirement that the artifact enable the feature, *"The `enhanced-determinism` feature of Rapier is enabled"* — https://rapier.rs/docs/user_guides/rust/determinism .

**R-16.6 amendment (`DECISIONS.md` D-528): the platform-safe set for engine inputs.** Measured on darwin arm64 and linux/amd64 with the same Node major, V8's `Math.sin`, `Math.cos`, `Math.atan2`, `Math.log`, `Math.pow` and `Math.tan` return different bits; `Math.exp`, `Math.hypot`, `Math.sqrt` and `Math.cbrt` matched. The permitted set above stands for the sim as it is, but **a value fed to the physics engine** (a position, a desired movement, a cast origin or velocity, a shape size) **must be computed with `+ - * /`, `sqrt` and comparisons only, or read from a table**; it must not derive from `sin`, `cos`, `atan2`, `log`, `pow` or `tan`. `src/sim/physics` uses none of them, and `tests/architecture/engine-input-math.test.ts` fails a new file or function that does in the rest of `sim` (the eight files that did then were its ratchet list, to be replaced with tables or basic-operation forms by the step that feeds the engine from their values; that list is now empty and the whole sim reaches no `Math` transcendental, see the D-581 amendment below; the ring spawn reads `core/math`'s unit-circle table, D-529, and the player's aim yaw becomes a direction through `sinCosOf`, a Hermite interpolation of that table, D-530). A step that does so carries the cross-platform hash diff (`pnpm run test:physics-hash`) in its gate.

**R-16.6 amendment (`DECISIONS.md` D-581): the sim calls no `Math` transcendental.** The permitted set above is reached only through `core/math`'s platform-safe functions: a sine or cosine is `sinCosOf` (the Hermite interpolation of the unit-circle table, D-530, exact on the quarter turns) and an arctangent is `atan2Of` (fdlibm's reduction and polynomial in basic operations and comparisons). `Math.sin`, `Math.cos` and `Math.atan2` are not called anywhere under `src/sim`, so a sim result is the same bits on darwin arm64 and linux/amd64, not only on the pinned CI engine; the exactness caveat above no longer has a subject in the sim. `sqrt` and the exact operations remain the only `Math` members sim calls. The guard is the lint rule `horden/math-allow-list` (`.eslintrc.cjs`) over `src/sim`, `src/core`, `src/content` and `src/services/clock`, with `tests/architecture/engine-input-math.test.ts` holding the same line over the source text of `src/sim` and `src/core`. The rule rejects: any use of the global `Math` other than a non-computed `Math.<name>` on its allow-list (an alias, a destructure, a computed access, `Math` passed as a value, a write to a member, and `.Math` off any object); any use of the global `globalThis`, `window` or `self` other than a non-computed `<global>.<name>` naming none of `Math`, `globalThis`, `window` and `self` (a computed access with any key, literal, template or variable, a destructure, an alias, one passed as a value); any reference to the global `Function`; and any `.constructor` access. `no-eval`, `no-new-func` and `no-implied-eval` reject code built from strings in the same directories. A `Math` reached through a value the rule does not track, such as an object handed in from outside these directories, is not caught. `tests/determinism/xplat-survival-bot.test.ts` pins four Normal Survival bot runs' hashes, recorded on linux/amd64, that every platform must reproduce; it does not catch a reintroduced transcendental at a call site those runs do not exercise.

**R-16.7 — Entity handle stability.** Handles are `{ index: uint32, generation: uint16 }`, packed; allocation is per-world monotonic with a free-list, so the entity id sequence is reproducible (charter §2.2). Stale handles are detected by generation mismatch and may never resurrect a slot.

**R-16.8 — Content version in the hash.** The content registry version string is folded into the hash seed, so a content change invalidates old replay hashes deliberately rather than silently.

---

## 17. Tunable constants appendix

Every named constant introduced above. Value, unit, owning rule.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `TICKS_PER_SECOND` | 60 | Hz | R-1.1 |
| `RUN_MODE_CLASSIC` | "classic" | enum | R-1.3 |
| `RUN_MODE_SURVIVAL` | "survival" | enum | R-1.3 |
| `REGION_COUNT_CLASSIC` | 3 | count | R-1.4 |
| `WAVES_PER_WAVE_REGION` | 5 | count | R-1.6 |
| `WAVE_DURATION_S` | 30 | s | R-1.6 |
| `ELITE_WAVE_BUDGET_MULT` | 1.5 | × | R-1.7 |
| `ELITE_WAVE_GUARANTEED_ELITES` | 1 | count | R-1.7 |
| `PORTAL_ACTIVATION_RADIUS_M` | 3.0 | m | R-1.9 |
| `PORTAL_CHARGE_TIME_S` | 0.8 | s | R-1.9 |
| `PORTAL_HOLD_TIME_S` | 4.0 | s | R-1.9 |
| `ESSENCE_REGION_CLEAR` | 20 | Essence | R-1.10 |
| `SURVIVAL_ELITE_PERIOD_S` | 60 | s | R-1.12 |
| `SURVIVAL_ELITE_BUDGET_MULT` | 2.0 | × | R-1.12 |
| `SURVIVAL_ELITE_WINDOW_S` | 10 | s | R-1.12 |
| `SURVIVAL_BOSS_PERIOD_S` | 180 | s | R-1.12 |
| `SURVIVAL_SCORE_PER_SECOND` | 10 | pts/s | R-1.13 |
| `MIN_RUN_TICKS` | 60 | ticks | R-1.16 |
| `VIEWPORT_FLOOR_W_PX` | 960 | CSS px | R-1.22 |
| `VIEWPORT_FLOOR_H_PX` | 540 | CSS px | R-1.22 |
| `ARENA_EXTENT_MAIN` | 240 × 240 | m | R-2.3 |
| `ARENA_EXTENT_BOSS` | 90 × 90 | m | R-2.3 |
| `ARENA_WALL_HEIGHT_M` | 6.0 | m | R-2.4 |
| `MAX_ELEVATION_M` | 8.0 | m | R-2.5 |
| `MAX_STEP_HEIGHT_M` | 0.4 | m | R-2.5 |
| `GROUND_SNAP_TOLERANCE_M` | 0.05 | m | R-2.5 |
| `HAZARD_LAVA_TICK_DAMAGE` | 8 | damage | R-2.6 |
| `HAZARD_LAVA_TICK_INTERVAL_S` | 0.5 | s | R-2.6 |
| `HAZARD_SPIKE_TICK_DAMAGE` | 12 | damage | R-2.6 |
| `HAZARD_SPIKE_TICK_INTERVAL_S` | 0.5 | s | R-2.6 |
| `PLAYER_CAPSULE_RADIUS_M` | 0.4 | m | R-2.7 |
| `PLAYER_CAPSULE_HEIGHT_M` | 1.7 | m | R-2.7 |
| `PROJECTILE_PROBE_RADIUS_M` | 0.15 | m | R-2.7 |
| `LAYER_WORLD` | 1 | bitmask | R-2.8 |
| `LAYER_PLAYER` | 2 | bitmask | R-2.8 |
| `LAYER_ENEMY` | 4 | bitmask | R-2.8 |
| `LAYER_PROJECTILE_PLAYER` | 8 | bitmask | R-2.8 |
| `LAYER_PROJECTILE_ENEMY` | 16 | bitmask | R-2.8 |
| `LAYER_PICKUP` | 32 | bitmask | R-2.8 |
| `LAYER_TRIGGER` | 64 | bitmask | R-2.8 |
| `SPATIAL_HASH_CELL_M` | 4.0 | m | R-2.10 |
| `PLAYER_MAX_SPEED_MPS` | 6.0 | m/s | R-3.1 |
| `PLAYER_MAX_SPEED_CAP_MPS` | 14.0 | m/s | R-3.1 |
| `PLAYER_ACCEL_MPSS` | 42.0 | m/s² | R-3.2 |
| `PLAYER_DECEL_MPSS` | 34.0 | m/s² | R-3.2 |
| `PLAYER_FRICTION_MPSS` | 26.0 | m/s² | R-3.2 |
| `AIR_CONTROL_ACCEL_MPSS` | 18.0 | m/s² | R-3.4 |
| `AIR_CONTROL_SPEED_MULT` | 0.85 | × | R-3.4 |
| `GRAVITY_MPSS` | -22.0 | m/s² | R-3.5 |
| `TERMINAL_FALL_MPS` | 40.0 | m/s | R-3.5 |
| `JUMP_VELOCITY_MPS` | 8.9 | m/s | R-3.6 |
| `JUMP_APEX_HEIGHT_M` | 1.80 | m | R-3.6 |
| `JUMP_APEX_TIME_S` | 0.405 | s | R-3.6 |
| `COYOTE_TIME_S` | 0.10 | s | R-3.6 |
| `JUMP_BUFFER_S` | 0.12 | s | R-3.6 |
| `JUMP_RELEASE_VELOCITY_MPS` | 3.0 | m/s | R-3.7 |
| `JUMP_MIN_HEIGHT_M` | 0.205 | m | R-3.7 |
| `DASH_DISTANCE_M` | 5.5 | m | R-3.8 |
| `DASH_DURATION_S` | 0.20 | s | R-3.8 |
| `DASH_COOLDOWN_S` | 2.50 | s | R-3.8 |
| `DASH_IFRAME_WINDOW_S` | 0.20 | s | R-3.8 |
| `DASH_CHARGES_BASE` | 1 | count | R-3.8 |
| `DASH_CHARGE_RECHARGE_S` | 2.50 | s | R-3.8 |
| `DASH_RECHARGE_FLOOR_MULT` | 0.5 | × | R-3.16 |
| `SWIFT_STRIDE_DASH_RECHARGE_PCT_PER_LEVEL` | 0.06 | per level | R-3.16, 04 §7.6 |
| `DASH_DISTANCE_MAX_M` | 8.0 | m | R-3.18 |
| `SWIFT_STRIDE_DASH_DISTANCE_PCT_PER_LEVEL` | 0.06 | per level | R-3.18, 04 §7.6 |
| `PLAYER_MIN_KNOCKBACK_IMMUNITY_S` | 0.5 | s | R-3.11 |
| `KNOCKBACK_MAX_MPS` | 18.0 | m/s | R-3.12 |
| `KNOCKBACK_IMMUNITY_S` | 0.5 | s | R-3.12 |
| `KNOCKBACK_POPUP_MPS` | 0 | m/s | R-3.12 |
| `ULTIMATE_ROOT_SELF_S` | 0 | s | R-3.13 |
| `CAM_DISTANCE_M` | 7.0 | m | R-4.1 |
| `CAM_HEIGHT_M` | 1.6 | m | R-4.1 |
| `CAM_POS_SMOOTH_S` | 0.10 | s | R-4.1 |
| `CAM_ROT_SMOOTH_S` | 0.06 | s | R-4.1 |
| `CAM_FOV_DEG` | 60 | deg | R-4.1 |
| `CAM_PITCH_MIN_RAD` | -0.6109 (-35°) | rad | R-4.2 |
| `CAM_PITCH_MAX_RAD` | 1.1345 (+65°) | rad | R-4.2 |
| `CAM_PROBE_RADIUS_M` | 0.3 | m | R-4.3 |
| `CAM_COLLISION_PAD_M` | 0.2 | m | R-4.3 |
| `CAM_MIN_DISTANCE_M` | 1.5 | m | R-4.3 |
| `CAM_PUSHOUT_SMOOTH_S` | 0.25 | s | R-4.3 |
| `LOCKON_MAX_RANGE_M` | 25.0 | m | R-4.4 |
| `LOCKON_MAX_ANGLE_DEG` | 70 | deg | R-4.4 |
| `LOCKON_RELEASE_RANGE_M` | 35.0 | m | R-4.4 |
| `LOCKON_BREAK_DELTA_DEG` | 45 | deg | R-4.4 |
| `SHAKE_MAX_AMPLITUDE_M` | 0.35 | m | R-4.5 |
| `SHAKE_MAX_YAW_RAD` | 0.0175 | rad | R-4.5 |
| `SHAKE_DECAY_S` | 0.35 | s | R-4.5 |
| `SHAKE_IMPULSE_CAP` | 8 | count | R-4.5 |
| `BOSS_INTRO_FRAME_S` | 1.5 | s | R-4.6 |
| `BOSS_FRAME_DISTANCE_M` | 12.0 | m | R-4.6 |
| `BOSS_FRAME_PITCH_DEG` | 25 | deg | R-4.6 |
| `SLOTS_ACTIVE_MAX` | 4 | count | R-5.1 |
| `SLOTS_PASSIVE_MAX` | 6 | count | R-5.1 |
| `SLOTS_ULTIMATE` | 1 | count | R-5.1 |
| `GLOBAL_COOLDOWN_S` | 0.0 | s | R-5.4 |
| `DIRECTIONAL_CONE_DEG` | 45 | deg | R-5.6 |
| `RANGE_EPSILON_M` | 0.05 | m | R-5.7 |
| `LOS_QUERY_BUDGET_MS` | 0.10 | ms per tick at the R-11.14 stress scene's real query count (at most 52, R-5.18); the 1,000-query ceiling is reported, not gated | R-5.18 |
| `HOMING_TURN_RATE_RAD_PER_S` | 3.0 | rad/s | R-5.8 |
| `DEFAULT_PROJECTILE_LIFETIME_S` | 3.0 | s | R-5.9 |
| `DEFAULT_PROJECTILE_MAX_LIFETIME_S` | 8.0 | s | R-5.9 |
| `SPREAD_PER_EXTRA_PROJECTILE_DEG` | 8 | deg | R-5.10 |
| `SPREAD_JITTER_DEG` | 2 | deg | R-5.10 |
| `ULTIMATE_COOLDOWN_S` | 30.0 | s | R-5.15 |
| `SUMMON_MAX_ACTIVE` | 6 | count | R-5.16 |
| `MIN_DAMAGE` | 1.0 | damage | R-6.7 |
| `DR_CAP` | 0.80 | fraction | R-6.4 |
| `RESIST_FLOOR` | -1.0 | fraction | R-6.5 |
| `RESIST_CAP` | 0.90 | fraction | R-6.5 |
| `CRIT_CHANCE_CAP` | 1.0 | fraction | R-6.3 |
| `CRIT_MULT_CAP` | 10.0 | × | R-6.3 |
| `PLAYER_BASE_REGEN_PER_S` | 0.0 | HP/s | R-7.2 |
| `SPAWN_IFRAME_S` | 0.25 | s | R-7.5 |
| `DEATH_DURATION_S` | 0.4 | s | R-7.6 |
| `PLAYER_DEATH_LOCKOUT_S` | 1.2 | s | R-7.8 |
| `ENEMY_CULL_DISTANCE_M` | 120.0 | m | R-7.9 |
| `PLAYER_BASE_HEALTH` | 100.0 | HP | R-7.11 |
| `STATUS_MAX_INSTANCES` | 12 | count | R-8.1 |
| `BURN_TICK_FRACTION` | 0.05 | fraction | R-8.5 |
| `POISON_TICK_FRACTION` | 0.03 | fraction | R-8.5 |
| `SHOCK_ARC_RANGE_M` | 4.0 | m | R-8.3 |
| `SHOCK_ARC_DAMAGE_FRACTION` | 0.5 | fraction | R-8.3 |
| `SHOCK_DAMAGE_TAKEN_PCT` | 0.15 | fraction | R-8.3 |
| `VULN_DAMAGE_TAKEN_PCT` | 0.25 | fraction | R-8.3 |
| `FREEZE_IMMUNITY_S` | 3.0 | s | R-8.6 |
| `FREEZE_IMMUNITY_ELITE_S` | 5.0 | s | R-11.18 |
| `SLOW_DEFAULT_MAGNITUDE` | 0.30 | fraction | R-8.3 |
| `STUN_BASE_DURATION_S` | 0.6 | s | R-8.9 |
| `STUN_IMMUNITY_S` | 1.5 | s after a stun ends, player only | R-8.12 |
| `CLEANSE_AGE_GATE_S` | 0 | s | R-8.10 |
| `ORB_RADIUS_M` | 0.15 | m | R-9.2 |
| `PICKUP_RADIUS_BASE_M` | 2.5 | m | R-9.2 |
| `MAGNET_PULL_SPEED_MPS` | 14.0 | m/s | R-9.4 |
| `MAGNET_RADIUS_MULT` | 1.0 | × | R-9.4 |
| `ELITE_HEAL_GLOBE_CHANCE` | 0.25 | fraction | R-9.3 |
| `ELITE_HEAL_AMOUNT` | 15 | HP | R-9.3 |
| `XP_BASE` | 8.0 | — | R-9.5 |
| `XP_EXPONENT` | 1.55 | — | R-9.5 |
| `XP_LINEAR` | 5.0 | — | R-9.5 |
| `PLAYER_LEVEL_CAP` | 50 | level | R-9.6 |
| `XP_ORB_VALUE_TO_ESSENCE` | 0.1 | Essence/XP | R-9.6 |
| `LEVEL_UP_GRACE_TICKS` | 6 | ticks | R-9.8 |
| `CHOICE_COUNT` | 3 | count | R-9.8 |
| `REROLLS_BASE` | 0 | count | R-9.10 |
| `BANISHES_BASE` | 0 | count | R-9.10 |
| `SKIP_ESSENCE` | 2 | Essence | R-9.10 |
| `SKIP_REFUND_XP` | 0 | XP | R-9.10 |
| `FALLBACK_HEAL_AMOUNT` | 20 | HP | R-9.11 |
| `FALLBACK_ESSENCE_AMOUNT` | 10 | Essence | R-9.11 |
| `FORTUNE_WEIGHT_COEF` | 0.10 | — | R-10.4 |
| `SYNERGY_WEIGHT_MULT` | 1.5 | × | R-10.13 |
| `MVP_STANDARD_ABILITY_COUNT` | 8 | count | R-10.15 |
| `MVP_PASSIVE_UPGRADE_COUNT` | 5 | count | R-10.15 |
| `ABILITY_LEVEL_MAX` | 5 | level | R-10.8 |
| `ABILITY_LEVEL_MAX_EVOLVED` | 6 | level | R-10.12 |
| `ATTRIBUTE_LEVEL_MAX` | 10 | level | R-10.8 |
| `PASSIVE_LEVEL_MAX` | 8 | level | R-10.8 |
| `SPAWN_RAMP_TIME_S` | 120.0 | s | R-11.5 |
| `DIFFICULTY_SETTING_MULT_EASY` | 0.5 | × | R-11.5 |
| `DIFFICULTY_SETTING_MULT_NORMAL` | 1.0 | × | R-11.5 |
| `DIFFICULTY_SETTING_MULT_HARD` | 1.25 | × | R-11.5 |
| `DIFFICULTY_MIN` | 0.8 | × | R-11.5 |
| `DIFFICULTY_MAX` | 6.0 | × | R-11.5 |
| `ENEMY_SPEED_CAP_MPS` | 9.0 | m/s | R-11.6 |
| `ENEMY_ATTACK_INTERVAL_FLOOR_S` | 0.35 | s | R-11.6 |
| `ENEMY_DETECT_RADIUS_M` | 30.0 | m | R-11.7 |
| `ENEMY_AGGRO_LEASH_M` | 70.0 | m | R-11.7 |
| `AI_THINK_INTERVAL_TICKS` | 6 | ticks | R-11.7 |
| `SEPARATION_RADIUS_M` | 0.9 | m | R-11.8 |
| `SEPARATION_STRENGTH` | 2.5 | — | R-11.8 |
| `AVOID_PROBE_M` | 1.0 | m | R-11.8 |
| `ENEMY_ACCEL_MPSS` | 24.0 | m/s² | R-11.8 |
| `ENEMY_MELEE_WINDUP_S` | 0.35 | s | R-11.10 |
| `EXPLOSIVE_FUSE_S` | 0.8 | s | R-11.10 |
| `EXPLOSIVE_RADIUS_M` | 3.5 | m | R-11.10 |
| `HIT_STAGGER_S` | 0.12 | s | R-11.11 |
| `STAGGER_MIN_HIT_FRAC` | 0.25 | × max health | R-11.11 |
| `SPAWN_BASE_RATE` | 0.45 | pts/s | R-11.13 |
| `SPAWN_BUDGET_BACKLOG_MAX` | 20 | pts | R-11.13 |
| `MAX_ENEMIES_ALIVE` | 250 | count | R-11.14 |
| `POOL_ENEMY_CAPACITY` | 320 | count | R-11.14 |
| `MAX_PROJECTILES_ALIVE` | 900 | count | R-11.14 |
| `SPAWN_RING_MIN_M` | 18.0 | m | R-11.15 |
| `SPAWN_RING_MAX_M` | 30.0 | m | R-11.15 |
| `SPAWN_MIN_PLAYER_DIST_M` | 15.0 | m | R-11.15 |
| `SPAWN_PLACEMENT_MAX_TRIES` | 8 | tries | R-11.15 |
| `SPAWN_ANCHOR_MAX_M` | 45.0 | m | R-11.15 |
| `INTER_WAVE_PAUSE_S` | 3.0 | s | R-11.17 |
| `ELITE_RANDOM_CHANCE` | 0.02 | fraction | R-11.18 |
| `ELITE_STAT_MULT` | 3.0 | × | R-11.18 |
| `ELITE_TYPE_COUNT_MVP` | 2 | count | R-11.20 |
| `ELITE_ALPHA_WEIGHT` | 60 | weight | R-11.20 |
| `ELITE_STORMSHELL_WEIGHT` | 40 | weight | R-11.20 |
| `BOSS_PHASE_COUNT` | 3 | count | R-12.3 |
| `BOSS_PHASE_THRESHOLDS` | [0.66, 0.33] | fraction | R-12.3 |
| `BOSS_PHASE_ATTACK_SPEED_MULT` | [1.0, 1.25, 1.5] | × | R-12.4 |
| `BOSS_PHASE_RECOVERY_MULT` | [1.0, 0.85, 0.65] | × | R-12.4 |
| `BOSS_TRANSITION_S` | 1.2 | s | R-12.5 |
| `BOSS_WINDUP_DEFAULT_S` | 0.80 | s | R-12.6 |
| `BOSS_ACTIVE_DEFAULT_S` | 0.30 | s | R-12.6 |
| `BOSS_RECOVERY_DEFAULT_S` | 0.70 | s | R-12.6 |
| `BOSS_HEAVY_WINDUP_S` | 1.40 | s | R-12.6 |
| `BOSS_MIN_WINDUP_S` | 0.40 | s | R-12.7 |
| `SURVIVAL_BOSS_ENRAGE_AFTER_S` | 240 | s | R-12.7 |
| `ENRAGE_SPEED_MULT` | 1.30 | × | R-12.7 |
| `ENRAGE_INTERVAL_MULT` | 0.75 | × | R-12.7 |
| `ENRAGE_WINDUP_MULT` | 0.80 | × | R-12.7 |
| `BOSS_FEELER_COUNT` | 5 | count | R-12.15 |
| `BOSS_FEELER_COS` | [1, cos 30°, cos 30°, cos 60°, cos 60°] | — | R-12.15 |
| `BOSS_FEELER_SIN` | [0, +sin 30°, −sin 30°, +sin 60°, −sin 60°] | — | R-12.15 |
| `BOSS_FEELER_LENGTH_M` | 4.0 | m | R-12.15 |
| `BOSS_STEER_COMMIT_TICKS` | 30 | ticks | R-12.15 |
| `BOSS_FACE_WALK_FRACTION` | 0.1 | × step | R-12.15 |
| `SLAM_ZONE_DAMAGE` | 22 | damage | R-12.8 |
| `SLAM_ZONE_RADIUS_M` | 5.0 | m | R-12.8 |
| `SLAM_ZONE_WINDUP_S` | 1.0 | s | R-12.8 |
| `RIFT_SPAWN_INTERVAL_S` | 8.0 | s | R-12.8 |
| `BOSS_INTRO_S` | 3.0 | s | R-12.9 |
| `BOSS_DEBUFF_MULT` | 0.5 | × | R-12.10 |
| `BOSS_DAMAGE_CAP_PER_HIT` | 0 | damage | R-12.10 |
| `BOSS_HEALTH_SCALE_COEF` | 0.15 | — | R-12.11 |
| `BOSS_SUMMON_CAP` | 12 | count | R-12.12 |
| `PORTAL_MIN_ENEMY_CLEAR_M` | 10.0 | m | R-13.4 |
| `BOSS_TRIGGER_RADIUS_M` | 25.0 | m | R-13.6 |
| `MAX_SUB_STEPS` | 5 | ticks | R-14.2 |
| `INPUT_DEADZONE` | 0.15 | — | R-14.6 |
| `ESSENCE_GUARDIAN` | 50 | Essence | R-15.3 |
| `ESSENCE_FINAL_BOSS` | 150 | Essence | R-15.3 |
| `ESSENCE_RUN_COMPLETE_PER_REGION` | 50 | Essence | R-15.3 |
| `SURVIVAL_ESSENCE_DIVISOR` | 100 | — | R-15.3 |
| `SETTLE_EPSILON` | 1e-6 | Essence | R-15.4 |
| `META_UPGRADE_LEVEL_MAX` | RETIRED | tombstone: no longer applies (R-15.15) | R-15.5 |
| `META_STAT_MULT_CAP` | RETIRED | tombstone: no longer applies (R-15.15) | R-15.9 |
| `CREATURE_STAT_MULT_MAX` | 1.30 | × | R-15.8 |
| `RNG_STREAM_COUNT` | 6 | count | R-16.1 |
| `ROUND_DIFFICULTY_STEP` | 0.05 | × per wave | R-11.22 |
| `ARCHETYPE_UNLOCK_ROUND_BASIC` | 1 | round | R-11.23 |
| `ARCHETYPE_UNLOCK_ROUND_FAST` | 2 | round | R-11.23 |
| `ARCHETYPE_UNLOCK_ROUND_RANGED` | 3 | round | R-11.23 |
| `ARCHETYPE_UNLOCK_ROUND_TANK` | 4 | round | R-11.23 |
| `ARCHETYPE_UNLOCK_ROUND_EXPLOSIVE` | 5 | round | R-11.23 |
| `ROUND_BURST_BASE_POINTS` | 4 | pts | R-11.24 |
| `ROUND_BURST_STEP_POINTS` | 1 | pts per round | R-11.24 |
| `DIFFICULTY_TARGET_NOBUILD_WIN_MAX` | 0.10 | win rate | R-11.25 |
| `DIFFICULTY_TARGET_MIDBUILD_WIN_MIN` | 0.25 | win rate | R-11.25 |
| `DIFFICULTY_TARGET_MIDBUILD_WIN_MAX` | 0.50 | win rate | R-11.25 |
| `DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MIN` | 0.25 | win rate | R-11.25 |
| `DIFFICULTY_TARGET_EASY_NOBUILD_WIN_MAX` | 0.50 | win rate | R-11.25 |
| `CHALLENGE_WIN_DROP_MIN` | 0.10 | win rate | R-11.25 |
| `DUAL_MODIFIER_REGION_MIN` | 2 | region index | R-11.26 |
| `ROUND_CHOICE_EVERY_N_ROUNDS` | 1 | rounds | R-19.9 |
| `ROUND_CHOICE_NONCOMMON_WEIGHT_MULT` | 1.5 | × | R-19.9 |
| `EVENT_BLESSING_WEIGHT` | 30 | weight | R-19.7 |
| `EVENT_BLESSING_MIN_ROUND` | 1 | round | R-19.7 |
| `EVENT_BLESSING_DURATION_S` | 20 | s | R-19.7 |
| `EVENT_TREASURE_WEIGHT` | 25 | weight | R-19.7 |
| `EVENT_TREASURE_MIN_ROUND` | 2 | round | R-19.7 |
| `EVENT_TREASURE_DURATION_S` | 20 | s | R-19.7 |
| `EVENT_SURGE_WEIGHT` | 25 | weight | R-19.7 |
| `EVENT_SURGE_MIN_ROUND` | 2 | round | R-19.7 |
| `EVENT_SURGE_DURATION_S` | 20 | s | R-19.7 |
| `EVENT_STAR_WEIGHT` | 20 | weight | R-19.7 |
| `EVENT_STAR_MIN_ROUND` | 3 | round | R-19.7 |
| `EVENT_STAR_DURATION_S` | 20 | s | R-19.7 |
| `BLESSING_DAMAGE_PCT` | 0.25 | fraction | R-19.7 |
| `BLESSING_REGEN_PER_S` | 2.0 | HP/s | R-19.7 |
| `TREASURE_IMP_HP` | 30 | HP | R-19.7 |
| `TREASURE_IMP_SPEED_MPS` | 5.0 | m/s | R-19.7 |
| `TREASURE_IMP_RADIUS_M` | 0.35 | m | R-19.7 |
| `TREASURE_IMP_HEIGHT_M` | 1.0 | m | R-19.7 |
| `TREASURE_IMP_XP_ORBS` | 3 | count | R-19.7 |
| `TREASURE_IMP_ESSENCE` | 25 | Essence | R-19.7 |
| `IMP_FURY_WEIGHT` | 40 | weight | R-19.14 |
| `IMP_GALE_WEIGHT` | 30 | weight | R-19.14 |
| `IMP_LODESTONE_WEIGHT` | 30 | weight | R-19.14 |
| `IMP_BOON_DURATION_S` | 180 | s | R-19.14 |
| `IMP_FURY_DAMAGE_PCT` | 0.25 | fraction | R-19.14 |
| `IMP_GALE_MOVE_SPEED_PCT` | 0.15 | fraction | R-19.14 |
| `IMP_GALE_ATTACK_SPEED_PCT` | 0.20 | fraction | R-19.14 |
| `SURGE_SPAWN_MULT` | 1.6 | × | R-19.7 |
| `SURGE_XP_MULT` | 2.0 | × | R-19.7 |
| `STAR_FALL_INTERVAL_S` | 2.0 | s | R-19.7 |
| `STAR_FALL_RADIUS_M` | 14.0 | m | R-19.7 |
| `STAR_TELEGRAPH_S` | 1.2 | s | R-19.7 |
| `STAR_IMPACT_RADIUS_M` | 3.0 | m | R-19.7 |
| `STAR_IMPACT_DAMAGE` | 30 | damage | R-19.7 |
| `STAR_SHARD_ORB_COUNT` | 2 | count | R-19.7 |
| `STAR_HEAL_GLOBE_CHANCE` | 0.2 | fraction | R-19.7 |
| `BOSS_DAMAGE_SCALE_COEF` | 0.35 | — | R-12.11 |
| `NO_HEALING_MULT` | 0 | × | R-1.18 |
| `GLASS_JAW_MAX_HEALTH_MULT` | 0.5 | × | R-1.18 |
| `PUFFED_UP_RENDER_SCALE` | 1.6 | × | R-1.18 |
| `SHY_GEMS_FLEE_SPEED_MPS` | 4.0 | m/s | R-1.19 |
| `SHY_GEMS_FLEE_RADIUS_MULT` | 2.0 | × | R-1.19 |
| `BRUTAL_ENEMY_DAMAGE_MULT` | 1.75 | × | R-1.20 |
| `SWARM_SPAWN_MULT` | 1.5 | × | R-1.20 |
| `BRUTAL_REWARD_MULT` | 1.5 | × | R-1.21 |
| `SWARM_REWARD_MULT` | 1.5 | × | R-1.21 |
| `GAUNTLET_REWARD_MULT` | 2 | × | R-1.21 |
| `GAUNTLET_VICTORY_SIGILS` | 1 | count | R-1.21 |

---

## 18. Invariants and edge cases

**R-18.1 — No double-damage from one projectile instance.** A projectile instance damages any given entity at most once; the per-projectile hit-set is keyed by packed entity handle (R-5.11).

**R-18.2 — Input edge consumption.** A `pressed` bit is consumed by exactly one tick. No button press is applied twice, and no press survives a session-state change (it is cleared on entering `PAUSED`, `LEVEL_UP`, `BOSS_INTRO`, `RUN_RESULTS`).

**R-18.3 — Spawn placement failure.** If no valid ring position is found within `SPAWN_PLACEMENT_MAX_TRIES` and no anchor is available, the spawn is skipped for the tick; the points remain in the accumulator (clamped) and retry next tick. No enemy is ever spawned inside geometry or within `SPAWN_MIN_PLAYER_DIST_M` of the player.

**R-18.4 — Arena saturation.** When `aliveEnemies == MAX_ENEMIES_ALIVE`, spawns pause; the accumulator clamps at `SPAWN_BUDGET_BACKLOG_MAX`. When the projectile count hits `MAX_PROJECTILES_ALIVE`, new projectile spawns are dropped silently and counted for profiling. Neither condition is an error.

**R-18.5 — Player at 0 HP with a pending heal.** Heals resolve at the top of the tick, before damage. If a heal and a killing blow occur on the same tick, the heal applies first, then damage; if health is still ≤ 0, the player dies. A heal scheduled for the same tick a death lockout begins is discarded (R-7.10).

**R-18.6 — No recursive damage.** Damage triggered by a `DamageDealt`/`EntityDied` handler is queued to the next tick and never resolved within the current instance (R-5.14). A hit cannot, within one tick, cascade an unbounded chain.

**R-18.7 — Level-up discarded on death.** If the player dies while a level-up is queued or open, the level-up is discarded and the run proceeds to `RUN_RESULTS` (R-9.13). XP banked is not applied.

**R-18.8 — Single save write per events.** The save service writes at most once per discrete event (run end, unlock, camp purchase, settings change), never per tick (init brief §18, R-15.4).

**R-18.9 — Determinism preserved under pause.** Entering and leaving any non-`RUN_ACTIVE` state does not advance gameplay streams, does not leave a partial tick, and clears the accumulator (R-14.2, R-14.9). A replay that includes pauses yields the same hash as one that excludes them for the same number of simulated ticks.

**R-18.10 — Tab suspended mid-level-up.** If the tab is hidden while `LEVEL_UP` is open, the session stays in `LEVEL_UP` (not `PAUSED`); on return the overlay is unchanged and the accumulator is zero. If it was hidden during `RUN_ACTIVE`, it enters `PAUSED` (R-14.5).

**R-18.11 — Boss killed during `PHASE_TRANSITION`.** A boss cannot take damage during `PHASE_TRANSITION` (R-12.5), so it cannot die there. If a queued next-tick damage instance would kill it, the instance resolves after the transition.

**R-18.12 — Orb collected during `REGION_TRANSITION`.** Orb collection is frozen during `REGION_TRANSITION` (R-14.3); uncollected orbs despawn with the old region and their XP is lost. No banked XP is lost (R-9.7).

**R-18.13 — Entity reached by two simultaneous AoE ticks.** Each instance is a distinct damage instance and both resolve (multi-hit is intentional); the no-double-damage invariant applies only within a single projectile instance (R-18.1).

**R-18.14 — Elite promotion when elite type is banned.** If the elite archetype is not in the active content registry, promotion (R-11.18) is skipped and the normal spawn proceeds.

**R-18.15 — Meta upgrade purchased mid-run.** Permanent upgrades may only be purchased from the hub, never during a run; the run's derived stats are frozen at run start except for in-run upgrades. This keeps a run's numbers reproducible from its input tape and its `metaStats` (R-15.13; `DECISIONS.md` D-300). The hub's purchase path refuses while a run is live; the run reads the profile's levels once, when it is built.
**Amendment (`DECISIONS.md` D-576).** The Lab is retired (R-15.15), so no permanent upgrade or `metaStats` exists. The rule now covers the camp's permanent purchases: tree points (R-22.13) and gear operations (R-23.6, R-23.20) are refused while a run is live, and a run reads the tree and equipped gear once, when it is built (R-22.8).

**R-18.16 — Fetch/asset failure policy.** Asset load failure is a services-layer concern; it must not despawn entities or alter sim state. A missing behavior module reference is a content validation error caught at load, not a runtime branch (charter §2.4).

**R-18.17 — Pool exhaustion.** If a pool (enemy, projectile, orb, effect) is exhausted, the request is dropped and counted; the sim never allocates unbounded memory mid-tick (init brief §16.2).

**R-18.18 — Zero-length move vector.** A zero move vector never produces NaN: normalization guards against magnitude < `EPS_NORM = 1e-6` by returning zero.

**R-18.19 — Difficulty clamp under long Survival runs.** `D` is clamped at `DIFFICULTY_MAX` (R-11.5), so a very long Survival run plateaus rather than diverging numerically.

**R-18.20 — Reroll with an empty pool.** If a reroll is used when no eligible upgrade remains (all maxed), the reroll is refunded and the screen falls back to R-9.11.

---

## 19. Rounds, round events and the round-end choice

A *round* is the unit the run escalates by and rewards at. This section owns the round index, the per-round event and the round-end choice; the escalation numbers are R-11.22–R-11.24. The owner asked for the look, the escalation, the event and the choice together (`DECISIONS.md` D-33).

**R-19.1 — Round and round index.** A round is one wave of a wave region (R-1.6) in Classic, and one `WAVE_DURATION_S` span of `runTimeS` in Survival, which has no waves. `roundIndex` is 1-based:
- Classic: `roundIndex = (regionIndex − 1) × WAVES_PER_WAVE_REGION + max(waveIndex, 1)`. Regions 1 and 2 hold rounds 1–10; region 3 has no waves and holds a single value.
- Survival: `roundIndex = 1 + floor(runTimeS / WAVE_DURATION_S)`. `runTimeS` is frozen outside `RUN_ACTIVE` and `BOSS_INTRO` (R-1.15), so rounds do not advance across a pause or an open choice.
A gate encounter (R-1.8) is not a round: none starts or clears during it, and `roundIndex` holds its last value.

**R-19.2 — Round lifecycle.** In this order:
1. **Round start.** Classic: the stage machine enters `WAVE_ACTIVE` for a wave. Survival: the first round starts with the run, and each later one when `runTimeS` crosses a multiple of `WAVE_DURATION_S`. At a round start the sim emits `RoundStarted`, applies the round burst (R-11.24), then draws and starts the round's event (R-19.5, R-19.6).
2. **Round clear.** Classic: the wave's duration elapses (the stage machine's `WAVE_COMPLETE` entry, R-1.6). Survival: the next multiple of `WAVE_DURATION_S` is crossed. A round clears by time and never requires the arena to be empty. At a round clear the sim ends the active event (R-19.6), emits `RoundCleared`, then requests the round-end choice (R-19.9).
3. In Survival the clear of round `k` and the start of round `k + 1` happen on the same tick, the clear first.
4. `RoundSystem` ticks only in `RUN_ACTIVE` (R-14.3). A Survival boundary reached during `BOSS_INTRO` is processed on the first `RUN_ACTIVE` tick after the intro, in the same order.

**R-19.3 — Round state.** `RoundSystem` owns `world.round`: `roundIndex`, the active event (its id, ticks remaining and effect state), the previous round's event id, `pendingRoundChoice`, and the temporary modifiers an event sets (`eventSpawnMult`, `eventXpMult`, the stat buff). All of it is hashed (R-16.5) and none of it is read by `render`. Other systems read the modifiers only through `world.round`: the spawn system (R-11.17), orb creation (R-9.1) and derived stats (`05` §5.3, the in-run percentage pool).

**R-19.4 — `STREAM_EVENT`.** Stream 5 has one consumer class, `RoundSystem` and the effect factories it calls. It draws the event pick (R-19.5), the treasure imp's spawn angle (R-19.7), each falling star's position and heal-globe roll (R-19.7), and the caught imp's boon (R-19.14). Nothing else draws from it, and `RoundSystem` draws from no other gameplay stream (R-16.2): not `STREAM_SIM`, not `STREAM_LOOT`, and not `STREAM_CHOICE` (the round-end offer is drawn by the offer generator, R-19.9). Adding the stream changes no draw that a system existing before it makes from streams 0–4.

**R-19.5 — Event draw.** At each round start exactly one event is drawn from the registry of event definitions (`11` §5.21):
- Eligible: events whose `minRound ≤ roundIndex` and whose `modes` contain the current mode.
- If more than one event is eligible, the previous round's event is removed from the set (no immediate repeat).
- Draw one `u ∈ [0, 1)` from `STREAM_EVENT`; walk the eligible events in ascending event id, accumulating `weight`; pick the first whose cumulative weight is `≥ u × Σweight` (R-16.4). The draw is made whenever the set is non-empty, so a round makes exactly one draw.
- An empty set starts no event and draws nothing. The content validator rejects a registry whose eligible set is empty at round 1, naming this rule.

**R-19.6 — Event lifetime.** An event has a `durationS` (R-19.7), converted at load (R-1.1). It starts at its round start and ends when its ticks elapse or its round clears, whichever is first. At most one event is active. Its ticks elapse only while `RoundSystem` runs, so a pause or an open choice does not consume them. Load-time check: `durationS ≤ WAVE_DURATION_S`, so an event always ends inside its round. Ending an event runs the effect's `end` step (R-19.8): remove modifiers and the buff, cancel unresolved telegraphs, and let a surviving treasure imp escape.

**R-19.7 — MVP event catalogue.** Four events. Every number is here; the content records (`11` §5.21) carry the same values at their definition site.

| Event id | Display name | Weight | `minRound` | Duration | Effect key |
|---|---|---|---|---|---|
| `blessing_aura` | Dawn Blessing | `EVENT_BLESSING_WEIGHT = 30` | `EVENT_BLESSING_MIN_ROUND = 1` | `EVENT_BLESSING_DURATION_S = 20` | `player_buff` |
| `treasure_imp` | Gilded Imp | `EVENT_TREASURE_WEIGHT = 25` | `EVENT_TREASURE_MIN_ROUND = 2` | `EVENT_TREASURE_DURATION_S = 20` | `spawn_fleeing_enemy` |
| `demon_surge` | Demon Surge | `EVENT_SURGE_WEIGHT = 25` | `EVENT_SURGE_MIN_ROUND = 2` | `EVENT_SURGE_DURATION_S = 20` | `director_modifier` |
| `star_fall` | Star Fall | `EVENT_STAR_WEIGHT = 20` | `EVENT_STAR_MIN_ROUND = 3` | `EVENT_STAR_DURATION_S = 20` | `hazard_rain` |

All four allow both modes.

- **Dawn Blessing** (reward: a buff). While active the player gains `BLESSING_DAMAGE_PCT = 0.25` as a `damagePct` entry (R-6.2) and `BLESSING_REGEN_PER_S = 2.0` HP/s of regeneration (R-7.2), as an in-run pool entry recomputed at start and at end (`05` §5.4). It is not a meta contribution (R-18.15).
- **Gilded Imp** (reward: Essence, XP and a boon, R-19.14). At start one `treasure_imp` enemy spawns on the R-11.15 ring (its distances, rejection and tries; `SPAWN_MIN_PLAYER_DIST_M` unchanged), with its angle drawn from `STREAM_EVENT`. Its record: tier `basic` (R-9.1 rewards unchanged), `TREASURE_IMP_HP = 30`, `TREASURE_IMP_SPEED_MPS = 5.0`, damage `0`, capsule `TREASURE_IMP_RADIUS_M = 0.35` × `TREASURE_IMP_HEIGHT_M = 1.0`, `xpOrbCount = TREASURE_IMP_XP_ORBS = 3` (R-9.3). It runs `flee_low_hp` (`06` §3.3) with the flee threshold at its maximum, so it flees at all times and never attacks. It takes an `Enemy` row (R-11.14) and is scaled by `D` like any non-boss (R-11.6). If it is killed while the event is active, `RoundSystem` banks `TREASURE_IMP_ESSENCE = 25` Essence (reason `roundEvent`) on top of the normal kill rewards, and grants one boon (R-19.14). If it is alive when the event ends it escapes: it despawns without reward.
- **Demon Surge** (reward: double XP, at a price). While active `eventSpawnMult = SURGE_SPAWN_MULT = 1.6` (R-11.17) and `eventXpMult = SURGE_XP_MULT = 2.0` (R-9.1, applied to orbs created while active). Both return to `1.0` at the end.
- **Star Fall** (reward: pickups, with a hazard). Every `STAR_FALL_INTERVAL_S = 2.0` s from the event's start one star is placed at an angle `2π × u₁` and distance `STAR_FALL_RADIUS_M × sqrt(u₂)` from the player (R-16.6 permits `sin`, `cos` and `sqrt`; `u₁`, `u₂` from `STREAM_EVENT`), rejected like R-11.15 (obstacle, out of bounds, up to `SPAWN_PLACEMENT_MAX_TRIES`, else that interval is skipped). The star telegraphs for `STAR_TELEGRAPH_S = 1.2` s, then impacts: every unit within `STAR_IMPACT_RADIUS_M = 3.0`, the player and enemies alike, takes `STAR_IMPACT_DAMAGE = 30` Lightning damage through the same telegraphed ground-AoE volume as `slamZone` (R-12.8, `07` §6.2), hitting both factions; the damage goes through the pipeline with no attacker (`07` §6.4), so no parallel damage path exists. At impact `STAR_SHARD_ORB_COUNT = 2` XP orbs appear at the centre, and with probability `STAR_HEAL_GLOBE_CHANCE = 0.2` (a `STREAM_EVENT` draw) a heal globe (R-9.3). A telegraph still unresolved at the event's end is cancelled with no damage and no pickups. At most one telegraph is in flight, so the zone cap (`13` §3 row 6) is never approached.

**R-19.8 — Effect dispatch.** A `RoundEventDef` names an effect key and its params. Effect keys are registry keys (`10` §8): no `switch` or `if`-chain on an event id or an effect key outside the registry (`AGENTS.md` §3). An effect implements `start`, `tick` and `end`. A new event that reuses an effect key is one data record plus one registry line; a new effect key is one factory file plus one registry line.

**R-19.9 — Round-end choice.** At a round clear (R-19.2) the player is offered one choice of `CHOICE_COUNT` candidates whenever `roundIndex` is a multiple of `ROUND_CHOICE_EVERY_N_ROUNDS = 1` (so, at the MVP value, after every round). It is drawn by the R-9.9 generator from `STREAM_CHOICE` with the source set to `round`:
- **Pool.** Eligible (R-10.6) upgrades of category `NewAbility`, `AbilityUpgrade`, `Special` (the powers) and `Attribute`. `Passive` upgrades are offered only by level-ups. The R-9.11 fallback ladder still fills a shortfall.
- **Composition.** Candidate 1 is drawn from the powers only, candidate 2 from the attributes only, candidate 3 from both; a candidate already drawn is removed from later pools (R-9.9). A slot whose restricted pool is empty is drawn from the union. The UI lists candidates in drawn order (R-9.9).
- **Rarity.** The R-10.3 and R-10.4 weights apply, then every non-common weight is multiplied by `ROUND_CHOICE_NONCOMMON_WEIGHT_MULT = 1.5` before normalising, so a round reward skews rarer than a level-up. `04` §8.5 owns the algorithm's shape.

**R-19.10 — Coexistence with XP level-ups.**
- A round-end choice is not a level-up: it grants no level and no XP, emits no `LevelReached`, leaves `xpToNext` and the level cap (R-9.6) alone, and is offered at the level cap too.
- It runs in session phase `LEVEL_UP` (R-1.14) under the R-14.3 matrix unchanged. It skips `LEVEL_UP_GRACE_TICKS`: its trigger is a timer, so there is no killing blow to resolve. It emits `RoundChoiceOffered` in place of `LevelUpOffered`; application emits the usual `UpgradeApplied` (R-10.11).
- If an XP level-up is pending or open at a round clear, `pendingRoundChoice` is set, and the round-end choice opens after the last queued level-up is spent. The session does not return to `RUN_ACTIVE` between them (R-9.8 step 6 returns only after both).
- Rerolls, banishes and skips (R-9.10) are the same per-run budgets for both sources. A skip grants `SKIP_ESSENCE`.
- The R-1.10 forced region-clear choice is unchanged and independent: the last round of a wave region yields its round-end choice, then, after the portal, the R-1.10 choice. Merging the two (the last round's choice satisfies R-1.10) was considered and not chosen (`DECISIONS.md` D-33).
- `ROUND_CHOICE_EVERY_N_ROUNDS = 1`: a Classic run then holds ten round choices plus the two R-1.10 choices.

**R-19.11 — Interruptions.** A death while a round choice is queued or open discards it and the run proceeds to `RUN_RESULTS` (R-18.7, R-9.13). A round choice has no timeout (R-9.8). A round clear in a wave region's last wave opens its choice before the stage machine proceeds, because `StageSystem` is frozen in `LEVEL_UP` (R-14.3).

**R-19.12 — Survival.** Rounds, events, bursts and round-end choices apply in Survival with R-19.1's time-derived index. Its difficulty scalar carries no round term (R-11.22). Survival gets the round loop (`DECISIONS.md` D-33).

**R-19.13 — Event Essence.** Essence from an event is banked into the run ledger like a kill's (R-15.4), counts in `essenceEarned`, and is credited once at `RUN_RESULTS` (R-18.8). It never enters a choice pool.

**R-19.14 — Gilded Imp boons.** *(`DECISIONS.md` D-707)* On the tick the Gilded Imp's kill is banked (R-19.7), after its Essence, `RoundSystem` draws one `u` from `STREAM_EVENT` (R-19.4) and grants the boon it picks, by weight, walking the list in ascending id and taking the first whose cumulative weight is `≥ u × Σweight` (R-19.5's rule). The list (`content/events/imp-boons`):

| Boon id | Name | Weight | Grants |
|---|---|---|---|
| `imp_fury` | Gilded Fury | `IMP_FURY_WEIGHT = 40` | `damagePct` `+IMP_FURY_DAMAGE_PCT = 0.25` for `IMP_BOON_DURATION_S = 180` s |
| `imp_gale` | Gilded Gale | `IMP_GALE_WEIGHT = 30` | `moveSpeedPct` `+IMP_GALE_MOVE_SPEED_PCT = 0.15` and `basicAttackSpeedPct` `+IMP_GALE_ATTACK_SPEED_PCT = 0.20` for `IMP_BOON_DURATION_S` |
| `imp_lodestone` | Lodestone | `IMP_LODESTONE_WEIGHT = 30` | one Lodestone (R-23.29) at the player's position |

- A timed boon is an R-21.9 buff: its entries go into the run's pools with the boon id as source until the tick `IMP_BOON_DURATION_S` later, and they are dropped when that tick is reached. Catching another imp that draws the same boon restarts its duration and does not stack; the two timed boons can be active together. A boon outlives the round and the event; it ends at its duration or with the run.
- The Lodestone boon drops the pickup with no draw of its own; it is collected on the next pickup pass and vacuums the field as R-23.30 says.
- An imp that escapes, or that is never spawned (R-19.8's refusal), grants nothing and draws nothing.
- Load-time validation requires each weight > 0, the ids in ascending order, and each timed boon to hold at least one entry and a duration > 0; a failure names the file, the field and R-19.14.
- The HUD shows each active timed boon as a chip beside the status chips (`08` §6.2 H13): its icon on a gold tile, its effect and the time it has left; the projection carries them as `boons` (`02` §9.2).

## 20. Classes

**Status: P4 (`15-roadmap.md` §13), built in part.** Branch B2 is built: the class roster and stat block (§20, R-20.1–R-20.8, R-20.10, R-20.11, R-20.12, R-20.13), the dash styles, evasion and the self buff, class-gated offers (§21, R-21.1–R-21.5, R-21.9, R-21.12, R-21.13) and the weapon-type rows of R-23.3. Branch B3 is built: the area benchmark (R-20.9) and the rest of the class kits (R-21.6–R-21.8, R-21.10, R-21.11). Branch B4 is built: gear, loot and gold (§23, R-23.1–R-23.23), and upgrade risk is built (R-23.24–R-23.28, D-577), the budget weights and the permanent-build clamp (R-22.5, R-22.8; the tree half of R-22.8 arrives with B5), and the drop and gold presentation (R-24.7's drop and gold rows, R-24.9, R-24.10). The rest of §20–§25 is designed, not built. The owner expanded the scope for classes, class kits, a class skill tree, persistent gear, gold and loot, combat feedback and per-skill visual effects (`DECISIONS.md` D-460). Three things in §20–§25 are owner decisions: gold as a separate currency (D-472), the names (D-473) and the requirement of a distinct effect per skill (D-474). Every value in §20–§25 is owner-to-confirm (D-461–D-474). Until P4's branches land, the rules of §1–§19 describe the running game and the unbuilt parts of these sections describe the target. Each section carries its own constants table; §17 lists the constants of §1–§19 only.

**R-20.1 — Class roster.** Three classes: `archer`, `mage` and `warrior`. Each creature record names exactly one `classId` (`11` §13), and each class is played by exactly one MVP creature: `aquafin` is the Archer, `emberling` the Mage and `thornback` the Warrior (D-461). The creatures keep their ids, models and unlock requirements (R-15.7). A class record (`ClassDef`, `content/classes`) holds the class stat block (R-20.2), the basic attack (R-20.6), the dash style (R-21.2), the weapon types (R-23.3), the slot set (R-23.1, added by branch B4) and the tree id (R-22.12, added by branch B5).

**R-20.2 — Class stat block.** Base values per class. A `pct` value enters the stat's in-run pool as a run-start entry (R-20.3); a negative value is legal here and nowhere else in a creature record.

| Stat | Constant | Archer | Mage | Warrior | Enters |
|---|---|---|---|---|---|
| health multiplier | `CLASS_HEALTH_MULT_{ARCHER,MAGE,WARRIOR}` | 1.00 | 0.80 | 1.30 | `baseMaxHealth = PLAYER_BASE_HEALTH × mult` (R-7.11) |
| damage reduction | `CLASS_DR_{…}` | 0.05 | 0.00 | 0.12 | `defenderDR` sum (R-6.4, R-7.4) |
| move speed multiplier | `CLASS_MOVE_MULT_{…}` | 1.15 | 1.00 | 0.90 | `baseMoveSpeedMult` (R-15.8, R-3.1) |
| dash recharge | `CLASS_DASH_RECHARGE_PCT_{…}` | +0.22 | 0.00 | −0.20 | `ΣdashRechargePct` (R-3.16) |
| area damage | `CLASS_AREA_DMG_PCT_{…}` | −0.10 | +0.25 | +0.10 | `areaDamagePct` (R-20.4) |
| skill cooldown reduction | `CLASS_SKILL_CDR_PCT_{…}` | +0.15 | −0.10 | +0.05 | `skillCooldownPct` (R-20.4) |
| basic-attack speed | `CLASS_BASIC_SPEED_PCT_{…}` | +0.28 | −0.3475 | +0.30 | `basicAttackSpeedPct` (R-20.4) |
| basic-attack damage | `CLASS_BASIC_DMG_PCT_{…}` | 0.00 | +0.1333 | +0.30 | `basicAttackDamagePct` (R-20.4) |
| evade chance | `CLASS_EVADE_{…}` | 0.08 | 0.00 | 0.00 | `evadeChance` (R-21.5) |
| crit chance ceiling | `CLASS_CRIT_CHANCE_MAX_{…}` | 1.0 | 0 | 1.0 | the ceiling on the player's crit chance, not a pool entry (R-20.12) |
| attack reach | `CLASS_ATTACK_RANGE_MAX_{…}` | 18 | 16 | 14 | the ceiling on every player ability's `range` in metres, not a pool entry (R-20.13) |

The R-15.8 cap still binds: no class value lifts a derived stat above `CREATURE_STAT_MULT_MAX` (the largest are the Warrior's health, basic-attack damage and basic-attack rate, at the cap, and the Archer's basic-attack rate `1.28`). A value below the reference profile is not capped. This supersedes R-15.8's amendment (D-91): the three records are no longer equal.

**Amendment (`DECISIONS.md` D-594, the owner's ruling).** The Mage's basic-attack speed is `−0.3475` (was `−0.13`), so its basic attack's interval is 4/3 of the former interval, and its basic-attack damage is `+0.1333` (was `−0.15`), so its basic DPS stays at the R-20.8 figure. Owner to confirm.

**Amendment (`DECISIONS.md` D-604, owner-approved).** The Warrior's basic-attack speed is `+0.30` (was `+0.10`), the value at which the Warrior's mid-build Normal win rate meets R-11.25's mid-build band under the play bot's close-range branch; that band applies to the Warrior by owner decision (D-604), and R-11.25's other targets stay Maren-only. Its basic-attack rate is at the R-15.8 cap; R-20.8 and R-20.9 give the new figures.

**R-20.3 — Run-start entries.** At run start the class block is folded into the run's derived stats once, as creature `statModifiers` (R-15.8) and the two base multipliers. These entries sit in the in-run pools of R-6.2 beside upgrades; they are not capped by R-22.8's permanent-build clamp. They are part of the content record, so `contentVersion` (R-16.8) covers them and no new run constant is needed.

**R-20.4 — Class stat keys.** Five stat keys are appended to the upgrade stat vocabulary (`11` §13):
- `basicAttackDamagePct` joins the R-6.2 percentage pool of damage instances from the basic attack (R-20.6) and from no other ability.
- `basicAttackSpeedPct` sets the basic attack's interval to `attackIntervalS × Π(trackMult) / (1 + ΣbasicAttackSpeedPct)`, floored at `BASIC_ATTACK_INTERVAL_FLOOR_S`, rounded to whole ticks (R-1.1).
- `skillCooldownPct` sets the cooldown of every `cooldown`-trigger ability and the ultimate (R-5.3, R-5.15) to `cooldownS × (1 − Σ)`, with `Σ` clamped to `[−SKILL_CDR_FLOOR, SKILL_CDR_CAP]`. It does not touch interval abilities or the dash.
- `areaDamagePct` joins the percentage pool of every area-flagged instance: deliveries `aoe_burst`, `ground_zone`, `ground_line`, `aura`, and the leap landing (R-21.4).
- `evadeChance` is R-21.5's.

**R-20.5 — Class ordering invariant.** The owner fixed six orderings (D-460). The content validator checks them at load on the effective base values below, for every class and, for the Warrior, for each weapon type (R-23.3), with no tree, gear or upgrade applied. Every comparison is strict. A failure names the class file, the field and this rule.

| Ordering | Measured as |
|---|---|
| HP and defence: Warrior > Archer > Mage | `PLAYER_BASE_HEALTH × CLASS_HEALTH_MULT`, and separately `CLASS_DR` |
| Mobility: Archer > Mage > Warrior | `PLAYER_MAX_SPEED_MPS × CLASS_MOVE_MULT`, and separately the dash recharge period (R-3.16) |
| AoE damage: Mage > Warrior > Archer | `1 + CLASS_AREA_DMG_PCT`, and separately R-20.9's peak and kit area scores |
| Skill cast speed: Archer > Warrior > Mage | `1 / (1 − CLASS_SKILL_CDR_PCT)` |
| Basic-attack speed: Archer > Warrior > Mage | `(1 + basicAttackSpeedPct) / attackIntervalS` of the basic attack, weapon type included |
| Basic-attack damage: Warrior > Archer (the Mage is exempt) | `baseDamage × (1 + basicAttackDamagePct)` of the basic attack, weapon type included; the Mage is not compared |

**Amendment (`DECISIONS.md` D-594, the owner's ruling).** The per-hit row orders the Warrior above the Archer only. The Mage is exempt as the slow heavy caster: after its basic attack slowed (R-20.2), its per-hit damage is raised so its basic DPS stays above `CLASS_START_DPS_MIN` (R-20.10), and it hits hardest per hit. The validator checks that row with two classes; every other row keeps its three-class order. Owner to confirm.

The orderings bind the base class and are hard constraints there (D-460). At equal investment they hold too: tree nodes and gear lines are sized by the same R-22.5 weights for every class and enter additive pools, so the same entry added to every class keeps each single-stat ordering above; two classes can only tie, where a clamp or floor binds (`SKILL_CDR_CAP`, `BASIC_ATTACK_INTERVAL_FLOOR_S`, R-22.8). R-20.9's area scores are the exception and cannot be guaranteed at equal investment: the kits differ, so an `areaDamagePct` entry scales every Archer and Mage area tool but not the Warrior's `cleave`, and a large enough equal entry lifts the Archer's peak above the Warrior's. Unequal investment (one class's tree pushed into a stat) may cross any ordering; that is a player's build, not a class property (D-462).

**R-20.6 — Basic attack.** The starting ability (R-5.1 slot 1, R-5.2) is the class's basic attack: `swiftshot` (Archer), `ember_mote` (Mage), `cleave` (Warrior), values in R-21.11. It is unremovable and is the only ability `basicAttack*` keys reach. `tide_lance`, `cinder_bolt` and `bramble_sweep` stop being starting abilities and join their class pools (R-21.1).

**R-20.7 — Constants of this section.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `CLASS_HEALTH_MULT_ARCHER` / `_MAGE` / `_WARRIOR` | 0.82 / 0.80 / 1.30 | × | R-20.2 |
| `CLASS_DR_ARCHER` / `_MAGE` / `_WARRIOR` | 0.02 / 0.00 / 0.12 | fraction | R-20.2 |
| `CLASS_MOVE_MULT_ARCHER` / `_MAGE` / `_WARRIOR` | 1.02 / 1.00 / 0.90 | × | R-20.2 |
| `CLASS_DASH_RECHARGE_PCT_ARCHER` / `_MAGE` / `_WARRIOR` | 0.05 / 0.00 / −0.20 | fraction | R-20.2 |
| `CLASS_AREA_DMG_PCT_ARCHER` / `_MAGE` / `_WARRIOR` | −0.10 / 0.25 / 0.10 | fraction | R-20.2 |
| `CLASS_SKILL_CDR_PCT_ARCHER` / `_MAGE` / `_WARRIOR` | 0.08 / −0.10 / 0.05 | fraction | R-20.2 |
| `CLASS_BASIC_SPEED_PCT_ARCHER` / `_MAGE` / `_WARRIOR` | 0.28 / −0.3475 / 0.30 | fraction | R-20.2 |
| `CLASS_BASIC_DMG_PCT_ARCHER` / `_MAGE` / `_WARRIOR` | 0.00 / +0.1333 / 0.30 | fraction | R-20.2 |
| `CLASS_EVADE_ARCHER` / `_MAGE` / `_WARRIOR` | 0.00 / 0.00 / 0.00 | chance | R-20.2 |
| `CLASS_CRIT_CHANCE_MAX_ARCHER` / `_MAGE` / `_WARRIOR` | 1.0 / 0 / 1.0 | chance | R-20.12 |
| `CLASS_ATTACK_RANGE_MAX_ARCHER` / `_MAGE` / `_WARRIOR` | 18 / 16 / 14 | m | R-20.13 |
| `BASIC_ATTACK_INTERVAL_FLOOR_S` | 0.20 | s | R-20.4 |
| `SKILL_CDR_CAP` | 0.60 | fraction | R-20.4 |
| `SKILL_CDR_FLOOR` | 0.50 | fraction | R-20.4 |

**R-20.8 — Worked check of R-20.5.** With R-21.11's basic attacks and R-23.3's weapon types (an unarmed Warrior uses the sword and shield): damage per hit Warrior sword and shield `28 × 1.20 = 33.6` and greatsword `28 × 1.45 = 40.6` above Archer `16`; the Mage `44 × 1.1333 = 49.9` per hit is highest, exempt from the per-hit ordering (D-594); rate Archer `1.28 / 0.80 = 1.60/s` > Warrior sword and shield `1.38 / 1.00 = 1.38/s`, greatsword `1.18/s` > Mage `0.6525 / 1.15 = 0.5674/s`; dash period Archer `2.5 × 0.95 = 2.375 s` < Mage `2.5 s` < Warrior `3.0 s`; starting single-target DPS (R-20.10) Archer `25.6`, Warrior sword and shield `46.4`, greatsword `47.9`, Mage `28.3`, each at least `CLASS_START_DPS_MIN`. The validator test (`15` §13, branch B2) asserts these and a mutated record that breaks each ordering in turn.

**R-20.9 — Area benchmark.** The AoE ordering of R-20.5 is also checked on real area damage. For each class (the Warrior once per weapon type) the validator takes every *area tool* of the base kit: the basic attack when its delivery is `melee_arc`, the leap's landing strike (R-21.4), and each class-pool ability at level 1 whose delivery is area-flagged (R-20.4), `melee_arc` or `chain`. The ultimate, evolutions, statuses, crits and knockback are left out. Each tool's *crowd DPS* is `D × m × E / P`:
- `D`, damage per activation per enemy: `baseDamage` times the instances one enemy in the footprint takes (a zone's `floor(areaDurationS / areaTickIntervalS)` ticks, a flurry's hits; a `ground_line` counts each circle separately in `E`);
- `m`, the class multipliers that reach it: `1 + areaDamagePct` for an area-flagged instance, `1 + basicAttackDamagePct` (weapon type included) for the basic attack, else 1;
- `E`, enemies reached in a crowd of `AOE_BENCH_DENSITY` per m²: the footprint area times the density (a circle `πr²`, a sector `πr² × angleDeg / 360`, a line the sum of its circles), or `chainCount + 1` for a chain; a greatsword adds `GREATSWORD_ARC_ADD_DEG` to the basic attack's `angleDeg` (R-23.3);
- `P`, the period: the basic attack's interval by R-20.4, an interval ability's `attackIntervalS`, a cooldown `× (1 − CLASS_SKILL_CDR_PCT)`, the dash recharge period (R-3.16) for the landing strike.

A class's *peak* score is its largest crowd DPS and its *kit* score the sum over its area tools. On both scores Mage > Warrior > Archer, each class's score at least `AOE_BENCH_MARGIN` × the next one's. Worked, at the values of R-20.7, R-21.11, R-21.13 and the existing records:

| Class | Area tools: crowd DPS | Peak | Kit |
|---|---|---|---|
| Mage | `glacial_bloom` 200.8, `flame_nova` 139.2, `voltaic_arc` 28.9, `thunderfall` 17.4 | 200.8 | 386.3 |
| Warrior, sword and shield | `cleave` 95.2, `stone_eruption` 66.8, `thornline_eruption` 46.6, landing strike 43.2, `thornstorm_flurry` 29.8, `bramble_sweep` 13.3 | 95.2 | 294.8 |
| Warrior, greatsword | as the sword and shield, `cleave` 122.9 | 122.9 | 322.6 |
| Archer | `skyfall_volley` 66.7 | 66.7 | 66.7 |

Mage/Warrior: peak `200.8 / 122.9 = 1.63`, kit `368.9 / 322.6 = 1.14`; Warrior/Archer: peak `95.2 / 66.7 = 1.43`, kit `294.8 / 66.7 = 4.4`. The validator test (`tests/unit/content/classes/area-benchmark.test.ts`) asserts both scores and a mutated record that breaks each score for each neighbouring pair of classes; a failure names the class, the score and this rule.

**R-20.10 — Starting damage floor.** Each class's basic attack alone, with its class block and each weapon type it can hold, deals at least `CLASS_START_DPS_MIN` single-target damage per second, `baseDamage × (1 + basicAttackDamagePct) × (1 + basicAttackSpeedPct) / attackIntervalS`. The floor is the starting weapon `DECISIONS.md` D-52 measured as enough for an idle player to survive round 1, `cinder_bolt` at 28 per 1.1 s. The validator checks it; a failure names the class file and this rule.

**R-20.11 — Constants of R-20.9 and R-20.10.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `AOE_BENCH_DENSITY` | 0.25 | enemies per m² | R-20.9 |
| `AOE_BENCH_MARGIN` | 1.10 | × | R-20.9 |
| `CLASS_START_DPS_MIN` | 25.5 | damage per second | R-20.10 |

**R-20.12 — Class crit ceiling.** *(owner-to-confirm, D-565.)* Each class record carries `CLASS_CRIT_CHANCE_MAX` (R-20.2, R-20.7), in `[0, 1]`; the class validator rejects a value outside it, naming the class file, the field and this rule. A player damage instance's crit chance is `min(runCritChance + the ability's crit bonus, CLASS_CRIT_CHANCE_MAX)`, where `runCritChance` already holds the in-run sum (R-6.2, R-22.8); it is set where the shared stamp builds the instance, before R-6.3's clamp. A run with no class record takes `CRIT_CHANCE_CAP`. The ceiling lowers the chance only: a crit-eligible instance still makes its one `STREAM_COMBAT` draw (R-6.3), so a class at 0 never crits and the draw count is unchanged. A class at 0 is also offered no upgrade with a crit effect (R-21.12), its tree holds no crit node (`21` §3) and its hat's implicit is not a crit stat (`20` §3). Permanent crit sources it may still hold (the `cruel` and `honed` affixes) are kept and read "No effect for the {class}" in the Armory, driven by this field. The ceiling is part of the class record, so `contentVersion` (R-16.8) covers it and no run constant is added. Amends R-6.3.

**R-20.13 — Class attack reach.** *(owner-approved, D-573.)* Each class record carries `CLASS_ATTACK_RANGE_MAX` (R-20.2, R-20.7), in metres: the longest base `range` of the class's kit (R-21.1). Every player ability's effective `range`, the one its targeting request (R-5.6, R-5.7) and its fire read, is `min(range after the level track and the tree tunings (R-22.16), CLASS_ATTACK_RANGE_MAX)`. This holds for the basic attack, the class pool, the ultimate and the evolutions alike. `radiusM`, `chainRangeM` and `BOUNCE_RANGE_M` are not reach and are not held. A run with no class record has no ceiling. The class validator rejects a class whose basic attack, pool ability or pool evolution has a base `range` above its ceiling, naming the class file, the field `attackRangeMax` and this rule; each creature's ultimate is held to its class's ceiling by a unit test. The camp creature panel shows the ceiling as one line (`08` §5.1), and each level-up card shows its ability's resolved range, published by the sim in the UI projection (`02` §9.2, `08` §7.1). The ceiling is part of the class record, so `contentVersion` (R-16.8) covers it and no run constant is added. At the shipped values no level track or tuning reaches past a ceiling, so no shipped number changes. Amends R-5.6 and R-22.16.

---

## 21. Class kits and new ability behaviours

**Status: built (branches B2 and B3): `self_buff`, the cone burst of R-21.11's `sundering_arc`, the dash styles, evasion, bounce, returning projectiles, `ground_line`, contagion and every record of R-21.11.** Behaviours are registry keys (R-19.8's pattern, `AGENTS.md` §3): each new one is one factory file plus one registry line.

**R-21.1 — Kit composition.** A class's kit is its basic attack (R-20.6), its ultimate (R-5.15), its dash style (R-21.2) and its class pool: the `NewAbility` upgrades whose `classIds` contain the class (R-21.12). Pools:

| Class | Ultimate | Pool (existing records) | Pool (new records, R-21.11) |
|---|---|---|---|
| Archer | `quickening_gale` | `tide_lance`, `umbral_darts` | `skyfall_volley` |
| Mage | `pyre_cataclysm` | `cinder_bolt`, `frost_shard`, `voltaic_arc`, `flame_nova` | `glacial_bloom`, `creeping_blight`, `thunderfall` |
| Warrior | `sundering_arc` | `bramble_sweep`, `stone_eruption` | `thornstorm_flurry`, `cleaving_wave`, `wheeling_blade`, `thornline_eruption` |

Each pool holds at least `CLASS_POOL_MIN_ABILITIES` records, validated at load. An evolution (R-10.12) belongs to the class of its ability ingredient. `verdant_maw` belongs to no class and is retired from the creature records (D-469); `bulwark_tide` was removed from the catalogue (D-556). R-10.15's `MVP_STANDARD_ABILITY_COUNT` counts the existing catalogue and is not raised by the new records.

**R-21.1 amendment (`DECISIONS.md` D-591, owner ruling): the pool count includes attributes.** A class's pool count for `CLASS_POOL_MIN_ABILITIES` is its skill records (the table above) plus its arrow attribute records (R-21.14), because both are level-up offers and the floor exists for offer variety. The Archer counts 3 skills and 4 attributes. `rime_arrow`, `ember_arrow`, `storm_arrow` and `venom_arrow` left the Archer's skill pool and the catalogue: they are the Archer's arrow attributes now (R-21.14).

**R-21.2 — Dash styles.** The dash input (R-3.8) runs the class's dash style, a registry key: `dash` (Archer, R-3.8 unchanged), `blink` (Mage, R-21.3), `leap` (Warrior, R-21.4). Every style spends and recharges charges by R-3.9 and R-3.16, is blocked by `STUNNED` and `FROZEN`, and fixes its direction at its first tick (R-3.15).

**R-21.3 — Blink.** On its first tick the player moves up to `DASH_DISTANCE_M` along the dash direction in one swept move (R-2.9), stopping at the first solid contact, and keeps its vertical velocity. The player is invulnerable (R-7.5) for `BLINK_IFRAME_S` from that tick. The move takes one tick; the next dash can start on the following tick if a charge remains. *(The move is replaced by the amendment below.)*

**R-21.3 amendment (D-567): the blink passes through solids.** On its first tick the blink targets the point the run's dash distance `d` (R-3.18) along the dash direction. The path is not swept: obstacles, solid props and platform sides between are passed through. The arena clamp still applies (R-2.4). The destination is the first of the candidate distances `d, d − r, d − 2r, …` (`r` = `PLAYER_CAPSULE_RADIUS_M`), each clamped to the arena, at which the capsule at its current feet height overlaps no solid box (a box whose top is more than `MAX_STEP_HEIGHT_M` above the feet and whose bottom is below the capsule's top, its footprint grown by `r`, as the sweep's clip reads a blocking box) and no ramp side blocks it; when none fits, the player stays (distance 0, which always fits). The blink never moves the player sideways or backwards beyond the arena clamp. A platform whose top is more than a step above the feet counts as occupied, so the blink shortens before it. The vertical velocity is kept, the invulnerability is `BLINK_IFRAME_S` as above, and enemies never block the player (R-3.10). Arithmetic is `+ - * /` and comparisons, and solids are visited in ascending index order (R-16.6, R-2.11).

**R-21.4 — Leap.** The player travels `LEAP_DISTANCE_M` along the dash direction at constant horizontal speed over `LEAP_DURATION_S`, swept against solids like a dash; gravity is suspended and the vertical velocity is held as R-3.17 holds it for an airborne dash. The player is invulnerable for the whole leap. On the last tick of the leap (or the tick it stops at a solid) a landing strike resolves: one Physical instance of `LEAP_LANDING_DAMAGE` to every enemy whose capsule meets a circle of `LEAP_LANDING_RADIUS_M` at the player (R-5.13), area-flagged (R-20.4), crit-eligible, with knockback `LEAP_LANDING_KNOCKBACK_MPS` (R-3.12). The landing strike's base damage passes through the player's pools like an ability's (R-6.2).

**R-21.5 — Evasion.** A damage instance whose defender is the player and that comes from an enemy attack or projectile (not a status tick, not a hazard tick) rolls once against `evadeChance`, clamped to `[0, EVADE_CHANCE_CAP]`, from `STREAM_COMBAT` before step 1 (R-6.1). On success the instance is discarded as R-7.5 discards one, and the sim emits `DamageEvaded` (`02` §8.2) instead of `DamageDealt`. No draw is made while `evadeChance` is 0, so a run with no evasion keeps its stream sequence.

**R-21.6 — Bounce.** A projectile with `bounceCount > 0` that hits a unit and would despawn (pierce exhausted, R-5.11) instead retargets to the nearest living enemy within `BOUNCE_RANGE_M` of the hit point that it has not hit (lowest id on ties, R-5.6), turns its velocity toward that enemy's capsule centre at unchanged speed, spends one bounce, and multiplies its base damage by `BOUNCE_DAMAGE_FALLOFF` for each later hit. With no candidate it despawns. Its hit set (R-18.1) persists across bounces. This resolves `04` Deferred 4.

**Amendment (`DECISIONS.md` D-502; built in branch B3, owner to confirm).** "Within `BOUNCE_RANGE_M`" is the distance from the hit point to the candidate's position. A bounce restarts the projectile's pierce count at 0, so the next hit again bounces or despawns. The candidates come from the spatial-hash grid (R-2.10), so a unit in its `DYING` window is not one (R-7.6).

**R-21.7 — Returning projectiles.** Motion key `returning` (appended to the R-5.8 family). The projectile flies straight to `range` from its origin, then turns and flies toward the player's current capsule centre at the same speed, steering fully each tick, and despawns within `RETURN_CATCH_RADIUS_M` of the player or at `DEFAULT_PROJECTILE_MAX_LIFETIME_S`. Its hit set is cleared once, at the turn, so a unit may be hit once on each leg. Pierce does not apply: a returning projectile never despawns on a unit hit.

**Amendment (`DECISIONS.md` D-502; built in branch B3, owner to confirm).** The turn, the steer and the catch distance are measured on the XZ plane and the flight stays level. The player's position is the run's (`progression.playerX/Z`), since the player has no `Transform` row. A returning projectile lives until it is caught or `DEFAULT_PROJECTILE_MAX_LIFETIME_S`, whatever its `lifetimeS`.

**R-21.8 — Ground line.** Delivery key `ground_line`. On fire it places `lineCount` circles of `radiusM` along the aim direction (R-14.7), the `i`-th (0-based) centred at `(i + 1) × lineSpacingM` from the player and resolving `i × lineStepS` after the fire tick; each deals one instance to every enemy it meets (R-5.13), area-flagged. The line stops at the first circle whose centre lies outside the region bounds or inside an obstacle (R-2.2); later circles are not placed. Pending circles live in the ability-zone store and are hashed with it.

**Amendment (`DECISIONS.md` D-502; built in branch B3, owner to confirm).** A circle's centre is outside the bounds when it lies beyond `bounds` on either axis, and inside an obstacle when it lies in that obstacle's XZ footprint; the edges count as inside the obstacle and inside the bounds. Each circle is one zone of one wave, so a line takes `lineCount` zone-pool slots until its last circle resolves (R-18.17).

**R-21.9 — Self buff.** Delivery key `self_buff`. On fire it adds the record's `buffEntries` (stat key, `pct` or `flat`, value) to the player's in-run pools for `buffDurationS`, as R-19.7's Dawn Blessing adds its entries (recomputed at start and at end). A second fire while it is active restarts the duration and does not stack.

**R-21.10 — Contagion.** A status application may carry `contagion: true`. When an enemy that carries at least one instance of that status from a contagious application dies, up to `CONTAGION_MAX_TARGETS` nearest living enemies within `CONTAGION_RADIUS_M` (ascending distance, lowest id on ties) each receive one new instance of that status with the dead enemy's largest `sourcePostMitDamage` among those instances, a fresh base duration, and `contagion: true`. The spread is queued to the next tick (R-5.14, R-18.6) and obeys the target's stacking rules (R-8.4).

**Amendment (`DECISIONS.md` D-502; built in branch B3, owner to confirm).** There is no pending list: the spread runs at the start of the tick after the death, from the corpse's status container, which lives through its `DYING` window (R-7.6). The death tick is `dyingUntilTick − DEATH_DURATION_TICKS`, which the hash already folds. The spread applies to each kind with a contagious instance, taking the largest `sourcePostMitDamage` among that kind's contagious instances and the source and magnitude of the instance that has it. An instance that expires on the death tick itself is not spread. The `contagion` flag is part of the hashed status row.

**R-21.11 — Kit catalogue.** Every number of the new records is here; the content records carry the same values at their definition site. Interval or cooldown in seconds; damage per instance; range and radius in metres. Upgrade tracks follow `04` §6's shape (L2 damage ×1.2, L3 the record's signature field, L4 a second signature step, L5 damage ×1.35), named per record in `04` §15.

| Id | Display name | Class | Delivery / motion | Element | Trigger | Damage | Range / radius | Other |
|---|---|---|---|---|---|---|---|---|
| `swiftshot` | Swiftshot | Archer | `projectile` / `straight` | Physical | interval 0.80 | 16 | 18 / — | speed 30 m/s, `nearest` |
| `ember_mote` | Ember Mote | Mage | `projectile` / `homing` | Fire | interval 1.15 | 44 | 15 / — | speed 14 m/s, Burn 0.20 |
| `cleave` | Cleave | Warrior | `melee_arc` | Physical | interval 1.00 | 28 | 2.8 / — | `angleDeg` 120, knockback 3 |
| `skyfall_volley` | Skyfall Volley | Archer | `ground_zone`, `ground_targeted` | Physical | cooldown 7.0 | 5 per tick | 16 / 4.5 | area 1.5 s, tick 0.25 s |
| `quickening_gale` | Quickening Gale | Archer | `self_buff` | — | manual (R-5.15) | — | — | 6 s: `basicAttackSpeedPct` +0.60, `moveSpeedPct` +0.15, `evadeChance` +0.15 |
| `glacial_bloom` | Glacial Bloom | Mage | `ground_zone`, `ground_targeted` | Water | cooldown 8.0 | 18 per tick | 15 / 5.0 | area 2.0 s, tick 0.5 s, Freeze 0.25, Slow 0.80 |
| `creeping_blight` | Creeping Blight | Mage | `projectile` / `homing` | Earth | interval 1.80 | 8 | 15 / — | Poison 1.0, `contagion` |
| `thornstorm_flurry` | Thornstorm Flurry | Warrior | `melee_arc` | Physical | cooldown 4.0 | 12 × 4 hits | 3.0 / — | `angleDeg` 120, hit interval 0.12 s, knockback 3 |
| `cleaving_wave` | Cleaving Wave | Warrior | `projectile` / `straight` | Physical | cooldown 3.5 | 22 | 14 / — | speed 20 m/s, 3 projectiles (R-5.10), pierce 4 |
| `wheeling_blade` | Wheeling Blade | Warrior | `projectile` / `returning` | Physical | cooldown 3.0 | 15 | 10 / — | speed 16 m/s |
| `thornline_eruption` | Thornline Eruption | Warrior | `ground_line` | Earth | cooldown 6.0 | 20 | — / 1.6 | `lineCount` 6, `lineSpacingM` 2.0, `lineStepS` 0.08, Slow 0.30 |
| `sundering_arc` | Sundering Arc | Warrior | `aoe_burst`, cone | Physical | manual (R-5.15) | 120 | — / 8.0 | `angleDeg` 140, stun 0.50, knockback 6 |
| `windstep` (passive upgrade) | Windstep | Archer | — | — | — | — | — | `evadeChance` +0.03 per level, 5 levels |

**R-21.12 — Class-gated offers.** An upgrade record may carry `classIds`. An upgrade whose `classIds` is present and does not contain the run's class is ineligible (R-10.6); a record with no `classIds` is offered to every class. Every `NewAbility` record carries `classIds` (R-21.1); attributes, passives and specials may carry it too: `windstep` carries `["archer"]`, and `keen_edge` and `up_attr_crit` carry `["archer", "warrior"]`, the classes whose crit ceiling is above 0 (R-20.12); every other attribute, passive and special carries none.

**R-21.13 — Constants of this section.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `BLINK_IFRAME_S` | 0.15 | s | R-21.3 |
| `LEAP_DISTANCE_M` | 7.0 | m | R-21.4 |
| `LEAP_DURATION_S` | 0.40 | s | R-21.4 |
| `LEAP_LANDING_RADIUS_M` | 2.5 | m | R-21.4 |
| `LEAP_LANDING_DAMAGE` | 24 | damage | R-21.4 |
| `LEAP_LANDING_KNOCKBACK_MPS` | 4.0 | m/s | R-21.4 |
| `EVADE_CHANCE_CAP` | 0.50 | chance | R-21.5 |
| `BOUNCE_RANGE_M` | 6.0 | m | R-21.6 |
| `BOUNCE_DAMAGE_FALLOFF` | 0.85 | × per bounce | R-21.6 |
| `RETURN_CATCH_RADIUS_M` | 0.8 | m | R-21.7 |
| `CONTAGION_RADIUS_M` | 5.0 | m | R-21.10 |
| `CONTAGION_MAX_TARGETS` | 3 | count | R-21.10 |
| `CLASS_POOL_MIN_ABILITIES` | 6 | count | R-21.1 |
| `ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT` | 0.5 | × | R-21.16 |
| `ARROW_ATTRIBUTE_POISON_TICK_MULT` | 2.0 | × | R-21.17 |

**R-21.14 — Arrow attributes.** *(owner ruling, `DECISIONS.md` D-591.)* The Archer has an *arrow attribute* slot, separate from the skill slots (R-5.1), that holds at most one attribute. The attributes are records of the attribute registry (`content/arrow-attributes`), each naming its one class: `fire`, `ice`, `lightning` and `poison`, all Archer. Each attribute is offered by one level-up card: a `Special` upgrade (R-10.1) with `maxLevel` 1, `uniquePerRun` true, `classIds` equal to its class (R-21.12) and rarity Rare, so its offer weight is R-10.3's Rare weight with R-10.4 and R-10.13 applied as to any card. Picking a card makes its attribute the active one and replaces the attribute held before; attributes have no levels, and a replaced attribute's card is not offered again in the run (`uniquePerRun`, as a replaced skill does not return under R-10.9's amendment). The active attribute is the attribute of the last attribute card applied (R-10.11's applied counts, which are hashed), so no other state is added. While an attribute is active, every damage instance of the class's basic attack (R-20.6) rolls the attribute's status applications after the ability's own (R-5.14 step 3), at R-21.15's chances, and the basic attack's projectiles gain the attribute's `bounceCount` (R-21.6), whose hops deal R-21.16's reduced damage. The poison attribute's Poison ticks harder (R-21.17). The basic attack's damage, element (Physical) and other numbers are unchanged. The status and bounce values are the attribute records', listed in R-21.15. Presentation: while an attribute is active the basic attack's projectile body glows in the attribute's colour (red fire, blue ice, yellow lightning, green poison), read by render from the snapshot (`22` §4), and the HUD shows the attribute as its own badge beside the skill slots (`08` §6.2). A card's level line reads "Arrow attribute" and, while another attribute is active, its compare row names the attribute it replaces (`08` §7.1).

**R-21.15 — Attribute status chance.** Each attribute carries the status applications of the skill it replaced at that skill's level-1 chance, and that skill's level-1 interval. The basic attack rolls each at `chance × basicIntervalS / skillIntervalS`, where `basicIntervalS` is the class basic attack's `attackIntervalS` (Archer: `swiftshot`, 0.80 s), so the status applications per second match the level-1 skill's. The tree's `statusChanceAdd` attribute tuning (R-22.23) adds to the first scaled chance. Values (owner to confirm):

| Attribute | Replaced skill | Statuses at level 1 | Skill interval | Basic attack chance | `bounceCount` |
|---|---|---|---|---|---|
| `fire` | `ember_arrow` | Burn 0.45 | 1.40 s | Burn 0.2571 | 0 |
| `ice` | `rime_arrow` | Freeze 0.20, Slow 0.50 | 1.40 s | Freeze 0.1143, Slow 0.2857 | 0 |
| `lightning` | `storm_arrow` | Shock 0.35 | 1.60 s | Shock 0.175 | 3 |
| `poison` | `venom_arrow` | Poison 0.60 | 1.50 s | Poison 0.32 | 0 |

The basic attack chances are rounded here; the sim computes them at load from the record values, so the first three are not the rounded figures.

**R-21.16 — Attribute bounce damage.** *(`DECISIONS.md` D-597, owner to confirm.)* A bounce hop of a basic attack projectile carrying an attribute's bounces (R-21.14) deals `ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT` × the damage R-21.6 gives that hop: the first bounce multiplies the projectile's base damage by `BOUNCE_DAMAGE_FALLOFF` × `ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT`, and each later bounce by `BOUNCE_DAMAGE_FALLOFF` alone, so hop `k` deals `ARROW_ATTRIBUTE_BOUNCE_DAMAGE_MULT × BOUNCE_DAMAGE_FALLOFF^k` × the arrow's base damage. The factor is the attribute record's `bounceDamageMult` (`lightning` only; an attribute without one uses 1), and it covers every bounce the attribute gives, including R-22.23's `bounceCountAdd` (Chain Fletching). The bounce count is unchanged. A hop is a basic attack damage instance, so it rolls the attribute's statuses (R-21.14) at R-21.15's chances, with R-8.5's `S` the hop's own reduced damage.

**R-21.17 — Attribute poison tick.** *(`DECISIONS.md` D-597, owner to confirm.)* The poison attribute's Poison (R-21.15) captures `ARROW_ATTRIBUTE_POISON_TICK_MULT` × the applying hit's post-mitigation damage as R-8.5's `S`, so each of its ticks deals `ARROW_ATTRIBUTE_POISON_TICK_MULT × POISON_TICK_FRACTION × ` the hit. The factor is the attribute record's `statusDamageMult` (`poison` only; an attribute without one uses 1) and applies to that attribute's statuses only: R-8.5, `creeping_blight` and every other Poison source are unchanged.

---

## 22. Class skill tree

**Status: built (branch B5; R-22.5 and the gear half of R-22.8 in B4); redesigned in D-545 (R-22.10 and R-22.11 the screen, R-22.12 to R-22.20 the tree, ranks, tunings and the signature guarantee).** A per-class tree bought between runs with Essence and saved to the profile (owner decision (b), D-460). In-run level-up cards are unchanged. The node graph is content (`21-skill-tree.md`).

**R-22.1 — Tree shape. RETIRED (tombstone).** Replaced by R-22.12 (one tree of three forked directions, crossings and a start node). The 30-bud, 8-bloom, 2-heartwood shape, `TREE_BUD_NODES`, `TREE_BLOOM_NODES`, `TREE_HEARTWOOD_NODES` and `TREE_HEARTWOOD_MIN_DEPTH` no longer apply.

**R-22.2 — Allocation. RETIRED (tombstone).** Replaced by R-22.13. The start node is still always held and allocation is still camp-only.

**R-22.3 — Cost. RETIRED (tombstone).** Replaced by R-22.14.

**R-22.4 — Respec.** At camp the player may reset one class's tree. Every node but the start node is cleared and `floor(TREE_RESPEC_REFUND_PCT × spent)` Essence is returned, where `spent` is the Essence that class's allocations cost. Single nodes are not refunded.

**R-22.5 — Stat budget weights.** A *budget point* (BP) is the unit node and gear stats are sized in. One BP of each stat key is:

| Stat key | 1 BP = | Stat key | 1 BP = |
|---|---|---|---|
| `damagePct` | 0.01 | `skillCooldownPct` | 0.006 |
| `maxHealthPct` | 0.015 | `areaDamagePct` | 0.012 |
| `maxHealthFlat` | 2 HP | `elementPct` (one element) | 0.015 |
| `moveSpeedPct` | 0.005 | `damageReduction` | 0.003 |
| `critChance` | 0.004 | `healthRegenPerSecond` | 0.1 HP/s |
| `critMultiplier` | 0.02 | `pickupRadiusPct` | 0.02 |
| `basicAttackDamagePct` | 0.015 | `evadeChance` | 0.003 |
| `basicAttackSpeedPct` | 0.0075 | `dashRechargePct` | 0.008 |

A stat key not in this table cannot appear on a node or an item.

**R-22.6 — Node budgets. RETIRED (tombstone).** Replaced by R-22.15; `TREE_BUD_BP` and `TREE_BLOOM_BP` no longer apply.

**R-22.7 — Heartwoods.** Heartwood effects are registry keys; the keystone of a direction (R-22.12) holds one. R-22.18 lists the three new ones and the nine in all. The first two per class, kept unchanged:

| Class | Heartwood id | Display name | Effect |
|---|---|---|---|
| Archer | `hair_trigger` | Hair Trigger | `basicAttackSpeedPct` +0.40, `basicAttackDamagePct` −0.20 |
| Archer | `splinterfletch` | Splinterfletch | basic attack `projectileCount` +2 (R-5.10), `basicAttackDamagePct` −0.30, `areaDamagePct` +0.25 |
| Mage | `overcharge` | Overcharge | `areaDamagePct` +0.30, `skillCooldownPct` −0.15 |
| Mage | `lingering_hex` | Lingering Hex | durations of statuses the player applies × `HEARTWOOD_HEX_DURATION_MULT`, `damagePct` −0.10 |
| Warrior | `sapfury` | Sapfury | `basicAttackSpeedPct` +0.25, `damageReduction` −0.10 |
| Warrior | `bulwark_stance` | Bulwark Stance | `damageReduction` +0.10, `maxHealthPct` +0.20, `moveSpeedPct` −0.10 |

**R-22.8 — The permanent-build term.** At run start the allocated nodes of the run's class and the equipped gear (R-23.15) are folded into one frozen run constant, `RunConfig.buildEntries` (stat entries) plus `RunConfig.heartwoods` (effect ids). Each entry joins the in-run pool of its stat (R-6.2) as a run-start entry, like a class entry (R-20.3). Per stat key, the sum of the tree and gear `pct` and chance entries is clamped to `[PERMANENT_BUILD_PCT_MIN, PERMANENT_BUILD_PCT_MAX]`, chance keys (`critChance`, `evadeChance`) to `[0, PERMANENT_BUILD_CHANCE_MAX]`, before it joins the pool. A heartwood's stat entries (R-22.7) count as tree entries and are clamped with them; its non-stat effect (a projectile add, a duration factor) is not a stat entry and is not clamped. Both fields are hashed run constants (R-16.5), each folded only when non-empty, so a run with an empty tree and no gear keeps its hash.

**R-22.9 — Constants of this section.** *(The tree-shape, cost and budget rows below are retired tombstones: each constant's live row is in R-22.20, or it no longer applies. The stat-clamp and heartwood constants stay live here.)*

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `TREE_BUD_NODES` | RETIRED | tombstone: no longer applies (R-22.20) | R-22.1 |
| `TREE_BLOOM_NODES` | RETIRED | tombstone: no longer applies (R-22.20) | R-22.1 |
| `TREE_HEARTWOOD_NODES` | RETIRED | tombstone: no longer applies (R-22.20) | R-22.1 |
| `TREE_HEARTWOOD_MIN_DEPTH` | RETIRED | tombstone: no longer applies (R-22.20) | R-22.1 |
| `TREE_POINTS_MAX` | RETIRED | tombstone: see R-22.20 | R-22.2 |
| `TREE_COST_BASE` | RETIRED | tombstone: see R-22.20 | R-22.3 |
| `TREE_COST_STEP` | RETIRED | tombstone: see R-22.20 | R-22.3 |
| `TREE_KIND_MULT` bud / bloom / heartwood | RETIRED | tombstone: see R-22.20 | R-22.3 |
| `TREE_RESPEC_REFUND_PCT` | RETIRED | tombstone: see R-22.20 | R-22.4 |
| `TREE_BUD_BP` | RETIRED | tombstone: no longer applies (R-22.20) | R-22.6 |
| `TREE_BLOOM_BP` | RETIRED | tombstone: no longer applies (R-22.20) | R-22.6 |
| `TREE_BUDGET_TOLERANCE` | RETIRED | tombstone: see R-22.20 | R-22.6 |
| `HEARTWOOD_HEX_DURATION_MULT` | 1.5 | × | R-22.7 |
| `PERMANENT_BUILD_PCT_MIN` | −0.50 | fraction | R-22.8 |
| `PERMANENT_BUILD_PCT_MAX` | 1.00 | fraction | R-22.8 |
| `PERMANENT_BUILD_CHANCE_MAX` | 0.30 | chance | R-22.8 |

**R-22.10 — The Tree screen.** The screen draws one class's tree (R-22.12) as lanes and is a view of R-22.12 to R-22.19; it owns no number of the tree.

1. *Lanes.* Each direction (R-22.12) is one lane, a core growth direction (`21` §3.2); a tree has three, in the tree's direction order. The lane is built from each node's `direction` and `branch` and the links, never from coordinates: the trunk (`T1`, `T2`, `SIG`) on the lane's axis, branch `A` and branch `B` either side of it from `SIG`, and the keystone `K` on the axis where they rejoin. A crossing sits between the facing branches of neighbouring lanes (`B2` of one, `A2` of the next) at their depth; the crossing that closes the ring (the last lane's `B2` to the first lane's `A2`) sits past the keystones at the far end and its links loop around the outside of the tree, so no link passes through the middle lane.
2. *Tiers.* The start node and a keystone are *core* (largest, octagonal), a skill and a crossing are *medium* (rounded square), a passive is *small* (round). The three radii differ.
3. *Every node* but the start node shows its own icon and a rank `n/max`, where `max` is the node's `maxRank` (R-22.13). A passive shows its stat's glyph; a bundle skill and a crossing their first stat's glyph with the second stat as a badge; a tuning skill (R-22.16) the icon of the ability it changes with the tuned field as a badge; a keystone and the start node an emblem of their own. All icons are original art made for the game.
4. *State is never colour alone.* Held: filled, solid ring, a tick when every rank is held. Available (linked to the start node or a held node, R-22.13): dashed ring. Locked: dark, padlock. A node's name is drawn on the map only for the start node and keystones, and each lane's name on its header; every other name is in the detail panel.
5. *No overlap.* No two nodes overlap, no connector passes through another node, and no connector passes through a label (lane header, core name, rank counter).
6. *Detail panel* (hover is not needed; select by pointer, key or tap): icon, name, kind, state, rank, direction, a sentence saying what the node is, the effect lines per rank in stat units (R-22.15, R-22.16, R-22.18) with a keystone's drawback on its own line, the ability a signature skill puts among the guaranteed offers (R-22.17), a keystone's gate (R-22.13), the linked nodes and which are held, the price of the next point (R-22.14) and **Allocate** (**Rank up** on a held node), whose label is the refusal reason when disabled. **Refund node** is shown for a held node, disabled, with R-22.4's reason: single points are not refunded.
7. *Header.* Class tabs for every class, `n / TREE_POINTS_MAX` points used and the points left (R-22.13), **Reset tree** naming the refund (R-22.4) behind a confirm, and the line "Saved automatically": every allocation and reset is written to the profile before the screen shows it, and a refused or failed write changes nothing (`12` §16).
8. *Language.* Every string, including direction and node names, comes from the active locale's catalog.

**R-22.11 — Zoom and pan.** The graph can be zoomed about the pointer or the pinch, dragged, and reset. Wheel, pinch and the buttons clamp the zoom to `TREE_ZOOM_MIN`…`TREE_ZOOM_MAX`; a drag cannot carry the tree more than `TREE_PAN_SLACK` px past a viewport edge, and a tree smaller than the view stays wholly inside it. The opening view shows every lane across the view, from the start node's end, at a zoom between `TREE_OPEN_ZOOM_MIN` and `TREE_OPEN_ZOOM_MAX`: a view too narrow for that opens at the floor and the player pans. Keys: `+`, `-`, `0` (fit all), `Home` (opening view), Shift+arrows pan; arrow keys move to the linked node in that direction and the view follows the focus (`08` §10). *Phone view.* A window at most `TREE_PHONE_MAX_WIDTH` CSS px wide (R-22.20) does not show every lane: it shows one direction at a time, with the start node and the crossings linked to that direction, and the rest of this rule applies to that one lane. The lane shown is the direction of the selected node; with a node of no direction selected (the start node or a crossing) it is the last lane picked, at first the first lane. Each lane chip switches the lane shown and selects that lane's first trunk node. The view opens at the lane's start-node end and the player pans along the lane.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `TREE_ZOOM_MIN` | 0.25 | × | R-22.11 |
| `TREE_ZOOM_MAX` | 2.5 | × | R-22.11 |
| `TREE_ZOOM_STEP` | 1.25 | × per button or key press | R-22.11 |
| `TREE_WHEEL_RATE` | 0.0015 | e-exponent per wheel pixel | R-22.11 |
| `TREE_PAN_SLACK` | 80 | screen px | R-22.11 |
| `TREE_OPEN_ZOOM_MAX` | 1 | × | R-22.11 |
| `TREE_OPEN_ZOOM_MIN` | 0.75 | × | R-22.11 |

**R-22.12 — Tree shape.** Each class has one tree (`SkillTreeDef`): the free start node, three directions and three crossings. A direction is ten nodes: a trunk `T1`, `T2`, `SIG`; two branches of three, `A1`–`A3` (offence) and `B1`–`B3` (utility), each leaving `SIG`; and a keystone `K` linked to `A3` and to `B3`. `T1`, `T2`, `A1`, `A3`, `B1`, `B3` are *passives*, `SIG`, `A2`, `B2` are *skills*, `K` is a *keystone*. A crossing links the `B2` of one direction and the `A2` of the next (in the tree's direction order, wrapping); the three directions and three crossings form a ring. Per class besides the start node: `TREE_PASSIVE_NODES` passives, `TREE_SKILL_NODES` skills, `TREE_KEYSTONE_NODES` keystones, `TREE_CROSSING_NODES` crossings. Links are undirected. The validator requires symmetric links, a graph connected from the start node, and every keystone at a shortest-path distance of at least `TREE_KEYSTONE_MIN_DEPTH` from it, naming the tree file, the node and this rule.

**R-22.13 — Allocation and ranks.** The start node is always held. A node is bought at rank 1 only when it links to the start node or to a held node (rank at least 1). A held node gains one rank per purchase up to its `maxRank` (a passive `TREE_PASSIVE_MAX_RANK`; any other node as its record says, one or two). A class holds at most `TREE_POINTS_MAX` *points* (the sum of ranks held, the start node excluded). A keystone may be bought only when the class holds at least `TREE_KEYSTONE_GATE` points in the keystone's own direction (the sum of ranks of that direction's nodes). A rank above 2 has its own requirement in its node's direction (R-22.21). A crossing belongs to no direction and counts for none. Allocation happens only at camp, never during a run.

**R-22.14 — Cost.** Buying one point (a first rank or a further rank) of a node of kind `k` when the class already holds `n` points costs `TREE_KIND_MULT[k] × (TREE_COST_BASE + TREE_COST_STEP × n)` Essence, paid from the account balance (D1); rank 3 and rank 4 are further multiplied by `TREE_RANK_COST_MULT` (R-22.21). The purchase fails with no change when the balance is short. R-22.4 (respec) is unchanged: every point is refunded in full, rank 3 and 4 points included (the class's spent counter holds what each cost), and single points are not refunded.

**R-22.15 — Node budgets.** A passive carries one stat entry of `TREE_PASSIVE_RANK_BP` per rank, so a rank adds `TREE_PASSIVE_RANK_BP` × the stat's weight (R-22.5). A skill carries either a bundle (entries summing to `TREE_BUNDLE_BP`, one rank) or tunings (R-22.16) and no stat budget. A crossing carries a bundle of `TREE_BUNDLE_BP` from two stats. A keystone carries a heartwood effect (R-22.7, R-22.18) and no budget. The validator checks each node's sum against R-22.5 within `TREE_BUDGET_TOLERANCE`.

**R-22.16 — Tunings.** A skill may carry *tunings*: `(ability ids, field, value)` where the field is one of the ability track fields (`rangeAdd`, `radiusAdd`, `projectileCountAdd`, `piercingAdd`, `multiHitTicksAdd`, `critChanceAdd`, `angleDegAdd`, `knockbackAdd`, `chainCountAdd`, `bounceCountAdd`, `lineCountAdd`, `areaDurationAddS`, `statusChanceAdd`, `cooldownMult`, `04` §15.3). Each rank applies the tuning once: an `*Add` field adds `value × rank`, `cooldownMult` multiplies `value^rank`. A tuning applies to an ability only when the run owns that ability (the basic attack, the ultimate or a pool ability). `statusChanceAdd` raises the chance of the ability's first status application (`statusApplications[0]`) only. `cooldownMult` multiplies the cadence after the class's cooldown keys and their floor (R-20.4), so it is not floored again. A `rangeAdd` tuning is then held at the class's reach ceiling (R-20.13). The field must be honoured by the ability's delivery (the validator carries the table `TUNING_FIELD_DELIVERIES`); an ability id must name an ability of the tree's class kit (R-21.1). A tuning's value is one signature step of the ability's track (`04` §15.3) and is balanced by the same measurement.

**R-22.17 — Signature guarantee.** Each direction names a *signature ability*: a `NewAbility` upgrade of the class pool (R-21.1, R-21.12) that its `SIG` node carries. Holding `SIG` at rank 1 *invests* the direction. At run start the invested directions are ordered by points held in the direction, descending, ties by direction order in the tree, and the first `TREE_GUARANTEE_MAX` signatures become `RunConfig.guaranteedOffers` (frozen, hashed only when non-empty, R-22.19). In the first execution of the choice generator (R-9.9) for an XP level-up of the run, each guaranteed upgrade that is eligible (R-10.6) takes the next drawn index from 0 and consumes no random draw; the remaining slots are drawn as R-9.9 says from the pool without those upgrades. A guaranteed upgrade ignores its rarity weight and keeps its rarity for display; one that is ineligible frees its slot. A reroll of that screen keeps the guaranteed slots and redraws the others; a skip spends the guarantee. Later screens and round-end choices (R-19.9) are unchanged; when a round-end choice comes before the first XP level-up, the guarantee waits for that level-up. Amends R-9.9 (a note there points here).

**R-22.18 — Keystones.** Nine heartwood effects, three per class. The six of R-22.7 are unchanged. The three new ones carry stat entries only (no non-stat effect):

| Class | Heartwood id | Display name | Effect |
|---|---|---|---|
| Archer | `thistledrift` | Thistledrift | `moveSpeedPct` +0.20, `dashRechargePct` +0.25, `maxHealthPct` −0.15 |
| Mage | `aegis_mind` | Aegis Mind | `damageReduction` +0.12, `maxHealthPct` +0.15, `damagePct` −0.12 |
| Warrior | `faultbreaker` | Faultbreaker | `areaDamagePct` +0.30, `elementPct` Earth +0.20, `basicAttackDamagePct` −0.20 |

**R-22.19 — The fold of the redesigned tree.** Extends R-22.8. The held nodes' stat entries are folded as before, a rank counting as that many copies of a passive's entry (and a bundle once). A keystone's stat entries join the tree entries inside the clamp. The tunings of held skills are folded, ranks applied, into the frozen `RunConfig.buildTunings`: one record `(abilityId, field, value)` per ability and field, in ascending ability id then field order; `*Add` values are summed, `cooldownMult` values multiplied. `RunConfig.guaranteedOffers` is the ordered list of R-22.17. Both fields are hashed run constants (R-16.5) folded only when non-empty, so a run with an empty tree keeps its hash.

**R-22.20 — Constants of the redesigned tree.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `TREE_PASSIVE_NODES` | 18 | count per class | R-22.12 |
| `TREE_SKILL_NODES` | 9 | count per class | R-22.12 |
| `TREE_KEYSTONE_NODES` | 3 | count per class | R-22.12 |
| `TREE_CROSSING_NODES` | 3 | count per class | R-22.12 |
| `TREE_KEYSTONE_MIN_DEPTH` | 6 | links | R-22.12 |
| `TREE_POINTS_MAX` | 50 | points | R-22.13 |
| `TREE_KEYSTONE_GATE` | 8 | points in the direction | R-22.13 |
| `TREE_PASSIVE_MAX_RANK` | 4 | ranks | R-22.13 |
| `TREE_COST_BASE` | 30 | Essence | R-22.14 |
| `TREE_COST_STEP` | 32 | Essence per point held | R-22.14 |
| `TREE_KIND_MULT` passive / skill / crossing / keystone | 1 / 2 / 2 / 3 | × | R-22.14 |
| `TREE_RESPEC_REFUND_PCT` | 1.0 | fraction | R-22.4 |
| `TREE_PASSIVE_RANK_BP` | 4 | BP per rank | R-22.15 |
| `TREE_BUNDLE_BP` | 12 | BP | R-22.15 |
| `TREE_BUDGET_TOLERANCE` | 0.01 | BP | R-22.15 |
| `TREE_GUARANTEE_MAX` | 2 | upgrades | R-22.17 |
| `TREE_PHONE_MAX_WIDTH` | 600 | CSS px of window width | R-22.11 |
| `TREE_RANK_GATE` rank 3 / rank 4 | 8 / 14 | points in the node's direction | R-22.21 |
| `TREE_RANK_COST_MULT` rank 3 / rank 4 | 1.5 / 2 | × | R-22.21 |
| `TREE_RUNS_TO_CAP_TARGET` | 28 | Normal Classic full clears per class | R-22.22 |
| `TREE_RUNS_TO_CAP_MIN` | 18 | Normal Classic full clears per class | R-22.22 |
| `TREE_RUNS_TO_CAP_MAX` | 34 | Normal Classic full clears per class | R-22.22 |

Buying every node of a tree is 90 points (Archer, Mage) or 91 (Warrior): passives at `TREE_PASSIVE_MAX_RANK`, skills at their maximum, three keystones and three crossings; `TREE_POINTS_MAX` holds a class to a little over half of it.

`TREE_BUD_NODES`, `TREE_BLOOM_NODES`, `TREE_HEARTWOOD_NODES`, `TREE_HEARTWOOD_MIN_DEPTH`, `TREE_BUD_BP`, `TREE_BLOOM_BP` and `TREE_KIND_MULT` bud / bloom / heartwood of R-22.9 are retired.

**R-22.21 — Rank requirements.** Buying rank `r` of a node needs at least `TREE_RANK_GATE[r]` points held in the node's direction (R-22.13's count, the node's own ranks included); a rank with no entry has no requirement, so ranks 1 and 2 are ungated. Rank `r` costs R-22.14's price times `TREE_RANK_COST_MULT[r]` (1 for a rank with no entry). Only passives reach rank 3 or 4 (`TREE_PASSIVE_MAX_RANK`). The purchase is refused with `RANK_GATE` and no change when the direction holds fewer points; the Tree screen names the points needed. Load-time repair (`12` §16.3) treats a rank held without its requirement as an invalid allocation; a save written before this rule holds no rank above 2, so the rule cannot fault it. `TREE_KEYSTONE_GATE` is unchanged.

**R-22.22 — Pacing target.** Filling one class's tree to `TREE_POINTS_MAX` should cost the Essence of `TREE_RUNS_TO_CAP_TARGET` Normal Classic full clears. The measure is the lowest-cost legal order of `TREE_POINTS_MAX` points found by the documented search of `tests/harness/tree-fill.ts` (the cheapest of fixed witness orders that buy no rank 3 or 4, a beam search over purchase prefixes with every rank and with ranks capped at 2, and each of those allocations rebought highest price multiplier first), an upper bound on the true minimum and not a proven one, divided by the median Essence of the economy report's full-clear bot runs (`tools/economy-report.mjs`), per class. If a class's measure falls outside `[TREE_RUNS_TO_CAP_MIN, TREE_RUNS_TO_CAP_MAX]`, a balance pass retunes `TREE_COST_STEP` alone, as R-23.21 retunes `GOLD_UPGRADE_BASE`. The headless economy test asserts the band per class.

**R-22.22 amendment (`DECISIONS.md` D-582): the median is over victories.** "Full clears" are victories: the divisor is the median Essence of the economy test's full Classic bot runs **that end in victory**, on Normal as Maren with the mid build of `tests/harness/mid-build.ts` (R-11.25), over seeds 1 to 80 (`DECISIONS.md` D-569); a run that dies or reaches its tick cap is not a full clear and is left out. The seed range is fixed before measuring and sized so the victories number at least R-23.34's minimum; `tests/headless/economy-pacing.test.ts` asserts the band per class on that median.

**R-22.22 amendment (`DECISIONS.md` D-569): `TREE_COST_STEP` retuned.** Measured on the mid build's victories (median `1,696` Essence, 33 of seeds 1 to 80), the fill of `tests/harness/tree-fill.ts` at a step of `16` was `14.1` (Archer, Mage) and `14.5` (Warrior) full clears, below the band. `TREE_COST_STEP` was retuned alone to `32`: the fill costs `45,824` (Archer, Mage) and `47,102` (Warrior), `27.0` and `27.8` full clears, near `TREE_RUNS_TO_CAP_TARGET`. A step of `33` fills in `27.8` and `28.6` but is odd, so a rank 3 at an odd point count would cost a half Essence (R-22.21's `1.5 ×`); an even step keeps every price whole.

**R-22.23 — Attribute tunings.** *(owner ruling, `DECISIONS.md` D-591.)* A tuning (R-22.16) may name arrow attributes (R-21.14) instead of abilities: `(attribute ids, field, value)`, where an id is an attribute of the tree's class or `active`, meaning whichever attribute is active. The field is `statusChanceAdd` (added to the attribute's first scaled chance, R-21.15) or `bounceCountAdd` (added to the bounces the attribute gives the basic attack). Ranks apply as in R-22.16, and a tuning acts only while its attribute is the active one (`active`: always while one is). The fold (R-22.19) adds one record per attribute id and field, with an empty ability id, ordered before the ability records and then by attribute id and field; the hash projection writes `active` as row `-2` and the `i`-th attribute of the registry as `-3 − i`. The validator rejects an id that is not an attribute of the tree's class or `active`, `active` on a class with no attribute, any other field, and a tuning that names both abilities and attributes, naming the tree file, the node and this rule. The Archer's Tempest Quiver (`skysquall` A2) is `active` `statusChanceAdd` +0.10 per rank and Chain Fletching (`skysquall` B2) is `lightning` `bounceCountAdd` +1 per rank; their node ids are unchanged, so saved ranks carry over with no save step.

---

## 23. Equipment, materials and loot

**Status: built in branch B4.** Gear and materials persist across runs in a saved inventory, equipped and upgraded at camp (owner decision (c), D-460). The base items, affix pool and names are content (`20-equipment.md`).

**R-23.1 — Slots.** Universal slots, open to every class: `gloves`, `earring`, `necklace`. Class slots, open only to items of that class: `weapon`, `hat`, `top`, `pants` for the Archer and the Warrior; `weapon`, `hat`, `robe` for the Mage, whose robe fills the top and the pants together. One item per slot. Each class has its own equipped set; the inventory is shared by the account.

**R-23.2 — Gear rarity.** Four tiers, for every slot: `common`, `rare`, `epic`, `ultimate` (displayed Common, Rare, Epic, Ultimate). They are not R-10.2's upgrade rarities.

**R-23.3 — Weapon types.** Archer: `bow`. Mage: `staff`. Warrior: `sword_shield` or `greatsword`. A weapon type adds fixed basic-attack modifiers, as run-start entries outside the R-22.8 clamp:

| Type | `basicAttackSpeedPct` | `basicAttackDamagePct` | basic-attack `angleDeg` |
|---|---|---|---|
| `bow`, `staff` | 0 | 0 | — |
| `sword_shield` | `SWORD_SHIELD_SPEED_PCT` | `SWORD_SHIELD_DAMAGE_PCT` | unchanged |
| `greatsword` | `GREATSWORD_SPEED_PCT` | `GREATSWORD_DAMAGE_PCT` | `+ GREATSWORD_ARC_ADD_DEG` |

`sword_shield` also adds `SWORD_SHIELD_DAMAGE_REDUCTION` (0.05, flat `damageReduction`): the shield (D-641).

With no weapon equipped the class's default type applies (`bow`, `staff`, `sword_shield`). The `WeaponType` union and these four rows are declared in `content/classes`, and from branch B2 a run applies its class's default type. Gear and `RunConfig.weaponType` (R-23.15) arrive with branch B4, which lets an equipped weapon replace the default; `content/gear` reads the rows and never redeclares them.

**R-23.4 — Item stats.** An item has one implicit stat fixed by its slot, or by its base where `20-equipment.md` §3 lists an override, and `GEAR_AFFIX_COUNT[rarity]` affixes. Its budget is `GEAR_RARITY_BP[rarity] × GEAR_SLOT_MULT[slot] × (1 + GEAR_UPGRADE_BP_PCT × upgradeLevel)` BP (R-22.5). The implicit takes `GEAR_IMPLICIT_SHARE` of it; the affixes split the rest equally, each scaled by its own roll quality `q`. A stat value is `BP share × q × weight` (R-22.5), recomputed whenever the level changes, so an upgrade scales every line.
**Amendment (`DECISIONS.md` D-577).** Above `GEAR_UPGRADE_RISK_FROM` the factor `(1 + GEAR_UPGRADE_BP_PCT × upgradeLevel)` is replaced by the level's `GEAR_UPGRADE_RISK_MULT` entry (R-23.24, R-23.28); at and below `GEAR_UPGRADE_RISK_FROM` it is unchanged, so no item at those levels changes. A broken item has no stat lines (R-23.26).

**R-23.5 — Affix roll.** At drop, affixes are drawn without replacement from the slot's affix list (`20-equipment.md` §4), excluding the slot's implicit stat, by uniform draws from `STREAM_GEAR` over the list in ascending affix id. Each affix then draws `q = GEAR_AFFIX_ROLL_MIN + (1 − GEAR_AFFIX_ROLL_MIN) × u`. The item stores its affix ids and `q` values; they never change after the drop.

**R-23.6 — Upgrades.** An item's `upgradeLevel` runs from 0 to `GEAR_UPGRADE_MAX[rarity]`. Raising it from `L` to `L + 1` costs `UPGRADE_SHARD_BASE + UPGRADE_SHARD_STEP × L` Ember Shards, `max(0, L − UPGRADE_CORE_FROM_LEVEL + 1)` Aether Cores and `GOLD_UPGRADE_BASE × GEAR_RARITY_COST_MULT[rarity] × (L + 1) × (L + 2) / 2` gold (R-23.17), a price that grows with the square of the level (R-23.21). An attempt from a level below `GEAR_UPGRADE_RISK_FROM` (the attempts from `+0` to `+4`, which raise the item to at most `+5`) always succeeds and never destroys or downgrades an item; from that level R-23.24's outcomes apply. It happens only at camp.
**Amendment (`DECISIONS.md` D-577).** `GEAR_UPGRADE_MAX` is the same for every rarity. Each raise is an *attempt*: an attempt from `GEAR_UPGRADE_RISK_FROM` up may fail, reset the item to `+0` or break it (R-23.24), and every attempt, whatever its outcome, pays the full price above and adds it to the item's `spent` (R-23.7). A broken item cannot be upgraded until it is repaired (R-23.26, R-23.27). An item is never destroyed.

**R-23.7 — Salvage.** At camp an unequipped item may be salvaged. It returns `GEAR_SALVAGE_SHARDS[rarity]` shards and `GEAR_SALVAGE_CORES[rarity]` cores, plus `floor(SALVAGE_UPGRADE_REFUND_PCT × x)` of each material `x` spent on its upgrades, and `floor(SALVAGE_GOLD_REFUND_PCT × g)` gold, where `g` is the gold spent on its upgrades and rerolls (R-23.20). No Essence is returned.

**R-23.8 — Inventory.** At most `INVENTORY_CAPACITY` unequipped items; equipped items do not count. Each material is a count capped at `MATERIAL_STACK_MAX`; excess is discarded. When a settle would exceed the capacity, the overflow is salvaged by R-23.7 at once, lowest rarity first, then latest drop first, and the results screen lists each salvaged item (`08` §16).

**R-23.9 — Loot sources.** Rolls use `STREAM_GEAR` (R-23.13) in the order listed.

| Source | When | Gear | Ember Shards | Aether Cores |
|---|---|---|---|---|
| Round clear | R-19.2 step 2, after `RoundCleared` | one item with chance `ROUND_GEAR_CHANCE` | `ROUND_SHARDS_BASE + floor(roundIndex / ROUND_SHARDS_EVERY)` | one with chance `min(ROUND_CORE_CHANCE_BASE + ROUND_CORE_CHANCE_STEP × roundIndex, ROUND_CORE_CHANCE_MAX)` |
| Elite death | the reward step (R-5.14 step 4) | one item with chance `ELITE_GEAR_CHANCE` | `ELITE_SHARDS` | — |
| Guardian or a Survival boss death | the reward step | `GUARDIAN_GEAR_COUNT` items, rarity at least `rare` | — | `GUARDIAN_CORES` |
| Final boss death | the reward step | `FINAL_BOSS_GEAR_COUNT` items, rarity at least `epic` | — | `FINAL_BOSS_CORES` |

Difficulty (R-11.5's setting) multiplies each gear chance by `LOOT_GEAR_CHANCE_MULT[setting]` (clamped to 1) and each material quantity by `LOOT_QTY_MULT[setting]`, floored.

**R-23.10 — Rarity draw.** Base weights `GEAR_RARITY_WEIGHT` common / rare / epic / ultimate. Every non-common weight is multiplied by `min(1 + GEAR_RARITY_ROUND_STEP × (roundIndex − 1), GEAR_RARITY_ROUND_MULT_MAX)` and by `GEAR_RARITY_DIFFICULTY_MULT[setting]`. One `u` from `STREAM_GEAR` walks the tiers in ascending id, common, epic, rare, ultimate, as R-16.4 requires of a weighted draw; the weights alone set each tier's chance. A rarity floor raises a lower result to the floor.

**R-23.11 — Slot and base draw.** One uniform draw picks the slot from the run class's slots in R-23.1's order (class slots, then universal). A Warrior weapon draws its type, `sword_shield` or `greatsword`, uniformly. Each (slot, class, type) has exactly one base item (`20-equipment.md` §2), so the base follows. Every drop is for the run's class or a universal slot.

**R-23.12 — Loot pickups.** A drop spawns a loot pickup on `LAYER_PICKUP`: at the dead unit's position, or for round-clear loot at the player's position offset by `LOOT_SCATTER_RADIUS_M` at an angle `2π × u` (R-16.6). One pickup holds one item, one material kind with its quantity, or a gold amount (R-23.19). Pickups are collected by R-9.2's radius and pulled by R-9.4's magnet like orbs. At most `LOOT_PICKUP_LIVE_MAX` are live; spawning past the cap collects the oldest at once. Every live loot pickup is collected at each round clear (before that round's own drops spawn) and when the player enters a portal (R-13). A pickup still on the ground when the player dies is lost.

**R-23.13 — `STREAM_GEAR`.** Stream index 6, appended after `STREAM_EVENT`, so `RNG_STREAM_COUNT` becomes 7 (R-16.1's amendment). Its one consumer is the loot system: every chance, rarity, slot, type, affix, quality and scatter draw of R-23.5 and R-23.9–R-23.12, and the kill-gold roll of R-23.18. Nothing else draws from it, and the loot system draws from no other gameplay stream (R-16.2) except `STREAM_FIND` for the Lodestone and sigil rolls (R-23.33).

**R-23.14 — Run loot ledger.** Collected loot accumulates in `world.loot` (items with their rolls, material counts, gold), hashed (R-16.5). It is credited to the inventory once, in the settle transaction at `RUN_RESULTS` (R-18.8), on every outcome, including failure and abandonment (R-15.10's spirit), on the same account lane as Essence: an unconverted guest run credits none of it (`12` §8.1.2).

**R-23.15 — Gear in a run.** The items equipped by the run's class at launch are read once into `RunConfig.buildEntries` (R-22.8) with their implicit and affix values at their current level, and the weapon type into `RunConfig.weaponType` (R-23.3). Gear cannot change during a run.

**R-23.16 — Constants of this section.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `SWORD_SHIELD_SPEED_PCT` / `SWORD_SHIELD_DAMAGE_PCT` | 0.08 / −0.10 | fraction | R-23.3 |
| `SWORD_SHIELD_DAMAGE_REDUCTION` | 0.05 | fraction (flat) | R-23.3 |
| `GREATSWORD_SPEED_PCT` / `GREATSWORD_DAMAGE_PCT` | −0.12 / 0.15 | fraction | R-23.3 |
| `GREATSWORD_ARC_ADD_DEG` | 30 | degrees | R-23.3 |
| `GEAR_AFFIX_COUNT` common / rare / epic / ultimate | 1 / 2 / 3 / 4 | count | R-23.4 |
| `GEAR_RARITY_BP` common / rare / epic / ultimate | 6 / 10 / 15 / 22 | BP | R-23.4 |
| `GEAR_SLOT_MULT` weapon / robe / other | 1.5 / 2.0 / 1.0 | × | R-23.4 |
| `GEAR_UPGRADE_BP_PCT` | 0.08 | fraction per level | R-23.4 |
| `GEAR_IMPLICIT_SHARE` | 0.40 | fraction | R-23.4 |
| `GEAR_AFFIX_ROLL_MIN` | 0.80 | fraction | R-23.5 |
| `GEAR_UPGRADE_MAX` common / rare / epic / ultimate | 10 / 10 / 10 / 10 | level | R-23.6 |
| `UPGRADE_SHARD_BASE` | 3 | shards | R-23.6 |
| `UPGRADE_SHARD_STEP` | 2 | shards per level | R-23.6 |
| `UPGRADE_CORE_FROM_LEVEL` | 5 | level | R-23.6 |
| `GOLD_UPGRADE_BASE` | 14 | gold | R-23.6 |
| `GEAR_RARITY_COST_MULT` common / rare / epic / ultimate | 1 / 1.5 / 2 / 3 | × | R-23.6 |
| `GEAR_SALVAGE_SHARDS` common / rare / epic / ultimate | 2 / 5 / 10 / 20 | shards | R-23.7 |
| `GEAR_SALVAGE_CORES` common / rare / epic / ultimate | 0 / 0 / 1 / 3 | cores | R-23.7 |
| `SALVAGE_UPGRADE_REFUND_PCT` | 0.5 | fraction | R-23.7 |
| `SALVAGE_GOLD_REFUND_PCT` | 0.25 | fraction | R-23.7 |
| `INVENTORY_CAPACITY` | 60 | items | R-23.8 |
| `MATERIAL_STACK_MAX` | 99999 | count | R-23.8 |
| `ROUND_GEAR_CHANCE` | 0.30 | chance | R-23.9 |
| `ROUND_SHARDS_BASE` | 2 | shards | R-23.9 |
| `ROUND_SHARDS_EVERY` | 2 | rounds | R-23.9 |
| `ROUND_CORE_CHANCE_BASE` / `_STEP` / `_MAX` | 0.04 / 0.01 / 0.25 | chance | R-23.9 |
| `ELITE_GEAR_CHANCE` | 0.08 | chance | R-23.9 |
| `ELITE_SHARDS` | 1 | shards | R-23.9 |
| `GUARDIAN_GEAR_COUNT` / `GUARDIAN_CORES` | 1 / 1 | count | R-23.9 |
| `FINAL_BOSS_GEAR_COUNT` / `FINAL_BOSS_CORES` | 2 / 3 | count | R-23.9 |
| `LOOT_GEAR_CHANCE_MULT` easy / normal / hard | 0.8 / 1.0 / 1.25 | × | R-23.9 |
| `LOOT_QTY_MULT` easy / normal / hard | 0.75 / 1.0 / 1.5 | × | R-23.9 |
| `GEAR_RARITY_WEIGHT` common / rare / epic / ultimate | 60 / 28 / 10 / 2 | weight | R-23.10 |
| `GEAR_RARITY_ROUND_STEP` | 0.04 | per round | R-23.10 |
| `GEAR_RARITY_ROUND_MULT_MAX` | 2.0 | × | R-23.10 |
| `GEAR_RARITY_DIFFICULTY_MULT` easy / normal / hard | 0.8 / 1.0 / 1.4 | × | R-23.10 |
| `LOOT_SCATTER_RADIUS_M` | 1.5 | m | R-23.12 |
| `LOOT_PICKUP_LIVE_MAX` | 24 | pickups | R-23.12 |

**R-23.17 — Gold.** Gold is a persistent currency, separate from Essence (owner decision, `DECISIONS.md` D-472). It is a whole number `≥ 0`, held in the profile as `currency.goldBalance` (`12` §16), and capped at `GOLD_BALANCE_MAX`; gold credited past the cap is discarded and the results screen says so. It is earned only from gold pickups (R-23.18, R-23.19) and salvage refunds (R-23.7), and spent only at camp on gear upgrades (R-23.6) and affix rerolls (R-23.20). There is no shop, no exchange between gold and Essence, and no stat key raises gold income: `fortune`, the tree and gear never touch it. Essence's one durable use is the skill tree (R-22.14; the Lab is retired, R-15.15).

**R-23.18 — Gold drops.** Each source spawns one gold pickup of the amount shown, multiplied by `GOLD_DIFFICULTY_MULT[setting]` (R-11.5's setting) and floored, minimum 1:

| Source | When | Amount |
|---|---|---|
| Normal enemy death (Basic, Fast, Tank, Ranged, Explosive) | the reward step (R-5.14 step 4), only if a `STREAM_GEAR` draw `u < GOLD_KILL_CHANCE` | `GOLD_KILL_AMOUNT[tier]` |
| Gilded Imp death (R-19.7) | the reward step, always, in place of the normal-death roll | `GOLD_TREASURE_IMP` |
| Elite death | the reward step, always | `GOLD_ELITE` |
| Guardian or Survival boss death | the reward step | `GOLD_GUARDIAN` |
| Final boss death | the reward step | `GOLD_FINAL_BOSS` |
| Round clear | R-19.2 step 2, before the R-23.9 round roll | `GOLD_ROUND_BASE + GOLD_ROUND_STEP × roundIndex` |

No region, round-event or modifier multiplier applies to gold. A death drop spawns at the dead unit; a round-clear drop as R-23.12 places round-clear loot.

**R-23.19 — Gold pickups.** A gold pickup is a loot pickup (R-23.12) of kind `gold` carrying its amount, collected, pulled and auto-collected exactly as loot pickups are, and credited through the run loot ledger (R-23.14) on every outcome. Two differences: (1) a new gold drop that would spawn within `GOLD_MERGE_RADIUS_M` of a live gold pickup adds its amount to that pickup instead (the lowest-index live pickup in range wins, R-16.4), and the pickup's look follows its new amount (R-24.9); (2) gold pickups have their own live cap, `GOLD_PICKUP_LIVE_MAX`, apart from `LOOT_PICKUP_LIVE_MAX`; spawning past it collects the oldest gold pickup at once.

**R-23.20 — Affix reroll.** At camp the player may reroll one affix of any item, equipped or not. The affix's id and quality `q` are drawn again by R-23.5, excluding the slot's implicit stat and its other affixes' stats. The cost is `GOLD_REROLL_BASE × GEAR_RARITY_COST_MULT[rarity] × 2^min(n, GOLD_REROLL_DOUBLINGS_MAX)` gold plus `REROLL_SHARDS` Ember Shards, where `n` is the number of rerolls already made on that item. The draws come from a camp-side generator seeded with `SplitMix64(uid × 2^20 + n)` (R-16.1's mixer), so reloading the page cannot change a reroll's result. The item keeps `n` (`12` §16).

**R-23.21 — Anti-inflation curve.** Three rules keep gold from piling up: income is linear (a flat amount per kill and per boss, a round amount linear in `roundIndex`, and no multiplier from any build, R-23.17); upgrade prices grow with the square of the level (R-23.6) and reroll prices double per reroll on the same item (R-23.20); and the balance is capped (R-23.17). The tuning target is that maxing one Ultimate item from `+0` to `+10` costs the gold of `GOLD_RUNS_TO_MAX_TARGET` Normal Classic victories; if a measured economy report (`20` §7) puts it outside `[GOLD_RUNS_TO_MAX_MIN, GOLD_RUNS_TO_MAX_MAX]`, a balance pass retunes `GOLD_UPGRADE_BASE` alone.
**Amendment (`DECISIONS.md` D-577).** With R-23.24's risk the cost of maxing is the *expected* gold of the attempts: a fail retries at the same level, a reset restarts at `+0`, and a break is repaired (no gold, R-23.27) and retried at its level. `tests/harness/upgrade-gold.ts` solves it exactly. The band moved with the target in the same proportion. The check divides that expected gold by the measured median gold of the full-clear bot runs of the headless economy test (`tests/headless/economy-pacing.test.ts`), which asserts the band; R-23.23's model is not the check.

**R-23.21 amendment (`DECISIONS.md` D-582): the median is over victories.** The measured gold per run is the median gold of the economy test's full Classic bot runs **that end in victory** (Normal, Maren with the mid build of `tests/harness/mid-build.ts` (R-11.25), seeds 1 to 80, `DECISIONS.md` D-569), the "Normal Classic victories" the target names; a run that dies or reaches its tick cap is left out. The seed range is fixed before measuring and sized so the victories number at least R-23.34's minimum.

**R-23.21 note (`DECISIONS.md` D-585): challenge runs are left out.** The economy measure reads runs with no challenge only. A challenge's reward multiplier (R-1.21) would inflate the gold and Essence per victory, so a run that carries a challenge is never a sample of the median.

**R-23.22 — Constants of the gold rules.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `GOLD_BALANCE_MAX` | 9,999,999 | gold | R-23.17 |
| `GOLD_KILL_CHANCE` | 0.20 | chance | R-23.18 |
| `GOLD_KILL_AMOUNT` basic, fast / tank, ranged, explosive | 1 / 2 | gold | R-23.18 |
| `GOLD_TREASURE_IMP` | 30 | gold | R-23.18 |
| `GOLD_ELITE` | 8 | gold | R-23.18 |
| `GOLD_GUARDIAN` | 60 | gold | R-23.18 |
| `GOLD_FINAL_BOSS` | 150 | gold | R-23.18 |
| `GOLD_ROUND_BASE` | 10 | gold | R-23.18 |
| `GOLD_ROUND_STEP` | 4 | gold per round | R-23.18 |
| `GOLD_DIFFICULTY_MULT` easy / normal / hard | 0.8 / 1.0 / 1.4 | × | R-23.18 |
| `GOLD_MERGE_RADIUS_M` | 1.0 | m | R-23.19 |
| `GOLD_PICKUP_LIVE_MAX` | 48 | pickups | R-23.19 |
| `GOLD_REROLL_BASE` | 150 | gold | R-23.20 |
| `GOLD_REROLL_DOUBLINGS_MAX` | 4 | doublings | R-23.20 |
| `REROLL_SHARDS` | 5 | shards | R-23.20 |
| `GOLD_RUNS_TO_MAX_TARGET` | 30 | runs | R-23.21 |
| `GOLD_RUNS_TO_MAX_MIN` / `_MAX` | 22 / 39 | runs | R-23.21 |

**R-23.23 — Economy model.** One modelled Normal Classic victory is a sanity figure for gold income, not R-23.21's check (that is the measured median in R-23.21's amendment): `GOLD_MODEL_KILLS` normal deaths, a mean kill amount of `GOLD_MODEL_KILL_AMOUNT_MEAN` (R-23.18's amounts weighted toward the Basic and Fast tiers), elites at R-11.18's `ELITE_RANDOM_CHANCE` of those deaths, and Gilded Imps at R-19.7's treasure weight over the rounds R-19.5 can draw it in (`EVENT_TREASURE_WEIGHT` of the catalogue's 100 total weight, rounds 2–10, so `0.25 × 9`). The model's run yields `320` round gold, `210` boss gold, `20 × 8 = 160` elite gold, `2.25 × 30 = 67` imp gold and `1,000 × 0.20 × 1.3 = 260` kill gold, about `1,017` in all; the cost of one Ultimate at `+10` against it is in the amendment below. The check is the measured median gold of the full-clear bot runs in `tests/headless/economy-pacing.test.ts`, which asserts R-23.21's band; `tools/economy-report.mjs` prints that median and the runs it implies. `GOLD_UPGRADE_BASE` was retuned against it alone (D-577).

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `GOLD_MODEL_KILLS` | 1,000 | deaths per run | R-23.23 |
| `GOLD_MODEL_KILL_AMOUNT_MEAN` | 1.3 | gold | R-23.23 |

**Amendment (`DECISIONS.md` D-577).** Under R-23.24's risk one Ultimate from `+0` to `+10` costs about `19,809` expected gold (R-23.21's amendment) against the `6,600` of its price path (`20-equipment.md` §6). R-23.21's band is held against the measured median: with D-578's drops in the run, the victorious full Classic bot runs bank a median of `669.5` gold per Normal Classic victory (30 victories of seeds 1 to 40, `DECISIONS.md` D-582), so about `29.6` runs, inside the band. Against this model's `1,017` the same cost is about `19.5` runs; that modelled figure is not the check.

**Amendment (`DECISIONS.md` D-569): the figures above are superseded.** With the spawn director running in every region (R-13.5) and the median taken over the mid build's victories (R-23.21's amendment), the victorious full Classic bot runs bank a median of `939` gold (33 victories of seeds 1 to 80), so `19,809` gold was `21.1` runs, below the band. `GOLD_UPGRADE_BASE` was retuned alone to `14`: one Ultimate from `+0` to `+10` now costs about `27,733` expected gold against the `9,240` of its price path, `29.5` runs at the measured median, near `GOLD_RUNS_TO_MAX_TARGET`. Against this model's `1,017` it is about `27.3` runs; that modelled figure is not the check.

**R-23.24 — Upgrade outcomes.** An attempt from a level below `GEAR_UPGRADE_RISK_FROM` always succeeds. An attempt from level `L ≥ GEAR_UPGRADE_RISK_FROM` has one of four outcomes, with the percent weights of `GEAR_UPGRADE_ODDS` row `L − GEAR_UPGRADE_RISK_FROM`, in this order: **success** (the level rises by one), **fail** (nothing changes), **reset** (the level becomes 0) and **break** (the level stays and the item is broken, R-23.26). The outcome takes R-23.25's roll `r`, an integer in `[0, 100)`, and walks the four weights in that order, taking the first whose running total exceeds `r`; integer thresholds only, no float comparison. The stat multiplier after a success to level `L > GEAR_UPGRADE_RISK_FROM` is the level's `GEAR_UPGRADE_RISK_MULT` entry (R-23.4's amendment). Every attempt is paid in full (R-23.6) and adds one to the item's attempt count.

**R-23.25 — Upgrade luck.** The roll of an item's attempt is a pure function of its `uid` and its attempt count `a` (attempts already made): one step of R-16.1's SplitMix64 from the state `(uid × 2^20 + a) XOR 2^63`, and `r = (v_hi × 100) >> 32` where `v_hi` is the high 32 bits of the step's output. The `2^63` term keeps the stream apart from R-23.20's reroll seed. No gameplay stream is read, so the run hash is untouched; reloading the page or retrying cannot change a result, and the only way to see the next roll is to pay for it. The item keeps `a` (`12` §16).

**R-23.26 — Broken.** A broken item keeps its level, its affixes and their rolls, and gives no stat lines (R-23.4) until repaired: an equipped broken item adds no entry to `RunConfig.buildEntries` (R-23.15); a broken weapon still sets `RunConfig.weaponType`, which is a property of the weapon type and not a stat line (R-23.3). It can be equipped, unequipped, rerolled and salvaged as usual; an upgrade attempt on it is refused with no change.

**R-23.27 — Repair.** At camp a broken item is repaired by consuming `REPAIR_SIGILS` Mending Sigils, which clears its broken flag and changes nothing else. The profile holds a whole count of Mending Sigils, `0..MATERIAL_STACK_MAX` (`12` §16). A repair is refused with no change for an item that is not broken or when too few sigils are held. No source of sigils is built yet: their drops are `DECISIONS.md` D-578's.
**Amendment (`DECISIONS.md` D-578): the last sentence above is superseded.** Sigils drop from bosses (R-23.31) and bank at the settle like the run's materials (R-23.14).

**R-23.28 — Constants of the upgrade-risk rules.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `GEAR_UPGRADE_RISK_FROM` | 5 | level | R-23.24 |
| `GEAR_UPGRADE_ODDS` from +5 / +6 / +7 / +8 / +9 (success, fail, reset, break) | 75, 22, 2, 1 / 65, 28, 5, 2 / 55, 33, 8, 4 / 45, 37, 12, 6 / 35, 40, 16, 9 | percent | R-23.24 |
| `GEAR_UPGRADE_RISK_MULT` at +6 / +7 / +8 / +9 / +10 | 1.52 / 1.64 / 1.76 / 1.92 / 2.10 | × | R-23.24, R-23.4 |
| `REPAIR_SIGILS` | 1 | sigils | R-23.27 |

**R-23.29 — Lodestone.** *(`DECISIONS.md` D-578)* An elite death (the reward step, R-5.14 step 4) rolls a Lodestone after R-23.9's elite row: one `STREAM_FIND` draw `u` (R-23.33), taken on every elite death, and a Lodestone drops when `u < min(LODESTONE_CHANCE × LOOT_GEAR_CHANCE_MULT[setting], 1)`, the same scaling and clamp as a gear chance (R-23.9). Nothing else drops one but the Gilded Imp's Lodestone boon (R-19.14), which drops it at the player. It is a loot pickup (R-23.12) of kind `lodestone` at the dead unit, collected, pulled, capped, auto-collected and lost on death exactly as loot pickups are. It is an in-run pickup only: collecting it credits nothing to the ledger (R-23.14) and nothing to the save; it triggers R-23.30 once.

**R-23.30 — Vacuum.** When a collection takes a Lodestone (the pickup radius, a round clear, a portal, the live cap or the final boss's collection, R-23.12), every XP orb, heal globe (R-9.3) and loot pickup on the ground at that moment is marked *vacuumed*, before anything new can spawn. A vacuumed pickup moves each tick `LODESTONE_PULL_SPEED_MPS × dt` along the straight XZ line to the player, landing on the player when the step would pass it, and is then tested for collection by R-9.2's radius. It ignores the magnet radius (R-9.4) and the flee (R-1.19), and stays vacuumed until collected. A pickup or orb that spawns after the collection is not marked: the effect is one-shot, not a buff. A vacuumed gold pickup takes no R-23.19 merge: a later gold drop within `GOLD_MERGE_RADIUS_M` of it spawns its own pickup, which is not marked. The vacuumed state is run state, folded into the hash (R-16.5), and a pooled slot is reset from it on reuse. The portal's charge (R-1.9) does the same once, on its first charged tick: everything on the ground is marked vacuumed, so it flies to the player during the charge instead of being lost when the region is torn down (R-13.5).

**R-23.31 — Mending Sigil drops.** *(`DECISIONS.md` D-578)* After R-23.9's boss row, a boss death rolls one `STREAM_FIND` draw `u` (R-23.33), taken on every boss death: the final boss drops a Mending Sigil when `u < SIGIL_FINAL_BOSS_CHANCE`, a Guardian or a Survival boss when `u < SIGIL_GUARDIAN_CHANCE`. No difficulty multiplier applies. The sigil is a loot pickup (R-23.12) of kind `mending_sigil`, quantity 1, at the dead unit. A collected sigil adds one to the run loot ledger's `mendingSigils`, which is credited in the settle (R-23.14) on every outcome to the profile's Mending Sigil count (R-23.27), held to `MATERIAL_STACK_MAX`; the excess is discarded. A sigil still on the ground when the player dies is lost, like any pickup. A Gauntlet challenge adds its victory sigil to the same ledger on a Classic victory (R-1.21).

**R-23.32 — Constants of the Lodestone and sigil rules.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `LODESTONE_CHANCE` | 0.04 | chance | R-23.29 |
| `LODESTONE_PULL_SPEED_MPS` | 30 | m/s | R-23.30 |
| `SIGIL_FINAL_BOSS_CHANCE` | 0.08 | chance | R-23.31 |
| `SIGIL_GUARDIAN_CHANCE` | 0.02 | chance | R-23.31 |

**R-23.33 — `STREAM_FIND`.** *(`DECISIONS.md` D-578)* Stream index 7, appended after `STREAM_GEAR`, so `RNG_STREAM_COUNT` becomes 8 (R-16.1's amendment). Its only draws are the Lodestone roll of R-23.29 and the Mending Sigil roll of R-23.31, one per elite or boss death, always taken. Because they are not on `STREAM_GEAR`, every `STREAM_GEAR` draw of R-23.13 is the one it would be without them: adding a find changes no gear, gold or material outcome. The stream is folded into the hash (R-16.5).
_Why: new content must not reshuffle existing random outcomes; on `STREAM_GEAR` one extra draw per elite death shifted every later gear draw._

**R-23.34 — Economy measure size.** *(`DECISIONS.md` D-582)* The medians of R-22.22's and R-23.21's amendments are read only over at least `ECONOMY_MIN_VICTORIES` victorious full Classic bot runs. With fewer, `tests/headless/economy-pacing.test.ts` fails instead of asserting either band on them, so a seed range shrunk for a quick run (`ECONOMY_SEEDS`, `ECONOMY_FULL_SEEDS`) or a change that makes the bot lose cannot pass the bands on a handful of runs.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `ECONOMY_MIN_VICTORIES` | 15 | victories | R-23.34 |

**R-23.35 — Awakening.** *(`DECISIONS.md` D-695, `25-weapon-upgrades.md`)* An item holds an awakening count, ★0 to `GEAR_AWAKEN_MAX`, which sets its level cap: `GEAR_AWAKEN_CAPS[awakening]`. ★0's cap is `GEAR_UPGRADE_MAX[rarity]`, so a fresh item is the item of R-23.6. At camp an unbroken item at its cap and below ★`GEAR_AWAKEN_MAX` may be awakened: the step costs row `awakening` of `GEAR_AWAKEN_COST`, its gold multiplied by `GEAR_RARITY_COST_MULT[rarity]` and charged rounded up as an upgrade's is (`12` §16.4), adds one to the count and changes nothing else (level, attempts, broken and rolls stay). It is refused with no change for a broken item, an item below its cap, an item at ★`GEAR_AWAKEN_MAX` or a shortfall. Awakening always succeeds. Above +10 the upgrade price keeps R-23.6's formula and R-23.24's outcomes apply with the rows of R-23.36; a reset returns the item to its *reset floor*, the cap of its previous awakening (+0 at ★0, +10 at ★1, +14 at ★2, +18 at ★3), never below it. The awakening spend is added to the item's `spent`, so salvage refunds part of it (R-23.7). Nothing here reads a gameplay stream or the run, and an item's stats are R-23.4's at its level, so the run hash and R-22.22's mid build (Rare items at +5) are unchanged.
_Why: +10 was reachable in about 30 victories and then nothing was left to chase; awakening turns maxing an item into a long goal while +0 → +10 keeps R-23.21's band._

**Amendments (`DECISIONS.md` D-695).** R-23.6's range is `0..levelCap` (R-23.35), not `0..GEAR_UPGRADE_MAX[rarity]`. R-23.24's reset sets the level to the item's reset floor (R-23.35), which is 0 at ★0. R-23.28's rows continue in R-23.36.

**R-23.36 — Constants of the awakening rules.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `GEAR_AWAKEN_MAX` | 3 | awakenings | R-23.35 |
| `GEAR_AWAKEN_CAPS` ★0 / ★1 / ★2 / ★3 | 10 / 14 / 18 / 22 | level | R-23.35 |
| `GEAR_AWAKEN_COST` ★0→★1 / ★1→★2 / ★2→★3 (shards, cores, gold) | 60, 12, 2,500 / 120, 24, 6,000 / 200, 40, 12,000 | units; gold × `GEAR_RARITY_COST_MULT` | R-23.35 |
| `GEAR_UPGRADE_ODDS` from +10 … +21 | success 34, 33, 32, 31, 30, 30, 28, 28, 26, 26, 24, 24; reset 10 and break 10 at every level; fail the rest of 100 | percent | R-23.24, R-23.35 |
| `GEAR_UPGRADE_RISK_MULT` at +11 … +22 | 2.15 rising by 0.05 per level to 2.70 | × | R-23.24, R-23.4 |

Under these values one Ultimate's expected gold, every attempt paid in full and a reset back to the floor, is about `27,733` for ★0 (+0 → +10, unchanged), `65,696` for the ★1 ladder (+10 → +14), `133,122` for ★2 and `254,915` for ★3, plus `61,500` of awakening gold: about `542,966` in all, `19.6` times +0 → +10 (`tests/harness/upgrade-gold.ts`).

**R-23.37 — Seals.** *(`DECISIONS.md` D-696, `25-weapon-upgrades.md`)* The profile's inventory holds two seal counts, *Warden Seals* and *Hardened Seals*, ints `0..MATERIAL_STACK_MAX`. They are credited at the settle (R-23.14) from the run's result and the setup it started with, not by the sim: a victory on Normal or Hard pays `WARDEN_SEALS_PER_VICTORY` plus the result's `bossesDefeated` Warden Seals; a victory on Hard pays `HARDENED_SEALS_PER_HARD_VICTORY` Hardened Seal; a victory with a challenge also pays that challenge's own `hardenedSeals` (R-1.21's amendment), on any difficulty. A failure or an abandoned run pays none, and an Easy victory pays no Warden or difficulty seal. Each count is held to `MATERIAL_STACK_MAX`; the excess is discarded. R-23.35's awakening from ★1 to ★2 also costs row ★1 of `GEAR_AWAKEN_SEALS`, and from ★2 to ★3 row ★2; a shortfall is refused with no change. Seals are not added to `spent`, so salvage (R-23.7) refunds none. Nothing here reads a gameplay stream, so no run's hash or result changes.

**R-23.38 — Proving Grounds.** *(`DECISIONS.md` D-696)* The challenge `proving_grounds` (試煉場) lists the modifiers `brutal` and `shy_gems`, carries `rewardMult = PROVING_GROUNDS_REWARD_MULT` and `hardenedSeals = PROVING_GROUNDS_HARDENED_SEALS`, and `forcedDifficulty = "Hard"`: a run started with it plays on Hard whatever the setting holds. A `ChallengeDef`'s `forcedDifficulty`, when present, is one of the three difficulties and fails load-time validation otherwise, naming the file, the field and R-23.38. It is appended last to the catalogue, so every other challenge keeps its place and its hash.

**R-23.39 — Constants of the seal rules.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `WARDEN_SEALS_PER_VICTORY` | 1 | seals | R-23.37 |
| `HARDENED_SEALS_PER_HARD_VICTORY` | 1 | seals | R-23.37 |
| `GEAR_AWAKEN_SEALS` ★0→★1 / ★1→★2 / ★2→★3 (Warden, Hardened) | 0, 0 / 8, 0 / 0, 5 | seals | R-23.37 |
| `GAUNTLET_HARDENED_SEALS` | 1 | seals | R-23.37, R-1.21 |
| `PROVING_GROUNDS_REWARD_MULT` | 1.5 | × | R-23.38 |
| `PROVING_GROUNDS_HARDENED_SEALS` | 3 | seals | R-23.38 |

**R-23.40 — Glyphs.** *(`DECISIONS.md` D-699, `25-weapon-upgrades.md`)* A *glyph* (印文) is owned by the profile's inventory and carries a main *trait*, a level `1..GLYPH_LEVEL_MAX` and a *sub-trait*. The traits are the R-22.5 stat keys except `elementPct`, in ascending id (`GLYPH_TRAITS`); the sub-trait is never the main trait. A weapon has `GLYPH_SOCKETS_BASE + awakening` sockets (R-23.35); no other slot has any. A glyph is loose or sits in one socket of one weapon; socketing a glyph that sits elsewhere moves it, a full weapon refuses one more, and taking one out is refused while `GLYPH_CAPACITY` loose glyphs are held. A weapon's socketed glyphs add stat lines after its affixes (R-23.4): the main trait gives `GLYPH_BP_PER_LEVEL × level` budget points and the sub-trait `GLYPH_SUB_BP`, summed per trait over the weapon's glyphs, held to `GLYPH_TRAIT_CAP_BP` per trait, and weighted by `BP_WEIGHT` in the trait's own entry mode, one line per trait in `GLYPH_TRAITS` order. A broken weapon gives no glyph lines (R-23.26). The lines join the permanent build and pass R-22.8's clamp like any gear line; they reach a run with the equipped gear at launch (R-23.15), so a replay folds them as the client did. Salvaging a weapon (R-23.7, R-23.8) sets its glyphs loose.

**R-23.41 — Glyph drops, ink, fusing and rerolls.** *(`DECISIONS.md` D-699)* A settle (R-23.14) with the run's setup credits `GLYPHS_PER_BOSS` level-1 glyphs per boss in the result's `bossesDefeated` on Normal or Hard, on any outcome; Easy pays none. Each new glyph takes the uid `nextGlyphUid` (monotone) and its trait and sub-trait from one SplitMix64 stream seeded with `(uid × 2^20 + 0) XOR 2^62`: the trait is a uniform pick over `GLYPH_TRAITS`, then the sub-trait a uniform pick over the others. When loose glyphs then exceed `GLYPH_CAPACITY`, the excess is *dissolved* — lowest level first, then highest uid — each returning `GLYPH_DISSOLVE_INK × level` ink. *Ink* (墨水) is an inventory count `0..MATERIAL_STACK_MAX` (excess discarded); salvaging an item also returns `GEAR_SALVAGE_INK` by its rarity, and is not added to `spent`. *Fusing* a glyph below `GLYPH_LEVEL_MAX` consumes the lowest-uid other loose glyph of the same trait and level and raises the glyph one level, keeping its sub-trait and socket, for `GLYPH_FUSE_INK` by level. *Rerolling* a glyph's sub-trait costs `GLYPH_REROLL_INK`; the new sub-trait is a uniform pick over the traits other than its main and its current sub, from the stream seeded with `(uid × 2^20 + rerolls + 1) XOR 2^62`, and `rerolls` then rises by one. A shortfall, a missing partner or a glyph at the top level is refused with no change. Nothing here reads a gameplay stream, so no run's hash or result changes.

**R-23.42 — Constants of the glyph rules.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `GLYPH_LEVEL_MAX` | 5 | levels | R-23.40 |
| `GLYPH_BP_PER_LEVEL` | 1.5 | BP per level | R-23.40 |
| `GLYPH_SUB_BP` | 1 | BP | R-23.40 |
| `GLYPH_TRAIT_CAP_BP` | 9 | BP per trait per weapon | R-23.40 |
| `GLYPH_SOCKETS_BASE` | 1 | sockets | R-23.40 |
| `GLYPHS_PER_BOSS` | 1 | glyphs | R-23.41 |
| `GLYPH_CAPACITY` | 40 | loose glyphs | R-23.41 |
| `GLYPH_FUSE_INK` Lv 1→2 / 2→3 / 3→4 / 4→5 | 4 / 8 / 16 / 32 | ink | R-23.41 |
| `GLYPH_REROLL_INK` | 6 | ink | R-23.41 |
| `GLYPH_DISSOLVE_INK` | 2 | ink per level | R-23.41 |
| `GEAR_SALVAGE_INK` Common / Rare / Epic / Ultimate | 1 / 2 / 4 / 8 | ink | R-23.41 |

**R-23.43 — Weapon mastery and signature glyphs.** *(`DECISIONS.md` D-703, `25-weapon-upgrades.md`)* The inventory keeps a *mastery* count per weapon base (精通): a settle (R-23.14) whose result is a victory on Normal or Hard adds one to the count of the weapon base equipped at launch (from the run's setup, like R-23.37's seals); Easy, a loss and a run with no weapon count nothing. When the count reaches the `k`-th value of `MASTERY_RANK_VICTORIES`, the base reaches rank `k` and the settle pays one glyph (R-23.40) of that base's *signature trait* at level `k`, taking the uid `nextGlyphUid` and its sub-trait as a dropped glyph's would be rolled from that uid (R-23.41). Each base has one signature trait (R-23.44); in a socket of a weapon of that base it gives `GLYPH_BP_PER_LEVEL × level` budget points to each of its two stats, and the sub-trait counts as R-23.40 says. A signature glyph socketed in a weapon of another base is refused, and the validator sets such a glyph loose. Signature glyphs fuse and reroll like any glyph (fusing pairs only two of the same signature and level), are held to `GLYPH_TRAIT_CAP_BP` per stat, and are never dissolved by R-23.41's overflow. Nothing here reads a gameplay stream, so no run's hash or result changes.

**R-23.44 — Constants of weapon mastery.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `MASTERY_RANK_VICTORIES` | 5 / 15 / 30 / 50 / 80 | victories for ranks 1–5 | R-23.43 |
| Signature trait, Dawnsplitter Greatsword | Daybreak Cleave (破曉斬): `critMultiplier`, `damagePct` | — | R-23.43 |
| Signature trait, Emberwood Staff | Ember Bloom (燼火綻放): `areaDamagePct`, `skillCooldownPct` | — | R-23.43 |
| Signature trait, Ironroot Sword & Shield | Rooted Guard (根盾不移): `damageReduction`, `maxHealthPct` | — | R-23.43 |
| Signature trait, Windthread Longbow | Gale Volley (疾風連射): `basicAttackSpeedPct`, `critChance` | — | R-23.43 |

---

## 24. Combat feedback and drop presentation

**Status: built in part.** Branch B1 built the damage and XP rows; branch B4 builds the drop and gold rows (R-24.7's drop and gold rows, R-24.9, R-24.10); the reward loop's pickups (R-24.12–R-24.15) are built. The rest is designed, not built. Presentation only (`09` §15): nothing here reads or writes sim state, draws from a sim stream, or changes the hash. Every effect is pooled and capped; `13`'s damage-number cap and overflow policy (`13` §3 row 8, §5.5) stand unchanged.

**R-24.1 — Normal damage numbers.** One number per `DamageDealt` on an enemy, at the target's head, glyph height `DMG_NUM_HEIGHT_M`, rising `DMG_NUM_RISE_M` over `DMG_NUM_LIFETIME_S` and fading over the last `DMG_NUM_FADE_FRACTION` of it, tinted by element (`09` §10.8). A lateral offset of up to `DMG_NUM_JITTER_M` is derived from the target's index and the tick, not from any random stream. `09` §7.2's aggregation applies (R-24.11).

**R-24.2 — Critical numbers.** A number whose `wasCrit` is true is drawn at `DMG_NUM_CRIT_SCALE` × the normal height in the crit colour (`R-24.7`), with a `!` glyph, an outline `DMG_NUM_CRIT_OUTLINE_PX` thicker, a pop that overshoots to `DMG_NUM_CRIT_POP_SCALE` × its size over `DMG_NUM_CRIT_POP_S` and settles, and a lifetime of `DMG_NUM_CRIT_LIFETIME_S`. It is never aggregated. The target gets a crit burst (`09` §7.3) of `CRIT_BURST_S`. The difference survives colour blindness: size, the `!` glyph and the pop all differ.

**R-24.3 — Player-side numbers.** Damage the player takes shows above the player in the hurt colour at `DMG_NUM_PLAYER_SCALE`; an evaded hit (`DamageEvaded`, R-21.5) shows the word `EVADE` in the same style. Both obey the same cap.

**R-24.4 — Number format.** Below 1,000 a number is `round(amount)` (R-6.8); from 1,000 it is one decimal and `k` (`12.3k`); from 1,000,000 one decimal and `m`.

**R-24.5 — XP orb tiers.** An orb is drawn by its value at spawn (R-9.1): below `XP_ORB_TIER_MEDIUM` small, below `XP_ORB_TIER_LARGE` medium, else large, at scales `XP_ORB_SCALE` small / medium / large and the three XP orb colours (`R-24.7`). Size and colour change together. The collection radius stays R-9.2's for every tier.

**R-24.6 — Essence wisps.** Each `EssenceBanked` with a world position (`02` §8.2) spawns a wisp that arcs from that position to the player over `ESSENCE_WISP_FLIGHT_S` and disappears. It is the picture of an award already banked (R-9.3), not a pickup, and it never touches the ground, so it cannot be mistaken for gold (R-24.9). Its size tier follows the amount: below `ESSENCE_WISP_TIER_MEDIUM` small, below `ESSENCE_WISP_TIER_LARGE` medium, else large with a sparkle trail. At most `ESSENCE_WISP_LIVE_MAX` are live; past it the newest is dropped and counted.

**R-24.7 — Drop colours and beams.** Loot pickups (R-23.12) glow in their rarity colour and carry a vertical light beam of their rarity's height; materials have their own shape and colour. A gear pickup is drawn as its rarity's container, whatever the item in it (`DECISIONS.md` D-566). Every tier differs in shape or beam height as well as colour (`08` §12); the four gear containers differ in shape from each other as well.

| Drop | Colour token | Hex | Beam height | Shape |
|---|---|---|---|---|
| Gear, common | `drop.common` | `#E8E4DA` | 0 m (no beam) | parcel: a wrapped bundle tied with twine |
| Gear, rare | `drop.rare` | `#4DA3FF` | `DROP_BEAM_RARE_M` | satchel: a soft bag, wider at the bottom, with a flap and a strap |
| Gear, epic | `drop.epic` | `#B45CFF` | `DROP_BEAM_EPIC_M` | banded chest: a small chest with metal bands; slow pulse |
| Gear, ultimate | `drop.ultimate` | `#FFB21E` | `DROP_BEAM_ULTIMATE_M` | ornate chest: a domed lid and corner caps, each in a tone other than the body's; fast pulse and ground ring |
| Ember Shard | `drop.shard` | `#3FD6C4` | 0 m | small crystal |
| Aether Core | `drop.core` | `#E05BB5` | 0 m | large crystal |
| XP orb small / medium / large | `xp.small` / `xp.medium` / `xp.large` | `#7FE3FF` / `#4CF08A` / `#C07BFF` | 0 m | sphere |
| Essence wisp | `essence` | `#FFF6E0` core, `#A98BFF` trail | 0 m | flying wisp, never grounded |
| Gold, small / medium / large | `gold.small` / `gold.medium` / `gold.large` | `#E0A040` / `#FFC83D` / `#FFE680` | 0 m | coin / pouch / heap with sparkle (R-24.9) |
| Crit number | `dmg.crit` | `#FF8A2A` | — | — |
| Player-hurt number | `dmg.hurt` | `#FF5A4E` | — | — |

**R-24.8 — Constants of this section.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `DMG_NUM_HEIGHT_M` | 0.45 | m | R-24.1 |
| `DMG_NUM_RISE_M` | 0.9 | m | R-24.1 |
| `DMG_NUM_LIFETIME_S` | 0.75 | s | R-24.1 |
| `DMG_NUM_FADE_FRACTION` | 0.4 | fraction | R-24.1 |
| `DMG_NUM_JITTER_M` | 0.3 | m | R-24.1 |
| `DMG_NUM_CRIT_SCALE` | 1.7 | × | R-24.2 |
| `DMG_NUM_CRIT_OUTLINE_PX` | 2 | px | R-24.2 |
| `DMG_NUM_CRIT_POP_SCALE` | 1.3 | × | R-24.2 |
| `DMG_NUM_CRIT_POP_S` | 0.08 | s | R-24.2 |
| `DMG_NUM_CRIT_LIFETIME_S` | 0.95 | s | R-24.2 |
| `CRIT_BURST_S` | 0.12 | s | R-24.2 |
| `DMG_NUM_PLAYER_SCALE` | 0.9 | × | R-24.3 |
| `XP_ORB_TIER_MEDIUM` / `XP_ORB_TIER_LARGE` | 5 / 25 | XP | R-24.5 |
| `XP_ORB_SCALE` small / medium / large | 1.0 / 1.35 / 1.8 | × | R-24.5 |
| `ESSENCE_WISP_FLIGHT_S` | 0.5 | s | R-24.6 |
| `ESSENCE_WISP_TIER_MEDIUM` / `_LARGE` | 3 / 15 | Essence | R-24.6 |
| `ESSENCE_WISP_LIVE_MAX` | 32 | wisps | R-24.6 |
| `DROP_BEAM_RARE_M` / `_EPIC_M` / `_ULTIMATE_M` | 1.5 / 3.0 / 5.0 | m | R-24.7 |

**R-24.9 — Gold pickups.** A gold pickup (R-23.19) is drawn by its current amount: below `GOLD_TIER_MEDIUM` a single coin, below `GOLD_TIER_LARGE` a pouch, else a heap with a sparkle, at scales `GOLD_PICKUP_SCALE` small / medium / large in the three gold colours of R-24.7. Size, shape and colour change together; a merge (R-23.19) can move a pickup up a tier. On collection the HUD's run-gold counter ticks up (`08` §16.4). Gold has no beam, so it never reads as gear.

**R-24.10 — Constants of R-24.9.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `GOLD_TIER_MEDIUM` / `GOLD_TIER_LARGE` | 5 / 25 | gold | R-24.9 |
| `GOLD_PICKUP_SCALE` small / medium / large | 1.0 / 1.4 / 1.9 | × | R-24.9 |

**R-24.11 — Number aggregation.** Normal (non-crit) damage numbers from one source on one target that arrive within `PRES_DMG_NUM_AGGREGATE_S` of the first of them merge into one number showing their sum: the merged number keeps its age, so it neither restarts nor outlives its lifetime. A crit, a player-side number and an `EVADE` are never merged. Aggregation is a render-side merge keyed by (target, source) and changes no damage the sim applied (`09` §7.2).

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `PRES_DMG_NUM_AGGREGATE_S` | 0.25 | s | R-24.11 |

**R-24.12 — XP magnet arc.** An XP orb within `XP_MAGNET_ARC_RADIUS_M` of the player is drawn off the straight line the sim moves it on: sideways by `XP_MAGNET_ARC_AMP_M` × sin(πt) and up by `XP_MAGNET_LIFT_M` × sin(πt), with t = 1 − distance / `XP_MAGNET_ARC_RADIUS_M`. The swing is zero at the rim and at the player, so an orb enters and lands exactly where the sim has it. The side is the parity of the orb's entity handle, so it never flips as other orbs come and go. Off under `reduceMotion`. A held frame (R-28.8) does not bend the rows again.

**R-24.13 — Collection sparkle.** An `XpCollected` plays the `pickup_sparkle` effect on the player for `PICKUP_SPARKLE_S`, tinted by the orb's tier (R-24.5: `water`, `poison`, `shadow`). At most one plays per `PICKUP_SPARKLE_MIN_INTERVAL_S` of render time; the rest are counted and dropped, so a hundred orbs drawn in at once read as a steady stream and not as a blowout. It is a system effect of the skill pool (R-25.7) in its own set slot and obeys its caps.

**R-24.14 — Loot collection ring.** A `LootCollected` plays the `loot_collect` effect on the player for `LOOT_COLLECT_S`, at most once per `LOOT_COLLECT_MIN_INTERVAL_S`. The HUD's loot toast (`08` §16.4) is unchanged.

**R-24.15 — Wisp look.** An Essence wisp (R-24.6) draws `1 + tier` trail orbs behind it (the large tier's `WISP_TRAIL_ORBS`), swells and shrinks by `WISP_PULSE_AMP` at `WISP_PULSE_HZ` (no pulse under `reduceMotion`), and carries a soft halo of `WISP_HALO_SCALE` × its size in the glow primitive. It stays off the ground.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `XP_MAGNET_ARC_RADIUS_M` | 5 | m | R-24.12 |
| `XP_MAGNET_ARC_AMP_M` | 0.6 | m | R-24.12 |
| `XP_MAGNET_LIFT_M` | 0.5 | m | R-24.12 |
| `PICKUP_SPARKLE_S` | 0.28 | s | R-24.13 |
| `PICKUP_SPARKLE_MIN_INTERVAL_S` | 0.06 | s | R-24.13 |
| `LOOT_COLLECT_S` | 0.4 | s | R-24.14 |
| `LOOT_COLLECT_MIN_INTERVAL_S` | 0.1 | s | R-24.14 |
| `WISP_PULSE_AMP` | 0.25 | fraction | R-24.15 |
| `WISP_PULSE_HZ` | 9 | Hz | R-24.15 |
| `WISP_HALO_SCALE` | 2.4 | × size | R-24.15 |

**R-24.16 — Damage numbers setting.** The player setting `damageNumbers` (default `DAMAGE_NUMBERS_DEFAULT`, on) is saved with the other settings (`12` §5.2 A5) and applied at once. Off, the renderer draws no damage number, of any kind (R-24.1 to R-24.3, R-24.11); the sim's events, the HUD's bars and every other effect are unchanged, and turning it back on shows the numbers of the hits that follow. Render only.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `DAMAGE_NUMBERS_DEFAULT` | true | on / off | R-24.16 |

**R-24.17 — Loot flicker limit.** A loot or gold pickup's motion (spin, bob, pulse, sparkle; `09` §10.10, §15.3) never makes it flicker. Its mean luma, over its own pixels and over a fixed disc sized from its footprint at its distance, swings by at most `LOOT_FLICKER_AMP_MAX` at any frequency of `LOOT_FLICKER_BAND_HZ` or above. With a still camera, its pixels pop or blink in at most `LOOT_POP_RATE_MAX` of frames; under an orbiting camera it adds at most `LOOT_ORBIT_EXCESS_MAX` to the pop or blink rate of the ground around it. Under `reduceMotion` (R-25.6) nothing on it changes. Render only; measured by `tests/browser/loot-flicker.spec.ts`, which holds the method, and set from the measurements in `DECISIONS.md` D-574.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `LOOT_FLICKER_BAND_HZ` | 2 | Hz | R-24.17 |
| `LOOT_FLICKER_AMP_MAX` | 1.5 | luma levels of 255, either side | R-24.17 |
| `LOOT_POP_RATE_MAX` | 0.05 | share of frames | R-24.17 |
| `LOOT_ORBIT_EXCESS_MAX` | 0.05 | share of frames | R-24.17 |

---

## 25. Skill visual effects

**Status: P4 (`15-roadmap.md` §13), built in part (branch B6).** The effect pool, the shape union and the effect sets of the skills in the catalogue are built in `render/effects`; sets for skills added later are one record each (`22` §2). Presentation only, like §24: nothing here reads or writes sim state or draws from a sim stream. The owner requires every class skill to have its own visual effect, distinct from all others, with a readable colour language per element (`DECISIONS.md` D-474). The per-skill table is `22-skill-vfx.md`.

**R-25.1 — One effect set per skill.** Every skill a class can use has exactly one effect set, `vfx_<skillId>`: each basic attack, each class-pool ability, each evolution of a class-pool ability, each ultimate, and each dash style (R-21.2). A set has four phases: *cast* (on `AbilityFired`, or the dash's first tick), *travel* (attached to the projectile, the moving player or the chain segment), *impact* (on each `DamageDealt` whose `abilityId` is the skill, or each zone resolution) and *linger* (a zone's or buff's lifetime, or an after-effect). At least two phases are non-empty. Each set declares one `shape` key from `22-skill-vfx.md` §3, and no two sets share a shape key, so no two skills share an effect.

**R-25.2 — Element colour language.** A set's primary colour is its element's, its secondary colour that element's accent, and its motion follows the element's motion signature:

| Element or kind | Token | Primary | Accent | Motion signature |
|---|---|---|---|---|
| Physical | `vfx.physical` | `#D8DEE6` | `#FFF3C4` | slash streaks, sparks, dust |
| Fire | `vfx.fire` | `#FF6A1F` | `#FFD23F` | flicker, rising embers, smoke |
| Water (frost and ice) | `vfx.water` | `#5FD3FF` | `#E8FBFF` | crystals, shatter, slow falling flakes |
| Lightning | `vfx.lightning` | `#F5F06A` | `#9FB8FF` | jagged forks, single-frame flashes, jitter |
| Earth (stone) | `vfx.earth` | `#A57A4A` | `#D9C49A` | chunks, spikes, dust plumes |
| Poison (an Earth skill whose main status is Poison) | `vfx.poison` | `#7BD34A` | `#3E7D2A` | bubbles, drips, mist |
| Shadow | `vfx.shadow` | `#8E5BFF` | `#2A1640` | swirling smoke, inward pull |
| Wind (buffs and movement with no element) | `vfx.wind` | `#BFFFE8` | `#FFFFFF` | ribbons, afterimages |
| Arcane (the Mage's blink) | `vfx.arcane` | `#FF7BEA` | `#FFFFFF` | implode, burst |

Ice reads by shape (crystals) as well as colour, fire by upward motion, lightning by jagged single-frame lines, poison by dripping blobs: every element differs in motion as well as hue (`08` §12).

**R-25.3 — Phase timing.** A cast phase lasts at most `VFX_CAST_MAX_S`, an impact phase at most `VFX_IMPACT_MAX_S`. A zone's or buff's linger phase lasts exactly the sim lifetime it shows (read from the snapshot, never authored); any other linger lasts at most `VFX_LINGER_MAX_S`. A travel phase lives as long as its projectile or movement. An ultimate's set has R-25.11's longer bounds instead.

**R-25.4 — Caps and pools.** Every phase instance is one pooled effect: per-effect particles obey `PERF_PARTICLES_PER_EFFECT_MAX` and the total `PERF_PARTICLES_TOTAL_MAX` (`13` §3 rows 9–10), scaled by `PERF_EFFECT_DENSITY`. At most `VFX_INSTANCES_PER_SET_MAX` instances of one set are live; past it the oldest instance of that set is recycled. At most `VFX_SKILL_LIVE_MAX` skill-effect instances are live in all, from a pool of `POOL_SKILL_VFX_CAPACITY`; past the live cap the request is dropped and counted. Impacts of one set on one target within `VFX_IMPACT_COALESCE_S` play once. Skill effects have priority 1 under `09` §6.5, ultimate cast phases priority 2. (*Amendment, `DECISIONS.md` D-579:* an impact that meets its set's cap recycles the oldest impact of that set, never its cast, travel or linger; a set whose live instances are all non-impacts drops the impact and counts it, so a crowd hit by one skill never erases the skill's own body.)

**R-25.5 — Frame budget.** Skill effects spend at most `VFX_SKILL_CPU_MS` of `PERF_VFX_BUDGET_MS` (`13` §2) per frame and at most `VFX_SKILL_DRAW_CALLS_MAX` draw calls (one instanced set per mesh kind and blend mode). They use the procedural material library (`09` §10.13) and one shared particle atlas of `VFX_ATLAS_PX` square; no other texture.

**R-25.6 — Reduced motion.** With reduced motion on, flashes are multiplied by `VFX_REDUCED_FLASH_MULT`, no skill effect flashes the screen, and spinning or orbiting motion is replaced by a static glow.

**R-25.7 — Constants of this section.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `VFX_CAST_MAX_S` | 0.25 | s | R-25.3 |
| `VFX_IMPACT_MAX_S` | 0.40 | s | R-25.3 |
| `VFX_LINGER_MAX_S` | 0.60 | s | R-25.3 |
| `VFX_INSTANCES_PER_SET_MAX` | 16 | instances | R-25.4 |
| `VFX_SKILL_LIVE_MAX` | 128 | instances | R-25.4 |
| `POOL_SKILL_VFX_CAPACITY` | 160 | instances | R-25.4 |
| `VFX_IMPACT_COALESCE_S` | 0.05 | s | R-25.4 |
| `VFX_SKILL_CPU_MS` | 0.30 | ms | R-25.5 |
| `VFX_SKILL_DRAW_CALLS_MAX` | 36 | draw calls | R-25.5 |
| `VFX_ATLAS_PX` | 512 | px | R-25.5 |
| `VFX_REDUCED_FLASH_MULT` | 0.3 | × | R-25.6 |

**R-25.8 — Look records.** A shape key (`22` §3) is one record in `render/effects/shapes`: the *layers* its body draws (travel and linger) and, optionally, layers of its own for its cast and its impact. A cast or impact with no layers of its own draws its element's muzzle or burst table, which carries R-25.2's motion signature: fire lifts, water falls, lightning flickers in jagged forks, earth throws spikes and dust, poison bubbles, shadow pulls inward. A layer is one primitive and one row of arrangement numbers; a phase draws at most `VFX_LAYERS_MAX` layers of at most `VFX_PARTS_MAX` parts each, and the layers of one phase put at most `VFX_PRIM_INSTANCES_PER_EFFECT_MAX` parts in any one primitive. A layer's numbers are presentation data owned by its record and are not restated elsewhere (`AGENTS.md` §1). A repeating layer (rain, vortex) and a growing layer (a zone's petals, spikes) are fields of the row, not code per skill.

**R-25.9 — Primitives and materials.** Skill effects draw through `VFX_PRIM_KINDS` instanced meshes, one per primitive kind, each its own draw call (R-25.5): orb, bar, ring, crescent, spike, arrow, glow, streak, bolt, flame, comet, crystal, saw, sprite. Each has one procedural low-poly mesh and one small shader (a family per kind: solid, billboard glow, camera-facing ribbon, flame, ring, crescent, textured sprite). Every material blends the same way: the fragment writes its colour already multiplied by its opacity and the blend keeps what is behind it by one minus that opacity, so one part can be solid, a glow that adds light, or in between, with no sort and no depth write. Colour, opacity, age, a per-part seed and flicker are per-instance attributes written by the layout; a shader never branches on a skill. Textures: exactly one, the `VFX_ATLAS_PX` sprite atlas of R-25.5 (sixteen 128-px greyscale cells of the Kenney Particle Pack, CC0, `D-521`), read only by the `sprite` kind, which draws a camera-facing quad of one cell tinted by the effect's colour (*Amendment, `DECISIONS.md` D-554:* the sixteen cells are uploaded as the layers of one `sampler2DArray`, each with its own mip chain, so a bilinear tap never reads the next cell at any size; the PNG and its packing are unchanged and the shader picks a layer where it picked a cell origin); the first sixteen cells are named in `render/effects/shapes`. Ice stays code-built shard meshes plus cold-tinted sparkle sprites. A sprite is blank until the atlas has loaded. Under reduced motion (R-25.6) flicker is zero, nothing spins or repeats, and a glow is static.

**R-25.10 — Constants of R-25.8 and R-25.9.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `VFX_PARTS_MAX` | 8 | parts per layer | R-25.8 |
| `VFX_LAYERS_MAX` | 4 | layers per phase | R-25.8 |
| `VFX_PRIM_INSTANCES_PER_EFFECT_MAX` | 16 | parts per primitive per effect | R-25.8 |
| `VFX_PRIM_KINDS` | 14 | meshes | R-25.9 |

**R-25.11 — Ultimate bounds.** The set of a skill whose content record has `isUltimate` may play a cast phase of up to `VFX_ULT_CAST_MAX_S`, an impact of up to `VFX_ULT_IMPACT_MAX_S` and an authored linger of up to `VFX_ULT_LINGER_MAX_S`, and a layer of its phases may draw up to `VFX_ULT_PARTS_MAX` parts. Every other cap holds as for any set: `VFX_LAYERS_MAX` layers per phase, `VFX_PRIM_INSTANCES_PER_EFFECT_MAX` parts per primitive per effect, the `VFX_PRIM_KINDS` meshes and their draw calls (R-25.5, R-25.9), and R-25.6's reduced motion. An ultimate's travel phase tied to no projectile or movement (R-25.3) is authored, and lasts at most `VFX_ULT_TRAVEL_MAX_S`. A ground body of an ultimate (its travel and linger phases) is drawn as perimeter rings, crescents and parts, never a filled disc wider than 2 m drawn (a glow, a saw or a disc sprite cell, measured as layout draws it, reach scaling included), and no glow of its body lasts longer than 0.5 s; a perimeter ring of a reach layer keeps its layer's band width, which does not grow with reach, so no ultimate covers more than 60 % of the screen for more than 0.5 s (`13` §7.3). The bounds are presentation numbers; they change no sim timing (`DECISIONS.md` D-579).

**R-25.12 — Reach scaling.** A layer flagged `reach` spans its skill's reach: the range of a line (`deliveryKind` `ground_line`) or a cone (`shape` `cone`), else the skill's `radiusM`, read from the content record. Its record names the reach its numbers are authored at, `refM`; the layer's `r0`, `r1`, `along` and flat radii are true metres at `refM` (R-25.8's overall size factor does not apply to them) and are multiplied by reach ÷ `refM`, every flat part spans the full radius, and the layer stays at the cast origin (a flight does not carry it). Part sizes do not scale. A set with no reach, or a record with no `refM`, scales by 1. `AbilityFired` carries no radius, so the reach is the base value of the content record: an upgraded radius is not shown (`DECISIONS.md` D-579).

**R-25.13 — Constants of R-25.11.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `VFX_ULT_CAST_MAX_S` | 0.5 | s | R-25.11 |
| `VFX_ULT_IMPACT_MAX_S` | 0.6 | s | R-25.11 |
| `VFX_ULT_LINGER_MAX_S` | 1.4 | s | R-25.11 |
| `VFX_ULT_PARTS_MAX` | 16 | parts per layer | R-25.11 |
| `VFX_ULT_TRAVEL_MAX_S` | 1.2 | s | R-25.11 |

**R-25.14 — Staged ultimates.** A skill whose set names staged (`render/effects/sets`) is drawn by one pre-built, pooled staged ultimate instead of the primitive layers (it has one central impact of its own: no per-target pool impact plays, the horde flashes per instance; its hit pause, shake and field-of-view kick fire on that impact tick): one instance per ultimate, restarted by a cast, never allocated per cast. A staged ultimate costs at most `VFX_ULT_DRAW_CALLS_MAX` draw calls (separate from R-25.5's primitive draw calls), keeps `VFX_ULT_LIGHTS_MAX` pre-pooled `PointLight` parked at intensity 0 and kept in the scene so the scene's light count never changes, and feeds one shockwave (`VFX_ULT_SHOCKWAVES_MAX`) to the shared half-resolution distortion pass (`VFX_DISTORT_SCALE` of the canvas); one staged ultimate plays at a time. Its authored cast and travel obey `VFX_ULT_CAST_MAX_S` and `VFX_ULT_TRAVEL_MAX_S` (R-25.11); its aftermath is split into an active phase (light, shockwave, distortion and burst emitters, released at `activeS`) and a cooling phase (ground cracks cooling white, orange, dark char, and light embers only) and lasts in total at most `VFX_ULT_STAGE_LINGER_MAX_S`, which replaces R-25.11's `VFX_ULT_LINGER_MAX_S` for a staged ultimate. HIGH tier: opaque depth pre-pass (only while an ultimate plays) feeding the soft-depth fade (never narrower than `SOFT_FADE_M`), the distortion pass and a sky dim; LOW tier (no post chain, or low effects): constant fade, no pre-pass, no distortion, no dim, and `VFX_LOW_PARTICLE_FRAC` of the instanced particles. Reduced motion: no distortion, no dim, the flash scaled by `VFX_REDUCED_FLASH_MULT`. Source: owner decision recorded in `CLAUDE.md` (locked decisions 3 and 5) and `docs/design/23-skill-vfx-redesign-spec.md` sections 2 and 5.

**R-25.15 — Constants of R-25.14.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `VFX_ULT_DRAW_CALLS_MAX` | 12 | draw calls | R-25.14 |
| `VFX_ULT_LIGHTS_MAX` | 1 | lights | R-25.14 |
| `VFX_ULT_SHOCKWAVES_MAX` | 1 | shockwaves | R-25.14 |
| `VFX_ULT_STAGE_LINGER_MAX_S` | 4.5 | s | R-25.14 |
| `VFX_LOW_PARTICLE_FRAC` | 0.35 | fraction | R-25.14 |
| `VFX_DISTORT_SCALE` | 0.5 | fraction of canvas size | R-25.14 |

## 26. Second map: Ashen Highlands

**Status: built (`07b-ashen-highlands.md`, D-500).** Section 26 adds a second playable map as data. It moves no value of §1–§25: `R-1.4`, `R-2.3`, `R-11.16` and `R-13.1` hold as written and Verdant Wilds is unchanged. Its numbers are counts of authored records.

**R-26.1 — Maps and the default.** Two maps exist: `map_verdant_wilds` and `map_ashen_highlands`. A run plays the map named by `RunConfig.mapId`; an absent `mapId` means `map_verdant_wilds`, and a run that names no map is bit-for-bit the run it was before the second map existed (R-16.5). A map has exactly `REGION_COUNT_CLASSIC` (R-1.4) regions, in its own `regionOrder`; a region id names exactly one map. Ashen Highlands' order:

| # | id | kind | gate | arena |
|---|---|---|---|---|
| 1 | `region_ashen_foothills` | `wave` | none (wave clear) | ARENA_EXTENT_MAIN |
| 2 | `region_ashen_caldera` | `wave_gate` | `guardian_rootbeast` | ARENA_EXTENT_MAIN |
| 3 | `region_cinder_throne` | `final_boss` | `finalboss_rootheart` | ARENA_EXTENT_BOSS |

**R-26.2 — Map-neutral world rules.** Every region of every map obeys the region rules by index and kind, not by map: arena extent by index (R-2.3), the elevation and obstacle rules (R-2.4, R-2.5, R-2.7), one portal in each non-final region and none in the final one (R-1.4, R-13.4), the boss trigger radius (R-13.6) and spawn-anchor clearance (R-13.4, R-11.15). The difficulty step and XP multiplier follow the region index (R-13.3).

**R-26.3 — Hazards by region (Ashen Highlands).** Region 1 places 3 `lava` patches, region 2 places 4 `lava` patches, region 3 places 6 `spikes` clusters. Each uses the R-2.6 damage, interval and element; placement is data and no system branches on the region.

**R-26.4 — Enemy mix by region.** A region may name the R-11.16 column its waves draw from (`RegionDef.weightColumn`); a region that names none uses the column of its region index. Ashen Highlands' regions 1, 2 and 3 draw from the `region2`, `region3` and `region3` columns. Survival uses its own column on every map. No R-11.16 value changes.

**R-26.5 — Gates and Survival.** A region's gate boss is the one its kind runs (R-1.8): Ashen Highlands adds no boss record and runs `guardian_rootbeast` and `finalboss_rootheart` unchanged (R-12). Survival on a map plays in that map's region 1 arena (R-1.12).

## 27. Character model standard

**Status: procedural tier built; glTF tier specified, not authored.** Presentation only (`09` §10.10, `23-model-standard.md`): nothing here reads or writes sim state, draws from a sim stream, or changes the hash. `23` owns the prose; this section owns every number.

**R-27.1 — Frame.** A character model uses `09` §11.3's frame without exception: metres, Y-up, forward `+Z`, pivot at the feet centre, uniform scale 1. The character's left is `+X` (looking along `+Z` with `+Y` up, `+X` is on the left hand).

**R-27.2 — Joint names.** The only joint names are `head`, `arm_l`, `arm_r`, `leg_l`, `leg_r` and `tail`. The hierarchy is two levels: the root is the feet-centre pivot, the implicit `torso` is its only child and carries every part that names no joint, and each joint is a child of the torso. The torso's own motion is the instance transform of `09` §10.10 (bob, squash, lean, waddle), which every joint inherits. A skeleton in a glTF model uses the same names for its bones (`23` §8).

**R-27.3 — Swing.** A joint turns about one axis through its pivot by `walk × walkAmp × sin(walkPhase) + idleAmp × sin(idlePhase) + hit × hitAmp`, each amplitude `MODEL_<JOINT>_<CHANNEL>_DEG × the recipe's joint multiplier`. `walk` is the faded-in walk amount of `09` §10.10 and `walkPhase` its walk phase (so feet do not skate); `idlePhase` is the idle bob's phase; `hit` is the eased recoil fraction left (R-28.5). Axes: `head` and the arms and legs turn about `X` (a positive angle turns `+Y` toward `+Z`, the right-hand rotation), `tail` about `Y`. The walk sign alternates so that `leg_l` and `arm_r` swing together, opposite `leg_r` and `arm_l`; on a hit the head turns back (`+Y` away from `+Z`) and the arms fling back. The amplitude table:

| Joint | Walk (deg) | Idle (deg) | Hit (deg) |
|---|---|---|---|
| `head` | `MODEL_HEAD_WALK_DEG` | `MODEL_HEAD_IDLE_DEG` | `MODEL_HEAD_HIT_DEG` |
| `arm_l`, `arm_r` | `MODEL_ARM_WALK_DEG` | `MODEL_ARM_IDLE_DEG` | `MODEL_ARM_HIT_DEG` |
| `leg_l`, `leg_r` | `MODEL_LEG_WALK_DEG` | `MODEL_LEG_IDLE_DEG` | `MODEL_LEG_HIT_DEG` |
| `tail` | `MODEL_TAIL_WALK_DEG` | `MODEL_TAIL_IDLE_DEG` | `MODEL_TAIL_HIT_DEG` |

**R-27.4 — Poses.** Every model standard-conformant for a character defines the poses `idle`, `walk`, `attack`, `cast`, `hit` and `death`. A glTF model carries one clip per pose (`idle`, `move`, `attack`, `cast`, `hit`, `death`; `09` §11.3's `move` is the walk pose); a player class plays all six (R-27.9 to R-27.14). A procedural jointed model drives `idle`, `walk` and `hit` (R-27.3); `attack`, `cast` and `death` are labelled "not in this phase" until the render snapshot carries a per-entity action state, and are not faked (a player class's glTF model plays them from the events the renderer already receives, R-27.13, R-27.14).

**R-27.5 — Budgets.** A procedural jointed recipe has at most `MODEL_PROC_PARTS_MAX` parts and at most six joints; its triangles stay inside its lane's `09` §11.3 row and the enemy-lane bound (`09` §11.11 rule 8). A glTF model has at most `MODEL_BONES_ENEMY_MAX` bones (a regular enemy) or `MODEL_BONES_HERO_MAX` (a player class or boss), at most `MODEL_GLTF_MATERIALS_MAX` palette-slot materials and no authored textures (except the Mage, which keeps one base-colour image lit by the same toon ramp, D-702), and `09` §11.3's triangle rows, except a player class, which has at most `MODEL_PLAYER_TRIANGLES_MAX` triangles (it keeps its hands' fingers, its eyes and its gear; the Player row of `09` §11.3 points here), and the vigil's goddess, Solenne, which has a player class's clips and skeleton and at most `MODEL_GODDESS_TRIANGLES_MAX` triangles (one figure per run, the size of `09` §11.3's boss row). A loot-drop mesh has at most `MODEL_LOOT_TRIANGLES_MAX` triangles. LOD: the coarse level of `13` §7.5 keeps every joint and drops only `detail` parts.

**R-27.6 — Load-time validation.** Every model is checked before a run starts; a failure names the model's file, the field and the rule ID. A recipe whose lane requires joints (`23` §6) declares `head`, `leg_l` and `leg_r`; arms and a tail are optional; `arm_l` and `arm_r` come as a pair. Each declared joint has at least one part and each joint-tagged part names a declared joint. A pivot lies within `MODEL_PIVOT_TOL_M` (a straight-line distance) of its parts' bounding box. A `_l` joint's parts have a mean `x` above zero and a `_r` joint's below zero. The lowest point of the leg parts is within `MODEL_FOOT_TOL_M` of the ground, above or below it. A joint multiplier is within `[0, MODEL_JOINT_AMP_MAX]`.

**R-27.8 — Imported map props.** A map's decorative props may be imported `.glb` files (`23` §11) instead of code-built recipes. Each is one file in `public/assets/models/props` named by its prop id, at most `MODEL_PROP_TRIANGLES_MAX` triangles and `MODEL_PROP_BYTES_MAX` bytes, its pivot at the base centre (lowest point and the horizontal centre of its bounds within `MODEL_FOOT_TOL_M` of zero), uniform scale 1, no textures, skin or clips, and only `slot_<token>` materials whose colour is that palette token's. A map's set holds `MODEL_PROP_SET_MIN` to `MODEL_PROP_SET_MAX` kinds and costs at most `MODEL_PROP_DRAWS_MAX` draw calls (one per kind, one more per outline hull); the draw-call budget of `13` §7.1 holds with it. Each kind is one static `InstancedMesh` placed from the position hash; a big prop (a tree or a large rock) is a sim obstacle whose collider `content/maps` generates from the same position hash (`07` §5.6, `DECISIONS.md` D-526) kept `PROP_AUTHORED_CLEAR_M`, `PROP_WALL_CLEAR_M` and `PROP_PROP_CLEAR_M` clear of authored solids, arena walls and other big props (a boss lane, so no pocket narrower than a boss forms) and `PROP_POINT_CLEAR_M` clear of player starts, spawn anchors and portal anchors, and every other prop is decoration and never a collider or pathing input. *Amendment (`DECISIONS.md` D-554):* the big props scatter over `PROP_SOLID_SPREAD_M` (the main arena and a rim past its wall) with larger candidate counts, so more of them stand inside an arena; every gap above is unchanged. A decoration is placed from its own hash stream over `PROP_DECOR_SPREAD_M`, in groups of a clump's size inside the clump's radius where its record names one, and is dropped when it lies within `PROP_DECOR_CLEAR_M` of an authored solid, platform or hazard of any region or of a surviving big prop, or within `PROP_DECOR_POINT_CLEAR_M` of a player start or portal anchor; a map draws at most `PROP_DECOR_INSTANCES_MAX` decorations and the set adds no kind and no draw call. Both sets are validated at load: a violation names `content/maps/props.ts`, the prop and this rule.

**R-27.7 — Constants of this section.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `MODEL_LEG_WALK_DEG` | 35 | deg | R-27.3 |
| `MODEL_ARM_WALK_DEG` | 30 | deg | R-27.3 |
| `MODEL_HEAD_WALK_DEG` | 3 | deg | R-27.3 |
| `MODEL_TAIL_WALK_DEG` | 15 | deg | R-27.3 |
| `MODEL_LEG_IDLE_DEG` | 0 | deg | R-27.3 |
| `MODEL_ARM_IDLE_DEG` | 4 | deg | R-27.3 |
| `MODEL_HEAD_IDLE_DEG` | 4 | deg | R-27.3 |
| `MODEL_TAIL_IDLE_DEG` | 12 | deg | R-27.3 |
| `MODEL_LEG_HIT_DEG` | 0 | deg | R-27.3 |
| `MODEL_ARM_HIT_DEG` | 20 | deg | R-27.3 |
| `MODEL_HEAD_HIT_DEG` | 25 | deg | R-27.3 |
| `MODEL_TAIL_HIT_DEG` | 10 | deg | R-27.3 |
| `MODEL_JOINT_AMP_MAX` | 1.5 | multiplier | R-27.6 |
| `MODEL_PROC_PARTS_MAX` | 40 | parts | R-27.5 |
| `MODEL_BONES_ENEMY_MAX` | 40 | bones | R-27.5 (`09` §11.3's enemy row) |
| `MODEL_BONES_HERO_MAX` | 80 | bones | R-27.5 (`09` §11.3's boss and player row) |
| `MODEL_PIVOT_TOL_M` | 0.05 | m | R-27.6 |
| `MODEL_FOOT_TOL_M` | 0.06 | m | R-27.6 |
| `MODEL_GLTF_MATERIALS_MAX` | 10 | materials | R-27.5 (a player class: one flat colour per palette slot, `23` §8) |
| `MODEL_PLAYER_TRIANGLES_MAX` | 25000 | triangles | R-27.5 (a player class, all pieces and gear) |
| `MODEL_GODDESS_TRIANGLES_MAX` | 25000 | triangles | R-27.5 (Solenne, the vigil's goddess: `09` §11.3's boss row) |
| `MODEL_LOOT_TRIANGLES_MAX` | 300 | triangles | R-27.5 (a loot-drop mesh, `23` §8) |
| `MODEL_PROP_TRIANGLES_MAX` | 250 | triangles | R-27.8 (an imported prop, `23` §11) |
| `MODEL_PROP_BYTES_MAX` | 8000 | bytes | R-27.8 |
| `MODEL_PROP_SET_MIN` | 8 | kinds | R-27.8 (a map's imported set) |
| `MODEL_PROP_SET_MAX` | 15 | kinds | R-27.8 |
| `MODEL_PROP_DRAWS_MAX` | 30 | draw calls | R-27.8 |
| `PROP_AUTHORED_CLEAR_M` | 4.5 | m | R-27.8 (gap between a blocking prop and an authored solid, platform or hazard: the largest boss's diameter, 4.0, plus 0.5) |
| `PROP_WALL_CLEAR_M` | 4.5 | m | R-27.8 (gap between a blocking prop and any region's arena wall) |
| `PROP_PROP_CLEAR_M` | 4.5 | m | R-27.8 (gap between two blocking props) |
| `PROP_POINT_CLEAR_M` | 4.0 | m | R-27.8 (gap between a blocking prop and a player start, spawn anchor or portal anchor) |
| `PROP_SOLID_SPREAD_M` | 76 | m | R-27.8 (half-width of the square the big props scatter over) |
| `PROP_DECOR_SPREAD_M` | 74 | m | R-27.8 (half-width of the square the decoration scatters over) |
| `PROP_DECOR_CLEAR_M` | 0.4 | m | R-27.8 (gap between a decoration and an authored solid, platform, hazard or big prop) |
| `PROP_DECOR_POINT_CLEAR_M` | 3.0 | m | R-27.8 (gap between a decoration and a player start or portal anchor) |
| `PROP_DECOR_INSTANCES_MAX` | 3000 | instances | R-27.8 (decorations one map draws) |

**R-27.9 — Player clip set.** A player-class glTF model carries, besides the six clips of R-27.4, the clips `walk`, `sprint`, `jump_start`, `jump_loop`, `jump_land` and `roll` (twelve, no two alike), all taken from the free Universal Animation Library and sampled at its own `30` frames per second, so a clip is a whole number of frames long and a looping clip (`idle`, `move`, `walk`, `sprint`, `jump_loop`) ends on a key equal to its first: the last frame is the first frame, to the bit. `move` is the library's `Jog_Fwd_Loop`, `walk` its `Walk_Loop`, `sprint` its `Sprint_Loop`, `jump_loop` its `Jump_Loop`. Windows of library clips, in frames at 30 per second: `jump_start` is `Jump_Start` frames 0–15 (the launch and the tuck), `jump_land` is `Jump_Land` frames 0–15 (the absorb and the rise), `roll` is `Roll` frames 0–26 (the 26 frames in which the library's roll travels). Per class: `attack` is the Warrior's `Sword_Attack`, the Archer's authored bow draw and the Mage's `Spell_Simple_Shoot`; `cast` is the Warrior's `Punch_Cross`, the Archer's `Spell_Simple_Shoot` and the Mage's `Spell_Simple_Enter` followed by `Spell_Simple_Exit`. `hit` is `Hit_Chest` and `death` `Death01` for all three.

**R-27.10 — Measured stride.** The library's root-motion variant (`UAL1_Standard_RM.glb`) gives the metres one cycle of a gait clip carries its root, measured with Blender 5.3 (`public/assets/models/characters/SOURCES.md` records the method): `walk` `1.3` m in `40` frames (`1.3333` s, `0.975` m/s), `move` (the jog) `5.0` m in `28` frames (`0.9333` s, `5.357` m/s), `sprint` `5.5` m in `20` frames (`0.6667` s, `8.25` m/s); `roll` carries `4.99` m in its `26` frames. The in-place variant's foot contacts agree: the stance foot of `walk` moves back against the hips at `0.92`–`0.98` m/s and of the jog at `5.33` m/s (the sprint's contacts last under two frames at 30 per second and give no reading). The left foot is furthest forward at cycle fraction `0` (walk), `27/28` (jog) and `17/20` (sprint); those fractions are the clips' phase offsets (`ANIM_WALK_PHASE`, `ANIM_JOG_PHASE`, `ANIM_SPRINT_PHASE`), so a cycle fraction names the same foot position in all three. The distance of a cycle is `ANIM_WALK_CYCLE_M`, `ANIM_JOG_CYCLE_M`, `ANIM_SPRINT_CYCLE_M`. The class models' legs are proportioned a little differently from the library's mannequin, so their feet travel further per cycle: the jog's planted foot (the left ankle against the hips, the mean over the frames it is within 7 cm of its lowest) moves at `5.332` m/s on the mannequin and `5.674` (Warrior, Archer) and `5.646` (Mage) m/s on the class files, a ratio of `1.059` to `1.064`; `ANIM_STRIDE_SCALE` is `1.06` and multiplies every cycle distance in R-27.11. These are measurements, not design choices: a different clip is measured again.

**R-27.11 — Locomotion blend.** The renderer measures the player's ground speed from the interpolated position step of each frame, smoothed at `ANIM_SPEED_SMOOTH_PER_S`; a step longer than `ANIM_TELEPORT_STEP_M` is a teleport and counts as no step; a step faster than `ANIM_ROLL_DETECT_MPS` is a dash (R-27.13) and is left out of the smoothing. With `smoothstep(lo, hi, v)` the usual cubic, `move = smoothstep(ANIM_IDLE_BELOW_MPS, ANIM_WALK_ABOVE_MPS, speed)`, `toJog = smoothstep(ANIM_WALK_JOG_LO_MPS, ANIM_WALK_JOG_HI_MPS, speed)` and `toSprint = smoothstep(ANIM_JOG_SPRINT_LO_MPS, ANIM_JOG_SPRINT_HI_MPS, speed)`, the target weights are `idle = 1 − move`, `walk = move·(1 − toJog)`, `move_clip = move·toJog·(1 − toSprint)` and `sprint = move·toJog·toSprint`; the base speed of R-3.1 therefore plays the jog alone. The three gaits share one cycle phase `p`, and clip `i` plays at the fraction `frac(p + phase_i)` of its length. The phase advances by `speed / D · dt` cycles, `D` the weight-averaged cycle distance of R-27.10 over the three gait weights times `ANIM_STRIDE_SCALE`, so the stance foot of a gait played alone moves at the player's ground speed (no sliding), and in a blend at the weights' average. `idle` plays at its own time.

**R-27.12 — Orientation warp.** The model faces its facing (R-27.20); its hips turn toward the heading instead. The heading is the smoothed velocity (`ANIM_HEADING_SMOOTH_PER_S`), `rel` its angle from the facing wrapped to `(−180°, 180°]`, used while the heading speed exceeds twice `ANIM_IDLE_BELOW_MPS`. The gait plays backwards (the phase runs down, and the hip target is `rel` turned half a revolution) once `|rel|` exceeds `ANIM_WARP_BACKWARD_ENTER_DEG` and forwards again once it is inside `ANIM_WARP_BACKWARD_EXIT_DEG`. The hip yaw target is the clamp of the forward or backward angle to `±ANIM_WARP_MAX_DEG`, and `0` standing, airborne, rolling or dead; the hip yaw follows it at `ANIM_WARP_SMOOTH_PER_S`. The `pelvis` bone turns by the hip yaw about the vertical and `spine_01`, `spine_02`, `spine_03` by the negative of it times `ANIM_WARP_SPINE_SHARE`, whose entries sum to `1`, so the chest, the head and the arms keep the facing.

**R-27.13 — Base states.** The base pose is one of the named states `ground`, `jump_start`, `jump_loop`, `jump_land`, `roll`, `death`, tested in this order each frame. `death` holds from the death cue and never leaves. `roll` starts when a step faster than `ANIM_ROLL_DETECT_MPS` is seen (the Archer's dash, 27.5 m/s at the base distance and up to 40 m/s by R-3.18, and the Warrior's leap, 17.5 m/s, pass; the Mage's blink is one tick of the dash distance and reads as a teleport, so it plays no roll) and ends once the step is slower again and `ANIM_ROLL_PLAY_S` has passed, into `ground` (or `jump_loop` when ungrounded); the roll window plays in `ANIM_ROLL_PLAY_S`. `ground` leaves for the air once `player.grounded` has been false for `ANIM_AIR_ENTER_S`: into `jump_start` when the smoothed vertical speed (`ANIM_VY_SMOOTH_PER_S`) exceeds `ANIM_JUMP_RISE_MPS`, else into `jump_loop` (a walk off a ledge). `jump_start` becomes `jump_loop` after `ANIM_JUMP_START_S`. A grounded frame in `jump_start` or `jump_loop` enters `jump_land` when the time in the air was at least `ANIM_LAND_MIN_AIR_S`, else `ground`. `jump_land` returns to `ground` after `ANIM_LAND_HOLD_S`, or to `jump_loop` if the player leaves the ground again; its weight is `1 − move·(1 − ANIM_LAND_MOVING_WEIGHT)`, the rest going to the gait, so a landing while running only dips the stride. Weights move toward the state's targets at `1 / fade` per second, `fade` the entered state's value in `ANIM_FADE_S` (`ground` `0.15`, `jump_start` `0.06`, `jump_loop` `0.15`, `jump_land` `0.06`, `roll` `0.05`, `death` `0.12` s), and are renormalised to sum to `1`. The one-shot clips play from their first frame on entry and hold their last. These rules read only `snapshot.player` (position, facing, `grounded`) and the cues of R-27.14; they change no sim state.

**R-27.14 — Layers.** A skill cast (`AbilityFired`, delivered as `skillCast`) plays the class's `attack` or `cast` clip, and a hit on the player (`DamageDealt`, delivered as `flashHit`) plays `hit`, over the upper-body bones `spine_01`–`spine_03`, `neck_01`, `head`, both clavicles, arms, forearms and hands only; the legs stay on the base, and R-3.13 holds (casting never stops or slows movement). A skill whose `deliveryKind` is `melee_arc` or `projectile` plays `attack`; every other delivery plays `cast`; a skill id with no content record plays `attack`. A clip longer than `ANIM_ACTION_MAX_S` plays faster so that it fits. A layer fades in at `ANIM_ACTION_FADE_IN_S` and out at `ANIM_ACTION_FADE_OUT_S` (`hit`: `ANIM_HIT_FADE_IN_S`, `ANIM_HIT_FADE_OUT_S`); a new cue restarts its clip and keeps the weight it has; a cue of the other action clip fades the first out. Priority is `hit`, then the action; a layer's weight replaces the base's on the upper-body bones (the base's weight there is multiplied by `1 − cover`) and never touches the lower body. A dead player has no layers. The death cue is `CharacterActors.cueDeath`; the run driver does not yet call it (the renderer receives no player-death event).

**R-27.15 — Constants of R-27.9 to R-27.14.**

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `ANIM_STRIDE_SCALE` | 1.06 | factor | R-27.10 |
| `ANIM_WALK_CYCLE_M` | 1.3 | m | R-27.10 |
| `ANIM_JOG_CYCLE_M` | 5.0 | m | R-27.10 |
| `ANIM_SPRINT_CYCLE_M` | 5.5 | m | R-27.10 |
| `ANIM_WALK_PHASE` | 0 | cycle | R-27.10 |
| `ANIM_JOG_PHASE` | 27/28 | cycle | R-27.10 |
| `ANIM_SPRINT_PHASE` | 17/20 | cycle | R-27.10 |
| `ANIM_IDLE_BELOW_MPS` | 0.3 | m/s | R-27.11 |
| `ANIM_WALK_ABOVE_MPS` | 0.9 | m/s | R-27.11 |
| `ANIM_WALK_JOG_LO_MPS` | 1.6 | m/s | R-27.11 |
| `ANIM_WALK_JOG_HI_MPS` | 3.4 | m/s | R-27.11 |
| `ANIM_JOG_SPRINT_LO_MPS` | 6.6 | m/s | R-27.11 |
| `ANIM_JOG_SPRINT_HI_MPS` | 7.6 | m/s | R-27.11 |
| `ANIM_SPEED_SMOOTH_PER_S` | 12 | 1/s | R-27.11 |
| `ANIM_TELEPORT_STEP_M` | 3 | m | R-27.11 |
| `ANIM_WARP_MAX_DEG` | 85 | deg | R-27.12 |
| `ANIM_WARP_BACKWARD_ENTER_DEG` | 115 | deg | R-27.12 |
| `ANIM_WARP_BACKWARD_EXIT_DEG` | 100 | deg | R-27.12 |
| `ANIM_WARP_SMOOTH_PER_S` | 10 | 1/s | R-27.12 |
| `ANIM_HEADING_SMOOTH_PER_S` | 14 | 1/s | R-27.12 |
| `ANIM_WARP_SPINE_SHARE` | 0.30, 0.35, 0.35 | fraction | R-27.12 |
| `ANIM_FADE_S` | ground 0.15, jump_start 0.06, jump_loop 0.15, jump_land 0.06, roll 0.05, death 0.12 | s | R-27.13 |
| `ANIM_AIR_ENTER_S` | 0.05 | s | R-27.13 |
| `ANIM_JUMP_RISE_MPS` | 2 | m/s | R-27.13 |
| `ANIM_VY_SMOOTH_PER_S` | 25 | 1/s | R-27.13 |
| `ANIM_JUMP_START_S` | 0.5 | s | R-27.13 |
| `ANIM_LAND_MIN_AIR_S` | 0.2 | s | R-27.13 |
| `ANIM_LAND_HOLD_S` | 0.3 | s | R-27.13 |
| `ANIM_LAND_MOVING_WEIGHT` | 0.35 | weight | R-27.13 |
| `ANIM_ROLL_DETECT_MPS` | 16 | m/s | R-27.13 |
| `ANIM_ROLL_PLAY_S` | 0.3 | s | R-27.13 |
| `ANIM_ACTION_MAX_S` | 0.7 | s | R-27.14 |
| `ANIM_ACTION_FADE_IN_S` | 0.06 | s | R-27.14 |
| `ANIM_ACTION_FADE_OUT_S` | 0.15 | s | R-27.14 |
| `ANIM_HIT_FADE_IN_S` | 0.04 | s | R-27.14 |
| `ANIM_HIT_FADE_OUT_S` | 0.12 | s | R-27.14 |

**R-27.16 — Model build shading and seams.** A class, boss or loot mesh is exported with smooth shading and a hard edge wherever two faces meet at more than `BUILD_SHARP_DEG` degrees, so the file carries split normals along its corners and a box, a plate or a helm keeps them; a limb or a robe stays round. The outline hull is drawn from the same positions with one normal per position, because a hull pushed out along split normals tears open at every hard edge. After a class's pieces are joined, vertices on open edges that lie within `BUILD_SEAM_WELD_M` of each other are merged, closing the cracks that separate decimation leaves along a shared cut (neck, wrists, waist, ankles); closed parts are never moved. Every vertex group on a gear piece names a bone of the rig, or the build fails (a group no bone names exports as a stray bone). The triangle limit of a player class is `MODEL_PLAYER_TRIANGLES_MAX` (R-27.5); the other triangle rows of `09` §11.3 hold as written, and no vertex budget exists; the build prints and the model standard records the counts. The build writes the faces of the joined mesh sorted by material and then by vertex indices, so a rebuild from the same sources and the same Blender is byte-identical. Four further rules keep a class mesh drawable: (1) an imported prop (a weapon, a shield) has its coincident vertices (within `BUILD_CLEAN_MERGE`) merged and its faces under `BUILD_CLEAN_MIN_AREA` and its repeated faces deleted before and after it is decimated, and the build fails when a mesh still has one or the mesh validator reports a problem (a shield with such faces tears when decimated and cannot be given an outline); (2) the fingers keep their three bones each and their geometry (the hands are decimated apart from the sleeves, so the fingers are not decimated with them): each hand keeps at least `BUILD_FINGER_TRIS_MIN` triangles whose three vertices are bound mainly to its finger bones; only the leaf bones at the chains' tips are folded away, and a finger channel that never leaves its bind pose by more than `BUILD_FINGER_KEY_TOL` is not written; an animation channel that only restates the bind pose is removed from the file; (3) a class mesh carries the `_OUTLINE` point attribute, the direction its outline hull moves along, a vector of length 0 to 1 that the renderer multiplies by `PRES_OUTLINE_WIDTH_M`: the surface normal averaged over `BUILD_OUTLINE_SMOOTH_M`, shortened to `BUILD_OUTLINE_CLEARANCE` of the distance to any other part of the model in its way and until no hull triangle turns more than `acos(BUILD_OUTLINE_MIN_COS)` from its surface triangle, and zero on the eyes and eyebrows (the Warrior and the Archer have a `brow` palette slot, and the Mage's brows are its `hair` slot because it has no hair mesh, so the file shows them), so no outline hull folds over itself or draws over the face; the fold check skips a triangle whose doubled area is under `BUILD_OUTLINE_SLIVER`, because the file's position rounding loses its normal; the renderer moves each vertex along it and draws the hull `OUTLINE_DEPTH_FACTOR` outline widths further from the camera than the surface, so a back face that would poke through thin or concave geometry stays behind the surface in front of it and the outline shows only beyond a silhouette or a crease; a model without the attribute (a boss) moves along the smoothed surface normal with no depth shift, as before; (4) the eyes take their white, iris and pupil from the regions of the source eye texture, as palette slots (`eye_white`, a class slot, `eye`), and no texture ships.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `BUILD_SHARP_DEG` | 35 | deg | R-27.16 |
| `BUILD_SEAM_WELD_M` | 0.004 | m | R-27.16 |
| `BUILD_OUTLINE_SMOOTH_M` | 0.05 | m | R-27.16 |
| `BUILD_OUTLINE_MIN_COS` | 0.5 | cosine | R-27.16 |
| `BUILD_OUTLINE_CLEARANCE` | 0.5 | fraction | R-27.16 |
| `BUILD_FINGER_KEY_TOL` | 0.02 | quaternion component | R-27.16 (about 2.3 degrees) |
| `OUTLINE_DEPTH_FACTOR` | 2 | outline widths | R-27.16 (renderer: `render/scene/character-model`) |
| `BUILD_FINGER_TRIS_MIN` | 400 | triangles | R-27.16 (per hand; the files hold about 580 to 650) |
| `BUILD_OUTLINE_SLIVER` | 0.00004 | m² (twice the area) | R-27.16 |
| `BUILD_CLEAN_MERGE` | 0.0001 | pack units | R-27.16 (an imported prop is about 2 units across before it is scaled) |
| `BUILD_CLEAN_MIN_AREA` | 0.00000001 | pack units² | R-27.16 |

**R-27.17 — Rigged enemy models.** Every non-boss enemy lane has a rigged `.glb`, `public/assets/models/enemies/<objectId>.glb`, built by `tools/models/enemies.py` from the CC0 Quaternius Ultimate Monsters (`23` §8.1, D-553). The file holds two skinned meshes on one skeleton: `lod0` of at most `MODEL_ENEMY_TRIANGLES_MAX` triangles and the coarse `lod1` of at most `MODEL_ENEMY_COARSE_TRIANGLES_MAX`, lighter than `lod0`. The skeleton has at most `MODEL_BONES_ENEMY_MAX` bones, named as R-27.2 and R-27.6 require. The file has at most `MODEL_GLTF_MATERIALS_MAX` flat `slot_<name>` materials and no texture, image or UV set (R-27.5), the six clips of R-27.4 (the model's `strideM` custom property is the metres its `move` clip covers in one cycle, measured when the file is built, R-27.10), a frame as R-27.1 says and at most `MODEL_ENEMY_FILE_BYTES_MAX` bytes. The model is never narrower than its collider (`09` §3.4), and faces +Z: the vertices the `head` bone owns, in the idle pose, have a mean Z of at least `MODEL_ENEMY_FACE_AHEAD_MIN_M` (the eight shipped models measure 0.123 to 0.500 m), and `leg_l` stands on +X and `leg_r` on -X. The loader checks all of it at load (the byte count of the fetched file, the UV sets, the frame and the width against the collider from the baked idle pose, and the rest from the file) and a failure names the file, the field and the rule it breaks (`R-27.17` for the budgets, bytes, UV sets, frame and width); a lane whose file fails to load keeps its recipe (`09` §11.9). A lane draws nothing until its file has loaded or failed. The triangles of each file are stated in `ENEMY_MODEL_FILES` (`render/models/enemy-models`), so the worst case of `13` §7.5 is known before the file loads, and a test compares both.

**R-27.18 — Instanced skinning.** A rigged enemy lane draws as one `InstancedMesh` per level (the near body, its outline hull, the coarse body), never one mesh per enemy (`13` §7.4). At load every clip is sampled at `ENEMY_BAKE_FPS` into one bone-matrix texture (three texels per bone, one row per frame), and the primitives of a level are merged into one geometry with a linear colour per vertex from its palette slot and the four bones and weights of each vertex. The vertex shader skins each vertex from the texture, so the lane costs the same draw calls however many enemies stand on screen, and writes nothing per frame beyond the instance rows the lane already uploads: the matrix, the colour, the four-float pose `(walkPhase, walkAmount, recoil, idlePhase)` and the four-float act `(clip, time, weight, 0)`. Nothing here reads or writes sim state (R-2.12). The outline hull is built from the coarse level with creased normals, pushed out by the outline width and skinned the same way, so the near rows draw the full body and a coarse hull.

**R-27.19 — Driving the enemy clips.** The pose rows the animator writes (`09` §10.10) choose the clips: the base is `idle` mixed into `move` by the walk amount; `move` runs at one cycle per `strideM` metres walked, so feet keep to the ground (R-27.10), and `idle` turns once per clip length. A hit mixes the `hit` clip in by `min(1, recoil / ENEMY_HIT_BLEND_RAMP)`, scrubbed from its first frame as the recoil of R-28.5 fades. The `attack` clip is laid over the base while an attack wind-up of R-30.2 fills, scrubbed by the fill fraction, so the clip's strike lands as the fill reaches 1. A death ghost (R-28.2) of a rigged lane plays the `death` clip over its `DEATH_GHOST_S` instead of flattening, and shrinks away over the last `1 − ENEMY_GHOST_SHRINK_FROM` of its life. The procedural squash, waddle and bob are off for a lane that is drawn from its model; the spawn pop, the hit punch, the lean and the heading stay. The `cast` clip is authored (R-27.4) and not played: no snapshot field marks a cast.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `MODEL_ENEMY_TRIANGLES_MAX` | 1500 | triangles | R-27.17 |
| `MODEL_ENEMY_COARSE_TRIANGLES_MAX` | 500 | triangles | R-27.17 |
| `MODEL_ENEMY_FILE_BYTES_MAX` | 220000 | bytes | R-27.17 |
| `MODEL_ENEMY_FACE_AHEAD_MIN_M` | 0.1 | metres | R-27.17 |
| `ENEMY_BAKE_FPS` | 30 | frames/s | R-27.18 |
| `ENEMY_HIT_BLEND_RAMP` | 0.2 | fraction of the recoil | R-27.19 |
| `ENEMY_GHOST_SHRINK_FROM` | 0.6 | fraction of `DEATH_GHOST_S` | R-27.19 |

**R-27.20 — Player model facing.** The drawn class model's facing is presentation state, computed each drawn frame from the interpolated pose and the cues of R-27.14; the sim's aim (R-14.7) and everything it decides are unchanged. A skill cast whose target is drawn sets the cast yaw to the direction from the cast origin to that target and holds it for the cast's action clip (its length fitted to `ANIM_ACTION_MAX_S`, R-27.14) plus `ANIM_FACE_CAST_HOLD_S`; a newer such cast replaces it. The facing's goal is the cast yaw while that hold runs; else, while the heading speed of R-27.12 exceeds twice `ANIM_IDLE_BELOW_MPS`, the heading; else the current facing (a standing model keeps the way it last faced). The facing moves toward its goal along the shorter arc by `min(1, dt × ANIM_FACE_TURN_PER_S)` of the remaining angle each frame. The first frame after a reset faces the aim; a dead model does not turn; a held frame (R-28.8) does not advance it. A skill cast with no drawn target whose ability fires along the aim (`aimInherit`, R-14.7: a cone, an arc, a line or an area fired along the aim, or a directional shot near it) sets the cast yaw to the drawn aim and holds it the same way; a radial cast with no target leaves the facing alone. While a frame step is a dash or a leap (R-27.13's `ANIM_ROLL_DETECT_MPS`), the facing's goal is that step's direction of travel, ahead of the cast yaw; once the steps slow again the goals above resume. The step after held frames (R-28.8) spans them, so its speed is measured over that span, not one frame; a hit-pause alone never reads as a dash.
_Why: player attacks pick their own targets (R-5.6), so a model fixed to the camera's aim attacked sideways or backwards; the owner's playtest asks the model to face what it attacks and otherwise where it runs._

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `ANIM_FACE_CAST_HOLD_S` | 0.4 | s | R-27.20 |
| `ANIM_FACE_TURN_PER_S` | 20 | 1/s | R-27.20 |

## 28. Grounding and impact

**Status: built.** Presentation only (`09` §15): nothing here reads sim state beyond the published snapshot and events, draws from a sim stream, or changes the hash. Every effect is pooled and capped, and every per-frame path allocates nothing (`AGENTS.md` §4). The `reduceMotion` setting (R-14.11) turns shake and hit pause off; the rest is a picture of state and stays on.

**R-28.1 — Blob shadows.** Every drawn player and enemy row (a boss included) has one soft dark disc on the ground under it, all of them in one instanced draw call with depth writes off. The disc sits `SHADOW_LIFT_M` above the row's ground height, so it neither fights the ground nor the decals (`09` §8.2), and its radius is the model's footprint radius (the mean of its parts' widest reach along X and along Z) × `SHADOW_RADIUS_FRAC`, clamped to `[SHADOW_RADIUS_MIN_M, SHADOW_RADIUS_MAX_M]`, × the row's drawn horizontal scale (so a spawn pop, a hit squash and Puffed Up, R-1.18, scale it). Its opacity is `SHADOW_OPACITY` at the ground and falls linearly to 0 at `SHADOW_FADE_HEIGHT_M` above it, while its radius shrinks by up to `SHADOW_HEIGHT_SHRINK`. An enemy's ground height is its row's; the player's is the height of its last grounded tick (`RenderSnapshot.player.grounded`), so a jump leaves the shadow behind on the ground. At most `SHADOW_INSTANCES_MAX` discs are drawn; a row past it has none.

**R-28.2 — Death ghost.** An `EntityDied` of a drawn non-boss enemy starts a ghost at the row's last drawn position, heading and lane: the enemy's own model, drawn in its lane's pool, that widens to `DEATH_GHOST_WIDEN` × its width while it flattens and then shrinks to nothing over `DEATH_GHOST_S`, flashing white at the start. The ghosts are a fixed pool of `DEATH_GHOST_POOL_MAX`; a death past the cap drops the oldest ghost. A released ghost is fully reset. A ghost is a picture only: it is not an entity, not targetable and not in the snapshot, and it never extends the entity's life (`09` §6.6). A lane drawn from a rigged model plays its `death` clip instead of flattening (R-27.19). A boss keeps the dying model its own actor already draws (`23` §8).

**R-28.3 — Death puff.** Each death also plays a puff of the `death_puff` effect shape (smoke and debris sprites from the Kenney atlas, `22`) at the position, `DEATH_PUFF_S` long, tinted by the `earth` token. It is a system effect of the skill-effect pool (R-25.7) and obeys its caps.

**R-28.4 — Shake cues.** The render sink turns these events into shake impulses (R-4.5); each cue is rate-limited by its own cooldown so a crowd cannot flush the larger impulses out of the ring:

| Cue | Source | Impulse | Cooldown |
|---|---|---|---|
| Player hurt | `DamageDealt` on the player | `SHAKE_HURT_MIN` rising to `SHAKE_HURT_MAX` as the damage rises to `SHAKE_HURT_FULL_AMOUNT` | `SHAKE_HURT_COOLDOWN_S` |
| Heavy hit | `KnockbackApplied` on the player (a boss slam, a charge) | `SHAKE_HEAVY` | `SHAKE_HEAVY_COOLDOWN_S` |
| Crit | `DamageDealt` by the player with `wasCrit` | `SHAKE_CRIT` | `SHAKE_CRIT_COOLDOWN_S` |
| Ultimate | `UltimateUsed` | `SHAKE_ULTIMATE` | none |
| Boss defeated | `BossDefeated` | `SHAKE_BOSS_DEFEAT` | none |

The player's own hits on enemies shake only when critical. Shake is off under `reduceMotion` (R-4.5) and scaled by the `shakeIntensity` setting (R-28.15).

**R-28.5 — Hit recoil.** A hit starts a recoil timer of `RECOIL_S` on the row's entity, separate from the flash timer of `PRES_HIT_FLASH_S` (`09` §10.10). The recoil fraction `f` (1 at the hit, 0 at `RECOIL_S`) is eased by `f² × (3 − 2f)`; the eased value is the `hit` channel of R-27.3, and the model squashes by `PRES_HIT_PUNCH_FRAC × the eased value` (`Y × (1 − p)`, `XZ × (1 + p/2)`). The flash colour stays on its own, shorter timer.

**R-28.6 — Enemy turning.** A non-boss enemy's drawn yaw follows its movement heading through a critically damped spring of time constant `YAW_SMOOTH_S`, its turn rate capped at `YAW_RATE_MAX_DEG_S`. A heading that moves less than `YAW_DEADZONE_DEG` from the one held does not retarget, so a nearly straight walk does not jitter. A row seen for the first time faces its heading at once. A frame with no time step (the first frame) snaps to the held heading.

**R-28.7 — Walk phase.** An enemy's walk phase starts at `2π × hash01(slot + ANIM_SLOTS)`, not 0, so a wave spawned together does not march in step. It is drawn from the slot hash, never from a random stream.

**R-28.8 — Hit pause.** The picture holds still for `HIT_PAUSE_CRIT_KILL_S` when a player critical hit kills an enemy, `HIT_PAUSE_BOSS_HIT_S` on a critical hit on a boss, and `HIT_PAUSE_BOSS_DEFEAT_S` when a boss is defeated. While paused the renderer draws the last frame's instances again, with the animation clock, the interpolation, the effects and the damage numbers held; the camera shake still runs. The sim is never paused and no tick is skipped: the picture catches up when the pause ends. A pause cannot start within `HIT_PAUSE_COOLDOWN_S` of the last one starting, and a longer pending pause replaces a shorter one. Hit pause is off under `reduceMotion`.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `SHADOW_LIFT_M` | 0.03 | m | R-28.1 |
| `SHADOW_RADIUS_FRAC` | 1.3 | × footprint radius | R-28.1 |
| `SHADOW_RADIUS_MIN_M` | 0.25 | m | R-28.1 |
| `SHADOW_RADIUS_MAX_M` | 4.0 | m | R-28.1 |
| `SHADOW_OPACITY` | 0.45 | opacity | R-28.1 |
| `SHADOW_FADE_HEIGHT_M` | 2.4 | m | R-28.1 (above the player's 1.8 m jump) |
| `SHADOW_HEIGHT_SHRINK` | 0.35 | fraction | R-28.1 |
| `SHADOW_INSTANCES_MAX` | 321 | discs | R-28.1 (`POOL_ENEMY_CAPACITY` plus the player's one row) |
| `DEATH_GHOST_POOL_MAX` | 48 | ghosts | R-28.2 |
| `DEATH_GHOST_S` | 0.3 | s | R-28.2 |
| `DEATH_GHOST_WIDEN` | 1.25 | × width | R-28.2 |
| `DEATH_PUFF_S` | 0.38 | s | R-28.3 (within `VFX_IMPACT_MAX_S`) |
| `SHAKE_HURT_MIN` | 0.06 | impulse | R-28.4 |
| `SHAKE_HURT_MAX` | 0.22 | impulse | R-28.4 |
| `SHAKE_HURT_FULL_AMOUNT` | 40 | damage | R-28.4 |
| `SHAKE_HURT_COOLDOWN_S` | 0.1 | s | R-28.4 |
| `SHAKE_HEAVY` | 0.2 | impulse | R-28.4 |
| `SHAKE_HEAVY_COOLDOWN_S` | 0.25 | s | R-28.4 |
| `SHAKE_CRIT` | 0.04 | impulse | R-28.4 |
| `SHAKE_CRIT_COOLDOWN_S` | 0.15 | s | R-28.4 |
| `SHAKE_ULTIMATE` | 0.3 | impulse | R-28.4 |
| `SHAKE_BOSS_DEFEAT` | 0.35 | impulse | R-28.4 |
| `RECOIL_S` | 0.22 | s | R-28.5 |
| `YAW_SMOOTH_S` | 0.08 | s | R-28.6 |
| `YAW_RATE_MAX_DEG_S` | 630 | deg/s | R-28.6 |
| `YAW_DEADZONE_DEG` | 3 | deg | R-28.6 |
| `HIT_PAUSE_CRIT_KILL_S` | 0.06 | s | R-28.8 |
| `HIT_PAUSE_BOSS_HIT_S` | 0.04 | s | R-28.8 |
| `HIT_PAUSE_BOSS_DEFEAT_S` | 0.08 | s | R-28.8 |
| `HIT_PAUSE_COOLDOWN_S` | 0.4 | s | R-28.8 |

**R-28.9 — Level-up.** A `LevelReached` plays the `level_up_burst` effect on the player for `LEVEL_UP_BURST_S`: two rings spreading over the ground, a ring of light shafts rising around the player and sparks lifting off, gold (the `fire` token's accent and primary). It also adds a shake impulse of `SHAKE_LEVEL_UP` (R-28.4's rules: off under `reduceMotion`, scaled by `shakeIntensity`, R-28.15), a field-of-view kick of `CAM_FOV_KICK_LEVEL_DEG` (R-4.9) and a flash of `HUD_LEVEL_FLASH_S` over the HUD's level and XP row (R-28.13). The upgrade overlay waits `LEVEL_UP_BEAT_S` of real time after the sim enters `LEVEL_UP`: the pause rule (R-14.3) is unchanged and the sim stops that tick; only the overlay is held back, so the burst is seen first. The effect is a system effect of the skill pool (R-25.7), in its own set slot; R-25.7's phase lengths bind skill sets and not this one.

**R-28.10 — Dash cue.** The renderer reads a dash from the player's drawn step by the one rule the animation state machine uses (R-27.13: a flat step faster than `ANIM_ROLL_DETECT_MPS`, a teleport-sized step excluded); the snapshot carries no dash state. On the rising edge it plays the `dash_streaks` effect for `DASH_CUE_S` — speed lines fanned out behind the movement heading, a dust ring and a puff — and opens the field of view by `CAM_FOV_KICK_DASH_DEG` (R-4.9). Cues are at least `DASH_CUE_COOLDOWN_S` apart.

**R-28.11 — Ultimate cue.** An `UltimateUsed` adds R-28.4's shake, opens the field of view by `CAM_FOV_KICK_ULT_DEG` (R-4.9) and requests a hit pause of `HIT_PAUSE_ULTIMATE_S` (R-28.8's rules, including `reduceMotion` off), the time-of-impact emphasis.

**R-28.12 — Run-end beat.** After a victory the beat starts when the session reaches `RUN_RESULTS`; after a defeat it starts on the tick the player dies (R-28.14). The renderer runs a beat of `RUN_END_BEAT_VICTORY_S` after a victory and `RUN_END_BEAT_DEFEAT_S` after a defeat (any other outcome counts as a defeat). Over it the presentation clock — the animation, the effects, the models and their death and fall clips — slows from 1 to `RUN_END_TIME_SCALE` over `RUN_END_SLOW_IN_S`, and the camera closes in by `RUN_END_PUSH_IN_M`, eased over the beat; after a victory the pivot also moves `RUN_END_BOSS_BLEND` of the way to the last boss position seen. The camera springs and the shake keep real time. The player's death clip (R-27.13) plays through it on a defeat. At the end of the beat the player's centre is within `RUN_END_FRAME_BOUND` of the frame's centre, and the eye sees the player's feet (`RUN_END_LOW_POINT_M` above the ground) over any solid between them: the push-in is walked back along its ray in steps of `RUN_END_LOS_STEP_M`, blended in by the push-in's progress, until a segment from the eye to that point crosses no collider. After a victory the pivot moves no more than `RUN_END_FOCUS_MAX_M` toward the fallen boss, so the player stays in the middle of the frame however far the boss lay. The results overlay is held back until the beat ends and then opens (after a defeat the beat began at the death, so the hold is only what is left of it, usually none: R-28.14); the sim's phase, its timing and the `RunResult` it freezes are untouched. Under `reduceMotion` the clock is not slowed and the camera does not move (R-4.12); the hold stays, so the last frame is still seen before the overlay.

**R-28.13 — HUD reactions.** Presentation only; each reads one field of the HUD's reaction view-model (`08` §6.7):
- *Hurt vignette:* each hit the player takes (not an evaded one) flashes a red screen edge for `HUD_HURT_FLASH_S`; its strength runs from `HUD_HURT_MIN_STRENGTH` to 1 as the hit rises from 0 to `HUD_HURT_FULL_FRACTION` of maximum health.
- *Low-health pulse:* while the player is alive and at or below `HUD_LOW_HEALTH_FRACTION` of maximum health, the screen edge pulses once per `HUD_LOW_HEALTH_PULSE_S`.
- *Level flash:* a `LevelReached` flashes the level and XP row for `HUD_LEVEL_FLASH_S` (R-28.9).
- *Threat arrows:* a living boss or elite that is at least `THREAT_ARROW_MIN_DIST_M` away, or more than `THREAT_ARROW_OFFSCREEN_DEG` off the camera's heading, gets an arrow on the screen's rim at its bearing; at most `THREAT_ARROW_MAX` (the nearest) show. Bearings are published in steps of `THREAT_ARROW_QUANTUM_DEG` and at most every `THREAT_ARROW_PUBLISH_S`, so the UI is not driven per frame.
- *Narrow viewport:* below `HUD_NARROW_PX` of viewport width the dock fits the window (its 620 px floor is dropped) and its two columns stack.
Under `reduceMotion` the vignette fades without flashing, the low-health edge is still, the level flash is off and the arrows stay.

**R-28.14 — Run-end readability.** *When it starts:* a defeat's beat starts on the tick the player's `EntityDied` arrives, not at `RUN_RESULTS`: R-7.8 puts the session's move to `RUN_RESULTS` `PLAYER_DEATH_LOCKOUT_S` after the death, and a beat that waited for it began that long after the player fell. The renderer starts it on the player's death event; the session reaching `RUN_RESULTS` then finds it running (a second start is ignored) and the results hold waits only for the rest of `RUN_END_BEAT_DEFEAT_S`, none when it has passed. A victory's beat still starts at `RUN_RESULTS`. *What is seen:* over the beat the camera's pitch rises to `RUN_END_PITCH_RAD` (never lower than the eye already looks), blended by the push-in's progress, so the eye looks down over the crowd (after a victory that frames a fallen boss (R-28.12) it does not rise: the pivot's shift along the ground and R-28.12's frame bound need a level look); and every crowd member (a non-boss enemy, R-4.10) within `RUN_END_CLEAR_OUTER_M` of the player is shrunk about its own origin, and its blob shadow (R-28.1), its status sprites (R-30.7) and its telegraph decal (R-30) with it by the same factor (a sprite is not drawn for a body shrunk to nothing; a decal's reach never reaches zero), and a hit's damage number is placed at the shrunk body's head (the same share of its height); one-shot hit effects already placed (a crit burst, an impact, a hit mark) and numbers already in flight report a hit that happened, are not attached to a body and end within the beat, so they stay at their place, by the push-in's progress × `(1 − t)`, `t` running from 0 at `RUN_END_CLEAR_INNER_M` to 1 at the outer distance. At the end of the beat nothing stands between the eye and the fallen player inside the inner distance, and the ring's edge eases out. Both are presentation only: the shrink acts on the bridge's drawn rows, which are rebuilt every drawn frame; the table of factors the attachments read is emptied at the start of every clearing, so it holds this frame's factors only and a body that has left the ring is whole again for everything drawn for it. The sim and its hash are untouched, a held frame (R-28.8) does not shrink them twice, and the next run's rows are whole. Under `reduceMotion` the push-in is off (R-4.12) and so are the rise and the clearing.


| Constant | Value | Unit | Rule |
|---|---|---|---|
| `LEVEL_UP_BURST_S` | 0.7 | s | R-28.9 |
| `SHAKE_LEVEL_UP` | 0.1 | impulse | R-28.9 |
| `LEVEL_UP_BEAT_S` | 0.35 | s | R-28.9 |
| `DASH_CUE_S` | 0.25 | s | R-28.10 |
| `DASH_CUE_COOLDOWN_S` | 0.2 | s | R-28.10 |
| `HIT_PAUSE_ULTIMATE_S` | 0.07 | s | R-28.11 |
| `RUN_END_BEAT_VICTORY_S` | 0.5 | s | R-28.12 |
| `RUN_END_BEAT_DEFEAT_S` | 0.6 | s | R-28.12 |
| `RUN_END_TIME_SCALE` | 0.35 | × | R-28.12 |
| `RUN_END_SLOW_IN_S` | 0.12 | s | R-28.12 |
| `RUN_END_PUSH_IN_M` | 1.6 | m | R-28.12 |
| `RUN_END_BOSS_BLEND` | 0.5 | fraction | R-28.12 |
| `RUN_END_FOCUS_MAX_M` | 2 | m | R-28.12 |
| `RUN_END_FRAME_BOUND` | 0.5 | normalised offset | R-28.12 |
| `RUN_END_LOW_POINT_M` | 0.4 | m | R-28.12 |
| `RUN_END_LOS_STEP_M` | 0.25 | m | R-28.12 |
| `RUN_END_PITCH_RAD` | 1.0472 (60°) | rad | R-28.14 |
| `RUN_END_CLEAR_INNER_M` | 1.9 | m | R-28.14 |
| `RUN_END_CLEAR_OUTER_M` | 2.8 | m | R-28.14 |
| `HUD_HURT_FLASH_S` | 0.45 | s | R-28.13 |
| `HUD_HURT_MIN_STRENGTH` | 0.35 | 0..1 | R-28.13 |
| `HUD_HURT_FULL_FRACTION` | 0.25 | fraction of max health | R-28.13 |
| `HUD_LOW_HEALTH_FRACTION` | 0.3 | fraction of max health | R-28.13 |
| `HUD_LOW_HEALTH_PULSE_S` | 1.2 | s | R-28.13 |
| `HUD_LEVEL_FLASH_S` | 0.6 | s | R-28.13 |
| `THREAT_ARROW_MIN_DIST_M` | 24 | m | R-28.13 |
| `THREAT_ARROW_OFFSCREEN_DEG` | 50 | deg | R-28.13 |
| `THREAT_ARROW_MAX` | 3 | arrows | R-28.13 |
| `THREAT_ARROW_QUANTUM_DEG` | 4 | deg | R-28.13 |
| `THREAT_ARROW_PUBLISH_S` | 0.066 | s | R-28.13 |
| `HUD_NARROW_PX` | 670 | px | R-28.13 |

**R-28.15 — Shake intensity setting.** The player setting `shakeIntensity` is one of `SHAKE_INTENSITY_CHOICES` (0 off, 0.5 low, 1 normal), default `SHAKE_INTENSITY_DEFAULT`, saved with the other settings (`12` §5.2 A5) and applied at once. Every shake request (R-4.5, R-28.4, R-28.9, R-28.11) is multiplied by it before it enters the ring, so the budget (`SHAKE_IMPULSE_CAP`, `SHAKE_MAX_AMPLITUDE_M`, `SHAKE_MAX_YAW_RAD`) is unchanged and no setting raises a cap; at 0 nothing is stored and the camera offset is exactly zero. Reduced motion (R-14.11) turns shake off whatever this says. It replaces the old on/off `screenShake` setting, whose one persisted bit was `reduceMotion` (`08` §11.1); a saved `reduceMotion` now means reduced motion only, except that a record with no `shakeIntensity` and `reduceMotion` true (the old shake-off) loads with shake 0 (`12` §5.2 A5). A value outside `[0, 1]` is clamped, and a value inside it but not a choice is snapped to the nearest choice, a value midway between two choices going to the larger. Render only.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `SHAKE_INTENSITY_DEFAULT` | 1 | × impulse | R-28.15 |
| `SHAKE_INTENSITY_CHOICES` | 0, 0.5, 1 | × impulse | R-28.15 |

**R-28.16 — Minimap.** Presentation only (`08` §6.10). The HUD's minimap is a round face centred on the player and turned with the camera: the way the camera looks is up and its right is right, so it agrees with camera-relative movement. Positions on the face are in percent of its width from its top-left corner, so the centre is 50 and the rim 50 away from it; the rim stands for `MINIMAP_RANGE_M` of ground. It shows:
- a pin per enemy (every non-elite, non-boss enemy mesh kind), elite and boss, at its ground position relative to the player; and the live portal (R-1.9) as the objective pin;
- the walls of the region the HUD names (`RegionDef.bounds` of the projection's `regionNameKey`) as a polygon, and none while it names no known region;
- the player's arrow at the centre, turned to the player's facing, and a north mark (world `+z`) riding the rim.

An enemy or elite farther than `MINIMAP_RIM_PCT` from the centre is not drawn; a boss or the portal farther than that is held at that distance on its bearing. At most `MINIMAP_ENEMY_PINS_MAX` enemy pins are drawn, the nearest, and at most `MINIMAP_MARK_PINS_MAX` marks (bosses first, then the portal, then elites by distance). Pins draw enemies first and the boss last, so the boss is on top. Positions are published in steps of `MINIMAP_QUANTUM_PCT` of the face and angles in steps of `MINIMAP_ANGLE_QUANTUM_DEG`, at most once per `MINIMAP_PUBLISH_S` of real time, and a publish whose snapped picture equals the last one makes no new view-model (`08` §6.1: the UI re-renders only on change). The minimap reads the render snapshot and the camera; it writes nothing back and the sim is untouched.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `MINIMAP_RANGE_M` | 36 | m | R-28.16 |
| `MINIMAP_RIM_PCT` | 46 | % of face width, from the centre | R-28.16 |
| `MINIMAP_ENEMY_PINS_MAX` | 40 | pins | R-28.16 |
| `MINIMAP_MARK_PINS_MAX` | 8 | pins | R-28.16 |
| `MINIMAP_QUANTUM_PCT` | 2 | % of face width | R-28.16 |
| `MINIMAP_ANGLE_QUANTUM_DEG` | 3 | deg | R-28.16 |
| `MINIMAP_PUBLISH_S` | 0.1 | s | R-28.16 |

## 29. Output pipeline and lighting grade

**Status: built.** Presentation only (`09` §10.9, §10.9b): nothing here reads sim state, draws from a sim stream or changes the hash. The picture is tone mapped in every run; the post chain adds glow and a vignette on the High plan (`13` §9.2). `D-533` records the choices and sources.

**R-29.1 — Pipeline order.** With post on, a frame is: the scene into a multisampled half-float target of `POST_MSAA_SAMPLES` samples (copied into the composer's own half-float buffer once resolved), then bloom (R-29.2), then one output pass that applies the vignette (R-29.3), then the renderer's tone mapping (`NeutralToneMapping`, exposure R-29.6) and the sRGB transfer, onto the canvas. Everything before the output pass is linear HDR; a value above 1 is legal and is what drives the bloom. The damage numbers (R-24) and nothing else are drawn after the output pass, straight onto the canvas, so they are neither tone mapped, bloomed nor vignetted. With post off the scene draws straight to the canvas with the same tone mapping and sRGB output, numbers included in the same pass. The pass chain allocates nothing per frame and frees every target on dispose; a resize resizes every target.

**R-29.2 — Bloom.** Thresholded, at half resolution (the bloom pass's own bright-pass target), added to the HDR frame before tone mapping. A pixel whose brightest channel is under `BLOOM_THRESHOLD` adds nothing (a saturated fire or lightning colour clips on one channel long before its luminance is high), so the toon-lit world (whose lit values stay under it, R-29.5) does not glow; effects, emissive slots and loot beams (R-29.4) do. Strength `BLOOM_STRENGTH`, radius `BLOOM_RADIUS`.

**R-29.3 — Vignette.** The output pass multiplies the linear colour by `1 − VIGNETTE_STRENGTH × smoothstep(VIGNETTE_INNER, 1, d)`, `d` being the distance from the screen centre as a share of the half-diagonal.

**R-29.4 — HDR effects.** The skill-effect shader (`22` §4) converts its instance colour from sRGB to linear; its opacity and blend are unchanged. The effect's bodies (a ring, a crescent, a flame's body, a ribbon, a solid part, a glow's halo) are not scaled: they keep the colour they had on the LDR path and stay under `BLOOM_THRESHOLD`. Only the hot cores pass 1: the centre of a glow, a ribbon's centre line and a flame's core, which is `FX_CORE_GAIN` × its colour, and a flame's core is mixed `FX_CORE_WHITE` of the way to white (a small hot core, not a pale body). So bloom comes from cores and sparks, never from a ground ring or decal as a whole, and the hue of an effect survives tone mapping. A material's `glow` slot (`09` §10.13) adds `glow × its colour` as emissive light, and an emissive slot of a loaded character model (`23` §8) adds its emissive colour scaled by `EMISSIVE_GAIN`. Loot beams, rings and sparkles are additive at their own opacity, so they are scaled by `LOOT_LIGHT_GAIN` to pass 1 after it. The hit flash keeps its own gain (`09` §10.10).

**R-29.5 — Lighting grade.** The key light has intensity `KEY_INTENSITY`, the hemisphere light `HEMISPHERE_INTENSITY` with the sky colour `AMBIENT_SKY_HEX` (a cooler ambient than the horizon token) over `grass_dark`. The toon ramp's three texels are `TOON_RAMP_SHADOW`, `TOON_RAMP_MID` and `TOON_RAMP_LIT`; the rim term has strength `RIM_STRENGTH`. The fully lit value of a mid-tone albedo stays under `BLOOM_THRESHOLD`.

**R-29.6 — Map look.** A map's `worldLighting` is read in full: `sunDir` points the key light (the light travels along it), `fogNearM` and `fogFarM` set the fog range, `exposure` sets the renderer's tone-mapping exposure. A map without `worldLighting` (Verdant Wilds) uses `KEY_DIR_DEFAULT`, the fog range `FOG_NEAR_FRAC` and `FOG_FAR_FRAC` of the render distance (`13` §7.5) and exposure `EXPOSURE_DEFAULT`. Changing region onto another map applies its look at once. A map's ambient colour is lifted (hue kept) until its linear luminance reaches `AMBIENT_LUMA_FLOOR` (R-29.11).

**R-29.7 — Quality switch.** Post is on when the context is WebGL2 and not software-rendered (the High plan, `13` §9.2) and off otherwise (the Low plan). The query `?post=on` or `?post=off` overrides the choice (a test and capture aid, never a settings screen). With post off the main canvas keeps its own multisampling (as before, off on a software rasteriser); with post on the target carries it and the canvas has none.

**R-29.8 — Damage-number atlas.** Cells are `NUMBER_ATLAS_CELL_PX` square, drawn in the HUD's Silkscreen Bold, with the R-24.2 outlines scaled by the cell size over 64 px. The atlas is drawn once at mount and once more when the font has loaded; a failed load leaves the fallback face.

**R-29.9 — Effect legibility.** A staged effect (a fire, a frost and a lightning effect, a loot beam) drawn through the post chain keeps what it looked like on the pre-change renderer, measured on the pixels the effect made clearly brighter: the mean hue stays within `FX_HUE_SHIFT_MAX_DEG` of the pre-change value, the mean saturation keeps `FX_SAT_RETAIN_MIN` of it, and no more than `FX_WHITE_MAX_FRAC` of those pixels are near white (every channel at or above 215 of 255). The player standing inside the effect keeps `FX_PLAYER_CONTRAST_RETAIN_MIN` of the luma standard deviation of its own region. Ashen Highlands keeps `GRADE_ASHEN_LUMA_RETAIN_MIN` of its pre-change mean frame luma. The browser spec `@P29-glow` holds these, with the pre-change numbers it compares against written beside them.

**R-29.10 — Shadow blend.** With the post chain on, a blob shadow (R-28.1) blends in linear light, where the same alpha reads lighter than in the sRGB framebuffer; its alpha is re-weighted to `1 − (1 − a)^SHADOW_BLEND_EXP`, so the disc reads as dark as before. With post off nothing changes.

**R-29.11 — Ambient floor.** A map's `ambientColorHex` is scaled up, hue kept, until its linear luminance (0.2126 R + 0.7152 G + 0.0722 B) is `AMBIENT_LUMA_FLOOR`, when it is below it. The grade (R-29.5) lowered the hemisphere intensity, and a dark rust ambient (Ashen Highlands) would otherwise lose the readability it had.

**R-29.12 — Constants pinned.** Every constant of the table below is held equal to the code by `tests/unit/render/scene/post-rules.test.ts` (and the R-29.9 limits by the pixel spec's `glow-limits`), so a value cannot move on one side only. A constant added to the table is added to that test.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `POST_MSAA_SAMPLES` | 4 | samples | R-29.1 |
| `BLOOM_THRESHOLD` | 1.5 | brightest channel, linear | R-29.2 |
| `BLOOM_STRENGTH` | 0.25 | × | R-29.2 |
| `BLOOM_RADIUS` | 0.0 | factor | R-29.2 |
| `VIGNETTE_STRENGTH` | 0.3 | fraction at the corner | R-29.3 |
| `VIGNETTE_INNER` | 0.5 | share of half-diagonal | R-29.3 |
| `FX_CORE_GAIN` | 2.0 | × | R-29.4 |
| `FX_CORE_WHITE` | 0.2 | share toward white | R-29.4 |
| `EMISSIVE_GAIN` | 2.0 | × | R-29.4 |
| `LOOT_LIGHT_GAIN` | 3.0 | × | R-29.4 |
| `KEY_INTENSITY` | 2.4 | light units | R-29.5 |
| `HEMISPHERE_INTENSITY` | 1.0 | light units | R-29.5 |
| `AMBIENT_SKY_HEX` | `#a9c2ee` | colour | R-29.5 |
| `TOON_RAMP_SHADOW` / `_MID` / `_LIT` | 0.3 / 0.65 / 1.0 | × | R-29.5 |
| `RIM_STRENGTH` | 0.35 | × | R-29.5 |
| `KEY_DIR_DEFAULT` | (−30, −60, −20) | direction | R-29.6 |
| `FOG_NEAR_FRAC` / `FOG_FAR_FRAC` | 0.6 / 1.05 | × render distance | R-29.6 |
| `EXPOSURE_DEFAULT` | 1.0 | × | R-29.6 |
| `NUMBER_ATLAS_CELL_PX` | 128 | px | R-29.8 |
| `FX_HUE_SHIFT_MAX_DEG` | 25 | deg | R-29.9 |
| `FX_SAT_RETAIN_MIN` | 0.8 | share | R-29.9 |
| `FX_WHITE_MAX_FRAC` | 0.05 | share (0.15 for a loot beam, which was 13.5 % before the change) | R-29.9 |
| `FX_PLAYER_CONTRAST_RETAIN_MIN` | 0.6 | share | R-29.9 |
| `GRADE_ASHEN_LUMA_RETAIN_MIN` | 0.85 | share | R-29.9 |
| `SHADOW_BLEND_EXP` | 2.2 | exponent | R-29.10 |
| `AMBIENT_LUMA_FLOOR` | 0.4 | linear luminance | R-29.11 |

**R-29.13 — Finite output.** Every value a shader writes into the HDR target is finite. GLSL leaves `pow(x, y)` undefined for `x < 0` and a GPU returns NaN, so every `pow()` base in the skill-effect shader is clamped at 0 where it is computed; a value that can leave its range only by a rounding hair (`sin(PI × 1)` with a float `PI` past π) or by a multisampled pixel shaded outside its primitive (`vUv` outside [0, 1]) is clamped the same way. One NaN pixel blurred by the bloom (R-29.2) covers the frame. As a backstop the bloom's bright pass reads a NaN or infinite texel as black, so a shader that breaks this rule costs its own pixels, never the frame. With post off a NaN stays on its own pixels. Every `normalize()` and `atan()` in that shader is guarded against a zero vector in the same way. The bright-pass test reads a texel's exponent bits, not `isnan`/`isinf`, which GLSL ES 3.00 lets fold to false. Held by `tests/unit/render/effects/material-finite.test.ts` and the bright-pass case of `tests/unit/render/scene/post.test.ts`. The browser spec `@black-flicker` is GPU-only evidence, not a guard: SwiftShader passes it with or without the clamps.

**R-29.14 — Bloom setting.** The player setting `bloom` (default `BLOOM_SETTING_DEFAULT`: on) is saved with the other settings (`12` §5.2 A5) and applied at once. Off, the bloom pass (R-29.2) is skipped: the vignette, tone mapping and everything else of R-29.1 are unchanged, so the frame differs only by the glow. It does nothing with post off (R-29.7), where there is no bloom; the control says so. Render only.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `BLOOM_SETTING_DEFAULT` | true | on / off | R-29.14 |

## 30. Attack telegraphs and status looks

**Status: built.** Presentation only (`09` §8, §15): nothing here reads sim state beyond the published snapshot and events, draws from a sim stream, or changes the hash. Every effect is pooled and capped, and every per-frame path allocates nothing (`AGENTS.md` §4). Telegraph colours are named tokens in `render/world/telegraph-config`; status sprite colours are palette tokens (`09` §10.8) named by `render/effects/status-looks`.

**R-30.1 — Attack rows.** The publisher adds one row per attack in its wind-up to `RenderSnapshot.attackRows` (`ATTACK_ROW`, `core/contracts`), with the key of its registry entry in `attackKeys`: a boss's phase transition (key `boss_phase_transition`) or its move's wind-up (the move id; a move that raises a `slamZone` hazard publishes a row with no reach, because its ground row draws the shape and this one drives the tell), then every enemy wind-up within `TELEGRAPH_ENEMY_RANGE_M` of the player (key: the enemy record's `telegraphStyle`), in ascending slot order (R-2.11), at most `TELEGRAPH_ATTACK_ROWS_MAX` rows. The ground rows of `telegraphs` carry a key in `telegraphKeys` (`slam_zone`, `starfall`). The reach is the attack's own: an enemy's `R-11.2` attack range, an explosive's `R-11.10` detonation radius, a boss move's `reachM`, `arcCosHalf` and `widthM` (`content/bosses/moves`), a summon's `spread`. A value of 0 reads as the registry default (R-30.3). The rows are a read-only projection: no sim state, no hash input, and the determinism fixtures are unchanged.

**R-30.2 — Fill and timing.** A telegraph's fill fraction is `(tick + alpha − startTick) / (endTick − startTick)` clamped to `[0, 1]`, from the row's ticks and never a clock (`09` §8.1). It sweeps from the attack's origin outward (a circle, a ring and a cone radially, a line along its length), with a bright leading edge. The rim pulses with period `TELEGRAPH_PULSE_PERIOD_TICKS` and depth `TELEGRAPH_PULSE_DEPTH`, and flashes for `TELEGRAPH_START_FLASH_TICKS` when it appears. When a row ends with the fill at 1 the attack has landed: the decal plays an eruption burst for `TELEGRAPH_BURST_TICKS`. When a row ends early (a stagger or a death) the decal fades over `TELEGRAPH_CANCEL_FADE_TICKS` with no burst.

**R-30.3 — Shapes and the registry.** There are four shapes: circle, cone, line and ring. The registry `TELEGRAPH_STYLES` (`render/world/telegraph-registry`) holds one entry per key: its shape, its severity, and the defaults for a size the row leaves 0. Adding an attack is one entry; no code branches on a key or a content kind outside the registry. Every `telegraphStyle` in the enemy records, every move id of every boss phase and every key of R-30.1 has an entry (a test walks the content). A cone's half angle is `acos(arcCosHalf)`; a line's `SHAPE` is its width. An enemy's melee reach is a range test around the attacker (R-11.9), so `tlg_melee_arc` draws the sector the enemy faces, `TELEGRAPH_MELEE_ARC_HALF_DEG` either side of the bearing to the player. `tlg_ranged_aim` is a line of `TELEGRAPH_AIM_WIDTH_M` along the aim for the enemy's attack range. A ring's inner radius is `TELEGRAPH_RING_INNER_FRAC` of its outer. A phase transition draws a ring of radius `TELEGRAPH_TRANSITION_RADIUS_M`.

**R-30.4 — Severity colours.** Three tokens: `ordinary` (an enemy's attack, `TELEGRAPH_COLOUR_ORDINARY`), `heavy` (a boss's attack, `TELEGRAPH_COLOUR_HEAVY`, the `warning` token's hue) and `unavoidable` (an attack that lands wherever it was placed and is escaped only by leaving it: Star Fall, a slam zone, a detonation, a phase transition, `TELEGRAPH_COLOUR_UNAVOIDABLE`). All three stay in the warning band (`09` §10.3). The fill's opacity is `TELEGRAPH_FILL_ALPHA` and the rim's `TELEGRAPH_RIM_ALPHA`, bounded so a telegraph never covers the scene (`13` §7.3).

**R-30.5 — Pool.** One pool of `TELEGRAPH_DECAL_CAP` decals backs all shapes, drawn in one instanced mesh per shape, above the ground and the blob shadows (R-28.1) and below the actors, with depth writes off. *Amendment (`DECISIONS.md` D-554):* a telegraph is never hidden by low ground cover: the decoration of R-27.8 that has no outline (grass tufts, flowers, ashen stones) is drawn with its own material copy that writes no depth, after the opaque actors, so a decal draws over it. Bushes, logs, stumps and every other volumetric decoration keep the shared materials with normal depth writes and the default draw order, resolve their own faces by depth, and hide the part of a decal behind them like a rock, a tree or an actor. A row is matched to its decal by its key and the tick it started; a new row at the cap takes the oldest decal. Decals never allocate after construction.

**R-30.6 — Attacker tell.** While an attacker winds up, its colour is multiplied toward `TELL_TINT_MULT` by the fill fraction squared, so the body brightens and reddens as the hit nears. It is a per-frame multiplier on the drawn instance (a rigged boss model gets the emissive `TELL_EMISSIVE` at the same strength) and is dropped when the row ends.

**R-30.7 — Status looks.** Each status of R-8.3 has a look in `STATUS_LOOKS`: a colour multiplier (`tint`), a pulse amount, an atlas sprite cell, a sprite colour and size, and a priority. A `StatusApplied` sets the status's bit on the target and a `StatusExpired` clears it. The enemy's drawn colour is multiplied by the mean of the multipliers of its statuses, except that Freeze overrides the others, so a frozen enemy reads as one flat icy colour. Each affected entity within `STATUS_FX_RANGE_M` of the player draws a sprite for each of its `STATUS_FX_PER_ENTITY_MAX` highest-priority statuses, up to `STATUS_FX_LIVE_MAX` sprites in all, the player's first and then in snapshot order. The sprites loop on the render clock. A slot whose entity handle changes starts with no status. *Amendment (`DECISIONS.md` D-609):* a frozen enemy also holds its pose: its walk and idle phases stop until the Freeze ends (presentation only; `R-8.3` already stops its movement). The Slow sprite is a pale ring laid flat at the feet, so it does not read as Freeze.

**R-30.8 — Stun look.** While the player is stunned (R-8.9: the `Player` row's stun count is above 0) the snapshot's `player.stunned` is true, and the render and the HUD show it three ways. The player's body colour is multiplied toward `STUN_TINT_MULT`; a sprite of size `STUN_ICON_SIZE_M` hangs above the head; and the HUD's dash row shows a bar that drains from full to empty over the stun (the UI projection's `stun.left` of `stun.max`, in seconds). The tint pulses with period `STUN_PULSE_PERIOD_TICKS`, a function of the sim tick and never a clock. Under `reduceMotion` the period is 0: the tint is steady, the icon neither turns nor flickers, and nothing shakes the camera; the stun itself is unchanged (R-14.11). The look is the `Stun` entry of `STATUS_LOOKS` (R-30.7: tint, sprite, size, height and priority; a stun is R-8.9's state, not an R-8.3 status, so it has no tracker bit). The tick `player.stunned` turns true plays the `player_stun` cue (R-31.14) once, on the `sfx` bus, read off the drawn snapshot by the run's audio sink and never emitted by the sim; it is silent while paused. The icon and the bar carry the state without the tint, so colour is never its only cue. All of it is a read-only projection: no sim state, no hash input, and the determinism fixtures do not move for it.

**R-30.9 — Status moments.** A `StatusApplied` for a status the target did not already carry plays a burst of `STATUS_BURST_S` at its feet: a fire puff (Burn), a green splash (Poison), an ice crack (Freeze), a spark (Shock) and a frost ring (Slow). Vulnerability has none. A refresh or a further stack plays nothing. Only a target within `STATUS_FX_RANGE_M` of the player plays one. The bursts are effects of the `R-25.4` pool and share one set slot, so `VFX_INSTANCES_PER_SET_MAX` bounds how many are live. Presentation only.

**R-30.10 — Status layers.** Over its tint and sprite, a status among an entity's `STATUS_FX_PER_ENTITY_MAX` highest-priority ones draws looping parts: Burn flipbook flames (R-32.1) and rising embers over a ground ring; Poison a ring, a flipbook cloud, two dark rising bubbles and a falling drip; Freeze an ice shell with crystals at its foot; Shock a short forked arc to the nearest other shocked body within `SHOCK_ARC_RANGE_M` (R-8.3). The parts are drawn by the meshes of R-25.9, except the shell, which is one instanced mesh of its own (one draw call, front faces only, no texture); a shell counts as one part. Sprites and parts together never exceed `STATUS_FX_LIVE_MAX`: the sprites are laid first, the parts fill what is left, one status's parts all or none (an arc and its fork are two). Only bodies within `STATUS_FX_RANGE_M` of the player draw them, the player first, then the near ones. Under reduced motion (R-25.6) no part moves or flickers, and the status sprites and the tint's flicker of R-30.7 stand still too. On a CPU rasteriser the parts are not drawn; the `fx` query value (`low`, `high`) forces either way. Presentation only.

**R-30.11 — Status layer moments.** A `StatusExpired` of Freeze on a body that was frozen plays an ice shatter of `STATUS_SHATTER_S`. A `DamageDealt` with no ability, of Poison's element (R-8.5), on a poisoned body plays a puff of `STATUS_TICK_PUFF_S`. Only a body within `STATUS_FX_RANGE_M` of the player plays one. Both are effects of the `R-25.4` pool in one set slot of their own, so `VFX_INSTANCES_PER_SET_MAX` bounds how many are live.

### Constants (section 30)

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `TELEGRAPH_ATTACK_ROWS_MAX` | 32 | rows | R-30.1 |
| `TELEGRAPH_ENEMY_RANGE_M` | 16 | m | R-30.1 |
| `TELEGRAPH_DECAL_CAP` | 64 | decals | R-30.5 |
| `TELEGRAPH_PULSE_PERIOD_TICKS` | 24 | ticks | R-30.2 |
| `TELEGRAPH_PULSE_DEPTH` | 0.35 | fraction | R-30.2 |
| `TELEGRAPH_START_FLASH_TICKS` | 8 | ticks | R-30.2 |
| `TELEGRAPH_BURST_TICKS` | 14 | ticks | R-30.2 |
| `TELEGRAPH_CANCEL_FADE_TICKS` | 6 | ticks | R-30.2 |
| `TELEGRAPH_MELEE_ARC_HALF_DEG` | 70 | deg | R-30.3 |
| `TELEGRAPH_AIM_WIDTH_M` | 0.6 | m | R-30.3 |
| `TELEGRAPH_RING_INNER_FRAC` | 0.72 | × outer radius | R-30.3 |
| `TELEGRAPH_TRANSITION_RADIUS_M` | 8 | m | R-30.3 |
| `TELEGRAPH_COLOUR_ORDINARY` | `#ffb03a` | sRGB | R-30.4 |
| `TELEGRAPH_COLOUR_HEAVY` | `#ff4a2e` | sRGB | R-30.4 |
| `TELEGRAPH_COLOUR_UNAVOIDABLE` | `#ff2d78` | sRGB | R-30.4 |
| `TELEGRAPH_FILL_ALPHA` | 0.55 | opacity | R-30.4 |
| `TELEGRAPH_RIM_ALPHA` | 0.95 | opacity | R-30.4 |
| `TELL_TINT_MULT` | (2.4, 0.5, 0.4) | × colour at full | R-30.6 |
| `TELL_EMISSIVE` | `#ff4a2e` | sRGB | R-30.6 |
| `STATUS_FX_LIVE_MAX` | 96 | sprites | R-30.7 |
| `STATUS_FX_RANGE_M` | 24 | m | R-30.7 |
| `STATUS_FX_PER_ENTITY_MAX` | 2 | sprites | R-30.7 |
| `STATUS_BURST_S` | 0.30 | s | R-30.9 |
| `STATUS_SHATTER_S` | 0.35 | s | R-30.11 |
| `STATUS_TICK_PUFF_S` | 0.25 | s | R-30.11 |
| `STUN_TINT_MULT` | (0.60, 0.60, 1.00) | × colour while stunned | R-30.8 |
| `STUN_ICON_SIZE_M` | 0.70 | m, sprite above the head | R-30.8 |
| `STUN_PULSE_PERIOD_TICKS` | 20 | ticks; 0 (steady) under `reduceMotion` | R-30.8 |

## 31. Audio

**Status: built.** Presentation only (`09` §9): nothing here reads sim state beyond the published events and snapshot, draws from a sim stream, reads a clock inside the deterministic core, or changes the hash. Every number below is a presentation tunable, chosen by proxy for a mix nobody has yet listened to; an owner playtest is the first real test of all of them. The sounds are CC0 files from four Kenney packs (`DECISIONS.md` D-540) and, for the attack cues, sounds rendered in code (R-31.17, D-580). Looping music is not built: the music bus carries stingers only.

**R-31.1 — Silent without audio.** The mixer is created on the first user gesture (browsers keep an `AudioContext` suspended until then) and resumed on later gestures after an interruption. A play before the unlock, with no `AudioContext`, or for an unknown cue is dropped and counted, never queued. The game plays the same, silently, in every one of those cases.

**R-31.2 — Volume scaling and settings.** Four settings are saved and applied at once: `masterVolume`, `musicVolume` and `sfxVolume`, each a slider position in `[0, 1]`, and `audioMuted`. A position maps to a gain in decibels, not linearly: `gain = 10^(−(1 − p) × AUDIO_RANGE_DB / 20)` for `p` above `AUDIO_SLIDER_FLOOR`, and 0 at or below it (or for a non-finite `p`), so a full slider is 0 dB and equal steps are equal loudness steps. A gain change ramps over `AUDIO_PARAM_RAMP_S`. The mute sets the master gain to 0 and leaves the sliders where they are.

**R-31.3 — Buses.** Three buses feed the master gain: `sfx` (the SFX slider), `ui` (the SFX slider times `AUDIO_UI_BUS_GAIN`) and `music` (the music slider times `AUDIO_MUSIC_BUS_GAIN`). A fresh profile starts the sliders at `AUDIO_DEFAULT_MASTER`, `AUDIO_DEFAULT_MUSIC` and `AUDIO_DEFAULT_SFX`.

**R-31.4 — Limiter.** The master gain feeds a compressor set as a limiter (`AUDIO_LIMITER_THRESHOLD_DB`, `AUDIO_LIMITER_KNEE_DB`, `AUDIO_LIMITER_RATIO`, `AUDIO_LIMITER_ATTACK_S`, `AUDIO_LIMITER_RELEASE_S`), so a crowd of simultaneous voices cannot clip the output.

**R-31.5 — Voice caps and eviction.** A bus sounds at most `AUDIO_VOICES_SFX`, `AUDIO_VOICES_UI` or `AUDIO_VOICES_MUSIC` voices at once, and a cue at most its own `Voices` (table, R-31.14); a play past the cue's cap is dropped. When the bus is full a play evicts a voice of lower or equal priority, the lowest priority first and the oldest of those first; a voice of priority `AUDIO_NEVER_STEAL_PRIORITY` or more is never evicted, and with no victim the new play is dropped.

**R-31.6 — Cooldowns and rate.** A cue plays at most once per its `Cooldown` on the audio clock. Each bus admits at most `AUDIO_RATE_PER_BUS_S` plays in any one second; a cue of priority `AUDIO_NEVER_STEAL_PRIORITY` or more is not counted against it. A dropped play is dropped, not delayed.

**R-31.7 — Variation.** Each play picks a variant of the cue at random, never the one that just played when the cue has two or more, draws its playback rate uniformly from the cue's pitch range, and multiplies its gain by `1 + u × AUDIO_GAIN_JITTER` for `u` uniform in `[−1, 1]`. The draws come from a private generator seeded with `AUDIO_JITTER_SEED`, never a sim stream.

**R-31.8 — Distance and pan.** A spatial cue with a world position is placed relative to the listener, who stands at the player and faces the camera yaw: inside `AUDIO_REF_DIST_M` it is at full level, the level falls linearly to 0 at `AUDIO_MAX_DIST_M`, and a sound at or beyond it is dropped. Its stereo pan is the sine of its bearing off the camera's forward direction, times `AUDIO_PAN_MAX` (right is positive). A spatial cue with no position, and a non-spatial cue, play centred at full level.

**R-31.9 — Pickup streak.** A cue marked `Streak` rises in pitch while it keeps being played: a play within `AUDIO_STREAK_WINDOW_S` of the cue's last play is one step higher than that one, up to `AUDIO_STREAK_MAX_STEPS`, each step `AUDIO_STREAK_STEP_SEMITONES` semitones; a longer gap starts again at step 0.

**R-31.10 — Pause and hidden tab.** While the session is `PAUSED` the world's SFX bus plays at `AUDIO_PAUSE_SFX_GAIN` and the music bus is ducked to `AUDIO_PAUSE_MUSIC_GAIN` of its level; the context keeps running, because the pause menu's own clicks go through the UI bus, which is unaffected. While the tab is hidden the context is suspended, and it resumes when the tab shows again.

**R-31.11 — Locomotion cues.** The sim emits no dash, landing or step event, so these are read off the drawn player: a ground speed above `AUDIO_DASH_SPEED_MPS`, newly reached, is a dash; touching down is a landing; a jump makes no sound (D-705); and each `AUDIO_STEP_STRIDE_M` of ground covered on foot (not dashing, faster than a standstill) is a step. A frame gap over a quarter second, or a restart, only re-baselines. A paused frame makes none of these sounds.

**R-31.12 — Which hit cue.** A hit on the player is `player_hurt`. A hit on anything else with no element (`Physical`) of at least `AUDIO_HEAVY_HIT_AMOUNT` damage is `hit_slam`; every other hit is the hit cue of the skill that dealt it (R-31.18), or `hit_light` when the skill is unknown. A critical hit plays `hit_crit_ping` as well, layered over that cue, not instead of it. A cast is the skill's cast cue (R-31.18), `cast_slash` for an unknown skill. An ultimate's cast sounds once: its `AbilityFired` plays `cast_ultimate` and `UltimateUsed`, emitted beside it, has no binding. An elemental hit (Fire, Water, Lightning, Earth or Shadow) always plays its own element or override cue, whatever its damage: the heavy slam replaces only a `Physical` hit's cue, so a hit sounds at most two voices, its cue and the crit ping.

**R-31.13 — Loading and queue.** The audio code is its own chunk and the files are fetched after the page loads, `AUDIO_PRELOAD_CONCURRENCY` at a time, decoded once and kept; a cue whose file failed to load or decode is silent (counted as dropped). A frame queues at most `AUDIO_QUEUE_CAPACITY` events for the mixer; later ones are dropped.

**R-31.14 — Cues.** One record per cue in `src/services/audio/cues.ts`, one row here (`tests/unit/services/audio-rules.test.ts` keeps the two equal). Files and their source packs are in `09` §9.3.

| Cue | Bus | Gain | Pitch min | Pitch max | Cooldown s | Voices | Priority | Spatial | Streak |
|---|---|---|---|---|---|---|---|---|---|
| `hit_light` | sfx | 0.5 | 0.92 | 1.08 | 0.05 | 3 | 0 | yes | no |
| `hit_projectile` | sfx | 0.5 | 0.95 | 1.1 | 0.06 | 3 | 0 | yes | no |
| `hit_area` | sfx | 0.5 | 0.9 | 1.05 | 0.08 | 2 | 0 | yes | no |
| `hit_ultimate` | sfx | 0.8 | 0.95 | 1 | 0.1 | 2 | 1 | yes | no |
| `player_hurt` | sfx | 0.7 | 0.95 | 1.05 | 0.12 | 2 | 2 | no | no |
| `player_stun` | sfx | 0.8 | 0.7 | 0.75 | 0.3 | 1 | 2 | no | no |
| `enemy_death` | sfx | 0.45 | 0.85 | 1.15 | 0.05 | 4 | 0 | yes | no |
| `boss_telegraph` | sfx | 0.8 | 0.98 | 1.02 | 0.5 | 2 | 2 | yes | no |
| `boss_impact` | sfx | 0.9 | 0.95 | 1 | 0.2 | 2 | 2 | yes | no |
| `cast_projectile` | sfx | 0.3 | 0.9 | 1.15 | 0.06 | 3 | 0 | yes | no |
| `cast_area` | sfx | 0.5 | 0.95 | 1.05 | 0.12 | 2 | 1 | yes | no |
| `cast_support` | sfx | 0.4 | 0.98 | 1.05 | 0.15 | 1 | 1 | yes | no |
| `cast_ultimate` | sfx | 1 | 0.98 | 1 | 0.3 | 1 | 2 | yes | no |
| `dash` | sfx | 0.5 | 0.95 | 1.05 | 0.15 | 1 | 1 | no | no |
| `land` | sfx | 0.44 | 0.95 | 1.05 | 0.15 | 1 | 1 | no | no |
| `step` | sfx | 0.3 | 0.9 | 1.1 | 0.15 | 2 | 0 | no | no |
| `xp_pickup` | sfx | 0.3 | 0.98 | 1.02 | 0.04 | 4 | 0 | no | yes |
| `essence_pickup` | sfx | 0.35 | 0.98 | 1.02 | 0.04 | 4 | 0 | yes | yes |
| `loot_drop` | sfx | 0.5 | 0.95 | 1.05 | 0.15 | 2 | 1 | yes | no |
| `loot_pickup` | sfx | 0.45 | 0.95 | 1.05 | 0.1 | 2 | 1 | no | no |
| `upgrade_chosen` | ui | 0.6 | 0.98 | 1.02 | 0.2 | 1 | 1 | no | no |
| `ui_hover` | ui | 0.25 | 0.95 | 1.05 | 0.04 | 2 | 0 | no | no |
| `ui_click` | ui | 0.5 | 0.97 | 1.03 | 0.04 | 2 | 0 | no | no |
| `ui_confirm` | ui | 0.55 | 0.98 | 1.02 | 0.1 | 2 | 1 | no | no |
| `ui_back` | ui | 0.5 | 0.98 | 1.02 | 0.1 | 2 | 0 | no | no |
| `ui_tab` | ui | 0.4 | 0.97 | 1.03 | 0.04 | 2 | 0 | no | no |
| `ui_error` | ui | 0.5 | 0.98 | 1.02 | 0.15 | 1 | 1 | no | no |
| `stinger_level_up` | music | 0.7 | 1 | 1 | 1 | 1 | 2 | no | no |
| `stinger_victory` | music | 0.8 | 1 | 1 | 1 | 1 | 2 | no | no |
| `stinger_defeat` | music | 0.8 | 1 | 1 | 1 | 1 | 2 | no | no |
| `stinger_boss_defeated` | music | 0.8 | 1 | 1 | 1 | 1 | 2 | no | no |
| `cast_slash` | sfx | 0.4 | 0.95 | 1.1 | 0.08 | 2 | 1 | yes | no |
| `hit_slash` | sfx | 0.38 | 0.92 | 1.06 | 0.06 | 2 | 0 | yes | no |
| `cast_heavy` | sfx | 0.6 | 0.95 | 1.05 | 0.12 | 2 | 1 | yes | no |
| `hit_slam` | sfx | 0.7 | 0.9 | 1 | 0.1 | 2 | 0 | yes | no |
| `cast_bow` | sfx | 0.38 | 0.95 | 1.08 | 0.06 | 2 | 1 | yes | no |
| `hit_arrow` | sfx | 0.5 | 0.92 | 1.08 | 0.06 | 2 | 0 | yes | no |
| `cast_fire` | sfx | 0.38 | 0.95 | 1.08 | 0.1 | 2 | 1 | yes | no |
| `hit_fire` | sfx | 0.45 | 0.92 | 1.08 | 0.08 | 2 | 0 | yes | no |
| `cast_frost` | sfx | 0.35 | 0.95 | 1.05 | 0.1 | 2 | 1 | yes | no |
| `hit_frost` | sfx | 0.45 | 0.95 | 1.1 | 0.08 | 2 | 0 | yes | no |
| `cast_shock` | sfx | 0.4 | 0.95 | 1.08 | 0.1 | 2 | 1 | yes | no |
| `hit_shock` | sfx | 0.45 | 0.92 | 1.1 | 0.06 | 2 | 0 | yes | no |
| `cast_earth` | sfx | 0.5 | 0.95 | 1.05 | 0.12 | 2 | 1 | yes | no |
| `hit_earth` | sfx | 0.5 | 0.92 | 1.05 | 0.08 | 2 | 0 | yes | no |
| `cast_poison` | sfx | 0.4 | 0.95 | 1.1 | 0.1 | 2 | 1 | yes | no |
| `hit_poison` | sfx | 0.45 | 0.92 | 1.08 | 0.08 | 2 | 0 | yes | no |
| `cast_shadow` | sfx | 0.45 | 0.95 | 1.05 | 0.12 | 2 | 1 | yes | no |
| `hit_shadow` | sfx | 0.5 | 0.92 | 1.05 | 0.08 | 2 | 0 | yes | no |
| `hit_crit_ping` | sfx | 0.6 | 1.25 | 1.4 | 0.08 | 2 | 1 | yes | no |
| `hit_explosion` | sfx | 0.7 | 0.92 | 1.02 | 0.12 | 2 | 1 | yes | no |
| `cast_ember` | sfx | 0.31 | 0.95 | 1.05 | 0.1 | 2 | 1 | yes | no |
| `cast_thunder` | sfx | 0.4 | 0.95 | 1.05 | 0.3 | 2 | 1 | yes | no |
| `cast_glacial` | sfx | 0.43 | 0.97 | 1.03 | 0.3 | 2 | 1 | yes | no |
| `card_deal` | ui | 0.33 | 0.97 | 1.03 | 0.3 | 1 | 1 | no | no |

The rows from `cast_slash` to `hit_explosion` are the attack cues of `DECISIONS.md` D-580: each has 2 voices, a cooldown of 0.06 to 0.12 s, and priority 0 for a hit and 1 for a cast, the explosion and the crit layer. `cast_slash`, `hit_slash`, `hit_slam` and `hit_crit_ping` replace the retired `cast_melee`, `hit_melee`, `hit_heavy` and `hit_crit`; `hit_slash` and `hit_crit_ping` play the same files, `hit_slam` adds the boss-impact plates, and `cast_slash` is rendered (R-31.17, D-700). `card_deal` plays with `stinger_level_up` when the level-up cards are dealt (D-700). `cast_ember`, `cast_thunder` and `cast_glacial` are the casts of `ember_mote`, `thunderfall` and `glacial_bloom` (R-31.18); they, `land`, `stinger_level_up` and `card_deal` play the owner's own files, trimmed so the sound lines up with its moment, at gains matched to the cue each replaced (D-705, D-706). The gains of D-700 are set from a measured loudness, not chosen from names: each cue's files were measured (the loudest 100 ms, K-weighted) and the gain set so the cue sits at its target level at the default sliders.

**R-31.15 — Event bindings.** Each sim event that sounds has one binding in `src/services/audio/bindings.ts`, listed in `09` §9.3; an event with no binding is silent. Every binding names the cues it can play, and every cue in R-31.14 is played by a binding, the UI host (R-31.16), the locomotion tracker (R-31.11) or the app shell's forge result host (R-31.19).

**R-31.16 — Menu sounds.** A pointer entering a button is `ui_hover`; a click is `ui_error` on a button marked `aria-disabled`, else `ui_back`, `ui_tab` or `ui_confirm` by the button's `data-testid` (`app/shell/audio-host`'s rule table), else `ui_click`.

**R-31.17 — Procedural sounds.** A cue file named `synth:<recipe>_a` or `synth:<recipe>_b` is not fetched: `src/services/audio/synth.ts` renders its recipe once, at preload, into a 16-bit mono WAV that the mixer decodes like any other file (R-31.13), so the cue rules (R-31.5 to R-31.8) apply unchanged and nothing is rendered per play. Each render runs in a task of its own, so the preload never holds the page for all of them at once. A recipe is a sum of layers (a swept tone, filtered noise, a crackle of noise pops, a plucked string) faded at both ends and then peak-normalised, so every variant peaks at 0.9; its noise comes from a seeded generator, so a render is the same every time. The `_b` variant takes another seed and every frequency times 0.94. The recipes are original work and need no licence (`09` §9.3 lists which cue plays which).

**R-31.18 — Attack cues.** A skill's cast and hit cue come from one table in `src/services/audio/bindings.ts` keyed by `deliveryKind/element`, either side a wildcard: the exact pair first, then the element's row, then the delivery kind's row. Physical skills take their delivery kind's cues (`melee_arc` slash; `projectile` and `chain` projectile; the burst, zone and line kinds area; `aura` support cast and area hit; `self_buff` and `summon` support cast and light hit); Fire, Water, Lightning, Earth and Shadow skills take `cast_fire`/`hit_fire`, `cast_frost`/`hit_frost`, `cast_shock`/`hit_shock`, `cast_earth`/`hit_earth` and `cast_shadow`/`hit_shadow`; a Fire `aoe_burst` hits with `hit_explosion`. A short table by skill id overrides either side: the bow's arrows (`swiftshot`, `skyfall_volley`) cast `cast_bow` and hit with `hit_arrow`, with or without an arrow attribute (R-21.14: an attributed arrow's hit is a `swiftshot` hit, so the poison attribute plays `hit_arrow`, not `hit_poison`), `creeping_blight` casts `cast_poison` and hits with `hit_poison`, the thrown blades (`cleaving_wave`, `wheeling_blade`) are slashes, the eruptions are `cast_heavy`/`hit_slam`, `sundering_arc` hits with `hit_slam`, `pyre_cataclysm` with `hit_explosion`, and `ember_mote`, `thunderfall` and `glacial_bloom` cast `cast_ember`, `cast_thunder` and `cast_glacial`. An ultimate always casts `cast_ultimate` and hits with its override's cue, else `hit_ultimate`. The cues are resolved per ability row once, at load.

**R-31.19 — Forge cues.** A committed Armory forge action sounds once, on the UI bus, with the cue of what it did: an upgrade attempt's outcome (R-23.24) `success` is `forge_success`, `fail` is `forge_fail`, `reset` is `forge_reset` and `break` is `forge_break`, and a repair (R-23.27) is `forge_repair`. The map is `FORGE_CUES` in `src/services/audio/bindings.ts`; no two results share a cue or a file, and no menu cue (R-31.16) plays one of their files. The hub port reports the result after the action committed, never for a refusal, and `app/shell/audio-host` plays it through the mixer, so the bus, the SFX slider and the mute apply as to any menu sound. The cue records are R-31.14 records, listed here in registry order after R-31.14's rows (`09` §9.3 lists their files). Each is priority `AUDIO_NEVER_STEAL_PRIORITY`, so a hover tick never evicts it and the bus rate never drops it.

| Cue | Bus | Gain | Pitch min | Pitch max | Cooldown s | Voices | Priority | Spatial | Streak |
|---|---|---|---|---|---|---|---|---|---|
| `forge_success` | ui | 0.7 | 0.99 | 1.01 | 0.05 | 2 | 2 | no | no |
| `forge_fail` | ui | 0.55 | 0.99 | 1.01 | 0.05 | 2 | 2 | no | no |
| `forge_reset` | ui | 0.65 | 0.99 | 1.01 | 0.05 | 2 | 2 | no | no |
| `forge_break` | ui | 0.9 | 0.99 | 1.01 | 0.05 | 2 | 2 | no | no |
| `forge_repair` | ui | 0.65 | 0.99 | 1.01 | 0.05 | 2 | 2 | no | no |

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `AUDIO_RANGE_DB` | 40 | dB | R-31.2 |
| `AUDIO_SLIDER_FLOOR` | 0.01 | slider position | R-31.2 |
| `AUDIO_PARAM_RAMP_S` | 0.03 | s | R-31.2 |
| `AUDIO_DEFAULT_MASTER` | 0.8 | slider position | R-31.3 |
| `AUDIO_DEFAULT_MUSIC` | 0.6 | slider position | R-31.3 |
| `AUDIO_DEFAULT_SFX` | 0.8 | slider position | R-31.3 |
| `AUDIO_UI_BUS_GAIN` | 0.8 | gain | R-31.3 |
| `AUDIO_MUSIC_BUS_GAIN` | 0.8 | gain | R-31.3 |
| `AUDIO_LIMITER_THRESHOLD_DB` | -12 | dB | R-31.4 |
| `AUDIO_LIMITER_KNEE_DB` | 6 | dB | R-31.4 |
| `AUDIO_LIMITER_RATIO` | 12 | ratio | R-31.4 |
| `AUDIO_LIMITER_ATTACK_S` | 0.003 | s | R-31.4 |
| `AUDIO_LIMITER_RELEASE_S` | 0.15 | s | R-31.4 |
| `AUDIO_VOICES_SFX` | 24 | voices | R-31.5 |
| `AUDIO_VOICES_UI` | 4 | voices | R-31.5 |
| `AUDIO_VOICES_MUSIC` | 2 | voices | R-31.5 |
| `AUDIO_NEVER_STEAL_PRIORITY` | 2 | priority | R-31.5, R-31.6 |
| `AUDIO_RATE_PER_BUS_S` | 30 | plays per second | R-31.6 |
| `AUDIO_GAIN_JITTER` | 0.1 | fraction | R-31.7 |
| `AUDIO_JITTER_SEED` | 0x9e3779b1 | seed | R-31.7 |
| `AUDIO_REF_DIST_M` | 8 | m | R-31.8 |
| `AUDIO_MAX_DIST_M` | 45 | m | R-31.8 |
| `AUDIO_PAN_MAX` | 0.7 | pan | R-31.8 |
| `AUDIO_STREAK_WINDOW_S` | 0.6 | s | R-31.9 |
| `AUDIO_STREAK_STEP_SEMITONES` | 1 | semitones | R-31.9 |
| `AUDIO_STREAK_MAX_STEPS` | 12 | steps | R-31.9 |
| `AUDIO_PAUSE_SFX_GAIN` | 0 | gain | R-31.10 |
| `AUDIO_PAUSE_MUSIC_GAIN` | 0.2 | gain | R-31.10 |
| `AUDIO_STEP_STRIDE_M` | 2.2 | m | R-31.11 |
| `AUDIO_DASH_SPEED_MPS` | 25 | m/s | R-31.11 |
| `AUDIO_HEAVY_HIT_AMOUNT` | 40 | damage | R-31.12 |
| `AUDIO_PRELOAD_CONCURRENCY` | 6 | files | R-31.13 |
| `AUDIO_QUEUE_CAPACITY` | 512 | events | R-31.13 |

## 32. Skill effect upgrade

**Status: built, in part.** Presentation only (`09` §6, `22`): nothing here reads sim state beyond the published snapshot and events, draws from a sim stream or changes the hash. Every path allocates nothing per frame (`AGENTS.md` §4) and the R-25.7 caps and the R-25.9 draw-call count (fourteen) still hold: no primitive was added. `D-538` records the choices; the two parts of the brief that are not built are named in R-32.4 and in the status paragraph of `22` §7.

**R-32.1 — Flipbooks.** A `sprite` layer may play a sequence instead of drawing one cell: `frames` (at most `FLIPBOOK_FRAMES_MAX`) from a first cell of the flipbook atlas, at `fps` (at most twice `FLIPBOOK_FPS_MAX`: the layout packs the cell, `64 ×` the frames and `1024 ×` the fps into the one float the shader reads). The shader plays from the instance's age, blends the frame it is leaving into the next, and holds the last frame. The flipbook atlas is `FLIPBOOK_ATLAS_PX` square, 8 × 8 cells of `FLIPBOOK_CELL_PX`, one eight-frame sequence per row (smoke, flame, explosion, spark, magic, slash, pulse, glint), with a transparent gutter of `FLIPBOOK_PAD_PX` inside every cell, so mip levels 0 and 1 never mix one frame into its neighbour; the frames are also uploaded as the 64 layers of one `sampler2DArray` (`DECISIONS.md` D-554), each with its own mip chain, so no level does. It is rendered by `tools/vfx/flipbook.py` in Blender: smoke, flame and explosion as Cycles volumes, the other five sequences as shapes drawn per pixel, all from seeded noise (original work, no third-party source). The test suite does not run Blender: it pins the digest of the PNG header and the inflated scanlines, so a changed atlas lands together with the script change that made it (`DECISIONS.md` D-613). The single-cell atlas of R-25.7 is unchanged.

**R-32.2 — Projectile-attached bodies.** A skill whose `deliveryKind` is `projectile` and that has a travel phase draws its travel layers on the real projectile, at the projectile's snapshot position and heading every frame (the layers read as a body with its trail, at a fixed point of the flight), instead of flying them from the cast origin to where the target was. The generic bolt's own row is collapsed for it (its translation is kept) so only the skill's body draws. A projectile with no skill, or a skill with no set, keeps the generic bolt. Instant, melee, burst, zone and chain skills keep the flight. The projectile row's tint lane already carries the ability row (D-525); the snapshot contract is unchanged.

**R-32.3 — Per-skill identity.** Every skill's cast and impact is its own: no set draws its element's shared muzzle or burst, and no two sets draw the same cast or the same impact. A skill's look is a row of numbers (which flipbook, its size, its speed, what flies off and how many, a ring); the shape's own authored phase wins where it has one. The element tables stay as the fallback for effects that have no skill (enemy attacks, hazards, round events).

**R-32.4 — Soft ground fade.** A glow or sprite fades in over the first `SOFT_FADE_M` of height above the ground (taken as the player's height), so a billboard does not cut a hard line into the floor. A depth-texture soft particle (fading by the distance to the scene's depth) is not built: the effects draw in the same pass as the scene whose depth they would read, and reading an attachment that is being written is undefined in WebGL; it needs a depth copy before the effect pass.

**R-32.5 — Ground marks.** A hit of a fire skill leaves a scorch, of a water skill frost, of an earth skill cracks: flat dark or pale rings on the ground for `MARK_S`, fading over the last quarter. (*Amendment, `DECISIONS.md` D-579:* a hit of a physical skill leaves a scuff, of a lightning skill a blue scorch, of a poison skill a puddle and of a shadow skill a void ring, from the same pool; wind and arcane skills leave none.) They come from a pool of their own of `MARK_LIVE_MAX`, apart from the skill effects (R-25.7) and from the telegraph decals (`09` §8.2), so a crowd of marks never takes a live effect's slot.

**R-32.6 — Constants pinned.** Every constant of the table below is held equal to the code by `tests/unit/render/scene/fx-rules.test.ts`.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `FLIPBOOK_ATLAS_PX` | 2048 | px | R-32.1 |
| `FLIPBOOK_CELL_PX` | 256 | px | R-32.1 |
| `FLIPBOOK_PAD_PX` | 2 | px | R-32.1 |
| `FLIPBOOK_FRAMES_MAX` | 15 | frames | R-32.1 |
| `FLIPBOOK_FPS_MAX` | 63 | frames per second | R-32.1 |
| `SOFT_FADE_M` | 0.4 | m | R-32.4 |
| `MARK_LIVE_MAX` | 24 | marks | R-32.5 |
| `MARK_S` | 2.5 | s | R-32.5 |

## 33. Gamepad and input method

**Status: built, in part (P1), provisional.** `DECISIONS.md` D-555 and `research/gamepad-design.md` are the design record. Every value in the table at the end of this section is a proposal tuned by feel, not measured: the rows stay provisional until the feel harness (`15` §11) tunes them and the owner ratifies them. The pad is a second producer of the same `InputFrame` (R-14.6): the sim sees no device, so replays and the R-16.5 hash do not change. R-33.8 (swallow a held button) and R-33.10 (menu presses) are built for the in-run overlays only (level-up, pause, results); out-of-run menus (roster, Begin, the skill tree, the laboratory) are P2; every tab strip takes the bumpers now (R-33.17). IDs R-33.12 to R-33.14 (vibration, remapping, no required holds) are reserved for phases P3 and P4 and are written when those phases are built.

**R-33.1 — Input method and last-input-wins switching.** The input method is `keyboard-mouse` or `gamepad` and starts as `keyboard-mouse`. It drives prompts (R-33.11) and, from P2, menu navigation; it never gates gameplay (R-33.7). A pad switches it to `gamepad` on a button rising edge, on a pad that first appears (the browser exposes a pad only after a press or a stick move), or on a stick whose deflection after the pad deadzone reaches `PAD_SWITCH_STICK` for one polled frame (that deflection is `s` of R-33.3, the linear value before the curve, with the deadzone at `PAD_DEADZONE_DEFAULT` until the settings reach the device owner in P3, so a raw deflection of `PAD_SWITCH_STICK` is not enough). The keyboard switches it to `keyboard-mouse` on a `keydown` that is not a repeat and not a bare modifier; the mouse does so on a button press, or when its pointer travel (the sum of `|movementX| + |movementY|`) reaches `PAD_SWITCH_MOUSE_PX` inside a window of `PAD_SWITCH_WINDOW_FRAMES` polled frames. After any switch the opposite switch is ignored for `PAD_SWITCH_LOCKOUT_FRAMES` polled frames, so touching both devices at once does not flicker. Time is the polled-frame counter, never a clock.

**R-33.2 — Devices, polling and the pause policy.** One app-lifetime object owns detection. It polls the pad source once per rendered frame (the input service's `sampleFrame` polls it, and a shell loop polls it between runs); events never carry pad state. Up to `PAD_SLOTS` pads are polled. Only pads whose `mapping` is `standard`, or an unmapped pad in the XInput layout (R-33.16), drive the player; others are counted and ignored. One pad is active: the one that last showed activity (the R-33.1 threshold), and a different pad takes over only after `PAD_SWITCH_LOCKOUT_FRAMES` polled frames without activity on the current one. If the active pad disconnects and another standard pad is connected, that pad becomes active with no pause. If none remains, and the method is `gamepad`, and a live phase runs, the input service requests a pause; with the method `keyboard-mouse` a disconnect does nothing. The Start button's rising edge in a live phase pauses: with the pointer lock held it releases the lock, and the pause arrives on the lock-to-unlock edge (R-14.9, `08` §10.3), as live `P` does; with no lock held it requests the pause directly. In a pause Start resumes (R-33.10), so one button toggles. A hidden document exposes no pad state, so a poll in a hidden document changes nothing, and the first poll after it re-seeds every pad (R-33.7). A window blur also re-seeds. The pad needs no pointer lock. Browsers expose no pad on a page that is not a secure context (https or localhost); on such a page the Controls list says controllers need a secure page instead of how to connect one.

**R-33.3 — Stick shaping.** For a stick `(x, y)` let `m = sqrt(x² + y²)`, `dz` the pad deadzone (default `PAD_DEADZONE_DEFAULT`, which is `INPUT_DEADZONE` of R-14.6, within `PAD_DEADZONE_RANGE`), `t` the curve weight (one of `PAD_CURVE_CHOICES`, default the smooth one), `s = clamp01((m − dz) / (PAD_STICK_OUTER − dz))` and `c = (1 − t)·s + t·s²`. A stick at or inside the deadzone has `c = 0` and produces nothing. The left stick's `move` has the stick's direction, with `y` negated so up is forward, and magnitude `INPUT_DEADZONE + (1 − INPUT_DEADZONE)·c`: a nonzero pad `move` is never shorter than R-14.6's deadzone and never longer than 1 (R-3.3). The maths uses `sqrt` and multiplication only, which are exact in IEEE 754, so no engine-dependent transcendental enters a value.

**R-33.4 — Stick look.** The right stick turns the camera and the aim as the mouse does (R-4.2, R-14.7); aim is the camera, so there is no independent aim. With `c` and the stick direction from R-33.3, yaw changes at `c × PAD_LOOK_RATE_RAD_S × sensitivity` radians per second along the stick's horizontal direction, and pitch at `PAD_PITCH_RATE_RATIO` times that rate along its vertical direction, with stick down raising pitch as mouse down does; `sensitivity` is within `PAD_LOOK_SENS_RANGE`, default `PAD_LOOK_SENS_DEFAULT`. The pitch clamp is R-4.2's and Invert Y (`08` §11.1) flips the pad's pitch too. `sampleFrame(frameDeltaS)` takes the rendered frame's delta in seconds, clamps it to `MAX_SUB_STEPS` ticks of the R-14.2 step, and multiplies the rates by it; the result enters only `aimYaw` and `aimPitch`, which the `InputFrame` records. At rest the rate is 0 and the aim holds. The mouse and the sim never read the delta.

**R-33.5 — Trigger hysteresis.** A trigger (buttons 6 and 7 of the standard mapping) reads `button.value` when it is above 0 and otherwise 1 if `pressed`, else 0. It is down once its value reaches `PAD_TRIGGER_PRESS` and stays down until its value falls below `PAD_TRIGGER_RELEASE`.

**R-33.6 — Default layout.** The bindings are one table (`services/input/action-bindings.ts`); pad entries are standard-mapping button positions and the first entry of an action is its primary binding. Gameplay: move on the left stick; look and aim on the right stick; jump on the bottom face button; dash on the right bumper, alias the right face button; the ultimate (R-5.15) on the right trigger, alias the top face button; pause on Start. Menu actions: confirm on the bottom face button; back on the right face button; hub tab previous and next on the bumpers; creature roster previous and next on the d-pad; level-up reroll, banish and skip, and results retry, keep and Camp, on the left, top and right face buttons as `08` §10.2 pairs them; focus up, down, left and right inside an overlay on the d-pad and the left stick. In P1 the pad drives only the in-run overlays (R-33.10): pause (Start, confirm, back, focus), level-up (focus, pick, reroll, banish, skip) and results (retry, keep, Camp). Every other menu is driven by the pad from P2, except that every tab strip takes the bumpers now (R-33.17). Each row carries `padDriven`, one of `"all"`, `"in-run"` and `"none"`. `"all"`: every place that draws the action's prompt can be driven by the pad in this build (P1: movement, jump, dash, ultimate, pause, the level-up pick, reroll, banish and skip, the results keep, retry and Camp, the four focus moves, and the tab steps of R-33.17). `"in-run"`: only the in-run overlays act on it (P1: `confirm` and `back`, which the pause menu reads, while every prompt for them is in a menu outside a run). `"none"`: the roster and allocate rows, until P2 flips them. A prompt draws its glyph under the gamepad method only for `"all"`, or for `"in-run"` when it is drawn inside a run's overlay; everywhere else it draws its keycap. The Controls list's Controller column draws a dash (not bound) for a `"none"` row, and for an `"in-run"` row the glyph followed by a catalog qualifier ("in a run · other menus: not in this phase"), so no glyph on screen promises a button that does nothing. A level-up card draws the pick glyph only while it is focused. The table (`services/input/action-bindings.ts`, `ACTION_BINDINGS`) is the one table of bindings: the input service's key map, the pad producer, every in-run menu handler and every prompt read it, and no handler names a key or a button. `INTERACT` and `LOCK_ON` are bound to no button and no key, as on the keyboard (`08` §10.2, `01` Deferred item 16), and so is the Guide button (never read). The producer sets no button bit outside a live phase.

**R-33.7 — Device merge.** The pad writes the same held, pending and yaw/pitch state the keyboard writes, inside the one input service, so `sampleFrame` stays the single latch and R-14.6 and R-18.2 hold unchanged. Keyboard and pad both contribute every frame whatever the method: `buttons` is the OR of the held bits, `pressed` the OR of the rising edges, and `aimYaw`/`aimPitch` take the mouse and the stick together. `move` is the keyboard's vector plus the pad's, scaled to length 1 only when the sum is longer than 1; a frame to which the pad contributes nothing is the keyboard's value unchanged. A pad edge is a rising edge of an action bit (so two buttons bound to one action press it once), is handed back by `noteTicksStepped` like a key edge (R-18.2), and is cleared on every phase entry. The first poll after a pad connects, a blur, a hidden document or an active-pad change only seeds the previous state: a button already down is held, not pressed. A button held through a level-up or a pause is swallowed on resume (R-33.8).

**R-33.8 — Swallow until release.** A pad button that is down as a live phase starts (the session enters `RUN_ACTIVE` or `BOSS_INTRO` from another phase) is left out of the frame's `buttons` and `pressed` until it is released; pressing it again is a normal press, so the button that picked a level-up card or resumed a pause is not also a jump, a dash or an ultimate. Menu-press tracking (R-33.10) follows the same rule: a button or direction already down when it seeds (a connect, a blur, a hidden document, an active-pad change) or when the phase changes in either direction presses nothing, and does not repeat, until it is released. Keys keep their existing behaviour, so no golden tape moves.

**R-33.10 — Menu presses and the in-run overlays.** Outside a live phase the input service reports, once per polled frame and only when nonzero, a mask of the pad buttons pressed (bit = standard-mapping index) to the overlay on screen: the rising edge of the face, bumper, Back and Start buttons, and the four directions. A direction is the d-pad or the left stick on its dominant axis (a stick direction is reported as the d-pad button of that direction); the stick presses a direction at `PAD_NAV_STICK_PRESS` and holds it until it falls below `PAD_NAV_STICK_RELEASE`; a held direction repeats after `PAD_NAV_REPEAT_DELAY_FRAMES` polled frames and then every `PAD_NAV_REPEAT_FRAMES`, and stops on a release or a seed (R-33.8). A press with no overlay listening is dropped. An overlay asks the bindings table (R-33.6) whether a button is bound to its action and never sees a device. **Pause:** Start resumes from the top step, as `P` does; the `back` button goes back one step (Settings or the exit confirm) and, from the top step, resumes, as `Esc` does; the `confirm` button activates the focused control; the four focus moves move focus between the controls of the step on screen, without wrapping, except that left and right on a focused range input (a Settings slider) step its value by its own step, through the same events a key press sends, so the setting persists; a repeat applies, and `confirm` on a range does nothing. **Level-up:** left and right move card focus without wrapping, `cardPick` picks the focused card, `reroll`, `banish` (the focused card) and `skip` run when available, each only if the offer allows it (R-9.10). **Results:** while the reveal plays any button advances it and acts on nothing; once finished `retry`, `keep` (guest path only) and `camp` run their actions. Outside a run (Start, the hub) the shell's pad pump polls the devices and reports the same presses, with the same seeding (R-33.8; a run's end is a seed too). Menus outside a run are not driven in P1, except their tab strips (R-33.17).

**R-33.9 — Glyph families and pad detection.** Prompts for the pad draw one of three original glyph families: `letters` (A B X Y by position), `swapped` (B A Y X by position) and `plain` (a diamond of four dots with the bound position filled). There is no family of platform shape symbols. The sprite is built by `tools/glyphs/build-glyphs.mjs` into `public/assets/input/glyphs.svg`, in `currentColor`, so the high-contrast setting and the UI scale apply. `Gamepad.id` is not standardised, so the parser is tolerant: Chrome's `… Vendor: v Product: p`, then the `v-p-name` form of Firefox and Safari (hex not always zero-padded), then a name match, else unknown. `Auto` picks `plain` for `PAD_VENDOR_SONY` pads, `swapped` for `PAD_VENDOR_NINTENDO` pads and `letters` for `PAD_VENDOR_MICROSOFT` pads and for every unknown standard pad. The style setting `PAD_GLYPH_STYLE_DEFAULT` (`auto`) may be overridden to any family; the override wins over detection. A prompt for an action with no binding on the active method draws a dash named "not bound"; so does a prompt for a `"none"` action when its Controller column is asked for by name (R-33.6).

**R-33.11 — Prompts come from one component.** Every on-screen key or button name is drawn by `InputPrompt` (`ui/root/kit`), from the current bindings table and the active method: a keycap under `keyboard-mouse`, a glyph under `gamepad`. The two name the same action, and a change of method, family or locale redraws every prompt at once; the words of a keycap (Space, Left Shift, Esc, Enter, Tab) come from the prompt catalog, so a locale change renames them. A catalog string may hold `{key:<actionId>}` tokens, rendered through `Hint`. A glyph is hidden from assistive technology and followed by a visually hidden name ("right trigger"). Skill slots 1 to 4 fire automatically (R-5.3) and show no key. The dev-only admin overlay's literal keycap is the one exception. No `kbd` element or `hz-key` class appears outside `ui/root/kit` and the admin overlay, and no helper wraps literal key text in a keycap: the Controls list draws its keyboard column through `InputPrompt` too (a slot or a card position picks which key of the action), and its Controller column forces the gamepad method, so it shows a glyph only for an action the pad drives. A catalog string may also name a device, `{keyboard:<actionId>#<n>}` or `{gamepad:<actionId>}`, for a line that must name both, such as what resumes a pause when the controller is gone.

**R-33.15 — Aim-assist trigger.** No aim assist is built unless the measurement says so. A headless bot plays the same seeds with mouse-like and pad-like look noise and reports, for each seed, the directional casts per minute (fires per minute; a fire is a `directional` ability's cooldown starting, R-5.6, and the sim waits rather than casting at nothing, so the share of casts that find no target would be degenerate). The per-seed gap is the mouse's rate minus the pad's, as a percent of the mouse's rate. P3 builds a rule-bound assist (`research/gamepad-design.md` §3.3) if and only if the LOWER bound of the 95% paired t-interval of that gap exceeds `PAD_ASSIST_TRIGGER_GAP_PCT`, over `PAD_ASSIST_MEASURE_SEEDS` paired seeds (seeds 1 to that number); otherwise assist stays off the roadmap. An interval that straddles the line is inconclusive and builds nothing. `pnpm run measure:aim` runs it and prints the rows, the mean, the standard error, the interval and the verdict; the default suite only smoke-tests the harness on eight seeds and asserts no verdict.

**R-33.16 — The unmapped XInput layout.** On desktop Linux (the platform read once, from `navigator.userAgentData.platform`, else `navigator.platform`, an Android user agent excluded), a pad whose `mapping` is the empty string drives the player as a standard pad when it has at least 6 axes and 11 buttons and its `Gamepad.id` names an XInput pad (`X-Box`, `Xbox` or `XInput`, any case) or carries the Valve vendor id `28de` (the Steam Input virtual pad, `28de-11ff-Microsoft X-Box 360 pad 0`). Its buttons and axes are read in the order Linux's evdev gives an xpad-class pad, ascending key and axis codes: buttons bottom, right, left and top face, left and right bumper, Back, Start, Guide, left and right stick press; axes left stick x and y, left trigger, right stick x and y, right trigger, then hat x and y when present (a pad with no hat axes has no d-pad here). A raw button lands on its standard position (R-33.6), the Guide button is never read, the sticks are R-33.3's `(x, y)`, a trigger axis (at rest -1) reads as its positive part, so R-33.5 applies to it unchanged, and a hat axis at or beyond `PAD_XINPUT_HAT_PRESS` from centre presses the d-pad direction on its side (negative x left, negative y up). Every other unmapped pad, and the same pad on any other platform (whose browsers do not give the evdev order), stays counted and ignored (R-33.2). The layout is fixed, not detected: a pad that matches the name but orders its controls otherwise is read wrongly, and the Controls list still names it.

**R-33.17 — Bumpers switch tabs.** The `tabPrev` button (the left bumper, R-33.6) steps the tab strip on screen to the previous tab and the `tabNext` button (the right bumper) to the next, wrapping, as `Q` and `E` cycle the hub. One strip takes the bumpers at a time: the hub's top bar on a hub tab (the hub's Settings tab included, whose section list is an inner strip and does not take them); the pause inspector's Build and Run-so-far tabs on the pause's top step; the Settings sections on the pause's Settings step; nothing on the exit confirm. A press is a menu press of R-33.10 (a rising edge, swallowed through a seed), so a bumper held as a run ends or a pause opens switches nothing until it is released. During a live phase the right bumper is dash (R-33.6) and switches no tab.

**R-33.18 — The controller readout.** Settings > Controls shows, under the controller status line, a read-only block for each pad the browser exposes, in index order: its `Gamepad.id`; its `mapping`, or "none" for the empty string; its axis and button counts; how the game reads it (standard, the XInput layout of R-33.16, or not supported); the live values of raw axes 0 to 3, rounded to hundredths; and the raw indices of the buttons pressed now. With no pad exposed it says "No controller detected — press a button on the controller", beside the secure-page line where that applies. The shell's pad pump publishes the readout at most once per rendered frame, only while the readout is mounted and only when a shown value changes; the poll keeps the raw values in the reused pad state without allocating. The readout is local to the page: nothing in it is stored or sent anywhere.

**R-33.19 — Trigger axes of a standard xpad-class pad on Linux.** On desktop Linux (as R-33.16), a pad with the `standard` mapping, exactly 6 axes and an id that R-33.16 names an XInput pad reads each trigger as the larger of its standard button (6 or 7) and the positive part of raw axis 4 (left) or 5 (right), once that axis is latched as a trigger. Each axis latches on its own: on the first polled frame on which it reads at or below `PAD_TRIGGER_AXIS_REST` (its trigger at rest). A latch is held per pad slot while the slot reads the same `Gamepad.id` with 6 axes, and clears when the slot empties (a disconnect) or reads another id; until an axis is latched its trigger is the standard button alone, so a trigger held at connect, or an axis the browser reports as 0 before it first moves, presses only after one release. A pad with any other axis count never reads a trigger from an axis: on a Bluetooth Xbox pad (the kernel's generic HID driver, 8 axes) axes 4 and 5 are the right stick and the triggers are axes 6 and 7, so no stick position presses a trigger, and that pad's analog triggers are its standard buttons alone. Firefox's Linux backend maps standard buttons 6 and 7 from `BTN_TL2` and `BTN_TR2`, which the xpad driver reports only for pads it maps triggers to buttons; otherwise the analog triggers (`ABS_Z`, `ABS_RZ`) become exactly two extra axes, 4 and 5, after the four standard ones. R-33.5 applies to the value unchanged. The six-axis restriction and the per-axis latch are the owner's call to confirm (D-563 item 6).

**Constants pinned.** Every constant of the table below is held equal to the code by `tests/unit/services/input/pad-rule-values.test.ts`.

| Constant | Value | Unit | Rule |
|---|---|---|---|
| `PAD_SWITCH_STICK` | 0.5 | deflection | R-33.1 |
| `PAD_SWITCH_MOUSE_PX` | 40 | px | R-33.1 |
| `PAD_SWITCH_WINDOW_FRAMES` | 30 | polled frames | R-33.1 |
| `PAD_SWITCH_LOCKOUT_FRAMES` | 30 | polled frames | R-33.1, R-33.2 |
| `PAD_SLOTS` | 4 | pads | R-33.2 |
| `PAD_STICK_OUTER` | 0.95 | deflection | R-33.3 |
| `PAD_DEADZONE_DEFAULT` | `INPUT_DEADZONE` (0.15) | deflection | R-33.3 |
| `PAD_DEADZONE_RANGE` | 0.05 to 0.40 | deflection | R-33.3 |
| `PAD_CURVE_CHOICES` | linear 0, smooth 0.5, precise 1 (default smooth) | blend weight | R-33.3 |
| `PAD_LOOK_RATE_RAD_S` | 3.0 | rad/s at full deflection, sensitivity 1 | R-33.4 |
| `PAD_PITCH_RATE_RATIO` | 0.6 | × yaw rate | R-33.4 |
| `PAD_LOOK_SENS_RANGE` | 0.25 to 3.0 | × | R-33.4 |
| `PAD_LOOK_SENS_DEFAULT` | 1.0 | × | R-33.4 |
| `PAD_TRIGGER_PRESS` | 0.5 | trigger value | R-33.5 |
| `PAD_TRIGGER_RELEASE` | 0.35 | trigger value | R-33.5 |
| `PAD_VENDOR_SONY` | 0x054c | USB vendor id | R-33.9 |
| `PAD_VENDOR_MICROSOFT` | 0x045e | USB vendor id | R-33.9 |
| `PAD_VENDOR_NINTENDO` | 0x057e | USB vendor id | R-33.9 |
| `PAD_GLYPH_FAMILIES` | letters, swapped, plain | choices | R-33.9 |
| `PAD_GLYPH_STYLE_DEFAULT` | auto | choice | R-33.9 |
| `PAD_NAV_STICK_PRESS` | 0.6 | deflection | R-33.10 |
| `PAD_NAV_STICK_RELEASE` | 0.4 | deflection | R-33.10 |
| `PAD_NAV_REPEAT_DELAY_FRAMES` | 24 | polled frames | R-33.10 |
| `PAD_NAV_REPEAT_FRAMES` | 6 | polled frames | R-33.10 |
| `PAD_XINPUT_HAT_PRESS` | 0.5 | hat axis deflection | R-33.16 |
| `PAD_TRIGGER_AXIS_REST` | -0.9 | raw axis value | R-33.19 |
| `PAD_ASSIST_TRIGGER_GAP_PCT` | 5 | percent of the mouse's fires per minute | R-33.15 |
| `PAD_ASSIST_MEASURE_SEEDS` | 120 | paired seeds, 1 to 120 | R-33.15 |

## Deferred (needs a decision)

Each item below is deliberately not fixed by this document; the rule text above uses the `[DEFAULT]` minimal default noted in the item.

1. **Per-creature stat tables.** The three MVP creatures' exact base health/speed/ability numbers are not frozen here; the schema and caps are (R-15.8). `[DEFAULT]` `kinematics_default` values plus data-file overrides. **Needs a decision** in `04-abilities-upgrades.md` / content pass. *Resolved for P2 by R-15.8's amendment (`DECISIONS.md` D-91): the three records are equal in every stat.*
2. **The full upgrade catalogue (8 abilities, 5 passives).** The **counts** are now rules (`MVP_STANDARD_ABILITY_COUNT = 8`, `MVP_PASSIVE_UPGRADE_COUNT = 5`, R-10.15); categories, rarity, weights, caps, and eligibility are fixed (R-10). What is *not* enumerated is the individual upgrade **records**. `[DEFAULT]` content data fills the schema. *Resolved by content (`04`).*
3. **Evolution recipes beyond the worked example.** Recipe *shape* is fixed (R-10.12); the actual recipe list is content. `[DEFAULT]` `fireball + flame_core + fireball@5 → inferno_storm` only. *Resolved by content: four recipes ship (`04` §9.7, D-455).*
4. **Mini-boss archetype.** Listed (R-11.1, R-11.19) but no MVP encounter spawns it. `[DEFAULT]` no spawn; tier row retained for spawn/score code paths.
5. **`Fortune` and `Magnetism`.** The `fortune` stat exists in read paths (R-10.4) and defaults to 0; `magnetism` folds into `pickupRadiusPct`. `[DEFAULT]` not built: the Lab is retired (R-15.15, D-576), so there is no permanent-upgrade catalogue to add them to.
6. **Player resistance to non-physical status effects.** R-3.11 makes `playerStatusResist` affect only knockback and stun. `[DEFAULT]` no per-effect player resistance: Freeze, Shock, Burn, Poison, Vulnerability and Slow are unaffected by `playerStatusResist` in the MVP (R-3.11). **Needs a decision** if per-effect player resistance is wanted in `03-combat.md`.
7. **Creature ultimate designs.** Cooldown constant is set (R-5.15) but each creature's ultimate effect is content. `[DEFAULT]` one AoE/transform per creature defined in the character record. *Resolved by content (`04` §3.2; `verdant_maw` is a summon, D-273).*
8. **Boss attack scripts.** Phase structure, telegraph defaults, and enrage are fixed (R-12); the per-boss move lists are content. `[DEFAULT]` one melee, one AoE, one signature per boss across three phases. *Resolved by `06` §11 and D-270.*
9. **Survival boss rotation beyond two bosses.** R-1.12 cycles the two MVP bosses; adding more is content. `[DEFAULT]` two-boss cycle.
10. **Whether Challenge Mode gets a rule footprint.** Settled by D-452: Challenge is an optional modifier layer (R-1.3's amendment, R-1.17–R-1.19). Its values are owner-to-confirm.
11. **Exact XP orb count per enemy (`dropCount > 1` policy).** Field exists (R-9.1, R-9.3); MVP uses 1. `[DEFAULT]` 1 orb per kill.
12. **Content version string format.** Folded into the hash seed (R-16.8). `[DEFAULT]` the format is `11-content-schemas.md`'s to fix; this document only requires that it be folded into the seed (R-16.8).
13. **Whether levels persist across regions.** R-9.7 states levels are per-run and carry across regions within a run; the alternative (per-region reset) is rejected. `[DEFAULT]` per-run levels persist across regions (R-9.7). No decision needed only if that choice holds — flagged for confirmation.
14. **Round events beyond the four of R-19.7, and a third escalation lever.** The event registry is open (R-19.8); only four events and the R-11.22–R-11.24 levers are specified. `[DEFAULT]` four events.
15. **Tuning of the round-loop numbers.** R-11.22–R-11.24 and R-19.7 are untuned design defaults; retune from play sessions (`15` §11.4). `[DEFAULT]` the values as written.
16. **Lock-on implementation (R-4.4).** The rule and its constants stand; the implementation is deferred. The init brief lists the feature as optional — "Optional lock-on." (`docs/horden_spec_and_development_plan_init.md` §3.4 Camera), on the model of the same brief's "Optional controller support after the desktop controls are stable." (§3.3 Player movement). **Needs a decision:** whether and when to build the targeting pass. `[DEFAULT]` the `LOCK_ON` bit stays declared and frozen (`02` §3.5) and bound to no key, and the Controls list shows no lock-on row (`08` §10.2); no code path consumes the bit. Until the decision builds the pass, no implementer may bind `Q` or consume `LOCK_ON`. The pad binds `LOCK_ON` to no button either (R-33.6).
