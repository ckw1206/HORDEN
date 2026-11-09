# M3 — Complete Dungeon Run Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full seeded run through one biome — authored room templates assembled by a constrained generator, route choice through door reward telegraphs, a boss, victory and defeat, a resumable run store and a four-deposit run summary — that playtesters describe as authored, not random.

**Architecture:** Two-level seeded generation (07 §9.4): a per-biome concept graph is walked on the `"layout"` stream to place room templates; each room's interior (spawns, pickups) is a second pass on `"spawns"`, so interiors reroll without moving the layout. Pacing anchors are data; the probability governor is core data that never reaches the UI. The core serializes its own state to bytes; the run store (Persistence, which references Core) writes those bytes at room boundaries and at the run outcome.

**Tech Stack:** M0–M2 stack.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M3, §1.3 W1–W5/W8, U3, day-1 item 7; [`04-runs-dungeons.md`](../04-runs-dungeons.md) §4.2, §4.5, §4.6, §4.9, §7 R1–R5, §9.1, §9.3; [`07-technical-architecture.md`](../07-technical-architecture.md) §9.4, §9.5; [`05-progression-economy.md`](../05-progression-economy.md) §10; [`06-player-experience-ux.md`](../06-player-experience-ux.md) §C, §F, §7.7. Conventions: [README.md](README.md).

## Global Constraints

- One biome; 8–12 room templates with 2–3 spawn/reward variants each; 4–6 normal enemy archetypes; 1–2 elites; 1 boss; 3–5 events (08 W5, pack 08 slice table).
- Room content 100 % authored; procedural = assembly order + spawn selection + reward assignment (08 D5 lean, 04 §9.3).
- Reward types ~6, each with an icon spec; the reward-type taxonomy has one owning doc, `<game>/docs/rules/reward-types.md` (04 §9.1, AGENTS.md §1).
- No map screen; no multi-zone chains; extraction hooks only (data fields, no mode) (08 §3 M3).
- Pacing anchor counts come from `content/biomes/<biome>/pacing.json`. **04 §4.5's proposed mix (7 standard + 1 elite + 1 event + 1 shop + 1 treasure + 1 recovery + 2 connectors) sums to 14 while the same line says "12 rooms between entry and boss" — the owner fixes the mix (08 D5) before Task 2's record is `set`.**
- Spawn density, spacing and corridor-length constants are PA-4 placeholders until the camera (D1) exists; the [P] method is side-view-derived (04 §4.6).
- The readable camera area is room-template data (04 §4.6: the default arena fits one camera view), validated at load against the D1 camera constants. The core reads only template data; the adapter's window, aspect ratio and zoom never reach the core and never affect spawns.
- Player-slot arrays are sized from placeholder rule `party.max_slots` (08 D9 open); solo uses slot 0.
- Crash-during-run rule (resume-from-room vs lose-run) is an owner call at this milestone (08 D5, 07 §12). Task 7 implements both behind one rules flag; the flag's value is the owner's. Under both values the run's outcome record survives a crash, so earnings are still banked (08 W4: "death = run over → hub, meta currency banked"); `lose_run` loses only the in-progress resume.

## Review Focus

- A generated layout has no path from entry to boss → Task 2 property test over 10 000 seeds: boss reachable, every room reachable.
- The same seed generates different layouts after a template is added to a *different* biome → Task 2 test: biome registries are filtered by biome id before any draw.
- A door telegraph shows a reward the room then doesn't give → Task 3 test: the reward assigned at assembly is the one granted on clear.
- The game crashes or is killed mid-write of the run store → Task 7 test: partially written temp file is ignored and the previous snapshot loads.
- A restored run diverges from an uninterrupted one → Task 7 test: save mid-run, restore, continue → same final hash.
- An enemy spawns outside the camera area or inside the player's attack → Task 5 test: every spawn point lies inside the template's `CameraArea` and passes the minimum-distance rule.
- A different window aspect ratio changes where enemies spawn → Task 5 test: no core input or snapshot field carries camera or window data.

---

### Task 1: Room template records and validator rules

**Files:**
- Create: `<game>/src/Core/World/RoomTemplate.cs`, `<game>/content/biomes/<biome>/rooms/*.json`, `<game>/docs/rules/room-tags.md` (owning doc for the tag vocabulary, 04 §9.1), `<game>/content/rules/camera.rules.json` (`camera.view_width`, `camera.view_height` — world units visible at the D1 zoom; PA-4 placeholders)
- Test: `<game>/tests/Core.Tests/RoomTemplateTests.cs`

**Interfaces:**
- Produces: `RoomTemplate { ContentId Id; ContentId Biome; ContentId Kind; ContentId[] Tags; Door[] Doors; SpawnPoint[] SpawnPoints; Fix CombatArea; WorldRect CameraArea; ContentId[] Variants; }`; `WorldRect { Fix MinX, MinY, MaxX, MaxY; }` in room-local world units, set by the author; `Kind` ∈ registry `room_kinds` (standard, elite, boss, treasure, shop, recovery, event, connector — 04 §4.2); `Door { byte Side; Fix X, Y; }`; `SpawnPoint { Fix X, Y; ContentId Role; }`.

- [ ] **Step 1: Failing tests** — validator rules: `room.has_entry_door`, `room.kind_registered`, `room.tags_registered` (tag not in `room-tags.md`'s registry → error naming file and field), `room.variant_count_2_to_3`, `room.camera_area_fits_view` (`CameraArea` width ≤ `camera.view_width` and height ≤ `camera.view_height`; the test injects both values), `room.spawn_points_in_camera_area`. Oversized rooms are a deliberate special template (04 §4.6) and none is authored at M3.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: room template records and validator rules"`

### Task 2: Concept graph, seeded room-graph assembler and room flow

**Files:**
- Create: `<game>/src/Core/World/ConceptGraph.cs`, `Assembler.cs`, `RunLayout.cs`, `RoomFlow.cs`; `<game>/content/biomes/<biome>/concept_graph.json`, `pacing.json`
- Test: `<game>/tests/Core.Tests/AssemblerTests.cs`, `RoomFlowTests.cs`

**Interfaces:**
- Consumes: `Registry<RoomTemplate>`, `RngStreams` (`"layout"`), event `died` (M1).
- Produces: `ConceptGraph { Node[] Nodes; Edge[] Edges; }` where a node names a room *kind* or a fixed frame position (entry, treasure, recovery, boss); `PacingDef { int RoomsToBoss; int TreasureAt; int RecoveryAt; KindCount[] Mix; }`; `RunLayout Assembler.Build(ContentId biome, ulong runSeed, ContentSet content)` → `RunLayout { RoomSlot[] Rooms; Link[] Links; }` with `RoomSlot { ContentId Template; ContentId Variant; ContentId RewardType; }`; `RoomFlow` holds `int RoomIndex` and advances it through `RunLayout.Links` on the chosen door; events `room.entered` (`Amount` = room index, `A` = template id, `B` = the slot's reward type) and `room.cleared` (`Amount` = room index; emitted on the tick the room's last spawned enemy emits `died`).

- [ ] **Step 1: Failing tests** — `Same_seed_same_layout`; `Boss_at_RoomsToBoss_treasure_at_TreasureAt_recovery_at_RecoveryAt` (values injected by the test, not read from the placeholder); `Mix_counts_match_pacing_record`; `Every_room_reachable_and_boss_reachable_over_10k_seeds`; `Adding_template_to_other_biome_does_not_change_layout`; `Templates_with_unmatched_doors_never_linked`; `Room_entered_then_cleared_once_per_room_in_order`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Template choice per node: draw from the biome's templates of that kind, filtered by door compatibility, ascending id order before the draw.
- [ ] **Step 5: Commit** — `"World: concept graph, seeded two-level assembler (layout pass) and room flow"`

### Task 3: Reward assignment, door telegraphs and the invisible governor

**Files:**
- Create: `<game>/src/Core/World/RewardAssigner.cs`, `Governor.cs`; `<game>/content/reward_types/*.json`; `<game>/docs/rules/reward-types.md`
- Test: `<game>/tests/Core.Tests/RewardAssignmentTests.cs`

**Interfaces:**
- Consumes: `RunLayout`, `OfferSystem` (M2), `RngStreams` (`"events"`), events `room.entered`, `room.cleared` (Task 2).
- Produces: `RewardTypeDef { ContentId Id; ContentId Icon; ContentId GrantKind; Scope Scope /* Run | Persistent — 04 §4.9 two-bank encoding */; }`; `RunHistory { int[] RoomsSinceKind; }` (indexed by room-kind registry index, updated on `room.entered`); `Governor.Weights(in RunHistory h) -> int[]` (self-correcting event weights, 04 R3); door snapshot field `RewardType` for render; the governor's weights are **never** written to the snapshot or view-model. No new event kinds (grants go through M2's `reward.offered`/`reward.taken`).

- [ ] **Step 1: Failing tests** — `Door_shows_assigned_reward_type`; `Clear_grants_the_telegraphed_type`; `Governor_weights_absent_from_snapshot` (reflection over `Snapshot` fields finds no governor data); `Governor_raises_weight_after_N_misses` (N injected); `At_most_6_reward_types_registered` (validator `reward_types.max_count`, value from the taxonomy doc).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: door reward telegraphs and an invisible governor"`

### Task 4: Interior pass — encounter waves per room

**Files:**
- Create: `<game>/src/Core/World/InteriorBuilder.cs`, `EncounterDef.cs`; `<game>/content/encounters/*.json`
- Test: `<game>/tests/Core.Tests/InteriorTests.cs`

**Interfaces:**
- Consumes: `RoomSlot`, `RngStreams` (`"spawns"`), event `died` (M1).
- Produces: `EncounterDef { ContentId Id; Wave[] Waves; int PlayerCountVariant /* 1 at MVP; larger party variants reserved, 02 R9; party size bounded by `party.max_slots` */; }`; `Wave { (ContentId Enemy, int Count, ContentId Role)[] Members; }`; `InteriorBuilder.Build(in RoomSlot slot, ulong runSeed, int roomIndex) -> RoomInterior`. No new event kinds.

- [ ] **Step 1: Failing tests** — `Rerolling_spawns_stream_keeps_layout_identical` (07 §9.4 two-level property); `Waves_spawn_in_order_after_previous_cleared`; `Encounter_with_party_variant_2_ignored_in_solo`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: seeded interior pass with wave encounters"`

### Task 5: Area-budget spawns and the on-camera fairness rule

**Files:**
- Create: `<game>/src/Core/World/SpawnBudget.cs`, `<game>/content/rules/spawn.rules.json`
- Test: `<game>/tests/Core.Tests/SpawnBudgetTests.cs`

**Interfaces:**
- Consumes: `RoomTemplate.CameraArea` (Task 1).
- Produces: `int SpawnBudget.MaxEnemies(Fix combatArea)` = floor(area / `spawn.area_per_enemy`); `bool SpawnBudget.PointAllowed(Fix x, Fix y, in RoomTemplate room, in Snapshot s)` — inside `room.CameraArea`, ≥ `spawn.min_player_distance` from every player, dangerous roles ≥ 2× normal spacing (04 §4.5 Bénard method); rule `enemy.telegraph_covers_travel` (M1) stays enforced. All constants are PA-4 placeholders. The core reads only template data: the adapter fits its view to the window (letterbox or extra margin outside `CameraArea`) and nothing it computes is written into core state, so window aspect ratio never affects spawns. No new event kinds.

- [ ] **Step 1: Failing tests** (inject constants) — `Budget_scales_with_area`; `Point_outside_camera_area_rejected`; `Point_inside_min_distance_rejected`; `Dangerous_role_needs_double_spacing`; `Interior_builder_never_exceeds_budget`; `No_camera_or_window_field_in_SimConfig_InputIntent_or_Snapshot` (reflection).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: area-budget spawns with on-camera fairness"`

### Task 6: Biome content, elites, boss arena and run outcome

**Files:**
- Create: `<game>/content/enemies/*.json` (archetypes 2–6), `content/elites/*.json` (1–2, encounter-rule variants per 04 R6), `content/enemies/boss_<biome>.json`, `content/biomes/<biome>/rooms/boss_arena.json`, `<game>/src/Core/Run/RunOutcome.cs`, `<game>/src/Core/Run/RunResult.cs`
- Test: `<game>/tests/Core.Tests/RunOutcomeTests.cs`, `golden/m3-full-run.replay.json`

**Interfaces:**
- Consumes: event `died` (M1), `room.entered`/`room.cleared` (Task 2).
- Produces: events `run.victory` (boss `died`), `run.defeat` (last player `died`, with the killing event's attribution as cause); `RunResult { bool Victory; int RoomReached; ContentId Cause; EventCount[] Counts /* (ContentId Kind, int Count) per event kind emitted this run, ascending Kind */; }` built by `RunOutcome` from run-scoped counters on the outcome tick, before the reset; then run-scoped ledgers reset and the relic slot clears (M2). `RunOutcome.Abandon(Simulation sim) -> RunResult` builds a defeat result (empty `Cause`) from a restored state without stepping it (used by Task 7's `lose_run`). `RunResult` is Core data; Persistence (Task 7) and M4 consume it.

- [ ] **Step 1: Failing tests** — `Boss_death_emits_victory`; `Player_death_emits_defeat_with_cause_attribution`; `Run_scope_reset_on_both_outcomes`; `RunResult_built_before_reset` (counts are non-zero after a scripted run); `Elite_variant_changes_encounter_rule_not_only_hp` (validator `elite.has_rule_variant`); golden `M3_full_run_hash_stable` (scripted 12-room run).
- [ ] **Step 2–4:** FAIL → implement → PASS; record the golden file.
- [ ] **Step 5: Commit** — `"Run: biome content, boss arena and victory/defeat outcomes"`

### Task 7: Core state codec and run store — room boundaries and outcome, atomic, versioned

**Files:**
- Create: `<game>/src/Core/StateCodec.cs` (Core; bytes only, no file I/O); `<game>/src/Persistence/Persistence.csproj` (references Core; file I/O lives here, not in Core), `AtomicFile.cs`, `SaveHeader.cs`, `RunStore.cs`
- Test: `<game>/tests/Core.Tests/CoreStateTests.cs`, `<game>/tests/Persistence.Tests/RunStoreTests.cs`

**Interfaces:**
- Consumes: events `room.cleared` (Task 2), `run.victory`/`run.defeat` (Task 6); `RunResult` (Task 6).
- Produces: `Simulation.SaveState(IBufferWriter<byte> into)` and `Simulation.LoadState(ReadOnlySpan<byte> state)` (extensions of M0's `Simulation`, not a redefinition) covering entity columns and pool free lists, every RNG stream position, `RoomFlow.RoomIndex`, `RunLayout`, `RunHistory`, run-scoped ledgers and counters, inventory, and `Tick`; `SaveHeader { int SchemaVersion; string ContentVersion; }` (08 day-1 item 7); `AtomicFile.Write(string path, ReadOnlySpan<byte> bytes)` = write `path.tmp` through a `FileStream`, `FileStream.Flush(flushToDisk: true)`, then rename over `path` (`File.Replace` when `path` exists, else `File.Move`; confirm the overloads against the Persistence target framework); `RunSnapshot { SaveHeader Header; Guid RunId; ulong Seed; string RulesetVersion; RunPhase Phase /* InProgress | Ended */; int RoomIndex; byte[] CoreState; RunResult Result /* set when Phase = Ended */; }`; `RunStore.Save(in RunSnapshot s)` at run start, at each `room.cleared` (`InProgress`) and on `run.victory`/`run.defeat` (`Ended`, carrying the `RunResult`); `RunStore.TryLoad(out RunSnapshot s)`; `RunStore.Clear()`; rules flag `run.crash_policy` ∈ {`resume_room`, `lose_run`} (owner value). `RunStore.BeginRun(ulong seed) -> Guid` generates `RunId` at run start (`Guid.NewGuid()`, in Persistence, outside Core), written in the first snapshot and copied into every later one, so a resumed run keeps it. On launch: an `Ended` record is kept for settlement under both policies; an `InProgress` record is resumed under `resume_room`, and under `lose_run` it is restored, closed with `RunOutcome.Abandon` and rewritten as `Ended`. Until M4, `RunStore.Clear()` runs when the hub opens; M4 moves it after the bank write.
- **Known limit (directory durability):** .NET has no portable API to fsync a directory. On Linux and macOS the store opens the directory and fsyncs it after the rename through a small native call; on Windows the rename is not followed by a directory flush. Where that flush is missing, a power loss can roll the rename back and leave the previous file in place. That file is always complete, so the store loads an older consistent snapshot. M4's `CommittedRunIds` stops this from double-crediting a run.

- [ ] **Step 1: Failing tests** — `Save_mid_run_restore_continue_hash_equals_uninterrupted_run` (Core, headless: run N ticks, `SaveState`, `LoadState` into a fresh `Simulation`, run M more ticks with the same inputs → same `StateHasher.Hash` and same next draw on every RNG stream as one run of N + M ticks); `Save_then_load_round_trips_and_hash_matches`; `Truncated_tmp_file_ignored_previous_snapshot_loads`; `Lost_rename_leaves_previous_file_loadable` (complete `path.tmp`, old `path`, no rename → loader returns the old snapshot and ignores the temp file); `Content_version_mismatch_refuses_resume_with_named_reason`; `RunId_survives_resume`; `Outcome_writes_Ended_record_with_RunResult`; `Ended_record_kept_on_load_under_both_policies`; `Lose_run_policy_closes_InProgress_as_Ended_defeat_not_resumable` (earnings stay in the `Ended` record for M4 to bank); `Resume_policy_restores_room_start`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Persistence: core state codec and atomic, versioned run store"`

### Task 8: Run summary v1 — four deposits

**Files:**
- Create: `<game>/src/View/RunSummaryModel.cs`; adapter screen under `<game>/engines/<engine>/`
- Test: `<game>/tests/View.Tests/RunSummaryTests.cs`

**Interfaces:**
- Consumes: semantic events of the run (never live core objects): `room.entered` (doors taken), `reward.taken` (M2), `damage.applied`/`died` (M1), `run.victory`/`run.defeat` (Task 6).
- Produces: `RunSummaryVm { BuildVm Build; ChoiceVm[] KeyChoices; RewardVm[] Rewards; CauseVm CauseOfDeath; PlayerRowVm[] Rows; }` — the four deposits (05 §10); `Rows` sized from `party.max_slots`, solo uses slot 0 (06 R11 reservation).

- [ ] **Step 1: Failing tests** — `Cause_of_death_names_source_ability_and_class`; `Key_choices_list_taken_offers_and_doors_in_order`; `Summary_built_only_from_events` (constructing it from a recorded event log equals constructing it live).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: four-deposit run summary"`

### Task 9: Onboarding hint-channel pass

**Files:**
- Create: `<game>/src/View/HintChannel.cs`; `<game>/content/hints/*.json`; `<game>/content/settings/hints.json` (the global "less hand-holding" setting)
- Test: `<game>/tests/View.Tests/HintChannelTests.cs`

**Interfaces:**
- Consumes: semantic events only, from M1 (`attack.windup`, `dodge.start`, `damage.applied`, `died`), M2 (`reward.offered`) and this plan (`room.entered`, `room.cleared`, `run.defeat`).
- Produces: `HintDef { ContentId Id; ContentId TriggerEvent; int TriggerCount; ContentId Text; }`; `HintVm` channel built in View from events (onboarding through the hint channel, no tutorial walls — 08 U3, 06 §F1, §7.7); a hint is a banner: it never pauses the sim, opens a modal or locks input. Shown-once state is View-local at M3; persisting it is M4's settings work. No new event kinds.

- [ ] **Step 1: Failing tests** — `Hint_fires_when_trigger_count_reached`; `Hint_never_pauses_or_writes_input` (no hint path calls `Step` differently or writes an `InputIntent`); `Less_hand_holding_setting_suppresses_hints`; validator `hint.trigger_event_known` (trigger names an event kind defined by M1–M3).
- [ ] **Step 2–4:** FAIL → implement → PASS. Author hints for the 06 §7.7 first-hour sequence (move, attack, first build choice); hint timing is tuned by playtest, not asserted.
- [ ] **Step 5: Commit** — `"View: onboarding hint channel"`

### Task 10: Exit instruments

**Files:**
- Create: `<game>/docs/playtests/M3.md`

- [ ] **Step 1:** Instrument drop-off: log (locally, playtest builds only — no telemetry service, AGENTS.md §5) the room index at quit/death for every playtest run; report counts at room 6 and at the boss (04 §9.3(1)). This feeds D5/D12.
- [ ] **Step 2:** Ask each playtester to state their last route choice and why (W2 closure, 04 §9.3(4)).
- [ ] **Step 3:** Ask the M3 criterion verbatim: "Procedural room sequences feel authored rather than arbitrary." Record answers.
- [ ] **Step 4:** Record the time to first death against the 10–12 min target, labelled **[U]** (06 §F), and which hints each new playtester saw before it.
- [ ] **Step 5: Verify** — `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate` exit 0. Commit `"Playtest: M3 run record"`.

## Exit

M3 is done when the full run plays start to end from a seed, the golden full-run replay is in CI, a mid-run save/restore matches the uninterrupted hash, and the playtest record answers the route and authored-feel questions.
