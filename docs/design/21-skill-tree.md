# 21 — Class skill tree

**Status:** built in branch B5 (the skills the nodes name are built in B3, `04` §15): the tree records, validator, allocation rules, heartwood registry and effects, the run-start fold, the `skillTrees` save domain with its `1.2 → 1.3` migration, the hash fold and the Tree tab (redesigned in D-545, §8). Every value is owner-to-confirm
(`DECISIONS.md` D-464, D-465); the names are decided (D-473).
**Owner layer(s):** L1 `content` (tree graphs, heartwoods), L3 `services/save` (allocations),
L5 `ui` (the Tree screen), L6 `app` (the run-start fold).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` §20 and §22 (every number),
`05-progression-meta.md` §20, `12-save.md` §16, `08-ui-ux.md` §16.
**Rule IDs owned:** none. Every number is in `01-core-rules.md` §22 (R-22.10, R-22.11 for the screen) and cited by ID.

## 1. Purpose

A per-class passive tree, bought between runs with Essence and saved to the profile (owner
decision (b), D-460). It is a meta layer: the in-run level-up and round-end cards are unchanged
(R-9.8, R-19.9). A node is a small stat bump, a bloom bundle or a heartwood that changes a rule
with a drawback (R-22.6, R-22.7). The point cap (R-22.2) keeps a tree from being completed, so
the build is a choice; the respec (R-22.4) lets the player change it.

## 2. Graph model

`SkillTreeDef { id, classId, startNodeId, nodes }`. A node is
`{ id, kind: "start" | "bud" | "bloom" | "heartwood", displayName, x, y, links, entries?, heartwoodId? }`:
`x` and `y` are layout coordinates for the Tree screen only (no sim meaning), `links` are node
ids, `entries` are stat entries (`{ stat, element?, value }`, `element` set exactly for `elementPct`, the value in stat units, sized by R-22.5 and
R-22.6), and `heartwoodId` names an R-22.7 effect. Validation is R-22.1 and R-22.6, plus: ids
unique, every link names a node of the same tree, and a node's kind matches its payload (entries on
bud and bloom nodes only, `heartwoodId` on heartwoods only).

## 3. The three trees

### 3.1 Shape and layout

Each tree has three branches leaving the start node. Two branches run past three blooms to a
heartwood; the third holds two blooms and no heartwood. Counts per class are R-22.1's: 11 + 11 + 8
bud nodes, 3 + 3 + 2 blooms, two heartwoods. Each branch is a chain in this order (`b` bud,
`l` bloom, `h` heartwood):

- heartwood branch: `b1 b2 b3 l1 b4 b5 b6 l2 b7 b8 b9 l3 b10 b11 h` (the heartwood is 15 links from
  the start, past R-22.1's minimum depth);
- third branch: `b1 b2 b3 l1 b4 b5 b6 b7 l2 b8`.

The start node links to every branch's `b1`. Neighbouring branches (first↔second, second↔third,
third↔first) are cross-linked at their `b4` nodes and at their `b8` nodes, six cross-links in all, so
a build can bend from one branch into the next. Node ids are `<class>_<branch>_b<k>`,
`<class>_<branch>_l<k>`, and the heartwood's own id (R-22.7); the start node is `<class>_start`.
Layout coordinates are presentation only: branch `i` (0, 1, 2 in table order) points at
`90° + 120° × i`, and the `k`-th node of its chain sits `k` layout units from the start along it.

### 3.2 Branches and bud nodes

A bud node's one entry is its branch's theme stats in rotation: `b1` takes the first stat, `b2`
the second, and so on, wrapping. Its value is `TREE_BUD_BP` (R-22.6) times the stat's R-22.5
weight. Its display name is the stat's label (§3.5).

| Class | Branch id | Name | zh-Hant | Theme stats, in rotation |
|---|---|---|---|---|
| Archer | `quickdraw` | Quickdraw | 迅弦 | `basicAttackSpeedPct`, `critChance`, `basicAttackDamagePct` |
| Archer | `skysquall` | Skysquall | 驟雨 | `areaDamagePct`, `elementPct` Fire, `elementPct` Water, `elementPct` Lightning, `elementPct` Earth |
| Archer | `driftwind` | Driftwind | 漂風 | `moveSpeedPct`, `evadeChance`, `maxHealthPct`, `dashRechargePct` |
| Mage | `pyreheart` | Pyreheart | 焚心 | `areaDamagePct`, `elementPct` Fire, `skillCooldownPct` |
| Mage | `rimeweaver` | Rimeweaver | 織霜 | `elementPct` Water, `elementPct` Earth, `skillCooldownPct` |
| Mage | `ward` | Ward | 秘護 | `maxHealthPct`, `damageReduction`, `healthRegenPerSecond` |
| Warrior | `wildfury` | Wildfury | 狂野 | `basicAttackSpeedPct`, `basicAttackDamagePct`, `critMultiplier` |
| Warrior | `mossguard` | Mossguard | 苔盾 | `maxHealthPct`, `damageReduction`, `maxHealthFlat` |
| Warrior | `quakeroot` | Quakeroot | 震根 | `areaDamagePct`, `elementPct` Earth, `damagePct` |

### 3.3 Blooms

Each bloom's entries, in budget points; each value is BP × the stat's R-22.5 weight, and every row
sums to `TREE_BLOOM_BP`.

| Class | Branch | Slot | Name | zh-Hant | Entries (BP) |
|---|---|---|---|---|---|
| Archer | quickdraw | l1 | Steady Draw | 穩弦 | `basicAttackSpeedPct` 8, `critChance` 4 |
| Archer | quickdraw | l2 | Nocking Rhythm | 搭箭律動 | `basicAttackSpeedPct` 6, `basicAttackDamagePct` 6 |
| Archer | quickdraw | l3 | Far Sight | 遠望 | `critChance` 6, `critMultiplier` 6 |
| Archer | skysquall | l1 | Volley Discipline | 齊射紀律 | `areaDamagePct` 8, `damagePct` 4 |
| Archer | skysquall | l2 | Sky Rain | 天降箭雨 | `areaDamagePct` 6, `skillCooldownPct` 6 |
| Archer | skysquall | l3 | Stormfletcher | 風暴箭匠 | `elementPct` Lightning 6, `elementPct` Fire 3, `elementPct` Water 3 |
| Archer | driftwind | l1 | Windborne | 乘風 | `moveSpeedPct` 6, `dashRechargePct` 6 |
| Archer | driftwind | l2 | Second Wind | 再起之息 | `maxHealthPct` 6, `healthRegenPerSecond` 6 |
| Mage | pyreheart | l1 | Kindled Mind | 燃念 | `areaDamagePct` 8, `skillCooldownPct` 4 |
| Mage | pyreheart | l2 | Wildfire Sigil | 野火印記 | `elementPct` Fire 8, `areaDamagePct` 4 |
| Mage | pyreheart | l3 | Searing Halo | 灼光環 | `areaDamagePct` 6, `damagePct` 6 |
| Mage | rimeweaver | l1 | Deep Chill | 深寒 | `elementPct` Water 8, `skillCooldownPct` 4 |
| Mage | rimeweaver | l2 | Creeping Rot | 蔓生腐蝕 | `elementPct` Earth 8, `damagePct` 4 |
| Mage | rimeweaver | l3 | Still Waters | 靜水 | `skillCooldownPct` 8, `maxHealthPct` 4 |
| Mage | ward | l1 | Inner Hearth | 內爐 | `maxHealthPct` 6, `healthRegenPerSecond` 6 |
| Mage | ward | l2 | Mirror Skin | 鏡膚 | `damageReduction` 8, `evadeChance` 4 |
| Warrior | wildfury | l1 | Whetted Edge | 磨鋒 | `basicAttackDamagePct` 8, `critChance` 4 |
| Warrior | wildfury | l2 | Rising Fury | 怒火漸燃 | `basicAttackSpeedPct` 8, `damagePct` 4 |
| Warrior | wildfury | l3 | Heavy Hands | 沉手 | `basicAttackDamagePct` 6, `critMultiplier` 6 |
| Warrior | mossguard | l1 | Old Growth | 古木 | `maxHealthPct` 8, `healthRegenPerSecond` 4 |
| Warrior | mossguard | l2 | Barkhide | 樹皮甲 | `damageReduction` 8, `maxHealthFlat` 4 |
| Warrior | mossguard | l3 | Unbroken | 不屈 | `maxHealthPct` 6, `damageReduction` 6 |
| Warrior | quakeroot | l1 | Quaking Step | 震步 | `areaDamagePct` 8, `moveSpeedPct` 4 |
| Warrior | quakeroot | l2 | Fault Lines | 地裂紋 | `elementPct` Earth 6, `areaDamagePct` 6 |

### 3.4 Heartwoods

The heartwood of each heartwood branch, effects in R-22.7:

| Class | Branch | Heartwood id | Name | zh-Hant |
|---|---|---|---|---|
| Archer | quickdraw | `hair_trigger` | Hair Trigger | 一觸即發 |
| Archer | skysquall | `splinterfletch` | Splinterfletch | 裂羽 |
| Mage | pyreheart | `overcharge` | Overcharge | 超載 |
| Mage | rimeweaver | `lingering_hex` | Lingering Hex | 纏咒 |
| Warrior | wildfury | `sapfury` | Sapfury | 樹液狂怒 |
| Warrior | mossguard | `bulwark_stance` | Bulwark Stance | 壁壘架勢 |

The start node is named for its class: Archer's Mark (弓手印記), Mage's Mark (法師印記), Warrior's Mark
(戰士印記).

### 3.5 Stat labels

The one label set for bud nodes, blooms and item lines, tooltips and the Armory (`08` §16). The
zh-Hant terms follow `localization-zh-hant.md` §2.1 (爆擊, 攻擊速度, 冷卻, 範圍傷害, 生命值上限,
移動速度) and its §7.

| Stat key | Label | zh-Hant |
|---|---|---|
| `damagePct` | Damage | 傷害 |
| `maxHealthPct` | Max HP % | 生命值上限 % |
| `maxHealthFlat` | Max HP | 生命值上限 |
| `moveSpeedPct` | Movement Speed | 移動速度 |
| `critChance` | Crit Rate | 爆擊率 |
| `critMultiplier` | Crit Damage | 爆擊傷害 |
| `basicAttackDamagePct` | Basic Attack Damage | 普攻傷害 |
| `basicAttackSpeedPct` | Attack Speed | 攻擊速度 |
| `skillCooldownPct` | Cooldown Reduction | 冷卻縮減 |
| `areaDamagePct` | Area Damage | 範圍傷害 |
| `elementPct` Fire / Water / Lightning / Earth | Fire / Water / Lightning / Earth Damage | 火焰 / 水 / 雷電 / 大地傷害 |
| `damageReduction` | Damage Reduction | 傷害減免 |
| `healthRegenPerSecond` | HP Regen | 生命回復 |
| `pickupRadiusPct` | Pickup Radius | 拾取範圍 |
| `evadeChance` | Evasion | 閃避率 |
| `dashRechargePct` | Dash Recharge | 衝刺充能 |

## 4. Cost, worked

R-22.3 prices the `n`-th node (0-based, start excluded) at `TREE_KIND_MULT[kind] × (30 + 10n)`.
Buying bud nodes only, the first costs 30, the tenth 120, the twenty-fourth 260, and all 24 cost
`24 × 30 + 10 × (0 + … + 23) = 3,480` Essence. A path that takes three blooms and one heartwood
among its 24 nodes costs more, because each bloom doubles and the heartwood triples its slot's
price. A full tree per class is priced near the laboratory's maximum of one or two upgrades
(R-15.5), so the tree is a long goal and the laboratory stays worth buying.

## 5. Respec

R-22.4: one button per class at camp, behind a confirm dialog that names the refund. It clears
every node but the start and refunds `TREE_RESPEC_REFUND_PCT` of that class's spent Essence. The
profile keeps a per-class `spent` counter so the refund never re-derives prices (`12` §16).

## 6. Into a run

At launch `app/run` hands the class's allocated node ids and its equipped items, as plain data,
to a pure fold in `sim/build` (headless-testable), which folds the allocated nodes into `RunConfig.buildEntries` and
`RunConfig.heartwoods` with the equipped gear (R-22.8): entries are summed per stat key, the
tree-and-gear sum is clamped by R-22.8 (a heartwood's stat entries are inside the clamp, its
non-stat effect is not), and the heartwoods are listed in ascending id. The sim reads
only those two frozen fields. Heartwood effects are registry factories in `sim` keyed by
`heartwoodId`; `splinterfletch`'s projectile add and `lingering_hex`'s duration factor are read where
the basic attack fires and where a status is applied. Allocating or resetting the tree never
touches a run in progress (the tree is camp-only, R-22.2).

## 7. Module placement

| Module | Holds | Layer |
|---|---|---|
| `content/skill-trees` | the three tree records, the heartwood ids, validation | L1 |
| `sim/build` | the pure tree-and-gear fold and the R-22.8 clamp | L2 |
| `sim/heartwoods` | the heartwood effect registry (one record file per effect) | L2 |
| `services/save` | the `skillTrees` domain and its migration step | L3 |
| `ui/hub/tree` | the Tree screen | L5 |
| `app/run` | reads the save and hands the fold its inputs; writes the result into `RunConfig` | L6 |

## 8. The Tree screen (D-545)

Code: `src/ui/hub/tree/`. Rules: R-22.10 (what is drawn), R-22.11 (zoom and pan).

**Layout.** `tree-layout` reads the record's links only. Breadth-first distance from the start node gives each node its depth; a link between equal depths is a bridge, any other a chain step; each subtree under a neighbour of the start node is a lane. The lane with the fewest nodes goes in the middle: with the shape of §3.1 the two outer lanes are the heartwood branches, every adjacent-lane bridge is a straight line, and the one bridge between the outer lanes (the third↔first cross-link of §3.1) arcs under the short lane's node, so it never meets a node. Depth runs across a landscape view and down a portrait one (`orientationFor`). A lane's name sits on the outside of its first node (the middle lane's on the near side), the start node's and each heartwood's name outside the line they end, and each rank counter on the node's lower-right shoulder, where no link leaves. The record's `x`/`y` (§2) are no longer read by the screen.

**Why lanes and not the radial spokes of §3.1's coordinates.** The three chains differ in length (15, 15 and 10 nodes), so a radial layout is lopsided by construction and leaves most of a rectangular panel empty, which is what the screen was criticised for. Lanes fill the panel, make each direction a readable column or row with its own name and progress, and put the interweaving where it belongs, at the bridges. The graph (counts, links, depths) is unchanged.

**Tiers and icons.** Start and heartwoods are octagons, blooms rounded squares, buds circles, at three radii. Icons are original 1-bit pixel art (`tree-icons`): 12 × 12 stat glyphs as character art, 16 × 16 emblems for the three start marks and six heartwoods rasterised at load from a few shapes. A bud draws its stat's glyph; a bloom draws its first stat's glyph with its second stat as a badge, so every distinct skill has its own icon. Nothing is third-party, so there is no licence file.

**Camera.** `tree-camera` maps world to screen with `screen = world × scale + offset`, every function returning a clamped camera. `tree-canvas` wires wheel, pointer drag, two-pointer pinch and the keys of R-22.11 to it.

**Persistence and reset.** Unchanged from §5 and `12` §16: the port writes the allocation and the `essenceSpent` counter on every action, the screen re-reads the profile after each, and a reload shows the saved tree. The save version does not change. **Reset tree** is R-22.4 behind a confirm that names the refund. **Refund node** is shown disabled with the rule's reason: R-22.4 refunds only a whole-tree reset.

| Module | Holds | Layer |
|---|---|---|
| `ui/hub/tree/tree-layout` | lanes, tiers, links, labels and bounds | L5, pure |
| `ui/hub/tree/tree-camera` | zoom, pan, fit and clamp | L5, pure |
| `ui/hub/tree/tree-icons` | the pixel icon set and each node's icon | L5, pure |
| `ui/hub/tree/tree-canvas` | the pannable SVG graph | L5 |
| `ui/hub/tree/tree-view`, `skill-tree` | the view-model and the screen | L5 |
