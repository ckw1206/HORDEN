# 21 — Class skill tree

**Status:** designed for P4 (`15-roadmap.md` §13), not built. Every value is owner-to-confirm
(`DECISIONS.md` D-464, D-465); the names are decided (D-473).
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

### 3.1 Shape and layout

Each tree has three branches leaving the start node. Two branches run past three notables to a
keystone; the third holds two notables and no keystone. Counts per class are R-22.1's: 11 + 11 + 8
small nodes, 3 + 3 + 2 notables, two keystones. Each branch is a chain in this order (`S` small,
`N` notable, `K` keystone):

- keystone branch: `S1 S2 S3 N1 S4 S5 S6 N2 S7 S8 S9 N3 S10 S11 K` (the keystone is 15 links from
  the start, past R-22.1's minimum depth);
- third branch: `S1 S2 S3 N1 S4 S5 S6 S7 N2 S8`.

The start node links to every branch's `S1`. Neighbouring branches (first↔second, second↔third,
third↔first) are cross-linked at their `S4` nodes and at their `S8` nodes, six cross-links in all, so
a build can bend from one branch into the next. Node ids are `<class>_<branch>_s<k>`,
`<class>_<branch>_n<k>`, and the keystone's own id (R-22.7); the start node is `<class>_start`.
Layout coordinates are presentation only: branch `b` (0, 1, 2 in table order) points at
`90° + 120° × b`, and the `k`-th node of its chain sits `k` layout units from the start along it.

### 3.2 Branches and small nodes

A small node's one entry is its branch's theme stats in rotation: `S1` takes the first stat, `S2`
the second, and so on, wrapping. Its value is `TREE_SMALL_NODE_BP` (R-22.6) times the stat's R-22.5
weight. Its display name is the stat's label (§3.5).

| Class | Branch id | Name | zh-Hant | Theme stats, in rotation |
|---|---|---|---|---|
| Archer | `quickdraw` | Quickdraw | 迅弦 | `basicAttackSpeedPct`, `critChance`, `basicAttackDamagePct` |
| Archer | `stormfall` | Stormfall | 驟雨 | `areaDamagePct`, `elementPct` Fire, `elementPct` Water, `elementPct` Lightning, `elementPct` Earth |
| Archer | `windrunner` | Windrunner | 逐風 | `moveSpeedPct`, `evadeChance`, `maxHealthPct`, `dashRechargePct` |
| Mage | `pyreheart` | Pyreheart | 焚心 | `areaDamagePct`, `elementPct` Fire, `skillCooldownPct` |
| Mage | `rimeweaver` | Rimeweaver | 織霜 | `elementPct` Water, `elementPct` Earth, `skillCooldownPct` |
| Mage | `ward` | Ward | 秘護 | `maxHealthPct`, `damageReduction`, `healthRegenPerSecond` |
| Warrior | `wildfury` | Wildfury | 狂野 | `basicAttackSpeedPct`, `basicAttackDamagePct`, `critMultiplier` |
| Warrior | `ironbark` | Ironbark | 鐵樹皮 | `maxHealthPct`, `damageReduction`, `maxHealthFlat` |
| Warrior | `earthshaker` | Earthshaker | 撼地 | `areaDamagePct`, `elementPct` Earth, `damagePct` |

### 3.3 Notables

Each notable's entries, in budget points; each value is BP × the stat's R-22.5 weight, and every row
sums to `TREE_NOTABLE_BP`.

| Class | Branch | Slot | Name | zh-Hant | Entries (BP) |
|---|---|---|---|---|---|
| Archer | quickdraw | N1 | Steady Draw | 穩弦 | `basicAttackSpeedPct` 8, `critChance` 4 |
| Archer | quickdraw | N2 | Nocking Rhythm | 搭箭律動 | `basicAttackSpeedPct` 6, `basicAttackDamagePct` 6 |
| Archer | quickdraw | N3 | Far Sight | 遠望 | `critChance` 6, `critMultiplier` 6 |
| Archer | stormfall | N1 | Volley Discipline | 齊射紀律 | `areaDamagePct` 8, `damagePct` 4 |
| Archer | stormfall | N2 | Sky Rain | 天降箭雨 | `areaDamagePct` 6, `skillCooldownPct` 6 |
| Archer | stormfall | N3 | Stormfletcher | 風暴箭匠 | `elementPct` Lightning 6, `elementPct` Fire 3, `elementPct` Water 3 |
| Archer | windrunner | N1 | Windborne | 乘風 | `moveSpeedPct` 6, `dashRechargePct` 6 |
| Archer | windrunner | N2 | Second Wind | 再起之息 | `maxHealthPct` 6, `healthRegenPerSecond` 6 |
| Mage | pyreheart | N1 | Kindled Mind | 燃念 | `areaDamagePct` 8, `skillCooldownPct` 4 |
| Mage | pyreheart | N2 | Wildfire Sigil | 野火印記 | `elementPct` Fire 8, `areaDamagePct` 4 |
| Mage | pyreheart | N3 | Searing Halo | 灼光環 | `areaDamagePct` 6, `damagePct` 6 |
| Mage | rimeweaver | N1 | Deep Chill | 深寒 | `elementPct` Water 8, `skillCooldownPct` 4 |
| Mage | rimeweaver | N2 | Creeping Rot | 蔓生腐蝕 | `elementPct` Earth 8, `damagePct` 4 |
| Mage | rimeweaver | N3 | Still Waters | 靜水 | `skillCooldownPct` 8, `maxHealthPct` 4 |
| Mage | ward | N1 | Inner Hearth | 內爐 | `maxHealthPct` 6, `healthRegenPerSecond` 6 |
| Mage | ward | N2 | Mirror Skin | 鏡膚 | `damageReduction` 8, `evadeChance` 4 |
| Warrior | wildfury | N1 | Whetted Edge | 磨鋒 | `basicAttackDamagePct` 8, `critChance` 4 |
| Warrior | wildfury | N2 | Rising Fury | 怒火漸燃 | `basicAttackSpeedPct` 8, `damagePct` 4 |
| Warrior | wildfury | N3 | Heavy Hands | 沉手 | `basicAttackDamagePct` 6, `critMultiplier` 6 |
| Warrior | ironbark | N1 | Old Growth | 古木 | `maxHealthPct` 8, `healthRegenPerSecond` 4 |
| Warrior | ironbark | N2 | Barkhide | 樹皮甲 | `damageReduction` 8, `maxHealthFlat` 4 |
| Warrior | ironbark | N3 | Unbroken | 不屈 | `maxHealthPct` 6, `damageReduction` 6 |
| Warrior | earthshaker | N1 | Quaking Step | 震步 | `areaDamagePct` 8, `moveSpeedPct` 4 |
| Warrior | earthshaker | N2 | Fault Lines | 地裂紋 | `elementPct` Earth 6, `areaDamagePct` 6 |

### 3.4 Keystones

The keystone of each keystone branch, effects in R-22.7:

| Class | Branch | Keystone id | Name | zh-Hant |
|---|---|---|---|---|
| Archer | quickdraw | `hair_trigger` | Hair Trigger | 一觸即發 |
| Archer | stormfall | `scattershot` | Scattershot | 散射 |
| Mage | pyreheart | `overcharge` | Overcharge | 超載 |
| Mage | rimeweaver | `lingering_hex` | Lingering Hex | 纏咒 |
| Warrior | wildfury | `bloodrush` | Bloodrush | 血湧 |
| Warrior | ironbark | `bulwark_stance` | Bulwark Stance | 壁壘架勢 |

The start node is named for its class: Archer's Mark (弓手印記), Mage's Mark (法師印記), Warrior's Mark
(戰士印記).

### 3.5 Stat labels

The one label set for small nodes, notable and item lines, tooltips and the Armory (`08` §16). The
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
