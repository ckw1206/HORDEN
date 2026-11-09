# Proposed Game Direction

## Working concept

An **isometric real-time action roguelite RPG** centered on dungeon expeditions, responsive combat, build-defining loot, hybrid progression, and optional co-op as a planned expansion.

## Confirmed design decisions

| Dimension | Decision |
|---|---|
| Combat | Real-time action |
| Perspective | Isometric |
| Progression | Hybrid: persistent unlocks / bounded power plus run-specific builds |
| World | Dungeon-focused, room- or zone-based runs |
| Multiplayer | Single-player and co-op; single-player first |

## Core pillars

1. **Responsive action combat:** movement, attacks, abilities, and defense must feel precise.
2. **Isometric readability:** enemies, player silhouettes, telegraphs, loot, and effects remain clear.
3. **Build expression:** classes, skills, equipment, and status effects create distinct playstyles.
4. **Rewarding loot:** drops create decisions and can alter a run's direction.
5. **Replayable dungeons:** authored encounter templates, procedural sequencing, branching routes, elites, and bosses.
6. **Hybrid progression:** permanent unlocks give continuity while run-specific power preserves roguelite tension.
7. **Co-op potential:** encounters, ownership, and core gameplay entities are designed so co-op can be added without rewriting the game.

## Reference direction

Use Hades II for action feel and room pacing, Diablo IV for isometric presentation and ARPG itemization, Ravenswatch for isometric roguelite co-op, Children of Morta for persistent progression, and Last Epoch for skill/item build depth. Borrow systems selectively; do not combine every game's complexity.

## Initial vertical-slice scope

| System | Target |
|---|---:|
| Playable classes | 1 initially; architecture supports more |
| Weapons | 3–5 |
| Active abilities | 4–6 |
| Passive / skill modifiers | 8–12 |
| Equipment slots | 4–6 initially |
| Rarity tiers | 3 initially |
| Dungeon biomes | 1 |
| Room templates | 8–12 |
| Normal enemy archetypes | 4–6 |
| Elite enemies | 1–2 |
| Bosses | 1 |
| Random events | 3–5 |
| Build archetypes | 3 viable directions |

The vertical slice should be deliberately smaller than the eventual game. A polished complete loop is more valuable than a broad collection of unfinished systems.

## Development milestones

### Milestone 1 — Combat feel
- Isometric movement and camera.
- Targeting and basic attacks.
- Dodge or defensive action.
- One enemy with readable telegraphs.
- One compact encounter.

### Milestone 2 — Build and reward loop
- One playable class.
- A few active abilities and passive modifiers.
- Small equipment pool.
- Several meaningful item/skill synergies.
- Reward choice after encounters.

### Milestone 3 — Complete dungeon run
- Authored room templates assembled procedurally.
- Standard and elite encounters.
- One boss.
- Shop/event/recovery room.
- Victory and defeat outcomes.

### Milestone 4 — Hybrid progression
- Persistent resources.
- A small number of unlocks.
- Bounded permanent upgrades.
- Hub preparation and run restart.

### Milestone 5 — Co-op feasibility spike
- Validate player ownership and damage attribution.
- Test replicated movement/combat state with a minimal prototype.
- Test enemy targeting and telegraphs with two players.
- Evaluate camera and effect readability.
- Do not build full matchmaking or social systems yet.

### Milestone 6 — Co-op production
Proceed only after the solo loop is validated and the technical spike supports the intended scope.

## Success criteria

- Combat feels responsive and readable.
- Players can explain their build identity.
- Different runs lead to different tactical decisions.
- Loot choices are interesting and understandable.
- Procedural room sequences feel authored rather than arbitrary.
- Failure creates motivation to try again.
- Solo play is balanced and complete.
- A two-player test remains readable and creates meaningful cooperation.
