# M0 — Engine-Neutral Core Skeleton and Engine Spike Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the deterministic sim core skeleton once, run the same one-room slice in Godot and in Unity, stress both with 150 chasers, and hand the owner a measured engine comparison.

**Architecture:** One C# `netstandard2.1` core library (PA-1) holds the fixed-tick sim, seeded streams, pooled entities with `OwnerSlot`, the input queue, the semantic event ring and the replay hash. Two thin adapters (Godot .NET, Unity) feed input intents in and draw snapshots out. Navigation sits behind `IPathQuery` so each engine's navmesh plugs in without touching the core.

**Tech Stack:** C# / .NET 8 SDK, xUnit, BannedApiAnalyzers (PA-2); Godot 4 .NET build and Unity 6000.x — pin the current stable of each at spike start and record the exact versions in the spike report.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M0 and day-1 items 1–5, 9, 11; [`07-technical-architecture.md`](../07-technical-architecture.md) §9.1–§9.4, §9.8 steps 1–4, §11 items 1–5/8/10, §12 (spike spec), §6.2 (rubric). Conventions: [README.md](README.md).

## Global Constraints

- Owner authorization for the spike (08 D10) exists before Task 1 starts.
- Spike timebox: ~1 week (08 §3 M0, 07 §12). Overrun is reported, not absorbed.
- Scope out: content, art, a third engine, custom TypeScript (08 §3 M0).
- The plan picks no engine; the report states numbers and the rubric re-score, the owner decides (08 D10).
- Nav stress count: 150 chasers (07 §12; 08 E6 names 150–300 as the band).
- Shared constraints and interfaces: [README.md](README.md). PA-1…PA-4 apply.

## Review Focus

- Two runs of the same seed and inputs on the same machine produce different final hashes → Task 5's golden test runs the replay twice in one process and across two process launches.
- A freed entity id is reused while an event still references it → Task 3 test: free, respawn, old `EntityId` resolves to "dead", not to the new entity.
- Adding a new RNG stream shifts draws of an existing stream → Task 2 test: draws of `"spawns"` are identical with and without a `"drops"` stream derived first.
- Frame-rate spikes change sim outcomes (adapter calls `Step` a variable number of times) → Task 6 test: the accumulator yields the same tick count for 1×33 ms and 2×16.5 ms frame sequences.
- An adapter writes core state (e.g. snaps a position after a physics overlap) → Task 7/8 review check: adapters call only `Step`, `WriteSnapshot` and `IPathQuery`; assembly-reference test fails if Core references an engine assembly.

---

### Task 1: Solution skeleton with determinism enforcement

**Files:**
- Create: `<game>/Game.sln`, `<game>/src/Core/Core.csproj` (`netstandard2.1`, `<LangVersion>9.0</LangVersion>`, nullable on, `TreatWarningsAsErrors` true), `<game>/src/Core/BannedSymbols.txt`
- Create: `<game>/tests/Core.Tests/Core.Tests.csproj` (`net8.0`, xUnit), `<game>/tests/Core.Tests/BoundaryTests.cs`

**Interfaces:**
- Produces: the `Game.Core` assembly every later task adds to; the `Category=Golden` trait convention.

- [ ] **Step 1: Write the failing boundary test**

```csharp
[Fact] public void Core_references_no_engine_or_clock_assembly()
{
    var refs = typeof(Game.Core.Fix).Assembly.GetReferencedAssemblies().Select(a => a.Name).ToArray();
    Assert.DoesNotContain(refs, n => n!.StartsWith("GodotSharp") || n.StartsWith("UnityEngine") || n.StartsWith("Unity."));
}
```

- [ ] **Step 2: Run** `dotnet test <game>/Game.sln` — Expected: FAIL (`Game.Core.Fix` does not exist).
- [ ] **Step 3:** Add an empty `public readonly struct Fix { public readonly int Raw; }` in `src/Core/Fix.cs`; add BannedApiAnalyzers to `Core.csproj` with `BannedSymbols.txt` listing: `T:System.Random`, `P:System.DateTime.Now`, `P:System.DateTime.UtcNow`, `T:System.Diagnostics.Stopwatch`, `P:System.Environment.TickCount`, `P:System.Environment.TickCount64`, `M:System.Math.Sin(System.Double)`, `M:System.Math.Cos(System.Double)`, `M:System.Math.Tan(System.Double)`, `M:System.Math.Atan2(System.Double,System.Double)`, `M:System.Math.Sqrt(System.Double)`, `M:System.Math.Pow(System.Double,System.Double)`, `M:System.Math.Exp(System.Double)`, `M:System.Math.Log(System.Double)`, `T:System.Threading.Tasks.Task`, `T:System.Threading.Thread`, and the `MathF` equivalents.
- [ ] **Step 4: Run** `dotnet test <game>/Game.sln` — Expected: PASS.
- [ ] **Step 5: Prove the analyzer bites:** add `var r = new System.Random();` to `Fix.cs`, run `dotnet build <game>/Game.sln -warnaserror` — Expected: FAIL with `RS0030`. Remove the line, rebuild — Expected: exit 0.
- [ ] **Step 6: Commit** — `git commit -m "Core: solution skeleton with banned-API and boundary checks"`

### Task 2: Fixed-point math and named seeded RNG streams

**Files:**
- Create: `<game>/src/Core/Fix.cs` (fill), `<game>/src/Core/Rng.cs`, `<game>/src/Core/RngStreams.cs`
- Test: `<game>/tests/Core.Tests/FixTests.cs`, `<game>/tests/Core.Tests/RngTests.cs`

**Interfaces:**
- Produces: `Fix` with `FromInt(int)`, `FromRatio(int num, int den)`, `+ - * /`, comparison operators, `Fix.Sqrt(Fix)` (integer Newton or bitwise method — no `Math.Sqrt`), `Fix.LengthSq(Fix x, Fix y)`; `Rng.NextU32()`, `Rng.NextInt(min, maxExclusive)` (rejection sampling, no modulo bias), `Rng.NextFix01()`; `RngStreams.Derive(ulong runSeed, string streamName)`.

- [ ] **Step 1: Write failing tests**

```csharp
[Fact] public void Sqrt_of_four_is_two() => Assert.Equal(Fix.FromInt(2), Fix.Sqrt(Fix.FromInt(4)));
[Fact] public void Mul_is_exact_on_halves() => Assert.Equal(Fix.FromRatio(1,4), Fix.FromRatio(1,2) * Fix.FromRatio(1,2));
[Fact] public void Same_seed_same_stream_same_draws()
{
    var a = RngStreams.Derive(42, "spawns"); var b = RngStreams.Derive(42, "spawns");
    for (int i = 0; i < 1000; i++) Assert.Equal(a.NextU32(), b.NextU32());
}
[Fact] public void Deriving_another_stream_first_does_not_shift_draws()
{
    var alone = RngStreams.Derive(42, "spawns").NextU32();
    _ = RngStreams.Derive(42, "drops").NextU32();
    Assert.Equal(alone, RngStreams.Derive(42, "spawns").NextU32());
}
[Fact] public void Different_stream_names_differ() =>
    Assert.NotEqual(RngStreams.Derive(42, "spawns").NextU32(), RngStreams.Derive(42, "drops").NextU32());
[Fact] public void NextInt_stays_in_range_over_10k_draws() { /* assert 0 <= v < 7 for 10_000 draws of NextInt(0,7) */ }
```

- [ ] **Step 2: Run** `dotnet test --filter "FullyQualifiedName~FixTests|FullyQualifiedName~RngTests"` — Expected: FAIL (types missing).
- [ ] **Step 3: Implement.** `Rng` = PCG32 (64-bit state, 32-bit output). `Derive` seeds state from `SplitMix64(runSeed ^ Fnv1a64(streamName))` — a pure function of `(seed, name)`, so stream order never matters (07 §9.4).
- [ ] **Step 4: Run** the same filter — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Core: fixed-point math and named seeded RNG streams"`

### Task 3: Pooled entities with generation ids and OwnerSlot

**Files:**
- Create: `<game>/src/Core/EntityId.cs`, `<game>/src/Core/OwnerSlot.cs`, `<game>/src/Core/EntityStore.cs`, `<game>/src/Core/ContentId.cs`
- Test: `<game>/tests/Core.Tests/EntityStoreTests.cs`

**Interfaces:**
- Consumes: `Fix`.
- Produces: `EntityStore(int capacity)`; `EntityId Spawn(ContentId type, OwnerSlot owner, Fix x, Fix y)`; `bool IsAlive(EntityId)`; `void Despawn(EntityId)`; dense columns `Fix[] PosX, PosY, VelX, VelY; int[] Hp; OwnerSlot[] Owner; ContentId[] Type` indexed by `EntityId.Index`; `int LiveCount`; `OwnerSlot.Player(byte n)`, `OwnerSlot.World`, `OwnerSlot.Systems`.

- [ ] **Step 1: Write failing tests** — `Spawn_assigns_owner_slot_from_first_spawn` (spawned entity's `Owner` equals the argument); `Stale_id_is_dead_after_reuse` (spawn A, despawn A, spawn B reusing the index; `IsAlive(A)` false, `IsAlive(B)` true, `A.Generation != B.Generation`); `Pool_invariant_spawn_all_release_all` (spawn to capacity, despawn all, `LiveCount == 0` and the next `capacity` spawns succeed); `Spawn_beyond_capacity_throws_with_capacity_in_message`.
- [ ] **Step 2: Run** `dotnet test --filter FullyQualifiedName~EntityStoreTests` — Expected: FAIL.
- [ ] **Step 3: Implement** with a free-list stack of indices, generation incremented on despawn, all arrays allocated in the constructor. Despawn fully resets the slot.
- [ ] **Step 4: Run** the same filter — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Core: pooled entity store with generation ids and owner slots"`

### Task 4: Semantic event ring

**Files:**
- Create: `<game>/src/Core/SemanticEvent.cs`, `<game>/src/Core/EventRing.cs`
- Test: `<game>/tests/Core.Tests/EventRingTests.cs`

**Interfaces:**
- Consumes: `EntityId`, `OwnerSlot`, `ContentId`.
- Produces: `EventRing(int capacity)`; `void Emit(in SemanticEvent e)`; `int Count`; `ref readonly SemanticEvent this[int i]` (oldest first within the current tick window); `void BeginTick(ulong tick)` clears the per-tick window; `ulong DroppedCount`.

- [ ] **Step 1: Write failing tests** — events read back in emit order; `BeginTick` empties the window; overflow beyond capacity increments `DroppedCount` and never throws or allocates (assert `GC.GetAllocatedBytesForCurrentThread()` delta is 0 across 10 000 emits after warm-up).
- [ ] **Step 2–4:** run (FAIL) → implement fixed array ring → run (PASS).
- [ ] **Step 5: Commit** — `git commit -m "Core: bounded semantic event ring"`

### Task 5: Simulation step, input queue, state hash and golden replay

**Files:**
- Create: `<game>/src/Core/Simulation.cs`, `<game>/src/Core/Snapshot.cs`, `<game>/src/Core/StateHasher.cs`, `<game>/src/Core/Replay.cs`, `<game>/src/Core/Systems/ChaseSystem.cs`
- Test: `<game>/tests/Core.Tests/GoldenReplayTests.cs` (`[Trait("Category","Golden")]`), `<game>/tests/Core.Tests/golden/m0-room.replay.json`

**Interfaces:**
- Consumes: Tasks 2–4; `IPathQuery`.
- Produces: `RuleSet` (README) built from an in-memory `(string id, int raw, bool placeholder)` table, with `Placeholders` listing every placeholder id; `Simulation(SimConfig config, IPathQuery path)`; `SimConfig { ulong RunSeed; string ContentVersion; string RulesetVersion; int EntityCapacity; int EventCapacity; RuleSet Rules; }`; `void Step(ReadOnlySpan<InputIntent> inputs)` — applies inputs, runs systems in a fixed listed order, emits events, increments `Tick`; `void WriteSnapshot(Snapshot into)` copies positions/hp/owner/type into caller-owned arrays; `ReplayRecord { ulong Seed; string ContentVersion; string RulesetVersion; InputIntent[][] Frames; }`; `static ulong Replay.Run(ReplayRecord r, Func<IPathQuery> path)` returns `StateHasher.Hash(sim)` after the last frame; `StateHasher.Hash` = FNV-1a 64 over live entities in ascending index (id, generation, type, owner, pos, hp) plus `Tick`.
- `ChaseSystem`: each `World`-owned chaser moves toward the nearest `Player`-owned entity by ascending-index scan, speed from `Rules.GetFix("move.chaser_speed")` (PA-4 placeholder), step via `IPathQuery`.

- [ ] **Step 1: Write failing golden tests**

```csharp
[Fact, Trait("Category","Golden")]
public void Same_replay_twice_in_process_gives_same_hash()
{
    var r = ReplayFile.Load("golden/m0-room.replay.json");
    Assert.Equal(Replay.Run(r, () => new StraightLinePath()), Replay.Run(r, () => new StraightLinePath()));
}
[Fact, Trait("Category","Golden")]
public void Replay_matches_recorded_hash() =>
    Assert.Equal(ReplayFile.ExpectedHash("golden/m0-room.replay.json"),
                 Replay.Run(ReplayFile.Load("golden/m0-room.replay.json"), () => new StraightLinePath()));
[Fact] public void Changing_one_input_changes_hash() { /* flip MoveX on frame 10; assert hashes differ */ }
```

`StraightLinePath : IPathQuery` (in the test project) returns the target as the only waypoint.

- [ ] **Step 2: Run** `dotnet test --filter Category=Golden` — Expected: FAIL.
- [ ] **Step 3: Implement**, then record the golden file: 1 player + 10 chasers, 600 ticks of scripted input. Write the expected hash into the file once, by running the recorder, and commit it.
- [ ] **Step 4: Run** `dotnet test --filter Category=Golden` twice in separate `dotnet test` invocations — Expected: PASS both, same hash.
- [ ] **Step 5: Commit** — `git commit -m "Core: fixed-tick step, snapshot, state hash and golden replay gate"`

### Task 6: Fixed-timestep accumulator (adapter-side, engine-neutral)

**Files:**
- Create: `<game>/src/Host/Host.csproj` (`netstandard2.1`, references Core), `<game>/src/Host/TickClock.cs`
- Test: `<game>/tests/Core.Tests/TickClockTests.cs`

**Interfaces:**
- Produces: `TickClock(int tickHz, int maxTicksPerFrame)`; `int Advance(long elapsedMicroseconds)` returns how many `Step` calls to make this frame; `Fix Alpha` for render interpolation (render-only, never fed back). `Host` is where the wall clock is allowed; Core stays clock-free.

- [ ] **Step 1: Failing tests** — `1×33_000µs` and `2×16_500µs` at 60 Hz yield the same total ticks; spiral-of-death guard caps at `maxTicksPerFrame` and carries the remainder.
- [ ] **Step 2–4:** FAIL → implement integer-microsecond accumulator → PASS. Tick rate comes from `Rules.GetInt("sim.tick_hz")`, a PA-4 placeholder the spike measures.
- [ ] **Step 5: Commit** — `git commit -m "Host: fixed-timestep accumulator outside the core"`

### Task 7: Godot adapter — one room, one chaser archetype, 150-chaser stress scene

**Files:**
- Create: `<game>/engines/godot/` project (Godot .NET), `GameNode.cs` (owns `Simulation` + `TickClock`), `SnapshotView.cs` (sprites from `Snapshot`, Y-sort), `GodotNavPath.cs : IPathQuery` (NavigationServer2D query), `InputReader.cs` (actions → `InputIntent`), scenes `room.tscn`, `stress150.tscn`; `<game>/engines/godot/MEASURE.md`

**Interfaces:**
- Consumes: `Simulation`, `Snapshot`, `TickClock`, `IPathQuery`, `InputIntent`.
- Produces: per-frame timing log `frame_ms,sim_ms,path_ms,entities` (CSV) written by a debug-only recorder in the adapter.

- [ ] **Step 1:** Reference `Core` and `Host` assemblies from the Godot project; run `room.tscn` — Expected: player moves with KB+mouse and gamepad; one chaser follows.
- [ ] **Step 2: Adapter purity check** — `grep -rn "sim\.\(Entities\|Store\)" <game>/engines/godot` returns nothing; the adapter calls only `Step`, `WriteSnapshot`, `Events`.
- [ ] **Step 3: Determinism through the adapter** — configure the Godot run with `StraightLinePath`, record 600 ticks of live input to a `ReplayRecord`, log the in-engine final hash, then run `Replay.Run` headless on that record with `StraightLinePath`. Expected: equal hashes (proves the adapter adds nothing to core state).
- [ ] **Step 4: Stress** — run `stress150.tscn` for 60 s on the min-spec machine the owner names (08 D15/D16 inputs; if none named, the dev machine, labelled as such). Record p50/p95/p99 frame time, sim ms, path ms.
- [ ] **Step 5: Commit** — `git commit -m "Spike: Godot adapter, room and 150-chaser stress scene"`

### Task 8: Unity adapter — same room, same stress

**Files:**
- Create: `<game>/engines/unity/` project (Unity 6000.x), `GameBehaviour.cs`, `SnapshotView.cs` (isometric Tilemap Z-as-Y), `UnityNavPath.cs : IPathQuery` (AI Navigation), `InputReader.cs` (Input System actions), scenes `Room.unity`, `Stress150.unity`; `<game>/engines/unity/MEASURE.md`

**Interfaces:** identical to Task 7; Core and Host are consumed as DLLs built by `dotnet build`.

- [ ] **Steps 1–5:** as Task 7 with Unity equivalents. Same input file, same `StraightLinePath` hash check, same 60 s stress protocol, same CSV columns. Commit `"Spike: Unity adapter, room and 150-chaser stress scene"`.

### Task 9: Spike report and engine ask

**Files:**
- Create: `<game>/docs/decisions/engine-spike.md`

- [ ] **Step 1:** Fill the comparison table: engine + exact version; hours to reach Task 7/8 Step 1; p50/p95/p99 frame ms at 150 chasers; path ms; hash check pass/fail; input feel notes (KB+mouse, gamepad) from at least two people; export targets confirmed by an actual export.
- [ ] **Step 2:** Re-score 07 §6.2's rubric with the measured rows, labelled "re-scored consolidation judgment, not measurement" for the non-measured rows (08 §1.6 E8).
- [ ] **Step 3:** State the open inputs the choice depends on: platforms (D11), web distribution (PA-1), team size (D15), budget band (D16). Recommend nothing beyond what the numbers show; the owner decides D10.
- [ ] **Step 4: Verify** — `dotnet test <game>/Game.sln` exit 0; both MEASURE.md files contain the raw CSV paths.
- [ ] **Step 5: Commit** — `git commit -m "Spike: measured engine comparison for the owner decision"`

## Exit

M0 is done when Task 9 is committed and the owner has the report. The losing adapter folder is deleted in the first M1 commit; the core and its tests carry over unchanged.
