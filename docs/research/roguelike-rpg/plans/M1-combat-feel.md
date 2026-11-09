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
- CC: per-target diminishing returns 100→50→25→immune (08 A8). The DR window, the hard-CC cap N and the DR scope have **no values** — PA-4 placeholders `cc.dr_window_ticks`, `cc.hard_cap_ticks`, `cc.dr_scope` ∈ {`party_shared`, `per_player`} (08 D4: the scope "rides the same test (00 T6)"). No test asserts them; tests inject each value.
- Party-slot capacity comes from placeholder rule `party.max_slots` (PA-5, 08 D9 open). Every per-player array is sized from it; solo uses slot 0.
- Event kinds: every kind a task emits is registered in `<game>/content/events/combat.events.json` in that task, and the emitting system lists it in its `static readonly string[] Emits` (README "Event kinds"; M0 Task 5; an unregistered kind fails at sim construction with rule `content.event_registered`). M1 consumes only kinds defined in M0 or M1. `damage.applied` is M0's kind; M1 fills its `B` and never redefines it.
- Scope out: loot depth, a second class, run structure beyond a corridor, anything reading two players (08 §3 M1).
- Gates before starting: M0 engine decision (D10). D8 (pause policy) accepted before Task 9 ships its rule. D1 (camera) is prototyped in Task 1a and decided by the owner before M1 exits (08 §3 M1 exit; T-read depends on it, 02 §9.1).

## Review Focus

- Two damage events on the same tick from different sources apply in a different order between runs → Task 4 test: resolution order is ascending source index, asserted over shuffled request order.
- A status re-applied by the same source stacks instead of refreshing → Task 5 test: one instance per source; strongest-wins across sources; refresh resets duration only.
- A boss telegraph is cancelled by the hit-reaction ladder → Task 6 test: an entity flagged `telegraph_protected` keeps its phase under max hit severity.
- DR scope hard-coded instead of read from `cc.dr_scope` → Task 6 tests run both scope values.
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
- [ ] **Step 2: Prove the validator step bites** — add a fixture-free bad record (duplicate id) on the scratch branch; the pipeline fails at the validate step. Revert.
- [ ] **Step 3: Commit** — `"CI: golden replay, tests and content validation as a gate"`

### Task 1: Extend the content registry and validator with combat record kinds

M0 Task 4a owns `Registry<T>`, `ContentLoader`, `ValidationError`, `RuleSetLoader`, the `Events` registry and `tools/Validate`. This task adds record kinds and checks to them and redefines nothing. JSON parsing uses the `System.Text.Json` reference that M0 Task 4a gates for owner approval; this task adds no dependency.

**Files:**
- Create: `<game>/src/Core/Content/DamageClassDef.cs`, `StatusDef.cs`; `<game>/content/rules/combat.rules.json`; `<game>/content/events/combat.events.json`; `<game>/content/damage_classes/*.json`; `<game>/content/statuses/*.json` (placeholder names from 02 §4 I; 00 T3: 02 owns the vocabulary)
- Modify: `ContentLoader.cs` and `ContentSet` (M0 Task 4a) — add `Registry<DamageClassDef> DamageClasses`, `Registry<StatusDef> Statuses`
- Test: `<game>/tests/Core.Tests/ContentTests.cs` (add cases), fixtures under `tests/Core.Tests/content-fixtures/{good,bad}/`

**Interfaces:**
- Consumes: M0 Task 4a's registry, loader, validator and `RuleSet`.
- Produces: `DamageClassDef { ContentId Id; }`; `StatusDef { ContentId Id; int DurationTicks; int Magnitude; ContentId[] ImmunityTags; ContentId TickDamageClass; int TickEveryTicks; }`; validator rule `content.unknown_reference` for every `ContentId` field of the new kinds; `combat.rules.json` holds this plan's PA-4 placeholders (`cc.dr_window_ticks`, `cc.hard_cap_ticks`, `cc.dr_scope`, `status.slots_per_entity`, `move.player_speed`, `hud.max_persistent_elements`). No event kinds emitted; `combat.events.json` starts empty and later tasks append to it.

- [ ] **Step 1: Failing tests** — `Good_fixture_with_combat_kinds_loads_with_zero_errors`; `Unknown_reference_names_file_and_field` (a status referencing a missing damage class → `Field == "tick_damage_class"`, `RuleId == "content.unknown_reference"`); `Combat_placeholder_rules_are_listed` (every `combat.rules.json` placeholder id appears in `RuleSet.Placeholders`).
- [ ] **Step 2: Run** `dotnet test --filter FullyQualifiedName~ContentTests` — FAIL.
- [ ] **Step 3: Implement** the two record kinds and the reference check in the M0 loader; records sorted by `Id` ordinal at load, as M0 does.
- [ ] **Step 4: Run** tests — PASS; `dotnet run --project <game>/tools/Validate -- <game>/content` — exit 0, placeholder list includes the new rules.
- [ ] **Step 5: Commit** — `"Content: combat record kinds and reference checks"`

### Task 1a: Movement and camera prototype

08 §3 M1 scope: "movement + camera prototype". Camera constants feed D1 (camera angle/zoom/occlusion is the owner's call; 02 §9.1: T-read depends on it).

**Files:**
- Create: `<game>/src/Core/Systems/PlayerMoveSystem.cs`; `<game>/content/camera/*.json` (one record per variant to try); adapter camera rig under `<game>/engines/<engine>/`; `<game>/docs/playtests/M1-camera.md`
- Test: `<game>/tests/Core.Tests/MoveTests.cs`, `<game>/tests/View.Tests/CameraTests.cs`

**Interfaces:**
- Consumes: `InputIntent.MoveX/MoveY`, `EntityStore`, `Rules.GetFix("move.player_speed")` (PA-4 placeholder).
- Produces: `PlayerMoveSystem` (runs at a fixed position in M0's listed system order; reads intents for slots `0 … party.max_slots − 1`); render-side `CameraDef { ContentId Id; ContentId AngleRule; ContentId ZoomRule; ContentId OcclusionMode; }` — values are rule IDs, all PA-4 placeholders. No event kinds.

- [ ] **Step 1: Failing tests** — `Player_moves_speed_times_ticks` (injected speed); `Zero_intent_leaves_position_unchanged`; `Camera_variant_changes_no_core_hash` (same replay under every `CameraDef` → equal hash).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Prototype** — play the M0 room under each camera variant on KB+mouse and gamepad; record per variant: telegraph visibility at screen edge, dodge-distance readability, occlusion cases, in `docs/playtests/M1-camera.md`. This is D1's input; the owner decides.
- [ ] **Step 6: Commit** — `"Movement: player move system and camera variants as data"`

### Task 2: 3-phase attack timelines and aim intent with per-attack snap

**Files:**
- Create: `<game>/src/Core/Combat/AttackDef.cs`, `AttackRunner.cs`, `AimSnap.cs`; `<game>/content/attacks/*.json` (basic + 4 actives for class 1)
- Test: `<game>/tests/Core.Tests/AttackTimelineTests.cs`, `AimSnapTests.cs`

**Interfaces:**
- Consumes: Registry, `Simulation`, `EventRing`.
- Produces: `AttackDef { ContentId Id; int WindupTicks, ActiveTicks, RecoveryTicks; PhaseFlags Windup, Active, Recovery; Fix Range; Fix SnapCos; int CooldownTicks; ContentId ResourcePool; int PoolCost; int BufferTicks; ContentId DamageClass; int BaseDamage; ContentId Telegraph; }` (Task 6 adds `HitSeverity Severity`) (`ResourcePool` = `ContentId.None` → `CooldownTicks` alone; `Telegraph` = `ContentId.None` for player attacks, validated from Task 6a); `PhaseFlags` = `[Flags] { Cancelable=1, Interruptible=2, Invulnerable=4, Armored=8 }`; per-entity `AttackState { ContentId Attack; byte Phase; int TicksLeft; int CooldownLeft; }` column in `EntityStore`; `AimSnap.Resolve(Fix aimX, Fix aimY, Fix fromX, Fix fromY, Fix snapCos, Fix range, EntityStore e, OwnerSlot attacker) -> EntityId` (nearest hostile within range whose direction dot ≥ `snapCos`, ascending index on ties; `EntityId.None` → fire along raw aim). Events emitted (registered in `combat.events.json`): `attack.windup`, `attack.active`, `attack.recovery`.

- [ ] **Step 1: Failing tests** — `Phases_last_exactly_their_ticks` (3/2/4 record → events at ticks 0, 3, 5; idle at 9); `Cooldown_starts_at_recovery_end`; `Snap_picks_target_inside_cone_only` (enemy at dot 0.95 with `SnapCos` 0.9 → picked; at 0.85 → `None`); `Snap_ties_break_by_ascending_index`; `Zero_snap_cos_record_rejected_by_validator` (`RuleId "attack.snap_cos_range"`, valid range (0,1]).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: 3-phase attack timelines and per-attack aim snap"`

### Task 3: Dodge behind a resource-pool record, input buffering

**Files:**
- Create: `<game>/src/Core/Combat/ResourcePool.cs`, `DodgeSystem.cs`, `InputBuffer.cs`; `<game>/content/resource_pools/dodge_cooldown.json`, `dodge_charges.json`
- Test: `<game>/tests/Core.Tests/DodgeTests.cs`, `ResourcePoolTests.cs`

**Interfaces:**
- Produces: `ResourcePoolDef { ContentId Id; PoolKind Kind /* Cooldown | Charges | Cost */; int Max; int RegenTicks; }` (the three kinds are 02 §8.2 T4's fork, so T4 runs on records, not code); `DodgeDef { ContentId Pool; int DurationTicks; int IFrameStart; int IFrameEnd; Fix Distance; }`; `InputBuffer.Push(ushort button, ulong tick)` / `TryConsume(ushort button, ulong nowTick, int bufferTicks)`; events emitted (registered): `dodge.start`, `dodge.iframes_on`, `dodge.iframes_off`.

- [ ] **Step 1: Failing tests** — `Hit_during_iframes_emits_no_damage_event`; `Hit_one_tick_after_iframes_lands`; `Cooldown_variant_blocks_second_dodge_until_regen`; `Charges_variant_allows_two_then_blocks` (same `DodgeSystem`, only the pool record differs — 08 A3 "without schema change"); `Cost_variant_spends_pool_cost_and_blocks_when_short`; `Dodge_pressed_in_recovery_fires_on_first_legal_tick` within `BufferTicks`, dropped after.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: dodge with i-frames behind a resource-pool record"`

### Task 4: Combat system — damage resolver with attribution and modifier hooks

**Files:**
- Create: `<game>/src/Core/Combat/CombatSystem.cs`, `DamageResolver.cs`, `ModifierHook.cs`, `HookRegistry.cs`
- Test: `<game>/tests/Core.Tests/DamageResolverTests.cs`

**Interfaces:**
- Consumes: `AttackDef`, `EntityStore`, `EventRing`, `RngStreams` (`"combat"` stream), M0's `damage.applied` kind.
- Produces: `DamageRequest { EntityId Source; EntityId Target; ContentId Ability; ContentId DamageClass; int Base; }`; `CombatSystem(EntityStore e, EventRing events, HookRegistry hooks, int requestCapacity)` with `void Request(in DamageRequest r)` (fixed-capacity queue) and `void Resolve(ulong tick, Rng combatRng)` (resolves the queue in ascending `Source.Index`, then `Target.Index`); `Simulation` runs `Resolve` at one fixed position in M0 Task 5's listed system order (`AttackRunner` and `StatusSystem` call `Request`); `int DamageResolver.Resolve(in DamageRequest r, Rng combatRng)` — pure over (attacker stats, target stats, status instances, seeded roll); `IModifierHook { int Order; int Apply(in DamageRequest r, int amount, EntityStore e); }` registered by `ContentId`, applied in ascending `Order` then id. Events emitted: `damage.applied` (M0's kind; this task fills `B` = damage class: `SourceOwner` = attacker's `OwnerSlot`, `A` = ability, `B` = damage class — the attribution tuple, 08 day-1 item 3); `died` (new, registered) with the killing event's source.

- [ ] **Step 1: Failing tests**

```csharp
[Fact] public void Damage_event_carries_attribution_tuple()
{
    var (store, events, p, e) = Fixture.PlayerAndDummy();
    var combat = new CombatSystem(store, events, HookRegistry.Empty, requestCapacity: 8);
    combat.Request(new DamageRequest { Source = p, Target = e, Ability = Id("atk.basic"), DamageClass = Id("dmg.physical"), Base = 10 });
    combat.Resolve(tick: 0, RngStreams.Derive(42, "combat"));
    var ev = events.Single("damage.applied");
    Assert.Equal(OwnerSlot.Player(0), ev.SourceOwner);
    Assert.Equal(Id("atk.basic"), ev.A);
    Assert.Equal(Id("dmg.physical"), ev.B);
}
```

Also: `Same_tick_requests_resolve_in_ascending_source_index_regardless_of_request_order`; `Hooks_apply_in_order_then_id`; `Resolver_output_is_pure` (same inputs + same rng state → same amount, rng advanced by a fixed number of draws); `Request_queue_overflow_throws_with_capacity_in_message`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: attributed damage resolution with modifier hooks"`

### Task 5: Status system

**Files:**
- Create: `<game>/src/Core/Combat/StatusSystem.cs` (uses Task 1's `StatusDef` records)
- Test: `<game>/tests/Core.Tests/StatusTests.cs`

**Interfaces:**
- Produces: `StatusSystem.Apply(EntityId target, ContentId status, EntityId source)`; per-entity fixed-capacity status slots (capacity from `Rules.GetInt("status.slots_per_entity")`, PA-4); DoT ticks go through `CombatSystem.Request` with the *applier's* attribution. Events emitted (registered): `status.applied`, `status.expired`, `status.dropped`; DoT damage arrives as `damage.applied`.

- [ ] **Step 1: Failing tests** — `Same_source_reapply_refreshes_not_stacks`; `Two_sources_strongest_wins_for_effect_both_tracked_for_credit`; `Immunity_tag_blocks_apply`; `Dot_damage_credits_original_applier`; `Slot_overflow_drops_weakest_and_emits_status.dropped`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: status system with per-source instances"`

### Task 6: Hit reactions, CC diminishing returns, stagger

**Files:**
- Create: `<game>/src/Core/Combat/HitReaction.cs`, `CcState.cs`, `StaggerState.cs`
- Test: `<game>/tests/Core.Tests/CcTests.cs`

**Interfaces:**
- Produces: `HitSeverity` enum `{ None, Flinch, Stagger, Knockdown }`, added to `AttackDef` as `Severity`; entity flag `TelegraphProtected` (set during authored boss/elite windups); `DrScope { PartyShared = 0, PerPlayer = 1 }` decoded from `Rules.GetInt("cc.dr_scope")` (PA-4 placeholder, 08 D4; validator rule `cc.dr_scope_range` rejects any other value); `CcState.Apply(EntityId target, OwnerSlot sourceOwner, int requestedTicks) -> int grantedTicks` — per target, 1st 100 %, 2nd 50 %, 3rd 25 %, then 0 (immune) inside `Rules.GetInt("cc.dr_window_ticks")`; the DR counter is one per target under `PartyShared` and one per (target, source player slot) under `PerPlayer` (rows sized from `party.max_slots`, PA-5); total hard-CC ticks per window capped at `Rules.GetInt("cc.hard_cap_ticks")` (N — owner gap D4); `StaggerState` meter with `Max` and `DecayPerTick` from the enemy record. Events emitted (registered): `cc.applied` (granted ticks in `Amount`), `stagger.broken`.

- [ ] **Step 1: Failing tests** (tests inject window, cap and scope via a test rules set; no test reads a placeholder) — `Dr_sequence_is_100_50_25_then_immune`; `Dr_resets_after_window`; `Party_shared_scope_shares_counter_across_source_players` (players 0 and 1 alternate on one target → 100, 50, 25, 0); `Per_player_scope_keeps_one_counter_per_source_player` (same trace → 100, 100, 50, 50); `Dr_scope_out_of_range_rejected` (`RuleId "cc.dr_scope_range"`); `Hard_cap_limits_total_ticks`; `Telegraph_protected_keeps_phase_under_knockdown`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: hit reactions, scoped CC diminishing returns, stagger"`

### Task 6a: Telegraph style guide as a validated record

08 A5 / 06 R4: every threat differs by shape + motion + sound, not hue alone; applied from the first enemy (08 §3 M1).

**Files:**
- Create: `<game>/docs/rules/telegraph-style.md` (the rule, cited to 06 R4 and §7.3 item 1, plus the review checklist below); `<game>/src/Core/Content/TelegraphDef.cs`; `<game>/content/telegraphs/*.json`
- Test: `<game>/tests/Core.Tests/TelegraphStyleTests.cs`, fixtures under `content-fixtures/bad/telegraph_*`

**Interfaces:**
- Produces: `TelegraphDef { ContentId Id; ContentId Shape; ContentId Motion; ContentId Sound; ContentId Palette; }`; validator rules `telegraph.redundant_cues` (`Shape`, `Motion` and `Sound` each non-None and resolvable) and `telegraph.distinct_cues` (no two telegraphs used by the same enemy set share the `(Shape, Motion, Sound)` triple — `Palette` is not part of the key, so a hue-only difference fails); every `AttackDef` owned by an enemy has a non-None `Telegraph`. No event kinds.
- Review checklist in the doc: each new enemy attack names its telegraph record; the record passes both rules; a greyscale capture of the windup is attached to the review (hue removed, the attack still reads).

- [ ] **Step 1: Failing tests** — `Telegraph_missing_sound_rejected`; `Two_telegraphs_differing_only_by_palette_rejected` (`RuleId "telegraph.distinct_cues"`); `Two_telegraphs_differing_by_shape_accepted`; `Enemy_attack_without_telegraph_rejected`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: telegraph style guide enforced at load"`

### Task 7: Enemy archetype 1 with authored telegraphs

**Files:**
- Create: `<game>/content/enemies/grunt_melee.json` (uses an `AttackDef` with `Windup` ≥ its travel time per 04 §4.6 rule, and a Task 6a telegraph), `<game>/src/Core/Ai/MeleeBrain.cs`
- Test: `<game>/tests/Core.Tests/EnemyTests.cs`, `golden/m1-encounter.replay.json`

**Interfaces:**
- Consumes: `IPathQuery`, `AttackRunner`, `StaggerState`, `TelegraphDef`.
- Produces: `IBrain { void Think(EntityId self, Simulation sim, Rng ai); }` registered by enemy record's `brain` id (registry, not a switch). No new event kinds (emits Task 2's `attack.*`).

- [ ] **Step 1: Failing tests** — `Windup_ticks_at_least_travel_ticks` (validator rule `enemy.telegraph_covers_travel`); `Brain_uses_ai_tactics_stream_only` (draw count on other streams unchanged); golden: `M1_encounter_replay_hash_stable` (the `ReplayRecord` embeds its `RuleSet` snapshot, so a placeholder edit does not move it).
- [ ] **Step 2–4:** FAIL → implement → PASS; record the golden file.
- [ ] **Step 5: Commit** — `"Enemies: first melee archetype with authored telegraph"`

### Task 8: Render side — damage-number channels, juice as data

**Files:**
- Create: `<game>/src/View/View.csproj` (engine-neutral view-model, references Core), `DamageNumberChannels.cs`, `VisualEventMapper.cs`, `JuiceSettings.cs`; `<game>/engines/<engine>/…` drawing code
- Test: `<game>/tests/View.Tests/DamageNumberTests.cs`, `<game>/tests/Core.Tests/JuiceDeterminismTests.cs`

**Interfaces:**
- Consumes: `SemanticEvent` kinds `damage.applied` (M0/Task 4), `attack.windup` (Task 2), `dodge.iframes_on` (Task 3).
- Produces: `DamageNumberChannels.Classify(in SemanticEvent e, OwnerSlot viewer) -> Channel { Self, Environment, Dot, Teammate }` (08 day-1 item 12; `Teammate` exists now and is empty in solo); per-channel `Enabled` and one global `MaxOnScreen` clutter cap; `JuiceSettings { bool HitStop; bool Shake; int ShakeIntensity; int TelegraphIntensity; }` as a settings record, each int with `Min`/`Max`/`Default` in the record. No event kinds.

- [ ] **Step 1: Failing tests** — `Dot_damage_goes_to_dot_channel`; `Disabled_channel_emits_nothing`; `Cap_drops_oldest_first`; `Replay_hash_identical_across_juice_case_set` — the case set is the 4 combinations of (`HitStop`, `Shake`) × {`Min`, `Max`} of `ShakeIntensity` × {`Min`, `Max`} of `TelegraphIntensity` = 16 cases (render runs headless with a recording sink; Core hash compared).
- [ ] **Step 2–4:** FAIL → implement → PASS. Hit-stop is a render-time freeze of interpolation only; the adapter keeps stepping the sim.
- [ ] **Step 5: Commit** — `"View: damage-number channels and juice settings as data"`

### Task 8a: Persistent-HUD budget and entity anchor slots

08 A7 / 06 R3, §7.2: a persistent-HUD budget plus reserved entity-space anchor slots (status, nameplate, interact prompt).

**Files:**
- Create: `<game>/src/View/HudLayout.cs`, `EntityAnchors.cs`; `<game>/content/ui/hud.json` (persistent and transient element lists, per 06 §7.2)
- Test: `<game>/tests/View.Tests/HudTests.cs`

**Interfaces:**
- Consumes: `Snapshot`, status events from Task 5.
- Produces: `HudElementDef { ContentId Id; bool Persistent; }`; validator rule `hud.persistent_budget`: count of `Persistent` elements ≤ `Rules.GetInt("hud.max_persistent_elements")` (PA-4 placeholder); `EntityVm` carries three fixed anchor slots `Status`, `Nameplate`, `InteractPrompt` (`Nameplate` reserved and empty in solo, 06 §7.2 "Reserved, empty in solo MVP"). No event kinds.

- [ ] **Step 1: Failing tests** (budget injected) — `Persistent_elements_over_budget_rejected`; `Persistent_elements_at_budget_accepted`; `Status_renders_in_entity_status_anchor` (a `status.applied` on an enemy fills that entity's `Status` slot, not a side-panel list); `Nameplate_slot_exists_and_is_empty_in_solo`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"View: persistent-HUD budget and entity anchor slots"`

### Task 9: Input action map, assist data, pause rule

**Files:**
- Create: `<game>/src/Host/ActionMap.cs`, `DeviceState.cs`, `<game>/content/input/default_actions.json`, `<game>/content/input/assist_<device>.json`; adapter binding UI under `<game>/engines/<engine>/`
- Test: `<game>/tests/Core.Tests/ActionMapTests.cs`, `PauseTests.cs`

**Interfaces:**
- Produces: `DeviceState` (host-side struct, filled by the adapter each frame; never enters Core) `{ DeviceKind Kind /* KeyboardMouse | Gamepad */; Fix LeftX, LeftY, RightX, RightY; Fix CursorX, CursorY; ulong ButtonsDown; }`; `ActionMap.Translate(in DeviceState s, byte player) -> InputIntent` (actions, not keys; full rebinding persisted as data); per-device assist values (`snap_cos_bias`) read by `AimSnap`; pause = the host stops calling `Step` — every timer is tick-based, so nothing else changes. No event kinds.

- [ ] **Step 1: Failing tests** — `Rebound_key_produces_same_intent`; `Mouse_and_stick_produce_same_intent_shape`; `Pause_for_N_frames_leaves_hash_equal_to_unpaused_run_at_same_tick` (proves 08 day-1 item 14: timers live on the tick).
- [ ] **Step 2–4:** FAIL → implement → PASS. The co-op lockout half of the pause rule is written into `<game>/docs/rules/pause.md` and not built (08 U1).
- [ ] **Step 5: Commit** — `"Input: action map, per-device assist data, tick-based pause"`

### Task 9a: Accessibility checklist and safe defaults

08 U4 / 06 R12, §7.5: a checklist used as a feature-review gate; settings as data with a regression suite (every setting = one simulated input pair); aim-assist defaults documented per device; photosensitivity defaults safe.

**Files:**
- Create: `<game>/docs/rules/accessibility-checklist.md` (rows cited to 06 §7.5; each row names the setting record or test that satisfies it, or "not in this phase"); `<game>/src/View/AccessibilitySettings.cs`; `<game>/content/settings/accessibility.json`
- Test: `<game>/tests/View.Tests/SettingsRegressionTests.cs`

**Interfaces:**
- Produces: `AccessibilitySettings { bool FlashReduction; int DamageNumberScale; }` with `FlashReduction` default `true` (U4 "photosensitivity defaults safe"; 06 §7.5 marks the flash-reduction item [U]); visual event records carry `bool Flash`, and `FlashReduction` suppresses every flash-tagged visual; the per-device assist defaults from Task 9 are listed in the checklist doc. No event kinds.

- [ ] **Step 1: Failing tests** — `Every_setting_row_has_a_regression_case` (enumerates the juice and accessibility settings registries in ascending id; fails when a setting has no simulated off/on pair); one pair per setting asserting its view-model effect, e.g. `Flash_reduction_suppresses_flash_tagged_visuals`; `Default_settings_ship_flash_reduction_on`; `Replay_hash_identical_with_flash_reduction_on_and_off`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Review gate** — the checklist doc is linked from the repo's review template; a feature touching combat readability lists the checklist rows it affects.
- [ ] **Step 6: Commit** — `"View: accessibility checklist, settings regression suite, safe defaults"`

### Task 10: Exit instruments — T-frame, T-def, T1, T4

**Files:**
- Create: `<game>/tests/Core.Tests/AcceptanceTFrame.cs`, `AcceptanceTDef.cs`; `<game>/tools/T1Snap/` (scripted aim-offset sweep); `<game>/docs/playtests/M1.md`

- [ ] **Step 1: T-frame** — scripted trace; assert input→`damage.applied` latency equals `1 + WindupTicks` exactly (deterministic part). Measure input→pixel ms in the adapter at the min-spec target; record it. Compare to the `perf.input_to_hit_ms` ceiling **only once its status is `set`** (owner gap; 02 §8.2 says the ceilings are rulebook candidates).
- [ ] **Step 2: T-def** — same seed+inputs ⇒ identical i-frame windows and outcomes across 2 runs; A/B the cooldown and charges pools on `golden/m1-encounter` and report hits taken and dodges used. Also run the encounter with scripted agents under both `cc.dr_scope` values and record CC ticks granted per target (08 D4 closure input).
- [ ] **Step 3: T1** — sweep `SnapCos` over the values the owner lists, record hit/miss per aim offset per device, write the table to `docs/playtests/M1.md`. This is the data for 08 D3's targeting fork.
- [ ] **Step 4: T4** — 02 §8.2's resource fork: one skill triplet run under the `Cooldown`, `Cost` and `Charges` pool records (Task 3; records only, no code change); record uses per encounter and downtime. This is the data for D3's resource fork (02 §10 item 4).
- [ ] **Step 5: Verify** — `dotnet test <game>/Game.sln` and `--filter Category=Golden` exit 0; `tools/Validate` exit 0; the CI pipeline (Task 0) is green on the M1 head.
- [ ] **Step 6: Commit** — `"Playtest: M1 acceptance instruments and results"`

## Exit

M1 is done when T-frame, T-def, T1 and T4 have recorded results in `docs/playtests/M1.md`, the CI gate is green, and the owner has made D1 from Task 1a's record (08 §3 M1 exit; T-read depends on it). M1 delivers data, not a D3 ruling: the targeting fork closes at T1 and the defense fork at T-def, the resource fork at T4, and the active count at T-purpose (02 §10 items 2–4, 6). T-purpose, T-read and T-build run in M2 Task 8, after content exists (02 §8.2 ordering: architecture-affecting forks first, content-costly tests last).
