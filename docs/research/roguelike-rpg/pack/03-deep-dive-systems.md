# Deep-Dive Systems for the Selected Direction

## A. Isometric action combat

**Priority: P0**

Investigate:
- Movement acceleration, turning, and input buffering.
- Basic attack cadence, hit stop, hit reactions, and cancel windows.
- Dodge / evade / block / parry design.
- Targeting and aim assist for mouse/keyboard and controller.
- Area-of-effect telegraphs and projectile readability.
- Enemy windup, attack, recovery, and stagger states.
- Crowd control and status-effect feedback.
- Camera framing, occlusion, shadows, and silhouette contrast.

The combat prototype should answer whether the game is primarily position-and-timing driven, ability-rotation driven, or a hybrid.

## B. Isometric camera and presentation

**Priority: P0**

Key requirements:
- Consistent camera angle and zoom behavior.
- Occluding walls and props fade or become transparent predictably.
- Player, elites, boss tells, loot, and interactables remain visible.
- Effects do not hide danger indicators.
- Screen edges do not conceal enemies or projectiles unfairly.
- Controller and mouse targeting both feel reliable.
- Future co-op camera framing is considered early.

Test scenes with multiple enemies, overlapping effects, narrow corridors, pillars, stairs, and large bosses.

## C. Character and build system

**Priority: P0**

Potential components:
- 2–3 initial classes with distinct combat roles.
- Active abilities with clear functions: damage, mobility, defense, control, utility.
- Passive upgrades and skill modifiers.
- Attributes only where they create meaningful choices.
- Status effects such as burn, poison, bleed, freeze, shock, and weaken.
- Run-specific specialization choices.
- Interactions between skills, equipment, and status effects.

Example specialization:
`Warrior → Berserker / Guardian / Death Knight`

Decide whether specializations are permanent, run-specific, or hybrid.

## D. Loot and equipment

**Priority: P0**

Investigate:
- Weapon archetypes and attack patterns.
- Armor and accessory slots.
- Rarity tiers and affixes.
- Unique effects that modify skills or combat rules.
- Set bonuses, if they create interesting trade-offs.
- Run-specific relics versus persistent equipment.
- Drop cadence and reward presentation.
- Inventory comparison and dismantling.

For future co-op, research:
- Instanced loot versus shared drops.
- Whether loot is class-aware or fully random.
- Whether players can trade.
- How to prevent one player from monopolizing rewards.
- How item effects behave when multiple players apply them.

Do not implement trading by default; it creates economy, duplication, and balance complexity.

## E. Dungeon run structure

**Priority: P0**

Example lifecycle:
1. Hub preparation.
2. Select dungeon / difficulty / starting modifier.
3. Enter a sequence of authored combat and event rooms.
4. Choose routes and rewards.
5. Encounter elites and a boss.
6. Win, fail, or extract according to the chosen rules.
7. Return to hub and advance persistent progression.

Room types:
- Standard combat.
- Elite combat.
- Boss arena.
- Treasure.
- Shop.
- Recovery.
- NPC event.
- Curse or bargain.
- Secret room.
- Optional challenge room.

Use constrained procedural generation from hand-authored room templates. Preserve navigation clarity, encounter fairness, and pacing.

## F. Hybrid progression

**Priority: P0**

Persistent progression:
- Unlock classes, weapons, skills, regions, and NPC services.
- Add bounded permanent power where it helps onboarding.
- Use hub upgrades to unlock choices, not create endless chores.
- Keep run-specific power resets meaningful.

Run progression:
- Temporary relics, skill modifiers, buffs, and equipment.
- Build specialization through choices during the run.
- Escalating encounter challenge and reward quality.

Avoid making long-term success depend primarily on grinding permanent stats.

## G. Future co-op design

**Architecture consideration: P0; playable co-op milestone: P2**

Research early:
- Shared versus individual camera.
- Party formation and revive rules.
- Enemy targeting and threat behavior.
- Enemy count/composition scaling.
- Boss mechanics for multiple players.
- Friendly effects, collision, and body blocking.
- Loot ownership and reward fairness.
- Drop-in/drop-out behavior.
- Host migration and disconnect handling, if online co-op is selected.
- Persistent progression when playing with friends at different levels.

Co-op should add coordination and emergent moments, not simply multiply enemy health. Keep single-player viable and balanced.

## H. Technical and UX cross-cutting questions

- Can a run be reproduced from a seed for debugging?
- Are combat effects data-driven?
- Can designers author rooms and encounters without code changes?
- Are item and skill descriptions understandable?
- Can players understand damage sources and failure causes?
- Does the game remain readable with two or more players and many effects?
