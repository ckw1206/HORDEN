# Implementation plans — M0 to M4

Five plans that turn [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md)
§2 (day-1 list) and §3 (milestone roadmap) into tasks an engineer can execute. Each plan stands
alone and ends in working, tested software.

| Plan | Builds | Exit gate (from 08 §3) | Blocked until |
|---|---|---|---|
| [M0-engine-spike.md](M0-engine-spike.md) | Engine-neutral sim core skeleton + the same one-room slice in Godot and Unity + 150-chaser nav stress | Written engine comparison with measured numbers | Owner authorizes the spike (08 D10) |
| [M1-combat-feel.md](M1-combat-feel.md) | Content registries, attack timelines, dodge, damage + attribution, statuses, CC/stagger state, input map, damage-number channels, juice toggles | T-frame, T-def, T1 snap-window pass (02 §8.2) | M0 engine decision; D1 camera prototyped |
| [M2-build-reward-loop.md](M2-build-reward-loop.md) | Weapons with behavior, 5 slots, rarity/affix model, reward offers, run currencies, smith upgrade, compare view-model, loot-label channel | T-purpose + T-build pass; "Players can explain their build identity." | M1 exit; D7 content seed ratified |
| [M3-dungeon-run.md](M3-dungeon-run.md) | Room templates, concept graph, two-level seeded assembler, pacing anchors, invisible governor, door telegraphs, area-budget spawns, boss, run store, run summary | "Procedural room sequences feel authored rather than arbitrary." | M2 exit; D5 crash rule decided |
| [M4-hybrid-progression.md](M4-hybrid-progression.md) | Bank store + migrations, five-layer persistence, Essence/Tokens, capped L2 upgrades, unlocks, hub services, difficulty T1–T2, economy sim | 3-death playtest: "Failure creates motivation to try again." | M3 exit; D6 L2 budget fraction set |

M5 (co-op spike) and M6 are out of scope here: 08 §3 makes M5 conditional on M1–M4 retention
evidence, and its spec (07 §9.7) is already task-shaped.

## Where the code lives

These plans build the **new game's repository**, not HORDEN. All file paths in the plans are
relative to that repository's root, written `<game>/…`. HORDEN's `AGENTS.md` is the template
for the new project's own operating manual (08 §4 GDD row 12); its rules on determinism (§4),
module boundaries (§3), evidence (§6) and git (§7) apply to every task below.

## Plan assumptions (owner calls to confirm)

The research leaves these open; each plan needs a value to be executable. Each is the smallest
reversible option, used only where a task cannot proceed without it.

| ID | Assumption | Why this one | Reverse it by |
|---|---|---|---|
| PA-1 | The sim core is a C# class library targeting `netstandard2.1`; engine adapters are thin | C# is the one language both M0 spike engines run (07 §6.1 Language row), so one core serves both adapters and survives the D10 choice | Porting the core if the owner makes web distribution a requirement (D11; Godot C# has no web export, 07 §6.1) — decide before M1 starts |
| PA-2 | Headless tests run on .NET 8 with xUnit; banned APIs enforced by `Microsoft.CodeAnalysis.BannedApiAnalyzers` | Standard .NET test + analyzer stack; the analyzer turns the determinism rules into build errors | Swap test runner; the tests themselves are plain assertions |
| PA-3 | Positions and speeds are fixed-point (`Fix`, Q16.16 in an `int`), not `float` | 07 §9.4 guarantees single-process determinism only; fixed-point removes float/transcendental drift from outcomes (AGENTS.md §4) and costs nothing to keep | Replace `Fix` with `float` inside one struct |
| PA-4 | Every tunable number lives in `<game>/content/rules/*.rules.json` as `{ "id", "value", "status": "placeholder" \| "set", "source" }`; code reads it via `RuleSet.GetInt/GetFix(id)` | The research has no values for tick rate, latency ceilings, CC cap N, density constants, run-length band or L2 fraction (08 D4/D5/D6/D12); a placeholder record lets code ship without inventing a binding number | Set `status: "set"` with a source once the owner or a measurement decides |

Placeholder values are never asserted by tests. A test that needs a number injects its own and
names the rule ID it exercises. The validator lists every `placeholder` record at load so none
is mistaken for a decision.

## Shared constraints (every task in every plan)

- Core never references an engine assembly, `System.Random`, `DateTime`, `Stopwatch`,
  `Environment.TickCount`, `Math.Sin/Cos/Tan/Atan2/Sqrt/Pow/Exp/Log` or `Task`/threads. Enforced by
  `<game>/src/Core/BannedSymbols.txt` (M0 Task 1) and the assembly-reference test.
- No iteration over `Dictionary`, `HashSet` or object keys where the result affects state.
  Dense arrays, ascending index. Reviewers check this; there is no analyzer for it.
- Content is referenced by stable string IDs (`ContentId`) in all persisted and replicated data
  (08 day-1 item 5). Never array indices.
- Every entity carries `OwnerSlot` from the first spawn (08 day-1 item 4).
- Semantic events are the only outward vocabulary of the core (08 day-1 item 3). Render, saves,
  replays and the run summary read events or snapshots, never live core objects.
- No allocation on the tick path: pools and preallocated buffers only.
- Commits: one per task, message `<Area>: <what>`, no AI/agent/co-author mentions.

## Shared interfaces (owned by M0; later plans consume them)

Defined in M0 and never redefined. Later plans extend through registries, not edits.

```csharp
namespace Game.Core
{
    public readonly struct Fix { public readonly int Raw; }                    // Q16.16 (PA-3)
    public readonly struct ContentId { public readonly string Value; }         // stable string id
    public readonly struct EntityId { public readonly int Index; public readonly int Generation; }
    public readonly struct OwnerSlot { public readonly byte Kind; public readonly byte Player; } // Player(n) | World | Systems
    public struct InputIntent { public byte Player; public Fix AimX, AimY, MoveX, MoveY; public ushort Buttons; }
    public struct SemanticEvent { public ulong Tick; public ContentId Kind; public EntityId Source; public OwnerSlot SourceOwner; public EntityId Target; public int Amount; public ContentId A; public ContentId B; }
    public sealed class Rng { public uint NextU32(); public int NextInt(int minInclusive, int maxExclusive); }
    public static class RngStreams { public static Rng Derive(ulong runSeed, string streamName); }
    public sealed class Simulation { public ulong Tick { get; } public void Step(ReadOnlySpan<InputIntent> inputs); public EventRing Events { get; } public void WriteSnapshot(Snapshot into); }
    public interface IPathQuery { int FindPath(Fix fromX, Fix fromY, Fix toX, Fix toY, Span<Fix> waypointsXY); }
    public sealed class RuleSet { public Fix GetFix(string id); public int GetInt(string id); public IReadOnlyList<string> Placeholders { get; } }
}
```

`RuleSet` is an instance passed in through `SimConfig.Rules`, never a static, so a test can
inject its own values. In the plans, `Rules.GetInt("…")` means "the sim's `RuleSet`". M0 builds
it from an in-memory table; M1 Task 1 loads it from `content/rules/*.rules.json`.

Test helpers used in the plans' test sketches (`Fixture.*`, `Id("…")`, `sim.Events.Single(kind)`)
live in `<game>/tests/Core.Tests/TestKit.cs` and are written by the first task that uses them.

`SemanticEvent.A`/`B` carry the event's content references; for a damage event `A` is
`sourceAbility` and `B` is `damageClass`, and `SourceOwner` is `sourcePlayer` — the
`(sourcePlayer, sourceAbility, damageClass)` tuple of 08 day-1 item 3.

## Commands (every plan)

| Purpose | Command | Pass |
|---|---|---|
| Build (analyzers on) | `dotnet build <game>/Game.sln -warnaserror` | exit 0 |
| Headless tests | `dotnet test <game>/Game.sln` | exit 0 |
| Determinism gate | `dotnet test <game>/Game.sln --filter Category=Golden` | exit 0 |
| Content validation | `dotnet run --project <game>/tools/Validate -- <game>/content` | exit 0, prints placeholder list |
