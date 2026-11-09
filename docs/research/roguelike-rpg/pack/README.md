# Isometric Action Roguelite RPG — Research Pack

A research starter pack for an **isometric, real-time action roguelite RPG** with dungeon-based runs, hybrid progression, and a single-player launch designed to support co-op later.

## Confirmed design decisions

| Dimension | Direction |
|---|---|
| Combat | Real-time action |
| Perspective | Isometric |
| Progression | Hybrid: permanent progression plus run-specific builds |
| World | Dungeon-focused, room/zone-based runs |
| Multiplayer | Single-player and co-op; prioritize single-player launch while planning for co-op |

## Contents

| File | Purpose |
|---|---|
| [01 — Updated feature priorities](01-feature-priorities.md) | Revised P0–P3 priorities for the selected direction |
| [02 — Reference games](02-reference-games.md) | Complementary references and systems to study |
| [03 — Deep-dive systems](03-deep-dive-systems.md) | Combat, isometric readability, loot, runs, progression, co-op |
| [04 — Common design pitfalls](04-common-design-pitfalls.md) | Risks specific to action/isometric/dungeon/co-op design |
| [05 — Research methodology](05-research-methodology.md) | Shared standards and scoring rubric |
| [06 — Agent 1: Market and competitors](research-agents/agent-1-market-competitors.md) | Market and competitor research |
| [07 — Agent 2: Combat and character systems](research-agents/agent-2-combat-character.md) | Action combat, classes, abilities, build balance |
| [08 — Agent 3: Loot and build synergies](research-agents/agent-3-loot-builds.md) | Equipment, affixes, synergies, co-op item rules |
| [09 — Agent 4: Roguelike and dungeon systems](research-agents/agent-4-runs-dungeons.md) | Dungeon structure, generation, encounter pacing |
| [10 — Agent 5: Progression and economy](research-agents/agent-5-progression-economy.md) | Hybrid progression, hub, resources, co-op progression |
| [11 — Agent 6: Player experience and UX](research-agents/agent-6-player-experience-ux.md) | Isometric UX, combat readability, inventory, co-op UX |
| [12 — Agent 7: Technical architecture](research-agents/agent-7-technical-architecture.md) | Single-player architecture with future co-op readiness |
| [13 — Proposed game direction](08-proposed-game-direction.md) | Updated concept and vertical-slice scope |
| [14 — Open design decisions](09-open-design-decisions.md) | Remaining choices to resolve |

## Priority legend

- **P0 — Core foundation:** Required for a compelling playable loop or an architectural constraint that is expensive to retrofit.
- **P1 — High value:** Strongly improves depth, variety, or launch quality.
- **P2 — Expansion:** Valuable after the core loop is proven.
- **P3 — Optional:** Expensive or niche; defer unless it supports a clear differentiator.

## Critical scope principle

Build and validate a polished single-player vertical slice first. However, avoid hard-coding single-player assumptions into core gameplay entities, combat events, item ownership, dungeon state, or save models. Co-op should be a deliberate second milestone, not an afterthought and not a reason to over-engineer the prototype.

All market and feature rankings are hypotheses. Agents must validate them with current evidence, player feedback, prototype tests, and production estimates.
