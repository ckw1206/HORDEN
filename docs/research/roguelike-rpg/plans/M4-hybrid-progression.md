# M4 — Hybrid Progression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Runs feed a persistent bank — content unlocks, bounded permanent power and a hub with three services — through the persistent currencies (two at MVP, pending the owner's D6 confirmation), so that a failed run still pays into something the player wants, and the 3-death playtest passes.

**Architecture:** The five-layer persistence model (05 §4) becomes a per-field `Layer` tag checked by a sim test: L4 data must reset on run end, L1–L3 data lives only in the bank. `BankState` and every rule that changes it are Core types (`src/Core/Progression/`); Persistence references Core and only serializes them (AGENTS.md §3: a shared type is declared in the lowest layer that produces it). The bank store is a single small versioned file with atomic writes and pure migrations. It is written at two kinds of commit and never mid-run: a run-end transaction, settled exactly once by `RunId`, and a hub transaction after each hub purchase or House-Rule change, both called through Host's `RunDriver` (M3 Task 7). View settings are not bank data: Persistence writes them to a separate settings file whose contents it does not interpret. The economy is simulated headless as a test fixture, not measured by telemetry.

**Tech Stack:** M0–M3 stack.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M4, §1.3 W4, §1.4 P1–P8, §5 D6, day-1 items 7, 8, 10; [`05-progression-economy.md`](../05-progression-economy.md) §4, §5, §6, §7, §8, §10, §12, §18; [`07-technical-architecture.md`](../07-technical-architecture.md) §9.5; [`06-player-experience-ux.md`](../06-player-experience-ux.md) §D (assist). Conventions: [README.md](README.md).

## Global Constraints

- Five layers: L1 content unlocks, L2 bounded permanent power, L3 hub + narrative, L4 run power (fully reset), L5 player skill (no currency) (05 §4).
- **Gate before Task 4: the owner confirms the persistent currency count.** 08 D6 leaves "Currency count 2-vs-3 persistent" open; the plan builds 05 §18 Q1's lean — 2 persistent (Essence → L2 lines; Tokens → L1 unlocks) + the 2 run-scoped from M2, Favor not built (08 P2). One job, one faucet, one sink each. The bank keys persistent balances by currency `ContentId` (Task 2), so a "3" answer — which overrides the third-persistent-currency scope-out below — adds one currency record and its sink, and existing saves load the new balance as 0 with no migration.
- **The L2 total-power budget fraction has no value anywhere (05 §18 Q2, 08 D6).** Task 4 implements the cap mechanism; the fraction stays a PA-4 placeholder until the owner sets it, and Task 8's bot sweep is the instrument that bounds it. The fraction therefore gates M4's **exit**, not its start.
- Unlocks are milestone-shaped, not drop-shaped: ≈6–10 visible unlocks at MVP, carrying 05 §7's own ⚠ estimate flag (08 P6).
- Hub = 3 services + a House-Rules board (05 §6); no hub mini-games.
- Difficulty T1 modifier dial and T2 (≥2 new mechanics + assist floor); tiers never cut faucet rates (08 P7).
- Bank writes are atomic (M3 `AtomicFile`: temp + `Flush(flushToDisk: true)` + rename, with M3 Task 7's directory-durability limit); if SQLite is ever chosen, pin a version outside the WAL-reset range (08 E4). The plan uses a JSON file and no SQLite.
- Death banks the run's earnings (08 W4: "death = run over → hub, meta currency banked"), including a run closed by M3's `lose_run` crash policy.
- Player-slot arrays are sized from placeholder rule `party.max_slots` (08 D9 open); solo uses slot 0.
- Death-loss strictness lean: pure inheritance at MVP (05 §18 Q5) — owner confirms (08 P10/D6).
- Persistent gear (03 R2): the four persistent slots (weapon, helm, torso, ring) live in the bank as `BankState.Gear` (Task 2, layer L2). `RunDriver` fills the run inventory's persistent slots from it at run start (M3 Task 7), and settlement writes back what is equipped in them at the outcome (`RunResult.Gear`, M3 Task 6); the relic slot resets. Whether gear counts toward the L2 power budget is part of the D6 gate (owner).
- The smith is a hub service only (Task 6): M2's `UpgradeService` upgrades bank gear through `BankSpend`, paid in a persistent currency the owner picks (D6).
- Scope out: Favor, seasons, NG+, endgame modes, a third persistent currency (08 §3 M4) unless the owner's D6 answer is "3" (gate above).
- Event kinds: M4 emits no event kinds and creates no events file. Settlement, milestones and hub purchases run outside `Step`, called through `RunDriver`, and read M3's `RunResult`; they consume only kinds defined in M0–M3 (README "Event kinds").
- Systems: settlement, `Milestones.Apply` (it reads `RunResult.Counts` at settlement) and hub purchases run outside `Step`, so they have no `content/systems.json` record. The only per-tick additions are T2 mechanics (Task 7); each is an `ISimSystem` that takes no constructor argument besides `Simulation`, reaches other systems through `sim.Get<T>()`, and has its own `{ id, order }` record in its kind's band (200–299 combat, 300–399 status, 400–499 AI), added in the task that creates it.

## Review Focus

- The game is killed between the bank write and the run-store clear, or the run store's `Ended` record is lost and an older `InProgress` snapshot of a banked run remains → Task 2 test: on relaunch that record is discarded, never offered for resume, and the bank is unchanged.
- A hub purchase is lost on quit → Task 2 and Task 6 tests: buy → quit → relaunch → purchase present.
- A new currency breaks old saves → Task 2 test: an old save loads with the new balance at 0 and no error.
- An old save from a previous schema version is loaded → Task 3 golden migration tests from every past version to current.
- A run-scoped field is accidentally persisted (L4 leak) → Task 1 test enumerates every field tagged L4 and asserts it is zero/empty after `run.victory` and after `run.defeat`.
- A difficulty tier reduces Essence or Token income → Task 7 test: faucet rates are identical across T1/T2 for the same scripted run.
- An L2 upgrade pushes total permanent power over the budget → Task 4 test: purchase rejected with `l2.budget_exceeded` once the injected cap is reached.

---

### Task 1: Layer tags and the L4-reset sim test

**Files:**
- Create: `<game>/src/Core/Progression/Layer.cs` (`enum Layer { L1, L2, L3, L4, Meta }`), `[Layer(Layer.X)]` attribute; tag every persisted or run-scoped field added so far. `Layer.Meta` tags non-gameplay bookkeeping fields: `Header`, `Revision`, `RunId`, `CommittedRunIds`, `Seed`, `Start`, `RulesetVersion`, the rule snapshot (`Rules`), the capacities, `AssistProfileIds` and `Phase`; the L4-reset test skips them.
- Test: `<game>/tests/Core.Tests/LayerResetTests.cs`; `<game>/tests/Persistence.Tests/LayerTagTests.cs` (the `RunSnapshot` half, since `RunSnapshot` is a Persistence type)

**Interfaces:**
- Consumes: events `run.victory`, `run.defeat` (M3).
- Produces: `LayerAttribute`; `LayerAudit.FieldsOf(Layer l) -> FieldInfo[]` (reflection, test-only use). No new event kinds.

- [ ] **Step 1: Failing tests** — `Every_L4_field_reset_after_run_outcome` (run the M3 golden replay to `run.defeat`, and a scripted run to `run.victory`, then inspect every L4 field); `No_untagged_field_in_RunSnapshot_or_BankState` (fails when someone adds an untagged field; `BankState` is added in Task 2; this test is extended there).
- [ ] **Step 2–4:** FAIL → tag fields, implement reset in `RunOutcome` → PASS.
- [ ] **Step 5: Commit** — `"Progression: layer tags with an L4-reset sim test"`

### Task 2: Bank state, settlement, exactly-once run-end transactions and hub commits

**Files:**
- Create: `<game>/src/Core/Progression/BankState.cs`, `Settlement.cs` (Core: types and pure rules); `<game>/src/Persistence/BankStore.cs`, `RunEndTransaction.cs`, `SettingsStore.cs` (Persistence: serialize, write, order); `<game>/content/rules/progression.rules.json` (`bank.committed_run_ids_max` — K, PA-4 placeholder)
- Modify: `<game>/src/Host/RunDriver.cs` (M3 Task 7) — bank calls
- Test: `<game>/tests/Core.Tests/SettlementTests.cs`, `<game>/tests/Persistence.Tests/BankStoreTests.cs`, `<game>/tests/Host.Tests/RunDriverBankTests.cs`

**Interfaces:**
- Consumes: `RunResult` (Core, M3 Task 6), `SaveHeader` (Core, M3 Task 7); `AtomicFile`, `RunStore`, `RunSnapshot` with `RunId` and `Phase` (Persistence, M3 Task 7); the persistent-currency registry = `ContentSet.Currencies` (M2) filtered by `Scope.Persistent`, ascending id; `RunResult.Gear` (M3 Task 6); `RunDriver`, `InventorySystem.FillPersistentSlots` (M3 Task 7).
- Produces (Core): `sealed class BankState { SaveHeader Header; long Revision /* incremented on each commit */; PlayerBank[] Players /* sized from party.max_slots; solo uses slot 0 — 08 day-1 item 8 */; PersistentGear[] Gear /* sized from party.max_slots; layer L2 */; MilestoneCounters Milestones; HubState Hub; Guid[] CommittedRunIds /* most recent K, oldest evicted first */; }` — a class, used as a working copy through `Clone()`; `PlayerBank { int[] Balances; L2Ranks Ranks; UnlockSet Unlocks; }` — `Balances` is dense by index in the persistent-currency registry (`ContentSet.Currencies` filtered by `Scope.Persistent`, ascending id), so no currency is a named field; `PersistentGear { ItemInstance[] Items /* by persistent slot, laid out as one player's row of RunResult.Gear; empty slot = Base ContentId.None; Serial unused */ }`; `L2Ranks { int[] Rank; }` by L2-line registry index (Task 4); `UnlockSet { bool[] Owned; }` by unlock registry index (Task 5); `MilestoneCounters { int[] Count; bool[] Awarded; }` by milestone registry index (Task 5); `HubState { ContentId[] ActiveHouseRules /* ascending id */; }` (Task 6). The registries are filled by Tasks 4–6, so Task 2's arrays are empty and Task 2 fixes no currency count (gate before Task 4). `BankState.Clone()` deep-copies and increments `Revision`, so a clone's base revision is `Revision − 1`; every commit writes a clone. `bool Settlement.Apply(ref BankState b, Guid runId, in RunResult r, ContentSet content, RuleSet rules)` — returns false and changes nothing when `runId` ∈ `CommittedRunIds`; otherwise writes `r.Gear` back into `b.Gear` (each player's persistent slots; the relic slot is not in `RunResult.Gear`), runs the credit steps, appends `runId` and evicts beyond `bank.committed_run_ids_max`. Settlement runs from `RunResult` at run end only, so the bank never changes mid-run. Task 2 ships the guard, the gear write-back and the `RunId` log with an empty credit list (its tests credit through a test-injected step); Task 4 adds the Essence deposit and Task 5 the milestone Token awards as steps inside `Settlement.Apply`. Validator rule `bank.committed_run_ids_min`: `bank.committed_run_ids_max` ≥ 1.
- Produces (Persistence): `BankStore.Load() -> BankState` — the file stores every content reference by `ContentId` (08 day-1 item 5), never an index: balances as `{ id, amount }` entries, ranks as `{ id, rank }`, gear as `{ player, slot, base, rarity, affixes: [{ id, value }], upgradeRank }` entries (`slot` is the slot's id in `slots.json`), owned unlocks as an id list, milestones as `{ id, count, awarded }`, house rules as an id list; `Load` maps them to registry indices. A registered id with no entry loads as 0 / unowned / not awarded with no migration, so an added currency starts at balance 0. An entry whose id is not registered fails the load with rule `bank.unknown_content_id`, naming the file and field (removing content needs a migration, Task 3). `bool BankStore.Write(in BankState b)` = `AtomicFile.Write`, then read back with `Load` and return true only when the read-back equals `b`. `bool BankStore.CommitHub(in BankState next)` — the hub transaction: the hub applies a purchase in Core on a `Clone()` (`L2Lines.TryBuy`, `Unlocks.TryBuy`, a House-Rule change), then `CommitHub(next)` writes it through `Write`; it refuses (returns false, nothing written) when the on-disk `Revision` differs from `next`'s base revision, so a hub holding a bank older than the last run-end commit cannot overwrite that run's earnings. The caller swaps its in-memory bank to `next` only when `CommitHub` returns true, so a failed or refused write leaves memory and disk on the previous bank. `bool RunEndTransaction.Commit(BankStore bank, RunStore run, out BankState committed)` — reads the run store's `Ended` record and the bank from disk → `Settlement.Apply` on a clone → `bank.Write` if applied → confirm the read-back header matches and its `CommittedRunIds` contains the record's `RunId` → only then `RunStore.Clear()`. `committed` is the bank now on disk (the loaded bank when nothing was applied); the caller replaces its in-memory bank with it. If the confirmation fails, the run record stays and the next launch retries; settlement is idempotent by `RunId`. Runs at run end and at every launch that finds an `Ended` record, under both `run.crash_policy` values (M3 Task 7 already closes a `lose_run` or content-mismatched in-progress record as `Ended`). At launch, an `InProgress` record whose `RunId` is already in `CommittedRunIds` is a stale snapshot of a banked run (as after a lost rename of its `Ended` record): it is discarded with `RunStore.Clear()` and never offered for resume. This replaces M3's "clear when the hub opens". - Produces (Host): `RunDriver(RunStore run, BankStore bank)` holds the in-memory bank (`BankState Bank`). `RunDriver.Begin` takes its `gear` from `Bank.Gear` (flattened as `RunResult.Gear`); at the outcome, after `RunStore.Save` (`Ended`), it calls `RunEndTransaction.Commit` and replaces `Bank` with `committed`; `RunDriver.Launch()` runs the launch steps above (commit an `Ended` record, discard a stale `InProgress` one, else offer resume); `bool RunDriver.CommitHub(BankState next)` calls `BankStore.CommitHub(next)` and replaces `Bank` with `next` only when it returns true. Hub operations run outside `Step` and emit no sim events.
- Produces (Persistence): `SettingsStore.Load() -> JsonObject` / `Write(JsonObject)` — View-owned settings (juice, accessibility, hint shown-once state) in a separate file through `AtomicFile`; Persistence does not interpret the object and references no View type.
- **Known limits:** a stale run record that survives more than K later commits could credit twice; K is the owner's placeholder. The read-back confirms what the OS returns, not what is on disk; M3 Task 7's directory-durability limit applies (on Windows a power loss can still lose the last run's credit, never double it).

- [ ] **Step 1: Failing tests** — `Settlement_is_noop_for_committed_RunId`; `CommittedRunIds_keeps_most_recent_K` (K injected); `Committed_run_ids_max_below_1_rejected` (validator `bank.committed_run_ids_min`: 0 fails, 1 passes); `Stale_InProgress_record_with_committed_RunId_discarded_not_resumed` (win a run and commit; restore that run's last room-boundary `InProgress` snapshot to the run store, as after a lost rename; relaunch under each `run.crash_policy` value → no resume offered, run store cleared, bank bytes equal the bank after the first commit); `Killed_before_bank_write_credits_on_next_launch` (both `run.crash_policy` values: the `Ended` record is on disk, the bank is not written; relaunch → credited once); `Lose_run_crash_still_banks_earnings` (`InProgress` record under `lose_run` → relaunch → no resume offered, earnings credited); `Run_store_cleared_only_after_bank_readback_confirms_RunId` (fault-injected `AtomicFile` that skips the rename → `Commit` returns false and the run record is still on disk; next launch with a working `AtomicFile` credits once); `Hub_commit_survives_quit_and_relaunch` (test-injected purchase on a clone → `CommitHub` → drop the store → a new `BankStore` on the same directory → `Load` shows the purchase); `Failed_hub_commit_leaves_previous_bank`; `Hub_commit_on_stale_bank_refused_after_run_end_commit` (the hub holds a bank; a run-end `Commit` credits the run; a test-injected purchase on a clone of the stale bank → `CommitHub` false, file unchanged; the same purchase on a clone of `committed` → true, and `Load` shows both the run credit and the purchase); `No_untagged_field_in_RunSnapshot_or_BankState` extended to `BankState` (Task 1); `Settlement_writes_back_persistent_gear` (Core: `RunResult.Gear` with a found weapon → `b.Gear[0]` holds it; a second `Apply` with the same `RunId` changes nothing); `Gear_round_trips_by_content_id` (Persistence: `Write` → `Load` → equal gear; an unregistered item base fails with `bank.unknown_content_id`); `Run_start_fills_persistent_slots_from_bank` (Host: bank gear → `RunDriver.Begin` → the run inventory's persistent slots hold it, the relic slot is empty); `Outcome_commits_through_RunDriver` (Host: scripted run to `run.defeat` → `Bank` credited once, run store cleared); `Added_currency_record_loads_as_zero_without_migration` (write a bank with one persistent currency registered; load with a content set that registers a second → its balance is 0, the first is unchanged, no error); `Unknown_bank_content_id_refused_with_named_reason`; `Settings_object_round_trips_unchanged`; `Bank_is_never_written_mid_run`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Progression: bank state with exactly-once run-end settlement and hub commits"`

### Task 3: Migrations with golden save files

**Files:**
- Create: `<game>/src/Persistence/Migrations.cs`; `<game>/tests/Persistence.Tests/golden-saves/bank.v1.json`, `bank.v1.expected-current.json`
- Test: `<game>/tests/Persistence.Tests/MigrationTests.cs`

**Interfaces:**
- Produces: `static JsonObject Migrations.Step(int fromVersion, JsonObject save)` — pure `v(n) → v(n+1)`; `Migrations.ToCurrent(JsonObject save)`; loader runs migrations, then the content validator, before use. No new event kinds.

- [ ] **Step 1: Failing tests** — `Every_golden_save_migrates_to_expected_current`; `Unknown_future_version_refused_with_named_reason`; `Migration_is_pure` (input object unchanged).
- [ ] **Step 2–4:** FAIL → implement → PASS. Every later schema change adds one golden pair in the same commit.
- [ ] **Step 5: Commit** — `"Persistence: pure versioned migrations with golden saves"`

### Task 4: Essence, Tokens and capped L2 upgrade lines

Starts after the owner's currency-count answer (Global Constraints).

**Files:**
- Create: `<game>/content/currencies/essence.json`, `tokens.json`, `<game>/content/faucets/essence_settlement.json`, `token_milestone.json`; `<game>/src/Core/Progression/L2Lines.cs`, `Deposits.cs`; `<game>/content/l2_lines/*.json`; add `l2.budget_fraction` and `l2.run_power_reference` (both PA-4 placeholders) to `<game>/content/rules/progression.rules.json`
- Modify: `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<L2LineDef> L2Lines`
- Test: `<game>/tests/Core.Tests/L2Tests.cs`

**Interfaces:**
- Consumes: `CurrencyDef`, `Scope`, `FaucetDef`, `FaucetKind` (M2 Task 4), `BankState`, `RunResult`.
- Produces: `L2LineDef { ContentId Id; int MaxRank; int[] CostPerRank; int[] PowerPerRank; }`; `L2Lines.TryBuy(ref BankState b, int player, ContentId line)` raises `Players[player].Ranks` and debits the Essence entry of `Players[player].Balances`; it rejects on rank cap, insufficient Essence, or when `sum(PowerPerRank bought) > budget` where budget = `l2.budget_fraction` × `l2.run_power_reference` (both injected in tests); the hub commits a successful buy through `RunDriver.CommitHub` (Task 2); `Deposits.Essence(in RunResult r, int slot, RuleSet rules) -> int` — the Essence faucet is the run-end deposit proportional to run achievement (05 §5), credited per player slot by `Settlement.Apply` (solo slot 0; `Players` sized from `party.max_slots`). Records: Essence = `CurrencyDef { Scope = Persistent; Faucet = faucet.essence_settlement; Sinks = [sink.l2_line] }` with `FaucetDef { Kind = Settlement; EventKind = ContentId.None; AmountRule = "progression.essence_deposit" }` (PA-4 placeholder, added to `progression.rules.json`); Tokens = `CurrencyDef { Scope = Persistent; Faucet = faucet.token_milestone; Sinks = [sink.unlock] }` with `FaucetDef { Kind = Milestone; EventKind = ContentId.None; AmountRule = "" }` (the amount is each `MilestoneDef.TokenAward`, Task 5), credited by `Milestones.Apply`. The currency the owner picks for the smith also lists `sink.smith_upgrade` (Task 6). `LedgerSystem` (M2) never touches persistent currencies: it credits only `Kind = Event` faucets. No new event kinds.

- [ ] **Step 1: Failing tests** — `Rank_cap_enforced`; `Budget_cap_enforced_with_injected_fraction`; `Essence_only_from_run_end_deposit`; `Tooltip_names_single_sink`; `Essence_and_Tokens_records_pass_validator` (the shipped records load with zero errors, including `currency.single_faucet` and `currency.has_sink`; also with `sink.smith_upgrade` added to either); `Ledger_system_ignores_persistent_currencies` (a tick whose events match no `Kind = Event` faucet of a persistent currency leaves every `RunLedger` row and the bank unchanged); `Essence_deposit_per_player_slot` (solo credits slot 0 only). (`Tokens_only_from_milestones` is Task 5's: before Task 5 no Token faucet exists, so the test would pass vacuously.)
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Progression: Essence, Tokens and budget-capped L2 lines"`

### Task 5: Milestone Token awards and Token-priced unlocks

**Files:**
- Create: `<game>/src/Core/Progression/Milestones.cs`, `Unlocks.cs`; `<game>/content/milestones/*.json`, `<game>/content/unlocks/*.json`
- Modify: `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<MilestoneDef> Milestones`, `Registry<UnlockDef> Unlocks`
- Test: `<game>/tests/Core.Tests/UnlockTests.cs`

**Interfaces:**
- Consumes: `RunResult.Counts` (M3 Task 6), which counts event kinds defined by M1–M3 (e.g. `run.victory`, `room.cleared`, `stagger.broken`).
- Produces: `MilestoneDef { ContentId Id; ContentId TriggerEvent; int TriggerCount; int TokenAward; }`; `Milestones.Apply(in RunResult r, ref BankState b, ContentSet content)` — called only from `Settlement.Apply`; advances `MilestoneCounters` and awards Tokens (the Token faucet, 05 §5 "achievement-shaped milestones") to slot 0, because `RunResult.Counts` is not per player (per-slot attribution waits on 08 D9); `UnlockDef { ContentId Id; ContentId Grants /* weapon, path, mode */; int TokenCost; }`; `Unlocks.TryBuy(ref BankState b, int player, ContentId unlock)` spends the Tokens entry of `Players[player].Balances` and sets `Players[player].Unlocks` (the Token sink, 05 §5 "unlock purchases in hub"); the hub commits a successful buy through `RunDriver.CommitHub` (Task 2); the validator prints the line `unlocks.visible_count: <n>` with its placeholder list. No new event kinds.

- [ ] **Step 1: Failing tests** — `Milestone_awards_tokens_at_trigger_count`; `No_token_from_random_drop` (validator `unlock.milestone_shaped`: every Token award is an event-count milestone); `Unlock_purchase_spends_tokens_and_grants`; `Tokens_only_from_milestones` (a scripted run with no milestone reached credits no Tokens; the only Token credit path is `Milestones.Apply`); `Validator_output_contains_unlock_count_line` (fixture with 3 unlock records → output contains `unlocks.visible_count: 3`; nothing asserts the 6–10 band, which is a ⚠ estimate).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Progression: milestone Token awards and Token-priced unlocks"`

### Task 6: Hub — three services and the House-Rules board

**Files:**
- Create: `<game>/src/View/HubModel.cs`, `<game>/content/hub/services.json`, `<game>/content/hub/house_rules.json`; `<game>/src/Core/Progression/BankSpend.cs`, `<game>/content/upgrades.json`; adapter hub scene under `<game>/engines/<engine>/`
- Modify: `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<HouseRuleDef> HouseRules` (`HouseRuleDef { ContentId Id; … }`, its rule-change fields per 05 §6 Fact 6.3); the record of the persistent currency the owner picks for the smith (Task 4) — add `sink.smith_upgrade` to `Sinks`
- Test: `<game>/tests/View.Tests/HubTests.cs`, `<game>/tests/Persistence.Tests/HubCommitTests.cs`

**Interfaces:**
- Produces: `HubVm { ServiceVm[] Services /* exactly 3 at MVP: L2 upgrade terminal, unlock board, smith */; HouseRuleVm[] Rules; }` with `ServiceVm { ContentId Id; bool Enabled; }` and `HouseRuleVm { ContentId Id; bool Active; }`; `BankSpend(BankState working, int playerSlot, ContentSet content) : ISpendSource` (M2) — `TrySpend` debits `working.Players[playerSlot].Balances[currencyIndex]`, `currencyIndex` being the currency's index in the persistent-currency registry, to `sink.smith_upgrade`; the hub smith is M2's `UpgradeService` (`Apply(ref ItemInstance)`, ladder from `upgrades.json`) upgrading an item of `working.Gear[playerSlot]` and spending through `BankSpend` on a `Clone()`, committed with `RunDriver.CommitHub`; House Rules are records (05 §6 Fact 6.3) that change rules, never grant currency; the active set is `BankState.Hub.ActiveHouseRules` (Core). `HubModel` builds the view-model from a `BankState`; the adapter applies each purchase or House-Rule change in Core on a `Clone()` and commits it with `RunDriver.CommitHub` (Task 2) — View references no Persistence type. No new event kinds.

- [ ] **Step 1: Failing tests** — `Hub_smith_spends_bank_through_BankSpend` (Core: an upgrade on a clone debits the chosen currency in `working.Players[0].Balances` and raises the rank of the item in `working.Gear[0]`; insufficient balance changes neither); `Hub_smith_upgrade_survives_quit_and_relaunch` (Persistence: upgrade bank gear on a clone → `BankStore.CommitHub` → a new `BankStore` on the same directory → `Load` shows the upgraded item in `Gear`); `Hub_lists_exactly_the_configured_services`; `House_rule_toggle_changes_active_rules_not_balances`; `Hub_purchases_survive_quit_and_relaunch` (Persistence: buy an L2 rank, buy an unlock and toggle a House Rule, each committed with `CommitHub` → quit → a new `BankStore` on the same directory → `Load` → all three present); `Death_to_hub_to_rerun_screen_chain_has_at_most_N_screens` (N injected; 06 R2 target ≤ ~2 min is a playtest measure, not a unit test).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Hub: three services and the House-Rules board"`

### Task 7: Difficulty T1–T2 and the assist dial

**Files:**
- Create: `<game>/src/Core/Difficulty/TierDef.cs`; `<game>/content/difficulty/t1.json`, `t2.json`; `<game>/content/rules/difficulty.rules.json` (`assist.damage_taken_reduction`, PA-4 placeholder)
- Modify: `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<TierDef> Tiers`
- Test: `<game>/tests/Core.Tests/DifficultyTests.cs`

**Interfaces:**
- Produces: `TierDef { ContentId Id; ContentId[] AddedMechanics; ContentId[] ModifierDials; }` (validator: T2 has ≥2 `AddedMechanics`, 08 P7); the run's tier is `sim.Config.Start.Tier` (`RunStart`, M0 `SimConfig.Start`, recorded in `ReplayRecord.Start`), so a golden replays its tier; an added mechanic that runs per tick is an `ISimSystem` whose `content/systems.json` record (in its kind's band) and `SystemCatalog` entry are added in this task; assist dial = `sim.Config.Start.AssistLevel` (0 = off), chosen at run start: one additive-resilience effect on damage taken, scaled by `assist.damage_taken_reduction`, opt-in, never shown as a score (06 §D). The View setting (in `SettingsStore`, Task 2) only picks the next run's `AssistLevel`; Core never reads it. No new event kinds.

- [ ] **Step 1: Failing tests** — `Faucet_rates_identical_across_tiers` (same scripted run on T1 and T2 → same Essence/Token deposits for the same achievements); `T2_requires_two_added_mechanics`; `Assist_changes_damage_taken_only` (no change to rewards or summary score fields); `Assist_effect_only_through_Start_AssistLevel` (same inputs with `AssistLevel` 0 vs 1 → damage taken differs; changing the View settings object with `AssistLevel` fixed leaves `StateHasher.Hash` unchanged); `Assist_replay_reproduces_hash` (a replay recorded with `AssistLevel` ≥ 1 replays to its recorded hash).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Difficulty: mechanics-first T1–T2 and assist dial"`

### Task 8: Economy-sim fixture and L2 bot sweep

**Files:**
- Create: `<game>/tools/EconSim/EconSim.csproj` (headless runner over the core with scripted bots), `<game>/tests/EconSim.Tests/EconSim.Tests.csproj` (`net8.0`, xUnit, references EconSim) with `EconomyFixtureTests.cs`, `<game>/docs/playtests/M4-econ.md`
- Modify: `<game>/Game.sln` — add `EconSim.csproj` and `EconSim.Tests.csproj`

**Interfaces:**
- Consumes: the whole core headless; bots are `IBrain`-style input generators for player slots.
- Produces: per run `{ seed, tier, l2Rank, cleared, roomReached, essenceIn, tokensIn }` CSV; sweep over L2 rank × tier × 200 seeds. No new event kinds.

- [ ] **Step 1: Failing test** — `Ledger_faucet_sink_ratios_inside_fixture_bounds` (bounds injected; the test exists so a later economy change that breaks the ratio fails CI, 05 §5 rule d).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5:** Run the sweep; write clear-rate vs L2 rank per tier to `M4-econ.md`. The owner sets `l2.budget_fraction` from this table (08 D6 closure). If hub-narrative rewards have nowhere to land, record it for the owner's currency-count call (05 §18 Q1 closure instrument). Commit `"Economy: headless sim fixture and L2 bot sweep"`.

### Task 9: The 3-death playtest

**Files:**
- Create: `<game>/docs/playtests/M4.md`

- [ ] **Step 1:** Each playtester plays until their third death. After each death record which run-summary deposit they looked at, and whether they started the next run within the screen-chain budget.
- [ ] **Step 2:** After the third death ask the M4 criterion verbatim: "Failure creates motivation to try again." and pack 04's playtest question "Does a failed run still feel worthwhile?". Record answers and the death-loss strictness read (05 §18 Q5, 08 P10).
- [ ] **Step 3: Verify** — `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate` exit 0; the validator's placeholder list printed in `M4.md` so every unset number is visible.
- [ ] **Step 4: Commit** — `"Playtest: M4 three-death record"`

## Exit

M4 is done when the 3-death playtest passes with the pack-08 wording as the measured question, the bot sweep has bounded D6's number and the owner has set `l2.budget_fraction`, and the owner has confirmed the persistent currency count. 01 §8 then gates M5 on this solo-retention evidence.
