# M1 — Headless deterministic engine — implementation plan

**Derives from:** `15-roadmap.md` §5 M1 (Goal/Read/Deliverables/Exit gate/Non-goals/Blocks), §3.1, §3.2, §6, §8, §9, §11.2, §11.4.
**Status:** not started. **Owner doc(s):** `02-simulation.md` §1–§7/§9–§12, `13-performance.md` §3/§5–§6, `01-core-rules.md` R-14/R-16/R-18, `DESIGN-CHARTER.md` §2.1/§2.2/§2.6, `10-modules.md` §3.1/§3.2/§5.

> **What this document is, and what it is not.** `15` §5 M1 says *what* M1 is and *when* it is
> done. **This plan says how.** Where it would repeat `15`, it cites the section instead
> (`AGENTS.md` §1). **Every citation is by section or rule ID, never by line number**
> (`07-ARCHITECTURE-REVIEW.md` §3a). **No rulebook number is restated** — `R-*` IDs are cited
> and the reader looks them up in `01`.

## 1. What this milestone is

M1 builds the headless simulation engine: a seeded world that steps the fixed timestep with no
browser, no WebGL and no wall clock, and replays to a byte-identical state hash (`15` §5 M1,
Goal). It lands the accumulator, the ECS with generation-checked handles, `createSim(deps)` and
`stepSimulation(sim, dtTicks, input)` with the exact `charter` §2.6 signatures, the
`SystemRegistry`, the named RNG streams of `R-16.1`, `stateHash()` over every `=hashed` field,
the `PoolRegistry`, the replay harness, **and the core half of the development mode** (`15` §3.2).

**M1 is the milestone where determinism becomes testable.** `AGENTS.md` §4 makes determinism
non-negotiable; `15` §11.2 records that M1 is where `R-16.5`'s hash and the replay harness first
exist, and therefore where guarantee (iii) — "the change is measurable" — first holds.

## 2. Milestone visibility

| Website accessible after this milestone? | Playable? | Dev-mode affordance added |
|---|---|---|
| **No** — M0's shell still opens, but shows the empty canvas (`15` §3.1) | **No** (`15` §3.1) | **The dev mode's core half.** A dev-flagged overlay (tick counter, current state hash, the `R-16.1` stream states, per-system timing vs `13` §3, entity/pool counts vs caps, the hash-diff view) at `src/ui/debug/**`, plus a fixture loader and step/pause/advance controls at `src/app/dev/**` (`15` §3.2, `15` §5 M1) |

**What `15` §3.1 says a visitor sees:** "Nothing new. The engine runs headlessly in CI; the
browser build does not mount it. M1 has a **dev overlay**, which is a debug surface, not a game
surface — a human reads numbers in it, not a world."

**Why M1 gains no browser evidence gate, in the design's own words.** `14` §15.6: exactly one
milestone has no browser surface, and it is M1. "This is not an omission and not a deferred
task. There is no *user-facing* flow to evidence, so a browser gate here would assert either
nothing (a page loads) or something the milestone did not build — a **fake gate** by
`AGENTS.md` §5. **This section deliberately invents no browser gate for M1**, and a future
reader should not 'close the gap' by adding one." `14` §15.6 also draws the boundary precisely:
"M1 has an engine and a debug overlay, M2–M5 have a *lab*, and the lab is the surface §15.5's
M2–M5 row evidences."

**Where the dev mode is designed, and what M1 owes it.** Designed at `15` §3.2, with the perf
overlay at `13` §11.3 and the dev-guarded `window.__horden` test surface at `14` §8 (six
members, `14` §Deferred item 12). `15` §3.2 assigns M1 **the narrow, mechanism-independent
shape** — see the gap note below. `15` §3.2's hard constraint is binding on every line of
`src/ui/debug/**` and `src/app/dev/**`:

- It must **not** be a back door into `sim`. Debug reads go through the same L5 view-model every
  other UI surface uses (`AGENTS.md` §3).
- It must **not** feed state back into the sim. Debug stepping is a *driver* of
  `stepSimulation(sim, dtTicks, input)`, not a mutation of sim state.
- Every debug affordance is **manufactured input or observation**, never a gameplay shortcut
  that skips a rule.
- Per `AGENTS.md` §5, an unfinished dev affordance ships **visibly disabled and labelled**, or
  it does not ship.

> **Gap flagged — the dev-mode gating mechanism is still a documented default.**
> Checked `15` §3.2 (Gating mechanism row, `[DEFAULT — OPEN-QUESTIONS]`), `15` Deferred item 8,
> `13` §11.3 (the perf overlay's own toggle: the `F3` key and the URL flag `?perf=1`, off by
> default), and `14` §8/§Deferred item 5 (the `window.__horden` guard "**Needs a decision** only
> on whether it is gated by a build flag or a query param"). **M1 is not gated on the answer**
> (`15` §3.2's FIX 8) — the deliverable's shape and the exit gate are mechanism-neutral — but
> **three separate dev surfaces each carry their own undecided guard** (`?perf=1` for the perf
> overlay, a build flag or query param for `window.__horden`, and the same question for M1's
> overlay), and nothing in the design set states whether they share one mechanism or three.
> **This plan does not decide it** (`AGENTS.md` §8). Task T9 records it; the coordinator
> escalates. Note the risk if they diverge: `15` §3.2's exit gate asserts the overlay is
> **absent from the production bundle**, and a per-surface mechanism makes that assertion
> per-surface too.

> **Gap flagged — `15` §3.2's overlay deliverables and `13` §11.3's perf overlay overlap, and
> the design does not say which owns the shared rows.** Checked `15` §3.2 (per-system timing
> against `13` §3's budget; entity and pool counts vs caps) and `13` §11.3 (phase breakdown,
> entity/projectile counts, per-pool utilisation, overflow counters). Both name the same
> counters. `13` §11.3's overlay is a `render`/`ui` surface and `15` §3.2's is explicitly
> **DOM/HTML, not R3F** (`15` §5 M1 Non-goals: "the dev overlay is DOM/HTML, not R3F, precisely
> so it can exist five milestones before the renderer does"). **M1 therefore builds the DOM
> overlay and not `13` §11.3's**, and T9 records the overlap as a finding rather than merging
> them. If they are meant to be one surface, that is a `13`/`15` owner call.

## 3. Exit gate — exactly how it is checked

The gate is `15` §5 M1's, in three parts.

**Part 1 — determinism, with a non-vacuity control.** `15` §5 M1 names the command form:

```
<p> run test -- determinism
```

Two runs, same seed, same tape, **identical hash**; **a third run with a mutated tick must
produce a *different* hash** — proving the hash is not vacuous (`15` §5 M1). This third run is
the gate's vacuity control and it is the reason the gate can fail: a `stateHash()` that returned
a constant would pass the first half and fail the second. `14` §12 stage 3 is where this runs,
and `14` §12 states its own gate ID: **A12** (run-to-run stability, via 3 consecutive runs),
plus **the hash-mutation test of `14` §6** which is the assertion that keeps A12's hash from
being a constant. `15` §5 M1's "Known defect" block and `14` §Deferred item 10 both tie the
mutation test to `02` §7.4's `=hashed` list.

**Part 2 — the pool-invariant test.** `15` §5 M1: "allocate, release everything, assert pool
length and zero live objects (`AGENTS.md` §4)." `13` §5.2 owns the reset-on-acquire contract
and `14` §9's leak test cross-checks it ("every pool object is acquired, dirtied arbitrarily,
released, re-acquired, and asserted field-for-field equal to a pristine instance — the test that
catches a missing `reset()` line").

**Part 3 — the dev mode, asserted rather than demonstrated.** `15` §5 M1: the overlay renders
under the dev flag; the hash-diff view localises a deliberately corrupted tick **to the right
field and system**; and **the production build contains no dev overlay — asserted by grepping
the built output for the flag, not by inspection.** `15` §3.2's exit-gate row states the same
three conditions and marks them mechanism-neutral.

**Also asserted here, by `14` §9 rather than by `15` §5 M1.** `14` §9 records a correction worth
carrying into the dispatch: "`15-roadmap.md` §M1 requires that 'the hash-diff view localises a
deliberately corrupted tick to the right field and system', but that capability was asserted
nowhere in this suite. The **hash-mutation test in §6** is now that assertion, run in stage 3,
so the overlay's diff view is tested rather than merely demonstrated." **So the hash-diff
capability has two checks, not one**: the mutation test in `14` §6 (headless, stage 3) and
`15` §5 M1's overlay demonstration (dev-mode, Part 3). A worker must not treat them as
duplicates.

**Does Playwright apply at M1? — No.** `14` §15.5's M1 row reads: start-the-app command `—`,
Playwright command `—`, observation "**No browser evidence. Does not apply.** See §15.6.",
artifact "— (headless suite output is the evidence)". `14` §15.6 adds the governing rule: M1's
verification "is the headless half: stages 1–5 of §12 per change, plus §6's determinism suite
(M1 is where the replay hash first exists) and stage 7/8 when the milestone touches timing or
caps. Its exit gate is `15` §5's and is headless by construction."

**Status wording, exactly.** `14` §15.6: for M1 "the *render is not claimed*, so the honest
statement is narrower: it is **complete-sim with no render claim**, and the unverified-render
qualifier attaches only if M1 is later advertised as visually delivered." **A worker reporting
M1 must use that wording and must not claim browser evidence.**

**Command availability.** `<p> run test -- determinism` does not exist today — `AGENTS.md` §10
is a declared TODO and `15` §5 M1 owns `tests/determinism/**`; `AGENTS.md` §10's determinism row
is marked "**TODO (M1)**" and names M1 as its owner. **M1 is therefore the milestone that fills
that row**, exactly as M0 fills the others. **No command is invented in this plan**; T1's
acceptance check is that the determinism script exists and runs.

## 4. Work breakdown — ordered tasks

Every task is independently dispatchable: a fresh worker gets the row, `15` §5 M1's Read list
(a **closed list**, `15` §7 field 2), the write scope, the rule IDs, and `15` §7's prohibition
set. **Write scopes are real path prefixes from `10` §3.1** — `15` §4.1 records that six
invented prefixes across four milestones survived a review because the path was never checked
against `10`.

| # | Task | Module(s) / write scope | Depends on | Acceptance check | Est. |
|---|---|---|---|---|---|
| **T1** | Fixed-timestep accumulator + the `AGENTS.md` §10 determinism row | `src/services/clock/**` (`10` §3.1 places `sim-loop.ts` here) | M0 gate passed | `MAX_SUB_STEPS` behaviour and discard-never-carry per `R-14.2`; the determinism script exists and `AGENTS.md` §10's determinism row is filled **from the measured script**; `services/clock` imports nothing above L3 | L |
| **T2** | ECS: stores, handle packing, free-list, deferred destroy | `src/sim/ecs/**`, `src/core/ecs/**` (the L0 allocator primitives) | M0 gate passed | `02` §4.4's SoA/AoS split holds per store; handles generation-check; stale handles never resurrect a slot (`charter` §2.2); allocation is defer-free-list per `15` §5 M1 | L |
| **T3** | `createSim(deps)` / `stepSimulation(sim, dtTicks, input)` | `src/sim/bootstrap.ts`, `src/sim/index.ts` | T1, T2 | The signatures match `charter` §2.6 **exactly**; deps are injected (`Rng`, `Clock`, `ContentRegistry`, `EventSink`) per `02` §2.3; **no DOM, no WebGL, no timers** | M |
| **T4** | `SystemRegistry` with 100-spaced ordering keys | `src/sim/systems/registry.ts` | T3 | `02` §5.2's ordering-key scheme and tie-break are encoded; adding a system is a new file + one registry line (`charter` §2.4, `02` §5.6) | M |
| **T5** | The five named RNG streams with per-stream state | `src/core/rng/**`, `src/sim/**` consumers | T2 | `R-16.1` — **look the stream set up in `01`, never restate it here**; each stream is an independent PRNG instance with its own state; seeding is from `runSeed` per the rule's formula | M |
| **T6** | `stateHash()` over every `=hashed` field | `src/sim/hash/**` | T2, T5 | `R-16.5`'s contract; **`REVIEW-FINDINGS` S8 closed first** (see Traps item 1); the **mutation test fails** when a hashed field is mutated | L |
| **T7** | `PoolRegistry` with the reset-on-acquire contract | `src/sim/ecs/pools/**` | T2 | `13` §5.2's contract; **pool-invariant test** (gate Part 2) passes; deleting a pool's `release` body makes the round-trip test **fail** (`AGENTS.md` §4's operational definition) | M |
| **T8** | Replay harness: tape load, replay, hash compare | `tests/determinism/**`, `tests/fixtures/replays/**` | T6, T3 | The `R-16.5` hash is compared across two runs; **the tape format is locked here** — `15` Deferred item 6 requires this answer **by M1**, and `14` Deferred item 2 defaults it to struct-packed binary | L |
| **T9** | Dev mode, core half: overlay, hash-diff, fixture loader, step controls | `src/ui/debug/**`, `src/app/dev/**` | T3, T8 | Overlay renders under the dev flag and is **absent from the production bundle** (grepped, not inspected); the hash-diff view localises a corrupted tick to the right field and system; reads the L5 view-model **only**; drives `stepSimulation`; no shortcut skips a rule (`15` §3.2) | L |

**Scope discipline.** `src/app/dev/**` is M1's and **M7 does not touch it** (`15` §6's `src/app`
partition table); `src/app/main.tsx` is frozen at M0 and M1 edits it only to *add* a mount,
never to restructure. **M1 must not write `src/app/App.tsx`, `src/app/routes/**` or
`src/app/run/**` — those are M7's.** M1 must not write `src/render/**` (`15` §5 M1's Non-goals:
"No renderer — the dev overlay is DOM/HTML, not R3F"); the only L4 surface M1's plan touches is
the one it must not create, and M2 creates `src/render/harness/**`.

**M1's declared layers are L0, L1, L2, L3, L5, L6** (`15` §3.1's milestone table; `15` §5 M1's
FIX 6 records that the first version declared L0/L1/L2 while its scope contained L5 and L6
paths). Every task above has a path in a declared layer, and every declared layer has a task.
**A milestone that declares a layer must contain a path in it, and one that writes a path must
declare its layer** (`15` §5 M1) — hold both directions when dispatching.

## 5. Order and dependencies

**T1 ∥ T2 → T3 → {T4, T5} → T6 → T8 → T9**, with T7 parallel to T6/T8.

The order is forced by four facts:

1. **M0's gate must have passed before M1 writes a line.** `15` §6's FIX 7 states the M0 → M1
   edge explicitly and calls it "the most important one in the map": both milestones claim
   `src/core/**` and `src/content/registry/**`, and they look like an overlap on the declared
   scopes when they are in fact strictly ordered. M0 lands the lint, the `core/` contract
   declarations and the `content/registry` interface; **M1 *implements* against them.** "A
   second writer in `src/core/**` before the freeze is the one overlap that would defeat the
   entire architecture-first argument in §2.1."
2. **T1 before T3, and this is M1's own FIX 2.** `15` §5 M1's FIX 2 records that the accumulator
   M1 is gated on had no owner in the first version — `10` §3.1 places it at
   `services/clock/sim-loop.ts` (L3) while M1 declared L0/L1/L2 and scoped only `src/sim/**`
   and `src/core/**`. "M1 could not have built the thing it was gated on." `src/services/clock/**`
   is now M1's, and **no other milestone writes it** (`15` §5 M1's `services` partition table).
   Note the split of consumption: the two later milestones that consume `clock` (M6, M7)
   **import** it rather than write it (`10` §5 IR-3: services are injected into sim).
3. **T5 before T6.** The hash covers the four gameplay stream states (`R-16.5`), so the streams
   must exist and be independently addressable before the hash can be written over them.
4. **T6 before T8 before T9.** The replay harness compares hashes; the dev overlay's hash-diff
   view localises a divergence between two tapes. `15` §11.4 step 5 states the contract the
   harness and the view share: the diff answers "do the two runs' hashes differ at all" and
   "where the first divergence occurs and by how much", and `15` §3.2 fixes the view's contract
   as "names the first diverging field between two tapes."

**What M1 blocks.** `15` §5 M1's Blocks field reads "M2–M5". `15` §6's serialization list names
M1 as a **serialization point**: "M1 ∥ anything — NOT SAFE — M1 is a serialization point. M1
holds `src/services/clock/**`, `src/core/**`, `src/content/registry/**` and `src/app/dev/**`;
M0 → M1 is a total order and M1 precedes M2–M5."

**Parallelism inside M1.** T1 and T2 are disjoint prefixes (`src/services/clock/**` vs
`src/sim/ecs/**` + `src/core/ecs/**`) and may run concurrently. T4 and T5 are disjoint. T7 is
disjoint from T6/T8. **`AGENTS.md` §2 caps delegated workers at 4 in flight**, counting every
delegation mechanism; `15` §8 rule 6 states the binding test: "Disjointness is a property of
file paths, not layer names."

## 6. Interfaces this milestone freezes or consumes

M1 **consumes** what M0 froze and **freezes** the engine's contract.

| Interface | Status at M1 | Owner doc |
|---|---|---|
| `stepSimulation(sim, dtTicks, input)` / `createSim(deps)` | **Freezes the exact `charter` §2.6 signatures** | `charter` §2.6, `02` §2.1 |
| `SystemRegistry` ordering keys | **Freezes the 100-spaced scheme** | `02` §5.1/§5.2, `charter` §2.4 |
| RNG stream layout and per-stream state | **Implements** `R-16.1`; the stream *set* is the rulebook's, not M1's | `01` `R-16.1`, `02` §7.1/§7.2 |
| `stateHash()` | **Freezes** the hash contract over `=hashed` fields | `01` `R-16.5`, `02` §7.4 |
| `PoolRegistry` reset-on-acquire | **Freezes** the pool contract | `13` §5.1/§5.2 |
| Replay tape format | **Locks it here**, by the first committed tape | `15` Deferred item 6, `14` Deferred item 2, `02` §7.3 |
| `RenderSnapshot` / `UiProjection` | **Produces** the types M0 declared; the shape is `02` §9.1/§9.2's | `02` §9.1/§9.2 |
| `InputFrame` | **Consumes** M0's L0 declaration | `02` §3.5 |
| `EventKind` union | **Consumes**; the catalogue is frozen at `02` §8.2 and M1 does not widen it | `02` §8.2/§8.5 |

**`R-*` IDs this milestone consumes — cited, never restated. The coordinator can check each
resolves in `01`.**

- **Timestep and accumulator:** `R-14.2` (`MAX_SUB_STEPS`, discard-never-carry).
- **Determinism:** `R-16.1` (streams), `R-16.2` (why separate streams), `R-16.3` (forbidden
  sources), `R-16.4` (ordering/tie-breaks), `R-16.5` (the hash), `R-16.6` (float policy and the
  permitted transcendental set).
- **Entity identity and lifecycle:** `R-16.7` (the packed handle, referenced by `10` §3.1's
  `entity.ts` row).
- **Session/pause/frozen-state:** `R-14.3` (the systems-enabled-by-state matrix), `R-14.5`
  (`visibilitychange`), `R-14.9` (pause semantics, consumed by M7).
- **Physics scope:** `R-2.9` (Rapier owns the player capsule and environment only) — **and
  `R-16.5`'s physics-artifact constraint**, which `01` states is a **pinning decision owned by
  `19-client-security.md` §4/§5**: the plain `@dimforge/rapier3d` package is **not** a
  determinism-bearing build. **M1 must not select that package by default**; see Traps item 4.

**No rulebook number appears in this plan.** Every value is behind an ID.

## 7. Tests this milestone adds

Mapped to `14` §2's taxonomy kinds.

| Test | `14` taxonomy kind | What it asserts |
|---|---|---|
| Replay determinism | Determinism (`14` §6, stage 3) | Same seed + same tape ⇒ identical hash, twice (`15` §5 M1) |
| **Hash-mutation / non-vacuity** | Determinism (`14` §6, stage 3) | A mutated tick produces a **different** hash, and the corruption localises to the right field and system (`15` §5 M1; `14` §9's note) |
| `=hashed` store coverage | Determinism (`14` §6) | The four gameplay stores `14` §Deferred item 10 names are in the hash domain, and the test is written to **fail until `02` §7.4 lists them** |
| Pool round-trip | Unit / pool invariant (`14` §9, `13` §5.2) | Acquire, dirty, release, re-acquire ⇒ field-for-field equal to pristine; **deleting `release` makes it red** |
| Hot-path allocation guard | Perf (`14` §9) | `sim.hotPathAllocs === 0` per `13` §6.3 — `14` §9 calls this deterministic "so it is a CI gate, not a flaky probe" |
| Banned-source lint (live) | Architecture (`14` §10) | The planted-construct test from M0 still reports each banned construct |
| Tape save/load round-trip | Determinism (`14` §6, Recording) | A recorded tape replays to the same hash as the recording run |
| Dev-overlay production absence | Build assertion (`15` §3.2 gate) | Grepping the built output finds no dev flag / overlay — **a grep, not an inspection** |

**What M1 deliberately does not test.** No combat, no enemy, no content rule: `15` §5 M1's
Non-goals say "The world holds a player capsule and nothing else." No pixel output, no subjective
feel (`14` §11). **No browser test** (`14` §15.5's M1 row, `14` §15.6).

## 8. The feel criterion

**M1 has no feel criterion, and the design says so explicitly rather than by omission.**
`15` §11.6 names M1 as **the residual gap** after §11.3: "`M⁻¹`, `M0` and `M1`: `M⁻¹` and `M0`
correctly, because no gameplay exists to feel; **`M1` is the residual gap**, and it is
deliberate — M1's non-goals forbid combat, so there is nothing to look at and a harness there
would be a renderer for an empty world, i.e. a §5 violation of its own."

**What M1 keeps instead — the weaker instrument, honestly labelled.** `15` §11.6: "M1 keeps the
weaker instrument instead — §11.4's tuning console, which is honest about being parameters
rather than pixels." `15` §11.2's M1 row records the shape of that honesty: "(i) Hands on it —
**No**; (ii) Cheap to change — Yes, values are not yet load-bearing; (iii) Change measurable —
**Yes** — `R-16.5`'s hash and the replay harness first exist here."

**What `15` §11.3.4 says a human can and cannot judge at M1, in its own words:** the `--feel`
ladder's table begins at M2. **M1 has no row, and no `pnpm feel` command.** The nearest honest
statement of M1's human-facing use is `15` §3.2's use 1 — *troubleshooting a determinism
failure*: "When a replay hash diverges, the worker needs to see *where*: tick number, which
system, which entity, and the two differing values. Reading a hash mismatch out of CI output is
not tractable." **That is a developer's need, not a player's, and it is the only human
observation M1 produces.**

## 9. Scalability property that must not break

**The scaling property M1 lands is the one every later milestone's cost model depends on:
per-tick work must not allocate, and populations must be pooled with explicit capacities.**

- **No allocation in a hot path.** `AGENTS.md` §4: "**A hot path is any code reached from the
  fixed-timestep update or the render loop**; no allocation there. Enforce with pool-invariant
  tests." `13` §6.1 owns the binding rules and `13` §6.3 owns how a violation is caught. `13`
  §6.1 rules 2 and 4 also name the substitute for the banned `Array.sort`: "an explicit
  deterministic pass over the preallocated buffer" — **so the sort scratch is preallocated and
  the built-in is not used**, which is a scaling property *and* a determinism property at once.
- **Caps and pooling constrain the data layout from the first commit.** `15` §1.1 freezes
  `13` §3/§5–§6 at M1 precisely because T2's ECS layout decision cannot be revisited cheaply:
  "Caps and the pooling contract, which constrain the engine's data layout from the first
  commit."
- **`Map`/`Set` and object-key order are banned in sim** (`AGENTS.md` §4, `02` §7.5). This is a
  scaling property as well as a determinism one: it is what forces the spatial structures and
  the stores to be index-ordered and preallocated rather than dictionary-shaped.
- **Data is validated at load, then trusted** (`AGENTS.md` §4). M1 assumes valid input and must
  not add per-tick defensive checks — a per-tick validation is both a determinism hazard and a
  scaling cost.

**The one thing M1 must not do to satisfy any of this: raise a cap.** `AGENTS.md` §4: "Do not
raise them in code to make a feature work. If a cap genuinely makes the game unplayable, that is
a rulebook change: cite the rule's ID, propose the new value with a measured reason, and get the
owner's approval."

## 10. Traps and known risks

Every item is from the design's own record. None is invented here.

1. **`REVIEW-FINDINGS` S8 — close it before T6, or the hash is blind.** `15` §5 M1's "Known
   defect to close here" block: "`02` §7.4's `=hashed` list omits five live component stores,
   so the hash this milestone ships is **blind to portal charge, hazard cadence, i-frames and
   knockback immunity**. Fix before M5, or the M5 gate is weaker than it reads." `14` §Deferred
   item 10 gives the four stores it can name and the default: "`[DEFAULT — OPEN-QUESTIONS]` the
   mutation row is written to **fail** until `02` §7.4 adds the four stores, so the gap surfaces
   as a red test rather than a silent hole." **The two documents say four and five; the
   enumeration in `14` §Deferred item 10 names four.** Resolve the count at T6 rather than
   assuming either — **that is a finding to raise, not a number to pick.**
2. **The replay tape format must be decided here, not later.** `15` Deferred item 6: it "is
   deferred in `02`, `13` and `14` and blocks M1's gate. Minimal default: the format is locked
   in M1 by the first committed tape. **Must be answered by M1**, not later." `14` Deferred
   item 2 supplies the default (struct-packed binary) and item 3 the checkpoint cadence default;
   `14` Deferred item 4 defers the stress tape to `13` Deferred item 4 and places it at
   `tests/fixtures/replays/stress.bin`. **T8's acceptance check includes recording the choice.**
3. **`02` §12.1's `Sim total` rounding is an open hand-off.** `14` Deferred item 11: `13` §2.1
   states its binding sim cap with a value derived from `02` §12.1's fifteen rows, and
   `02` §12.1's printed total rounds it again. `14`: "`[DEFAULT — OPEN-QUESTIONS]` the A5 gate
   asserts `≤ PERF_SIM_BUDGET_MS`, so it tracks whichever value `13` and `02` settle on. **Needs
   a decision by `02`'s owner**." **M1 must import the constant, never inline it** — a copied
   budget is a second definition site.
4. **Rapier's determinism-bearing artifact is not the obvious package.** `01` `R-16.5`'s
   physics-artifact constraint states that the plain `@dimforge/rapier3d` package is **not** a
   determinism-bearing build, and that **which package name to use, and its exact version, is a
   pinning decision owned by `19-client-security.md` §4/§5**. **This is exactly the case
   `AGENTS.md` §10.1 says research is REQUIRED for** — "any claim whose wrongness costs a
   rewrite" and "choosing or pinning a dependency". A worker who installs the plain package by
   default will silently weaken `R-16.5`. **M1 must consume the pinned artifact the pinning
   decision names, and must not decide it.** Note also that M1's Non-goals leave the world
   holding a player capsule, so **the Rapier dependency may legitimately not land at M1 at all**
   — `15` §5 M1's Deliverables do not name it. Confirm before adding it.
5. **The dev overlay is the most tempting place in the codebase to break the architecture.**
   `15` §3.2 states the four hard constraints in full; the first two are the ones a reviewer
   should look for in the diff: the overlay must **not** import sim internals and must **not**
   feed state back into the sim. FIX 8's resolution note says M1's gate is mechanism-neutral but
   **the constraints are not optional under any mechanism**.
6. **`15` Deferred item 9 is a live decision that first bites at M4, not M1.** What the dev
   overlay may show of enemy and spawn internals: "Either `02` publishes a **second, dev-only
   projection**, or the overlay reads a separate debug channel that is not part of the shipping
   view-model." `15`'s minimal default: a dev-only projection owned by `02`. **M1's overlay must
   not pre-empt the answer** by publishing a wide debug channel of its own — M1's own rows (tick,
   hash, stream states, timing, counts) are all obtainable from what M1 already produces, which
   is exactly the three-part test `15` §11.3 applies to the M2 harness. **Use the same test
   here.**
7. **`07-ARCHITECTURE-REVIEW.md` §3a — cite by section or rule ID, never by line number.**
   `15` §1's own measurement block is the worked example of why: a line-numbered claim rots
   silently, and a figure without its command and timestamp is "stale on sight."
8. **`14` §15.4's controls must keep passing once a browser row exists.** `14` §15.6: "A control
   that is never re-run rots, so the blank-page control runs in §12 stage 6 alongside the smoke
   suite." M1 adds no browser row, but **M1 must not remove M0's**, and T9's dev route must not
   make M0's `[M0]` spec pass vacuously (the boot control exists for exactly that).
9. **The five-stream assumption is load-bearing for unit determinism, and `01` states why.**
   `R-16.2`: "A system must not share a stream with another system, because the number of draws
   a system makes depends on runtime conditions ... Sharing a stream would make one system's
   behaviour depend on another's draw count." **A worker who merges streams to save memory
   breaks T8 and every later milestone's reproducibility** — `01` states this explicitly as
   "the single most important determinism seam".
10. **`AGENTS.md` §10's determinism row is the one row M1 owns, and it must be filled from a
    measured script.** `15` §5 M1's gate command `<p> run test -- determinism` is written in the
    design's placeholder form. **Filling the row is T1's acceptance check**, and per
    `AGENTS.md` §10's own note the alternative is to report the task as blocked.

## 11. Out of scope for this milestone

Drawn from `15` §5 M1's Non-goals and the surrounding design, not invented:

- **No combat, no enemies, no content.** "The world holds a player capsule and nothing else"
  (`15` §5 M1). M2 owns combat, M3 the build system, M4 enemies, M5 the world.
- **No renderer.** "The dev overlay is DOM/HTML, not R3F, precisely so it can exist five
  milestones before the renderer does" (`15` §5 M1). `src/render/**` is not M1's scope.
- **No `src/app/App.tsx`, `src/app/routes/**` or `src/app/run/**`** — M7's (`15` §6).
- **No `services/input/**`, `services/settings/**`, `services/save/**`,
  `services/assets/**`, `services/audio/**`** — M7, M7, M8, M6, M6 respectively (`15` §5 M1's
  `services` partition table).
- **No M2/M4/M6 dev views.** `15` §3.2: "the parts aimed at M2/M4/M6 (damage breakdown,
  spawn-director view, frame-time breakdown) stay with those milestones." **M1 builds exactly
  what M1's own verification needs** — nothing scaffolded for a milestone that has not arrived
  (`AGENTS.md` §5).
- **No browser gate.** `14` §15.6: "This section deliberately invents no browser gate for M1,
  and a future reader should not 'close the gap' by adding one."
- **No `pnpm feel` script and no playtest row.** `15` §11.5's table begins at M2.
- **No scope above the brief's MVP ceiling** (`AGENTS.md` §5).