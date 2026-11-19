# Skill tree redesign: proposal (revision 2, implemented as D-545)

**Status:** the design record of D-545. The proposal was revised after the owner's answers and then built as written, with the deviations listed in `DECISIONS.md` D-545 (the ring-closing crossing sits at the far end of the tree; `cooldownMult` was already an ability track field, so no new field was added). The authoritative text is `01-core-rules.md` §22 and `21-skill-tree.md`. Stage 2 started with the rulebook (`01` §22) amended by appended rule IDs. Items marked **owner decision** are the owner's words relayed by the coordinator and are recorded in `DECISIONS.md` D-545; every other choice is **owner to confirm**.

## 0. Decisions already taken

1. **Shape: "Branch inside lanes" (owner decision).** Three directions per class and the crossings stay. Each direction forks into sub-paths so there are choices inside it: a short trunk, then two sub-branches with different emphasis (A offence, B utility), and the keystone reachable by either. Passive ranks, the keystone gate and the point-cap reasoning are kept.
2. **Skill nodes: "Guarantee the ability" (owner decision).** Investing in a direction makes that direction's signature ability appear in the run's first level-up offer (rule R-22.16 below).
3. **Old saves: "Free reset" (owner decision).** One-time automatic reset with a full Essence refund by migration; save version bump approved: profile `1.3` → `1.4`, `skillTrees` `1.0` → `1.1` (§5).
4. **Coordinator, owner to confirm:** `TREE_POINTS_MAX` 30 and the cost curve as proposed, with the economy check below (§6); nine keystones; names as proposed, checked for collisions; crossings let a build hop lanes; no per-node refund.

**Measured facts this builds on:**

- Reset and save already work end to end (allocate, reload, reset pass in `tests/browser/p4-tree.spec.ts` and `tests/browser/skill-tree-ui.spec.ts`); nothing is rebuilt.
- The sim reads two frozen run fields from the tree, `RunConfig.buildEntries` and `RunConfig.heartwoods`, hashed only when non-empty (R-22.8). Heartwood records carry `entries`, `projectileCountAdd` and `statusDurationMult` (`src/sim/heartwoods/types.ts`).
- Class kits are in `04` §15: each class has a basic attack, a pool of 6 or 7 level-up abilities (R-21.1, R-21.12) and an ultimate; abilities have a five-level track whose signature steps are `projectileCountAdd`, `statusChanceAdd`, `bounceCountAdd`, `radiusAdd`, `areaDurationAddS`, `angleDegAdd`, `knockbackAdd`, `piercingAdd`, `rangeAdd`, `multiHitTicksAdd`, `lineCountAdd`, `critChanceAdd`, `attackIntervalMult` (`04` §15.3).
- No external source is cited; the owner's two reference screenshots were used for structure only (a spine with side branches that rejoin or end in their own node).

## 1. The model

Every class: 3 directions of 10 nodes, 3 crossings and the start node: **34 nodes** (was 41). A direction is a trunk, a fork and a keystone:

```text
start - T1 - T2 - SIG <  A1 - A2 - A3  > K
                      <  B1 - B2 - B3  >
```

| Tier | Per class | What it is | Ranks |
|---|---|---|---|
| passive (small) | 18 (T1, T2, A1, A3, B1, B3 of each direction) | one stat, named for its direction | up to **2** |
| skill (medium) | 9 (SIG, A2, B2 of each direction) | SIG: the direction's signature (guarantees an ability and tunes it). A2 and B2: tune a named ability, or a 12 BP stat bundle | 1 or 2 |
| crossing (medium) | 3 | between two directions; a 12 BP bundle from each side; enables a hybrid build | 1 |
| keystone (large) | 3 | a heartwood effect (R-22.7): a big gain with a drawback | 1 |
| start | 1 | free, always held | n/a |

- **Choices inside a direction.** After the trunk the player picks branch A (offence: damage, crit, penetration, status) or branch B (utility: volume, tempo, survival, control), or splits the points; either branch's last node unlocks the keystone.
- **Tuning (new effect kind).** A skill node can add a tuning to a named ability: `(ability ids, field, value)`, where `field` is an existing track field (list above) plus one new field `cooldownMult`, used on ultimates only. Values are anchored on `04` §15.3: a tuning is one signature step of that ability's track. A tuning applies only if the run owns the ability (the basic attack, the ultimate, or a pool ability picked in the run).
- **Interweaving.** The 3 crossings form a ring. A crossing joins the B2 skill of one direction and the A2 skill of the next (the branches that face each other); it is reachable from either, and a held crossing makes the other side's skill reachable, so a build can hop lanes by paying for the crossing.
- **Keystone gate (new rule).** A keystone needs 8 points spent inside its own direction. The trunk and SIG alone are 5 points, so a build must commit to at least one branch.
- **Cost and cap.** R-22.3 is kept (`kind multiplier × (30 + 10 × n)`) with `n` = points held, a rank counting as one point; multipliers passive 1, skill 2, crossing 2, keystone 3. Buying everything is 54 or 55 points (passives 36 at rank 2, skills about 12, 3 keystones, 3 crossings); `TREE_POINTS_MAX` 30 is about **56%**, close to today's 24 of 40 (60%), so allocation stays a choice. One point is 4 BP for a passive, the same as one old bud, so flat stats per point are unchanged.

## 2. The guaranteed signature ability (new rule R-22.16, amends R-9.9)

**Smallest change that satisfies "invest in a direction, get its ability in the first offer".** One new frozen run field and one pre-step in the existing generator.

1. *Signature.* Each direction names one signature ability: a class-pool `NewAbility` upgrade (R-21.1, R-21.12). Its SIG node (rank 1) *invests* the direction; the SIG node also carries the tuning of that ability. The validator requires the signature to be a `NewAbility` upgrade whose `classIds` contain the class.
2. *Fold.* At run start the invested directions of the run's class are ordered by points held in the direction (descending), ties by direction order, and the first `TREE_GUARANTEE_MAX` = 2 signatures become `RunConfig.guaranteedOffers` (frozen, hashed only when non-empty, like `buildEntries`). Two is the cap so that at least one of the three slots stays random (R-9.8 step 3, `CHOICE_COUNT` = 3) when three directions are invested.
3. *Generator.* In the **first** execution of R-9.9 of a run for an XP level-up (R-9.8 step 3), each guaranteed id that is eligible (R-10.6: class gate, not owned, not banished, unlocked) is placed at drawn index 0, 1, ...; the remaining slots are sampled as R-9.9 says from the pool minus those ids, by rarity weight (R-10.5). A guaranteed upgrade ignores its rarity weight but keeps its rarity for display. An ineligible guaranteed id frees its slot to the normal draw. Guaranteed offers consume no draw from the generator's random stream, so only runs with a tree allocation draw differently.
4. *Rerolls and skips.* A reroll of that first screen (R-9.10) keeps the guaranteed slots and redraws the rest. A skip spends the guarantee. Later screens, and round-end choices (R-19.9, restricted pool, R-19.10) are untouched; if a round-end choice comes before the first XP level-up, the guarantee waits for that level-up.
5. *Amendment note on R-9.9:* "the run's first level-up screen first places the tree's guaranteed signature upgrades (R-22.16)". R-9.8, R-9.11, R-10.5, R-10.6, R-21.12 are not edited.

**Sim work and determinism:** `RunConfig.guaranteedOffers` in the fold (`src/sim/build/fold.ts`), a pre-step in the choice generator, a hash fold when non-empty. Runs with an empty tree keep their hash. Golden fixtures that carry a tree allocation are re-recorded **only in linux/amd64 docker** (`node:26.13.0-slim`, `pnpm@10.33.0`, `--rm`, at most 2 containers); I will check which fixtures carry one before recording.

## 3. Per-class trees


### Archer · 弓箭手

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
| A2 | skill | Tempest Quiver | 風暴箭袋 | `ember_arrow`, `rime_arrow`, `storm_arrow`, `venom_arrow` statusChanceAdd +0.10 per rank | 2 | A1 |
| A3 | passive | Blight Fletching | 枯羽 | +6% Earth Damage per rank | 2 | A2 |
| B1 | passive | Wide Pattern | 廣陣 | +4.8% Area Damage per rank | 2 | SIG |
| B2 | skill | Chain Fletching | 連鎖羽 | `storm_arrow` bounceCountAdd +1 per rank | 2 | B1 |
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

Points available if everything were bought: **54** (passives rank 2, skills their max, 3 keystones, 3 crossings); cap 30.

### Mage · 法師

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
| A3 | passive | Pyre Focus | 焚焰專注 | +8% Crit Damage per rank | 2 | A2 |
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
| SIG | skill | Arc Ward | 弧盾 | signature: guarantees `voltaic_arc` in the first level-up offer (R-22.16); `voltaic_arc` statusChanceAdd +0.15 | 1 | T2 |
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

Points available if everything were bought: **54** (passives rank 2, skills their max, 3 keystones, 3 crossings); cap 30.

### Warrior · 戰士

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

Points available if everything were bought: **55** (passives rank 2, skills their max, 3 keystones, 3 crossings); cap 30.

## 4. Rules and constants in section 22 that would change

Appended IDs only; retired IDs get a tombstone pointing at the replacement; nothing is renumbered. All values **owner to confirm** and re-checked with `tools/balance-probe.mjs` and the economy report before they are final.

| Rule / constant today | Change | Proposed value | Reason |
|---|---|---|---|
| R-22.1 shape; `TREE_BUD_NODES` 30, `TREE_BLOOM_NODES` 8, `TREE_HEARTWOOD_NODES` 2, `TREE_HEARTWOOD_MIN_DEPTH` 6 | tombstone; new R-22.12 | per class besides the start node: `TREE_PASSIVE_NODES` 18, `TREE_SKILL_NODES` 9, `TREE_KEYSTONE_NODES` 3, `TREE_CROSSING_NODES` 3; each direction trunk of 3 then two branches of 3 then the keystone; keystone depth at least 6 | names, ranks, forks and crossings need a new shape |
| R-22.2 allocation | extended (R-22.13) | a node may be bought when linked to a held node; a held node gains ranks up to its max; a keystone needs `TREE_KEYSTONE_GATE` points in its direction | ranks, gate |
| `TREE_POINTS_MAX` | 24 → 30 | 30 points (ranks count) | 56% of the 54 buyable points, as 60% of nodes today |
| `TREE_KEYSTONE_GATE` (new) | new | 8 | forces a commitment |
| `TREE_PASSIVE_MAX_RANK` (new) | new | 2 | |
| R-22.3 cost | `n` = points held | multipliers passive 1, skill 2, crossing 2, keystone 3 | same curve; economy in §6 |
| R-22.4 respec | unchanged | `TREE_RESPEC_REFUND_PCT` 1.0 | already a full refund |
| R-22.5 weights | unchanged | | |
| R-22.6 budgets; `TREE_BUD_BP` 4, `TREE_BLOOM_BP` 12 | replaced (R-22.14) | `TREE_PASSIVE_RANK_BP` 4 per rank; bundle skills and crossings 12 BP; tuning skills no BP | one point is one old bud |
| tuning table (new R-22.15) | new | field list and values as in the node tables, anchored on `04` §15.3; `cooldownMult` 0.90 per rank, ultimate only, floor `SKILL_CDR_FLOOR` still applies | one skill node is one ability-track step |
| R-22.16 signature guarantee (new) | new | `TREE_GUARANTEE_MAX` 2; rule text in §2; amendment note on R-9.9 | owner decision 2 |
| R-22.7 heartwoods | extended | 9 keystones: the 6 existing keep id and effect; 3 new, stat-only: `thistledrift`, `aegis_mind`, `faultbreaker` | existing six map onto directions unchanged |
| R-22.8 fold | extended | adds frozen `RunConfig.buildTunings` and `RunConfig.guaranteedOffers`, hashed only when non-empty | empty trees keep their hash |
| R-22.9 constants | updated | the new constants; old counts become tombstones | |

**Power note.** The stat share falls (30 points at 4 BP is at most 120 BP, and about half of the points go to skills and keystones), and power moves into tunings and keystones. Stage 2 runs the balance probe per class and re-tunes the anchors.

## 5. Existing saves: free reset by migration (owner decision)

**Pattern researched** (`src/services/save/migrations/step-1_2_to_1_3.ts`, `identity-1_2_to_1_3.ts`, `index.ts`, `12-save.md` §16.2): a profile step is pure, total (every read guarded), drops nothing it does not own, rejects where no honest result exists (a record that already has the new shape), and moves one version. `SAVE_VERSION` is shared, so the settings and character kinds each get an identity step of their own that moves `saveVersion` alone (D-475). A step is registered in `index.ts` with its `from`/`to`, `SAVE_VERSION` is bumped, `domainSchemas` is updated, and a fixture `profile_v1_3.json` already exists beside the others.

**The new step `1.3` → `1.4`** (`step-1_3_to_1_4.ts`):

- For each class in `payload.skillTrees.byClass`: add `essenceSpent` to `payload.currency.essenceBalance`, then write `{ allocated: {}, essenceSpent: 0 }` (new shape: node id → rank, keys sorted for canonical hashing).
- Set `domainSchemas.skillTrees = "1.1"`, `saveVersion = "1.4"`; keep every other payload and envelope key verbatim.
- Reject a 1.3 record whose `skillTrees` is not an object, or already holds the new shape.
- The refund equals the sum of `essenceSpent` over the three classes (the same 100% as R-22.4), so no Essence is lost.
- Identity steps `1.3` → `1.4` for settings and character, `defaultSkillTrees()` in `defaults.ts` and the types change to the rank map, `skill-tree.ts` (`allocateTreeNode`, `resetTreeNode`) takes ranks.
- A profile already at `1.4` is untouched; a fresh profile starts at `1.4`.

**Tests:** old-save to new-save round trip on `profile_v1_3.json` extended with an allocated tree (assert balance = old balance + sum of `essenceSpent`, `allocated` empty, `saveVersion` `1.4`, unrelated keys byte-equal); the step is pure and idempotent-rejecting; a chain test `1.0` to `1.4`; a corrupt tree is rejected like the 1.2 step; `integrity.ts` hash stable for the new shape. `AGENTS.md` §8's "ask first" for a schema change is satisfied by the owner's approval.

## 6. Economy check against real Essence income

Measured with `node tools/economy-report.mjs --run --seeds 6` on `8d5aa7d`: Essence per run, median (p10 to p90): Classic region-1 bot 308 (262 to 331), early quit 48, Classic full bot 815 (517 to 989), Survival bot 912 (346 to 1,335). Cost uses R-22.3 with the multipliers above, buying in natural order (trunk, branch, keystone):

| Purchase | Points | Essence | Runs at 308 (region-1 median) | Runs at 815 (full clear median) |
|---|---|---|---|---|
| one full direction (trunk, one branch plus the other, keystone), about 16 points | 16 | about 2,360 | 7.7 | 2.9 |
| the 30-point cap, mixed tiers | 30 | about 9,060 | 29 | 11 |
| 30 passive points only (floor) | 30 | 5,250 | 17 | 6.4 |

**Reading:** a full direction is under the 10-run line the coordinator set (about 8 region-1 runs or 3 clears). The whole 30-point build is a long goal (about 11 full clears), comparable to the old full tree (24 buds cost 3,480; with blooms and a heartwood about 4,000 to 5,000), so the new cap costs roughly twice as much because points are cheaper per node but more of them are skills and keystones. **Flag:** if that is too long, drop the multipliers to 1/1.5/1.5/2 or the base to 20; the economy test (`tests/headless/economy-pacing.test.ts`) is a report, not a gate, so the owner decides. The lab also draws on Essence (R-15.5), which this table does not include.

## 7. Sim and implementation work, and size

| Work | Files | Size |
|---|---|---|
| Rulebook §22 amended first (R-22.12 to R-22.16, tombstones, R-9.9 note), `21`, `08`, `12` | docs | medium |
| Tree types, constants, rules, validator, `build-tree.ts` for forks and crossings | `src/content/skill-trees/*` | medium (about 400 lines) |
| Three tree records (34 nodes each) | `src/content/skill-trees/{archer,mage,warrior}.ts` | medium, data |
| Three stat-only heartwood records | `src/sim/heartwoods/*` | small |
| Fold: `buildTunings`, `guaranteedOffers`; hash fold | `src/sim/build/fold.ts`, run config, `R-16.5` | medium |
| Tuning application where ability stats resolve; `cooldownMult` | `src/sim/abilities/*` (to locate) | medium, the riskiest part: each field must be checked per ability |
| First-offer guarantee in the choice generator | `src/sim/` upgrades generator | small to medium |
| Save: step 1.3 to 1.4, identity steps, types, defaults, skill-tree service | `src/services/save/*` | medium plus fixtures |
| Tests: validator, fold, tuning per ability, generator (incl. skip, reroll, ineligible, 2 and 3 invested), migration round trip and refund, determinism | `tests/*` | about 900 lines |
| Screen: ranks from data, fork and crossing layout, tuning and signature lines in the detail panel, 34 icons per class | `src/ui/hub/tree/*` | medium; the layout assumes depth chains, so forks and crossings need explicit structure in the record |

**Determinism.** Fold and generator read no clock or random stream beyond the existing one. Fixtures with a tree allocation or old heartwood list are re-recorded in linux/amd64 docker only.

**Estimate:** about 2,000 lines of source and data plus 1,000 of tests and docs: about 4 to 5 working days for stages 2a to 2d (rulebook, content, sim, save), 1.5 days for the screen, plus a balance pass.

## 8. Still open (owner to confirm)

1. Signature ability per direction (table in §3) and the SIG node as the single grant.
2. `TREE_GUARANTEE_MAX` 2 and "first XP level-up only, reroll keeps, skip spends".
3. The tuning anchors and values; `cooldownMult` on ultimates.
4. Passive max rank 2 and cap 30 (56%); multipliers and the economy flag in §6.
5. All names (checked against the shipped catalogue for collisions in Stage 2, as `04` §15.4 did).

