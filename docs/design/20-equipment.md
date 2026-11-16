# 20 — Equipment, materials and loot

**Status:** designed for P4 (`15-roadmap.md` §13), not built. Every value is owner-to-confirm
(`DECISIONS.md` D-466, D-467).
**Owner layer(s):** L1 `content` (base items, affixes, materials), L2 `sim` (loot drops, pickups,
the run loot ledger), L3 `services/save` (the inventory domain), L5 `ui` (the Armory screen).
**Depends on:** `DESIGN-CHARTER.md` (binding), `01-core-rules.md` §20–§24 (every number),
`05-progression-meta.md` §20 (the meta loop), `12-save.md` §16 (the inventory domain),
`08-ui-ux.md` §16 (the Armory screen), `09-presentation.md` §15 (drop visuals).
**Rule IDs owned:** none. Every number is in `01-core-rules.md` §22–§24 and cited by ID.

## 1. Purpose and boundary

Gear and upgrade materials drop during a run, are collected as pickups, are credited to a saved
inventory when the run settles, and are equipped, upgraded and salvaged at camp (owner decision
(c), D-460). This document owns the content that fills R-23: the base items, the implicit and
affix lists, the material kinds and the loot flow. It owns no number.

What the gear does in a run is one frozen run constant (R-22.8, R-23.15): the sim never reads the
inventory, and the save never reads the sim.

## 2. Base items

One base item per (slot, class, weapon type) (R-23.11). Names are original (`AGENTS.md` §5).

| Base id | Display name | Slot | Class | Weapon type |
|---|---|---|---|---|
| `windthread_longbow` | Windthread Longbow | `weapon` | `archer` | `bow` |
| `ranger_leafcap` | Ranger's Leafcap | `hat` | `archer` | — |
| `feathermail_jerkin` | Feathermail Jerkin | `top` | `archer` | — |
| `swiftstride_leggings` | Swiftstride Leggings | `pants` | `archer` | — |
| `emberwood_staff` | Emberwood Staff | `weapon` | `mage` | `staff` |
| `starlit_circlet` | Starlit Circlet | `hat` | `mage` | — |
| `ashweave_robe` | Ashweave Robe | `robe` | `mage` | — |
| `ironroot_axe` | Ironroot Axe | `weapon` | `warrior` | `axe` |
| `dawnsplitter_greatsword` | Dawnsplitter Greatsword | `weapon` | `warrior` | `greatsword` |
| `bramblehelm` | Bramblehelm | `hat` | `warrior` | — |
| `thornplate_cuirass` | Thornplate Cuirass | `top` | `warrior` | — |
| `bulwark_greaves` | Bulwark Greaves | `pants` | `warrior` | — |
| `wildgrip_gloves` | Wildgrip Gloves | `gloves` | any | — |
| `moonbead_earring` | Moonbead Earring | `earring` | any | — |
| `hearthstone_pendant` | Hearthstone Pendant | `necklace` | any | — |

Materials: `ember_shard` (Ember Shard), the common upgrade material, and `aether_core` (Aether
Core), the rare one (R-23.6).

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

## 4. Affix lists

An affix is a stat key plus a display word. Each slot lists the affixes it may roll; the implicit's
stat is excluded at the draw (R-23.5). Every list holds at least four affixes, so an Ultimate item
can always roll four distinct ones (the validator checks it).

| Affix id | Display | Stat key | Slots |
|---|---|---|---|
| `fierce` | Fierce | `damagePct` | weapon, gloves |
| `keen` | Keen | `critChance` | weapon, gloves, earring |
| `cruel` | Cruel | `critMultiplier` | weapon, hat, necklace |
| `hasty` | Hasty | `basicAttackSpeedPct` | weapon |
| `heavy` | Heavy | `basicAttackDamagePct` | gloves |
| `sweeping` | Sweeping | `areaDamagePct` | weapon, gloves, necklace |
| `of_cinders` | of Cinders | `elementPct` (Fire) | weapon, earring, necklace |
| `of_tides` | of Tides | `elementPct` (Water) | weapon, earring, necklace |
| `of_storms` | of Storms | `elementPct` (Lightning) | weapon, earring, necklace |
| `of_roots` | of Roots | `elementPct` (Earth) | weapon, earring, necklace |
| `focused` | Focused | `skillCooldownPct` | hat |
| `stout` | Stout | `maxHealthPct` | hat, top, robe, necklace |
| `sturdy` | Sturdy | `maxHealthFlat` | pants |
| `warded` | Warded | `damageReduction` | hat, top, robe, pants |
| `mending` | Mending | `healthRegenPerSecond` | hat, top, robe, necklace |
| `fleet` | Fleet | `dashRechargePct` | pants |
| `elusive` | Elusive | `evadeChance` | top, robe, pants, earring |
| `gleaning` | Gleaning | `pickupRadiusPct` | pants, earring |

## 5. Worked example

An Epic `wildgrip_gloves` at `+3` with affixes `keen` (`q = 0.90`), `fierce` (`q = 1.00`) and
`sweeping` (`q = 0.85`):

- Budget: `GEAR_RARITY_BP[epic] × GEAR_SLOT_MULT[other] × (1 + GEAR_UPGRADE_BP_PCT × 3)`
  (R-23.4) = `15 × 1.0 × 1.24 = 18.6` BP.
- Implicit: `GEAR_IMPLICIT_SHARE × 18.6 = 7.44` BP of `basicAttackSpeedPct`, `7.44 × 0.0075 = +5.6%`.
- Each affix's share: `(18.6 − 7.44) / 3 = 3.72` BP. `keen`: `3.72 × 0.90 × 0.004 = +1.34%`
  crit chance; `fierce`: `3.72 × 1.00 × 0.01 = +3.7%` damage; `sweeping`:
  `3.72 × 0.85 × 0.012 = +3.8%` area damage.

The same item at `+4` recomputes every line from the new budget; the rolls `q` never change.

## 6. Upgrade and salvage totals

Totals to raise a fresh item to its maximum level, from R-23.6:

| Rarity | Max level | Ember Shards | Aether Cores | Essence |
|---|---|---|---|---|
| Common | 4 | 24 | 0 | 200 |
| Rare | 6 | 48 | 1 | 630 |
| Epic | 8 | 80 | 6 | 1,440 |
| Ultimate | 10 | 120 | 15 | 3,300 |

Salvage (R-23.7) returns the rarity's base materials plus half of what was spent on upgrades,
rounded down per material. Equipped items cannot be salvaged.

## 7. Expected loot per run

A sanity check of R-23.9 on Normal, not a rule. A Classic victory holds ten round clears, the
Guardian and the final boss: about `0.30 × 10 = 3` round items, `1 + 2` boss items and a few
elite items, so six to eight items. Round shards are `Σ (2 + floor(r / 2))` for `r = 1…10` = 45,
plus elite shards. Raising one Ultimate to `+10` therefore takes about three full runs of shards.
A balance pass re-measures this with `tools/economy-report.mjs` once branch B4 lands (`15` §13).

## 8. Loot flow

1. **Drop (sim).** At a round clear or a qualifying death, the loot system rolls R-23.9–R-23.11 from
   `STREAM_GEAR` and spawns pickups (R-23.12). Each spawn emits `LootDropped` (`02` §8.2).
2. **Collect (sim).** A pickup inside the pickup radius is collected into `world.loot`
   (R-23.14) and emits `LootCollected`. Round clears and portal entry collect every live pickup.
3. **Settle (services).** At `RUN_RESULTS` the settle transaction (R-18.8) appends the ledger's
   items to the inventory with fresh `uid`s (`12` §16) and adds the materials, then applies
   R-23.8's overflow salvage. An unconverted guest run credits nothing (`12` §8.1.2).
4. **Camp (ui → services).** The Armory equips, upgrades and salvages (`08` §16); each action is
   one profile write (`12` §8).
5. **Next run (app → sim).** The launch folds the class's equipped items into
   `RunConfig.buildEntries` and `RunConfig.weaponType` (R-22.8, R-23.15).

## 9. Module placement

| Module | Holds | Layer |
|---|---|---|
| `content/gear` | base items, affixes, materials, slot sets, weapon-type modifiers, validation | L1 |
| `sim/loot` | the loot system, the pickup spawn and collection, the ledger | L2 |
| `services/save` | the `inventory` domain, its migration step and the settle credit | L3 |
| `ui/hub/armory` | the Armory screen | L5 |

`content/gear` is the registry for slots and weapon types: no `switch` on a slot or a type outside
it (`AGENTS.md` §3).
