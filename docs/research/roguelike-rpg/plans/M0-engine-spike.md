# M0 — Engine-Neutral Core Skeleton and Engine Spike Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the deterministic sim core skeleton once, run the same one-room slice in Godot and in Unity, stress both with 150 chasers, and hand the owner a measured engine comparison.

**Architecture:** One C# `netstandard2.1` core library (PA-1, gated by the D11 answer in Task 0) holds the fixed-tick sim, seeded streams, pooled entities with `OwnerSlot`, the input queue, the semantic event ring and the replay hash. Two thin adapters (Godot .NET, Unity) feed input intents in and draw snapshots out. Navigation sits behind `IPathQuery` so each engine's navmesh plugs in without touching the core.

**Tech Stack:** C# / .NET 8 SDK, xUnit, BannedApiAnalyzers (PA-2); Godot 4 .NET build and Unity 6000.x — pin the current stable of each at spike start and record the exact versions in the spike report.

**Spec:** [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md) §3 M0 and day-1 items 1–5, 9, 11; [`07-technical-architecture.md`](../07-technical-architecture.md) §9.1–§9.4, §9.8 steps 1–4, §11 items 1–5/8/10, §12 (spike spec), §6.2 (rubric). Conventions: [README.md](README.md).

## Global Constraints

- Owner authorization for the spike (08 D10) and the owner's platforms answer (08 D11) exist before Task 1 starts (Task 0). PA-1 holds only if that answer does not require web distribution.
- Spike timebox: ~1 week (08 §3 M0, 07 §12). Overrun is reported, not absorbed.
- Scope out: content, art, a third engine, custom TypeScript (08 §3 M0).
- The plan picks no engine; the report states numbers and the rubric re-score, the owner decides (08 D10).
- Nav stress count: 150 chasers (07 §12; 08 E6 names 150–300 as the band).
- Shared constraints and interfaces: [README.md](README.md). PA-1…PA-5 apply.

## Review Focus

- Two runs of the same seed and inputs on the same machine produce different final hashes → Task 5's golden test runs the replay twice in one process and across two process launches.
- A freed entity id is reused while an event still references it → Task 3 test: free, respawn, old `EntityId` resolves to "dead", not to the new entity.
- Adding a new RNG stream shifts draws of an existing stream → Task 2 test: draws of `"spawns"` are identical with and without a `"drops"` stream derived first.
- Frame-rate spikes change sim outcomes (adapter calls `Step` a variable number of times) → Task 6 tests: exact tick counts and remainders for 1×33 ms and 2×16.5 ms, and excess time dropped on overload.
- A golden changes when a placeholder rule file changes → Task 5 `Golden_ignores_rule_file_changes` (the record embeds its `RuleSet` snapshot).
- The tick path allocates → Task 5 `Step_allocates_nothing`.
- An adapter writes core state (e.g. snaps a position after a physics overlap) → Task 7/8 Step 2 adapter check: `tools/Validate --adapter` fails on any `Simulation` member outside the adapter allow-list (defined once, in Task 7 Step 2); assembly-reference test fails if Core references an engine assembly.
- `ContentId` hashing allocates or throws on `None` → Task 2 `Fnv1a64_allocates_nothing`, Task 3 `None_hashes_to_zero_without_throwing`.

---

### Task 0: Platform gate and up-front rubric re-score

**Files:**
- Create: `<game>/docs/decisions/engine-spike.md` (sections: Platforms answer, Up-front re-score; Task 9 fills the rest)

**Interfaces:**
- Produces: the recorded D11 answer that decides whether PA-1 holds; the up-front 07 §6.2 rubric re-score that Task 9 compares against.

- [ ] **Step 1: Ask the owner for D11 (platforms)** and record the answer verbatim with its date of record in the decision file. If it requires web distribution: **stop.** PA-1 does not hold (C# blocks web export, 07 §6.1); return to the owner for a core-language re-plan. Do not start Task 1.
- [ ] **Step 2: Re-score 07 §6.2's rubric up front** (08 §3 M0), before any spike code runs. Label the section heading and every score "re-scored consolidation judgment, not measurement" (08 §1.6 E8). Sum nothing the source does not sum.
- [ ] **Step 3: Verify** — `grep -c "re-scored consolidation judgment, not measurement" <game>/docs/decisions/engine-spike.md` ≥ 1; the Platforms section is non-empty.
- [ ] **Step 4: Commit** — `git commit -m "Spike: platform gate and up-front rubric re-score"`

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
- [ ] **Step 3:** Add an empty `public readonly struct Fix { public readonly int Raw; }` in `src/Core/Fix.cs`. Add BannedApiAnalyzers to `Core.csproj` plus `<ItemGroup><AdditionalFiles Include="BannedSymbols.txt" /></ItemGroup>` (without it the analyzer sees no list and bans nothing). `BannedSymbols.txt` lists:
  - clocks: `T:System.Random`, `P:System.DateTime.Now`, `P:System.DateTime.UtcNow`, `P:System.DateTime.Today`, `P:System.DateTimeOffset.Now`, `P:System.DateTimeOffset.UtcNow`, `T:System.Diagnostics.Stopwatch`, `P:System.Environment.TickCount` (its 64-bit sibling is absent from `netstandard2.1`, so it is not listed);
  - `System.Math`, each `(System.Double)` overload unless shown: `Sin`, `Cos`, `Tan`, `Asin`, `Acos`, `Atan`, `Atan2(System.Double,System.Double)`, `Sinh`, `Cosh`, `Tanh`, `Sqrt`, `Cbrt`, `Pow(System.Double,System.Double)`, `Exp`, `Log`, `Log(System.Double,System.Double)`, `Log10`;
  - `System.MathF`: the same members with `(System.Single)` signatures;
  - concurrency and timers: `T:System.Threading.Tasks.Task`, ``T:System.Threading.Tasks.Task`1``, `T:System.Threading.Tasks.ValueTask`, ``T:System.Threading.Tasks.ValueTask`1``, `T:System.Threading.Thread`, `T:System.Threading.ThreadPool`, `T:System.Threading.Tasks.Parallel`, `T:System.Threading.Timer`;
  - unseeded identity and entropy: `M:System.Guid.NewGuid`, `T:System.Security.Cryptography.RandomNumberGenerator`;
  - hashing: `M:System.String.GetHashCode` (randomized per process on .NET Core; `ContentId` hashing uses FNV-1a 64 over UTF-8, README).
- [ ] **Step 4: Run** `dotnet test <game>/Game.sln` — Expected: PASS.
- [ ] **Step 5: Prove the analyzer bites:** add `var r = new System.Random();` to `Fix.cs`, run `dotnet build <game>/Game.sln -warnaserror` — Expected: FAIL with the banned-API diagnostic (expected ID `RS0030`; verify at Task 1 and record the ID actually printed). Repeat with `"a".GetHashCode()`, `System.Math.Log10(2.0)`, `System.Guid.NewGuid()` and `System.Threading.Tasks.Task.FromResult(1)` (a generic `Task<int>`) — Expected: FAIL each. Remove the lines, rebuild — Expected: exit 0.
- [ ] **Step 6: Commit** — `git commit -m "Core: solution skeleton with banned-API and boundary checks"`

### Task 2: Fixed-point math and named seeded RNG streams

**Files:**
- Create: `<game>/src/Core/Fix.cs` (fill), `<game>/src/Core/Hash.cs`, `<game>/src/Core/Rng.cs`, `<game>/src/Core/RngStreams.cs`
- Test: `<game>/tests/Core.Tests/FixTests.cs`, `<game>/tests/Core.Tests/RngTests.cs`

**Interfaces:**
- Produces: `Fix` with `FromInt(int)`, `FromRatio(int num, int den)` (`Raw = (int)(((long)num << 16) / den)`, truncating toward zero), `+ - * /`, comparison operators, `Fix.Sqrt(Fix)` (integer Newton or bitwise method — no `Math.Sqrt`), `long Fix.LengthSq(Fix x, Fix y)` (exact Q32.32 raw: `(long)x.Raw*x.Raw + (long)y.Raw*y.Raw`; no overflow inside PA-3's coordinate range); `Rng.NextU32()`, `Rng.NextInt(min, maxExclusive)` (precondition `min < maxExclusive`, else `ArgumentOutOfRangeException`; rejection sampling, no modulo bias), `internal static uint Rng.RejectionThreshold(uint range)`, `internal interface IRawSource { uint NextU32(); }` (implemented by `Rng`), `internal static int Rng.DrawInt<TSource>(TSource src, int min, int maxExclusive) where TSource : class, IRawSource` (the body of `NextInt`, which is `DrawInt(this, min, maxExclusive)`), `Rng.NextFix01()`; `RngStreams.Derive(ulong runSeed, string streamName)`; `static ulong Hash.Fnv1a64(string s)` (UTF-8 bytes, encoded by an allocation-free loop; used by `Derive`, `ContentId` and `StateHasher`). `Core.csproj` grants `InternalsVisibleTo("Core.Tests")`.

- [ ] **Step 1: Write failing tests**

```csharp
[Fact] public void Sqrt_of_four_is_two() => Assert.Equal(Fix.FromInt(2), Fix.Sqrt(Fix.FromInt(4)));
[Fact] public void Sqrt_of_nine_is_three() => Assert.Equal(Fix.FromInt(3), Fix.Sqrt(Fix.FromInt(9))); // x/2 gives 4.5
[Fact] public void Sqrt_of_two_is_within_one_raw_ulp() // true value: sqrt(2) * 65536 = 92681.90…
{
    double truth = System.Math.Sqrt(2.0) * 65536.0; // test-side only; Core never calls Math.Sqrt
    Assert.InRange(Fix.Sqrt(Fix.FromInt(2)).Raw - truth, -1.0, 1.0);
}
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
[Fact] public void LengthSq_does_not_overflow_past_181_units() =>
    Assert.Equal(40_000L << 32, Fix.LengthSq(Fix.FromInt(200), Fix.FromInt(0)));
[Fact] public void NextInt_stays_in_range_and_covers_it()
{ /* 10_000 draws of NextInt(0,7) from Derive(42,"test"): assert 0 <= v < 7 for each, and every value 0..6 seen at least once (a stub returning min fails) */ }
[Fact] public void NextInt_is_uniform_by_chi_square()
{ /* 70_000 draws of NextInt(0,7), fixed seed: chi-square over 7 bins < 22.46 (df 6, p = 0.001). Fixed seed → not flaky */ }
[Fact] public void NextInt_rejects_raw_draws_below_the_threshold()
{   // range 7 → threshold 4: raw 3 must be rejected, raw 11 accepted → 0 + 11 % 7 = 4 (without rejection: 3)
    Assert.Equal(4, Rng.DrawInt(new QueueSource(3u, 11u), 0, 7));
}
[Fact] public void NextInt_requires_min_below_max()
{
    var rng = RngStreams.Derive(42, "test");
    Assert.Throws<ArgumentOutOfRangeException>(() => rng.NextInt(5, 5));
    Assert.Throws<ArgumentOutOfRangeException>(() => rng.NextInt(5, 4));
}
[Fact] public void Fnv1a64_matches_the_UTF8_encoding_of_the_string()
{ /* for "weapon.starter", "é", "😀" (a surrogate pair) and "\uD800" (a lone surrogate): Hash.Fnv1a64(s) equals FNV-1a 64 computed in the test over the BCL's Encoding.UTF8 encoding of s (test-side only) */ }
[Fact] public void Fnv1a64_allocates_nothing()
{ /* warm up, then GC.GetAllocatedBytesForCurrentThread() delta over 10_000 Hash.Fnv1a64("enemy.chaser") calls == 0 */ }
[Fact] public void Rejection_threshold_removes_modulo_bias()
{   // threshold = (2^32 - range) mod range = 2^32 mod range; raw draws below it are rejected
    Assert.Equal(4u, Rng.RejectionThreshold(7)); Assert.Equal(1u, Rng.RejectionThreshold(3)); Assert.Equal(0u, Rng.RejectionThreshold(2));
}
[Fact] public void Pcg32_matches_reference_vector()
{ /* PCG32 seeded the reference way with initstate 42, initseq 54: first two outputs 0xa15c02b7, 0x7b47f409 */ }
[Fact] public void Derive_matches_pinned_vector() =>
    Assert.Equal(new uint[] { 3747658160, 2457420305, 285572144 }, Draw3(RngStreams.Derive(42, "spawns")));
```

`QueueSource : IRawSource` (test project) returns its arguments in order. The chi-square test catches gross bias (a stub, a modulo of a narrow source); the threshold test pins the rejection rule, because modulo bias at range 7 (4 in 2³²) is too small for any chi-square to see. `Derive_matches_pinned_vector` was computed from the Step 3 definition by an independent reference implementation that also reproduces the PCG32 reference vector; if the C# disagrees, the C# is wrong.

- [ ] **Step 2: Run** `dotnet test --filter "FullyQualifiedName~FixTests|FullyQualifiedName~RngTests"` — Expected: FAIL (types missing).
- [ ] **Step 3: Implement**, exactly as pinned so two implementers produce identical streams (07 §9.4):
  - `Hash.Fnv1a64(s)`: `h = 0xcbf29ce484222325`; for each UTF-8 byte `b` of `s`: `h = (h ^ b) * 0x100000001b3` (wrapping `ulong`). The bytes are produced inline, one `char` at a time, with no buffer: `c < 0x80` → 1 byte; `c < 0x800` → 2 bytes; a high surrogate followed by a low surrogate → code point `0x10000 + ((hi − 0xD800) << 10) + (lo − 0xDC00)`, 4 bytes, both chars consumed; a lone surrogate → `EF BF BD` (U+FFFD, what the BCL UTF-8 encoder emits by default); any other `char` → 3 bytes. A `null` string throws `ArgumentNullException`.
  - `SplitMix64(ref ulong x)`: `x += 0x9E3779B97F4A7C15; z = x; z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9; z = (z ^ (z >> 27)) * 0x94D049BB133111EB; return z ^ (z >> 31);`
  - `Derive(runSeed, name)`: `x = runSeed ^ Fnv1a64(name)`; `initState = SplitMix64(ref x)`; `initSeq = SplitMix64(ref x)` (second call). PCG32 reference seeding: `state = 0; inc = (initSeq << 1) | 1; Step(); state += initState; Step();`.
  - PCG32 `NextU32`: `old = state; state = old * 6364136223846793005 + inc; xorshifted = (uint)(((old >> 18) ^ old) >> 27); rot = (int)(old >> 59); return (xorshifted >> rot) | (xorshifted << ((-rot) & 31));`
  - `NextInt(min, max)`: throw `ArgumentOutOfRangeException` unless `min < max`; `range = unchecked((uint)(max - min))`; draw `r = NextU32()` until `r >= RejectionThreshold(range)` where `RejectionThreshold(range) = (0u - range) % range`; return `min + (int)(r % range)`.
  - A pure function of `(seed, name)`, so stream order never matters.
- [ ] **Step 4: Run** the same filter — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "Core: fixed-point math and named seeded RNG streams"`

### Task 3: Pooled entities with generation ids and OwnerSlot

**Files:**
- Create: `<game>/src/Core/EntityId.cs`, `<game>/src/Core/OwnerSlot.cs`, `<game>/src/Core/EntityStore.cs`, `<game>/src/Core/ContentId.cs`
- Test: `<game>/tests/Core.Tests/EntityStoreTests.cs`

**Interfaces:**
- Consumes: `Fix`.
- Produces: `EntityStore(int capacity)`; `EntityId Spawn(ContentId type, OwnerSlot owner, Fix x, Fix y)`; `bool IsAlive(EntityId)`; `void Despawn(EntityId)`; dense columns `Fix[] PosX, PosY, VelX, VelY; int[] Hp; OwnerSlot[] Owner; ContentId[] Type` indexed by `EntityId.Index`; `int LiveCount`; `OwnerSlot.Player(byte n)`, `OwnerSlot.World`, `OwnerSlot.Systems`; `ContentId(string value)` (rejects `null`) computes `Hash64 = Hash.Fnv1a64(value)` once, in the constructor; equality is ordinal on `Value`; `GetHashCode` returns `(int)(Hash64 ^ (Hash64 >> 32))` and never hashes the string again (never `string.GetHashCode`, banned in Task 1); `ContentId.None` = `default(ContentId)`: `Value` null, `Hash64` = 0, `GetHashCode` = 0, distinct from `new ContentId("")`; `EntityId.None` = Index −1, Generation 0 (README), for which `IsAlive` returns false.

- [ ] **Step 1: Write failing tests** — `Spawn_assigns_owner_slot_from_first_spawn` (spawned entity's `Owner` equals the argument); `Stale_id_is_dead_after_reuse` (spawn A, despawn A, spawn B reusing the index; `IsAlive(A)` false, `IsAlive(B)` true, `A.Generation != B.Generation`); `Pool_invariant_spawn_all_release_all` (spawn to capacity, despawn all, `LiveCount == 0` and the next `capacity` spawns succeed); `Spawn_beyond_capacity_throws_with_capacity_in_message`; `None_hashes_to_zero_without_throwing` (`ContentId.None.Hash64 == 0`, `GetHashCode() == 0`, `None != new ContentId("")`); `ContentId_hash_is_Fnv1a64_of_value` (`new ContentId("enemy.chaser").Hash64 == Hash.Fnv1a64("enemy.chaser")`); `ContentId_GetHashCode_allocates_nothing` (10 000 calls, allocated-bytes delta 0); `EntityId_None_is_never_alive` (`EntityId.None.Index == -1`, `Generation == 0`, `IsAlive(EntityId.None)` false on an empty store and on a full one).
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
- Produces: `EventRing(int capacity)`; `void Emit(in SemanticEvent e)`; `int Count`; `ref readonly SemanticEvent this[int i]` (oldest first within the current tick window); `void BeginTick(ulong tick)` clears the per-tick window; `ulong DroppedCount`. One `Target` per event: a multi-target hit emits one event per target in ascending `Target.Index`; 07 §9.3's `seed_draws` is covered by the named streams of Task 2 (README).

- [ ] **Step 1: Write failing tests** — events read back in emit order; `BeginTick` empties the window; overflow beyond capacity increments `DroppedCount` and never throws or allocates (assert `GC.GetAllocatedBytesForCurrentThread()` delta is 0 across 10 000 emits after warm-up).
- [ ] **Step 2–4:** run (FAIL) → implement fixed array ring → run (PASS).
- [ ] **Step 5: Commit** — `git commit -m "Core: bounded semantic event ring"`

### Task 4a: Content registry, load-time validator, one class and one weapon (07 §9.8 steps 2–3)

Minimal on purpose: the record kinds the M0 slice needs, nothing more. 07 §9.8 step 3's "one class" is `class.starter`, the player archetype the M0 slice spawns; it carries one weapon, `weapon.starter`. M1 Task 1 extends this registry and validator (new record kinds, new checks) and never redefines it.

**Files:**
- Create: `<game>/src/Core/Content/Registry.cs`, `ContentLoader.cs`, `ValidationError.cs`, `RuleSetLoader.cs`, `WeaponDef.cs` (the minimal record M2 extends), `ClassDef.cs`, `SystemDef.cs`, `EnemyDef.cs` (minimal: `EnemyDef { ContentId Id; int Hp; string SpeedRule; }` — M1 Task 6 Step 0 extends it with brain, attacks and stagger fields); `<game>/tools/Validate/Validate.csproj` (`net8.0` console app; references Core; tools layering, README); `<game>/content/systems.json`; `<game>/content/rules/core.rules.json`; `<game>/content/events/core.events.json`; `<game>/content/classes/class.starter.json`; `<game>/content/weapons/weapon.starter.json`; `<game>/content/enemies/enemy.chaser.json`
- Create: `<game>/tests/Validate.Tests/Validate.Tests.csproj` (`net8.0`, xUnit, references `tools/Validate`), `<game>/tests/Validate.Tests/ValidateCliTests.cs`; add `tools/Validate` and `Validate.Tests` to `Game.sln`
- Test: `<game>/tests/Core.Tests/ContentTests.cs`, fixtures under `tests/Core.Tests/content-fixtures/{good,bad}/`

**Interfaces:**
- Consumes: `ContentId`, `Hash.Fnv1a64`, `RuleSet`.
- Produces: `Registry<T> where T : IContentRecord` with `T Get(ContentId)`, `bool TryGet(ContentId, out T)`, `int Count`, `T ByIndex(int)` (ascending-id ordinal order, frozen at load); `IContentRecord { ContentId Id; }`; `ValidationError { string File; string Field; string RuleId; string Message; }`; `ContentLoader.Load(string root) -> (ContentSet set, IReadOnlyList<ValidationError> errors)`; `ContentSet { Registry<EventKindDef> Events; Registry<SystemDef> Systems; Registry<ClassDef> Classes; Registry<WeaponDef> Weapons; Registry<EnemyDef> Enemies; RuleSet Rules; string ContentVersion; string RulesetVersion; }` (versions = FNV-1a 64 over file bytes in sorted path order); `EventKindDef { ContentId Id; }`; `SystemDef { ContentId Id; int Order; }` (README systems registry; M0 records `sys.player_move` 100, `sys.weapon` 200, `sys.chase` 400; M0 fixes no order for any later plan's system); `ClassDef { ContentId Id; ContentId Weapon; }` (`class.starter` → `weapon.starter`); `WeaponDef { ContentId Id; ContentId Attack; string DamageRule; string RangeRule; string CooldownRule; }` (rule IDs, not values; `weapon.starter`'s `Attack` is `atk.starter`, the id its hit reports — M0 has no attack registry, so the id is carried, not resolved); `RuleSet.GetEnum(string id)` and the JSON → `RuleValue.Raw` mapping (README "Rule value mapping"; a rule record may carry `"enum": [...]`).
- Rules (all PA-4 placeholders, no test asserts their values): `move.player_speed`, `world.half_width`, `world.half_height` (the room is centred on the origin), `move.chaser_speed`, `sim.tick_hz`, `party.max_slots` (PA-5), `weapon.starter.damage`, `weapon.starter.range`, `weapon.starter.cooldown_ticks`.
- Event kinds registered (emitted from Task 5): `entity.spawned`, `entity.despawned`, `damage.applied`. M0 defines `damage.applied` with `A` = the attack's `ContentId` (`atk.starter`) and `B` = `ContentId.None`; M1 fills `B` with its damage class and does not redefine the kind.

- [ ] **Step 1: Failing tests** — `Good_fixture_loads_with_zero_errors`; `Duplicate_id_reports_both_files_and_rule` (`RuleId == "content.unique_id"`); `Unknown_rule_reference_names_file_and_field` (a weapon whose `damage_rule` names a missing rule → `File` ends `weapon.starter.json`, `Field == "damage_rule"`); `Placeholder_rules_are_listed`; `Content_version_is_order_independent`; `Duplicate_system_order_fails_naming_both_ids` (two records with order 200 → `RuleId == "systems.unique_order"`, message contains both ids); `Class_weapon_must_exist` (`class.starter` naming a missing weapon → `Field == "weapon"`, `RuleId == "content.unknown_reference"`); `Fix_rule_must_be_exact_in_Q16_16` (`0.25` loads with `Raw == 16384`; `0.1` fails with `RuleId == "rules.fix_precision"`); `Enum_rule_maps_string_to_list_index` (`"enum": ["a","b","c"]`, value `"c"` → `GetEnum == 2`; value `"d"` fails with `rules.enum_member`); `Getter_on_wrong_kind_throws` (`GetInt` on a `Fix` rule throws naming the rule ID). `ValidateCliTests`: the bad fixture → exit 1 and a `file:field [rule] message` line; the good fixture → exit 0 and the placeholder list. (The "emitted kind is registered" check runs at sim construction; its test is in Task 5.)
- [ ] **Step 2: Run** `dotnet test --filter "FullyQualifiedName~ContentTests|FullyQualifiedName~ValidateCliTests"` — Expected: FAIL.
- [ ] **Step 3: Implement.** JSON parsing needs `System.Text.Json`, a package reference on `netstandard2.1`: adding it is a dependency change, so stop and get owner approval first (AGENTS.md §8). The one request (README "One dependency request") covers Core (`ContentLoader`, `RuleSetLoader`), Host (`ReplayFile`, Task 5) and Persistence (created in M3 Task 7), all `netstandard2.1` (README "Target frameworks"). The `net8.0` projects (`tools/Validate`, the test projects) get it from the shared framework; confirm that at this task. Records sorted by `Id` ordinal at load. `tools/Validate` prints `file:field [rule] message`, then the placeholder list, exit 1 on any error.
- [ ] **Step 4: Run** tests — PASS; `dotnet run --project <game>/tools/Validate -- <game>/content` — exit 0, placeholder list printed.
- [ ] **Step 5: Commit** — `git commit -m "Content: minimal registry, load-time validator and starter weapon"`

### Task 5: Simulation step, input queue, state hash and golden replay

**Files:**
- Create: `<game>/src/Core/Simulation.cs`, `<game>/src/Core/SimFactory.cs`, `<game>/src/Core/Snapshot.cs`, `<game>/src/Core/StateHasher.cs`, `<game>/src/Core/Fnv64.cs`, `<game>/src/Core/IHashContributor.cs`, `<game>/src/Core/RunLoadout.cs`, `<game>/src/Core/Replay.cs`, `<game>/src/Core/Systems/ISimSystem.cs`, `<game>/src/Core/Systems/SystemCatalog.cs`, `<game>/src/Core/Systems/PlayerMoveSystem.cs`, `<game>/src/Core/Systems/ChaseSystem.cs`, `<game>/src/Core/Systems/WeaponSystem.cs`; `<game>/src/Host/Host.csproj` (`netstandard2.1`, references Core), `<game>/src/Host/ReplayFile.cs`, `<game>/src/Host/StraightLinePath.cs`
- Create: `<game>/tests/Host.Tests/Host.Tests.csproj` (`net8.0`, xUnit, references Host and Core), `<game>/tests/Host.Tests/ReplayFileTests.cs`; add Host and Host.Tests to `Game.sln`
- Modify: `<game>/tests/Core.Tests/Core.Tests.csproj` — add `<ProjectReference Include="../../src/Host/Host.csproj" />` (the golden tests load records through `ReplayFile` and use `StraightLinePath`)
- Test: `<game>/tests/Core.Tests/GoldenReplayTests.cs` (`[Trait("Category","Golden")]`), `<game>/tests/Core.Tests/SimulationTests.cs`, `<game>/tests/Core.Tests/golden/m0-room.replay.json`

**Interfaces:**
- Consumes: Tasks 2–4a; `IPathQuery`.
- Produces: `RuleSet.Snapshot()` and `RuleSet.FromSnapshot(RuleValue[])`; `Simulation(SimConfig config, ContentSet content, IPathQuery path)`; `SimConfig { ulong RunSeed; string ContentVersion; string RulesetVersion; int EntityCapacity; int EventCapacity; RuleSet Rules; RunStart Start; ContentId[] AssistProfileIds; }` (README "Run start reaches the sim"); `RunStart` (README) gains `RunLoadout Loadout`: `RunLoadout : IHashContributor` is a sealed Core class with no fields at M0 (M3 and M4 add them; its `Hash` adds nothing at M0); `SimFactory.Create` passes it into the sim as `config.Start.Loadout`, never `null` (an empty `RunLoadout` when the run has none); `SimConfig Simulation.Config`; per-player arrays (input slots, weapon cooldowns) sized from `Rules.GetInt("party.max_slots")` (PA-5), solo = slot 0; `internal void Spawn(in SpawnRecord s)` (internal to Core: used by `SimFactory.Create` for initial spawns and by Core systems at runtime, e.g. M3 encounter waves; never callable by adapters); `static Simulation SimFactory.Create(SimConfig config, ContentSet content, IPathQuery path, ReadOnlySpan<SpawnRecord> spawns)` (constructs, spawns in order; the one way `Replay.Run` and the adapters build a sim, so both build it identically); `ISimSystem { void Run(Simulation sim); }`; `SystemCatalog` = the code-side table from system id to a factory `Func<Simulation, ISimSystem>` (one entry per system: `sys.player_move` → `PlayerMoveSystem`, `sys.weapon` → `WeaponSystem`, `sys.chase` → `ChaseSystem`); the constructor (reached only through `SimFactory.Create`) resolves every `content.Systems` record through it, in ascending `Order`, calling each factory once into a preallocated array, and throws naming the id and rule `systems.registered` for an id with no entry; `T Simulation.Get<T>() where T : ISimSystem` returns that instance, first building it through its factory if its record has a later `Order` and it is not built yet (each factory still runs once; throws naming `T` and `systems.registered` if no record builds a `T`; if building A requests B and B's factory requests A while A is still under construction, throws `InvalidOperationException` naming both ids and rule `systems.construction_cycle`) — the only way one system reaches another, called in a system's constructor and cached; `void Step(ReadOnlySpan<InputIntent> inputs)` — applies inputs, runs that array in order (M0: `sys.player_move` 100, `sys.weapon` 200, then `sys.chase` 400; README systems registry), emits events, increments `Tick`; `void WriteSnapshot(Snapshot into)` copies positions/hp/owner/type into caller-owned arrays; `ReplayRecord` with exactly the README fields (`Seed`, `Start`, `ContentVersion`, `RulesetVersion`, `Rules`, `EntityCapacity`, `EventCapacity`, `Spawns`, `AssistProfileIds`, `Frames`; M0's golden records `Start` = `(ContentId.None, ContentId.None, 0, empty Loadout)`, `AssistProfileIds` = `[ContentId.None]` and `AssistProfile` = 0 in every frame, as no `assist_profiles` registry exists yet — M1 Task 9 creates it); `static ulong Replay.Run(ReplayRecord r, ContentSet content, Func<IPathQuery> path)` builds `RuleSet.FromSnapshot(r.Rules)`, builds a `SimConfig` whose `Start` is `r.Start` and `AssistProfileIds` is `r.AssistProfileIds`, builds the sim with `SimFactory.Create` from `r.Spawns`, steps every frame, returns `StateHasher.Hash(sim)`; `Fnv64` = a running FNV-1a 64 accumulator struct (`ulong Value`, `void Add(ulong v)`, `void Add(int v)`; same constants as `Hash.Fnv1a64`, over the value's little-endian bytes); `IHashContributor { void Hash(ref Fnv64 h); }` — implemented by every system that holds run state outside the entity columns; `StateHasher.Hash` = one `Fnv64` over live entities in ascending index (id, generation, type, owner, pos, hp), then `Tick`, then `Config.Start` (`Biome.Hash64`, `Tier.Hash64`, `AssistLevel`, `Loadout.Hash`: run-start choices are gameplay state), then each built system that implements `IHashContributor`, in ascending system `Order`; M0's `WeaponSystem` implements it (its per-player cooldowns); `ReplayFile.Load(string path) -> ReplayRecord` (`Start` serialized with its `Loadout`), `ReplayFile.Save(string path, ReplayRecord r, ulong expectedHash)`, `ReplayFile.ExpectedHash(string path) -> ulong` (the file's top-level `expectedHash`, hex string); `StraightLinePath : IPathQuery` (Host) returns the target as the only waypoint — the deterministic path query of the golden tests and the adapters' hash check.
- Produces (events): `entity.spawned` (on `Spawn`), `damage.applied` (`WeaponSystem`; `Source` = player entity, `SourceOwner` = its `OwnerSlot`, `Target` = hit chaser, `Amount` = damage, `A` = the weapon's `Attack` (`atk.starter`), `B` = `ContentId.None`; one event per target, ascending `Target.Index`), `entity.despawned` (hp ≤ 0; README: it fires for every removal). Each system declares `static readonly string[] Emits`; the `Simulation` constructor throws, naming the kind and rule `content.event_registered`, if any declared kind is missing from `content.Events`.
- `PlayerMoveSystem` (`sys.player_move`, order 100): each `Player`-owned entity moves by its slot's `MoveX`/`MoveY` × `Rules.GetFix("move.player_speed")` (PA-4 placeholder) per tick, then its position is clamped to [−`world.half_width`, `world.half_width`] × [−`world.half_height`, `world.half_height`] (PA-4 placeholders). Emits nothing. M1 Task 1a extends this system (acceleration, turning, buffering) and re-records the goldens, giving that reason.
- `ChaseSystem` (`sys.chase`): each `World`-owned chaser moves toward the nearest `Player`-owned entity by ascending-index scan comparing `long` `Fix.LengthSq` values (ties → lower index), speed from `Rules.GetFix("move.chaser_speed")` (PA-4 placeholder), step via `IPathQuery`.
- `WeaponSystem` (`sys.weapon`): the player's weapon is its class's (`class.starter` → `weapon.starter`); on button bit 0 with cooldown 0, hits every `World`-owned entity within `weapon.starter.range` of the player, damage `weapon.starter.damage`, cooldown `weapon.starter.cooldown_ticks` (all PA-4 placeholders). M1 retires `sys.weapon` in favour of its attack and combat systems (one `systems.json` record removed, its own records added, at orders M1 chooses) and re-records the M0 golden, giving that reason in the commit.

- [ ] **Step 1: Write failing golden tests**

```csharp
[Fact, Trait("Category","Golden")]
public void Same_replay_twice_in_process_gives_same_hash()
{
    var r = ReplayFile.Load("golden/m0-room.replay.json");
    Assert.Equal(Replay.Run(r, Fixture.Content, () => new StraightLinePath()), Replay.Run(r, Fixture.Content, () => new StraightLinePath()));
}
[Fact, Trait("Category","Golden")]
public void Replay_matches_recorded_hash() =>
    Assert.Equal(ReplayFile.ExpectedHash("golden/m0-room.replay.json"),
                 Replay.Run(ReplayFile.Load("golden/m0-room.replay.json"), Fixture.Content, () => new StraightLinePath()));
[Fact] public void Changing_one_input_changes_hash() { /* flip MoveX on frame 10 (sys.player_move reads it; the player starts at the origin, inside the bounds); assert hashes differ */ }
[Fact] public void Move_intent_moves_player_by_speed_rule()
{ /* injected RuleSet: move.player_speed = 0.25 (Raw 16384), bounds wide; one Step with MoveX = 1 → player PosX advanced by exactly Fix.FromRatio(1,4), PosY unchanged; MoveX = 0 → no change */ }
[Fact] public void Player_move_clamps_to_world_bounds() { /* injected world.half_width = 2, player at x = 2, MoveX = 1 → PosX stays Fix.FromInt(2); same for −x and ±y */ }
[Fact] public void Replay_with_start_choices_reproduces_its_hash()
{ /* record 60 ticks with Start = (None, Id("tier.x"), 1), Save, Load, Replay.Run → equals ExpectedHash, twice */ }
[Fact] public void Changing_only_AssistLevel_changes_hash() { /* same record, AssistLevel 0 vs 1 → hashes differ */ }
[Fact] public void Hash_folds_each_contributor_in_system_order()
{ /* catalog fixture: sys.p1 and sys.p2 implement IHashContributor, each adding a settable value; changing only p1's value changes StateHasher.Hash; swapping the two values changes it (order matters); a system without the interface adds nothing */ }
[Fact] public void Weapon_cooldown_changes_hash() { /* two sims, no chaser in range; fire in one only → entity columns equal, cooldowns differ → hashes differ */ }
[Fact] public void Get_returns_the_one_built_system() { /* sim.Get<WeaponSystem>() twice → same reference; Get of an unregistered system type throws naming systems.registered */ }
[Fact] public void Get_cycle_fails_at_construction()
{ /* catalog fixture: sys.a's factory calls Get<B>, sys.b's factory calls Get<A> → SimFactory.Create throws InvalidOperationException; message contains "sys.a", "sys.b" and "systems.construction_cycle" */ }
[Fact] public void Golden_ignores_rule_file_changes() { /* run with a ContentSet whose move.chaser_speed differs from the record's Rules; hash unchanged */ }
[Fact] public void Step_allocates_nothing()
{ /* build the golden sim, 60 warm-up steps, then GC.GetAllocatedBytesForCurrentThread() delta over 600 Step calls == 0 */ }
[Fact] public void Unregistered_emitted_kind_fails_at_construction()
{ /* ContentSet without damage.applied → Simulation ctor throws; message contains "damage.applied" and "content.event_registered" */ }
[Fact] public void Multi_target_hit_emits_one_event_per_target_ascending() { /* 3 chasers in range → 3 damage.applied, Target.Index ascending, each A == atk.starter */ }
[Fact] public void Unknown_system_id_fails_at_construction()
{ /* ContentSet whose Systems holds sys.missing → Simulation ctor throws; message contains "sys.missing" and "systems.registered" */ }
[Fact] public void Systems_run_in_ascending_order() { /* injected orders swapped (chase before weapon): a chaser that steps into range this tick is hit this tick, not next; assert the tick of the first damage.applied differs from the default order's */ }
```

`ReplayFileTests` (Host.Tests): `Save` then `Load` round-trips every `ReplayRecord` field, including `Start` (with `AssistLevel` and an empty `Loadout`), `AssistProfileIds` and each frame's `AssistProfile`; `ExpectedHash` returns the saved hash.

- [ ] **Step 2: Run** `dotnet test --filter "Category=Golden|FullyQualifiedName~SimulationTests|FullyQualifiedName~ReplayFileTests"` — Expected: FAIL.
- [ ] **Step 3: Implement**, then record the golden file: 1 player (at the origin) + 10 chasers in `Spawns`, the current `RuleSet.Snapshot()` in `Rules`, 600 ticks of scripted input including movement and weapon presses. Write the expected hash into the file once, by running the recorder (`ReplayFile.Save`), and commit it. The golden asserts its own embedded rule values, not the placeholder file (README).
- [ ] **Step 4: Run** `dotnet test --filter Category=Golden` twice in separate `dotnet test` invocations — Expected: PASS both, same hash.
- [ ] **Step 5: Commit** — `git commit -m "Core: fixed-tick step, snapshot, state hash and golden replay gate"`

### Task 6: Fixed-timestep accumulator (adapter-side, engine-neutral)

**Files:**
- Create: `<game>/src/Host/TickClock.cs` (the Host project and Host.Tests exist from Task 5)
- Test: `<game>/tests/Host.Tests/TickClockTests.cs`

**Interfaces:**
- Produces: `TickClock(int tickHz, int maxTicksPerFrame)`; `int Advance(long elapsedMicroseconds)` returns how many `Step` calls to make this frame; `long RemainderScaled` (carried time in µs × `tickHz`; one tick = 1 000 000); `ulong DroppedTicks`; `Fix Alpha` = `Fix.FromRatio((int)RemainderScaled, 1_000_000)` (fractional, never integer division; `RemainderScaled` < 1 000 000 fits `int`) for render interpolation (render-only, never fed back). `Host` is where the wall clock is allowed; Core stays clock-free.
- Accumulator: `acc += elapsedµs × tickHz`; `ticks = acc / 1 000 000`; `acc %= 1 000 000`. If `ticks > maxTicksPerFrame`, return `maxTicksPerFrame` and add the excess to `DroppedTicks` — excess time is dropped, so the carried remainder is always below one tick.

- [ ] **Step 1: Failing tests** (the tests inject 60 Hz and name `sim.tick_hz`; no test asserts the placeholder):
  - `One_33ms_frame_is_exactly_one_tick`: `Advance(33_000)` == 1; `RemainderScaled` == 980 000 (33 000 × 60 = 1 980 000; minus one tick = 980 000, i.e. 16 333⅓ µs carried). A stub returning 0 fails.
  - `Two_16_5ms_frames_match_one_33ms_frame`: `Advance(16_500)` == 0 (990 000 < 1 000 000), then `Advance(16_500)` == 1; `RemainderScaled` == 980 000.
  - `Overload_drops_excess_time`: `maxTicksPerFrame` = 4; `Advance(1_010_000)` (60 600 000 scaled = 60 ticks + 600 000) == 4; `DroppedTicks` == 56; `RemainderScaled` == 600 000; then `Advance(0)` == 0.
  - `Alpha_is_the_fraction_of_a_tick_carried`: `tickHz` = 50; `Advance(10_000)` == 0, `RemainderScaled` == 500 000, `Alpha == Fix.FromRatio(1, 2)` exactly (raw 32 768; integer division gives 0).
- [ ] **Step 2–4:** FAIL → implement the integer accumulator above → PASS. The runtime tick rate comes from `Rules.GetInt("sim.tick_hz")`, a PA-4 placeholder the spike measures.
- [ ] **Step 5: Commit** — `git commit -m "Host: fixed-timestep accumulator outside the core"`

### Task 7: Godot adapter — one room, one chaser archetype, 150-chaser stress scene

**Files:**
- Create: `<game>/engines/godot/` project (Godot .NET), `GameNode.cs` (owns `Simulation` + `TickClock`), `SnapshotView.cs` (sprites from `Snapshot`, Y-sort), `GodotNavPath.cs : IPathQuery` (NavigationServer2D query), `InputReader.cs` (actions → `InputIntent`), scenes `room.tscn`, `stress150.tscn`; `<game>/engines/godot/MEASURE.md`

**Interfaces:**
- Consumes: `Simulation`, `Snapshot`, `TickClock`, `IPathQuery`, `InputIntent`.
- Produces: per-frame timing log `frame_ms,sim_ms,path_ms,entities` (CSV) written by a debug-only recorder in the adapter.

- [ ] **Step 1:** Reference `Core` and `Host` assemblies from the Godot project; build the sim with `SimFactory.Create`; run `room.tscn` — Expected: player moves with KB+mouse and gamepad; one chaser follows.
- [ ] **Step 2: Adapter purity check.** The **adapter allow-list** (the one list; Review Focus cites it): of `Game.Core.Simulation`'s members, an adapter assembly may reference only its constructor, `Step`, `WriteSnapshot`, `Events` (`get_Events`), `SaveState` and `LoadState` (M3 Task 7 adds `SaveState`/`LoadState`; the host calls them at room boundaries); it may implement `IPathQuery` (`FindPath`). Add to `tools/Validate` an `--adapter <dll>` mode (`AdapterCheck.cs`) that reads the assembly's member references with `System.Reflection.Metadata` and exits 1, printing each one, for any `Game.Core.Simulation` member outside the list. `System.Reflection.Metadata` must come from the `net8.0` shared framework; confirm that first, and if it needs a package, stop and ask (AGENTS.md §8). Tests in `Validate.Tests/AdapterCheckTests.cs`, both directions: the built `Core.Tests.dll` (it calls `Simulation.Spawn`) → a violation naming `Spawn`; a fixture library `tests/Validate.Tests/fixtures/PureAdapter/` (a test input, not a product project) that calls only allow-listed members and implements `IPathQuery` → none. Then run `dotnet run --project <game>/tools/Validate -- --adapter <the Godot adapter's built .dll>` — Expected: exit 0. Bite check: add a read of `sim.Tick` to `GameNode.cs`, rebuild, rerun — Expected: exit 1 naming `get_Tick`; remove it.
- [ ] **Step 3: Determinism through the adapter** — configure the Godot run with `StraightLinePath` (Host), record 600 ticks of live input to a `ReplayRecord`, log the in-engine final hash, then run `Replay.Run` headless on that record with `StraightLinePath`. Expected: equal hashes (proves the adapter adds nothing to core state).
- [ ] **Step 4: Stress** — run `stress150.tscn` for 60 s on the min-spec machine the owner names (08 D15/D16 inputs; if none named, the dev machine, labelled as such). Record p50/p95/p99 frame time, sim ms, path ms.
- [ ] **Step 5: Commit** — `git commit -m "Spike: Godot adapter, room and 150-chaser stress scene"`

### Task 8: Unity adapter — same room, same stress

**Files:**
- Create: `<game>/engines/unity/` project (Unity 6000.x), `GameBehaviour.cs`, `SnapshotView.cs` (isometric Tilemap Z-as-Y), `UnityNavPath.cs : IPathQuery` (AI Navigation), `InputReader.cs` (Input System actions), scenes `Room.unity`, `Stress150.unity`; `<game>/engines/unity/MEASURE.md`

**Interfaces:** identical to Task 7; Core and Host are consumed as DLLs built by `dotnet build`.

- [ ] **Step 0: Verify at spike start (do not assume):** Unity AI Navigation bakes a 3D NavMesh; check, on the pinned Unity version, whether it can bake a navmesh usable for a 2D isometric Tilemap room (e.g. a baked surface the `IPathQuery` adapter can query in the room's XY plane). Record the finding and its source (docs URL or a test scene) in `MEASURE.md`. If it cannot, record what `UnityNavPath` uses instead (e.g. a third-party 2D navmesh package — a dependency, so stop and ask, AGENTS.md §8 — or an engine-portable grid A* in the adapter), and label the Unity path-ms rows with that choice.
- [ ] **Steps 1–5:** as Task 7 with Unity equivalents. Same input file, same `StraightLinePath` hash check, same 60 s stress protocol, same CSV columns. Commit `"Spike: Unity adapter, room and 150-chaser stress scene"`.

### Task 9: Spike report and engine ask

**Files:**
- Modify: `<game>/docs/decisions/engine-spike.md` (created in Task 0)

- [ ] **Step 1:** Fill the comparison table: engine + exact version; hours to reach Task 7/8 Step 1; p50/p95/p99 frame ms at 150 chasers; path ms; hash check pass/fail; input feel notes (KB+mouse, gamepad) from at least two people; export targets confirmed by an actual export.
- [ ] **Step 2:** Next to Task 0's up-front re-score, add the measured rows; rows not measured keep the label "re-scored consolidation judgment, not measurement" (08 §1.6 E8). Do not overwrite the up-front scores.
- [ ] **Step 3:** State the open inputs the choice depends on: platforms (D11, answered at Task 0; PA-1), team size (D15), budget band (D16). Recommend nothing beyond what the numbers show; the owner decides D10.
- [ ] **Step 4: Verify** — `dotnet test <game>/Game.sln` exit 0; both MEASURE.md files contain the raw CSV paths.
- [ ] **Step 5: Commit** — `git commit -m "Spike: measured engine comparison for the owner decision"`

## Exit

M0 is done when Task 9 is committed and the owner has the report. The losing adapter folder is deleted in the first M1 commit; the core and its tests carry over unchanged, except that M1's retirement of `sys.weapon` re-records the golden (Task 5).
