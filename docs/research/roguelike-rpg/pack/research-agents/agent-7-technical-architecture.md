# Agent 7 — Technical Architecture and Co-op Readiness

## Mission

Propose a maintainable architecture for an isometric action roguelite RPG that ships single-player first and can add co-op without a major rewrite.

## Research areas

- Engine and platform assumptions.
- Isometric movement, navigation, collision, and camera.
- Data-driven definitions for items, skills, enemies, rooms, and effects.
- Combat event model and damage attribution.
- Player ownership, summons, projectiles, status effects, and loot ownership.
- Procedural dungeon generation and seeded runs.
- Save data and progression persistence.
- Networking options and authority model for future co-op.
- Replication of movement, combat, enemy AI, and run state.
- Disconnect, reconnect, host migration, and drop-in/drop-out implications.
- Content authoring, validation, automated tests, and simulation.

## Questions

- Which single-player shortcuts would make co-op expensive later?
- Should combat simulation be designed around authoritative state from the beginning?
- Which events need stable ownership/source identifiers?
- How should random seeds and loot rolls be handled?
- What is the minimum technical spike needed to validate co-op feasibility?
- Which systems can remain single-player-only until the co-op milestone?

## Deliverable

1. High-level architecture diagram.
2. Core entity and ownership model.
3. Combat/effect event model.
4. Procedural generation and seed strategy.
5. Save and persistence design.
6. Co-op networking options and trade-offs.
7. Minimal co-op feasibility spike plan.
8. Technical risks and dependencies.
9. MVP implementation sequence.

Do not implement matchmaking, social systems, or full multiplayer infrastructure before the solo vertical slice proves the core game. Do avoid hard-coding single-player assumptions into core simulation and persistence models.
