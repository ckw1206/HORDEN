# Common Design Pitfalls

## Risks specific to an isometric action roguelite RPG

| Pitfall | Why it hurts | Mitigation |
|---|---|---|
| Floaty movement | Action combat feels imprecise | Tune acceleration, turning, buffering, and animation response |
| Unreadable isometric scenes | Players miss enemies or attacks | Use occlusion rules, silhouette contrast, telegraphs, and effect limits |
| Screen clutter | Damage numbers and effects obscure danger | Establish effect hierarchy and density budgets |
| Unfair off-screen attacks | Death feels unavoidable | Control spawn positions, camera framing, and warning cues |
| Repetitive ability rotations | Combat becomes routine | Give abilities distinct tactical roles and meaningful modifiers |
| Loot overload | Players spend more time sorting than playing | Reduce junk drops and improve comparison/dismantling |
| Stat-only itemization | Builds feel interchangeable | Use unique effects and skill interactions |
| Excessive permanent power | Progression trivializes challenge | Favor horizontal unlocks and bounded vertical upgrades |
| Randomness without agency | Players feel unlucky rather than challenged | Offer choices, routes, and controlled rerolls |
| Procedural rooms without pacing | Dungeons feel incoherent | Generate from authored templates and pacing constraints |
| Co-op enemy-health inflation | Multiplayer becomes a damage sponge | Scale encounter composition and mechanics |
| Co-op visual chaos | Multiple players and effects hide combat tells | Assign effect priorities and per-player visual clarity |
| Co-op-only mechanics | Solo players feel disadvantaged | Ensure every core encounter has a solo-readable solution |
| Premature networking | Multiplayer complexity slows core iteration | Prototype solo first; validate architecture with a focused network spike |
| Single-player assumptions in architecture | Co-op requires invasive rewrites | Model player ownership, damage events, loot, and run state cleanly |
| Too many currencies | Economy becomes opaque | Give each currency one clear purpose |
| Scope explosion | Content production overwhelms the team | Prove a small vertical slice before expanding |

## Playtest questions

- Does movement feel precise at the chosen camera angle?
- Can players identify every dangerous attack in a crowded room?
- Can players understand why they took damage?
- Do different builds change positioning and timing decisions?
- Is loot exciting without creating excessive inventory work?
- Does room order create a satisfying rise in tension?
- Does a failed run still feel worthwhile?
- Does the game remain readable with two players?
- Can co-op encounters be solved through coordination rather than raw damage?
- Is solo play still balanced if co-op is added later?
