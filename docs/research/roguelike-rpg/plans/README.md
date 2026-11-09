# Implementation plans — M0 to M4

Five plans that turn [`08-consolidated-recommendations.md`](../08-consolidated-recommendations.md)
§2 (day-1 list) and §3 (milestone roadmap) into tasks an engineer can execute. Each plan stands
alone and ends in working, tested software.

| Plan | Builds | Exit gate (from 08 §3) | Blocked until |
|---|---|---|---|
| [M0-engine-spike.md](M0-engine-spike.md) | Engine-neutral sim core skeleton + the same one-room slice in Godot and Unity + 150-chaser nav stress | Written engine comparison with measured numbers | Owner authorizes the spike (08 D10); owner answers platforms (08 D11) — the PA-1 gate |
| [M1-combat-feel.md](M1-combat-feel.md) | Content registries (extends M0's), attack timelines, dodge, damage + attribution, statuses, CC/stagger state, input map, damage-number channels, juice toggles | T-frame, T-def, T1 snap-window pass and T4 resource-fork data recorded (02 §8.2); CI gate green | M0 engine decision (D10); the owner names the CI host before Task 0; D8 (pause policy) accepted before Task 9 ships its rule. M1 Task 1a builds the camera prototype that feeds D1; T-read waits for D1, which the owner decides before M1 exits |
| [M2-build-reward-loop.md](M2-build-reward-loop.md) | Weapons with behavior, 5 slots (4 persistent gear slots kept in the bank + 1 run-relic slot reset each run; 03 R2), rarity/affix model, reward offers, run currencies, upgrade service with preview (the hub smith that spends a persistent currency is M4's; there is no in-run smith), compare view-model, loot-label channel | T-purpose + T-build pass; T-read has a recorded result; the modifier count check runs with `modifiers.ratified` set; "Players can explain their build identity." | M1 exit; D7 content seed ratified. One owner gate, ruled before M2 exits: the loud tier at MVP (only Task 1 Step 6 waits on it) |
| [M3-dungeon-run.md](M3-dungeon-run.md) | Room templates, concept graph, two-level seeded assembler, pacing anchors, invisible governor, door telegraphs, area-budget spawns, boss, run store, run summary | "Procedural room sequences feel authored rather than arbitrary." | M2 exit. The crash rule (08 D5) is not a start gate: M3 Task 7 builds both policies behind rules flag `run.crash_policy`, and the owner sets the flag value before M3 exits. The owner fixes the pacing mix (D5) before Task 2's record is `set` |
| [M4-hybrid-progression.md](M4-hybrid-progression.md) | Bank store + migrations, five-layer persistence, Essence/Tokens, capped L2 upgrades, unlocks, hub services, difficulty T1–T2, economy sim | 3-death playtest: "Failure creates motivation to try again." | M3 exit; D6 currency count confirmed (before Task 4). The D6 L2 budget fraction gates the M4 **exit**: M4 Task 8's bot sweep produces it |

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
| PA-1 | **Gate, not a default.** Platforms (08 D11) are decided before M0 Task 1, because the platform decision gates the language question, not the reverse (07 §12). If the owner's D11 answer does not require web distribution, the sim core is a C# class library targeting `netstandard2.1` with thin engine adapters. If it does, the plans stop and the core language is re-planned | C# is the one language both M0 spike engines run (07 §6.1 Language row), so one core serves both adapters and survives the D10 choice — but C# blocks web export (07 §6.1, 08 D11) | Not reversible inside these plans: a later web requirement means re-planning and porting the core. That is why D11 is asked first (M0 Task 0) |
| PA-2 | Headless tests run on .NET 8 with xUnit; banned APIs enforced by `Microsoft.CodeAnalysis.BannedApiAnalyzers` | Standard .NET test + analyzer stack; the analyzer turns the determinism rules into build errors | Swap test runner; the tests themselves are plain assertions |
| PA-3 | Positions and speeds are fixed-point (`Fix`, Q16.16 in an `int`), not `float` | 07 §9.4 guarantees single-process determinism only; fixed-point removes float/transcendental drift from outcomes (AGENTS.md §4). 1 world unit = `Fix.FromInt(1)` = one floor-tile edge; the render side maps units to pixels. Positions are valid in [−16 384, 16 384) units, so any coordinate difference is below 2¹⁵ units and `Fix.LengthSq` (Q32.32 raw in a `long`) cannot overflow — a format limit derived from Q16.16, not a gameplay number | Replace `Fix` with `float` inside one struct; goldens are re-recorded |
| PA-4 | Every tunable number lives in `<game>/content/rules/*.rules.json` as `{ "id", "value", "status": "placeholder" \| "set", "source" }`; code reads it via `RuleSet.GetInt/GetFix/GetEnum(id)`; the JSON → `RuleValue.Raw` mapping is below | The research has no values for tick rate, latency ceilings, CC cap N, density constants, run-length band or L2 fraction (08 D4/D5/D6/D12); a placeholder record lets code ship without inventing a binding number | Set `status: "set"` with a source once the owner or a measurement decides |
| PA-5 | Party-slot capacity comes from placeholder rule `party.max_slots` (08 D9 is open). Every array indexed by player slot (`OwnerSlot.Player`, `InputIntent.Player`) is sized from it at sim construction; solo play uses slot 0 | Co-op scope is open (08 D9); sizing from one rule keeps solo and co-op on one code path without inventing a player count | Set the rule once D9 closes; no code change |

Placeholder values are never asserted by tests. A test that needs a number injects its own and
names the rule ID it exercises. The validator lists every `placeholder` record at load so none
is mistaken for a decision. Golden replays do not break this rule: a `ReplayRecord` embeds the
`RuleSet` value snapshot it was recorded with, so a golden asserts its own embedded values and
does not change when a placeholder file changes.

**Rule value mapping** (`RuleSetLoader`, M0 Task 4a). A rule's JSON `value` sets `RuleValue.Raw`
and `RuleValue.Kind`:

- JSON integer → `Kind = Int`, `Raw` as is (must fit `int`); read with `GetInt`.
- JSON decimal → `Kind = Fix`, `Raw` = the value in Q16.16 (PA-3); read with `GetFix`. The value
  must be exact at Q16.16 precision (value × 2¹⁶ is an integer, e.g. `0.25`, not `0.1`); any other
  decimal is a load error naming the file, the field and rule `rules.fix_precision`.
- JSON string → `Kind = Enum`, `Raw` = the string's index in the record's own `"enum": [...]` list;
  read with `GetEnum(id)`. A string not in the list is a load error (rule `rules.enum_member`).

A getter called on a rule of another kind throws, naming the rule ID and both kinds.

## Shared constraints (every task in every plan)

- Core never references an engine assembly, `System.Random`, `DateTime`/`DateTimeOffset` clocks,
  `Stopwatch`, `Environment.TickCount`, `System.Threading.Timer`, transcendental `Math`/`MathF`
  members, `string.GetHashCode`, `Guid.NewGuid`, `RandomNumberGenerator`, or `Task`/`Task<T>`/
  `ValueTask`/`ValueTask<T>`/`Thread`/`ThreadPool`/`Parallel`. The full list is M0 Task 1 Step 3,
  enforced by `<game>/src/Core/BannedSymbols.txt` and the assembly-reference test.
- `string.GetHashCode` is randomized per process on .NET Core, so any hash of a `ContentId` (or
  any string that reaches state, a hash or a stream seed) is FNV-1a 64 over its UTF-8 bytes,
  encoded by an allocation-free loop (M0 Task 2). `ContentId` computes it once, in its
  constructor; `ContentId.None` hashes to 0.
- No iteration over `Dictionary`, `HashSet` or object keys where the result affects state.
  Dense arrays, ascending index. Reviewers check this; there is no analyzer for it.
- Content is referenced by stable string IDs (`ContentId`) in all persisted and replicated data
  (08 day-1 item 5). Never array indices.
- Every entity carries `OwnerSlot` from the first spawn (08 day-1 item 4).
- Semantic events are the only outward vocabulary of the core (08 day-1 item 3). Render, saves,
  replays and the run summary read events or snapshots, never live core objects.
- **Event kinds.** Every plan names the event kinds it emits in each task's **Produces** line. A
  plan may consume only event kinds that it or an earlier plan defines. Event kinds are
  `ContentId`s registered in the validated `Events` registry (`<game>/content/events/*.json`,
  created in M0 Task 4a). Each system declares the kinds it emits, and a declared kind missing
  from the registry fails at sim construction (rule `content.event_registered`), never mid-play.
- No allocation on the tick path: pools and preallocated buffers only.
- **Systems registry.** `<game>/content/systems.json` holds `{ id, order }` records, loaded into
  `ContentSet.Systems`; each id maps to an `ISimSystem` registered in code, and `Simulation.Step`
  runs them in ascending `order` (a duplicate order fails load, rule `systems.unique_order`).
  `SystemCatalog` maps each id to a factory `Func<Simulation, ISimSystem>`; each factory runs once,
  at `SimFactory.Create`. Systems reach each other only through `sim.Get<T>() where T : ISimSystem`,
  resolved once at construction and cached, and take no constructor argument but `Simulation`. Order
  bands: 100–199 input/movement, 200–299 attacks/combat, 300–399 status/CC, 400–499 AI/chase,
  500–599 rewards/economy, 600–699 run flow. A plan adds a system as one record plus one code
  registration, never by editing `Step`.
- **Layering of tools.** `tools/Validate` is the top layer and may reference Core, View, Host and
  Persistence. View records are validated by View's own validator, which `tools/Validate` calls;
  Core never validates View records.
- **Rule-ID fields.** Every record or config field that names a `RuleSet` rule is a `string` whose
  name ends in `Rule` (e.g. `WeaponDef.DamageRule`, `EnemyDef.SpeedRule`); it holds the rule ID,
  never the value. Such a field may be empty only where its record's kind says the amount comes
  from elsewhere. Validator rule `rules.empty_allowed_only_for_milestone_faucet` covers the one
  current case: the Tokens faucet (`Kind = Milestone`), whose amounts come from
  `MilestoneDef.TokenAward`; an empty `…Rule` field anywhere else is a load error.
- **One dependency request.** The only dependency these plans request is `System.Text.Json`, asked
  once in M0 Task 4a for Core, Host and Persistence (all `netstandard2.1`; Persistence is created
  in M3 Task 7). Any other package is a stop-and-ask (AGENTS.md §8).
- **Target frameworks.** Core, Host and Persistence target `netstandard2.1`, so whichever engine
  D10 picks (Unity included) can load all three; their test projects and `tools/Validate` target
  `net8.0`.
- **Every project has its test project.** A task that creates a project also creates its test
  project and adds both to `Game.sln`.
- Commits: one per task, message `<Area>: <what>`, no AI/agent/co-author mentions.

## Shared interfaces (owned by M0; later plans consume them)

Defined in M0 and never redefined. Later plans extend through registries, not edits.

```csharp
namespace Game.Core
{
    public readonly struct Fix { public readonly int Raw; public static long LengthSq(Fix x, Fix y); } // Q16.16 (PA-3); LengthSq is Q32.32 raw
    public readonly struct ContentId { public readonly string Value; public readonly ulong Hash64; public static readonly ContentId None; } // Hash64 = FNV-1a 64, computed in the constructor; None.Hash64 == 0
    public readonly struct EntityId { public readonly int Index; public readonly int Generation; public static readonly EntityId None; } // None: Index -1, Generation 0; never alive
    public readonly struct OwnerSlot { public readonly byte Kind; public readonly byte Player; } // Player(n) | World | Systems
    public struct InputIntent { public byte Player; public Fix AimX, AimY, MoveX, MoveY; public ushort Buttons; public byte AssistProfile; public byte Choice; } // Choice: 1-based index of the option the player picks this tick in an open offer or shop (0 = none), so purchases and picks are replayed; Choice and every action bit in Buttons are edge-triggered: the host sets them only on the tick the press begins, never repeats a held input; AssistProfile: index into SimConfig.AssistProfileIds (the run's own table), 0 = none
    public struct SemanticEvent { public ulong Tick; public ContentId Kind; public EntityId Source; public OwnerSlot SourceOwner; public EntityId Target; public int Amount; public ContentId A; public ContentId B; }
    public sealed class Rng { public uint NextU32(); public int NextInt(int minInclusive, int maxExclusive); } // NextInt requires min < max, else throws
    public static class RngStreams { public static Rng Derive(ulong runSeed, string streamName); }
    public interface ISimSystem { void Run(Simulation sim); }                  // one per systems.json record; its only constructor argument is Simulation
    public sealed class Simulation { public ulong Tick { get; } public SimConfig Config { get; } public T Get<T>() where T : ISimSystem; public void Step(ReadOnlySpan<InputIntent> inputs); public EventRing Events { get; } public void WriteSnapshot(Snapshot into); }
    public interface IPathQuery { int FindPath(Fix fromX, Fix fromY, Fix toX, Fix toY, Span<Fix> waypointsXY); }
    public sealed class RuleSet { public Fix GetFix(string id); public int GetInt(string id); public int GetEnum(string id); public IReadOnlyList<string> Placeholders { get; } public RuleValue[] Snapshot(); public static RuleSet FromSnapshot(RuleValue[] values); }
    public struct RuleValue { public string Id; public int Raw; public RuleKind Kind; public bool Placeholder; } // RuleKind: Int | Fix | Enum
    public struct SpawnRecord { public ContentId Type; public OwnerSlot Owner; public Fix X, Y; }
    public struct RunStart { public ContentId Biome; public ContentId Tier; public byte AssistLevel; public RunLoadout Loadout; } // Loadout: what the player brings into the run from the bank; SimFactory.Create applies it at construction and ReplayRecord.Start carries it, so a replay or resume rebuilds it. AssistLevel: the assist dial, 0 = off; M0's golden records (None, None, 0, empty Loadout)
    public sealed class RunLoadout : IHashContributor { } // empty at M0; extended (never redefined) by M3 Task 7 (StartGear) and M4 Tasks 4–6 (Ranks, Unlocked, ActiveHouseRules); serialized by stable ids (ReplayFile); the only path by which bank state reaches the sim
    public interface IHashContributor { void Hash(ref Fnv64 h); } // StateHasher folds in (order: entity columns, Tick, Start including Loadout, then systems) every system that implements it, in system order (Loadout is hashed earlier, as part of Start)
    public sealed class SimConfig { public ulong RunSeed; public string ContentVersion; public string RulesetVersion; public int EntityCapacity; public int EventCapacity; public RuleSet Rules; public RunStart Start; public ContentId[] AssistProfileIds; } // AssistProfileIds[0] = ContentId.None
    public sealed class ReplayRecord { public ulong Seed; public RunStart Start; public string ContentVersion; public string RulesetVersion; public RuleValue[] Rules; public int EntityCapacity; public int EventCapacity; public SpawnRecord[] Spawns; public ContentId[] AssistProfileIds; public InputIntent[][] Frames; } // AssistProfileIds: the record's own table (index 0 reserved for none), so a frame's AssistProfile index resolves by stable id (day-1 item 5), never by the current registry order
}
```

`RuleSet` is an instance passed in through `SimConfig.Rules`, never a static, so a test can
inject its own values. In the plans, `Rules.GetInt("…")` means "the sim's `RuleSet`". M0 Task 4a
owns the content registry, the load-time validator and the `content/rules/*.rules.json` loader;
M1 Task 1 extends them with new record kinds and checks, and never redefines them.

`ReplayRecord` carries everything needed to rebuild a run: seed, content and ruleset versions,
the `RuleSet` value snapshot (`Rules`), entity and event capacities, the initial spawn list and
the run-start choices (`Start`: biome, difficulty tier, assist level and loadout), the assist-profile
table (`AssistProfileIds`) and one input frame per tick. `Replay.Run` builds its `RuleSet` from
`Rules`, never from the content folder, and passes `r.Start` and `r.AssistProfileIds` into
`SimConfig` unchanged. Each frame's `InputIntent.AssistProfile` is recorded, so a device-dependent
aim assist (chosen by the adapter from the input device) reaches Core as replayed data, never as a
device query, and replays deterministically.

**Run start reaches the sim.** Core systems read run-start choices from `sim.Config.Start`, never
from a View or Host setting. `AssistLevel` is gameplay state: chosen at run start, hashed and
replayed; the View setting only chooses the value for the next run. Live, the host builds
`SimConfig.AssistProfileIds` from the `assist_profiles` registry at run start (index 0 =
`ContentId.None`) and Core resolves `InputIntent.AssistProfile` through that table, never through
registry order. Before that registry exists (M1 Task 9) the table is `[ContentId.None]`.

Test helpers used in the plans' test sketches (`Fixture.*`, `Id("…")`, `sim.Events.Single(kind)`)
live in `<game>/tests/Core.Tests/TestKit.cs` and are written by the first task that uses them.

`SemanticEvent.A`/`B` carry the event's content references; for a damage event `A` is
`sourceAbility` and `B` is `damageClass`, and `SourceOwner` is `sourcePlayer` — the
`(sourcePlayer, sourceAbility, damageClass)` tuple of 08 day-1 item 3. `SemanticEvent` has one
`Target`: a hit on several targets emits one event per target, in ascending `Target.Index`.
07 §9.3's `seed_draws` field is not carried on the event; the named RNG streams (M0 Task 2) make
every draw reproducible from seed plus inputs, which is what that field exists to guarantee.

`entity.despawned` fires for every removal of an entity, whatever the cause. For a kill, M1's
`died` event precedes that entity's `entity.despawned` in the same tick.

## Commands (every plan)

| Purpose | Command | Pass |
|---|---|---|
| Build (analyzers on) | `dotnet build <game>/Game.sln -warnaserror` | exit 0 |
| Headless tests | `dotnet test <game>/Game.sln` | exit 0 |
| Determinism gate | `dotnet test <game>/Game.sln --filter Category=Golden` | exit 0 |
| Content validation | `dotnet run --project <game>/tools/Validate -- <game>/content` | exit 0, prints placeholder list |
