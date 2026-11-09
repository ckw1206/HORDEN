# M1 — Combat Feel Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One class with 1 basic attack, 4 actives and a dodge fights one enemy archetype in one compact encounter, with attribution on every damage event, and the T-frame, T-def and T1 tests pass.

**Architecture:** Combat is data plus registries on top of the M0 core: abilities are 3-phase timelines, damage is a pure resolver over modifier hooks, statuses and damage classes are registry records, CC and stagger are core state. The adapter for the engine chosen at M0 (`<engine>`) renders snapshots and visual events derived from semantic events; juice (hit-stop, shake) is render-only data.

**Tech Stack:** M0 stack (PA-1…PA-4) + the engine chosen at D10.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M1, §1.1 A1–A9/A11, §1.5 U1/U4, day-1 items 1–6, 9, 12–14; [`02-combat-character.md`](../02-combat-character.md) §4 C–J, §7 R1–R5/R7/R8/R10, §8.2; [`06-player-experience-ux.md`](../06-player-experience-ux.md) R1/R4/R5/R8/R12. Conventions: [README.md](README.md).

## Global Constraints

- Active set at slice scale: 1 basic + 4 actives + 1 dedicated defensive (08 A2). Review gate: a new button replaces one.
- One universal defense: free dodge with per-dodge cooldown + visible i-frames, behind a generic resource-pool record. No universal parry (08 A3).
- Cooldown-primary resources (08 A4).
- Hit-stop never freezes the seeded tick (08 A5; AGENTS.md §4).
- CC: party-shared per-target diminishing returns 100→50→25→immune; the DR window and the hard-CC cap N have **no values** — PA-4 placeholders `cc.dr_window_ticks`, `cc.hard_cap_ticks` (08 D4). No test asserts them.
- Scope out: loot depth, a second class, run structure beyond a corridor, anything reading two players (08 §3 M1).
- Gates before starting: M0 engine decision (D10); camera angle/zoom prototyped (D1 — T-read depends on it, 02 §9.1). D8 (pause policy) accepted before Task 9 ships its rule.

## Review Focus

- Two damage events on the same tick from different sources apply in a different order between runs → Task 4 test: resolution order is ascending source index, asserted over shuffled emit order.
- A status re-applied by the same source stacks instead of refreshing → Task 5 test: one instance per source; strongest-wins across sources; refresh resets duration only.
- A boss telegraph is cancelled by the hit-reaction ladder → Task 6 test: an entity flagged `telegraph_protected` keeps its phase under max hit severity.
- Dodge pressed during attack recovery is dropped silently → Task 3 test: input buffered N ticks (from the attack record's `buffer_ticks`) fires on the first legal tick.
- Disabling screen shake or hit-stop changes the final replay hash → Task 8 test: hashes equal across every toggle combination.

---

### Task 1: Content registries and load-time validator

**Files:**
- Create: `<game>/src/Core/Content/Registry.cs`, `ContentLoader.cs`, `ValidationError.cs`; `<game>/tools/Validate/` (console app); `<game>/content/rules/core.rules.json`; `<game>/content/damage_classes/*.json`; `<game>/content/statuses/*.json`
- Test: `<game>/tests/Core.Tests/ContentTests.cs`, fixtures under `tests/Core.Tests/content-fixtures/{good,bad}/`

**Interfaces:**
- Produces: `Registry<T> where T : IContentRecord` with `T Get(ContentId)`, `bool TryGet(ContentId, out T)`, `int Count`, `T ByIndex(int)` (ascending-id order, frozen at load); `IContentRecord { ContentId Id; }`; `ValidationError { string File; string Field; string RuleId; string Message; }`; `ContentLoader.Load(string root) -> (ContentSet set, IReadOnlyList<ValidationError> errors)`; `ContentSet.ContentVersion` = hash of all files in sorted path order.

- [ ] **Step 1: Failing tests** — `Good_fixture_loads_with_zero_errors`; `Duplicate_id_reports_both_files_and_rule` (`RuleId == "content.unique_id"`); `Unknown_reference_names_file_and_field` (a status referencing a missing damage class → `Field == "damage_class"`); `Placeholder_rules_are_listed` (loader returns every `status: "placeholder"` id); `Content_version_is_order_independent` (copy fixture with files created in reverse order → same version).
- [ ] **Step 2: Run** `dotnet test --filter FullyQualifiedName~ContentTests` — FAIL.
- [ ] **Step 3: Implement** with `System.Text.Json`; records sorted by `Id` ordinal at load so `ByIndex` is stable. `tools/Validate` prints errors as `file:field [rule] message`, then the placeholder list, exit 1 on any error.
- [ ] **Step 4: Run** tests — PASS; run `dotnet run --project <game>/tools/Validate -- <game>/content` — exit 0.
- [ ] **Step 5: Commit** — `"Content: registries and load-time validator"`

### Task 2: 3-phase attack timelines and aim intent with per-attack snap

**Files:**
- Create: `<game>/src/Core/Combat/AttackDef.cs`, `AttackRunner.cs`, `AimSnap.cs`; `<game>/content/attacks/*.json` (basic + 4 actives for class 1)
- Test: `<game>/tests/Core.Tests/AttackTimelineTests.cs`, `AimSnapTests.cs`

**Interfaces:**
- Consumes: Registry, `Simulation`, `EventRing`.
- Produces: `AttackDef { ContentId Id; int WindupTicks, ActiveTicks, RecoveryTicks; PhaseFlags Windup, Active, Recovery; Fix Range; Fix SnapCos; int CooldownTicks; int BufferTicks; ContentId DamageClass; int BaseDamage; }`; `PhaseFlags` = `[Flags] { Cancelable=1, Interruptible=2, Invulnerable=4, Armored=8 }`; per-entity `AttackState { ContentId Attack; byte Phase; int TicksLeft; int CooldownLeft; }` column in `EntityStore`; `AimSnap.Resolve(Fix aimX, Fix aimY, Fix fromX, Fix fromY, Fix snapCos, Fix range, EntityStore e, OwnerSlot attacker) -> EntityId` (nearest hostile within range whose direction dot ≥ `snapCos`, ascending index on ties; `EntityId.None` → fire along raw aim). Events emitted: `attack.windup`, `attack.active`, `attack.recovery`.

- [ ] **Step 1: Failing tests** — `Phases_last_exactly_their_ticks` (3/2/4 record → events at ticks 0, 3, 5; idle at 9); `Cooldown_starts_at_recovery_end`; `Snap_picks_target_inside_cone_only` (enemy at dot 0.95 with `SnapCos` 0.9 → picked; at 0.85 → `None`); `Snap_ties_break_by_ascending_index`; `Zero_snap_cos_record_rejected_by_validator` (`RuleId "attack.snap_cos_range"`, valid range (0,1]).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: 3-phase attack timelines and per-attack aim snap"`

### Task 3: Dodge behind a resource-pool record, input buffering

**Files:**
- Create: `<game>/src/Core/Combat/ResourcePool.cs`, `DodgeSystem.cs`, `InputBuffer.cs`; `<game>/content/resource_pools/dodge_cooldown.json`, `dodge_charges.json`
- Test: `<game>/tests/Core.Tests/DodgeTests.cs`

**Interfaces:**
- Produces: `ResourcePoolDef { ContentId Id; PoolKind Kind /* Cooldown | Charges */; int Max; int RegenTicks; }`; `DodgeDef { ContentId Pool; int DurationTicks; int IFrameStart; int IFrameEnd; Fix Distance; }`; `InputBuffer.Push(ushort button, ulong tick)` / `TryConsume(ushort button, ulong nowTick, int bufferTicks)`; events `dodge.start`, `dodge.iframes_on`, `dodge.iframes_off`.

- [ ] **Step 1: Failing tests** — `Hit_during_iframes_emits_no_damage_event`; `Hit_one_tick_after_iframes_lands`; `Cooldown_variant_blocks_second_dodge_until_regen`; `Charges_variant_allows_two_then_blocks` (same `DodgeSystem`, only the pool record differs — 08 A3 "without schema change"); `Dodge_pressed_in_recovery_fires_on_first_legal_tick` within `BufferTicks`, dropped after.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: dodge with i-frames behind a resource-pool record"`

### Task 4: Damage resolver with attribution and modifier hooks

**Files:**
- Create: `<game>/src/Core/Combat/DamageResolver.cs`, `ModifierHook.cs`, `HookRegistry.cs`
- Test: `<game>/tests/Core.Tests/DamageResolverTests.cs`

**Interfaces:**
- Consumes: `AttackDef`, `EntityStore`, `RngStreams` (`"combat"` stream).
- Produces: `DamageRequest { EntityId Source; EntityId Target; ContentId Ability; ContentId DamageClass; int Base; }`; `int DamageResolver.Resolve(in DamageRequest r, Rng combatRng)` — pure over (attacker stats, target stats, status instances, seeded roll); `IModifierHook { int Order; int Apply(in DamageRequest r, int amount, EntityStore e); }` registered by `ContentId`, applied in ascending `Order` then id; emits `damage.applied` with `SourceOwner` = attacker's `OwnerSlot`, `A` = ability, `B` = damage class (the attribution tuple, 08 day-1 item 3); `died` with the killing event's source.

- [ ] **Step 1: Failing tests**

```csharp
[Fact] public void Damage_event_carries_attribution_tuple()
{
    var (sim, p, e) = Fixture.PlayerAndDummy();
    sim.Combat.Request(new DamageRequest { Source = p, Target = e, Ability = Id("atk.basic"), DamageClass = Id("dmg.physical"), Base = 10 });
    sim.Step(default);
    var ev = sim.Events.Single("damage.applied");
    Assert.Equal(OwnerSlot.Player(0), ev.SourceOwner);
    Assert.Equal(Id("atk.basic"), ev.A);
    Assert.Equal(Id("dmg.physical"), ev.B);
}
```

Also: `Same_tick_requests_resolve_in_ascending_source_index_regardless_of_request_order`; `Hooks_apply_in_order_then_id`; `Resolver_output_is_pure` (same inputs + same rng state → same amount, rng advanced by a fixed number of draws).
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: attributed damage resolver with modifier hooks"`

### Task 5: Status registry

**Files:**
- Create: `<game>/src/Core/Combat/StatusDef.cs`, `StatusSystem.cs`; `<game>/content/statuses/*.json` (placeholder names from 02 §4 I; 00 T3: 02 owns the vocabulary)
- Test: `<game>/tests/Core.Tests/StatusTests.cs`

**Interfaces:**
- Produces: `StatusDef { ContentId Id; int DurationTicks; int Magnitude; ContentId[] ImmunityTags; ContentId TickDamageClass; int TickEveryTicks; }`; `StatusSystem.Apply(EntityId target, ContentId status, EntityId source)`; per-entity fixed-capacity status slots (capacity from `Rules.GetInt("status.slots_per_entity")`, PA-4); DoT ticks emit `damage.applied` with the *applier's* attribution.

- [ ] **Step 1: Failing tests** — `Same_source_reapply_refreshes_not_stacks`; `Two_sources_strongest_wins_for_effect_both_tracked_for_credit`; `Immunity_tag_blocks_apply`; `Dot_damage_credits_original_applier`; `Slot_overflow_drops_weakest_and_emits_status.dropped`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: status registry with per-source instances"`

### Task 6: Hit reactions, CC diminishing returns, stagger

**Files:**
- Create: `<game>/src/Core/Combat/HitReaction.cs`, `CcState.cs`, `StaggerState.cs`
- Test: `<game>/tests/Core.Tests/CcTests.cs`

**Interfaces:**
- Produces: `HitSeverity` enum `{ None, Flinch, Stagger, Knockdown }` per attack record; entity flag `TelegraphProtected` (set during authored boss/elite windups); `CcState.Apply(EntityId target, int requestedTicks) -> int grantedTicks` — party-shared per target: 1st 100 %, 2nd 50 %, 3rd 25 %, then 0 (immune) inside `Rules.GetInt("cc.dr_window_ticks")`; total hard-CC ticks per window capped at `Rules.GetInt("cc.hard_cap_ticks")` (N — owner gap D4); `StaggerState` meter with `Max` and `DecayPerTick` from the enemy record; events `cc.applied` (granted ticks in `Amount`), `stagger.broken`.

- [ ] **Step 1: Failing tests** (tests inject window and cap via a test rules set; no test reads the placeholder) — `Dr_sequence_is_100_50_25_then_immune`; `Dr_resets_after_window`; `Dr_is_shared_across_sources_on_one_target`; `Hard_cap_limits_total_ticks`; `Telegraph_protected_keeps_phase_under_knockdown`.
- [ ] **Step 2–4:** FAIL → implement → PASS.
- [ ] **Step 5: Commit** — `"Combat: hit reactions, shared CC diminishing returns, stagger"`

### Task 7: Enemy archetype 1 with authored telegraphs

**Files:**
- Create: `<game>/content/enemies/grunt_melee.json` (uses an `AttackDef` with `Windup` ≥ its travel time per 04 §4.6 rule), `<game>/src/Core/Ai/MeleeBrain.cs`
- Test: `<game>/tests/Core.Tests/EnemyTests.cs`, `golden/m1-encounter.replay.json`

**Interfaces:**
- Consumes: `IPathQuery`, `AttackRunner`, `StaggerState`.
- Produces: `IBrain { void Think(EntityId self, Simulation sim, Rng ai); }` registered by enemy record's `brain` id (registry, not a switch).

- [ ] **Step 1: Failing tests** — `Windup_ticks_at_least_travel_ticks` (validator rule `enemy.telegraph_covers_travel`); `Brain_uses_ai_tactics_stream_only` (draw count on other streams unchanged); golden: `M1_encounter_replay_hash_stable`.
- [ ] **Step 2–4:** FAIL → implement → PASS; record the golden file.
- [ ] **Step 5: Commit** — `"Enemies: first melee archetype with authored telegraph"`

### Task 8: Render side — damage-number channels, telegraph style, juice as data

**Files:**
- Create: `<game>/src/View/View.csproj` (engine-neutral view-model, references Core), `DamageNumberChannels.cs`, `VisualEventMapper.cs`, `JuiceSettings.cs`; `<game>/engines/<engine>/…` drawing code
- Test: `<game>/tests/View.Tests/DamageNumberTests.cs`, `<game>/tests/Core.Tests/JuiceDeterminismTests.cs`

**Interfaces:**
- Consumes: `SemanticEvent` (`damage.applied`, `attack.windup`, `dodge.iframes_on`).
- Produces: `DamageNumberChannels.Classify(in SemanticEvent e, OwnerSlot viewer) -> Channel { Self, Environment, Dot, Teammate }` (08 day-1 item 12; `Teammate` exists now and is empty in solo); per-channel `Enabled` and one global `MaxOnScreen` clutter cap; `JuiceSettings { bool HitStop; bool Shake; int ShakeIntensity; int TelegraphIntensity; }` as a settings record.

- [ ] **Step 1: Failing tests** — `Dot_damage_goes_to_dot_channel`; `Disabled_channel_emits_nothing`; `Cap_drops_oldest_first`; `Replay_hash_identical_for_all_16_juice_toggle_combinations` (render runs headless with a recording sink; Core hash compared).
- [ ] **Step 2–4:** FAIL → implement → PASS. Hit-stop is a render-time freeze of interpolation only; the adapter keeps stepping the sim.
- [ ] **Step 5: Commit** — `"View: damage-number channels and juice settings as data"`

### Task 9: Input action map, assist data, pause rule

**Files:**
- Create: `<game>/src/Host/ActionMap.cs`, `<game>/content/input/default_actions.json`, `<game>/content/input/assist_<device>.json`; adapter binding UI under `<game>/engines/<engine>/`
- Test: `<game>/tests/Core.Tests/ActionMapTests.cs`, `PauseTests.cs`

**Interfaces:**
- Produces: `ActionMap.Translate(DeviceState s) -> InputIntent` (actions, not keys; full rebinding persisted as data); per-device assist values (`snap_cos_bias`) read by `AimSnap`; pause = the host stops calling `Step` — every timer is tick-based, so nothing else changes.

- [ ] **Step 1: Failing tests** — `Rebound_key_produces_same_intent`; `Mouse_and_stick_produce_same_intent_shape`; `Pause_for_N_frames_leaves_hash_equal_to_unpaused_run_at_same_tick` (proves 08 day-1 item 14: timers live on the tick).
- [ ] **Step 2–4:** FAIL → implement → PASS. The co-op lockout half of the pause rule is written into `<game>/docs/rules/pause.md` and not built (08 U1).
- [ ] **Step 5: Commit** — `"Input: action map, per-device assist data, tick-based pause"`

### Task 10: Exit instruments — T-frame, T-def, T1

**Files:**
- Create: `<game>/tests/Core.Tests/AcceptanceTFrame.cs`, `AcceptanceTDef.cs`; `<game>/tools/T1Snap/` (scripted aim-offset sweep); `<game>/docs/playtests/M1.md`

- [ ] **Step 1: T-frame** — scripted trace; assert input→`damage.applied` latency equals `1 + WindupTicks` exactly (deterministic part). Measure input→pixel ms in the adapter at the min-spec target; record it. Compare to the `perf.input_to_hit_ms` ceiling **only once its status is `set`** (owner gap; 02 §8.2 says the ceilings are rulebook candidates).
- [ ] **Step 2: T-def** — same seed+inputs ⇒ identical i-frame windows and outcomes across 2 runs; A/B the cooldown and charges pools on `golden/m1-encounter` and report hits taken and dodges used.
- [ ] **Step 3: T1** — sweep `SnapCos` over the values the owner lists, record hit/miss per aim offset per device, write the table to `docs/playtests/M1.md`. The owner closes 08 D3's targeting fork from this table.
- [ ] **Step 4: Verify** — `dotnet test <game>/Game.sln` and `--filter Category=Golden` exit 0; `tools/Validate` exit 0.
- [ ] **Step 5: Commit** — `"Playtest: M1 acceptance instruments and results"`

## Exit

M1 is done when T-frame, T-def and T1 have recorded results in `docs/playtests/M1.md`, the owner has ruled on D3 from them, and T-read/T-build are scheduled for M2 (02's ordering rule: architecture-affecting forks first).
