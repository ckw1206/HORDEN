# 20 — Equipment, materials and loot

**Status:** built in branch B4 (`15-roadmap.md` §13). Every value is owner-to-confirm
(`DECISIONS.md` D-466, D-467); gold is the owner's decision (D-472) and the names are decided (D-473).
**Owner layer(s):** L1 `content` (base items, affixes, materials), L2 `sim` (loot drops, pickups,
the run loot ledger), L3 `services/save` (the inventory domain), L5 `ui` (the Armory screen).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` §20–§24 (every number),
`05-progression-meta.md` §20 (the meta loop), `12-save.md` §16 (the inventory domain),
`08-ui-ux.md` §16 (the Armory screen), `09-presentation.md` §15 (drop visuals).
**Rule IDs owned:** none. Every number is in `01-core-rules.md` §22–§24 and cited by ID; the gold
rules are R-23.17–R-23.22 and R-24.9–R-24.10.

## 1. Purpose and boundary

Gear, upgrade materials and gold drop during a run, are collected as pickups, are credited to a saved
inventory when the run settles, and are equipped, upgraded and salvaged at camp (owner decision
(c), D-460). This document owns the content that fills R-23: the base items, the implicit and
affix lists, the material kinds and the loot flow. It owns no number.

What the gear does in a run is one frozen run constant (R-22.8, R-23.15): the sim never reads the
inventory, and the save never reads the sim.

## 2. Base items

One base item per (slot, class, weapon type) (R-23.11). Names are original (`AGENTS.md` §5).

| Base id | Display name | zh-Hant | Slot | Class | Weapon type |
|---|---|---|---|---|---|
| `windthread_longbow` | Windthread Longbow | 風弦長弓 | `weapon` | `archer` | `bow` |
| `ranger_leafcap` | Ranger's Leafcap | 遊俠葉帽 | `hat` | `archer` | — |
| `feathermail_jerkin` | Feathermail Jerkin | 羽甲短衫 | `top` | `archer` | — |
| `fernstride_leggings` | Fernstride Leggings | 蕨行護腿 | `pants` | `archer` | — |
| `emberwood_staff` | Emberwood Staff | 燼木法杖 | `weapon` | `mage` | `staff` |
| `starlit_circlet` | Starlit Circlet | 星輝頭環 | `hat` | `mage` | — |
| `ashweave_robe` | Ashweave Robe | 灰織法袍 | `robe` | `mage` | — |
| `ironroot_sword_shield` | Ironroot Sword & Shield | 鐵根刃盾 | `weapon` | `warrior` | `sword_shield` |
| `dawnsplitter_greatsword` | Dawnsplitter Greatsword | 破曉巨劍 | `weapon` | `warrior` | `greatsword` |
| `bramblehelm` | Bramblehelm | 荊棘盔 | `hat` | `warrior` | — |
| `thornplate_cuirass` | Thornplate Cuirass | 棘板胸甲 | `top` | `warrior` | — |
| `bouldershin_greaves` | Bouldershin Greaves | 磐石脛甲 | `pants` | `warrior` | — |
| `wildgrip_gloves` | Wildgrip Gloves | 野握手套 | `gloves` | any | — |
| `moonbead_earring` | Moonbead Earring | 月珠耳環 | `earring` | any | — |
| `emberheart_pendant` | Emberheart Pendant | 燼心墜飾 | `necklace` | any | — |

Materials: `ember_shard` (Ember Shard, 燼晶碎片), the common upgrade material, and `aether_core`
(Aether Core, 以太核心), the rare one (R-23.6). The currency is gold (金幣, R-23.17).

Rarity display names (R-23.2): Common 普通, Rare 稀有, Epic 史詩, Ultimate 至臻. The zh-Hant word for
the Ultimate tier is 至臻, not 終極技, so an item tier never reads as the ultimate skill (終極技,
`localization-zh-hant.md` §2.5). An item's display name is its base name; its tier shows as the
rarity colour (R-24.7) and the rarity word on the item card.

The validator checks: every class slot of R-23.1 has exactly one base per weapon type (two for the
Warrior's weapon), every universal slot has one base with no class, and every id is unique.

## 3. Implicit stat by slot

| Slot | Implicit stat key (R-22.5) |
|---|---|
| `weapon` | `basicAttackDamagePct` |
| `hat` | `critChance` |
| `top` | `maxHealthFlat` |
| `pants` | `moveSpeedPct` |
| `robe` | `maxHealthFlat` |
| `gloves` | `basicAttackSpeedPct` |
| `earring` | `skillCooldownPct` |
| `necklace` | `damagePct` |

**Per-base overrides.** A base may replace its slot's implicit (`content/gear/affixes`
`IMPLICIT_OVERRIDES`). The R-23.5 draw and the R-23.20 reroll still exclude the slot's implicit
stat, so an override names a stat that no affix of its slot carries: every stored item's affixes
stay what the draw gave, and no line repeats the implicit's stat. A test checks both.

| Base | Slot | Implicit stat key (R-22.5) | Why |
|---|---|---|---|
| `starlit_circlet` (Mage hat) | `hat` | `areaDamagePct` | the Mage's crit ceiling is 0 (R-20.12, D-565) |

A crit line (`critChance`, `critMultiplier`) on an item viewed as a class whose crit ceiling is 0
reads "No effect for the {class}" (zh-Hant "對{class}無效果") on the Armory card (R-20.12).

## 4. Affix lists

An affix is a stat key plus a display word. On the item card each affix is one line, the word in
small type then the stat label and value ("Honed · Crit Rate +1.3%", zh-Hant "精磨 · 爆擊率 +1.3%");
labels are `21` §3.5's. Each slot lists the affixes it may roll; the implicit's
stat is excluded at the draw (R-23.5). Every list holds at least four affixes, so an Ultimate item
can always roll four distinct ones (the validator checks it).

| Affix id | Display | zh-Hant | Stat key | Slots |
|---|---|---|---|---|
| `fierce` | Fierce | 兇猛 | `damagePct` | weapon, gloves |
| `honed` | Honed | 精磨 | `critChance` | weapon, gloves, earring |
| `cruel` | Cruel | 殘酷 | `critMultiplier` | weapon, hat, necklace |
| `hasty` | Hasty | 急速 | `basicAttackSpeedPct` | weapon |
| `heavy` | Heavy | 沉重 | `basicAttackDamagePct` | gloves |
| `sweeping` | Sweeping | 橫掃 | `areaDamagePct` | weapon, gloves, necklace |
| `of_cinders` | of Cinders | 餘燼之 | `elementPct` (Fire) | weapon, earring, necklace |
| `of_tides` | of Tides | 潮汐之 | `elementPct` (Water) | weapon, earring, necklace |
| `of_storms` | of Storms | 風暴之 | `elementPct` (Lightning) | weapon, earring, necklace |
| `of_roots` | of Roots | 根脈之 | `elementPct` (Earth) | weapon, earring, necklace |
| `focused` | Focused | 專注 | `skillCooldownPct` | hat |
| `stout` | Stout | 健壯 | `maxHealthPct` | hat, top, robe, necklace |
| `sturdy` | Sturdy | 堅實 | `maxHealthFlat` | pants |
| `warded` | Warded | 守護 | `damageReduction` | hat, top, robe, pants |
| `verdant` | Verdant | 回春 | `healthRegenPerSecond` | hat, top, robe, necklace |
| `gusting` | Gusting | 疾風 | `dashRechargePct` | pants |
| `elusive` | Elusive | 飄忽 | `evadeChance` | top, robe, pants, earring |
| `gleaning` | Gleaning | 拾穗 | `pickupRadiusPct` | pants, earring |

## 5. Worked example

An Epic `wildgrip_gloves` at `+3` with affixes `honed` (`q = 0.90`), `fierce` (`q = 1.00`) and
`sweeping` (`q = 0.85`):

- Budget: `GEAR_RARITY_BP[epic] × GEAR_SLOT_MULT[other] × (1 + GEAR_UPGRADE_BP_PCT × 3)`
  (R-23.4) = `15 × 1.0 × 1.24 = 18.6` BP.
- Implicit: `GEAR_IMPLICIT_SHARE × 18.6 = 7.44` BP of `basicAttackSpeedPct`, `7.44 × 0.0075 = +5.6%`.
- Each affix's share: `(18.6 − 7.44) / 3 = 3.72` BP. `honed`: `3.72 × 0.90 × 0.004 = +1.34%`
  crit chance; `fierce`: `3.72 × 1.00 × 0.01 = +3.7%` damage; `sweeping`:
  `3.72 × 0.85 × 0.012 = +3.8%` area damage.

The same item at `+4` recomputes every line from the new budget; the rolls `q` never change.

## 6. Upgrade, reroll and salvage totals

Totals to raise a fresh item to its maximum level (`+10` for every rarity, R-23.6), from R-23.6
(gold is `GOLD_UPGRADE_BASE × GEAR_RARITY_COST_MULT × Σ (L + 1)(L + 2) / 2`; every per-step price is a whole
number, so the path and the expected cost price each step the same way). The price path is the cost if
every attempt succeeds; the expected cost adds R-23.24's failed, reset and broken attempts (each
paid in full, a break repaired with a sigil and retried), solved exactly by
`tests/harness/upgrade-gold.ts`:

| Rarity | Max level | Ember Shards (path / expected) | Aether Cores (path / expected) | Gold (path / expected) |
|---|---|---|---|---|
| Common | 10 | 120 / 349 | 15 / 47 | 3,080 / 9,244 |
| Rare | 10 | 120 / 349 | 15 / 47 | 4,620 / 13,866 |
| Epic | 10 | 120 / 349 | 15 / 47 | 6,160 / 18,489 |
| Ultimate | 10 | 120 / 349 | 15 / 47 | 9,240 / 27,733 |

An item also breaks about 0.68 times on the way from `+0` to `+10` (expected), each break costing
one Mending Sigil (R-23.27).

Per-level gold for an Ultimate: 42, 126, 252, 420, 630, 882, 1,176, 1,512, 1,890, 2,310. The quadratic
price is the upgrade half of R-23.21's anti-inflation curve.

Affix rerolls (R-23.20) cost `GOLD_REROLL_BASE × GEAR_RARITY_COST_MULT × 2^min(n, GOLD_REROLL_DOUBLINGS_MAX)` gold and 5 Ember Shards:
an Ultimate's first reroll costs 450 gold, its fifth and every later one 7,200.

Salvage (R-23.7) returns the rarity's base materials, half of the materials spent on upgrades and a
quarter of the gold spent on upgrades and rerolls, each rounded down. Equipped items cannot be
salvaged.

## 7. Expected loot and gold per run

A sanity check of R-23.9 and R-23.18 on Normal, not a rule. A Classic victory holds ten round
clears, the Guardian and the final boss:

- **Items:** about `0.30 × 10 = 3` round items, `1 + 2` boss items and a few elite items, so six to
  eight.
- **Ember Shards:** round shards `Σ (2 + floor(r / 2))` for `r = 1…10` = 45, plus elite shards.
- **Gold:** R-23.23's model: round gold `Σ (10 + 4r)` = 320; boss gold `60 + 150` = 210; elites
  `20 × 8` = 160; the Gilded Imp `2.25 × 30` = 67; kill gold `1,000 × 0.20 × 1.3` = 260. About
  1,017 gold in all.

So one Ultimate at `+10` takes about eight runs of shards and, against this model, about 27.3 runs
of expected gold (9.1 on the price path alone). The model is not R-23.21's check: the headless
economy test (`tests/headless/economy-pacing.test.ts`) plays the full Classic bot run (Normal, the
Emberling with the mid build of `tests/harness/mid-build.ts`, with the Lodestone and sigil drops of
`DECISIONS.md` D-578) on seeds 1 to 80 and takes the median gold of the runs that end in victory
only (R-23.21's amendment, D-582, D-569): 33 of the 80 win, with a median of 939 gold, so the
expected 27,733 gold is about 29.5 runs, near R-23.21's target
of `GOLD_RUNS_TO_MAX_TARGET`, and the test asserts `[GOLD_RUNS_TO_MAX_MIN, GOLD_RUNS_TO_MAX_MAX]`.
A run that dies or reaches its tick cap is not a victory and does not enter the median. If the measured figure leaves the band, a balance pass retunes
`GOLD_UPGRADE_BASE` alone (R-23.21).

## 8. Loot flow

1. **Drop (sim).** At a round clear or a qualifying death, the loot system rolls R-23.9–R-23.11 and
   R-23.18 from `STREAM_GEAR` and spawns pickups (R-23.12, R-23.19; gold may merge into a live gold
   pickup), then an elite's Lodestone roll (R-23.29) or a boss's Mending Sigil roll (R-23.31) from
   `STREAM_FIND` (R-23.33), so a find never moves a `STREAM_GEAR` draw. Each
   spawn emits `LootDropped` (`02` §8.2).
2. **Collect (sim).** A pickup inside the pickup radius is collected into `world.loot`
   (R-23.14) and emits `LootCollected`. Round clears and portal entry collect every live pickup. A
   collected Lodestone vacuums everything then on the ground (R-23.30).
3. **Settle (services).** At `RUN_RESULTS` the settle transaction (R-18.8) appends the ledger's
   items to the inventory with fresh `uid`s (`12` §16), adds the materials, the gold and the Mending
   Sigils (R-23.31), then applies
   R-23.8's overflow salvage. An unconverted guest run credits nothing (`12` §8.1.2).
4. **Camp (ui → services).** The Armory equips, upgrades, rerolls and salvages (`08` §16); each action is
   one profile write (`12` §8).
5. **Next run (app → sim).** The launch folds the class's equipped items into
   `RunConfig.buildEntries` and `RunConfig.weaponType` (R-22.8, R-23.15).

## 9. Module placement

| Module | Holds | Layer |
|---|---|---|
| `content/gear` | base items, affixes, materials, slot sets, validation | L1 |
| `content/classes` | the `WeaponType` union and R-23.3's modifier rows (declared in branch B2); `ClassDef.slots` (B4) | L1 |
| `sim/loot` | the loot system, the pickup spawn and collection, the ledger | L2 |
| `services/save` | the `inventory` domain, its migration step and the settle credit | L3 |
| `ui/hub/armory` | the Armory screen | L5 |

`content/gear` is the registry for slots and `content/classes` for weapon types (R-23.3): no `switch` on a slot or a type outside
its registry (`AGENTS.md` §3).
