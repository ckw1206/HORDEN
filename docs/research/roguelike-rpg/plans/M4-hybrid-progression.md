# M4 — Hybrid Progression Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Runs feed a persistent bank — content unlocks, bounded permanent power and a hub with three services — through the persistent currencies (two at MVP, pending the owner's D6 confirmation), so that a failed run still pays into something the player wants, and the 3-death playtest passes.

**Architecture:** The five-layer persistence model (05 §4) becomes a per-field `Layer` tag checked by a sim test: L4 data must reset on run end, L1–L3 data lives only in the bank. `BankState` and every rule that changes it are Core types (`src/Core/Progression/`); Persistence references Core and only serializes them (AGENTS.md §3: a shared type is declared in the lowest layer that produces it). The bank store is a single small versioned file with atomic writes and pure migrations; it commits only on run-end transactions, each settled exactly once by `RunId`. The economy is simulated headless as a test fixture, not measured by telemetry.

**Tech Stack:** M0–M3 stack.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M4, §1.3 W4, §1.4 P1–P8, §5 D6, day-1 items 7, 8, 10; [`05-progression-economy.md`](../05-progression-economy.md) §4, §5, §6, §7, §8, §10, §12, §18; [`07-technical-architecture.md`](../07-technical-architecture.md) §9.5; [`06-player-experience-ux.md`](../06-player-experience-ux.md) §D (assist). Conventions: [README.md](README.md).

## Global Constraints

- Five layers: L1 content unlocks, L2 bounded permanent power, L3 hub + narrative, L4 run power (fully reset), L5 player skill (no currency) (05 §4).
- **Gate before Task 4: the owner confirms the persistent currency count.** 08 D6 leaves "Currency count 2-vs-3 persistent" open; the plan builds 05 §18 Q1's lean — 2 persistent (Essence → L2 lines; Tokens → L1 unlocks) + the 2 run-scoped from M2, Favor not built (08 P2). One job, one faucet, one sink each. A "3" answer adds one currency record and its sink; no schema change.
- **The L2 total-power budget fraction has no value anywhere (05 §18 Q2, 08 D6).** Task 4 implements the cap mechanism; the fraction stays a PA-4 placeholder until the owner sets it, and Task 8's bot sweep is the instrument that bounds it. The fraction therefore gates M4's **exit**, not its start. The plans README's "Blocked until" cell for M4 ("D6 L2 budget fraction set") needs the same correction.
- Unlocks are milestone-shaped, not drop-shaped: ≈6–10 visible unlocks at MVP, carrying 05 §7's own ⚠ estimate flag (08 P6).
- Hub = 3 services + a House-Rules board (05 §6); no hub mini-games.
- Difficulty T1 modifier dial and T2 (≥2 new mechanics + assist floor); tiers never cut faucet rates (08 P7).
- Bank writes are atomic (M3 `AtomicFile`: temp + `Flush(flushToDisk: true)` + rename, with M3 Task 7's directory-durability limit); if SQLite is ever chosen, pin a version outside the WAL-reset range (08 E4). The plan uses a JSON file and no SQLite.
- Death banks the run's earnings (08 W4: "death = run over → hub, meta currency banked"), including a run closed by M3's `lose_run` crash policy.
- Player-slot arrays are sized from placeholder rule `party.max_slots` (08 D9 open); solo uses slot 0.
- Death-loss strictness lean: pure inheritance at MVP (05 §18 Q5) — owner confirms (08 P10/D6).
- Scope out: Favor, seasons, NG+, endgame modes, a third persistent currency (08 §3 M4).

## Review Focus

- The game is killed between the bank write and the run-store clear, or the run store's `Ended` record is lost and an older snapshot resumes → Task 2 test: relaunch, resume and a second victory under the same `RunId` credit nothing.
- An old save from a previous schema version is loaded → Task 3 golden migration tests from every past version to current.
- A run-scoped field is accidentally persisted (L4 leak) → Task 1 test enumerates every field tagged L4 and asserts it is zero/empty after `run.victory` and after `run.defeat`.
- A difficulty tier reduces Essence or Token income → Task 7 test: faucet rates are identical across T1/T2 for the same scripted run.
- An L2 upgrade pushes total permanent power over the budget → Task 4 test: purchase rejected with `l2.budget_exceeded` once the injected cap is reached.

---

### Task 1: Layer tags and the L4-reset sim test

**Files:**
- Create: `<game>/src/Core/Progression/Layer.cs` (`enum Layer { L1, L2, L3, L4 }`), `[Layer(Layer.X)]` attribute; tag every persisted or run-scoped field added so far
- Test: `<game>/tests/Core.Tests/LayerResetTests.cs`

**Interfaces:**
- Consumes: events `run.victory`, `run.defeat` (M3).
- Produces: `LayerAttribute`; `LayerAudit.FieldsOf(Layer l) -> FieldInfo[]` (reflection, test-only use). No new event kinds.

- [ ] **Step 1: Failing tests** — `Every_L4_field_reset_after_run_outcome` (run the M3 golden replay to `run.defeat`, and a scripted run to `run.victory`, then inspect every L4 field); `No_untagged_field_in_RunSnapshot_or_BankState` (fails when someone adds an untagged field; covers `BankState` once Task 2 adds it).
- [ ] **Step 2–4:** FAIL → tag fields, implement reset in `RunOutcome` → PASS.
- [ ] **Step 5: Commit** — `"Progression: layer tags with an L4-reset sim test"`

### Task 2: Bank state, settlement and exactly-once run-end transactions

**Files:**
- Create: `<game>/src/Core/Progression/BankState.cs`, `Settlement.cs` (Core: types and pure rules); `<game>/src/Persistence/BankStore.cs`, `RunEndTransaction.cs` (Persistence: serialize, write, order); `<game>/content/rules/progression.rules.json` (`bank.committed_run_ids_max` — K, PA-4 placeholder)
- Test: `<game>/tests/Core.Tests/SettlementTests.cs`, `<game>/tests/Persistence.Tests/BankStoreTests.cs`

**Interfaces:**
- Consumes: `RunResult` (M3 Task 6); `AtomicFile`, `SaveHeader`, `RunStore`, `RunSnapshot` with `RunId` and `Phase = Ended` (M3 Task 7).
- Produces (Core): `BankState { SaveHeader Header; PlayerBank[] Players /* sized from party.max_slots; solo uses slot 0 — 08 day-1 item 8 */; UnlockSet Unlocks; MilestoneCounters Milestones; L2Ranks Ranks; HubState Hub; Settings Settings; Stats Stats; Guid[] CommittedRunIds /* most recent K, oldest evicted first */; }`; `PlayerBank { int Essence; int Tokens; }`; `bool Settlement.Apply(ref BankState b, Guid runId, in RunResult r, RuleSet rules)` — returns false and changes nothing when `runId` ∈ `CommittedRunIds`; otherwise runs the credit steps, appends `runId` and evicts beyond `bank.committed_run_ids_max`. Settlement runs from `RunResult` at run end only, so the bank never changes mid-run. Task 2 ships the guard and the `RunId` log with an empty credit list (its tests credit through a test-injected step); Task 4 adds the Essence deposit and Task 5 the milestone Token awards as steps inside `Settlement.Apply`.
- Produces (Persistence): `BankStore.Load()/Write(in BankState)`; `RunEndTransaction.Commit(BankStore bank, RunStore run)` — reads the run store's `Ended` record → `Settlement.Apply` → write bank (atomic) if applied → `RunStore.Clear()`. Runs at run end and at every launch that finds an `Ended` record, under both `run.crash_policy` values (M3 Task 7 already closes a `lose_run` in-progress record as `Ended`). This replaces M3's "clear when the hub opens".
- **Known limit:** a stale run record that survives more than K later commits could credit twice; K is the owner's placeholder.

- [ ] **Step 1: Failing tests** — `Settlement_is_noop_for_committed_RunId`; `CommittedRunIds_keeps_most_recent_K` (K injected); `Crash_after_bank_write_then_relaunch_resume_and_second_victory_credits_once` (win a run; crash after the bank write with the run store still holding the last room-boundary `InProgress` snapshot, as after a lost rename; relaunch → resume under `resume_room` → play to victory again → commit → bank equals the bank after the first commit and the run store is cleared); `Killed_before_bank_write_credits_on_next_launch` (both `run.crash_policy` values: the `Ended` record is on disk, the bank is not written; relaunch → credited once); `Lose_run_crash_still_banks_earnings` (`InProgress` record under `lose_run` → relaunch → no resume offered, earnings credited); `Bank_is_never_written_mid_run`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Progression: bank state with exactly-once run-end settlement"`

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
- Create: `<game>/content/currencies/essence.json`, `tokens.json`; `<game>/src/Core/Progression/L2Lines.cs`, `Deposits.cs`; `<game>/content/l2_lines/*.json`; add `l2.budget_fraction` (placeholder) to `<game>/content/rules/progression.rules.json`
- Test: `<game>/tests/Core.Tests/L2Tests.cs`

**Interfaces:**
- Consumes: `CurrencyDef` (M2), `BankState`, `RunResult`.
- Produces: `L2LineDef { ContentId Id; int MaxRank; int[] CostPerRank; int[] PowerPerRank; }`; `L2Lines.TryBuy(ref BankState b, int player, ContentId line)` rejects on rank cap, insufficient Essence, or when `sum(PowerPerRank bought) > budget` where budget = `l2.budget_fraction` × `run_power_reference` (both injected in tests); `Deposits.Essence(in RunResult r, RuleSet rules) -> int` — the Essence faucet is the run-end deposit proportional to run achievement (05 §5), sink = L2 lines; the Token faucet is milestone triggers (Task 5), sink = unlock purchases (Task 5). No new event kinds.

- [ ] **Step 1: Failing tests** — `Rank_cap_enforced`; `Budget_cap_enforced_with_injected_fraction`; `Essence_only_from_run_end_deposit`; `Tokens_only_from_milestones`; `Tooltip_names_single_sink`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Progression: Essence, Tokens and budget-capped L2 lines"`

### Task 5: Milestone Token awards and Token-priced unlocks

**Files:**
- Create: `<game>/src/Core/Progression/Milestones.cs`, `Unlocks.cs`; `<game>/content/milestones/*.json`, `<game>/content/unlocks/*.json`
- Test: `<game>/tests/Core.Tests/UnlockTests.cs`

**Interfaces:**
- Consumes: `RunResult.Counts` (M3 Task 6), which counts event kinds defined by M1–M3 (e.g. `run.victory`, `room.cleared`, `stagger.broken`).
- Produces: `MilestoneDef { ContentId Id; ContentId TriggerEvent; int TriggerCount; int TokenAward; }`; `Milestones.Apply(in RunResult r, ref BankState b)` — called only from `Settlement.Apply`; advances counters and awards Tokens (the Token faucet, 05 §5 "achievement-shaped milestones"); `UnlockDef { ContentId Id; ContentId Grants /* weapon, path, mode */; int TokenCost; }`; `Unlocks.TryBuy(ref BankState b, int player, ContentId unlock)` spends Tokens (the Token sink, 05 §5 "unlock purchases in hub"). No new event kinds.

- [ ] **Step 1: Failing tests** — `Milestone_awards_tokens_at_trigger_count`; `No_token_from_random_drop` (validator `unlock.milestone_shaped`: every Token award is an event-count milestone); `Unlock_purchase_spends_tokens_and_grants`; `Unlock_count_reported_by_validator` (prints total so the 6–10 band is visible; no assertion on the ⚠ estimate).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Progression: milestone Token awards and Token-priced unlocks"`

### Task 6: Hub — three services and the House-Rules board

**Files:**
- Create: `<game>/src/View/HubModel.cs`, `<game>/content/hub/services.json`, `<game>/content/hub/house_rules.json`; adapter hub scene under `<game>/engines/<engine>/`
- Test: `<game>/tests/View.Tests/HubTests.cs`

**Interfaces:**
- Produces: `HubVm { ServiceVm[] Services /* exactly 3 at MVP: L2 upgrade terminal, smith (M2 UpgradeService), unlock board */; HouseRuleVm[] Rules; }` — the third service is the unlock board unless the owner's D6 hub list says otherwise; House Rules are settings records (05 §6 Fact 6.3) that change rules, never grant currency. No new event kinds.

- [ ] **Step 1: Failing tests** — `Hub_lists_exactly_the_configured_services`; `House_rule_toggle_changes_rules_record_not_bank_currency`; `Death_to_hub_to_rerun_screen_chain_has_at_most_N_screens` (N injected; 06 R2 target ≤ ~2 min is a playtest measure, not a unit test).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Hub: three services and the House-Rules board"`

### Task 7: Difficulty T1–T2 and the assist dial

**Files:**
- Create: `<game>/src/Core/Difficulty/TierDef.cs`; `<game>/content/difficulty/t1.json`, `t2.json`; `<game>/content/settings/assist.json`
- Test: `<game>/tests/Core.Tests/DifficultyTests.cs`

**Interfaces:**
- Produces: `TierDef { ContentId Id; ContentId[] AddedMechanics; ContentId[] ModifierDials; }` (validator: T2 has ≥2 `AddedMechanics`, 08 P7); assist dial = one additive-resilience setting, opt-in, never shown as a score (06 §D). No new event kinds.

- [ ] **Step 1: Failing tests** — `Faucet_rates_identical_across_tiers` (same scripted run on T1 and T2 → same Essence/Token deposits for the same achievements); `T2_requires_two_added_mechanics`; `Assist_changes_damage_taken_only` (no change to rewards or summary score fields).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Difficulty: mechanics-first T1–T2 and assist dial"`

### Task 8: Economy-sim fixture and L2 bot sweep

**Files:**
- Create: `<game>/tools/EconSim/` (headless runner over the core with scripted bots), `<game>/tests/Core.Tests/EconomyFixtureTests.cs`, `<game>/docs/playtests/M4-econ.md`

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
