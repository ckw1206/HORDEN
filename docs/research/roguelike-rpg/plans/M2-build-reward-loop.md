# M2 — Build and Reward Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three weapon archetypes that change how the player attacks, a five-slot item model with small, legible rolls, pick-1-of-3 reward offers after encounters and run-scoped currencies, so that players can explain their build identity.

**Architecture:** Items are generated in the core from the `"drops"` stream into a fixed-capacity inventory; every reward is a semantic event carrying `contributorIds`/`payerId` from solo day 1. Weapons are records that point at their own attack timelines (M1), so a weapon change swaps behavior, not a stat line. The compare tooltip and loot labels are view-model channels built from item data.

**Tech Stack:** M0/M1 stack.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M2, §1.2 B1–B9, §1.4 P2 (run half); [`03-loot-builds.md`](../03-loot-builds.md) §7 R1–R3/R5/R7, §8.1; [`05-progression-economy.md`](../05-progression-economy.md) §5 (Gold, Build fuel rows); [`06-player-experience-ux.md`](../06-player-experience-ux.md) R9/R10. Conventions: [README.md](README.md).

## Global Constraints

- 3 weapon archetypes with distinct behavior (03 §8.1; pack 08 allows 3–5).
- Five slots: weapon, helm, torso, ring, run-relic; the relic slot empties on death (03 R2).
- Rarity: Common → Fine → Rare with 1 → 2 → 3 affix lines; no loud tier at MVP (03 R3: "one loud tier later").
- Upgrade ladder deterministic, range shown before commit; no gambling on the last rung (08 B3).
- Run currencies only: Gold and Build Fuel, one job and one faucet each (05 §5 table). Persistent currencies are M4.
- Content seed = 8 of 03's 16 item concepts + 5 of its 10 synergies, **only after the owner ratifies them (08 D7)**; the concepts are original designs [U], not evidence.
- No trading, no filter UI, no codex implementation, no persistent unlocks (08 §3 M2 scope out).

## Review Focus

- Inventory full when a reward is picked → Task 5 test: offer stays open, `reward.declined_full` event, nothing lost or duplicated.
- An affix rolls outside its displayed range → Task 2 test: 10 000 rolls all inside the record's `[min,max]` and the tooltip shows exactly that range.
- Rerolling an offer changes items the player already owns or the next room's drops → Task 4 test: reroll draws only from `"offers"`; `"drops"` draw count unchanged.
- Gold spent below zero by two same-tick purchases → Task 6 test: second purchase rejected, ledger never negative.
- Swapping weapons mid-attack leaves the old timeline running → Task 1 test: swap is legal only in idle or recovery; in windup/active it buffers.

---

### Task 1: Weapon records that own their moveset

**Files:**
- Create: `<game>/src/Core/Items/WeaponDef.cs`, `<game>/content/weapons/{archetype_a,archetype_b,archetype_c}.json` (names from the ratified seed), their `content/attacks/*.json`
- Test: `<game>/tests/Core.Tests/WeaponTests.cs`

**Interfaces:**
- Consumes: `AttackDef`, `Registry<T>`.
- Produces: `WeaponDef { ContentId Id; ContentId Basic; ContentId[] Specials; ContentId DodgeInteraction; }`; `Equipment.EquipWeapon(EntityId who, ContentId weapon)` emits `equip.weapon`.

- [ ] **Step 1: Failing tests** — `Each_archetype_has_distinct_basic_timeline` (validator rule `weapon.distinct_basic`: no two weapons share `Basic`); `Swap_during_windup_buffers_until_idle`; `Swap_changes_attack_events_not_only_damage` (same input trace, archetype A vs B → different `attack.active` tick pattern).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Items: weapon records that own their moveset"`

### Task 2: Item, slot and affix model

**Files:**
- Create: `<game>/src/Core/Items/ItemInstance.cs`, `AffixDef.cs`, `RarityDef.cs`, `Inventory.cs`, `ItemGenerator.cs`; `<game>/content/affixes/*.json`, `<game>/content/rarities/*.json`, `<game>/content/slots.json`
- Test: `<game>/tests/Core.Tests/ItemModelTests.cs`

**Interfaces:**
- Produces: `ItemInstance { int Serial; ContentId Base; ContentId Rarity; AffixRoll[3] Affixes; byte AffixCount; byte UpgradeRank; }` (value type, inventory-pooled); `AffixRoll { ContentId Affix; int Value; }`; `AffixDef { ContentId Id; ContentId[] Slots; int Min; int Max; ContentId Hook; ContentId ConditionTag; }`; `RarityDef { ContentId Id; int AffixLines; }`; `ItemGenerator.Roll(ContentId baseId, ContentId rarity, int depth, Rng drops) -> ItemInstance`; `Inventory(int capacity)`, `Equip(EntityId, int slotIndex, int serial)`; slot `run_relic` marked `ClearsOnDeath`.

- [ ] **Step 1: Failing tests** — `Rarity_sets_affix_count_1_2_3`; `Affix_values_inside_declared_range_over_10k_rolls`; `No_duplicate_affix_on_one_item`; `Affix_only_rolls_on_allowed_slots`; `Relic_slot_clears_on_death_event`; `Validator_rejects_rarity_with_more_than_3_lines` (`RuleId "rarity.max_affix_lines"`).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Items: five-slot model with small legible affix rolls"`

### Task 3: Reward events with attribution fields

**Files:**
- Create: `<game>/src/Core/Rewards/RewardEvent.cs`
- Test: `<game>/tests/Core.Tests/RewardAttributionTests.cs`

**Interfaces:**
- Produces: event kinds `reward.offered`, `reward.taken`, `reward.declined_full`; a fixed-capacity side table `RewardMeta { ulong EventTick; OwnerSlot PayerId; byte ContributorCount; OwnerSlot[4] ContributorIds; }` keyed by event index (08 B9; solo fills one contributor).

- [ ] **Step 1: Failing test** — `Solo_reward_has_player0_as_payer_and_only_contributor`; `Contributors_listed_in_ascending_slot_order`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Rewards: attribution fields on every reward event"`

### Task 4: Pick-1-of-3 offers, depth floors, reroll valve

**Files:**
- Create: `<game>/src/Core/Rewards/OfferSystem.cs`, `<game>/content/rules/rewards.rules.json` (depth floors as placeholders, PA-4)
- Test: `<game>/tests/Core.Tests/OfferTests.cs`

**Interfaces:**
- Consumes: `ItemGenerator`, `RngStreams` (`"offers"` stream for offer composition; item rolls on `"drops"`).
- Produces: `OfferSystem.Open(EntityId player, int depth) -> OfferId`; `Take(OfferId, int choice)`; `Reroll(OfferId)` costs Gold (Task 6) and is allowed `Rules.GetInt("rewards.rerolls_per_offer")` times; offers never show two items with the same base.

- [ ] **Step 1: Failing tests** — `Offer_has_three_distinct_bases`; `Depth_floor_raises_minimum_rarity` (inject floors); `Reroll_draws_only_offers_stream`; `Take_emits_reward_taken_with_meta`; `Full_inventory_keeps_offer_open`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Rewards: pick-one-of-three offers with depth floors and reroll"`

### Task 5: Deterministic smith upgrade with visible range

**Files:**
- Create: `<game>/src/Core/Items/UpgradeService.cs`, `<game>/content/upgrades.json`
- Test: `<game>/tests/Core.Tests/UpgradeTests.cs`

**Interfaces:**
- Produces: `UpgradePreview Preview(int serial)` → `{ int Rank; int NextRank; (ContentId Affix, int From, int To)[] Changes; int Cost; }`; `Apply(int serial)` produces exactly the previewed values (no roll).

- [ ] **Step 1: Failing tests** — `Apply_equals_preview_for_every_rank`; `Upgrade_consumes_no_rng_draws`; `Max_rank_preview_reports_no_next_rank`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Items: deterministic smith upgrade with preview"`

### Task 6: Run currencies — Gold and Build Fuel

**Files:**
- Create: `<game>/src/Core/Economy/CurrencyDef.cs`, `RunLedger.cs`; `<game>/content/currencies/gold.json`, `build_fuel.json`
- Test: `<game>/tests/Core.Tests/RunLedgerTests.cs`

**Interfaces:**
- Produces: `CurrencyDef { ContentId Id; Scope Scope /* Run | Persistent */; ContentId Faucet; ContentId Sink; string Tooltip; }`; `RunLedger` per `OwnerSlot` (fixed 4 rows; solo uses row 0 — 08 day-1 item 8 shape); `Credit(OwnerSlot, ContentId currency, int amount, ContentId faucet)`; `bool TrySpend(OwnerSlot, ContentId currency, int amount, ContentId sink)`; emits `currency.credited` / `currency.spent`; `ResetOnRunEnd()` zeroes run-scoped rows.

- [ ] **Step 1: Failing tests** — `Credit_from_undeclared_faucet_rejected` (`RuleId "currency.single_faucet"`); `Spend_to_undeclared_sink_rejected`; `Never_negative_under_same_tick_spends`; `Run_end_zeroes_run_scope`; `Validator_requires_one_sentence_tooltip` (05 §5 rule c).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Economy: run-scoped Gold and Build Fuel ledgers"`

### Task 7: Compare tooltip and loot-label channel (view-model)

**Files:**
- Create: `<game>/src/View/ItemTooltipModel.cs`, `LootLabelChannel.cs`; adapter UI under `<game>/engines/<engine>/`
- Test: `<game>/tests/View.Tests/TooltipTests.cs`

**Interfaces:**
- Consumes: `ItemInstance`, equipped item in the same slot, `AffixDef`.
- Produces: `ItemTooltipModel.Build(in ItemInstance candidate, in ItemInstance equipped) -> TooltipVm { Line[] Lines; }` where each line has `Delta`, `RollPercent` ((v−min)/(max−min), integer percent) and `TriggerText` from the affix's hook; `FitsBuildTag` true when any affix `ConditionTag` matches a tag on the equipped weapon or active statuses; `LootLabelChannel.Label(in ItemInstance) -> LabelVm { Rarity; Tags[] }` — data channel only, no filter UI (08 B8).

- [ ] **Step 1: Failing tests** — `Roll_percent_is_0_at_min_100_at_max`; `Delta_sign_correct_vs_equipped`; `Fits_build_tag_matches_condition_tag`; `Label_channel_lists_rarity_and_tags`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: compare tooltip and loot-label channel"`

### Task 8: Ratified content seed and exit instruments

**Files:**
- Create: content records for the 8 ratified items and 5 synergies; `<game>/tests/Core.Tests/SynergyTests.cs`; `<game>/docs/playtests/M2.md`

- [ ] **Step 1:** For each ratified synergy write one test that sets up its two parts and asserts the interaction's semantic event (e.g. status X on target + affix Y → `damage.applied` with hook Y's id in the hook trace).
- [ ] **Step 2:** Run T-purpose and T-build (02 §8.2) on three encounter templates; record ability pick distribution and approach metrics (positions held, CC used, dodge count) per archetype at equal clear time.
- [ ] **Step 3:** Ask playtesters the M2 criterion question verbatim: "Players can explain their build identity." and 01 §8's question "is one 25-minute run worth repeating tomorrow?"; record answers.
- [ ] **Step 4: Verify** — `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate` all exit 0.
- [ ] **Step 5: Commit** — `"Content: ratified M2 seed, synergy tests and playtest record"`

## Exit

M2 is done when T-purpose and T-build show differentiated answers and approach deltas, and the playtest record is committed.
