# M1 — Combat Feel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One class with 1 basic attack, 4 actives and a dodge fights one enemy archetype in one compact encounter, with attribution on every damage event, and the T-frame, T-def and T1 tests pass.

**Architecture:** Combat is data plus registries on top of the M0 core: abilities are 3-phase timelines, damage is a pure resolver over modifier hooks, statuses and damage classes are registry records, CC and stagger are core state. The adapter for the engine chosen at M0 (`<engine>`) renders snapshots and visual events derived from semantic events; juice (hit-stop, shake), camera, HUD and accessibility settings are render-only data.

**Tech Stack:** M0 stack (PA-1…PA-5) + the engine chosen at D10.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M1, §1.1 A1–A9/A11, §1.5 U1/U4, §1.6 E3, day-1 items 1–6, 9, 12–14, §5 D1/D3/D4/D8/D9; [`02-combat-character.md`](../02-combat-character.md) §4 C–J, §7 R1–R5/R7/R8/R10, §8.2, §10; [`06-player-experience-ux.md`](../06-player-experience-ux.md) R1/R3/R4/R5/R8/R12, §7.2, §7.3, §7.5. Conventions: [README.md](README.md).

## Global Constraints

- Active set at slice scale: 1 basic + 4 actives + 1 dedicated defensive (08 A2). Review gate: a new button replaces one.
- One universal defense: free dodge with per-dodge cooldown + visible i-frames, behind a generic resource-pool record. No universal parry (08 A3).
- Cooldown-primary resources (08 A4).
- Hit-stop never freezes the seeded tick (08 A5; AGENTS.md §4).
- CC: per-target diminishing returns 100→50→25→immune (08 A8). The DR window, the hard-CC cap N and the DR scope have **no values** — PA-4 placeholders `cc.dr_window_ticks`, `cc.hard_cap_ticks`, `cc.dr_scope` (an enum rule: `"enum": ["party_shared", "per_player"]`, read with `RuleSet.GetEnum`, README "Rule value mapping") (08 D4: the scope "rides the same test (00 T6)"). No test asserts them; tests inject each value.
- Party-slot capacity comes from placeholder rule `party.max_slots` (PA-5, 08 D9 open). Every per-player array is sized from it; solo uses slot 0.
- Systems: every system a task adds implements `ISimSystem` (`void Run(Simulation sim)`) and, in that task, adds one `{ id, order }` record to `<game>/content/systems.json` and one `SystemCatalog` entry (M0 Task 5), inside its order band (100–199 input/movement, 200–299 attacks/combat, 300–399 status/CC, 400–499 AI/chase). `SystemCatalog` registers a `Func<Simulation, ISimSystem>` factory per id; a system's only constructor argument is the `Simulation`, and it reaches another system or its state through `sim.Get<T>()`, never through constructor arguments. M1's records: `sys.attack` 220 (Task 2), `sys.dodge` 210 (Task 3), `sys.combat` 250 (Task 4), `sys.status` 300 (Task 5), `sys.cc` 310 (Task 6), `sys.brain` 410 (Task 7). M0's `sys.player_move` 100 stays and Task 1a extends it; M0's `sys.chase` 400 stays; M0's `sys.weapon` 200 runs until Task 4 retires it (record and catalog entry removed). Orders stay unique at every task boundary: 100, 200 (until Task 4), 210, 220, 250, 300, 310, 400, 410.
- Hashed state: a system that holds run state outside M0's hashed entity columns implements `IHashContributor` (M0 Task 5) in the task that creates or extends it, adding that state to `StateHasher.Hash` in ascending index order, and that task adds a test that changing only that state changes the hash.
- Rule-naming fields: a record field whose value is a rule ID is a `string` whose name ends in `Rule`.
- Building a sim: tests and adapters build every `Simulation` with `SimFactory.Create` (M0 Task 5); `Simulation.Spawn` is internal. `TestKit` fixtures that need a sim go through the factory; store-only fixtures (e.g. `Fixture.PlayerAndDummy`) use `EntityStore.Spawn` directly. `StraightLinePath` is Host's (M0 Task 5).
- Event kinds: every kind a task emits is registered in `<game>/content/events/combat.events.json` in that task, and the emitting system lists it in its `static readonly string[] Emits` (README "Event kinds"; M0 Task 5; an unregistered kind fails at sim construction with rule `content.event_registered`). M1 consumes only kinds defined in M0 or M1. `damage.applied` is M0's kind; M1 never redefines it. From Task 4 on it has one emitter, `sys.combat`, with `A` = the attack/ability id and `B` = the damage class.
- View records (`CameraDef`, `HudElementDef`, settings, visual events) are validated by the View-side validator that `tools/Validate` calls (Task 1a). Core never validates a View record.
- Scope out: loot depth, a second class, run structure beyond a corridor, anything reading two players (08 §3 M1).
- Gates before starting: M0 engine decision (D10). D8 (pause policy) accepted before Task 9 ships its rule. D1 (camera) is prototyped in Task 1a and decided by the owner before M1 exits (08 §3 M1 exit; T-read depends on it, 02 §9.1).

## Review Focus

- Two damage events on the same tick from different sources apply in a different order between runs → Task 4 test: resolution order is ascending source index, asserted over shuffled request order.
- A status re-applied by the same source stacks instead of refreshing → Task 5 test: one instance per source; strongest-wins across sources; refresh resets duration only.
- A boss telegraph is cancelled by the hit-reaction ladder → Task 6 test: an entity flagged `telegraph_protected` keeps its phase under max hit severity.
- DR scope hard-coded instead of read from `cc.dr_scope` → Task 6 tests run both scope values.
- `damage.applied` emitted from two places after M1 → Task 4 test: `sys.weapon` absent from the systems registry and every `damage.applied` in the re-recorded golden has a non-None `B`.
- Dodge pressed during attack recovery is dropped silently → Task 3 test: input buffered N ticks (from the attack record's `buffer_ticks`) fires on the first legal tick.
- Two telegraphs that differ only by hue → Task 6a validator rule `telegraph.distinct_cues` rejects them.
- Disabling screen shake, hit-stop or flashes changes the final replay hash → Task 8 and Task 9a tests: hashes equal across the defined case sets.
- The golden gate exists but nothing runs it on a change → Task 0: the CI pipeline fails on a changed golden hash.

---

### Task 0: CI gate for the golden replays

08 E3 / day-1 item 9: the golden-replay harness is "a CI gate from M1". The research names no CI host; the owner names one (open; nothing here assumes a provider).

**Files:**
- Create: the pipeline definition for the owner-named CI host under `<game>/ci/` (or the host's required path); `<game>/docs/ci.md` (what runs, on which events)

**Interfaces:**
- Produces: a pipeline that runs, on every push and merge request, the README commands in order: build (`-warnaserror`), `dotnet test <game>/Game.sln`, `--filter Category=Golden`, `tools/Validate`; any non-zero exit fails the pipeline. No event kinds.

- [ ] **Step 1: Prove it bites** — on a scratch branch, change one byte of the expected hash in `golden/m0-room.replay.json`; the pipeline run fails at the golden step. Revert; it passes. Record both run links in `docs/ci.md`.
- [ ] **Step 2: Prove the validator step bites** — add a fixture-free bad record (duplicate id, M0's rule `content.unique_id`) on the scratch branch; the pipeline fails at the validate step with that rule ID. Revert.
- [ ] **Step 3: Commit** — `"CI: golden replay, tests and content validation as a gate"`

### Task 1: Extend the content registry and validator with combat record kinds

M0 Task 4a owns `Registry<T>`, `ContentLoader`, `ValidationError`, `RuleSetLoader`, the `Events` registry and `tools/Validate`. This task adds record kinds and checks to them and redefines nothing. JSON parsing uses the `System.Text.Json` reference that M0 Task 4a gates for owner approval; this task adds no dependency.

**Files:**
- Create: `<game>/src/Core/Content/DamageClassDef.cs`, `StatusDef.cs`; `<game>/content/rules/combat.rules.json`; `<game>/content/events/combat.events.json`; `<game>/content/damage_classes/*.json`; `<game>/content/statuses/*.json` (placeholder names from 02 §4 I; 00 T3: 02 owns the vocabulary)
- Modify: `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<DamageClassDef> DamageClasses`, `Registry<StatusDef> Statuses`
- Test: `<game>/tests/Core.Tests/ContentTests.cs` (add cases), fixtures under `tests/Core.Tests/content-fixtures/{good,bad}/`

**Interfaces:**
- Consumes: M0 Task 4a's registry, loader, validator and `RuleSet`.
- Produces: `DamageClassDef { ContentId Id; }`; `StatusDef { ContentId Id; int DurationTicks; int Magnitude; ContentId[] ImmunityTags; ContentId TickDamageClass; int TickEveryTicks; }`; validator rule `content.unknown_reference` for every `ContentId` field of the new kinds; `combat.rules.json` holds this plan's PA-4 placeholders (`cc.dr_window_ticks`, `cc.hard_cap_ticks`, `cc.dr_scope` with `"enum": ["party_shared", "per_player"]`, `status.slots_per_entity`, `move.player_accel_ticks`, `move.player_turn_rate`, `move.input_buffer_ticks` (Task 1a; `move.player_speed` stays M0's), `hud.max_persistent_elements`, `combat.request_capacity`, `combat.hook_trace_per_hit` and `assist.damage_taken_reduction` (Task 4), `perf.input_to_hit_ms` (Task 10's T-frame ceiling; 02 §8.2 calls the ceilings rulebook candidates and gives no value)). No event kinds emitted; `combat.events.json` starts empty and later tasks append to it.

- [ ] **Step 1: Failing tests** — `Good_fixture_with_combat_kinds_loads_with_zero_errors`; `Unknown_reference_names_file_and_field` (a status referencing a missing damage class → `Field == "tick_damage_class"`, `RuleId == "content.unknown_reference"`); `Combat_placeholder_rules_are_listed` (every `combat.rules.json` placeholder id appears in `RuleSet.Placeholders`); `Dr_scope_string_maps_to_its_enum_index` (`"per_player"` → `GetEnum("cc.dr_scope") == 1`; a string outside the record's `enum` list is a load error naming the file, field `value` and rule `rules.enum_member`; `GetInt("cc.dr_scope")` throws naming the rule and both kinds).
- [ ] **Step 2: Run** `dotnet test --filter FullyQualifiedName~ContentTests` — FAIL.
- [ ] **Step 3: Implement** the two record kinds and the reference check in the M0 loader; records sorted by `Id` ordinal at load, as M0 does.
- [ ] **Step 4: Run** tests — PASS; `dotnet run --project <game>/tools/Validate -- <game>/content` — exit 0, placeholder list includes the new rules.
- [ ] **Step 5: Commit** — `"Content: combat record kinds and reference checks"`

### Task 1a: Movement and camera prototype

08 §3 M1 scope: "movement + camera prototype". Camera constants feed D1 (camera angle/zoom/occlusion is the owner's call; 02 §9.1: T-read depends on it).

This is the first task that needs View code, so it creates the View project and its test project together, and adds both to the solution.

**Files:**
- Create: `<game>/src/View/View.csproj` (`netstandard2.1`, engine-neutral view-model, references Core), `<game>/tests/View.Tests/View.Tests.csproj` (`net8.0`, xUnit, references View, Core and Host — Host for `ReplayFile` and `StraightLinePath`); add both to `<game>/Game.sln`
- Create: `<game>/src/View/Content/CameraDef.cs`, `<game>/src/View/Content/ViewContentValidator.cs` (loads and validates View records from `<game>/content/`, returns M0's `ValidationError` list); `<game>/content/camera/*.json` (one record per variant to try); adapter camera rig under `<game>/engines/<engine>/`; `<game>/docs/playtests/M1-camera.md`
- Modify: `<game>/src/Core/Systems/PlayerMoveSystem.cs` (M0's `sys.player_move`, order 100 — extended, not replaced; no new `systems.json` record); `<game>/tests/Core.Tests/golden/m0-room.replay.json` — re-recorded (reason, stated in the commit body: player movement now accelerates, turns at a limited rate and buffers move input); `<game>/tools/Validate/` — reference View and call `ViewContentValidator` after the Core loader; its errors print and fail the same way; M0's `SimulationTests.Move_intent_moves_player_by_speed_rule` and `SimulationTests.Player_move_clamps_to_world_bounds` (the M0 cases that inject a partial `RuleSet`) — each injected `RuleSet` adds `move.player_accel_ticks = 0` (0 = full speed on the first tick), `move.input_buffer_ticks = 0` (no buffering) and `move.player_turn_rate` at a value that does not cap the test's heading change, so their exact-step and clamp assertions still hold; the fixtures supply every rule the system reads, and no fixture builder fills defaults
- Test: `<game>/tests/Core.Tests/MoveTests.cs` (add cases), `<game>/tests/View.Tests/CameraTests.cs`, `<game>/tests/Validate.Tests/ValidateCliTests.cs` (add a case)

**Interfaces:**
- Consumes: `InputIntent.MoveX/MoveY`, `EntityStore`, M0's `PlayerMoveSystem` and `Rules.GetFix("move.player_speed")`; Task 1's PA-4 placeholders `move.player_accel_ticks`, `move.player_turn_rate`, `move.input_buffer_ticks`.
- Produces: `PlayerMoveSystem` (still `sys.player_move`, order 100; `Run(sim)` reads intents for slots `0 … party.max_slots − 1`) gains acceleration to `move.player_speed` over `move.player_accel_ticks` (0 = no ramp), a heading change capped at `move.player_turn_rate` per tick, and a move intent buffered for `move.input_buffer_ticks`; it implements `IHashContributor` (per-slot velocity, heading and buffered intent); `ViewContentValidator.Validate(string contentRoot, RuleSet rules) -> IReadOnlyList<ValidationError>` — the one validator for View records (README "Layering of tools"), extended by Tasks 8, 8a and 9a; render-side `CameraDef { ContentId Id; string AngleRule; string ZoomRule; ContentId OcclusionMode; }` — the `…Rule` fields are rule IDs, all PA-4 placeholders; `ViewContentValidator` checks each resolves (`content.unknown_reference`). No event kinds.

- [ ] **Step 1: Failing tests** (each rule value injected) — `Player_reaches_speed_after_accel_ticks`; `Accel_ticks_above_zero_first_step_is_below_speed` (injected `move.player_accel_ticks` ≥ 2 → first-tick step < `move.player_speed`; injected 0 → first-tick step equals it); `Heading_change_capped_by_turn_rate`; `Move_intent_buffered_for_buffer_ticks_then_dropped`; `Zero_intent_leaves_position_unchanged`; `Move_state_changes_hash` (equal positions, different velocity → hashes differ); `Camera_variant_changes_no_core_hash` (View.Tests: same replay under every `CameraDef` → equal hash); `Camera_with_unknown_rule_rejected_by_view_validator` (View.Tests; `RuleId "content.unknown_reference"`, `Field "zoom_rule"`); `Validate_cli_fails_on_bad_view_record` (Validate.Tests; exit 1, the error line names the camera file).
- [ ] **Step 2–4:** FAIL → implement → PASS; re-record `golden/m0-room.replay.json` with `ReplayFile.Save` and run `--filter Category=Golden` twice — same hash; `dotnet run --project <game>/tools/Validate -- <game>/content` exit 0 and a bad camera fixture makes it exit 1.
- [ ] **Step 5: Prototype** — play the M0 room under each camera variant on KB+mouse and gamepad; record per variant: telegraph visibility at screen edge, dodge-distance readability, occlusion cases, in `docs/playtests/M1-camera.md`. This is D1's input; the owner decides.
- [ ] **Step 6: Commit** — `"Movement: acceleration, turning and buffering; camera variants as data"`

### Task 2: 3-phase attack timelines and aim intent with per-attack snap

**Files:**
- Create: `<game>/src/Core/Combat/AttackDef.cs`, `AttackRunner.cs`, `AimSnap.cs`; `<game>/content/attacks/*.json` (basic + 4 actives for `class.starter`; the basic is `atk.starter`, the id M0's `weapon.starter.Attack` already carries)
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<AttackDef> Attacks`; `<game>/content/systems.json` and `SystemCatalog` — add `sys.attack`, order 220 (M0's `sys.weapon` holds 200 until Task 4)
- Test: `<game>/tests/Core.Tests/AttackTimelineTests.cs`, `AimSnapTests.cs`

**Interfaces:**
- Consumes: Registry, `Simulation`, `EventRing`, `InputIntent` (README).
- Produces: `AttackDef { ContentId Id; int WindupTicks, ActiveTicks, RecoveryTicks; PhaseFlags Windup, Active, Recovery; Fix Range; Fix SnapCos; int CooldownTicks; ContentId ResourcePool; int PoolCost; int BufferTicks; ContentId DamageClass; int BaseDamage; ContentId Telegraph; }` (Task 6 adds `HitSeverity Severity`) (`ResourcePool` = `ContentId.None` → `CooldownTicks` alone; `Telegraph` = `ContentId.None` for player attacks, validated from Task 6a); `PhaseFlags` = `[Flags] { Cancelable=1, Interruptible=2, Invulnerable=4, Armored=8 }`; per-entity `AttackState { ContentId Attack; byte Phase; int TicksLeft; int CooldownLeft; }` column in `EntityStore`; `AttackRunner : ISimSystem` (`sys.attack`, order 220; `Run(sim)` starts attacks from this tick's intents and advances every live `AttackState` in ascending entity index; implements `IHashContributor` over the `AttackState` column); `AimSnap.Resolve(in InputIntent intent, Fix assistBias, Fix fromX, Fix fromY, in AttackDef attack, EntityStore e, OwnerSlot attacker) -> EntityId` — aim from `intent.AimX/AimY`; the cone threshold is `attack.SnapCos − assistBias`, where `AttackRunner` passes the `snap_cos_bias` of the assist profile `intent.AssistProfile` names, resolved through the replay's own table `sim.Config.AssistProfileIds` (never through registry order; Task 9 creates the registry; until then, and for profile 0, the bias is 0), clamped to [one raw `Fix` unit, `Fix.FromInt(1)`] so it stays inside `attack.snap_cos_range`'s (0,1]; picks the nearest hostile within `attack.Range` whose direction dot ≥ that threshold, ascending index on ties; `EntityId.None` → fire along raw aim. Events emitted (registered in `combat.events.json`): `attack.windup`, `attack.active`, `attack.recovery`.

- [ ] **Step 1: Failing tests** — `Phases_last_exactly_their_ticks` (3/2/4 record → events at ticks 0, 3, 5; idle at 9); `Cooldown_starts_at_recovery_end`; `Snap_picks_target_inside_cone_only` (bias 0; enemy at dot 0.95 with `SnapCos` 0.9 → picked; at 0.85 → `None`); `Assist_bias_widens_cone` (same 0.85 enemy, injected bias 0.1 → picked); `Snap_ties_break_by_ascending_index`; `Zero_snap_cos_record_rejected_by_validator` (`RuleId "attack.snap_cos_range"`, valid range (0,1]); `Attack_state_changes_hash` (only one entity's `AttackState.TicksLeft` differs → hashes differ); `Attack_runner_registered_at_order_220` (systems registry lists `sys.attack` with order 220; `content/` loads with no `systems.unique_order` error).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: 3-phase attack timelines and per-attack aim snap"`

### Task 3: Dodge behind a resource-pool record, input buffering

**Files:**
- Create: `<game>/src/Core/Combat/ResourcePool.cs`, `DodgeSystem.cs`, `InputBuffer.cs`; `<game>/content/resource_pools/dodge_cooldown.json`, `dodge_charges.json`; `<game>/content/dodges/*.json`
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<ResourcePoolDef> ResourcePools`, `Registry<DodgeDef> Dodges`; `<game>/content/systems.json` and `SystemCatalog` — add `sys.dodge`, order 210
- Test: `<game>/tests/Core.Tests/DodgeTests.cs`, `ResourcePoolTests.cs`

**Interfaces:**
- Produces: `ResourcePoolDef { ContentId Id; PoolKind Kind /* Cooldown | Charges | Cost */; int Max; int RegenTicks; }` (the three kinds are 02 §8.2 T4's fork, so T4 runs on records, not code); `DodgeDef { ContentId Id; ContentId Pool; int DurationTicks; int IFrameStart; int IFrameEnd; Fix Distance; }`; `DodgeSystem : ISimSystem` (`sys.dodge`, order 210; `Run(sim)` starts buffered dodges, advances i-frame windows and regenerates pools; implements `IHashContributor` over pool values, dodge windows and the input buffer); `bool DodgeSystem.IFramesActive(EntityId e)` (read by Task 4); `InputBuffer.Push(ushort button, ulong tick)` / `TryConsume(ushort button, ulong nowTick, int bufferTicks)`; events emitted (registered): `dodge.start`, `dodge.iframes_on`, `dodge.iframes_off`.

- [ ] **Step 1: Failing tests** (no damage to players exists yet; the hit tests are Task 4's) — `Iframes_on_and_off_at_record_ticks` (`dodge.iframes_on` at `IFrameStart`, `dodge.iframes_off` at `IFrameEnd`; `IFramesActive` true exactly between them); `Cooldown_variant_blocks_second_dodge_until_regen`; `Charges_variant_allows_two_then_blocks` (same `DodgeSystem`, only the pool record differs — 08 A3 "without schema change"); `Cost_variant_spends_pool_cost_and_blocks_when_short`; `Dodge_pressed_in_recovery_fires_on_first_legal_tick` within `BufferTicks`, dropped after; `Dodge_state_changes_hash` (only one pool value differs → hashes differ).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: dodge with i-frames behind a resource-pool record"`

### Task 4: Combat system — damage resolver with attribution and modifier hooks

This task retires M0's `WeaponSystem` (`sys.weapon`), so `damage.applied` has one emitter. The weapon button now starts the equipped weapon's `Attack` (`atk.starter`, now a Task 2 `AttackDef`) through `AttackRunner`, whose active phase calls `CombatSystem.Request`.

**Files:**
- Create: `<game>/src/Core/Combat/CombatSystem.cs`, `DamageResolver.cs`, `ModifierHook.cs`, `HookRegistry.cs`
- Modify: `<game>/content/systems.json` and `SystemCatalog` — remove `sys.weapon`, add `sys.combat`, order 250; delete `<game>/src/Core/Systems/WeaponSystem.cs`; `AttackRunner.cs` (Task 2) — the active phase requests damage for each target in range; M0's `SimulationTests.Multi_target_hit_emits_one_event_per_target_ascending` — drive it through `AttackRunner` + `CombatSystem`; M0's `SimulationTests.Get_returns_the_one_built_system` — replace `Get<WeaponSystem>` with `Get<PlayerMoveSystem>`; M0's `SimulationTests.Systems_run_in_ascending_order` — swap `sys.chase` with `sys.attack` (the range check now runs there) instead of `sys.weapon`; `<game>/tests/Core.Tests/golden/m0-room.replay.json` — re-recorded (reason, stated in the commit body: `damage.applied` now comes from `sys.combat` with `A` = attack id and `B` = damage class, and the attack has phase timing)
- Test: `<game>/tests/Core.Tests/DamageResolverTests.cs`

**Interfaces:**
- Consumes: `AttackDef`, `AttackState` and `PhaseFlags` (Task 2), `DodgeSystem.IFramesActive` (Task 3), `EntityStore`, `EventRing`, `RngStreams` (`"combat"` stream), `sim.Config.Start.AssistLevel` (README "Run start reaches the sim"), M0's `damage.applied` and `entity.despawned` kinds.
- Produces: `DamageRequest { EntityId Source; EntityId Target; ContentId Ability; ContentId DamageClass; int Base; }`; `CombatSystem(Simulation sim)` implements `ISimSystem` (`sys.combat`, order 250; registered as a `SystemCatalog` factory), reads the store and event ring from `sim`, owns `HookRegistry Hooks` and derives its `"combat"` stream once at construction (`RngStreams.Derive(RunSeed, "combat")`); request capacity = `Rules.GetInt("combat.request_capacity")` (PA-4); `void Request(in DamageRequest r)` (fixed-capacity queue) and `void Resolve(ulong tick)` (resolves the queue in ascending `Source.Index`, then `Target.Index`, drawing from its `"combat"` stream); `Run(sim)` is exactly `Resolve(sim.Tick)`; implements `IHashContributor` over the pending request queue (requests carried to the next tick); `Resolve` skips (no event, no hook applied) a request whose target has dodge i-frames active or whose target's current attack phase has `PhaseFlags.Invulnerable`. `AttackRunner` (220) and `StatusSystem` (300) call `sim.Get<CombatSystem>().Request`; a request made after 250 in tick t resolves at 250 in tick t + 1. `int DamageResolver.Resolve(in DamageRequest r, Rng combatRng)` — pure over (attacker stats, target stats, status instances, seeded roll) plus the hook list it is given; `IModifierHook { int Order; int Apply(in DamageRequest r, int amount, EntityStore e); }` registered by `ContentId`, applied in ascending `Order` then id. **Assist seam:** when `sim.Config.Start.AssistLevel > 0`, `CombatSystem`'s constructor registers hook `hook.assist`, which lowers damage to a `Player`-owned target by `Rules.GetFix("assist.damage_taken_reduction")` (PA-4 placeholder, read as a fraction of the amount); at `AssistLevel` 0 it is not registered, so the resolver never branches on assist. **Hook trace:** `DamageResolver` writes the id of every hook it applies, in apply order, into a fixed buffer in the event's side table — `CombatSystem.HookTrace(int eventIndex) -> ReadOnlySpan<ContentId>`, preallocated at `combat.request_capacity × Rules.GetInt("combat.hook_trace_per_hit")` (PA-4); hooks past that count still apply and set the entry's `Truncated` flag. Events emitted: `damage.applied` (M0's kind, now emitted only here: `SourceOwner` = attacker's `OwnerSlot`, `A` = attack/ability id, `B` = damage class — the attribution tuple, 08 day-1 item 3); `died` (new, registered) with the killing event's source. On a kill, `died` is emitted, then `CombatSystem` removes the entity through M0's despawn path (still the only code that emits `entity.despawned`), so `entity.despawned` follows in the same tick. `CombatSystem.Emits` = `damage.applied`, `died`, `entity.despawned`.

- [ ] **Step 1: Failing tests**

```csharp
[Fact] public void Damage_event_carries_attribution_tuple()
{
    var (sim, p, e) = Fixture.PlayerAndDummySim(seed: 42); // SimFactory.Create with a test RuleSet (combat.request_capacity = 8)
    var combat = sim.Get<CombatSystem>();
    combat.Request(new DamageRequest { Source = p, Target = e, Ability = Id("atk.basic"), DamageClass = Id("dmg.physical"), Base = 10 });
    combat.Resolve(sim.Tick);
    var ev = sim.Events.Single("damage.applied");
    Assert.Equal(OwnerSlot.Player(0), ev.SourceOwner);
    Assert.Equal(Id("atk.basic"), ev.A);
    Assert.Equal(Id("dmg.physical"), ev.B);
}
```

Also: `Same_tick_requests_resolve_in_ascending_source_index_regardless_of_request_order`; `Hooks_apply_in_order_then_id`; `Hook_trace_lists_applied_hooks_in_apply_order` (injected per-hit count 2, three hooks → two ids traced, `Truncated` set, amount reflects all three); `Resolver_output_is_pure` (same inputs + same rng state → same amount, rng advanced by a fixed number of draws); `Request_queue_overflow_throws_with_capacity_in_message`; `Kill_emits_died_before_entity_despawned` (and `CombatSystem.Emits` lists both kinds); `Hit_during_iframes_emits_no_damage_event` (a request against a player inside its dodge window); `Hit_one_tick_after_iframes_lands`; `Hit_during_invulnerable_phase_emits_no_damage_event` (target in an attack phase flagged `Invulnerable`; the same request in a phase without the flag lands); `Assist_hook_registered_only_above_assist_level_zero` (injected `assist.damage_taken_reduction`; `AssistLevel` 1 → `hook.assist` in the hook trace and a lower amount on a player target than at `AssistLevel` 0, where the trace lacks it; an enemy target's amount is equal at both); `Pending_request_changes_hash` (one request queued after 250 → hash differs from the run without it before it resolves); `Weapon_system_retired` (systems registry has no `sys.weapon`; a sim built from `content/` emits `damage.applied` only from `sys.combat`, each with non-None `B`).
- [ ] **Step 2–4:** FAIL → implement → PASS; re-record `golden/m0-room.replay.json` with `ReplayFile.Save` and run `--filter Category=Golden` twice — same hash.
- [ ] **Step 5: Commit** — `"Combat: attributed damage resolution with modifier hooks"`

### Task 5: Status system

**Files:**
- Create: `<game>/src/Core/Combat/StatusSystem.cs` (uses Task 1's `StatusDef` records)
- Modify: `<game>/content/systems.json` and `SystemCatalog` — add `sys.status`, order 300
- Test: `<game>/tests/Core.Tests/StatusTests.cs`

**Interfaces:**
- Produces: `StatusSystem : ISimSystem` (`sys.status`, order 300; `Run(sim)` ticks durations and DoTs in ascending entity index, then slot index; implements `IHashContributor` over the status slots in the same order); `StatusSystem.Apply(EntityId target, ContentId status, EntityId source)`; per-entity fixed-capacity status slots (capacity from `Rules.GetInt("status.slots_per_entity")`, PA-4); DoT ticks go through `sim.Get<CombatSystem>().Request` with the *applier's* attribution; a DoT request made at `sys.status` (300) in tick t resolves at `sys.combat` (250) in tick t + 1, so its `damage.applied` carries tick t + 1. Events emitted (registered): `status.applied`, `status.expired`, `status.dropped`; DoT damage arrives as `damage.applied`.

- [ ] **Step 1: Failing tests** — `Same_source_reapply_refreshes_not_stacks`; `Two_sources_strongest_wins_for_effect_both_tracked_for_credit`; `Immunity_tag_blocks_apply`; `Dot_damage_credits_original_applier`; `Dot_resolves_one_tick_after_request` (the DoT request at tick t → its `damage.applied` has `Tick` t + 1, none at t); `Slot_overflow_drops_weakest_and_emits_status.dropped`; `Status_slot_changes_hash` (only one slot's remaining duration differs → hashes differ).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: status system with per-source instances"`

### Task 6: Hit reactions, CC diminishing returns, stagger

**Files:**
- Create: `<game>/src/Core/Combat/HitReaction.cs`, `CcState.cs`, `StaggerState.cs`, `CcSystem.cs`
- Modify: M0 Task 4a's `EnemyDef` record (`ContentSet.Enemies`) and `<game>/content/enemies/enemy.chaser.json` — see Step 0; `<game>/content/systems.json` and `SystemCatalog` — add `sys.cc`, order 310
- Test: `<game>/tests/Core.Tests/CcTests.cs`, `<game>/tests/Core.Tests/ContentTests.cs` (add cases)

**Interfaces:**
- Produces: `EnemyDef` gains `ContentId Brain; ContentId[] Attacks; int StaggerMax; int StaggerDecayPerTick;` (Step 0); `HitSeverity` enum `{ None, Flinch, Stagger, Knockdown }`, added to `AttackDef` as `Severity`; entity flag `TelegraphProtected` (set during authored boss/elite windups); `DrScope { PartyShared = 0, PerPlayer = 1 }` = `Rules.GetEnum("cc.dr_scope")`, the index into the rule record's `"enum": ["party_shared", "per_player"]` (PA-4 placeholder, 08 D4; README rule value mapping: a string outside that list fails load with `rules.enum_member`); `CcSystem : ISimSystem` (`sys.cc`, order 310; `Run(sim)` ages DR windows and CC timers and decays stagger meters, ascending entity index; implements `IHashContributor` over DR counters, CC timers and stagger meters); `CcState.Apply(EntityId target, OwnerSlot sourceOwner, int requestedTicks) -> int grantedTicks` — per target, 1st 100 %, 2nd 50 %, 3rd 25 %, then 0 (immune) inside `Rules.GetInt("cc.dr_window_ticks")`; the DR counter is one per target under `PartyShared` and one per (target, source player slot) under `PerPlayer` (rows sized from `party.max_slots`, PA-5); total hard-CC ticks per window capped at `Rules.GetInt("cc.hard_cap_ticks")` (N — owner gap D4); `StaggerState` meter with `Max` = `EnemyDef.StaggerMax` and `DecayPerTick` = `EnemyDef.StaggerDecayPerTick`. Events emitted (registered): `cc.applied` (granted ticks in `Amount`), `stagger.broken`.

- [ ] **Step 0: Modify `EnemyDef`** — add `Brain` (id into Task 7's brain registry; `ContentId.None` = driven by M0's `sys.chase`), `Attacks` (ids into `Registry<AttackDef>`, checked by `content.unknown_reference`), `StaggerMax` and `StaggerDecayPerTick` (values in the enemy record, the content's own data; validator rule `enemy.stagger_range`: `StaggerMax` ≥ 1, `StaggerDecayPerTick` ≥ 0). `enemy.chaser.json` gets `Brain` None, empty `Attacks` and stagger values; M0's golden hash is unaffected (stagger only reads `Severity`, which M0's content does not set). Tests: `Enemy_attack_unknown_reference_rejected` (`Field "attacks"`); `Enemy_stagger_max_zero_rejected` (`RuleId "enemy.stagger_range"`).
- [ ] **Step 1: Failing tests** (tests inject window, cap and scope via a test rules set; no test reads a placeholder) — `Dr_sequence_is_100_50_25_then_immune`; `Dr_resets_after_window`; `Party_shared_scope_shares_counter_across_source_players` (players 0 and 1 alternate on one target → 100, 50, 25, 0); `Per_player_scope_keeps_one_counter_per_source_player` (same trace → 100, 100, 50, 50); `Hard_cap_limits_total_ticks`; `Telegraph_protected_keeps_phase_under_knockdown`; `Stagger_breaks_at_enemy_max_and_decays_per_tick` (injected record values); `Cc_state_changes_hash` (only one DR counter differs, then only one stagger meter → hashes differ each time).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: hit reactions, scoped CC diminishing returns, stagger"`

### Task 6a: Telegraph style guide as a validated record

08 A5 / 06 R4: every threat differs by shape + motion + sound, not hue alone; applied from the first enemy (08 §3 M1).

**Files:**
- Create: `<game>/docs/rules/telegraph-style.md` (the rule, cited to 06 R4 and §7.3 item 1, plus the review checklist below); `<game>/src/Core/Content/TelegraphDef.cs`; `<game>/content/telegraphs/*.json`
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<TelegraphDef> Telegraphs`
- Test: `<game>/tests/Core.Tests/TelegraphStyleTests.cs`, fixtures under `content-fixtures/bad/telegraph_*`

**Interfaces:**
- Produces: `TelegraphDef { ContentId Id; ContentId Shape; ContentId Motion; ContentId Sound; ContentId Palette; }`; validator rules `telegraph.redundant_cues` (`Shape`, `Motion` and `Sound` each non-None and resolvable), `telegraph.distinct_cues` (no two telegraphs referenced by the attacks in one `EnemyDef.Attacks` list share the `(Shape, Motion, Sound)` triple — `Palette` is not part of the key, so a hue-only difference fails) and `enemy.has_telegraph` (every `AttackDef` listed in any `EnemyDef.Attacks` has a non-None `Telegraph`). No event kinds.
- Review checklist in the doc: each new enemy attack names its telegraph record; the record passes both rules; a greyscale capture of the windup is attached to the review (hue removed, the attack still reads).

- [ ] **Step 1: Failing tests** — `Telegraph_missing_sound_rejected`; `Two_telegraphs_differing_only_by_palette_rejected` (`RuleId "telegraph.distinct_cues"`); `Two_telegraphs_differing_by_shape_accepted`; `Enemy_attack_without_telegraph_rejected` (`RuleId "enemy.has_telegraph"`).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: telegraph style guide enforced at load"`

### Task 7: Enemy archetype 1 with authored telegraphs

**Files:**
- Create: `<game>/content/enemies/grunt_melee.json` (`brain: "brain.melee"`, its `attacks` list names an `AttackDef` with `Windup` ≥ its travel time per 04 §4.6 rule and a Task 6a telegraph, stagger values in the record), `<game>/src/Core/Ai/IBrain.cs`, `BrainRegistry.cs`, `BrainSystem.cs`, `MeleeBrain.cs`
- Modify: `<game>/content/systems.json` and `SystemCatalog` — add `sys.brain`, order 410; `<game>/src/Core/Systems/ChaseSystem.cs` (M0) — skip entities whose `EnemyDef.Brain` is non-None
- Test: `<game>/tests/Core.Tests/EnemyTests.cs`, `golden/m1-encounter.replay.json`

**Interfaces:**
- Consumes: `IPathQuery`, `AttackRunner`, `StaggerState`, `TelegraphDef`, `EnemyDef.Brain/Attacks` (Task 6 Step 0).
- Produces: `IBrain { void Think(EntityId self, Simulation sim, Rng ai); }` registered in code in `BrainRegistry` by id (`brain.melee` → `MeleeBrain`; registry, not a switch); `BrainSystem(Simulation sim) : ISimSystem` (`sys.brain`, order 410; `Run(sim)` calls `Think` for each live entity whose `EnemyDef.Brain` is non-None, ascending entity index, passing the `"ai_tactics"` stream; a brain starts attacks through `sim.Get<AttackRunner>()`); **`"ai_tactics"`** is a named RNG stream (`RngStreams.Derive(RunSeed, "ai_tactics")`, derived once by `BrainSystem`'s constructor) and the only stream any brain draws from; an `EnemyDef.Brain` id missing from `BrainRegistry` fails at sim construction (rule `enemy.brain_registered`, same pattern as `content.event_registered`). No new event kinds (emits Task 2's `attack.*`).

- [ ] **Step 1: Failing tests** — `Windup_ticks_at_least_travel_ticks` (validator rule `enemy.telegraph_covers_travel`); `Brain_uses_ai_tactics_stream_only` (draw count on other streams unchanged); `Unregistered_brain_fails_at_construction` (message contains the id and `enemy.brain_registered`); `Chase_skips_brain_driven_enemies`; golden: `M1_encounter_replay_hash_stable` (the `ReplayRecord` embeds its `RuleSet` snapshot, so a placeholder edit does not move it).
- [ ] **Step 2–4:** FAIL → implement → PASS; record the golden file.
- [ ] **Step 5: Commit** — `"Enemies: first melee archetype with authored telegraph"`

### Task 8: Render side — damage-number channels, juice as data

**Files:**
- Create (in the View project from Task 1a): `<game>/src/View/DamageNumberChannels.cs`, `VisualEventMapper.cs`, `JuiceSettings.cs`, `Content/VisualEventDef.cs`, `Content/SettingDef.cs`; `<game>/content/visual_events/*.json`; `<game>/content/settings/juice.json`; `<game>/engines/<engine>/…` drawing code
- Modify: `ViewContentValidator.cs` (Task 1a) — load and check the visual-event and setting records
- Test: `<game>/tests/View.Tests/DamageNumberTests.cs`, `<game>/tests/View.Tests/JuiceDeterminismTests.cs`

**Interfaces:**
- Consumes: `SemanticEvent` kinds `damage.applied` (M0/Task 4), `attack.windup` (Task 2), `dodge.iframes_on` (Task 3).
- Produces: **visual event records** `VisualEventDef { ContentId Id; ContentId EventKind; ContentId Effect; bool Flash; }` — one per semantic event kind that draws something; `VisualEventMapper` turns each event of the frame into the visual events whose `EventKind` matches (ascending id); `ViewContentValidator` checks `EventKind` is a registered event kind (`content.unknown_reference`); **settings registry** `Registry<SettingDef>` (View-side, loaded from `<game>/content/settings/*.json`): `SettingDef { ContentId Id; bool IsBool; int Min; int Max; int Default; }`, validator rule `setting.default_in_range`; `JuiceSettings { bool HitStop; bool Shake; int ShakeIntensity; int TelegraphIntensity; }` is the typed view of the `juice.*` setting records; `DamageNumberChannels.Classify(in SemanticEvent e, OwnerSlot viewer) -> Channel { Self, Environment, Dot, Teammate }` (08 day-1 item 12; `Teammate` exists now and is empty in solo); per-channel `Enabled` and one global `MaxOnScreen` clutter cap. No event kinds.

- [ ] **Step 1: Failing tests** — `Dot_damage_goes_to_dot_channel`; `Disabled_channel_emits_nothing`; `Cap_drops_oldest_first`; `Setting_default_outside_range_rejected` (`RuleId "setting.default_in_range"`); `Visual_event_with_unknown_event_kind_rejected`; `Replay_hash_identical_across_juice_case_set` — the case set is the 4 combinations of (`HitStop`, `Shake`) × {`Min`, `Max`} of `ShakeIntensity` × {`Min`, `Max`} of `TelegraphIntensity` = 16 cases (render runs headless with a recording sink; Core hash compared).
- [ ] **Step 2–4:** FAIL → implement → PASS. Hit-stop is a render-time freeze of interpolation only; the adapter keeps stepping the sim.
- [ ] **Step 5: Commit** — `"View: damage-number channels and juice settings as data"`

### Task 8a: Persistent-HUD budget and entity anchor slots

08 A7 / 06 R3, §7.2: a persistent-HUD budget plus reserved entity-space anchor slots (status, nameplate, interact prompt).

**Files:**
- Create: `<game>/src/View/HudLayout.cs`, `EntityAnchors.cs`, `EntityVm.cs`, `Content/HudElementDef.cs`; `<game>/content/ui/hud.json` (persistent and transient element lists, per 06 §7.2)
- Modify: `ViewContentValidator.cs` (Task 1a) — add the HUD records and `hud.persistent_budget`
- Test: `<game>/tests/View.Tests/HudTests.cs`

**Interfaces:**
- Consumes: `Snapshot`, status events from Task 5.
- Produces: `HudElementDef { ContentId Id; bool Persistent; }`; View validator rule `hud.persistent_budget`: count of `Persistent` elements ≤ `Rules.GetInt("hud.max_persistent_elements")` (PA-4 placeholder); `EntityVm { EntityId Id; ContentId Type; OwnerSlot Owner; Fix X, Y; int Hp; AnchorSlot Status, Nameplate, InteractPrompt; }` — the per-entity row of the view-model, one per live entity in ascending index in a preallocated array (entity capacity), rebuilt from the `Snapshot` and the frame's events at most once per frame; `AnchorSlot { ContentId Content; bool Filled; }`; `Nameplate` is reserved and empty in solo (06 §7.2 "Reserved, empty in solo MVP"). No event kinds.

- [ ] **Step 1: Failing tests** (budget injected) — `Persistent_elements_over_budget_rejected`; `Persistent_elements_at_budget_accepted`; `Status_renders_in_entity_status_anchor` (a `status.applied` on an enemy fills that entity's `Status` slot, not a side-panel list); `Nameplate_slot_exists_and_is_empty_in_solo`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: persistent-HUD budget and entity anchor slots"`

### Task 9: Input action map, assist data, pause rule

**Files:**
- Create: `<game>/src/Host/ActionMap.cs`, `DeviceState.cs`, `<game>/content/input/default_actions.json` (bindings plus `assist_profile_by_device`: one `assist_profiles` id per `DeviceKind`); `<game>/src/Core/Content/AssistProfileDef.cs`; `<game>/content/input/assist_profiles/*.json` (one record per device kind; `snap_cos_bias` is a rule ID, a PA-4 placeholder per device); adapter binding UI under `<game>/engines/<engine>/`
- Modify: `ContentSet` (M0 Task 4a) — add `Registry<AssistProfileDef> AssistProfiles`; `AttackRunner.cs` (Task 2) — pass the profile's bias to `AimSnap.Resolve`; the host's run-start code and `Replay.Run` (M0 Task 5) — fill `SimConfig.AssistProfileIds` (live: built from `assist_profiles`; replay: `ReplayRecord.AssistProfileIds`), and `ReplayFile.Save` writes the live table into the record
- Test: `<game>/tests/Host.Tests/ActionMapTests.cs`; `<game>/tests/Core.Tests/AssistProfileTests.cs`, `PauseTests.cs`

**Interfaces:**
- Consumes: `InputIntent.AssistProfile` (README), `AimSnap` (Task 2).
- Produces: the **`assist_profiles` registry** — `AssistProfileDef { ContentId Id; string SnapCosBiasRule; }`; `InputIntent.AssistProfile` resolves through `SimConfig.AssistProfileIds`, the replay's own table, never through registry order: index 0 = none (entry `ContentId.None`, bias 0), index n ≥ 1 = `AssistProfiles.Get(AssistProfileIds[n])`; the host builds the table at run start from `assist_profiles` (`ContentId.None`, then every profile id in ascending id), and the replay records it as `ReplayRecord.AssistProfileIds`; an index past the table's length throws at `Step` naming the player slot; `DeviceState` (host-side struct, filled by the adapter each frame; never enters Core) `{ DeviceKind Kind /* KeyboardMouse | Gamepad */; Fix LeftX, LeftY, RightX, RightY; Fix CursorX, CursorY; ulong ButtonsDown; }`; `ActionMap.Translate(in DeviceState s, byte player) -> InputIntent` (actions, not keys; full rebinding persisted as data) sets `AssistProfile` from `s.Kind` through `assist_profile_by_device` (the profile's index in `AssistProfileIds`; 0 when the device maps to none), so the device's assist enters Core only through the intent and is recorded in replays; pause = the host stops calling `Step` — every timer is tick-based, so nothing else changes. No event kinds.

- [ ] **Step 1: Failing tests** — Host.Tests: `Rebound_key_produces_same_intent`; `Mouse_and_stick_produce_same_intent_shape`; `Device_kind_sets_its_assist_profile` (gamepad state → the gamepad profile's index; KB+mouse → its own; an unmapped kind → 0). Core.Tests: `Profile_index_resolves_to_its_bias` (injected bias rules; index 0 → bias 0); `Replay_reproduces_assist_without_device_state` (record live intents with a gamepad profile, replay headless → same hash); `Replay_resolves_profile_by_recorded_id_not_registry_order` (after recording, add a profile record whose id sorts first; the replay resolves the same profiles through its recorded `AssistProfileIds` → same hash); `Pause_for_N_frames_leaves_hash_equal_to_unpaused_run_at_same_tick` (proves 08 day-1 item 14: timers live on the tick).
- [ ] **Step 2–4:** FAIL → implement → PASS. The co-op lockout half of the pause rule is written into `<game>/docs/rules/pause.md` and not built (08 U1).
- [ ] **Step 5: Commit** — `"Input: action map, per-device assist data, tick-based pause"`

### Task 9a: Accessibility checklist and safe defaults

08 U4 / 06 R12, §7.5: a checklist used as a feature-review gate; settings as data with a regression suite (every setting = one simulated input pair); aim-assist defaults documented per device; photosensitivity defaults safe.

**Files:**
- Create: `<game>/docs/rules/accessibility-checklist.md` (rows cited to 06 §7.5; each row names the setting record or test that satisfies it, or "not in this phase"); `<game>/src/View/AccessibilitySettings.cs`; `<game>/content/settings/accessibility.json`
- Test: `<game>/tests/View.Tests/SettingsRegressionTests.cs`

**Interfaces:**
- Produces: `AccessibilitySettings { bool FlashReduction; int DamageNumberScale; }`, the typed view of the `accessibility.*` records in Task 8's settings registry, with `FlashReduction` default `true` (U4 "photosensitivity defaults safe"; 06 §7.5 marks the flash-reduction item [U]); `FlashReduction` suppresses every `VisualEventDef` with `Flash = true` (Task 8); the per-device assist profiles from Task 9 are listed in the checklist doc. No event kinds.

- [ ] **Step 1: Failing tests** — `Every_setting_row_has_a_regression_case` (enumerates Task 8's settings registry — the `juice.*` and `accessibility.*` records — in ascending id; fails when a setting has no simulated off/on pair); one pair per setting asserting its view-model effect, e.g. `Flash_reduction_suppresses_flash_tagged_visuals`; `Default_settings_ship_flash_reduction_on`; `Replay_hash_identical_with_flash_reduction_on_and_off`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Review gate** — the checklist doc is linked from the repo's review template; a feature touching combat readability lists the checklist rows it affects.
- [ ] **Step 6: Commit** — `"View: accessibility checklist, settings regression suite, safe defaults"`

### Task 10: Exit instruments — T-frame, T-def, T1, T4

**Files:**
- Create: `<game>/tests/Core.Tests/AcceptanceTFrame.cs`, `AcceptanceTDef.cs`, `T1SnapSweep.cs` (scripted aim-offset sweep, `[Trait("Category","Instrument")]`, prints the table; a test class, not a new project); `<game>/docs/playtests/M1.md`

- [ ] **Step 1: T-frame** — scripted trace; assert input→`damage.applied` latency equals `1 + WindupTicks` exactly (deterministic part). Measure input→pixel ms in the adapter at the min-spec target; record it. Compare to the `perf.input_to_hit_ms` ceiling (PA-4 placeholder from Task 1) **only once its status is `set`** (owner gap; 02 §8.2 says the ceilings are rulebook candidates).
- [ ] **Step 2: T-def** — same seed+inputs ⇒ identical i-frame windows and outcomes across 2 runs; A/B the cooldown and charges pools on `golden/m1-encounter` and report hits taken and dodges used. Also run the encounter with scripted agents under both `cc.dr_scope` values and record CC ticks granted per target (08 D4 closure input).
- [ ] **Step 3: T1** — sweep `SnapCos` over the values the owner lists, record hit/miss per aim offset per device, write the table to `docs/playtests/M1.md`. This is the data for 08 D3's targeting fork.
- [ ] **Step 4: T4** — 02 §8.2's resource fork: one skill triplet run under the `Cooldown`, `Cost` and `Charges` pool records (Task 3; records only, no code change); record uses per encounter and downtime. This is the data for D3's resource fork (02 §10 item 4).
- [ ] **Step 5: Verify** — `dotnet test <game>/Game.sln` and `--filter Category=Golden` exit 0; `tools/Validate` exit 0; the CI pipeline (Task 0) is green on the M1 head.
- [ ] **Step 6: Commit** — `"Playtest: M1 acceptance instruments and results"`

## Exit

M1 is done when T-frame, T-def, T1 and T4 have recorded results in `docs/playtests/M1.md`, the CI gate is green, and the owner has made D1 from Task 1a's record (08 §3 M1 exit; T-read depends on it). M1 delivers data, not a D3 ruling: the targeting fork closes at T1 and the defense fork at T-def, the resource fork at T4, and the active count at T-purpose (02 §10 items 2–4, 6). T-purpose, T-read and T-build run in M2 Task 8, after content exists (02 §8.2 ordering: architecture-affecting forks first, content-costly tests last).
