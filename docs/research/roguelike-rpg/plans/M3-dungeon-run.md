# M3 — Complete Dungeon Run Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full seeded run through one biome — authored room templates assembled by a constrained generator, route choice through door reward telegraphs, a boss, victory and defeat, a resumable run store and a four-deposit run summary — that playtesters describe as authored, not random.

**Architecture:** Two-level seeded generation (07 §9.4): a per-biome concept graph is walked on the `"layout"` stream to place room templates; each room's interior (spawns, pickups) is a second pass on `"spawns"`, so interiors reroll without moving the layout. Pacing anchors are data; the probability governor is core data that never reaches the UI. The run store snapshots at room boundaries.

**Tech Stack:** M0–M2 stack.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M3, §1.3 W1–W5/W8, day-1 item 7; [`04-runs-dungeons.md`](../04-runs-dungeons.md) §4.2, §4.5, §4.6, §4.9, §7 R1–R5, §9.1, §9.3; [`07-technical-architecture.md`](../07-technical-architecture.md) §9.4, §9.5; [`05-progression-economy.md`](../05-progression-economy.md) §10; [`06-player-experience-ux.md`](../06-player-experience-ux.md) §C, §F. Conventions: [README.md](README.md).

## Global Constraints

- One biome; 8–12 room templates with 2–3 spawn/reward variants each; 4–6 normal enemy archetypes; 1–2 elites; 1 boss; 3–5 events (08 W5, pack 08 slice table).
- Room content 100 % authored; procedural = assembly order + spawn selection + reward assignment (08 D5 lean, 04 §9.3).
- Reward types ~6, each with an icon spec; the reward-type taxonomy has one owning doc, `<game>/docs/rules/reward-types.md` (04 §9.1, AGENTS.md §1).
- No map screen; no multi-zone chains; extraction hooks only (data fields, no mode) (08 §3 M3).
- Pacing anchor counts come from `content/biomes/<biome>/pacing.json`. **04 §4.5's proposed mix (7 standard + 1 elite + 1 event + 1 shop + 1 treasure + 1 recovery + 2 connectors) sums to 14 while the same line says "12 rooms between entry and boss" — the owner fixes the mix (08 D5) before Task 2's record is `set`.**
- Spawn density, spacing and corridor-length constants are PA-4 placeholders until the camera (D1) exists; the [P] method is side-view-derived (04 §4.6).
- Crash-during-run rule (resume-from-room vs lose-run) is an owner call at this milestone (08 D5, 07 §12). Task 7 implements both behind one rules flag; the flag's value is the owner's.

## Review Focus

- A generated layout has no path from entry to boss → Task 2 property test over 10 000 seeds: boss reachable, every room reachable.
- The same seed generates different layouts after a template is added to a *different* biome → Task 2 test: biome registries are filtered by biome id before any draw.
- A door telegraph shows a reward the room then doesn't give → Task 3 test: the reward assigned at assembly is the one granted on clear.
- The game crashes or is killed mid-write of the run store → Task 7 test: partially written temp file is ignored and the previous snapshot loads.
- An enemy spawns outside the camera or inside the player's attack → Task 5 test: every spawn point passes `OnCamera` and the minimum-distance rule.

---

### Task 1: Room template records and validator rules

**Files:**
- Create: `<game>/src/Core/World/RoomTemplate.cs`, `<game>/content/biomes/<biome>/rooms/*.json`, `<game>/docs/rules/room-tags.md` (owning doc for the tag vocabulary, 04 §9.1)
- Test: `<game>/tests/Core.Tests/RoomTemplateTests.cs`

**Interfaces:**
- Produces: `RoomTemplate { ContentId Id; ContentId Biome; ContentId Kind; ContentId[] Tags; Door[] Doors; SpawnPoint[] SpawnPoints; Fix CombatArea; ContentId[] Variants; }`; `Kind` ∈ registry `room_kinds` (standard, elite, boss, treasure, shop, recovery, event, connector — 04 §4.2); `Door { byte Side; Fix X, Y; }`; `SpawnPoint { Fix X, Y; ContentId Role; }`.

- [ ] **Step 1: Failing tests** — validator rules: `room.has_entry_door`, `room.kind_registered`, `room.tags_registered` (tag not in `room-tags.md`'s registry → error naming file and field), `room.variant_count_2_to_3`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: room template records and validator rules"`

### Task 2: Concept graph and seeded room-graph assembler

**Files:**
- Create: `<game>/src/Core/World/ConceptGraph.cs`, `Assembler.cs`, `RunLayout.cs`; `<game>/content/biomes/<biome>/concept_graph.json`, `pacing.json`
- Test: `<game>/tests/Core.Tests/AssemblerTests.cs`

**Interfaces:**
- Consumes: `Registry<RoomTemplate>`, `RngStreams` (`"layout"`).
- Produces: `ConceptGraph { Node[] Nodes; Edge[] Edges; }` where a node names a room *kind* or a fixed frame position (entry, treasure, recovery, boss); `PacingDef { int RoomsToBoss; int TreasureAt; int RecoveryAt; KindCount[] Mix; }`; `RunLayout Assembler.Build(ContentId biome, ulong runSeed, ContentSet content)` → `RunLayout { RoomSlot[] Rooms; Link[] Links; }` with `RoomSlot { ContentId Template; ContentId Variant; ContentId RewardType; }`.

- [ ] **Step 1: Failing tests** — `Same_seed_same_layout`; `Boss_at_RoomsToBoss_treasure_at_TreasureAt_recovery_at_RecoveryAt` (values injected by the test, not read from the placeholder); `Mix_counts_match_pacing_record`; `Every_room_reachable_and_boss_reachable_over_10k_seeds`; `Adding_template_to_other_biome_does_not_change_layout`; `Templates_with_unmatched_doors_never_linked`.
- [ ] **Step 2–4:** FAIL → implement → PASS. Template choice per node: draw from the biome's templates of that kind, filtered by door compatibility, ascending id order before the draw.
- [ ] **Step 5: Commit** — `"World: concept graph and seeded two-level assembler (layout pass)"`

### Task 3: Reward assignment, door telegraphs and the invisible governor

**Files:**
- Create: `<game>/src/Core/World/RewardAssigner.cs`, `Governor.cs`; `<game>/content/reward_types/*.json`; `<game>/docs/rules/reward-types.md`
- Test: `<game>/tests/Core.Tests/RewardAssignmentTests.cs`

**Interfaces:**
- Consumes: `RunLayout`, `OfferSystem` (M2), `RngStreams` (`"events"`).
- Produces: `RewardTypeDef { ContentId Id; ContentId Icon; ContentId GrantKind; Scope Scope /* Run | Persistent — 04 §4.9 two-bank encoding */; }`; `RunHistory { int[] RoomsSinceKind; }` (indexed by room-kind registry index, updated on `room.entered`); `Governor.Weights(in RunHistory h) -> int[]` (self-correcting event weights, 04 R3); door snapshot field `RewardType` for render; the governor's weights are **never** written to the snapshot or view-model.

- [ ] **Step 1: Failing tests** — `Door_shows_assigned_reward_type`; `Clear_grants_the_telegraphed_type`; `Governor_weights_absent_from_snapshot` (reflection over `Snapshot` fields finds no governor data); `Governor_raises_weight_after_N_misses` (N injected); `At_most_6_reward_types_registered` (validator `reward_types.max_count`, value from the taxonomy doc).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: door reward telegraphs and an invisible governor"`

### Task 4: Interior pass — encounter waves per room

**Files:**
- Create: `<game>/src/Core/World/InteriorBuilder.cs`, `EncounterDef.cs`; `<game>/content/encounters/*.json`
- Test: `<game>/tests/Core.Tests/InteriorTests.cs`

**Interfaces:**
- Consumes: `RoomSlot`, `RngStreams` (`"spawns"`).
- Produces: `EncounterDef { ContentId Id; Wave[] Waves; int PlayerCountVariant /* 1 at MVP; 2–4 reserved, 02 R9 */; }`; `Wave { (ContentId Enemy, int Count, ContentId Role)[] Members; }`; `InteriorBuilder.Build(in RoomSlot slot, ulong runSeed, int roomIndex) -> RoomInterior`.

- [ ] **Step 1: Failing tests** — `Rerolling_spawns_stream_keeps_layout_identical` (07 §9.4 two-level property); `Waves_spawn_in_order_after_previous_cleared`; `Encounter_with_party_variant_2_ignored_in_solo`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: seeded interior pass with wave encounters"`

### Task 5: Area-budget spawns and the on-camera fairness rule

**Files:**
- Create: `<game>/src/Core/World/SpawnBudget.cs`, `<game>/content/rules/spawn.rules.json`
- Test: `<game>/tests/Core.Tests/SpawnBudgetTests.cs`

**Interfaces:**
- Produces: `CameraRect { Fix MinX, MinY, MaxX, MaxY; }` in world units, written into the snapshot by the adapter each frame and read by the core only at room start (a fixed per-room value, so it never makes the sim depend on frame timing); `int SpawnBudget.MaxEnemies(Fix combatArea)` = floor(area / `spawn.area_per_enemy`); `bool SpawnBudget.PointAllowed(Fix x, Fix y, in CameraRect cam, in Snapshot s)` — on camera, ≥ `spawn.min_player_distance` from every player, dangerous roles ≥ 2× normal spacing (04 §4.5 Bénard method); rule `enemy.telegraph_covers_travel` (M1) stays enforced. All constants are PA-4 placeholders; the camera rect comes from the adapter's D1 decision.

- [ ] **Step 1: Failing tests** (inject constants) — `Budget_scales_with_area`; `Off_camera_point_rejected`; `Point_inside_min_distance_rejected`; `Dangerous_role_needs_double_spacing`; `Interior_builder_never_exceeds_budget`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: area-budget spawns with on-camera fairness"`

### Task 6: Biome content, elites, boss arena and run outcome

**Files:**
- Create: `<game>/content/enemies/*.json` (archetypes 2–6), `content/elites/*.json` (1–2, encounter-rule variants per 04 R6), `content/enemies/boss_<biome>.json`, `content/biomes/<biome>/rooms/boss_arena.json`, `<game>/src/Core/Run/RunOutcome.cs`
- Test: `<game>/tests/Core.Tests/RunOutcomeTests.cs`, `golden/m3-full-run.replay.json`

**Interfaces:**
- Produces: events `run.victory` (boss `died`), `run.defeat` (last player `died`, with the killing event's attribution as cause); on either, run-scoped ledgers reset and the relic slot clears (M2).

- [ ] **Step 1: Failing tests** — `Boss_death_emits_victory`; `Player_death_emits_defeat_with_cause_attribution`; `Run_scope_reset_on_both_outcomes`; `Elite_variant_changes_encounter_rule_not_only_hp` (validator `elite.has_rule_variant`); golden `M3_full_run_hash_stable` (scripted 12-room run).
- [ ] **Step 2–4:** FAIL → implement → PASS; record the golden file.
- [ ] **Step 5: Commit** — `"Run: biome content, boss arena and victory/defeat outcomes"`

### Task 7: Run store — snapshot at room boundaries, atomic, versioned

**Files:**
- Create: `<game>/src/Persistence/Persistence.csproj` (references Core; file I/O lives here, not in Core), `AtomicFile.cs`, `SaveHeader.cs`, `RunStore.cs`
- Test: `<game>/tests/Persistence.Tests/RunStoreTests.cs`

**Interfaces:**
- Produces: `SaveHeader { int SchemaVersion; string ContentVersion; }` (08 day-1 item 7); `AtomicFile.Write(string path, ReadOnlySpan<byte> bytes)` = write `path.tmp`, flush, rename over `path`; `RunStore.Save(in RunSnapshot s)` at `room.cleared`; `RunStore.TryLoad(out RunSnapshot s)`; `RunSnapshot { SaveHeader Header; ulong Seed; string RulesetVersion; int RoomIndex; byte[] CoreState; }`; rules flag `run.crash_policy` ∈ {`resume_room`, `lose_run`} (owner value).

- [ ] **Step 1: Failing tests** — `Save_then_load_round_trips_and_hash_matches`; `Truncated_tmp_file_ignored_previous_snapshot_loads`; `Content_version_mismatch_refuses_resume_with_named_reason`; `Lose_run_policy_deletes_snapshot_on_load`; `Resume_policy_restores_room_start`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Persistence: atomic, versioned run store at room boundaries"`

### Task 8: Run summary v1 — four deposits

**Files:**
- Create: `<game>/src/View/RunSummaryModel.cs`; adapter screen under `<game>/engines/<engine>/`
- Test: `<game>/tests/View.Tests/RunSummaryTests.cs`

**Interfaces:**
- Consumes: semantic events of the run (never live core objects).
- Produces: `RunSummaryVm { BuildVm Build; ChoiceVm[] KeyChoices; RewardVm[] Rewards; CauseVm CauseOfDeath; PlayerRowVm[] Rows; }` — the four deposits (05 §10), one row per player slot (solo: one row; 06 R11 reservation).

- [ ] **Step 1: Failing tests** — `Cause_of_death_names_source_ability_and_class`; `Key_choices_list_taken_offers_and_doors_in_order`; `Summary_built_only_from_events` (constructing it from a recorded event log equals constructing it live).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: four-deposit run summary"`

### Task 9: Exit instruments

**Files:**
- Create: `<game>/docs/playtests/M3.md`

- [ ] **Step 1:** Instrument drop-off: log (locally, playtest builds only — no telemetry service, AGENTS.md §5) the room index at quit/death for every playtest run; report counts at room 6 and at the boss (04 §9.3(1)). This feeds D5/D12.
- [ ] **Step 2:** Ask each playtester to state their last route choice and why (W2 closure, 04 §9.3(4)).
- [ ] **Step 3:** Ask the M3 criterion verbatim: "Procedural room sequences feel authored rather than arbitrary." Record answers.
- [ ] **Step 4:** Record the time to first death against the 10–12 min target, labelled **[U]** (06 §F).
- [ ] **Step 5: Verify** — `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate` exit 0. Commit `"Playtest: M3 run record"`.

## Exit

M3 is done when the full run plays start to end from a seed, the golden full-run replay is in CI, and the playtest record answers the route and authored-feel questions.
