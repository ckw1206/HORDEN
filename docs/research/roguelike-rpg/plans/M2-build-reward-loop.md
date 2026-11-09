# M2 — Build and Reward Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three weapon archetypes that change how the player attacks, a five-slot item model with small, legible rolls, pick-1-of-3 reward offers after encounters, run-scoped currencies that each have a sink, so that players can explain their build identity.

**Architecture:** Items are generated in the core into a fixed-capacity inventory. Offers roll their items from the `"offers"` stream at `Open` and at `Reroll`; the `"drops"` stream is reserved for world drops. Every reward is a semantic event carrying `contributorIds`/`payerId` from solo day 1. Weapons are records that point at their own attack timelines (M1), so a weapon change swaps behavior, not a stat line. The compare tooltip and loot labels are view-model channels built from item data.

**Tech Stack:** M0/M1 stack.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M2, §1.2 B1–B9, §1.4 P2 (run half), §5 D6/D7/D9; [`03-loot-builds.md`](../03-loot-builds.md) §7 R1–R3/R5/R7, §8.1; [`05-progression-economy.md`](../05-progression-economy.md) §5 (Gold, Build fuel rows); [`02-combat-character.md`](../02-combat-character.md) §8.2; [`06-player-experience-ux.md`](../06-player-experience-ux.md) R9/R10; pack 08 slice table (`pack/08-proposed-game-direction.md`, "Passive / skill modifiers | 8–12"). Conventions: [README.md](README.md).

## Global Constraints

- 3 weapon archetypes with distinct behavior (03 §8.1; pack 08 allows 3–5).
- Five slots: weapon, helm, torso, ring, run-relic; the relic slot empties on death (03 R2).
- Rarity: Common → Fine → Rare with 1 → 2 → 3 affix lines (08 B3; 03 R3).
- **Owner gate — loud tier at MVP: 08 §3 M2/B3 vs 03 R3 disagree — owner decides.** 08 §3 M2 lists "one loud tier" in scope and B3 asks for exactly one loud tier "with its own icon treatment"; 03 R3 says "one loud tier later" (P1). The model supports both: a loud tier is one more `RarityDef` record with `Loud = true` and an icon treatment, added by Task 1 Step 6 only if the owner says MVP. Its magnitude has no value for this game (D4's 1.5× is a reference, not ours): PA-4 placeholder `rarity.loud_multiplier`.
- Upgrade ladder deterministic, range shown before commit; no gambling on the last rung (08 B3).
- **Owner gate — smith currency.** The smith is a hub service (08 §3 M2 "hub-smith upgrade"), but M2 has only run currencies, zeroed at run end, and the persistent currencies arrive in M4 (D6). Which currency pays for upgrades before M4 is the owner's call. The cost is data — `Cost { ContentId Currency; int Amount; }` — so the answer changes `upgrades.json`, not code.
- Run currencies only: Gold and Build Fuel, one job and one faucet each, and at least one sink each (05 §5 table; AGENTS.md §5 — no currency without a sink). Gold's sinks per 05 §5 are "run shops/services, rerolls"; M2 builds the reroll sink. Build Fuel's sink per 05 §5 is "boon/ability purchases per run"; M2 builds it as run-scoped passive/skill modifier purchases (Task 6a). Persistent currencies are M4.
- Party-slot capacity comes from placeholder rule `party.max_slots` (PA-5, 08 D9 open). Every per-player row (ledger, contributors) is sized from it; solo uses slot 0.
- Content seed = 8 of 03's 16 item concepts + 5 of its 10 synergies, **only after the owner ratifies them (08 D7)**; the concepts are original designs [U], not evidence. The modifier records of Task 6a have no ratified design either: their set is owner content (D7's ratification covers it or a separate owner call does; open).
- Event kinds: every kind a task emits is registered in `<game>/content/events/items.events.json` in that task, and the emitting system lists it in its `static readonly string[] Emits` (README "Event kinds"; M0 Task 5; unregistered kinds fail at sim construction with `content.event_registered`). M2 consumes only kinds defined in M0, M1 or M2.
- No trading, no filter UI, no codex implementation, no persistent unlocks (08 §3 M2 scope out).

## Review Focus

- Inventory full when a reward is picked → Task 4 test: offer stays open, a `reward.declined_full` event is emitted, nothing lost or duplicated.
- An affix rolls outside its displayed range → Task 1 test: 10 000 rolls all inside the record's `[min,max]`; Task 7 test: the tooltip shows exactly that range.
- Rerolling an offer changes items the player already owns or the next room's drops → Task 4 test: `Open` and `Reroll` draw only from `"offers"`; `"drops"` draw count unchanged.
- Gold spent below zero by two same-tick purchases → Task 6 test: second purchase rejected, ledger never negative.
- A currency with no sink → Task 6 validator rule `currency.has_sink`.
- Swapping weapons mid-attack leaves the old timeline running → Task 2 test: an `Inventory.Equip` into the weapon slot is legal only in idle or recovery; in windup/active it buffers.
- A loud tier shipped without an owner ruling → Task 1: no `Loud` record exists unless Step 6 ran.

---

### Task 1: Item, slot, rarity and affix model

**Files:**
- Create: `<game>/src/Core/Items/ItemInstance.cs`, `AffixDef.cs`, `RarityDef.cs`, `Inventory.cs`, `ItemGenerator.cs`; `<game>/content/affixes/*.json`, `<game>/content/rarities/{common,fine,rare}.json`, `<game>/content/slots.json`, `<game>/content/rules/items.rules.json`, `<game>/content/events/items.events.json`
- Test: `<game>/tests/Core.Tests/ItemModelTests.cs`

**Interfaces:**
- Consumes: `Registry<T>`, `Rng`, `died` (M1 Task 4).
- Produces: `ItemInstance { int Serial; ContentId Base; ContentId Rarity; AffixRoll[3] Affixes; byte AffixCount; byte UpgradeRank; }` (value type, inventory-pooled); `AffixRoll { ContentId Affix; int Value; }`; `AffixDef { ContentId Id; ContentId[] Slots; int Min; int Max; ContentId Hook; ContentId ConditionTag; }`; `RarityDef { ContentId Id; int AffixLines; bool Loud; ContentId IconTreatment; }`; `ItemGenerator.Roll(ContentId baseId, ContentId rarity, int depth, Rng rng) -> ItemInstance` (the caller passes the stream: `"offers"` for offers, `"drops"` for world drops); `Inventory(int capacity)`; `Inventory.Equip(EntityId who, int slotIndex, int serial)` — the one equip API for every slot, weapons included (Task 2 adds the weapon-slot rule); slot `run_relic` marked `ClearsOnDeath`. Events emitted (registered): `item.equipped` (`A` = item base, `B` = slot id), `item.cleared` (relic emptied on `died`).

- [ ] **Step 1: Failing tests** — `Rarity_sets_affix_count_1_2_3`; `Affix_values_inside_declared_range_over_10k_rolls`; `No_duplicate_affix_on_one_item`; `Affix_only_rolls_on_allowed_slots`; `Roll_draws_only_from_the_rng_passed_in` (two streams, only the passed one advances); `Relic_slot_clears_on_died_event`; `Validator_rejects_rarity_with_more_than_3_lines` (`RuleId "rarity.max_affix_lines"`); `Validator_accepts_zero_or_one_loud_rarity_and_rejects_two` (`RuleId "rarity.single_loud_tier"`, fixtures with 0, 1 and 2 `Loud` records); `Loud_rarity_without_icon_treatment_rejected` (`RuleId "rarity.loud_icon"`).
- [ ] **Step 2–4:** FAIL → implement → PASS. The `Loud` flag changes only the icon treatment and the `rarity.loud_multiplier` hook (PA-4 placeholder; tests inject it); no code path branches on a rarity id.
- [ ] **Step 5: Commit** — `"Items: five-slot model with small legible affix rolls"`
- [ ] **Step 6 (only if the owner rules the loud tier into MVP):** add `<game>/content/rarities/loud.json` (`Loud: true`, an `IconTreatment`, `AffixLines` ≤ 3) and the `rarity.loud_multiplier` rule record (`placeholder` until set). Run `tools/Validate` — exit 0. Commit `"Items: loud rarity tier"`. If the owner rules it out or defers it, record the ruling in `<game>/docs/decisions/` and skip.

### Task 2: Weapon records that own their moveset

**Files:**
- Modify: `<game>/src/Core/Content/WeaponDef.cs` (M0 Task 4a's record) — add moveset fields; do not redefine its existing fields
- Create: `<game>/content/weapons/{archetype_a,archetype_b,archetype_c}.json` (names from the ratified seed), their `content/attacks/*.json`
- Test: `<game>/tests/Core.Tests/WeaponTests.cs`

**Interfaces:**
- Consumes: `AttackDef`, `Registry<T>`, `Inventory.Equip` (Task 1).
- Produces: `WeaponDef` gains `ContentId Basic; ContentId[] Specials; ContentId DodgeInteraction;`; equipping into the weapon slot goes through `Inventory.Equip` and swaps the wielder's attack set; it is legal in idle or recovery and buffers in windup/active. No new event kinds (emits Task 1's `item.equipped`).

- [ ] **Step 1: Failing tests** — `Each_archetype_has_distinct_basic_timeline` (validator rule `weapon.distinct_basic`: no two weapons share `Basic`); `Weapon_equip_during_windup_buffers_until_idle`; `Weapon_equip_changes_attack_events_not_only_damage` (same input trace, archetype A vs B → different `attack.active` tick pattern).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Items: weapon records that own their moveset"`

### Task 3: Reward events with attribution fields

**Files:**
- Create: `<game>/src/Core/Rewards/RewardEvent.cs`
- Test: `<game>/tests/Core.Tests/RewardAttributionTests.cs`

**Interfaces:**
- Produces: event kinds (registered) `reward.offered`, `reward.taken`, `reward.declined_full`, `reward.rerolled`; a fixed-capacity side table `RewardMeta { ulong EventTick; OwnerSlot PayerId; byte ContributorCount; }` keyed by event index, with `ContributorIds` a slice of a buffer preallocated at `capacity × party.max_slots` (PA-5; 08 B9; solo uses slot 0 and fills one contributor).

- [ ] **Step 1: Failing test** — `Solo_reward_has_player0_as_payer_and_only_contributor`; `Contributors_listed_in_ascending_slot_order`; `Contributor_buffer_sized_from_party_max_slots` (injected value 3 → a fourth contributor is rejected).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Rewards: attribution fields on every reward event"`

### Task 4: Pick-1-of-3 offers, depth floors, reroll valve

**Files:**
- Create: `<game>/src/Core/Rewards/OfferSystem.cs`, `<game>/content/rules/rewards.rules.json` (depth floors and `rewards.rerolls_per_offer` as placeholders, PA-4)
- Test: `<game>/tests/Core.Tests/OfferTests.cs`

**Interfaces:**
- Consumes: `ItemGenerator`, `RngStreams` (`"offers"` stream), `RunLedger` (Task 6).
- Produces: `OfferSystem.Open(EntityId player, int depth) -> OfferId` composes the offer and rolls its three items with `ItemGenerator.Roll(…, offersRng)`; `Take(OfferId, int choice)`; `Reroll(OfferId)` re-composes and re-rolls all three from `"offers"`, costs Gold through `RunLedger.TrySpend(…, sink: sink.reroll)`, and is allowed `Rules.GetInt("rewards.rerolls_per_offer")` times; offers never show two items with the same base. The `"drops"` stream is not touched by offers. Events emitted: `reward.offered`, `reward.taken`, `reward.declined_full`, `reward.rerolled` (Task 3).

- [ ] **Step 1: Failing tests** — `Offer_has_three_distinct_bases`; `Depth_floor_raises_minimum_rarity` (inject floors); `Open_and_reroll_draw_only_offers_stream` (`"drops"` draw count unchanged after `Open` + `Reroll`); `Reroll_beyond_allowance_rejected`; `Take_emits_reward_taken_with_meta`; `Full_inventory_keeps_offer_open_and_emits_reward_declined_full` (inventory unchanged, offer still takeable, no item lost or duplicated).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Rewards: pick-one-of-three offers with depth floors and reroll"`

### Task 5: Deterministic smith upgrade with visible range

Blocked on the smith-currency owner gate (Global Constraints) only for the content value in `upgrades.json`; the code and tests proceed with an injected currency.

**Files:**
- Create: `<game>/src/Core/Items/UpgradeService.cs`, `<game>/content/upgrades.json`
- Test: `<game>/tests/Core.Tests/UpgradeTests.cs`

**Interfaces:**
- Consumes: `RunLedger` (Task 6) — or M4's persistent ledger if the owner picks a persistent currency.
- Produces: `Cost { ContentId Currency; int Amount; }` (shared with Task 6a); `UpgradePreview Preview(int serial)` → `{ int Rank; int NextRank; (ContentId Affix, int From, int To)[] Changes; Cost Cost; }`; `Apply(int serial)` spends `Cost` via the ledger, then produces exactly the previewed values (no roll). Event emitted (registered): `item.upgraded`.

- [ ] **Step 1: Failing tests** — `Apply_equals_preview_for_every_rank`; `Upgrade_consumes_no_rng_draws`; `Max_rank_preview_reports_no_next_rank`; `Apply_with_insufficient_currency_changes_nothing`; `Cost_currency_is_read_from_record` (two fixtures naming different currencies debit different ledgers).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Items: deterministic smith upgrade with preview"`

### Task 6: Run currencies — Gold and Build Fuel

**Files:**
- Create: `<game>/src/Core/Economy/CurrencyDef.cs`, `RunLedger.cs`; `<game>/content/currencies/gold.json`, `build_fuel.json`
- Test: `<game>/tests/Core.Tests/RunLedgerTests.cs`

**Interfaces:**
- Produces: `CurrencyDef { ContentId Id; Scope Scope /* Run | Persistent */; ContentId Faucet; ContentId[] Sinks; string Tooltip; }` — Gold: faucet `faucet.kill_or_chest`, sinks `[sink.reroll]` (05 §5 also lists run shops/services; they join the list when built); Build Fuel: faucet `faucet.encounter_drop`, sinks `[sink.build_modifier]`; `RunLedger` per `OwnerSlot`, rows sized from `party.max_slots` (PA-5; solo uses row 0 — 08 day-1 item 8 shape); `Credit(OwnerSlot, ContentId currency, int amount, ContentId faucet)`; `bool TrySpend(OwnerSlot, ContentId currency, int amount, ContentId sink)`; `ResetOnRunEnd()` zeroes run-scoped rows. Events emitted (registered): `currency.credited`, `currency.spent`.

- [ ] **Step 1: Failing tests** — `Credit_from_undeclared_faucet_rejected` (`RuleId "currency.single_faucet"`); `Spend_to_undeclared_sink_rejected`; `Currency_without_sink_rejected` (`RuleId "currency.has_sink"`); `Never_negative_under_same_tick_spends`; `Run_end_zeroes_run_scope`; `Ledger_rows_sized_from_party_max_slots`; `Validator_requires_one_sentence_tooltip` (05 §5 rule c).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Economy: run-scoped Gold and Build Fuel ledgers"`

### Task 6a: Build Fuel sink — run-scoped passive/skill modifiers

05 §5: Build Fuel's sole sink is "boon/ability purchases per run". Pack 08's slice has 8–12 passive/skill modifiers; M2 builds the purchase path and loads the owner-ratified modifier set (open, Global Constraints). Prices are PA-4 placeholders.

**Files:**
- Create: `<game>/src/Core/Economy/BuildShop.cs`, `<game>/src/Core/Items/ModifierDef.cs`; `<game>/content/modifiers/*.json` (owner-ratified set); `<game>/content/rules/build_shop.rules.json` (prices as placeholders)
- Test: `<game>/tests/Core.Tests/BuildShopTests.cs`

**Interfaces:**
- Consumes: `RunLedger`, `Cost` (Task 5), `HookRegistry` / `IModifierHook` (M1 Task 4).
- Produces: `ModifierDef { ContentId Id; ContentId Hook; Cost Cost; }` (the `Cost.Amount` comes from a rule ID in the record, PA-4); `BuildShop.Buy(OwnerSlot buyer, EntityId wielder, ContentId modifier) -> bool` — `TrySpend(buyer, build_fuel, amount, sink.build_modifier)`, then registers the modifier's hook on the wielder for the rest of the run; run end clears them. Validator rule `modifier.count_in_slice_range`: modifier record count within pack 08's 8–12 (a scope ceiling from the pack, not a tuning value). Event emitted (registered): `modifier.bought`.

- [ ] **Step 1: Failing tests** (prices injected) — `Buy_spends_build_fuel_and_applies_hook`; `Buy_without_enough_fuel_changes_nothing`; `Bought_modifiers_clear_at_run_end`; `Build_fuel_has_no_other_sink` (spending it to `sink.reroll` is rejected).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Economy: Build Fuel buys run-scoped modifiers"`

### Task 7: Compare tooltip and loot-label channel (view-model)

**Files:**
- Create: `<game>/src/View/ItemTooltipModel.cs`, `LootLabelChannel.cs`; adapter UI under `<game>/engines/<engine>/`
- Test: `<game>/tests/View.Tests/TooltipTests.cs`

**Interfaces:**
- Consumes: `ItemInstance`, equipped item in the same slot, `AffixDef`, `RarityDef`.
- Produces: `ItemTooltipModel.Build(in ItemInstance candidate, in ItemInstance equipped) -> TooltipVm { Line[] Lines; }` where each line has `Min`, `Max` (the affix record's range), `Delta`, `RollPercent` ((v−min)/(max−min), integer percent) and `TriggerText` from the affix's hook; `FitsBuildTag` true when any affix `ConditionTag` matches a tag on the equipped weapon or active statuses; `LootLabelChannel.Label(in ItemInstance) -> LabelVm { Rarity; IconTreatment; Tags[] }` — data channel only, no filter UI (08 B8). No event kinds.

- [ ] **Step 1: Failing tests** — `Tooltip_range_equals_affix_record_range` (for every affix in the fixture, `Line.Min/Max` equal the record's `Min/Max`); `Roll_percent_is_0_at_min_100_at_max`; `Delta_sign_correct_vs_equipped`; `Fits_build_tag_matches_condition_tag`; `Label_channel_lists_rarity_icon_and_tags`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: compare tooltip and loot-label channel"`

### Task 8: Ratified content seed and exit instruments

**Files:**
- Create: content records for the 8 ratified items and 5 synergies; `<game>/tests/Core.Tests/SynergyTests.cs`; `<game>/docs/playtests/M2.md`

- [ ] **Step 1:** For each ratified synergy write one test that sets up its two parts and asserts the interaction's semantic event (e.g. status X on target + affix Y → `damage.applied` with hook Y's id in the hook trace).
- [ ] **Step 2: T-purpose** (02 §8.2) — encounter-choice survey after 3 runs on three encounter templates; record ability pick distribution per template. The owner closes D3's active-count fork from it (02 §10 item 6).
- [ ] **Step 3: T-build** (02 §8.2) — same encounter, two archetypes, **blind run order**; record approach metrics (positions held, CC used, dodge count) per archetype; the approach delta must exist at equal clear time.
- [ ] **Step 4: T-read** (02 §8.2) — prerequisite: D1 decided (M1 exit). Blind players classify each authored enemy telegraph from freeze-frames at each phase as dodgeable / blockable / interrupt-now, and post-active frames as "safe to punish?"; record hit rate per telegraph. The pass threshold has no source value: PA-4 placeholder `playtest.t_read_hit_rate`, reported against, not asserted.
- [ ] **Step 5:** Ask playtesters the M2 criterion question verbatim: "Players can explain their build identity." and 01 §8's question "is one 25-minute run worth repeating tomorrow?"; record answers.
- [ ] **Step 6: Verify** — `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate` all exit 0; CI green.
- [ ] **Step 7: Commit** — `"Content: ratified M2 seed, synergy tests and playtest record"`

## Exit

M2 is done when T-purpose and T-build show differentiated answers and approach deltas, T-read has a recorded result, both owner gates (loud tier, smith currency) have a recorded ruling, and the playtest record is committed.
