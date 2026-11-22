# 21 — Class skill tree

**Status:** redesigned in D-545 (the first tree shipped in branch B5, D-506). Built: the tree records, the validator, the allocation rules with ranks, the keystone registry, tunings, the run-start fold, the signature guarantee, the `skillTrees` save domain at `1.1` with its `1.3 → 1.4` migration, the hash folds and the Tree tab. Every value is owner-to-confirm (`DECISIONS.md` D-464, D-465, D-545); the owner decided the shape ("Branch inside lanes"), the signature guarantee and the free reset of old saves (D-545), and the deeper ranks, rank requirements and the 50-point cap (D-575); the names follow D-473's style and are checked for collisions by `tests/unit/content/skill-trees`.
**Owner layer(s):** L1 `content` (tree graphs, keystone ids, tunings), L2 `sim` (the fold, the tuning application, the first-offer guarantee, the keystone effects), L3 `services/save` (ranks), L5 `ui` (the Tree screen), L6 `app` (the run-start fold).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` §20 and §22 (every number), `04-abilities-upgrades.md` §15, `05-progression-meta.md` §20, `12-save.md` §16, `08-ui-ux.md` §16.
**Rule IDs owned:** none. Every number is in `01-core-rules.md` §22 (R-22.4, R-22.5, R-22.7, R-22.8, R-22.10 to R-22.22; R-22.1 to R-22.3 and R-22.6 are retired) and cited by ID. The design reasoning is in `research/skill-tree-redesign.md`.

## 1. Purpose

A per-class tree bought between runs with Essence and saved to the profile (owner decision (b), D-460). It is a meta layer: the in-run level-up and round-end cards are unchanged apart from the first-offer guarantee (R-22.17). A node is a small ranked stat bump (a passive), a change to one of the class's own abilities (a skill), a hybrid bundle between two directions (a crossing) or a keystone that changes a rule with a drawback (R-22.7, R-22.18). The point cap (R-22.13) keeps a tree from being completed, so the build is a choice; the respec (R-22.4) lets the player change it.

## 2. Graph model

`SkillTreeDef { id, classId, startNodeId, directions, nodes }`. A node is
`{ id, kind: "start" | "passive" | "skill" | "crossing" | "keystone", displayName, nameZhHant, direction?, branch?, links, maxRank, entries?, tunings?, heartwoodId?, signatureUpgradeId? }`.
`direction` is the direction id and `branch` is `trunk`, `a`, `b` or `key` (absent for the start node and crossings). `entries` are stat entries per rank (a bundle once), sized by R-22.5 and R-22.15; `tunings` are `(ability ids, field, value)` per rank (R-22.16); `heartwoodId` names an R-22.7 / R-22.18 effect and is the keystone's node id; `signatureUpgradeId` names the class-pool upgrade a signature skill guarantees (R-22.17). There are no layout coordinates: the screen derives its layout from `direction`, `branch` and the links (§8).

Node ids are `<class>_<direction>_<slot>` with slot `t1`, `t2`, `sig`, `a1` to `a3`, `b1` to `b3`; a keystone's id is its heartwood id; a crossing's is `<class>_x_<name>`; the start node is `<class>_start`. The validator (R-22.12 and R-22.15 to R-22.18) checks symmetric links, a connected graph, the counts, the keystone depth, each node's payload and budget, tuning applicability and the signatures, naming the tree file, the node and the rule. It also checks the shape the screen's layout reads (R-22.12, R-22.15, R-22.17): every direction node's id ends in one of the slots above and sits on that slot's branch; the trunk chain start → `T1` → `T2` → `SIG`; both branches leaving `SIG`; the keystone linked to `A3` and `B3`; the signature on `SIG`; a bundle skill of one rank; and crossing `i` linking exactly `B2` of direction `i` and `A2` of direction `i + 1`, with two stats and no direction.

## 3. The three trees

Each class has three directions. A direction is a trunk (`T1`, `T2`, `SIG`), two branches of three (`A`, offence; `B`, utility) and a keystone `K` linked to `A3` and `B3`; the three crossings join the facing branches' middle skills in a ring (R-22.12). Passives rank up to `TREE_PASSIVE_MAX_RANK` (4); one rank is `TREE_PASSIVE_RANK_BP` of the stat, the same at every rank. Ranks 3 and 4 need points in the passive's direction first (`TREE_RANK_GATE`) and cost more (`TREE_RANK_COST_MULT`, R-22.21). A tuning is one signature step of an ability's track (`04` §15.3). Values below are per rank. "Signature" is the class-pool ability the direction's `SIG` skill can guarantee in the first level-up offer: only the first `TREE_GUARANTEE_MAX` invested directions, by points held, are guaranteed (R-22.17). A `statusChanceAdd` tuning raises the chance of the ability's first status application only (R-22.16).



### 3.Archer · 弓箭手

Today: swift and precise: fastest feet, fastest shots. Basic attack `swiftshot`; ultimate `quickening_gale`.

| Direction | zh-Hant | Fantasy | zh-Hant | Signature ability (guaranteed) | Keystone |
|---|---|---|---|---|---|
| Quickdraw (`quickdraw`) | 迅弦 | Every arrow a heartbeat apart. | 箭箭只隔一次心跳。 | `umbral_darts` | Hair Trigger |
| Skysquall (`skysquall`) | 驟雨 | The quiver answers to the sky. | 箭袋聽從天空的召喚。 | `skyfall_volley` | Splinterfletch |
| Driftwind (`driftwind`) | 漂風 | Never where the enemy aims. | 永遠不在敵人瞄準之處。 | `tide_lance` | Thistledrift |

#### Quickdraw · 迅弦

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Fletcher's Pace | 製箭者之速 | +3% Attack Speed per rank | 2 | start node |
| T2 | passive | Hawk Eye | 鷹眼 | +1.6% Crit Rate per rank | 2 | T1 |
| SIG | skill | Dart Pouch | 飛鏢袋 | signature: guarantees `umbral_darts` in the first level-up offer (R-22.16); `umbral_darts` projectileCountAdd +1 | 1 | T2 |
| A1 | passive | Keen Heads | 利鏃 | +6% Basic Attack Damage per rank | 2 | SIG |
| A2 | skill | Barbed Flight | 倒鉤飛矢 | `swiftshot` piercingAdd +1 | 1 | A1 |
| A3 | passive | Long Draw | 長弓拉滿 | +8% Crit Damage per rank | 2 | A2 |
| B1 | passive | Nimble Fingers | 靈指 | +2.4% Cooldown Reduction per rank | 2 | SIG |
| B2 | skill | Twin Nock | 雙搭 | `swiftshot` projectileCountAdd +1 | 1 | B1 |
| B3 | passive | Light Hands | 輕手 | +2% Movement Speed per rank | 2 | B2 |
| K | keystone | Hair Trigger | 一觸即發 | existing heartwood `hair_trigger`: attack speed +40%, basic damage −20% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Precision · 精準** (A1–A3, offence); branch B is **Volume · 連發** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Skysquall · 驟雨

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Cinder Fletching | 燼羽 | +6% Fire Damage per rank | 2 | start node |
| T2 | passive | Rime Fletching | 霜羽 | +6% Water Damage per rank | 2 | T1 |
| SIG | skill | Sky Quiver | 天穹箭袋 | signature: guarantees `skyfall_volley` in the first level-up offer (R-22.16); `skyfall_volley` radiusAdd +1.0 | 1 | T2 |
| A1 | passive | Storm Fletching | 雷羽 | +6% Lightning Damage per rank | 2 | SIG |
| A2 | skill | Tempest Quiver | 風暴箭袋 | active arrow attribute statusChanceAdd +0.10 per rank (`01` R-22.23) | 2 | A1 |
| A3 | passive | Blight Fletching | 枯羽 | +6% Earth Damage per rank | 2 | A2 |
| B1 | passive | Wide Pattern | 廣陣 | +4.8% Area Damage per rank | 2 | SIG |
| B2 | skill | Chain Fletching | 連鎖羽 | `lightning` arrow attribute bounceCountAdd +1 per rank (`01` R-22.23) | 2 | B1 |
| B3 | passive | Steady Rain | 綿雨 | +2.4% Cooldown Reduction per rank | 2 | B2 |
| K | keystone | Splinterfletch | 裂羽 | existing heartwood `splinterfletch`: basic +2 projectiles, basic damage −30%, area +25% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Elements · 元素** (A1–A3, offence); branch B is **Barrage · 箭幕** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Driftwind · 漂風

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Light Step | 輕步 | +2% Movement Speed per rank | 2 | start node |
| T2 | passive | Sidestep | 側步 | +1.2% Evasion per rank | 2 | T1 |
| SIG | skill | Riptide Lance | 逆潮之矛 | signature: guarantees `tide_lance` in the first level-up offer (R-22.16); `tide_lance` rangeAdd +2 | 1 | T2 |
| A1 | passive | Quick Recovery | 迅復 | +3.2% Dash Recharge per rank | 2 | SIG |
| A2 | skill | Gale Discipline | 疾風紀律 | `quickening_gale` (ultimate) cooldownMult ×0.90 per rank | 2 | A1 |
| A3 | passive | Marked Step | 標記步 | +1.6% Crit Rate per rank | 2 | A2 |
| B1 | passive | Hardy | 強韌 | +6% Max HP % per rank | 2 | SIG |
| B2 | skill | Second Wind | 再起之息 | bundle (12 BP): Max HP % 6 BP (+9%), HP Regen 6 BP (+0.6 HP/s) | 1 | B1 |
| B3 | passive | Mist Cloak | 霧披 | +1.2% Damage Reduction per rank | 2 | B2 |
| K | keystone | Thistledrift | 飄絮 | NEW heartwood `thistledrift`: move speed +20%, dash recharge +25%, max HP −15% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Skirmish · 游擊** (A1–A3, offence); branch B is **Evasion · 閃避** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Crossings

| Crossing | zh-Hant | Links | Effect (12 BP bundle, rank 1) | Build it enables |
|---|---|---|---|---|
| Hail of Needles | 針雨 | Quickdraw B2 and Skysquall A2 | Attack Speed 6 BP (+4.5%), Area Damage 6 BP (+7.2%) | a fast-firing spray: Swiftshot volume with Skyfall Volley as the finisher |
| Stormrunner | 風暴行者 | Skysquall B2 and Driftwind A2 | Lightning Damage 6 BP (+9%), Movement Speed 6 BP (+3%) | kiting with storm arrows: chain damage while backing away |
| Skirmisher's Rhythm | 游擊節奏 | Driftwind B2 and Quickdraw A2 | Crit Rate 6 BP (+2.4%), Dash Recharge 6 BP (+4.8%) | hit-and-run: dash, shoot, crit, dash again |

#### Layout sketch

```text
        .-(A1)-[A2]-(A3)-.
          (T1)-(T2)-[SIG]-<  Quickdraw   >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Hail of Needles links Quickdraw B2 and Skysquall A2 ~~
        .-(A1)-[A2]-(A3)-.
 (start)--(T1)-(T2)-[SIG]-<  Skysquall   >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Stormrunner links Skysquall B2 and Driftwind A2 ~~
        .-(A1)-[A2]-(A3)-.
          (T1)-(T2)-[SIG]-<  Driftwind   >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Skirmisher's Rhythm (arc) links Driftwind B2 and Quickdraw A2, under Skysquall ~~
```
`(o)` passive, `[#]` skill (shown `[ ]`), `<K>` keystone; the three lanes stack top to bottom as drawn in the screen, start node at the left.

Points available if everything were bought: **90** (passives rank 4, skills their max, 3 keystones, 3 crossings); cap `TREE_POINTS_MAX` (50).

### 3.Mage · 法師

Today: fragile, slow to cast, unmatched over an area. Basic attack `ember_mote`; ultimate `pyre_cataclysm`.

| Direction | zh-Hant | Fantasy | zh-Hant | Signature ability (guaranteed) | Keystone |
|---|---|---|---|---|---|
| Pyreheart (`pyreheart`) | 焚心 | Burn the whole field. | 燒盡整片戰場。 | `flame_nova` | Overcharge |
| Rimeweaver (`rimeweaver`) | 織霜 | Hold them still. | 讓敵人動彈不得。 | `glacial_bloom` | Lingering Hex |
| Ward (`ward`) | 秘護 | Fragile no more. | 不再脆弱。 | `voltaic_arc` | Aegis Mind |

#### Pyreheart · 焚心

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Kindled Mind | 燃念 | +4.8% Area Damage per rank | 2 | start node |
| T2 | passive | Ember Heart | 燼心 | +6% Fire Damage per rank | 2 | T1 |
| SIG | skill | Ember Brand | 燼印 | signature: guarantees `flame_nova` in the first level-up offer (R-22.16); `flame_nova` radiusAdd +1.0 | 1 | T2 |
| A1 | passive | Searing Halo | 灼光環 | +4% Damage per rank | 2 | SIG |
| A2 | skill | Kindling Mote | 引火 | `ember_mote` statusChanceAdd +0.15 per rank | 2 | A1 |
| A3 | passive | Pyre Focus | 焚焰專注 | +6% Fire Damage per rank (no crit node: the Mage's crit ceiling is 0, R-20.12, D-565) | 2 | A2 |
| B1 | passive | Quick Study | 速研 | +2.4% Cooldown Reduction per rank | 2 | SIG |
| B2 | skill | Twin Bolt | 雙彈 | `cinder_bolt` projectileCountAdd +1 | 1 | B1 |
| B3 | passive | Quicksilver Mind | 水銀心 | +2% Movement Speed per rank | 2 | B2 |
| K | keystone | Overcharge | 超載 | existing heartwood `overcharge`: area +30%, cooldown −15% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Inferno · 烈焰** (A1–A3, offence); branch B is **Tempo · 節奏** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Rimeweaver · 織霜

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Deep Chill | 深寒 | +6% Water Damage per rank | 2 | start node |
| T2 | passive | Creeping Rot | 蔓生腐蝕 | +6% Earth Damage per rank | 2 | T1 |
| SIG | skill | Rime Seal | 霜封 | signature: guarantees `glacial_bloom` in the first level-up offer (R-22.16); `glacial_bloom` radiusAdd +1.0 | 1 | T2 |
| A1 | passive | Live Wire | 活線 | +6% Lightning Damage per rank | 2 | SIG |
| A2 | skill | Shatterglass | 碎晶 | `frost_shard` statusChanceAdd +0.15 per rank | 2 | A1 |
| A3 | passive | Cold Snap | 驟寒 | +4% Damage per rank | 2 | A2 |
| B1 | passive | Still Waters | 靜水 | +2.4% Cooldown Reduction per rank | 2 | SIG |
| B2 | skill | Rotting Weave | 腐織 | `creeping_blight` projectileCountAdd +1 | 1 | B1 |
| B3 | passive | Mire Walker | 泥行者 | +2% Movement Speed per rank | 2 | B2 |
| K | keystone | Lingering Hex | 纏咒 | existing heartwood `lingering_hex`: status durations ×1.5, damage −10% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Shatter · 碎冰** (A1–A3, offence); branch B is **Blight · 枯萎** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Ward · 秘護

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Inner Hearth | 內爐 | +6% Max HP % per rank | 2 | start node |
| T2 | passive | Mirror Skin | 鏡膚 | +1.2% Damage Reduction per rank | 2 | T1 |
| SIG | skill | Arc Ward | 弧盾 | signature: can guarantee `voltaic_arc` in the first level-up offer (R-22.17); `voltaic_arc` statusChanceAdd +0.15 | 1 | T2 |
| A1 | passive | Warm Embers | 餘溫 | +0.4 HP/s HP Regen per rank | 2 | SIG |
| A2 | skill | Second Skin | 第二層皮 | bundle (12 BP): Damage Reduction 6 BP (+1.8%), Max HP % 6 BP (+9%) | 1 | A1 |
| A3 | passive | Stone Will | 石意 | +8 HP Max HP per rank | 2 | A2 |
| B1 | passive | Slippery Spell | 滑咒 | +1.2% Evasion per rank | 2 | SIG |
| B2 | skill | Last Light | 殘光 | `pyre_cataclysm` (ultimate) cooldownMult ×0.90 per rank | 2 | B1 |
| B3 | passive | Calm Mind | 靜心 | +2.4% Cooldown Reduction per rank | 2 | B2 |
| K | keystone | Aegis Mind | 護心 | NEW heartwood `aegis_mind`: damage reduction +12%, max HP +15%, damage −12% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Bulwark · 壁壘** (A1–A3, offence); branch B is **Evasion · 閃避** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Crossings

| Crossing | zh-Hant | Links | Effect (12 BP bundle, rank 1) | Build it enables |
|---|---|---|---|---|
| Steam Veil | 蒸霧 | Pyreheart B2 and Rimeweaver A2 | Fire Damage 6 BP (+9%), Water Damage 6 BP (+9%) | burn plus freeze on one crowd: Flame Nova into Glacial Bloom |
| Frozen Ward | 霜護 | Rimeweaver B2 and Ward A2 | Water Damage 6 BP (+9%), Damage Reduction 6 BP (+1.8%) | a control caster that survives: slows and freezes keep the horde off |
| Phoenix Hearth | 鳳爐 | Ward B2 and Pyreheart A2 | HP Regen 6 BP (+0.6 HP/s), Fire Damage 6 BP (+9%) | stand in your own fire and regenerate |

#### Layout sketch

```text
        .-(A1)-[A2]-(A3)-.
          (T1)-(T2)-[SIG]-<  Pyreheart   >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Steam Veil links Pyreheart B2 and Rimeweaver A2 ~~
        .-(A1)-[A2]-(A3)-.
 (start)--(T1)-(T2)-[SIG]-<  Rimeweaver  >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Frozen Ward links Rimeweaver B2 and Ward A2 ~~
        .-(A1)-[A2]-(A3)-.
          (T1)-(T2)-[SIG]-<  Ward        >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Phoenix Hearth (arc) links Ward B2 and Pyreheart A2, under Rimeweaver ~~
```
`(o)` passive, `[#]` skill (shown `[ ]`), `<K>` keystone; the three lanes stack top to bottom as drawn in the screen, start node at the left.

Points available if everything were bought: **90** (passives rank 4, skills their max, 3 keystones, 3 crossings); cap `TREE_POINTS_MAX` (50).

### 3.Warrior · 戰士

Today: toughest hide, heaviest blows, slowest stride. Basic attack `cleave`; ultimate `sundering_arc`.

| Direction | zh-Hant | Fantasy | zh-Hant | Signature ability (guaranteed) | Keystone |
|---|---|---|---|---|---|
| Wildfury (`wildfury`) | 狂野 | Faster, heavier, angrier. | 更快、更重、更憤怒。 | `thornstorm_flurry` | Sapfury |
| Mossguard (`mossguard`) | 苔盾 | Unmoved. | 巍然不動。 | `wheeling_blade` | Bulwark Stance |
| Quakeroot (`quakeroot`) | 震根 | The ground fights for you. | 大地替你出手。 | `thornline_eruption` | Faultbreaker |

#### Wildfury · 狂野

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Whetted Edge | 磨鋒 | +6% Basic Attack Damage per rank | 2 | start node |
| T2 | passive | Rising Fury | 怒火漸燃 | +3% Attack Speed per rank | 2 | T1 |
| SIG | skill | Flurry Oath | 連斬誓 | signature: guarantees `thornstorm_flurry` in the first level-up offer (R-22.16); `thornstorm_flurry` multiHitTicksAdd +1 | 1 | T2 |
| A1 | passive | Heavy Hands | 沉手 | +8% Crit Damage per rank | 2 | SIG |
| A2 | skill | Wide Arc | 廣弧 | `cleave` angleDegAdd +20 per rank | 2 | A1 |
| A3 | passive | Keen Fury | 銳怒 | +1.6% Crit Rate per rank | 2 | A2 |
| B1 | passive | Hammer Grip | 錘握 | +4% Damage per rank | 2 | SIG |
| B2 | skill | Driving Blow | 推擊 | `cleave` knockbackAdd +1 per rank | 2 | B1 |
| B3 | passive | Bruiser's Breath | 蠻力 | +6% Max HP % per rank | 2 | B2 |
| K | keystone | Sapfury | 樹液狂怒 | existing heartwood `sapfury`: attack speed +25%, damage reduction −10% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Fury · 暴怒** (A1–A3, offence); branch B is **Weight · 重量** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Mossguard · 苔盾

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Old Growth | 古木 | +6% Max HP % per rank | 2 | start node |
| T2 | passive | Barkhide | 樹皮甲 | +1.2% Damage Reduction per rank | 2 | T1 |
| SIG | skill | Wheel Guard | 輪護 | signature: guarantees `wheeling_blade` in the first level-up offer (R-22.16); `wheeling_blade` projectileCountAdd +1 | 1 | T2 |
| A1 | passive | Heartwood Flesh | 木心肉 | +8 HP Max HP per rank | 2 | SIG |
| A2 | skill | Rooted Resolve | 根植決心 | bundle (12 BP): HP Regen 6 BP (+0.6 HP/s), Max HP 6 BP (+12 HP) | 1 | A1 |
| A3 | passive | Moss Mend | 苔癒 | +0.4 HP/s HP Regen per rank | 2 | A2 |
| B1 | passive | Thorn Step | 荊步 | +2% Movement Speed per rank | 2 | SIG |
| B2 | skill | Rooted Snare | 根縛 | `stone_eruption` statusChanceAdd +0.15 per rank | 2 | B1 |
| B3 | passive | Briar Hide | 荊皮 | +1.2% Evasion per rank | 2 | B2 |
| K | keystone | Bulwark Stance | 壁壘架勢 | existing heartwood `bulwark_stance`: damage reduction +10%, max HP +20%, move speed −10% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Fortitude · 堅韌** (A1–A3, offence); branch B is **Control · 控場** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Quakeroot · 震根

| Node | Tier | Name | zh-Hant | Effect (per rank) | Max rank | Links to |
|---|---|---|---|---|---|---|
| T1 | passive | Quaking Step | 震步 | +4.8% Area Damage per rank | 2 | start node |
| T2 | passive | Fault Lines | 地裂紋 | +6% Earth Damage per rank | 2 | T1 |
| SIG | skill | Fault Oath | 地裂誓 | signature: guarantees `thornline_eruption` in the first level-up offer (R-22.16); `thornline_eruption` lineCountAdd +2 | 1 | T2 |
| A1 | passive | Hard Knocks | 重擊 | +4% Damage per rank | 2 | SIG |
| A2 | skill | Bigger Quake | 巨震 | `stone_eruption` radiusAdd +0.5 per rank | 2 | A1 |
| A3 | passive | Tremor Strength | 震力 | +8% Crit Damage per rank | 2 | A2 |
| B1 | passive | Heavy Footing | 穩步 | +2% Movement Speed per rank | 2 | SIG |
| B2 | skill | Reaching Wave | 遠波 | `cleaving_wave` piercingAdd +2 | 1 | B1 |
| B3 | passive | Long Stride | 長步 | +3.2% Dash Recharge per rank | 2 | B2 |
| K | keystone | Faultbreaker | 斷層 | NEW heartwood `faultbreaker`: area +30%, Earth damage +20%, basic damage −20% | 1 | A3 or B3 (either); needs 8 points in this direction |

Branch A is **Cataclysm · 天崩** (A1–A3, offence); branch B is **Reach · 遠擊** (B1–B3, utility). Both leave the signature skill SIG and rejoin at the keystone K.

#### Crossings

| Crossing | zh-Hant | Links | Effect (12 BP bundle, rank 1) | Build it enables |
|---|---|---|---|---|
| Retaliation | 反擊 | Wildfury B2 and Mossguard A2 | Basic Attack Damage 6 BP (+9%), Damage Reduction 6 BP (+1.8%) | a bruiser that trades blows and wins |
| Rooted Fortress | 根壘 | Mossguard B2 and Quakeroot A2 | Max HP % 6 BP (+9%), Earth Damage 6 BP (+9%) | a tank whose ground eruptions do the damage |
| Quakeswing | 震揮 | Quakeroot B2 and Wildfury A2 | Area Damage 6 BP (+7.2%), Attack Speed 6 BP (+4.5%) | fast cleaves that carry area damage |

#### Layout sketch

```text
        .-(A1)-[A2]-(A3)-.
          (T1)-(T2)-[SIG]-<  Wildfury    >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Retaliation links Wildfury B2 and Mossguard A2 ~~
        .-(A1)-[A2]-(A3)-.
 (start)--(T1)-(T2)-[SIG]-<  Mossguard   >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Rooted Fortress links Mossguard B2 and Quakeroot A2 ~~
        .-(A1)-[A2]-(A3)-.
          (T1)-(T2)-[SIG]-<  Quakeroot   >--<K>
        '-(B1)-[B2]-(B3)-'
            ~~ X: Quakeswing (arc) links Quakeroot B2 and Wildfury A2, under Mossguard ~~
```
`(o)` passive, `[#]` skill (shown `[ ]`), `<K>` keystone; the three lanes stack top to bottom as drawn in the screen, start node at the left.

Points available if everything were bought: **91** (passives rank 4, skills their max, 3 keystones, 3 crossings); cap `TREE_POINTS_MAX` (50).


### 3.4 Stat labels

The one label set for passives, bundles and item lines, tooltips and the Armory (`08` §16). The zh-Hant terms follow `localization-zh-hant.md` §2.1 and §7.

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

R-22.14 prices the `n`-th point (0-based, the start excluded; a rank is a point) at `TREE_KIND_MULT[kind] × (30 + 32n)`, and R-22.21 multiplies rank 3 by 1.5 and rank 4 by 2. Thirty passive points at ranks 1 and 2 cost `30 × 30 + 32 × (0 + … + 29) = 14,820` Essence. D-575 raised `TREE_COST_STEP` and D-569 raised it again, so every point after the first costs more than it did before either.

Rank 3 of a passive opens at 8 points in its direction and rank 4 at 14, so the deep ranks come after a direction is built up: at `n` = 8 a rank 3 costs `1.5 × 286 = 429`, at `n` = 14 a rank 4 costs `2 × 478 = 956`, and the last point of a 50-point build costs up to `2 × 1,598 = 3,196` (a rank 4) or `3 × 1,598 = 4,794` (a keystone).

R-22.22's measure is the lowest-cost legal order of 50 points that the search of `tests/harness/tree-fill.ts` finds: an upper bound on the true minimum, not a proven minimum. It costs 45,824 Essence for the Archer and the Mage and 47,102 for the Warrior. The cheapest orders found buy no rank 3 or 4: they take ranks 1 and 2 of every passive and fill the rest with skills and crossings bought early, a crossing reaching the next direction's middle skill without its first passive. The economy report (`tools/economy-report.mjs --run`, Normal) puts a full clear, a victorious full Classic bot run with the mid build of `tests/harness/mid-build.ts`, at a median 1,696 Essence (33 victories of seeds 1 to 80, R-22.22's amendment, D-582, D-569), so a class fills in 27.0 (Archer, Mage) or 27.8 (Warrior) full clears by that order, inside the 22–34 band, which the headless economy test asserts (D-575, D-582, D-569). Buying each next point at the cheapest price on offer is dearer: it leaves the multiplied points for last.

## 5. Respec and the free reset of old saves

R-22.4: one button per class at camp, behind a confirm dialog that names the refund. It clears every node but the start and refunds `TREE_RESPEC_REFUND_PCT` of that class's spent Essence; single nodes and ranks are not refunded. The profile keeps a per-class `spent` counter so the refund never re-derives prices (`12` §16). The `1.3 → 1.4` save step applies the same refund once to every class of an old save (`12` §16.2): the retired trees' node ids cannot be carried.

## 6. Into a run

At launch `app/run` hands the class's held ranks (node id to rank) and its equipped items, as plain data, to a pure fold in `sim/build` (headless-testable), which folds them into `RunConfig.buildEntries`, `RunConfig.heartwoods`, `RunConfig.buildTunings` and `RunConfig.guaranteedOffers` with the equipped gear (R-22.8, R-22.19): entries are summed per stat key (a passive once per rank), the tree-and-gear sum is clamped by R-22.8 (a keystone's stat entries are inside the clamp), the keystone ids are listed in ascending id, the tunings are summed (`cooldownMult` multiplied) per ability and field in ascending order, and the guaranteed upgrades are the first `TREE_GUARANTEE_MAX` invested directions by points held. The sim reads only those four frozen fields. A tuning is applied where the ability's numbers are resolved (`sim/abilities/tunings`, called beside `fillAbilityStats`), where its cooldown starts and where its status chance is read; the first-offer guarantee is a pre-step of the offer generator (`sim/upgrades/offer-generator`) driven by the level-up system. Keystone effects are registry records in `sim/heartwoods`, keyed by `heartwoodId`; `splinterfletch`'s projectile add and `lingering_hex`'s duration factor are read where the basic attack fires and where a status is applied. Allocating or resetting the tree never touches a run in progress (the tree is camp-only, R-22.13).

## 7. Module placement

| Module | Holds | Layer |
|---|---|---|
| `content/skill-trees` | the three tree records, the keystone ids, the tuning field table, validation, allocation rules | L1 |
| `sim/build` | the pure tree-and-gear fold and the R-22.8 clamp | L2 |
| `sim/heartwoods` | the keystone effect registry (one record file per effect) | L2 |
| `sim/abilities/tunings` | applying the run's tunings to an ability's numbers, cooldown and status chance | L2 |
| `sim/upgrades/offer-generator` | the first-offer guarantee | L2 |
| `services/save` | the `skillTrees` domain (ranks) and its migration steps | L3 |
| `ui/hub/tree` | the Tree screen | L5 |
| `app/run` | reads the save and hands the fold its inputs; writes the result into `RunConfig` | L6 |

## 8. The Tree screen (D-545)

Code: `src/ui/hub/tree/`. Rules: R-22.10 (what is drawn), R-22.11 (zoom and pan); the tree it shows is R-22.12 to R-22.17.

**Layout.** `tree-layout` reads each node's `direction` and `branch` and the links, never coordinates. A direction is a lane on its own axis: the trunk (`T1`, `T2`, `SIG`) on the axis, branch `A` and branch `B` either side of it from `SIG` to the keystone on the axis again. A crossing sits between the facing branches (`B2` of one lane, `A2` of the next) at their depth; the crossing that closes the ring (the last lane's `B2` to the first lane's `A2`) sits past the widest keystone name at the far end and is reached by a loop around the outside of the tree, so no link passes through a node. Each lane's header sits on its root link between the start node and `T1` (the link runs to it and on from it), the start node's name behind it and each keystone's name past it, where no link runs; each rank counter sits on the first free shoulder of its node. Depth runs across a landscape view and down a portrait one (`orientationFor`). The tests check, for every class in both orientations and both languages, that no two nodes overlap and no connector passes through a node or a label.

**Why lanes.** The first tree's chains differed in length, so a radial layout was lopsided by construction and left a rectangular panel mostly empty. Lanes fill the panel, make each direction a readable row or column with its own name, and put the interweaving at the crossings. With a fork inside each lane the lane is a spine with side branches that rejoin, so there are choices inside a direction.

**Tiers and icons.** Start and keystones are octagons, skills and crossings rounded squares, passives circles, at three radii. A passive draws its stat's glyph (an original 12 × 12 pixel glyph); a bundle skill and a crossing their first stat's glyph with the second as a badge; a tuning skill the game icon of the ability it changes (the one the player sees in the run, `ui/root/kit/icons`) with a glyph of the tuned field as a badge; a keystone and the start node an original 16 × 16 pixel emblem. Held, available and locked differ by fill, ring and mark (tick when every rank is held, dashed ring, padlock), and every node but the start carries a rank `n/max`.

**Camera.** `tree-camera` maps world to screen with `screen = world × scale + offset`, every function returning a clamped camera. `tree-canvas` wires wheel, pointer drag, two-pointer pinch and the keys of R-22.11 to it.

**Phone view (R-22.11).** A window at most `TREE_PHONE_MAX_WIDTH` CSS px wide (R-22.20; `skill-tree` reads `window.innerWidth`) shows one direction at a time: `focusLayout` keeps the lane's ten nodes, the start node and the two crossings linked to the lane, with only the links and labels between them, framed tight. The lane shown (`focusLane`) is the selected node's direction; with the start node or a crossing selected it is the last lane chip picked, at first the first lane. The lane chips become toggles (`aria-pressed`): each switches the lane shown and selects that lane's `T1`. The view opens at the start node's end of the lane, at the opening zoom of R-22.11, and the player pans along it. A phone is portrait, so the lane runs down: measured from `focusLayout` for every class, the middle lane is about 400 × 1,100 world px and an outer lane, which also carries the ring-closing crossing at the far end, about 480–500 × 1,270, so the lane's width fits the phone at the opening zoom and its length is panned.

**Persistence and reset.** Unchanged from §5 and `12` §16: the port writes the ranks and the `essenceSpent` counter on every action, the screen re-reads the profile after each, and a reload shows the saved tree. **Reset tree** is R-22.4 behind a confirm that names the refund. **Refund node** is shown disabled with the rule's reason: R-22.4 refunds only a whole-tree reset.

| Module | Holds | Layer |
|---|---|---|
| `ui/hub/tree/tree-layout` | lanes, forks, crossings, tiers, links, labels and bounds | L5, pure |
| `ui/hub/tree/tree-camera` | zoom, pan, fit and clamp | L5, pure |
| `ui/hub/tree/tree-icons` | the pixel icon set and each node's icon | L5, pure |
| `ui/hub/tree/tree-canvas` | the pannable SVG graph | L5 |
| `ui/hub/tree/tree-view`, `skill-tree` | the view-model and the screen | L5 |
