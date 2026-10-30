# PROJECT: HORDEN

## Game Design Document, Technical Architecture & Development Plan

**Version:** 1.1\
**Genre:** 3D Action Roguelite / Survivor\
**Platform:** Browser-first (desktop initially)\
**Perspective:** Third-person 3D\
**Primary stack:** Three.js + React Three Fiber + TypeScript\
**Architecture:** Decoupled game simulation with a lightweight ECS\
**Scope:** Single-player MVP, designed to accommodate future co-op

------------------------------------------------------------------------

# 1. Product Vision

## 1.1 High concept

Build an original 3D creature-based survivor roguelite. The player
controls a distinctive fantasy creature in a 3D arena, automatically
attacks nearby threats using equipped abilities, moves to avoid enemy
attacks, collects experience, and chooses upgrades to create a powerful
build.

A run progresses through increasingly difficult encounters, elite
enemies, regional guardians, portals, and a final boss. Between runs,
players earn a persistent currency, unlock creatures, and purchase
permanent upgrades.

The game should combine:

-   Readable third-person 3D movement and arena combat.
-   Automatic standard attacks with player-controlled positioning.
-   Survivor-like experience collection and level-up choices.
-   Roguelite builds, ability synergies, and ability evolution.
-   Stage progression, elite encounters, and multi-phase bosses.
-   Unlockable playable creatures and permanent progression.

## 1.2 Original-IP requirement

Create an entirely original setting and intellectual property.

Do not use Pokémon, Nintendo, or other existing franchise characters,
names, designs, sounds, logos, maps, story elements, or recognizable
derivative assets. All creatures, abilities, environments, UI art,
music, and lore must be original or properly licensed.

## 1.3 Design pillars

1.  **Fun immediately:** Movement and combat should feel satisfying in
    the first minute.
2.  **Readable combat:** Players should understand threats, attack
    ranges, and damage feedback even when many enemies are present.
3.  **Meaningful choices:** Level-up options should change the player's
    strategy, not only increase numbers.
4.  **Distinct characters:** Each playable creature should have a clear
    mechanical identity.
5.  **Replayability:** Different upgrade combinations should produce
    noticeably different runs.
6.  **Persistent progress:** Failed runs should still contribute to
    long-term progression.
7.  **Performance:** The game should remain responsive with hundreds of
    active enemies and effects.

------------------------------------------------------------------------

# 2. Core Gameplay Loop

1.  Select an unlocked creature.
2.  Select a mode and stage.
3.  Enter a 3D environment.
4.  Move, aim the camera, jump, and dash to avoid threats.
5.  Standard abilities automatically target and attack enemies.
6.  Defeat enemies and collect experience orbs.
7.  Level up and choose one of several upgrades.
8.  Combine abilities and passives into a build.
9.  Defeat elites and the regional Guardian.
10. Activate a portal and progress to the next region.
11. Defeat the final boss or survive as long as possible.
12. Receive run rewards and permanent progression currency.
13. Unlock creatures and permanent upgrades.
14. Start another run.

The main skill expression comes from movement, positioning, target
prioritization, and build choices---not repeatedly pressing basic attack
buttons.

------------------------------------------------------------------------

# 3. Player and Creature Design

## 3.1 Playable creature data

Each playable creature should define:

-   Unique model, silhouette, materials, and animations.
-   Base maximum health.
-   Base movement speed.
-   Base defensive and offensive stats.
-   Starting ability.
-   Passive trait.
-   Ultimate ability.
-   Optional evolution or transformation.
-   Unlock requirements.
-   Character-specific gameplay modifiers.

Use data-driven definitions rather than hardcoding individual creatures.

## 3.2 Initial archetypes

Use original placeholder creatures for the MVP:

  Archetype   Role       Gameplay identity
  ----------- ---------- ---------------------------------------
  Emberling   Offense    Fire projectiles and damage-over-time
  Aquafin     Defense    Water attacks, shields, and sustain
  Thornback   Tank       High health, close-range control
  Voltwing    Mobility   Fast movement and chain lightning
  Shadeclaw   Assassin   Critical hits and burst damage

Only three creatures are required for the initial MVP. The remaining
archetypes can be added later.

## 3.3 Player movement

Implement responsive third-person movement:

-   WASD movement, camera-relative.
-   Mouse-controlled camera.
-   Jump with configurable gravity and ground detection.
-   Dash or slide with cooldown and optional invulnerability frames.
-   Smooth acceleration and deceleration.
-   Environment collision.
-   Sensible interaction with enemies.
-   Optional controller support after the desktop controls are stable.

Movement must remain responsive while combat abilities run
automatically.

## 3.4 Camera

Implement a third-person follow camera with:

-   Smooth follow and configurable distance.
-   Mouse sensitivity settings.
-   Vertical rotation limits.
-   Camera collision avoidance.
-   Optional lock-on.
-   Contextual camera shake for impactful attacks.
-   Boss encounter framing where appropriate.

------------------------------------------------------------------------

# 4. Combat System

## 4.1 Automatic standard attacks

Standard abilities activate automatically according to their own rules.
The player focuses on movement and positioning.

Each ability should support configurable:

-   Damage.
-   Cooldown or attack interval.
-   Range.
-   Targeting strategy.
-   Projectile speed.
-   Projectile count.
-   Piercing count.
-   Area of effect.
-   Duration.
-   Critical chance and multiplier.
-   Status effects.
-   Upgrade and evolution hooks.

Supported targeting strategies:

1.  Nearest enemy.
2.  Lowest-health enemy.
3.  Highest-health enemy.
4.  Random valid enemy.
5.  Directional attack.
6.  Ground-targeted area attack.
7.  Player-centered area attack.

Targeting must be efficient. Do not scan every enemy for every ability
activation if a spatial query can narrow the candidates.

## 4.2 Ability categories

-   **Projectile:** bolts, arrows, orbs, piercing shots, bouncing shots.
-   **Area of effect:** explosions, auras, persistent damage zones.
-   **Summoning:** autonomous allies that attack independently.
-   **Melee:** directional strikes, spins, close-range bursts.
-   **Defensive:** shields, healing, damage reduction, temporary
    invulnerability.
-   **Passive:** damage, attack speed, movement speed, critical chance,
    pickup radius.

## 4.3 Ultimate

Each creature has one distinctive manually activated ultimate.

Examples:

-   Large elemental explosion.
-   Temporary transformation.
-   Projectile storm.
-   Powerful summoned guardian.
-   Temporary defensive state with a damage burst.

Requirements:

-   Dedicated cooldown.
-   Clear HUD indicator.
-   Unique animation, sound, and visual effect.
-   Defined interaction with bosses.
-   Default key: `R`.

## 4.4 Damage and status effects

Support a consistent damage pipeline:

1.  Determine attack source and target.
2.  Validate range and collision.
3.  Calculate base damage.
4.  Apply additive and multiplicative modifiers in a documented order.
5.  Roll critical hit if applicable.
6.  Apply resistance and mitigation.
7.  Apply damage and status effects.
8.  Emit combat events for UI, audio, and effects.
9.  Process death and rewards.

Potential status effects:

-   Burn.
-   Slow.
-   Shock.
-   Poison.
-   Freeze.
-   Vulnerability.

Define stacking, refresh, duration, and immunity rules explicitly.

------------------------------------------------------------------------

# 5. Experience, Leveling, and Upgrades

## 5.1 Experience collection

Enemies drop experience orbs. Orbs have configurable values based on
enemy type and encounter difficulty.

The player collects an orb within pickup radius. Upgrades may increase
pickup radius or attract nearby orbs.

Support:

-   Multiple orb values.
-   Pickup radius.
-   Magnet effects.
-   Experience multipliers.
-   Object pooling.

## 5.2 Level-up flow

When the experience threshold is reached:

1.  Enter a level-up state.
2.  Pause or freeze combat simulation.
3.  Generate three or four valid upgrade choices.
4.  Display upgrade cards.
5.  Let the player select one.
6.  Apply the upgrade.
7.  Resume simulation.

The upgrade generator should consider:

-   Character compatibility.
-   Existing abilities.
-   Current build.
-   Upgrade rarity.
-   Player level.
-   Ability slot limits.
-   Prerequisites and evolution availability.

## 5.3 Upgrade types

  Type              Purpose
  ----------------- -----------------------------------------
  New ability       Adds a new attack or utility ability
  Ability upgrade   Improves an existing ability
  Attribute         Modifies core character stats
  Passive           Adds a persistent run modifier
  Special           Changes a mechanic or enables a synergy

## 5.4 Rarity

Initial rarity tiers:

-   Common
-   Rare
-   Epic
-   Legendary

Rarity can affect magnitude and the chance of receiving a unique
modifier. Avoid making rarity the only source of interesting choices.

## 5.5 Ability evolution and synergy

Some abilities evolve when the player meets defined requirements.

Example:

`Fireball + Flame Core + Fireball Level 5 -> Inferno Storm`

An evolution should meaningfully alter behavior, targeting, area, status
effects, or visuals---not simply increase damage.

Build archetypes should include:

-   Single-element damage.
-   Multi-element combinations.
-   Critical damage.
-   Summoner.
-   Defensive sustain.
-   Mobility.
-   Area damage.
-   Damage-over-time.

All evolution recipes and upgrade effects must be data-driven.

------------------------------------------------------------------------

# 6. Enemies and AI

## 6.1 Enemy archetypes

  Enemy        Behavior
  ------------ --------------------------------------------------
  Basic        Approaches and attacks the player
  Fast         High speed, low health
  Tank         Slow, high health
  Ranged       Maintains distance and fires projectiles
  Explosive    Rushes and detonates near the player
  Elite        Enhanced stats and one or more special mechanics
  Mini-boss    Distinct attack pattern and reward
  Guardian     Regional boss
  Final boss   Multi-phase major encounter

## 6.2 AI capabilities

Implement reusable behavior modules:

-   Player detection.
-   Target tracking.
-   Steering and movement.
-   Pathfinding where necessary.
-   Attack-range checks.
-   Attack cooldowns.
-   Special ability activation.
-   Collision avoidance.
-   Stagger or hit reaction.
-   Death and reward drops.

Do not use expensive full pathfinding for every simple enemy in an open
arena. Prefer steering, direct pursuit, and local avoidance where
appropriate.

## 6.3 Difficulty scaling

Difficulty can scale based on:

-   Elapsed run time.
-   Current region.
-   Player level.
-   Encounter progression.
-   Difficulty setting.

Use explicit spawn budgets and caps. Avoid unlimited spawning that
overwhelms CPU, memory, or rendering.

------------------------------------------------------------------------

# 7. Boss Encounters

Every major boss should have:

-   Unique model and animation set.
-   Dedicated health bar.
-   Multiple readable attack patterns.
-   Telegraph indicators before high-damage attacks.
-   Distinct phases.
-   Arena or environmental mechanics.
-   Unique rewards.

Example three-phase structure:

**Phase 1:** Basic attacks and minor enemy summons.\
**Phase 2:** Area attacks, ground hazards, and increased attack
frequency.\
**Phase 3:** Enraged behavior, a signature attack, and shorter recovery
windows.

Boss encounters should reward learning and dodging patterns, not only
raw damage output.

------------------------------------------------------------------------

# 8. Game Modes

## 8.1 Classic Mode

Primary stage progression mode:

1.  Enter the first region.
2.  Survive waves and level up.
3.  Defeat the regional Guardian.
4.  Activate the portal.
5.  Enter the next region.
6.  Repeat until the final boss.
7.  Complete the run and receive rewards.

## 8.2 Survival Mode

Endless mode:

-   Increasing enemy difficulty.
-   Periodic elite spawns.
-   Periodic boss encounters.
-   No fixed ending.
-   Score based on survival time, kills, and performance.

## 8.3 Challenge Mode

Future mode with modifiers such as:

-   Limited health.
-   Increased enemy damage.
-   No healing.
-   Restricted abilities.
-   Increased enemy density.
-   Time-limited boss encounters.

## 8.4 Cooperative Mode (future)

Plan for 2--4 player co-op, but do not implement it in the MVP.

Future requirements:

-   Session and lobby management.
-   Server-authoritative simulation.
-   State synchronization.
-   Player revive mechanics.
-   Enemy and boss scaling.
-   Disconnect and reconnect handling.
-   Anti-cheat protections.

------------------------------------------------------------------------

# 9. Creature Collection and Unlocks

Players begin with a small roster. Additional creatures can be unlocked
through:

-   Boss defeats.
-   Stage completion.
-   Challenges.
-   Exploration milestones.
-   Achievement milestones.
-   Permanent progression currency, where appropriate.

The collection UI should show:

-   Creature preview.
-   Name and description.
-   Statistics.
-   Starting ability.
-   Passive.
-   Ultimate.
-   Unlock status and requirement.

Avoid pay-to-win mechanics.

------------------------------------------------------------------------

# 10. Meta Progression

## 10.1 Currency

Use an original persistent currency named **Essence**.

Award it for:

-   Defeating enemies.
-   Defeating bosses.
-   Completing stages.
-   Completing challenges.
-   Completing or progressing through runs.

## 10.2 Permanent upgrade laboratory

Example permanent upgrades:

  Upgrade     Effect
  ----------- -----------------------
  Vitality    Maximum health
  Power       Base damage
  Agility     Movement speed
  Precision   Critical chance
  Fortune     Reward quality
  Magnetism   Pickup radius
  Recovery    Healing effectiveness

Upgrades have multiple levels and increasing costs. Balance them so
permanent progression helps without trivializing the game.

## 10.3 Persistent statistics

Track:

-   Total runs.
-   Total kills.
-   Bosses defeated.
-   Stages completed.
-   Creatures unlocked.
-   Total playtime.
-   Best survival time.
-   Best run score.

------------------------------------------------------------------------

# 11. World and Stage Design

## 11.1 Environment features

Maps may include:

-   Open combat arenas.
-   Terrain elevation.
-   Obstacles and cover.
-   Environmental hazards.
-   Decorative objects.
-   Interactive objects.
-   Resource locations.
-   Boss arenas.
-   Portal locations.

## 11.2 Initial regions

  Region            Theme                        Guardian
  ----------------- ---------------------------- -------------------
  Verdant Wilds     Forest and natural hazards   Ancient Rootbeast
  Ashen Highlands   Volcanic terrain and lava    Molten Colossus
  Frozen Expanse    Snow and slippery terrain    Frost Sovereign
  Voidlands         Dark, hostile environment    Void Warden
  Celestial Realm   Final region                 Final boss

For the MVP, build one polished map with three connected encounter
regions. Expand to the remaining regions later.

------------------------------------------------------------------------

# 12. UI / UX

## 12.1 Main menu

-   Play
-   Creature Collection
-   Upgrade Laboratory
-   Achievements
-   Statistics
-   Settings

## 12.2 Character selection

Show model preview, name, description, stats, starting ability, passive,
ultimate, unlock status, and selection action.

## 12.3 In-game HUD

Show:

-   Player health.
-   Experience bar and level.
-   Run timer.
-   Current region.
-   Current objective.
-   Ability icons and levels.
-   Ultimate cooldown.
-   Current run currency.
-   Boss health bar when applicable.

## 12.4 Level-up interface

Each card should show:

-   Icon.
-   Name.
-   Description.
-   Rarity.
-   Current and new level.
-   Actual effect.

## 12.5 Pause and run results

Pause menu:

-   Resume.
-   Current build.
-   Statistics.
-   Settings.
-   Restart.
-   Exit to main menu.

Run results:

-   Survival time.
-   Total kills.
-   Bosses defeated.
-   Character level.
-   Damage dealt and received.
-   Currency earned.
-   Rewards and unlocks.
-   Retry action.

------------------------------------------------------------------------

# 13. Visual and Audio Direction

## 13.1 Visual direction

Use stylized 3D fantasy art:

-   Colorful but coherent environments.
-   Distinct creature silhouettes.
-   Readable enemy animations.
-   High-visibility attack effects.
-   Clear damage feedback.
-   Unique boss identities.
-   Smooth character animation.

Favor a consistent art direction over realistic graphics.

## 13.2 Visual effects

Implement:

-   Projectile trails.
-   Explosions.
-   Damage numbers.
-   Hit flashes.
-   Critical hit indicators.
-   Level-up effects.
-   Evolution effects.
-   Boss telegraphs.
-   Screen shake.
-   Environmental particles.

Use pooling and limits for high-frequency effects.

## 13.3 Audio

Include:

-   Region-specific background music.
-   Combat and ability sounds.
-   Enemy attack sounds.
-   Boss music.
-   UI interaction sounds.
-   Level-up sounds.
-   Victory and defeat sounds.

Use original or properly licensed assets.

------------------------------------------------------------------------

# 14. Recommended Technology Stack

## 14.1 Primary recommendation

Use **Three.js + React Three Fiber + TypeScript**, with the game
simulation kept independent from React.

  -----------------------------------------------------------------------
  Layer                   Technology              Responsibility
  ----------------------- ----------------------- -----------------------
  Build tooling           Vite                    Development server and
                                                  bundling

  Language                TypeScript              Application and game
                                                  logic

  3D engine               Three.js                Rendering, scene graph,
                                                  materials

  React integration       React Three Fiber       React-managed 3D scene
                                                  composition

  3D helpers              Drei                    Common R3F helpers

  Physics                 Rapier                  Character and
                                                  environment physics

  Physics integration     @react-three/rapier     R3F physics
                                                  integration, if useful

  Game state/UI state     Zustand                 UI and low-frequency
                                                  application state

  UI                      React + Tailwind CSS    Menus and HUD

  Audio                   Howler or Web Audio API Music and sound effects

  Persistence             IndexedDB via idb       Local save data

  3D assets               GLTF / GLB              Models, materials,
                                                  animations

  Testing                 Vitest + Playwright     Unit and browser-level
                                                  tests
  -----------------------------------------------------------------------

Pin compatible stable versions. Do not adopt alpha or experimental
framework versions for the initial production baseline without a
specific reason.

## 14.2 Why Three.js + R3F

Three.js provides flexible browser-based 3D rendering and a large
ecosystem. React Three Fiber provides a React renderer for Three.js,
making it convenient to build menus, HUD, and scene composition in one
application.

Important distinction: R3F is not a full game engine. The project must
provide its own simulation, combat, AI, entity management, and
progression systems.

## 14.3 Alternatives

-   **Babylon.js:** A strong alternative if a more integrated engine
    experience and built-in tooling are more important than the React
    ecosystem.
-   **Godot:** Consider if the project becomes a downloadable
    desktop/mobile game and editor-driven workflows are preferred.

For this browser-first project, Three.js + R3F is the recommended
starting point.

------------------------------------------------------------------------

# 15. Runtime Architecture

## 15.1 Architectural principle

**Build a game engine/application, not a React application with 3D
components.**

React should manage menus, HUD, settings, and other interface elements.
A dedicated TypeScript simulation should manage real-time gameplay.

Do not use React state updates for every entity position or every frame.

## 15.2 Major layers

### Presentation layer

React components for:

-   Menus.
-   HUD.
-   Upgrade cards.
-   Pause screen.
-   Settings.
-   Results.
-   Character selection.

Presentation subscribes to selected, low-frequency game state and
events. Avoid making the entire UI rerender for every simulation tick.

### Game simulation layer

A standalone TypeScript module responsible for:

-   Game loop.
-   Input interpretation.
-   Entity/component data.
-   Player movement.
-   Enemy AI.
-   Spawning.
-   Combat.
-   Abilities.
-   Projectiles.
-   Experience.
-   Leveling.
-   Boss logic.
-   Stage progression.

The simulation should be testable without rendering a Three.js scene.

### Rendering layer

Three.js / R3F is responsible for:

-   Scene and camera.
-   Character and enemy visuals.
-   Animation.
-   Environment.
-   Particles and visual effects.
-   HUD integration points.

Rendering reads simulation state or interpolated snapshots. It should
not own authoritative gameplay rules.

### Physics layer

Rapier handles physical interactions where appropriate:

-   Player/environment collision.
-   Ground detection.
-   Jumping.
-   Obstacles.
-   Selected physical interactions.

Do not use full rigid-body physics for every enemy, projectile, or
pickup by default. Use lightweight custom collision and spatial queries
for large populations.

### Persistence layer

A SaveService stores:

-   Unlocked creatures.
-   Permanent upgrades.
-   Currency.
-   Achievements.
-   Completed stages.
-   Player statistics.
-   Settings.

Use versioned save schemas and migrations. Local IndexedDB is acceptable
for the initial release.

## 15.3 ECS recommendation

Use a lightweight Entity Component System (ECS), or an equivalent
data-oriented entity architecture.

-   **Entity:** Stable numeric ID.
-   **Component:** Plain data associated with an entity.
-   **System:** Logic that processes entities with required components.

Example components:

-   Transform
-   Velocity
-   Health
-   Player
-   Enemy
-   Target
-   Movement
-   Ability
-   Projectile
-   Lifetime
-   ExperiencePickup
-   StatusEffects
-   RenderReference

Example systems:

-   InputSystem
-   PlayerMovementSystem
-   EnemyAISystem
-   SpawnSystem
-   TargetingSystem
-   AbilitySystem
-   ProjectileSystem
-   CollisionSystem
-   DamageSystem
-   StatusEffectSystem
-   ExperienceSystem
-   UpgradeSystem
-   BossSystem
-   StageSystem
-   CleanupSystem

Do not over-engineer the ECS. A small custom ECS is acceptable for the
MVP; a mature ECS library can be adopted if complexity warrants it. Keep
game rules independent of the ECS implementation.

## 15.4 Game loop

Use a fixed-timestep simulation with render interpolation.

Suggested initial configuration:

-   Simulation timestep: 1/60 second.
-   Rendering: requestAnimationFrame / R3F frame loop.
-   Accumulate elapsed time.
-   Run zero or more fixed simulation updates per rendered frame.
-   Interpolate visual transforms between simulation states.

Clamp large frame deltas after tab suspension to avoid a spiral of
death. Define whether pause, level-up, and menus stop or selectively
advance simulation systems.

## 15.5 State ownership

Use clear ownership boundaries:

-   Simulation owns authoritative run state: health, positions,
    cooldowns, enemies, XP, damage, and stage state.
-   React/Zustand owns interface state: active menu, selected tab,
    settings panels, and UI presentation.
-   Persistence owns durable player progression and settings.
-   Rendering owns visual objects and interpolation buffers, not
    gameplay truth.

Use typed events or explicit commands to communicate across boundaries.
Avoid a global event bus becoming an unstructured dependency mechanism.

------------------------------------------------------------------------

# 16. Performance Architecture

Target smooth 60 FPS on a modern desktop browser, with graceful
degradation on lower-end devices.

## 16.1 Entity rendering

-   Use InstancedMesh for repeated geometry/material combinations.
-   Batch compatible draw calls.
-   Use LOD or reduced detail for distant objects where useful.
-   Avoid one expensive React component per enemy.
-   Keep render objects pooled and reused where possible.

## 16.2 Object pooling

Pool frequently created and destroyed objects:

-   Enemies.
-   Projectiles.
-   Experience orbs.
-   Damage numbers.
-   Particle effects.

Pooling should have maximum capacities and safe reset behavior.

## 16.3 Collision and targeting

Use spatial partitioning, such as a uniform spatial hash/grid, to query
nearby entities.

Avoid naïve all-pairs collision checks. Broad-phase spatial queries
should reduce candidate pairs before narrow-phase checks.

Use simple collision shapes for most gameplay interactions.

## 16.4 Physics budget

Use Rapier selectively. Prefer custom movement and collision logic for
large numbers of simple enemies and projectiles when that is faster and
easier to control.

## 16.5 Profiling

Track:

-   Frame time.
-   Simulation time.
-   Render time.
-   Active entities.
-   Active projectiles.
-   Draw calls.
-   Triangle count.
-   Memory usage.
-   Pool utilization.

Establish a repeatable stress-test scene with a representative large
enemy and projectile population.

------------------------------------------------------------------------

# 17. Data-Driven Content

Characters, enemies, abilities, upgrades, stages, and bosses should be
configured as data rather than implemented as bespoke code.

Example ability configuration:

``` json
{
  "id": "fireball",
  "name": "Fireball",
  "type": "projectile",
  "damage": 25,
  "cooldownSeconds": 2.0,
  "range": 15,
  "projectileSpeed": 12,
  "projectileCount": 1,
  "piercing": 0,
  "rarity": "common"
}
```

Define schemas and validation for all content data. Keep balance values
separate from system logic.

------------------------------------------------------------------------

# 18. Save System

Persist:

-   Unlocked creatures.
-   Permanent upgrades.
-   Essence currency.
-   Achievements.
-   Completed stages.
-   Player statistics.
-   Settings.

Requirements:

-   Versioned save format.
-   Schema validation on load.
-   Migration strategy.
-   Safe defaults for missing or invalid data.
-   Save at appropriate checkpoints.
-   Avoid writing to storage every simulation frame.

The initial implementation may use IndexedDB. The design should permit
later server-side accounts and cloud saves.

------------------------------------------------------------------------

# 19. Suggested Project Structure

``` text
horden/
├── public/
│   └── assets/
│       ├── models/
│       ├── textures/
│       ├── animations/
│       ├── audio/
│       └── effects/
│
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   ├── GameCanvas.tsx
│   │   └── routes/
│   │
│   ├── game/
│   │   ├── core/
│   │   │   ├── GameLoop.ts
│   │   │   ├── GameContext.ts
│   │   │   ├── GameConfig.ts
│   │   │   └── EventBus.ts
│   │   │
│   │   ├── ecs/
│   │   │   ├── Entity.ts
│   │   │   ├── Components.ts
│   │   │   └── World.ts
│   │   │
│   │   ├── entities/
│   │   │   ├── player/
│   │   │   ├── enemies/
│   │   │   ├── bosses/
│   │   │   ├── projectiles/
│   │   │   └── pickups/
│   │   │
│   │   ├── systems/
│   │   │   ├── InputSystem.ts
│   │   │   ├── MovementSystem.ts
│   │   │   ├── EnemyAISystem.ts
│   │   │   ├── CombatSystem.ts
│   │   │   ├── AbilitySystem.ts
│   │   │   ├── CollisionSystem.ts
│   │   │   ├── SpawnSystem.ts
│   │   │   ├── ExperienceSystem.ts
│   │   │   ├── UpgradeSystem.ts
│   │   │   └── BossSystem.ts
│   │   │
│   │   ├── rendering/
│   │   │   ├── World.tsx
│   │   │   ├── Camera.tsx
│   │   │   ├── CharacterRenderer.tsx
│   │   │   ├── EnemyRenderer.tsx
│   │   │   ├── EffectsRenderer.tsx
│   │   │   └── InstancedRenderer.tsx
│   │   │
│   │   ├── physics/
│   │   ├── abilities/
│   │   ├── stages/
│   │   ├── progression/
│   │   └── data/
│   │       ├── characters/
│   │       ├── enemies/
│   │       ├── abilities/
│   │       ├── upgrades/
│   │       └── stages/
│   │
│   ├── ui/
│   │   ├── menus/
│   │   ├── hud/
│   │   ├── components/
│   │   └── overlays/
│   │
│   ├── store/
│   │   ├── gameStore.ts
│   │   ├── uiStore.ts
│   │   └── playerStore.ts
│   │
│   └── services/
│       ├── SaveService.ts
│       └── AssetLoader.ts
│
└── package.json
```

This is a suggested organization. Create files incrementally as each
phase needs them; do not generate empty placeholder modules for every
future feature.

------------------------------------------------------------------------

# 20. MVP Scope

Do not attempt to implement the full game in one pass. Build a complete,
playable vertical slice first.

## 20.1 MVP content

**Player** - Three playable creatures. - Third-person movement and
camera. - Jump and dash. - Character-specific starting abilities. - One
ultimate per creature.

**Combat** - Eight standard abilities. - Five passive upgrades. -
Automatic targeting. - Projectile and area attacks. - Enemy damage,
death, and status effects.

**Enemies** - Five basic enemy types. - Two elite types. - One regional
Guardian. - One final boss with multiple phases.

**Progression** - Experience orbs. - Level-up interface with three
choices. - Ability leveling. - Basic ability evolution. - Essence
currency. - Five permanent upgrades.

**World** - One polished map. - Three connected encounter regions. -
Region-specific enemy variants. - Portal progression. - Boss arena.

**UI** - Main menu. - Character selection. - In-game HUD. - Level-up
interface. - Pause menu. - Results screen. - Upgrade laboratory.

**Modes** - Classic. - Survival.

**Technical** - Local save system. - Data-driven content. - Object
pooling. - Basic performance monitoring. - Automated tests for core
simulation rules.

------------------------------------------------------------------------

# 21. Development Roadmap and Acceptance Criteria

## Phase 0 --- Project Foundation

Tasks: - Create Vite + React + TypeScript project. - Install Three.js,
R3F, Drei, Zustand, and selected physics dependencies. - Establish
linting, formatting, and test tooling. - Create the application shell
and 3D canvas. - Define simulation/rendering boundaries. - Add a minimal
testable game loop.

Acceptance criteria: - Application starts reliably. - A 3D scene
renders. - Simulation can be stepped independently in tests. - React UI
and simulation state are not tightly coupled.

## Phase 1 --- Core Prototype

Tasks: - Create a simple 3D arena. - Implement one playable creature. -
Implement third-person movement and camera. - Create one enemy
archetype. - Implement enemy movement toward the player. - Implement one
automatic attack. - Implement health, damage, and death. - Add basic
enemy spawning.

Acceptance criteria: - Player can move smoothly around the arena. -
Camera behaves correctly. - Enemy pursues the player. - Automatic attack
targets and damages enemies. - Enemies can die and respawn through the
spawn system. - No major frame-rate issues with a basic stress test.

## Phase 2 --- Survivor Mechanics

Tasks: - Add enemy waves and spawn budgets. - Add experience drops and
collection. - Add player leveling. - Add upgrade selection UI. - Add
multiple abilities and passive upgrades. - Add run timer and difficulty
scaling.

Acceptance criteria: - Player can complete a meaningful run loop. -
Level-up choices change the build. - Difficulty increases over time. -
The game can be paused and resumed correctly.

## Phase 3 --- Combat Depth

Tasks: - Add remaining enemy archetypes. - Add elite enemies. - Add dash
and ultimate. - Add status effects. - Add ability synergies and
evolution. - Add damage numbers and visual effects.

Acceptance criteria: - Different builds produce noticeably different
combat. - Attack feedback is readable. - Cooldowns and damage
calculations are deterministic and testable.

## Phase 4 --- Stage Progression

Tasks: - Add three connected encounter regions. - Add region-specific
enemies and hazards. - Add Guardian encounter. - Add portal
progression. - Add multi-phase final boss.

Acceptance criteria: - A complete Classic run can progress from the
first region to the final boss. - Boss attacks are telegraphed and
avoidable. - Stage transitions work reliably.

## Phase 5 --- Meta Progression

Tasks: - Add Essence rewards. - Add permanent upgrades. - Add creature
unlocks. - Add collection interface. - Add save/load and migration
logic. - Add run statistics.

Acceptance criteria: - Progress persists across reloads. - Failed runs
still provide meaningful progression. - Save data survives schema
upgrades through migrations.

## Phase 6 --- Polish and Optimization

Tasks: - Improve models and animations. - Add sound and music. - Improve
visual effects and UI. - Profile CPU, GPU, memory, and frame time. -
Tune spawn density and difficulty. - Add accessibility and settings
options. - Test multiple browsers and screen sizes.

Acceptance criteria: - Stable, enjoyable gameplay. - Target 60 FPS on a
modern desktop in the representative stress test. - Graceful degradation
when performance is limited. - No major progression or save-data bugs.

## Phase 7 --- Expansion

Possible additions: - More creatures. - More regions. - More abilities
and evolutions. - Challenge Mode. - Achievements. - Cooperative
multiplayer. - Server accounts and cloud saves.

Do not begin this phase until the single-player MVP is stable.

------------------------------------------------------------------------

# 22. Testing Strategy

Test game rules independently of rendering wherever possible.

Unit tests: - Damage calculation. - Cooldown timing. - Target
selection. - Experience thresholds. - Upgrade eligibility. - Evolution
requirements. - Status effect stacking. - Boss phase transitions. - Save
migrations.

Integration tests: - Enemy spawn → combat → death → reward. - XP
collection → level-up → upgrade application. - Guardian defeat → portal
unlock → stage transition. - Run completion → reward calculation →
persistent save.

Browser tests: - Start a run. - Move and attack. - Select an upgrade. -
Pause and resume. - Complete a basic encounter. - Reload and verify
persistent progression.

Performance tests: - Representative enemy population. - Projectile-heavy
combat. - Dense particle effects. - Long-running session and memory
behavior.

------------------------------------------------------------------------

# 23. Development Rules for AI Coding Agents

1.  Read this entire specification before implementing.
2.  Work in the roadmap order and implement one phase at a time.
3.  Do not generate the entire game in one response or one large code
    change.
4.  Keep simulation logic independent of React and Three.js rendering.
5.  Do not use React state for per-frame entity simulation.
6.  Use data-driven definitions for characters, enemies, abilities,
    upgrades, and stages.
7.  Use object pooling for high-churn entities and effects.
8.  Use spatial partitioning for nearby-enemy and collision queries.
9.  Keep systems small, testable, and independently understandable.
10. Do not add multiplayer until the single-player simulation is stable.
11. Do not use copyrighted or recognizable derivative franchise assets.
12. Do not create fake buttons or placeholder interactions and claim
    they work.
13. After each phase, run the application and relevant tests.
14. Report completed functionality, known limitations, and next steps
    honestly.
15. Update this document when a deliberate architectural decision
    changes.

------------------------------------------------------------------------

# 24. First AI Coding Agent Prompt

Use this prompt to begin implementation:

> Read the complete PROJECT: HORDEN Game Design Document.
>
> We are beginning Phase 0 and Phase 1 only.
>
> Before coding: 1. Analyze the requirements. 2. Propose the initial
> project architecture. 3. Define the folder structure needed for Phase
> 0 and Phase 1. 4. Explain the boundaries between React UI, game
> simulation, rendering, and physics. 5. Define the game loop and entity
> representation. 6. Identify likely performance risks.
>
> Then implement the project foundation and core prototype.
>
> Technical requirements: - Vite, React, and TypeScript. - Three.js and
> React Three Fiber. - A dedicated TypeScript game simulation
> independent of React rendering. - A fixed-timestep simulation loop
> with render interpolation. - A lightweight ECS or equivalent
> data-oriented entity architecture. - Zustand for UI/application state,
> not per-frame entity state. - Rapier only where physical interactions
> justify it. - Basic automated tests for simulation rules.
>
> Implement: - A playable 3D arena. - One original creature. -
> Responsive third-person movement. - Camera control. - One enemy
> archetype with basic pursuit AI. - One automatically triggered
> attack. - Health, damage, and enemy death. - Basic enemy spawning.
>
> Do not implement later-phase features yet.
>
> Do not use placeholder buttons for unfinished functionality.
>
> After implementation: - Run the application. - Run tests and type
> checks. - Verify the core gameplay loop. - Report what works, what is
> incomplete, and any architectural trade-offs.
>
> Do not proceed to Phase 2 until Phase 1 is functional.

------------------------------------------------------------------------

# 25. Definition of Success

The MVP is successful when a player can:

1.  Open the game in a desktop browser.
2.  Select a creature.
3.  Enter a 3D arena.
4.  Move, jump, and dash responsively.
5.  Fight automatically attacking enemies.
6.  Collect experience.
7.  Make meaningful upgrade choices.
8.  Build a synergistic ability combination.
9.  Defeat a Guardian and progress through regions.
10. Challenge and defeat a final boss.
11. Earn persistent currency and upgrades.
12. Return later and continue with saved progression.

**Final objective:** Deliver a polished, browser-playable 3D survivor
roguelite with responsive movement, satisfying automatic combat,
meaningful ability combinations, progressive difficulty, boss
encounters, original creature collection, and long-term progression.

