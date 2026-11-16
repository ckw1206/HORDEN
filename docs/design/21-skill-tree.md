# 21 — Class skill tree

**Status:** designed for P4 (`15-roadmap.md` §13), not built. Every value is owner-to-confirm
(`DECISIONS.md` D-464, D-465).
**Owner layer(s):** L1 `content` (tree graphs, keystones), L3 `services/save` (allocations),
L5 `ui` (the Tree screen), L6 `app` (the run-start fold).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` §20 and §22 (every number),
`05-progression-meta.md` §20, `12-save.md` §16, `08-ui-ux.md` §16.
**Rule IDs owned:** none. Every number is in `01-core-rules.md` §22 and cited by ID.

## 1. Purpose

A per-class passive tree, bought between runs with Essence and saved to the profile (owner
decision (b), D-460). It is a meta layer: the in-run level-up and round-end cards are unchanged
(R-9.8, R-19.9). A node is a small stat bump, a notable bundle or a keystone that changes a rule
with a drawback (R-22.6, R-22.7). The point cap (R-22.2) keeps a tree from being completed, so
the build is a choice; the respec (R-22.4) lets the player change it.

## 2. Graph model

`SkillTreeDef { id, classId, startNodeId, nodes }`. A node is
`{ id, kind: "start" | "small" | "notable" | "keystone", displayName, x, y, links, entries?, keystoneId? }`:
`x` and `y` are layout coordinates for the Tree screen only (no sim meaning), `links` are node
ids, `entries` are stat entries (`{ stat, value }`, the value in stat units, sized by R-22.5 and
R-22.6), and `keystoneId` names an R-22.7 effect. Validation is R-22.1 and R-22.6, plus: ids
unique, every link names a node of the same tree, and a node's kind matches its payload (entries on
small and notable nodes only, `keystoneId` on keystones only).

## 3. The three trees

Each tree has three branches leaving the start node. Two branches run past three notables to a
keystone; the third holds two notables and no keystone. Counts per class are R-22.1's: 11 + 11 + 8
small nodes, 3 + 3 + 2 notables, two keystones. Neighbouring branches are cross-linked at their
fourth and eighth small nodes, so a build can bend from one branch into the next.

| Class | Branch | Theme | Notables (12 BP each) | Keystone |
|---|---|---|---|---|
| Archer | Quickdraw | basic-attack speed and crit | Steady Draw, Nocking Rhythm, Hawk's Eye | `hair_trigger` |
| Archer | Stormfall | area and elemental arrows | Volley Discipline, Sky Rain, Stormfletcher | `scattershot` |
| Archer | Windrunner | move speed, evasion, health | Light Feet, Second Wind | — |
| Mage | Pyreheart | area damage, Fire | Kindled Mind, Wildfire Sigil, Searing Halo | `overcharge` |
| Mage | Rimeweaver | Water and Earth, status chance | Deep Chill, Creeping Rot, Still Waters | `lingering_hex` |
| Mage | Ward | health, damage reduction, regen | Inner Hearth, Mirror Skin | — |
| Warrior | Wildfury | basic-attack speed and damage | Tempered Edge, Rising Fury, Heavy Hands | `bloodrush` |
| Warrior | Ironbark | health and damage reduction | Old Growth, Barkskin, Unbroken | `bulwark_stance` |
| Warrior | Earthshaker | area damage, Earth | Quaking Step, Fault Lines | — |

A notable's entries come from its branch's theme stats and sum to `TREE_NOTABLE_BP` (R-22.6). A
small node's one entry is a theme stat at `TREE_SMALL_NODE_BP`. The content pass authors the node
records; the validator holds them to these budgets.

## 4. Cost, worked

R-22.3 prices the `n`-th node (0-based, start excluded) at `TREE_KIND_MULT[kind] × (30 + 10n)`.
Buying small nodes only, the first costs 30, the tenth 120, the twenty-fourth 260, and all 24 cost
`24 × 30 + 10 × (0 + … + 23) = 3,480` Essence. A path that takes three notables and one keystone
among its 24 nodes costs more, because each notable doubles and the keystone triples its slot's
price. A full tree per class is priced near the laboratory's maximum of one or two upgrades
(R-15.5), so the tree is a long goal and the laboratory stays worth buying.

## 5. Respec

R-22.4: one button per class at camp, behind a confirm dialog that names the refund. It clears
every node but the start and refunds `TREE_RESPEC_REFUND_PCT` of that class's spent Essence. The
profile keeps a per-class `spent` counter so the refund never re-derives prices (`12` §16).

## 6. Into a run

At launch `app/run` hands the class's allocated node ids and its equipped items, as plain data,
to a pure fold in `sim/build` (headless-testable), which folds the allocated nodes into `RunConfig.buildEntries` and
`RunConfig.keystones` with the equipped gear (R-22.8): entries are summed per stat key, the
tree-and-gear sum is clamped by R-22.8, and the keystones are listed in ascending id. The sim reads
only those two frozen fields. Keystone effects are registry factories in `sim` keyed by
`keystoneId`; `scattershot`'s projectile add and `lingering_hex`'s duration factor are read where
the basic attack fires and where a status is applied. Allocating or resetting the tree never
touches a run in progress (the tree is camp-only, R-22.2).

## 7. Module placement

| Module | Holds | Layer |
|---|---|---|
| `content/skill-trees` | the three tree records, the keystone ids, validation | L1 |
| `sim/build` | the pure tree-and-gear fold, the R-22.8 clamp, the keystone effect registry | L2 |
| `services/save` | the `skillTrees` domain and its migration step | L3 |
| `ui/hub/tree` | the Tree screen | L5 |
| `app/run` | reads the save and hands the fold its inputs; writes the result into `RunConfig` | L6 |
