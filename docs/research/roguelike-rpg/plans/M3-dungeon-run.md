# M3 — Complete Dungeon Run Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A full seeded run through one biome — authored room templates assembled by a constrained generator, route choice through door reward telegraphs, a boss, victory and defeat, a resumable run store and a four-deposit run summary — that playtesters describe as authored, not random.

**Architecture:** Two-level seeded generation (07 §9.4): a per-biome concept graph is walked on the `"layout"` stream to place room templates; each room's interior (spawns, pickups) is a second pass on `"spawns"`, so interiors reroll without moving the layout. Pacing anchors are data; the probability governor is core data that never reaches the UI. The core serializes its own state to bytes and owns every type a save carries (`SaveHeader`, `RunResult`); the run store (Persistence, which references Core) writes those bytes at room boundaries and at the run outcome, called by Host's `RunDriver` (Task 7), and no Core type references Persistence or View (AGENTS.md §3).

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
- Event kinds: every kind a task emits is registered in `<game>/content/events/world.events.json` in that task, and the emitting system lists it in its `static readonly string[] Emits` (README "Event kinds"; unregistered kinds fail at sim construction with `content.event_registered`). M3 emits `room.entered`, `room.cleared` (Task 2), `run.victory`, `run.defeat` (Task 6) and consumes only kinds defined in M0–M3.
- Systems: every new per-tick system is an `ISimSystem` (`void Run(Simulation sim)`), takes no constructor argument besides `Simulation`, reaches other systems through `sim.Get<T>()`, and has one `{ id, order }` record in `<game>/content/systems.json`, added by the task that creates it, in its order band (100–199 input, 200–299 combat, 300–399 status, 400–499 AI, 500–599 rewards/economy, 600–699 run flow). M3 adds `sys.room_flow` (600, Task 2), `sys.encounter_waves` (610, Task 4), `sys.room_rewards` (620, Task 3; after `sys.room_flow` so it reads `room.entered`/`room.cleared` in the tick they are emitted, and clear of M2's `sys.ledger` 510) and `sys.run_outcome` (650, Task 6).
- The run's biome comes from `sim.Config.Start.Biome`; `RunStart` is defined once, in README "Shared interfaces" (it is `SimConfig.Start` and is recorded in `ReplayRecord.Start`). M3 sets `Tier` to `ContentId.None` and `AssistLevel` to 0; M4 Task 7 fills both. M3 Task 7 adds `StartGear` to `RunLoadout`.
- Hashing: every M3 system that holds run state (`RoomFlow`, `EncounterWaveSystem`, `RewardAssigner` with its `RunHistory`, `RunOutcome`) implements `IHashContributor` (README "Shared interfaces"), so `StateHasher` covers it; each task's tests include `<System>_state_changes_hash` (mutate only that state → `StateHasher.Hash` differs).
- The smith is a hub service only (M4 Task 6); the shop room has none. The four persistent slots (weapon, helm, torso, ring) hold bank gear (M4 `BankState.Gear`): they enter the sim only through `RunStart.Loadout.StartGear` (Task 7), applied by `SimFactory.Create` before the first `Step`, and `RunResult.Gear` (Task 6) carries what is equipped in them at the outcome for M4's settlement write-back. The relic slot resets (M2). Until M4 there is no bank: `StartGear` is empty and the slots keep their M2 run-start state.

## Review Focus

- A generated layout has no path from entry to boss → Task 2 property test over 10 000 seeds: boss reachable, every room reachable.
- The same seed generates different layouts after a template is added to a *different* biome → Task 2 test: biome registries are filtered by biome id before any draw.
- A door telegraph shows a reward the room then doesn't give → Task 3 test: the reward assigned at assembly is the one granted on clear.
- The game crashes or is killed mid-write of the run store → Task 7 test: partially written temp file is ignored and the previous snapshot loads.
- A restored run diverges from an uninterrupted one, or the codec silently drops a run-scoped field → Task 7 tests: save → load → save is byte-equal; each run-scoped component changes the saved bytes; save mid-run, restore, continue → same final hash and RNG positions.
- An enemy spawns outside the camera area or inside the player's attack → Task 5 test: every spawn point lies inside the template's `CameraArea` and passes the minimum-distance rule.
- A different window aspect ratio changes where enemies spawn → Task 5 test: no core input or snapshot field carries camera or window data.

---

### Task 1: Room template records and validator rules

**Files:**
- Create: `<game>/src/Core/World/RoomTemplate.cs`, `<game>/content/biomes/<biome>/rooms/*.json`, `<game>/docs/rules/room-tags.md` (owning doc for the tag vocabulary, 04 §9.1), `<game>/content/rules/camera.rules.json` (`camera.view_width`, `camera.view_height` — world units visible at the D1 zoom; PA-4 placeholders)
- Modify: `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<RoomTemplate> Rooms`
- Test: `<game>/tests/Core.Tests/RoomTemplateTests.cs`

**Interfaces:**
- Produces: `RoomTemplate { ContentId Id; ContentId Biome; ContentId Kind; ContentId[] Tags; Door[] Doors; SpawnPoint[] SpawnPoints; Fix CombatArea; WorldRect CameraArea; ContentId[] Variants; }`; `WorldRect { Fix MinX, MinY, MaxX, MaxY; }` in room-local world units, set by the author; `Kind` ∈ registry `room_kinds` (standard, elite, boss, treasure, shop, recovery, event, connector — 04 §4.2); `Door { byte Side; Fix X, Y; }`; `SpawnPoint { Fix X, Y; ContentId Role; }`.

- [ ] **Step 1: Failing tests** — validator rules: `room.has_entry_door`, `room.kind_registered`, `room.tags_registered` (tag not in `room-tags.md`'s registry → error naming file and field), `room.variant_count_2_to_3`, `room.camera_area_fits_view` (`CameraArea` width ≤ `camera.view_width` and height ≤ `camera.view_height`; the test injects both values), `room.spawn_points_in_camera_area`. Oversized rooms are a deliberate special template (04 §4.6) and none is authored at M3.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"World: room template records and validator rules"`

### Task 2: Concept graph, seeded room-graph assembler and room flow

**Files:**
- Create: `<game>/src/Core/World/ConceptGraph.cs`, `Assembler.cs`, `RunLayout.cs`, `RoomFlow.cs`; `<game>/content/biomes/<biome>/concept_graph.json`, `pacing.json`; `<game>/content/events/world.events.json`
- Modify: `<game>/content/systems.json` (add `sys.room_flow`), `<game>/src/Core/Systems/SystemCatalog.cs`
- Test: `<game>/tests/Core.Tests/AssemblerTests.cs`, `RoomFlowTests.cs`

**Interfaces:**
- Consumes: `Registry<RoomTemplate>`, `RngStreams` (`"layout"`), `RunStart.Biome` (from `sim.Config.Start`), event `died` (M1).
- Produces: `ConceptGraph { Node[] Nodes; Edge[] Edges; }` with `Node { ContentId Kind; ContentId Frame; }` (`Kind` ∈ `room_kinds`; `Frame` ∈ {entry, treasure, recovery, boss} for a fixed frame position, else `ContentId.None`) and `Edge { int From; int To; }` (indices into `Nodes`); `PacingDef { int RoomsToBoss; int TreasureAt; int RecoveryAt; KindCount[] Mix; }` with `KindCount { ContentId Kind; int Count; }`; `RunLayout Assembler.Build(in RunStart start, ulong runSeed, ContentSet content)` (`RoomFlow` passes `sim.Config.Start`; reads `start.Biome`) → `RunLayout { RoomSlot[] Rooms; Link[] Links; }` with `RoomSlot { ContentId Template; ContentId Variant; ContentId RewardType; }` and `Link { int FromRoom; byte Door; int ToRoom; }` (`Door` indexes the source template's `Doors`; ascending `FromRoom`, then `Door`); `RoomFlow` (`ISimSystem` `sys.room_flow`, order 600) holds `int RoomIndex` and advances it through `RunLayout.Links` on the chosen door; events `room.entered` (`Amount` = room index, `A` = template id, `B` = the slot's reward type) and `room.cleared` (`Amount` = room index; emitted once, on the tick no hostile is alive in the room; from Task 4 on, only when also `sim.Get<EncounterWaveSystem>().AllWavesDone`). `RoomFlow` implements `IHashContributor` (`RoomIndex`, `RunLayout`). Emits: `RoomFlow.Emits = { "room.entered", "room.cleared" }`.

- [ ] **Step 1: Failing tests** — `Same_seed_same_layout`; `Boss_at_RoomsToBoss_treasure_at_TreasureAt_recovery_at_RecoveryAt` (values injected by the test, not read from the placeholder); `Mix_counts_match_pacing_record`; `Every_room_reachable_and_boss_reachable_over_10k_seeds`; `Adding_template_to_other_biome_does_not_change_layout`; `Templates_with_unmatched_doors_never_linked`; `Room_entered_then_cleared_once_per_room_in_order`; `RoomFlow_state_changes_hash`.
- [ ] **Step 2: Register** — create `world.events.json` with `room.entered` and `room.cleared`; add `{ "id": "sys.room_flow", "order": 600 }` to `content/systems.json` and the `SystemCatalog` entry `sys.room_flow` → `RoomFlow` (M0 Task 5). Run `tools/Validate` — Expected: exit 0 (no `systems.unique_order` or `content.event_registered` error).
- [ ] **Step 3–5:** FAIL → implement → PASS. Template choice per node: draw from the biome's templates of that kind, filtered by door compatibility, ascending id order before the draw.
- [ ] **Step 6: Commit** — `"World: concept graph, seeded two-level assembler (layout pass) and room flow"`

### Task 3: Reward assignment, door telegraphs and the invisible governor

**Files:**
- Create: `<game>/src/Core/World/RewardAssigner.cs`, `Governor.cs`; `<game>/content/reward_types/*.json`; `<game>/docs/rules/reward-types.md`
- Modify: `<game>/content/systems.json` (add `sys.room_rewards`), `<game>/src/Core/Systems/SystemCatalog.cs`; `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<RewardTypeDef> RewardTypes`
- Test: `<game>/tests/Core.Tests/RewardAssignmentTests.cs`

**Interfaces:**
- Consumes: `RunLayout`, `OfferSystem` (M2), `RngStreams` (`"events"`), events `room.entered`, `room.cleared` (Task 2).
- Produces: `RewardTypeDef { ContentId Id; ContentId Icon; ContentId GrantKind; Scope Scope /* Run | Persistent — 04 §4.9 two-bank encoding */; }` (`Scope` is M2 Task 4's enum, consumed here, not redeclared); `RunHistory { int[] RoomsSinceKind; }` (indexed by room-kind registry index, updated on `room.entered`); `Governor.Weights(in RunHistory h) -> int[]` (self-correcting event weights, 04 R3); door snapshot field `RewardType` for render; the governor's weights are **never** written to the snapshot or view-model; `RewardAssigner` runs as `ISimSystem` `sys.room_rewards` (order 620): it updates `RunHistory` on `room.entered` and opens the slot's reward on `room.cleared`; it implements `IHashContributor` (`RunHistory`). No new event kinds (grants go through M2's `reward.offered`/`reward.taken`). Emits: `RewardAssigner.Emits` is empty; the offer kinds are declared by M2's `OfferSystem`.

- [ ] **Step 1: Failing tests** — `Door_shows_assigned_reward_type`; `Clear_grants_the_telegraphed_type`; `Governor_weights_absent_from_snapshot` (reflection over `Snapshot` fields finds no governor data); `Governor_raises_weight_after_N_misses` (N injected); `At_most_6_reward_types_registered` (validator `reward_types.max_count`, value from the taxonomy doc); `RewardAssigner_state_changes_hash`.
- [ ] **Step 2: Register** — add `{ "id": "sys.room_rewards", "order": 620 }` to `content/systems.json` and the `SystemCatalog` entry `sys.room_rewards` → `RewardAssigner` (M0 Task 5); `tools/Validate` exit 0.
- [ ] **Step 3–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** — `"World: door reward telegraphs and an invisible governor"`

### Task 4: Interior pass — encounter waves per room

**Files:**
- Create: `<game>/src/Core/World/InteriorBuilder.cs`, `EncounterDef.cs`, `EncounterWaves.cs`; `<game>/content/encounters/*.json`
- Modify: `<game>/content/systems.json` (add `sys.encounter_waves`), `<game>/src/Core/Systems/SystemCatalog.cs`; `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<EncounterDef> Encounters`; `<game>/src/Core/World/RoomFlow.cs` (Task 2) — gate `room.cleared` on `AllWavesDone`
- Test: `<game>/tests/Core.Tests/InteriorTests.cs`, `RoomFlowTests.cs`

**Interfaces:**
- Consumes: `RoomSlot`, `RngStreams` (`"spawns"`), event `died` (M1).
- Produces: `EncounterDef { ContentId Id; Wave[] Waves; int PlayerCountVariant /* 1 at MVP; larger party variants reserved, 02 R9; party size bounded by `party.max_slots` */; }`; `Wave { (ContentId Enemy, int Count, ContentId Role)[] Members; }`; `RoomInterior { ContentId Encounter; SpawnRecord[] Spawns; int SpawnCount; int[] WaveStart; int WaveCount; int CurrentWave; }` — `Spawns` and `WaveStart` are preallocated once at sim construction, sized from the largest encounter in the biome's content (computed at load, not a rule value), so building an interior allocates nothing; `InteriorBuilder.Build(in RoomSlot slot, ulong runSeed, int roomIndex, RoomInterior into)` fills `into`; `EncounterWaveSystem` (`ISimSystem` `sys.encounter_waves`, order 610; file `EncounterWaves.cs`) spawns wave `CurrentWave + 1` when every enemy of the current wave has emitted `died`; `int SyncedRoom` (starts at −1, so no room counts as synced before its interior is built) is the room index whose interior it last built (it rebuilds on `room.entered`, so it trails `RoomFlow` by at most one tick); `bool AllWavesDone` is true only when `SyncedRoom == sim.Get<RoomFlow>().RoomIndex` and the last wave has spawned and every enemy of it has emitted `died` — a room with zero waves (treasure, shop, recovery, connector) is done as soon as it is synced; it implements `IHashContributor` (`RoomInterior` and wave progress). `RoomFlow` (Task 2) emits `room.cleared` only when `sim.Get<EncounterWaveSystem>().AllWavesDone` (which is false until the wave system has synced to the current room) and no hostile is alive. No new event kinds. Emits: `EncounterWaveSystem.Emits = { "entity.spawned" }` (M0's kind).

- [ ] **Step 1: Failing tests** — `Rerolling_spawns_stream_keeps_layout_identical` (07 §9.4 two-level property); `Waves_spawn_in_order_after_previous_cleared`; `Encounter_with_party_variant_2_ignored_in_solo`; `Build_allocates_nothing` (allocated-bytes counter unchanged across `Build`); `Room_cleared_only_after_last_wave` (2-wave room: no `room.cleared` after wave 1's last `died`, exactly one after wave 2's); `Next_room_not_cleared_on_entry_tick` (two combat rooms in a row: on the tick room 2 is entered, no `room.cleared`; it fires only after room 2's last wave); `Zero_wave_room_clears_once_synced` (a treasure room clears exactly once, one tick after entry); `EncounterWaves_state_changes_hash`.
- [ ] **Step 2: Register** — add `{ "id": "sys.encounter_waves", "order": 610 }` to `content/systems.json` and the `SystemCatalog` entry `sys.encounter_waves` → `EncounterWaveSystem` (M0 Task 5); `tools/Validate` exit 0.
- [ ] **Step 3–5:** FAIL → implement → PASS.
- [ ] **Step 6: Commit** — `"World: seeded interior pass with wave encounters"`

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
- Modify: `<game>/content/events/world.events.json` (add `run.victory`, `run.defeat`), `<game>/content/systems.json` (add `sys.run_outcome`), `<game>/src/Core/Systems/SystemCatalog.cs`
- Test: `<game>/tests/Core.Tests/RunOutcomeTests.cs`, `golden/m3-full-run.replay.json`

**Interfaces:**
- Consumes: event `died` (M1), `room.entered`/`room.cleared` (Task 2).
- Produces: `RunOutcome` (`ISimSystem` `sys.run_outcome`, order 650) — each tick it adds the tick's events to run-scoped counters (a dense `int[]` indexed by event-kind registry index), then emits `run.victory` (boss `died`) or `run.defeat` (last player `died`, with the killing event's attribution as cause); `RunResult { bool Victory; int RoomReached; ContentId Cause; EventCount[] Counts; ItemInstance[] Gear; }` with `EventCount { ContentId Kind; int Count; }` (one entry per kind with a non-zero count, ascending `Kind`) and `Gear` = the items in the persistent slots (every `slots.json` slot with `Scope = Persistent`, M2 Task 4), player-slot-major, sized from `party.max_slots` × that slot count, an empty slot having `Base = ContentId.None`; built from the counters and the inventory on the outcome tick, before the reset; then run-scoped ledgers reset and the relic slot clears (M2). `RunOutcome.Current(Simulation sim) -> RunResult` builds the running result so far (`Victory` false, `RoomReached` = `sim.Get<RoomFlow>().RoomIndex`, empty `Cause`, current counts and gear) without changing state — Task 7 stores it with every room-boundary snapshot. `RunOutcome.Abandon(Simulation sim) -> RunResult` builds a defeat result (empty `Cause`) from a restored state without stepping it (used by Task 7's `lose_run`). `RunResult` and `EventCount` are Core data; Persistence (Task 7) and M4 consume them. Emits: `RunOutcome.Emits = { "run.victory", "run.defeat" }`. `RunOutcome` implements `IHashContributor` (its event counters).

- [ ] **Step 1: Failing tests** — `Boss_death_emits_victory`; `Player_death_emits_defeat_with_cause_attribution`; `Run_scope_reset_on_both_outcomes`; `RunResult_built_before_reset` (counts are non-zero after a scripted run); `Current_equals_outcome_counts_at_the_same_tick` (and leaves `StateHasher.Hash` unchanged); `RunResult_gear_holds_persistent_slots_not_relic` (an item equipped in-run into the weapon slot appears in `Gear`; the relic does not); `RunOutcome_state_changes_hash`; `Elite_variant_changes_encounter_rule_not_only_hp` (validator `elite.has_rule_variant`); golden `M3_full_run_hash_stable` (scripted 12-room run; the golden's `ReplayRecord.Start.Biome` names the biome and `Start.Tier` is `ContentId.None`).
- [ ] **Step 2: Register** — add `run.victory`, `run.defeat` to `world.events.json` and `{ "id": "sys.run_outcome", "order": 650 }` to `content/systems.json` and the `SystemCatalog` entry `sys.run_outcome` → `RunOutcome` (M0 Task 5); `tools/Validate` exit 0.
- [ ] **Step 3–5:** FAIL → implement → PASS; record the golden file.
- [ ] **Step 6: Commit** — `"Run: biome content, boss arena and victory/defeat outcomes"`

### Task 7: Core state codec and run store — room boundaries and outcome, atomic, versioned

**Files:**
- Create: `<game>/src/Core/StateCodec.cs` (Core; bytes only, no file I/O), `<game>/src/Core/Save/SaveHeader.cs` (Core: a save's header is Core data that M4's Core `BankState` also carries); `<game>/src/Persistence/Persistence.csproj` (`netstandard2.1`, so a Unity adapter stays possible under D10; references Core; file I/O lives here, not in Core; its `System.Text.Json` use is covered by the single dependency request in M0 Task 4a), `AtomicFile.cs`, `RunStore.cs`; `<game>/content/rules/run.rules.json` (`run.crash_policy`, owner value); `<game>/tests/Persistence.Tests/Persistence.Tests.csproj` (`net8.0`, xUnit, references Persistence and Core); `<game>/src/Host/RunDriver.cs`
- Modify: `<game>/Game.sln` — add `Persistence.csproj` and `Persistence.Tests.csproj` (`dotnet sln <game>/Game.sln add …`); `<game>/src/Host/Host.csproj` — reference Persistence; `<game>/tests/Host.Tests/Host.Tests.csproj` — reference Persistence; `<game>/src/Core/Items/InventorySystem.cs` (M2 Task 1) — add `FillPersistentSlots`; `<game>/src/Core/RunLoadout.cs` (M0) — add `StartGear` and hash it; `<game>/src/Core/SimFactory.cs` (M0) — apply `StartGear` at construction; `<game>/src/Host/ReplayFile.cs` (M0) — serialize `StartGear` by stable ids
- Test: `<game>/tests/Core.Tests/CoreStateTests.cs`, `LoadoutGearTests.cs`, `<game>/tests/Persistence.Tests/RunStoreTests.cs`, `<game>/tests/Host.Tests/RunDriverTests.cs`

**Interfaces:**
- Consumes: events `room.cleared` (Task 2), `run.victory`/`run.defeat` (Task 6); `RunResult`, `RunOutcome.Current`, `RunOutcome.Abandon` (Task 6).
- Produces (Core): `Simulation.SaveState(IBufferWriter<byte> into)` and `Simulation.LoadState(ReadOnlySpan<byte> state)` (extensions of M0's `Simulation`, not a redefinition) covering everything run-scoped: entity columns and pool free lists; every RNG stream position; `RoomFlow.RoomIndex`, `RunLayout`, `RunHistory` (Tasks 2–3); the current `RoomInterior` and its wave progress (Task 4); `RunOutcome`'s event counters (Task 6); `RunLedger` rows, inventory (relic slot included), open offers with their reroll counts, the `RewardMeta` table and its contributor buffer, and bought build modifiers (M2); `InputBuffer`, status slots, `CcState` and `StaggerState` (M1); and `Tick`. `SaveHeader { int SchemaVersion; string ContentVersion; }` (08 day-1 item 7), declared in Core because Core types (M4 `BankState`) carry it; Persistence only serializes it.
- Produces (Persistence): `AtomicFile.Write(string path, ReadOnlySpan<byte> bytes)` = write `path.tmp` through a `FileStream`, `FileStream.Flush(flushToDisk: true)`, then rename over `path` (`File.Replace` when `path` exists, else `File.Move`; confirm the overloads against the Persistence target framework); `RunPhase` = `enum RunPhase : byte { InProgress, Ended }`; `RunSnapshot { SaveHeader Header; Guid RunId; ulong Seed; RunStart Start; string RulesetVersion; RuleValue[] Rules; int EntityCapacity; int EventCapacity; ContentId[] AssistProfileIds; RunPhase Phase; int RoomIndex; byte[] CoreState; RunResult Result; }` — `Start`, the `RuleSet` snapshot (`Rules`), the capacities and `AssistProfileIds` are what a resume needs to rebuild `SimConfig` (with `Seed`, `ContentVersion` and `RulesetVersion`) without reading the rule files on disk — `Result` is the running result from `RunOutcome.Current` while `InProgress` and the final result once `Ended`, so every record on disk carries the earnings so far; `RunStore.Save(in RunSnapshot s)` at run start, at each `room.cleared` (`InProgress`) and on `run.victory`/`run.defeat` (`Ended`); `RunStore.TryLoad(out RunSnapshot s)`; `RunStore.Clear()`; rules flag `run.crash_policy` ∈ {`resume_room`, `lose_run`} (owner value). `RunStore.BeginRun(ulong seed) -> Guid` generates `RunId` at run start (`Guid.NewGuid()`, in Persistence, outside Core), written in the first snapshot and copied into every later one, so a resumed run keeps it. On launch: an `Ended` record is kept for settlement under both policies; an `InProgress` record is resumed under `resume_room`, and under `lose_run` it is restored, closed with `RunOutcome.Abandon` and rewritten as `Ended`. An `InProgress` record whose `ContentVersion` differs from the loaded content cannot be restored: under both policies it is refused for resume with a named reason and rewritten as `Ended` carrying its stored running `Result` (as a defeat), so the earnings up to its last room boundary are still banked. Until M4, `RunDriver` calls `RunStore.Clear()` when the hub opens; M4 Task 2 moves it after the bank write is read back and confirmed.
- Produces (Core): `InventorySystem.FillPersistentSlots(int playerSlot, ReadOnlySpan<ItemInstance> gear)` — writes `gear` into that player's persistent slots (the slots of `RunResult.Gear`, Task 6), assigning fresh inventory serials; legal only before the first `Step`, so it runs outside the tick and emits no event.
- Produces (Core): `RunLoadout.StartGear` = `ItemInstance[][]` (per player slot, each row laid out as one player's row of `RunResult.Gear`; empty at M3). Gear enters the sim only through `SimConfig.Start.Loadout.StartGear`: `SimFactory.Create` calls `FillPersistentSlots` for each player slot from it, `ReplayFile` writes it by stable ids, and `RunLoadout.Hash` folds it into `StateHasher`, so replays and resumes rebuild the same starting gear. There is no other fill path.
- Produces (Host): `RunDriver(RunStore store)` — the one caller of the run store. `Simulation RunDriver.Begin(SimConfig config, ContentSet content, IPathQuery path, ReadOnlySpan<SpawnRecord> spawns)` = `SimFactory.Create` (which applies `config.Start.Loadout`) → `RunStore.BeginRun(config.RunSeed)` → `RunStore.Save` (`InProgress`); `void RunDriver.AfterStep(Simulation sim)` scans the tick's events and calls `RunStore.Save` on `room.cleared` (`InProgress`, with `RunOutcome.Current`) and on `run.victory`/`run.defeat` (`Ended`, with the outcome's `RunResult`). M4 Task 2 adds the bank calls. Hub and launch operations run outside `Step` and emit no sim events.
- **Known limit (directory durability):** .NET has no portable API to fsync a directory. On Linux and macOS the store opens the directory and fsyncs it after the rename through a small native call (confirm the call on each target when implementing). Windows has no directory fsync, so there the rename is not followed by a directory flush. Where the flush is missing, a power loss can roll the rename back and leave the previous file in place; that file is always complete, so the store loads an older consistent snapshot. Ordering limits the damage: nothing that depends on a write happens until the written file has been read back and checked (M4 Task 2 clears the run snapshot only after reading back the bank). A read-back proves the new file is what the OS returns, not that it is on disk, so on Windows a power loss after the read-back can still revert the bank while the run-store clear survives, losing that one run's credit. It never credits a run twice (M4's `CommittedRunIds`). This residual risk is stated, not solved.

- [ ] **Step 1: Failing tests** — `Save_load_save_bytes_identical` (Core: run N ticks of a fixture that touches every component listed above, `SaveState` → `LoadState` into a fresh `Simulation` → `SaveState` again → the two byte arrays are equal); `Each_run_scoped_component_changes_saved_bytes` (one case per component in the list: mutate only that component → saved bytes differ, so a component the codec drops fails); `Save_mid_run_restore_continue_hash_equals_uninterrupted_run` (run N ticks, save, load into a fresh `Simulation`, run M more ticks with the same inputs → same `StateHasher.Hash`, same `SaveState` bytes and same next draw on every RNG stream as one run of N + M ticks); `Truncated_tmp_file_ignored_previous_snapshot_loads`; `Lost_rename_leaves_previous_file_loadable` (complete `path.tmp`, old `path`, no rename → loader returns the old snapshot and ignores the temp file); `Content_version_mismatch_refuses_resume_with_named_reason`; `Content_version_mismatch_banks_running_result_under_both_policies` (`InProgress` record after room k with non-zero counts, content version changed → for each `run.crash_policy` value the record is rewritten `Ended` with the stored `Result`, counts unchanged); `Every_InProgress_record_carries_running_result`; `RunId_survives_resume`; `Outcome_writes_Ended_record_with_RunResult`; `Ended_record_kept_on_load_under_both_policies`; `Lose_run_policy_closes_InProgress_as_Ended_defeat_not_resumable` (earnings stay in the `Ended` record for M4 to bank); `Resume_policy_restores_room_start`; `Resume_rebuilds_SimConfig_from_snapshot` (save with a non-default `Start` and a `RuleSet` value, change that rule file on disk, resume → the rebuilt `SimConfig` has the saved `Start`, `Rules`, capacities and `AssistProfileIds`, and continuing gives the uninterrupted run's hash); `Replay_with_start_gear_reproduces_hash` (a replay whose `Loadout.StartGear` is non-empty replays to its recorded hash); `Start_gear_change_changes_hash`; `RunDriver_fills_persistent_slots_before_first_step` (Host.Tests: gear in `Loadout.StartGear` appears in the inventory and in the first snapshot; the relic slot is untouched); `RunDriver_saves_at_room_cleared_and_outcome` (scripted run → one `InProgress` save per `room.cleared`, one `Ended` save at the outcome, same `RunId` throughout).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Persistence: core state codec and atomic, versioned run store"`

### Task 8: Run summary v1 — four deposits

**Files:**
- Create: `<game>/src/View/RunSummaryModel.cs`; adapter screen under `<game>/engines/<engine>/`
- Test: `<game>/tests/View.Tests/RunSummaryTests.cs`

**Interfaces:**
- Consumes: semantic events of the run (never live core objects): `room.entered` (doors taken), `reward.taken` (M2), `damage.applied`/`died` (M1), `run.victory`/`run.defeat` (Task 6).
- Produces: `RunSummaryVm { BuildVm Build; ChoiceVm[] KeyChoices; RewardVm[] Rewards; CauseVm CauseOfDeath; PlayerRowVm[] Rows; }` — the four deposits (05 §10); `BuildVm { ContentId[] Equipped /* item base per slot, ascending slot index */; ContentId[] Modifiers /* ascending id */; }` (rebuilt from `reward.taken` events); `ChoiceVm { ulong Tick; ContentId Kind /* door | offer */; ContentId Taken; }` (a door from `room.entered`'s `B`, an offer from `reward.taken`), in tick order; `RewardVm { ContentId Item; ContentId RewardType; }`; `CauseVm { OwnerSlot SourceOwner; ContentId SourceAbility; ContentId DamageClass; }` (the killing `damage.applied`'s attribution tuple; empty on victory); `PlayerRowVm { byte Slot; int DamageDealt; int DamageTaken; bool Died; }` (summed from `damage.applied`/`died`); `Rows` sized from `party.max_slots`, solo uses slot 0 (06 R11 reservation).

- [ ] **Step 1: Failing tests** — `Cause_of_death_names_source_ability_and_class`; `Key_choices_list_taken_offers_and_doors_in_order`; `Summary_built_only_from_events` (constructing it from a recorded event log equals constructing it live).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: four-deposit run summary"`

### Task 9: Onboarding hint-channel pass

**Files:**
- Create: `<game>/src/View/HintChannel.cs`; `<game>/content/hints/*.json`; `<game>/content/settings/hints.json` (the global "less hand-holding" setting)
- Modify: `ViewContentValidator.cs` (M1 Task 1a) — load and check the `HintDef` records (View records; they never enter Core's `ContentSet`, AGENTS.md §3)
- Test: `<game>/tests/View.Tests/HintChannelTests.cs`

**Interfaces:**
- Consumes: semantic events only, from M1 (`attack.windup`, `dodge.start`, `damage.applied`, `died`), M2 (`reward.offered`) and this plan (`room.entered`, `room.cleared`, `run.defeat`).
- Produces: `HintDef { ContentId Id; ContentId TriggerEvent; int TriggerCount; ContentId Text; }`; `HintVm` channel built in View from events (onboarding through the hint channel, no tutorial walls — 08 U3, 06 §F1, §7.7); a hint is a banner: it never pauses the sim, opens a modal or locks input. Shown-once state is View-local at M3; persisting it is M4's settings work. No new event kinds.

- [ ] **Step 1: Failing tests** — `Hint_fires_when_trigger_count_reached`; `Hint_never_pauses_or_writes_input` (no hint path calls `Step` differently or writes an `InputIntent`); `Less_hand_holding_setting_suppresses_hints`; validator `hint.trigger_event_known` (trigger names an event kind defined by M1–M3).
- [ ] **Step 2–4:** FAIL → implement → PASS. Author hints for the 06 §7.7 first-hour sequence (move, attack, first build choice); hint timing is tuned by playtest, not asserted.
- [ ] **Step 5: Commit** — `"View: onboarding hint channel"`

### Task 10: Exit playtest record

**Files:**
- Create: `<game>/docs/playtests/M3.md`

- [ ] **Step 1:** Observe drop-off: for every playtest run the facilitator records in `M3.md` the room index at quit or death, noted by hand or read from the run's replay file when one was saved (M0 `ReplayFile`); report counts at room 6 and at the boss (04 §9.3(1)). No logging code is added to the build (AGENTS.md §5). This feeds D5/D12.
- [ ] **Step 2:** Ask each playtester to state their last route choice and why (W2 closure, 04 §9.3(4)).
- [ ] **Step 3:** Ask the M3 criterion verbatim: "Procedural room sequences feel authored rather than arbitrary." Record answers.
- [ ] **Step 4:** Record the time to first death against the 10–12 min target, labelled **[U]** (06 §F), and which hints each new playtester saw before it.
- [ ] **Step 5: Verify** — `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate` exit 0. Commit `"Playtest: M3 run record"`.

## Exit

M3 is done when the full run plays start to end from a seed, the golden full-run replay is in CI, a mid-run save → load → save is byte-equal and the restored run matches the uninterrupted hash, the playtest record answers the route and authored-feel questions, and the owner has set `run.crash_policy` (in `content/rules/run.rules.json`) and the D5 pacing mix in `pacing.json`.
