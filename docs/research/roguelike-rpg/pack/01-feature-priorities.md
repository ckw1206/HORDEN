# Updated Feature Priorities

## Selected game direction

**Isometric real-time action roguelite RPG**, focused on dungeon runs, meaningful build customization, randomized loot, hybrid progression, and planned co-op.

The launch target is single-player. The architecture should keep a future co-op mode feasible without implementing full networking in the first prototype.

## P0 — Core gameplay and expensive-to-retrofit foundations

| Priority | Feature | Required direction | Why it is P0 |
|---:|---|---|---|
| 1 | Action combat | Responsive movement, attacks, abilities, dodge/defense, hit reactions | The moment-to-moment game must feel excellent |
| 2 | Isometric camera and readability | Camera behavior, occlusion, targeting, telegraphs, screen-space clarity | Perspective affects every encounter and asset |
| 3 | Enemy combat language | Distinct roles, readable windups, fair hitboxes, clear damage feedback | Action combat depends on player understanding |
| 4 | Build system | Classes/archetypes, active skills, passives, status effects, synergies | Core source of RPG identity and replayability |
| 5 | Loot and equipment | Weapons, armor, accessories, affixes, unique effects | Main reward and build-shaping loop |
| 6 | Dungeon run loop | Room/zone sequence, rewards, events, elites, boss, run outcome | Defines the roguelite structure |
| 7 | Hybrid progression | Persistent unlocks and bounded permanent power plus temporary run builds | Gives failure and repeated runs long-term meaning |
| 8 | Data-driven, co-op-aware core model | Player entities, damage ownership, effects, loot ownership, run state, save boundaries | Retrofitting multiplayer assumptions can be costly |

### Action-combat acceptance criteria

- Movement and attacks feel responsive at the target frame rate.
- Dodge, block, or other defensive actions have consistent rules.
- Enemy attacks have readable anticipation and recovery.
- Hitboxes and damage feedback are understandable.
- Abilities have distinct tactical purposes.
- Builds change how players approach encounters, not only damage numbers.

### Isometric acceptance criteria

- Player and enemy silhouettes remain readable in crowded scenes.
- Important enemies and telegraphs are not hidden by scenery or effects.
- Occlusion/fade rules are consistent.
- Target selection works with the chosen input method.
- Camera framing supports both solo play and a future shared co-op camera.
- Effects and UI do not obscure critical combat information.

## P1 — High-value launch depth

| Feature | Suggested implementation |
|---|---|
| Distinct classes | Start with 2–3 strongly differentiated classes |
| Skill specialization | Branching modifiers that change ability behavior |
| Elite enemies | Variants with new attack patterns or encounter rules |
| Dungeon events | Shops, treasure, recovery, bargains, NPC events |
| Boss encounters | Mechanics that test movement, timing, and build choices |
| Biome identity | Different enemy families, hazards, room art, and boss themes |
| Relics / run modifiers | Temporary effects that steer a build |
| Crafting and item services | Keep initial scope small: upgrade, dismantle, or one reroll mechanic |
| Difficulty tiers | Add enemy mechanics and encounter variation, not only health |
| Run summary | Show build, key choices, rewards, and cause of death where possible |

## P2 — Co-op milestone and larger expansions

| Feature | Suggested implementation |
|---|---|
| Online co-op | Add after single-player combat and run loop are validated |
| Co-op encounter scaling | Scale composition and mechanics, not just enemy health |
| Shared / individual loot rules | Test instanced loot first; decide trading separately |
| Revive and downed states | Add clear cooperative risk/reward |
| Party synergies | Skills and effects that reward coordination without requiring it |
| Hub upgrades | Persistent base or sanctuary progression |
| More classes and biomes | Expand after the initial content loop works |
| Companion system | Pets, summons, or mercenaries |
| NPC relationships and narrative | Build on proven hub/run cadence |
| Endgame modes | Endless, challenge modifiers, New Game+ |

## P3 — Optional or high-cost systems

- PvP and competitive arenas.
- Player trading and an economy.
- Mod support.
- Large-scale procedural narrative.
- Extensive settlement simulation.
- Cross-platform progression and complex social systems.

## Revised development order

1. Prototype isometric movement, camera, targeting, and one enemy.
2. Make one complete combat encounter feel excellent.
3. Add one class with a few active/passive build choices.
4. Add a small item pool with visible synergies.
5. Build one short dungeon from authored room templates.
6. Add a boss and a complete run outcome.
7. Add minimal hybrid meta-progression.
8. Test repeated runs and build variety.
9. Validate co-op assumptions with a technical spike.
10. Implement co-op only after the single-player loop is fun and stable.

## Prioritization rubric

Score features on player value, replayability, identity fit, implementation cost, technical risk, and co-op impact. A feature with low immediate player visibility may still be P0 if it prevents expensive architectural rework.
