# M2 — Build and Reward Loop Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three weapon archetypes that change how the player attacks, a five-slot item model with small, legible rolls, pick-1-of-3 reward offers after encounters, run-scoped currencies that each have a sink, so that players can explain their build identity.

**Architecture:** Items are generated in the core into a fixed-capacity inventory. Offers roll their items from the `"offers"` stream at `Open` and at `Reroll`; the `"drops"` stream is reserved for world drops. Every reward is a semantic event carrying `contributorIds`/`payerId` from solo day 1. Weapons are records that point at their own attack timelines (M1), so a weapon change swaps behavior, not a stat line. The compare tooltip and loot labels are view-model channels built from item data.

**Tech Stack:** M0/M1 stack.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M2, §1.2 B1–B9, §1.4 P2 (run half), §5 D6/D7/D9; [`03-loot-builds.md`](../03-loot-builds.md) §7 R1–R3/R5/R7, §8.1; [`05-progression-economy.md`](../05-progression-economy.md) §5 (Gold, Build fuel rows); [`02-combat-character.md`](../02-combat-character.md) §8.2; [`06-player-experience-ux.md`](../06-player-experience-ux.md) R9/R10; pack 08 slice table (`pack/08-proposed-game-direction.md`, "Passive / skill modifiers | 8–12"). Conventions: [README.md](README.md).

## Global Constraints

- 3 weapon archetypes with distinct behavior (03 §8.1; pack 08 allows 3–5).
- Five slots: weapon, helm, torso and ring are `Scope.Persistent` slots; run-relic is the `Scope.Run` slot and empties on death (03 R2). Items equipped into persistent slots during a run are carried into the bank at settlement (M4).
- Rarity: Common → Fine → Rare with 1 → 2 → 3 affix lines (08 B3; 03 R3).
- **Owner gate — loud tier at MVP: 08 §3 M2/B3 vs 03 R3 disagree — owner decides.** 08 §3 M2 lists "one loud tier" in scope and B3 asks for exactly one loud tier "with its own icon treatment"; 03 R3 says "one loud tier later" (P1). The model supports both: a loud tier is one more `RarityDef` record with `Loud = true` and an icon treatment, added by Task 1 Step 6 only if the owner says MVP. Its magnitude has no value for this game (D4's 1.5× is a reference, not ours): PA-4 placeholder `rarity.loud_multiplier`.
- Upgrade ladder deterministic, range shown before commit; no gambling on the last rung (08 B3).
- **Owner gate — smith currency (D6).** The smith is a hub service only, built in M4 and paid in a persistent currency; which persistent currency pays is the owner's call (D6). M2 builds no smith service and no smith currency path: Task 6 ships only the engine-neutral upgrade core (`UpgradeService.Preview/Apply` on an `ItemInstance` through `ISpendSource`), tested with a fake spend source. The cost is data — `Cost { ContentId Currency; int Amount; }` — so the ruling changes M4's `upgrades.json` and one currency record, not `UpgradeService`.
- Run currencies only: Gold and Build Fuel, one job and one faucet each, and at least one sink each (05 §5 table; AGENTS.md §5 — no currency without a sink). Gold's sinks per 05 §5 are "run shops/services, rerolls"; M2 builds the reroll sink. Build Fuel's sink per 05 §5 is "boon/ability purchases per run"; M2 builds it as run-scoped passive/skill modifier purchases (Task 4a). Persistent currencies are M4.
- Party-slot capacity comes from placeholder rule `party.max_slots` (PA-5, 08 D9 open). Every per-player row (ledger, contributors) is sized from it; solo uses slot 0.
- Content seed = 8 of 03's 16 item concepts + 5 of its 10 synergies, **only after the owner ratifies them (08 D7)**; the concepts are original designs [U], not evidence. The modifier records of Task 4a have no ratified design either: their set is owner content (D7's ratification covers it or a separate owner call does; open).
- Systems: every system a task adds implements `ISimSystem` (`void Run(Simulation sim)`) and, in that task, adds one `{ id, order }` record to `<game>/content/systems.json` and one `SystemCatalog` entry (M0 Task 5), in the 500–599 rewards/economy band: `sys.offers` 500 (Task 5), `sys.ledger` 510 (Task 4), `sys.inventory` 520 (Task 1), `sys.build_shop` 530 (Task 4a). `SystemCatalog` registers `Func<Simulation, ISimSystem>` factories; a system takes no constructor argument besides `Simulation` and reaches another system through `sim.Get<T>()`.
- Hashed state: every system a task adds that holds run state implements `IHashContributor` (M0 Task 5) in that task, and that task adds a test that changing only that state changes `StateHasher.Hash`.
- Rule-naming fields: a record field whose value is a rule ID is a `string` whose name ends in `Rule`.
- `enum Scope { Run, Persistent }` is declared once, in Task 4 (`src/Core/Economy/Scope.cs`); later plans consume it.
- Event kinds: every kind a task emits is registered in `<game>/content/events/items.events.json` in that task, and the emitting system lists it in its `static readonly string[] Emits` (README "Event kinds"; M0 Task 5; unregistered kinds fail at sim construction with `content.event_registered`). M2 consumes only kinds defined in M0, M1 or M2. Only an `ISimSystem` inside `Step` emits an event; hub operations (the M4 smith) run outside `Step` and emit none.
- View code goes in M1 Task 1a's View project and its tests in `<game>/tests/View.Tests/`; any View record is checked by M1 Task 1a's `ViewContentValidator`, never by Core.
- No trading, no filter UI, no codex implementation, no persistent unlocks (08 §3 M2 scope out).

## Review Focus

- Inventory full when a reward is picked → Task 5 test: offer stays open, a `reward.declined_full` event is emitted, nothing lost or duplicated.
- An affix rolls outside its displayed range → Task 1 test: 10 000 rolls all inside the record's `[min,max]`; Task 7 test: the tooltip shows exactly that range.
- Rerolling an offer changes items the player already owns or the next room's drops → Task 5 test: `Open` and `Reroll` draw only from `"offers"`; `"drops"` draw count unchanged.
- Gold spent below zero by two same-tick purchases → Task 4 test: second purchase rejected, ledger never negative.
- A currency with no sink → Task 4 validator rule `currency.has_sink`.
- The smith debits a currency whose record does not list `sink.smith_upgrade` → Task 6 validator rule `upgrade.currency_lists_sink`.
- CI turns red only because the modifier set is not ratified yet → Task 4a: `modifier.count_in_slice_range` reports "not ratified" and passes until the ratified flag is set.
- Swapping weapons mid-attack leaves the old timeline running → Task 2 test: an `Inventory.Equip` into the weapon slot is legal only in idle or recovery; in windup/active it buffers.
- A loud tier shipped without an owner ruling → Task 1: no `Loud` record exists unless Step 6 ran.

---

### Task 1: Item, slot, rarity and affix model

**Files:**
- Create: `<game>/src/Core/Items/ItemInstance.cs`, `AffixDef.cs`, `RarityDef.cs`, `Inventory.cs`, `InventorySystem.cs`, `ItemGenerator.cs`; `<game>/content/affixes/*.json`, `<game>/content/rarities/{common,fine,rare}.json`, `<game>/content/slots.json`, `<game>/content/rules/items.rules.json`, `<game>/content/events/items.events.json`, `<game>/src/Core/Items/SlotDef.cs`
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<AffixDef> Affixes`, `Registry<RarityDef> Rarities`, `Registry<SlotDef> Slots`; `<game>/content/systems.json` and `SystemCatalog` — add `sys.inventory`, order 520
- Test: `<game>/tests/Core.Tests/ItemModelTests.cs`

**Interfaces:**
- Consumes: `Registry<T>`, `Rng`, `died` (M1 Task 4).
- Produces: `ItemInstance { int Serial; ContentId Base; ContentId Rarity; AffixRoll Affix0, Affix1, Affix2; byte AffixCount; byte UpgradeRank; }` (value type, inventory-pooled; three fields because 08 B3 caps lines at 3 and C# 9 has no fixed-size struct arrays; `ref readonly AffixRoll ItemInstance.AffixAt(int i)` reads `i < AffixCount`); `AffixRoll { ContentId Affix; int Value; }`; `AffixDef { ContentId Id; ContentId[] Slots; int Min; int Max; ContentId Hook; ContentId ConditionTag; }`; `RarityDef { ContentId Id; int AffixLines; bool Loud; ContentId IconTreatment; }` (`IconTreatment` resolves against View records, so `ViewContentValidator` checks it, not Core); `ItemGenerator.Roll(ContentId baseId, ContentId rarity, int depth, Rng rng) -> ItemInstance` (the caller passes the stream: `"offers"` for offers, `"drops"` for world drops); `Inventory(int capacity)`; `Inventory.Equip(EntityId who, int slotIndex, int serial)` — the one equip API for every slot, weapons included (Task 2 adds the weapon-slot rule); `SlotDef { ContentId Id; bool ClearsOnDeath; }` (Task 4 adds `Scope`); slot `run_relic` marked `ClearsOnDeath`; `InventorySystem(Simulation sim) : ISimSystem` (`sys.inventory`, order 520) owns the `Inventory` (other code reaches it through `sim.Get<InventorySystem>().Inventory`) and is the one system that applies `Inventory` changes on the tick: `Run(sim)` scans this tick's `died` events in ring order and empties the dead entity's `ClearsOnDeath` slots, then applies equips buffered by Task 2; it implements `IHashContributor` over the inventory's items and slots and the buffered equips. Events emitted (registered; `InventorySystem.Emits`): `item.equipped` (`A` = item base, `B` = slot id), `item.cleared` (relic emptied on `died`).

- [ ] **Step 1: Failing tests** — `Rarity_sets_affix_count_1_2_3`; `Affix_values_inside_declared_range_over_10k_rolls`; `No_duplicate_affix_on_one_item`; `Affix_only_rolls_on_allowed_slots`; `Roll_draws_only_from_the_rng_passed_in` (two streams, only the passed one advances); `Relic_slot_clears_on_died_event` (through `sys.inventory` in the same tick; `item.cleared` emitted once); `Inventory_system_registered_at_order_520`; `Inventory_change_changes_hash` (only one equipped item differs → hashes differ); `Validator_rejects_rarity_with_more_than_3_lines` (`RuleId "rarity.max_affix_lines"`); `Validator_accepts_zero_or_one_loud_rarity_and_rejects_two` (`RuleId "rarity.single_loud_tier"`, fixtures with 0, 1 and 2 `Loud` records); `Loud_rarity_without_icon_treatment_rejected` (`RuleId "rarity.loud_icon"`).
- [ ] **Step 2–4:** FAIL → implement → PASS. The `Loud` flag changes only the icon treatment and the `rarity.loud_multiplier` hook (PA-4 placeholder; tests inject it); no code path branches on a rarity id.
- [ ] **Step 5: Commit** — `"Items: five-slot model with small legible affix rolls"`
- [ ] **Step 6 (only if the owner rules the loud tier into MVP):** add `<game>/content/rarities/loud.json` (`Loud: true`, an `IconTreatment`, `AffixLines` ≤ 3) and the `rarity.loud_multiplier` rule record (`placeholder` until set). Run `tools/Validate` — exit 0. Commit `"Items: loud rarity tier"`. If the owner rules it out or defers it, record the ruling in `<game>/docs/decisions/` and skip.

### Task 2: Weapon records that own their moveset

**Files:**
- Modify: `<game>/src/Core/Content/WeaponDef.cs` (M0 Task 4a's record) — add moveset fields; do not redefine its existing fields (its `Attack` is the weapon's basic attack)
- Create: `<game>/content/weapons/{archetype_a,archetype_b,archetype_c}.json` (names from the ratified seed), their `content/attacks/*.json`
- Test: `<game>/tests/Core.Tests/WeaponTests.cs`

**Interfaces:**
- Consumes: `AttackDef`, `AttackRunner` (M1 Tasks 2 and 4), `Registry<T>`, `Inventory.Equip` (Task 1).
- Produces: `WeaponDef` gains `ContentId[] Specials; ContentId DodgeInteraction;` (the basic stays M0's `Attack` field, now an `AttackDef` id); equipping into the weapon slot goes through `Inventory.Equip` and swaps the wielder's attack set in `AttackRunner`; it is legal in idle or recovery and buffers in windup/active; `sys.inventory` (520, after `sys.attack` 220) applies a buffered equip on the first tick the wielder is idle or in recovery. No new event kinds (emits Task 1's `item.equipped`).

- [ ] **Step 1: Failing tests** — `Each_archetype_has_distinct_basic_timeline` (validator rule `weapon.distinct_basic`: no two weapons share `Attack`); `Weapon_equip_during_windup_buffers_until_idle`; `Weapon_equip_changes_attack_events_not_only_damage` (same input trace, archetype A vs B → different `attack.active` tick pattern).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Items: weapon records that own their moveset"`

### Task 3: Reward events with attribution fields

**Files:**
- Create: `<game>/src/Core/Rewards/RewardEvent.cs`
- Test: `<game>/tests/Core.Tests/RewardAttributionTests.cs`

**Interfaces:**
- Produces: event kinds (registered) `reward.offered`, `reward.taken`, `reward.declined_full`, `reward.rerolled`; a fixed-capacity side table `RewardMeta { ulong EventTick; OwnerSlot PayerId; byte ContributorCount; }` keyed by event index, folded into the golden hash as an `IHashContributor` (owned by `sys.offers`, which writes it) so contributor and payer ids are replay-checked, with `ContributorIds` a slice of a buffer preallocated at `capacity × party.max_slots` (PA-5; 08 B9; solo uses slot 0 and fills one contributor).

- [ ] **Step 1: Failing test** — `Solo_reward_has_player0_as_payer_and_only_contributor`; `Contributors_listed_in_ascending_slot_order`; `Contributor_buffer_sized_from_party_max_slots` (injected value 3 → a fourth contributor is rejected).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Rewards: attribution fields on every reward event"`

### Task 4: Run currencies — Gold and Build Fuel

Before offers (Task 5) and the Build Fuel shop (Task 4a), which both spend through this ledger.

**Files:**
- Create: `<game>/src/Core/Economy/Scope.cs`, `CurrencyDef.cs`, `FaucetDef.cs`, `Cost.cs`, `RunLedger.cs`, `LedgerSystem.cs`; `<game>/content/currencies/gold.json`, `build_fuel.json`; `<game>/content/faucets/*.json`; `<game>/content/rules/economy.rules.json` (faucet amounts as PA-4 placeholders `economy.gold_per_kill`, `economy.fuel_per_kill`; `economy.ledger_pending_capacity`)
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<CurrencyDef> Currencies`, `Registry<FaucetDef> Faucets`; `SlotDef` and `<game>/content/slots.json` (Task 1) — add `Scope Scope` (weapon, helm, torso, ring `Persistent`; `run_relic` `Run`); `<game>/content/systems.json` and `SystemCatalog` — add `sys.ledger`, order 510
- Test: `<game>/tests/Core.Tests/RunLedgerTests.cs`

**Interfaces:**
- Consumes: `died` (M1 Task 4) and its `SourceOwner`.
- Produces: `enum Scope { Run, Persistent }` (declared here, once; later plans consume it); `CurrencyDef { ContentId Id; Scope Scope; ContentId Faucet; ContentId[] Sinks; string Tooltip; }` — Gold: faucet `faucet.kill_or_chest`, sinks `[sink.reroll]` (05 §5 also lists run shops/services; they join the list when built); Build Fuel: faucet `faucet.encounter_drop`, sinks `[sink.build_modifier]`; the persistent currency the owner picks for the smith lists `sink.smith_upgrade` (M4); `FaucetDef { ContentId Id; FaucetKind Kind /* Event | Settlement | Milestone */; ContentId EventKind; string AmountRule; }` — both M2 faucets are `Kind = Event` and fire on `died` of a `World`-owned entity (05 §5: Gold from "kills/chests in-run", Build Fuel "dropped inside encounters only"), crediting the event's `SourceOwner` when it is a player slot (05 C4 per-player ledger); `Cost { ContentId Currency; int Amount; }` (shared by Tasks 4a and 6); `RunLedger` per `OwnerSlot`, rows sized from `party.max_slots` (PA-5; solo uses row 0 — 08 day-1 item 8 shape); `Credit(OwnerSlot, ContentId currency, int amount, ContentId faucet)`; `bool TrySpend(OwnerSlot, ContentId currency, int amount, ContentId sink)`; `ResetOnRunEnd()` zeroes run-scoped rows; every `Credit` and successful `TrySpend` is appended to a pending list preallocated at `Rules.GetInt("economy.ledger_pending_capacity")` (PA-4 placeholder; overflow throws naming the capacity); `LedgerSystem(Simulation sim) : ISimSystem` (`sys.ledger`, order 510; owns the `RunLedger`, reached through `sim.Get<LedgerSystem>().Ledger`; `Run(sim)` scans this tick's events in ring order and credits every faucet with `Kind = Event` whose `EventKind` matches and whose currency has `Scope = Run`, faucets in ascending id, then emits the pending list in append order and clears it, so a spend made after 510 (e.g. `sys.build_shop` 530) is emitted at 510 of the next tick; implements `IHashContributor` over the ledger rows and the pending list); validator rule `currency.single_faucet` accepts a faucet of any `Kind`; `LedgerSystem` never reads or writes a `Persistent` currency. Events emitted (registered; `LedgerSystem.Emits`): `currency.credited`, `currency.spent` — `sys.ledger` is their only emitter.

- [ ] **Step 1: Failing tests** — `Ledger_system_is_the_only_currency_emitter` (`LedgerSystem.Emits` lists both kinds; a spend made at 500 in tick t → `currency.spent` at tick t, one made at 530 → tick t + 1); `Slot_scopes_loaded_from_record` (weapon, helm, torso, ring `Persistent`; `run_relic` `Run`); `Credit_from_undeclared_faucet_rejected` (`RuleId "currency.single_faucet"`); `Spend_to_undeclared_sink_rejected`; `Currency_without_sink_rejected` (`RuleId "currency.has_sink"`); `Never_negative_under_same_tick_spends`; `Run_end_zeroes_run_scope`; `Ledger_rows_sized_from_party_max_slots`; `Validator_requires_one_sentence_tooltip` (05 §5 rule c); `Kill_credits_killer_slot_from_both_faucets` (injected amounts); `World_kill_credits_nobody`; `Ledger_credits_only_event_faucets` (a `Settlement` and a `Milestone` faucet on `died` pass `currency.single_faucet` and credit nothing); `Ledger_row_changes_hash` (only one row's Gold differs → hashes differ); `Ledger_never_touches_persistent_currency` (a `Persistent` currency with an `Event` faucet on `died` → no `currency.credited`, no ledger row).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Economy: run-scoped Gold and Build Fuel ledgers"`

### Task 4a: Build Fuel sink — run-scoped passive/skill modifiers

05 §5: Build Fuel's sole sink is "boon/ability purchases per run". Pack 08's slice table sets the modifier count range; M2 builds the purchase path and loads the owner-ratified modifier set (open, Global Constraints). Prices are PA-4 placeholders.

**Files:**
- Create: `<game>/src/Core/Economy/BuildShop.cs`, `BuildShopSystem.cs`, `<game>/src/Core/Items/ModifierDef.cs`; `<game>/content/modifiers/*.json` (owner-ratified set); `<game>/content/rules/build_shop.rules.json` (prices as placeholders; `slice.passive_modifiers_min` and `slice.passive_modifiers_max` with `status: "set"`, `source: "pack 08 slice table, Passive / skill modifiers"`; `modifiers.ratified`, `placeholder` with value 0 until the owner ratifies the set, then 1 with the ruling as `source`)
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<ModifierDef> Modifiers`; `<game>/content/systems.json` and `SystemCatalog` — add `sys.build_shop`, order 530
- Test: `<game>/tests/Core.Tests/BuildShopTests.cs`

**Interfaces:**
- Consumes: `RunLedger`, `Cost` (Task 4), `HookRegistry` / `IModifierHook` (M1 Task 4).
- Produces: `ModifierDef { ContentId Id; ContentId Hook; string PriceRule; }` (its `Cost` is `{ build_fuel, Rules.GetInt(PriceRule) }`, PA-4); `BuildShop.Buy(OwnerSlot buyer, EntityId wielder, ContentId modifier) -> bool` — `TrySpend(buyer, build_fuel, amount, sink.build_modifier)` on `sim.Get<LedgerSystem>().Ledger`, then registers the modifier's hook on the wielder in `sim.Get<CombatSystem>().Hooks` for the rest of the run; run end clears them. `Buy` is called only from `BuildShopSystem(Simulation sim) : ISimSystem` (`sys.build_shop`, order 530; `Run(sim)` turns this tick's buy action in `InputIntent.Buttons` plus the selected modifier in `InputIntent.Choice` (1-based index into `Modifiers` in ascending id; 0 = none, no purchase) into `Buy` calls in ascending player slot; one choice surface at a time: while `sim.Get<OfferSystem>().OwnedChoiceThisTick(slot)` is true, `BuildShopSystem` ignores that player's `Choice` and buy button (an offer open at the start of the tick owns `Choice` for the whole tick, even after the pick closes it); implements `IHashContributor` over the modifiers bought per wielder; bindings in M1 Task 9's `default_actions.json`), so every purchase is replayed. Validator rule `modifier.count_in_slice_range`: runs only when `modifiers.ratified` is 1, and then requires the modifier record count to be within [`slice.passive_modifiers_min`, `slice.passive_modifiers_max`] (a scope ceiling from the pack, not a tuning value); while the flag is 0 it prints `modifier.count_in_slice_range: not ratified` in the validator's notice list and does not fail. Event emitted (registered; `BuildShopSystem.Emits`): `modifier.bought`; the fuel spend reaches the event ring as `sys.ledger`'s `currency.spent`.

- [ ] **Step 1: Failing tests** (prices and slice bounds injected) — `Buy_spends_build_fuel_and_applies_hook`; `Buy_without_enough_fuel_changes_nothing`; `Bought_modifiers_clear_at_run_end`; `Build_fuel_has_no_other_sink` (spending it to `sink.reroll` is rejected); `Buy_runs_from_intent_and_replays` (a recorded intent with the buy button and `Choice` = 2 replayed headless → same hash and one `modifier.bought` for the second modifier by ascending id; the buy button with `Choice` = 0 buys nothing); `Choice_with_open_offer_takes_offer_only` (an offer is open at the start of the tick and the intent carries the buy button with `Choice` = 2 → the offer takes option 2, closes, and no `modifier.bought` fires that tick; on the next tick the same intent buys modifier 2); `Bought_modifier_changes_hash`; `Modifier_count_reports_not_ratified_when_flag_unset` (count outside the bounds, flag 0 → no error, notice contains "not ratified"); `Modifier_count_outside_range_rejected_when_ratified` (flag 1 → `RuleId "modifier.count_in_slice_range"`); `Modifier_count_inside_range_accepted_when_ratified`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Economy: Build Fuel buys run-scoped modifiers"`

### Task 5: Pick-1-of-3 offers, depth floors, reroll valve

**Files:**
- Create: `<game>/src/Core/Rewards/OfferSystem.cs`, `<game>/content/rules/rewards.rules.json` (depth floors as placeholders, PA-4; `rewards.rerolls_per_offer` = 1 with `status: "set"`, `source: "08 §3 M2 'one reroll valve'"`)
- Modify: `<game>/content/systems.json` and `SystemCatalog` — add `sys.offers`, order 500
- Test: `<game>/tests/Core.Tests/OfferTests.cs`

**Interfaces:**
- Consumes: `ItemGenerator`, `RngStreams` (`"offers"` stream), `RunLedger` (Task 4).
- Produces: `OfferSystem(Simulation sim) : ISimSystem` (`sys.offers`, order 500; `bool OwnedChoiceThisTick(byte playerSlot)` is true when that player had an open offer at the start of this tick's `Run` (set before any `Take`, cleared at the start of the next `Run`), so a later system can tell that the offer owned `Choice` this tick even if the pick closed it; players are addressed by slot (`OwnerSlot.Player(n)` ↔ `n`; the offer's wielder entity is that slot's player entity); derives its `"offers"` stream once at construction and reaches the ledger and inventory through `sim.Get<LedgerSystem>()` and `sim.Get<InventorySystem>()`; `Run(sim)` turns this tick's offer actions — the pick in `InputIntent.Choice` (1–3 = take that option of the player's open offer; 0 = none) and the reroll action in `InputIntent.Buttons` (bindings in M1 Task 9's `default_actions.json`) — into `Take`/`Reroll` calls in ascending player slot; implements `IHashContributor` over open offers, their items and reroll counts); `OfferSystem.Open(EntityId player, int depth) -> OfferId` composes the offer and rolls its three items with `ItemGenerator.Roll(…, offersRng)`; `Take(OfferId, int choice)`; `Reroll(OfferId)` re-composes and re-rolls all three from `"offers"`, costs Gold through `RunLedger.TrySpend(…, sink: sink.reroll)`, and is allowed `Rules.GetInt("rewards.rerolls_per_offer")` times; offers never show two items with the same base. The `"drops"` stream is not touched by offers. Events emitted: `reward.offered`, `reward.taken`, `reward.declined_full`, `reward.rerolled` (Task 3).

- [ ] **Step 1: Failing tests** — `Offer_has_three_distinct_bases`; `Depth_floor_raises_minimum_rarity` (inject floors); `Open_and_reroll_draw_only_offers_stream` (`"drops"` draw count unchanged after `Open` + `Reroll`); `Reroll_beyond_allowance_rejected` (allowance injected); `Reroll_spends_gold_to_reroll_sink`; `Take_emits_reward_taken_with_meta`; `Full_inventory_keeps_offer_open_and_emits_reward_declined_full` (inventory unchanged, offer still takeable, no item lost or duplicated); `Take_reads_pick_from_Choice_not_Buttons` (an intent with `Choice` = 2 takes option 2; `Choice` = 0 with non-reroll button bits set takes nothing); `Reroll_count_changes_hash` (only the reroll count differs → hashes differ).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Rewards: pick-one-of-three offers with depth floors and reroll"`

### Task 6: Deterministic upgrade core with visible range

The smith is M4's hub service, paid in a persistent currency (Global Constraints, D6). M2 ships only the engine-neutral core that M4's smith calls: no smith service, no `upgrades.json`, no sink entry, no spend source over the run ledger.

**Files:**
- Create: `<game>/src/Core/Items/UpgradeService.cs`, `UpgradeDef.cs`, `<game>/src/Core/Economy/ISpendSource.cs`; fixtures under `tests/Core.Tests/content-fixtures/{good,bad}/upgrades_*`
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<UpgradeDef> Upgrades` (loaded from `upgrades.json`, which M4 ships; M2 loads it from fixtures only)
- Test: `<game>/tests/Core.Tests/UpgradeTests.cs`

**Interfaces:**
- Consumes: `ItemInstance` (Task 1), `Cost` (Task 4).
- Produces: `ISpendSource { bool TrySpend(ContentId currency, int amount, ContentId sink); }` (M4 adds `BankSpend`); `UpgradeDef` (the ladder rows `Preview` reads, each with its `Cost`); `UpgradeService(ISpendSource spend, Registry<UpgradeDef> ladder)`; `UpgradePreview Preview(in ItemInstance item)` → `{ int Rank; int NextRank; (ContentId Affix, int From, int To)[] Changes; Cost Cost; }`; `bool Apply(ref ItemInstance item)` spends `Cost` via `spend.TrySpend(Cost.Currency, Cost.Amount, sink.smith_upgrade)`, then produces exactly the previewed values (no roll); validator rule `upgrade.currency_lists_sink`: every `Cost.Currency` in `upgrades.json` names a currency whose `Sinks` contain `sink.smith_upgrade`. No event kinds: the upgrade runs outside `Step` (M4's hub), so any notice is View-side.

- [ ] **Step 1: Failing tests** (a fake `ISpendSource`) — `Apply_equals_preview_for_every_rank`; `Upgrade_consumes_no_rng_draws`; `Max_rank_preview_reports_no_next_rank`; `Apply_with_refusing_spend_source_changes_nothing`; `Cost_currency_is_read_from_record` (two fixtures naming different currencies → the fake sees each record's currency); `Apply_spends_only_through_the_spend_source` (a recording fake sees one `TrySpend` with the previewed cost and `sink.smith_upgrade`); `Upgrade_currency_without_smith_sink_rejected` (`RuleId "upgrade.currency_lists_sink"`).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Items: deterministic upgrade core with preview"`

### Task 7: Compare tooltip and loot-label channel (view-model)

**Files:**
- Create (in M1 Task 1a's View project): `<game>/src/View/ItemTooltipModel.cs`, `LootLabelChannel.cs`; adapter UI under `<game>/engines/<engine>/`
- Modify: `<game>/src/View/Content/ViewContentValidator.cs` (M1 Task 1a) — check every `RarityDef.IconTreatment` resolves to an icon-treatment View record (`content.unknown_reference`)
- Test: `<game>/tests/View.Tests/TooltipTests.cs`

**Interfaces:**
- Consumes: `ItemInstance`, equipped item in the same slot, `AffixDef`, `RarityDef`.
- Produces: `ItemTooltipModel.Build(in ItemInstance candidate, in ItemInstance equipped) -> TooltipVm { Line[] Lines; }` where each line has `Min`, `Max` (the affix record's range), `Delta`, `RollPercent` ((v−min)/(max−min), integer percent) and `TriggerText` from the affix's hook; `FitsBuildTag` true when any affix `ConditionTag` matches a tag on the equipped weapon or active statuses; `LootLabelChannel.Label(in ItemInstance) -> LabelVm { Rarity; IconTreatment; Tags[] }` — data channel only, no filter UI (08 B8). No event kinds.

- [ ] **Step 1: Failing tests** — `Tooltip_range_equals_affix_record_range` (for every affix in the fixture, `Line.Min/Max` equal the record's `Min/Max`); `Roll_percent_is_0_at_min_100_at_max`; `Delta_sign_correct_vs_equipped`; `Fits_build_tag_matches_condition_tag`; `Label_channel_lists_rarity_icon_and_tags`; `Unknown_icon_treatment_rejected_by_view_validator`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: compare tooltip and loot-label channel"`

### Task 8: Ratified content seed and exit instruments

**Files:**
- Create: content records for the 8 ratified items and 5 synergies; `<game>/tests/Core.Tests/SynergyTests.cs`; `<game>/docs/playtests/M2.md`

- [ ] **Step 1:** For each ratified synergy write one test that sets up its two parts and asserts the interaction's semantic event (e.g. status X on target + affix Y → `damage.applied` whose `CombatSystem.HookTrace` entry (M1 Task 4) contains hook Y's id).
- [ ] **Step 2: T-purpose** (02 §8.2) — encounter-choice survey after 3 runs on three encounter templates; record ability pick distribution per template. The owner closes D3's active-count fork from it (02 §10 item 6).
- [ ] **Step 3: T-build** (02 §8.2) — same encounter, two archetypes, **blind run order**; record approach metrics (positions held, CC used, dodge count) per archetype; the approach delta must exist at equal clear time.
- [ ] **Step 4: T-read** (02 §8.2) — prerequisite: D1 decided (M1 exit). Blind players classify each authored enemy telegraph from freeze-frames at each phase as dodgeable / blockable / interrupt-now, and post-active frames as "safe to punish?"; record hit rate per telegraph. The pass threshold has no source value: PA-4 placeholder `playtest.t_read_hit_rate`, reported against, not asserted.
- [ ] **Step 5:** Ask playtesters the M2 criterion question verbatim: "Players can explain their build identity." and 01 §8's question "is one 25-minute run worth repeating tomorrow?"; record answers.
- [ ] **Step 6: Verify** — `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate` all exit 0; CI green.
- [ ] **Step 7: Commit** — `"Content: ratified M2 seed, synergy tests and playtest record"`

## Exit

M2 is done when T-purpose and T-build show differentiated answers and approach deltas, T-read has a recorded result, both owner gates (loud tier; which persistent currency pays the smith, D6) have a recorded ruling, Task 6's upgrade core is built (the hub smith, `upgrades.json` and the sink entry are M4's), the modifier count check runs with `modifiers.ratified` set, and the playtest record is committed.
