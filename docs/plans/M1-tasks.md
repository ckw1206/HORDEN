# M1 — Headless deterministic engine — dispatchable task plan

**Derives from:** `docs/plans/M1-headless-deterministic-engine.md` (the design plan) and `15-roadmap.md` §5 M1.
**Status:** drafted while M0 is in flight; **not dispatchable until M0's gate passes** (`15` §6 FIX 7).
**Branch:** `dev`.

> **What this file is.** `M1-headless-deterministic-engine.md` says *what* M1 is and *how* it is
> ordered. This file restates its T1–T9 breakdown in the format the dispatch machinery consumes:
> one `## Task N:` section per task, each self-contained, plus a `## Global Constraints` block
> copied into every brief. **It adds no new requirement and settles no question the design plan
> left open.** Where it would repeat `15` or the design plan, it cites the section instead
> (`AGENTS.md` §1). **No rulebook number is restated** — `R-*` IDs are cited and looked up in `01`.
>
> **Every path named below is derived from `10` §3.1 and `15` §5 M1.** A worker must verify each
> one against those before creating it. An invented path prefix is a defect: it makes a real
> overlap invisible (`15` §6).
>
> **Drafted pre-gate.** This file was written while M0 was still in flight, deliberately without
> writing a line of `src/`, `tests/` or config — M0 holds those prefixes until its gate passes.
> Task 1's first requirement is therefore to **re-check every path against `10` §3.1** in case M0's
> Task 2 tree differs from what this draft assumed.
>
> **Verified against M0's landed work at 2026-10-31 10:08 (`480eed7`), not assumed.** M0's Task 3
> has landed, so several of this plan's "check what M0 declared" instructions now have measured
> answers. **M1 consumes these; it does not redeclare them:**
>
> | M1 needs | Landed at | Measured |
> |---|---|---|
> | `EntityHandle`, `NULL_HANDLE`, `idx`, `gen`, `allocHandle`, `freeHandle` | `src/core/ecs/index.ts` | present; widths derived by M0 from `charter` §2.2 / `R-16.7` |
> | `Rng`, `RngStream`, `RngStreams`, `RngFactory`, the five `STREAM_*` names | `src/core/rng/index.ts` | present — **the stream *names* are already declared here**; Task 5 implements the PRNG and seeding behind them |
> | `TICKS_PER_SECOND`, `secondsToTicks`, `SimClock`, `Clock` | `src/core/time/index.ts` | present |
> | `InputFrame`, `INPUT_BUTTON` | `src/core/input/index.ts` | present |
> | `core/contracts` (`EventSink`, `EventSource`, `System`, `ContentReader`, …) | `src/core/contracts/index.ts` | present |
> | `core/events` (the `EventKind` union + payloads) | `src/core/events/index.ts` | present |
> | `passWithNoTests` | `vitest.config.ts` | **no longer needed** — 6 test files / 29 tests exist and pass |
>
> **Therefore:** Tasks 2 and 5 must **consume** `src/core/ecs/**` and `src/core/rng/**` rather than
> write them. Any M1 task that finds itself about to redeclare one of the rows above has found a
> defect, not a task — report it. The three M0 gate commands were re-run by the M1 session at this
> revision and all exit 0 (`lint`, `typecheck`, `test`: 6 files, 29 tests passing).

---

## Global Constraints

These bind **every** task. They are copied verbatim into each task's brief.

**Package manager: `pnpm`.** Where the design says `<pm>`, use `pnpm`.

**Commands.** `AGENTS.md` §10's table is the authority; every row was filled by M0 Task 1. Before
reporting, every task runs and pastes: `pnpm run lint`, `pnpm run typecheck`, `pnpm run test`. A
task that leaves any of them red is not done (`AGENTS.md` §10's closing instruction).

**Layer discipline (`AGENTS.md` §3).** Downward-only imports: `core` → `content` → `sim` →
`services` → `render` → `ui` → `app`. Import only through a module's public `index.ts`; deep
imports are forbidden. `sim` never imports `render`, `ui`, `app`, `three` or `react`, and never
`Math.random`, `Date.now`, `performance.now` (`01` `R-16.3`).

**The determinism bar is the whole milestone.** `01` `R-16.1`–`R-16.8` and `AGENTS.md` §4. Any
value that differs between two runs of the same seed is a defect. No `Array.sort` for
gameplay-affecting results; no plain-object key-order dependence (`Map`/`Set` iteration order is
banned too); only the permitted transcendental set (`01` `R-16.6`) — look the set up, do not
assume it.

**Never restate a number.** Cite the `R-*` ID; look the value up in `01`. A numeric literal with no
owner is a defect.

**Type ownership (`AGENTS.md` §3).** Snapshot and view-model types live in `core`; higher layers
import them downward. M1 **consumes** M0's L0 declarations and must not redeclare them.

**One owner per shared artifact (`AGENTS.md` §1).** The event catalogue is owned by `02` §8.2 and
frozen. M1 consumes `EventKind` and **does not widen it**.

**No fake functionality (`AGENTS.md` §5).** An unfinished dev affordance ships visibly disabled and
labelled "not in this phase", or it does not ship.

**No scope above M1 (`AGENTS.md` §5).** M1 must not write `src/render/**`, `src/app/App.tsx`,
`src/app/routes/**` or `src/app/run/**`. The world holds a player capsule and nothing else — no
combat, no enemies, no content.

**Tests protect rules, not lines (`AGENTS.md` §4).** A test that still passes when the
implementation body is deleted is a defect. When behaviour changes, the test changes in the same
change.

**TDD is the default** for every task that produces executable behaviour. Write the failing test
first, then the code that passes it.

**Evidence, not claims (`AGENTS.md` §6).** Paste real command output; report a measured line count
read back from disk, never an estimate. State what is unverified and what is assumed.

**`R-*` IDs M1 consumes — resolve each in `01` before relying on it.** `R-14.2` (accumulator clamp),
`R-16.1` (streams), `R-16.2` (why separate), `R-16.3` (forbidden sources), `R-16.4` (ordering),
`R-16.5` (the hash), `R-16.6` (float policy), `R-16.7` (packed handle), `R-14.3` (systems by state),
`R-14.5` (`visibilitychange`), `R-14.6` (input latch), `R-14.12` (manual advance), `R-18.9`
(determinism under pause). `R-2.9` and `R-16.5`'s physics-artifact constraint are **owned by
`19-client-security.md` §4/§5** — see Task 1's warning.

---

## Task 1: Fixed-timestep accumulator + the `AGENTS.md` §10 determinism row

**Depends on:** M0 gate passed.
**Write scope:** `src/services/clock/**`, `AGENTS.md` (§10 determinism row only), `package.json`
(the determinism script only).
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T1.

**Goal.** The accumulator that drives `stepSimulation`, and the determinism command `AGENTS.md` §10
currently records as `TODO (M1)`.

**Carried in from M0 Task 6 (determinism-critical, must land in M1).** Task 6 reported, and the M1
session verified in its worktree:

> `M0-tasks.md` Task 6 report, concern 5
> *"The fixture-local PRNG in `rng-fixture.ts` is not exported for production use, but it does
> implement an algorithm the rulebook assigns to `core/rng`. When M1 lands `core/rng`'s `RngFactory`,
> **`rng-fixture` should be re-pointed at it and the local `mix64` deleted, so the fixture and the sim
> share one seeding implementation.**"*

**This is a real defect if left: two seeding implementations that must agree bit-for-bit, in a
project whose entire determinism guarantee rests on one.** It is exactly the class `AGENTS.md` §4
names — *"any value that differs between two runs of the same seed is a defect"* — and it would fail
silently, because a fixture agreeing with itself proves nothing about agreeing with the sim.
**Assign it to whoever lands `core/rng` (T2), with T1's harness knowledge; verify by asserting the
fixture and the real factory produce identical draws from an identical seed, then delete the local
`mix64`.** `tests/harness/**` is not in M1's write scope by default, so **record the scope extension
in the dispatch** — this is a named, owner-visible exception, not a silent reach into M0's tree.

**Requirements.**

1. **Re-check the path first.** `10` §3.1 places the loop at `src/services/clock/sim-loop.ts`. Read
   `10` §3.1 and confirm the module's public exports column; M0's Task 2 created the tree, so verify
   `src/services/clock/**` exists as `10` §3.1 describes before adding to it.
2. Implement the accumulator to `02` §3.1's pseudocode exactly: `TICK_DURATION` from `01` `R-1.1`,
   the clamp at `MAX_SUB_STEPS` from `01` `R-14.2`, and **discard-never-carry** — when the step
   count is clamped, the excess is discarded and the accumulator reset for that frame, per
   `R-14.2`'s wording. Look the value up; do not carry `5` in your head.
3. `alpha = accumulator / TICK_DURATION` is computed and exposed for render interpolation
   (`02` §3.4) — render-only, never fed back into sim state.
4. Handle `visibilitychange` per `02` §3.3 and `01` `R-14.5`.
5. **`services/clock` imports nothing above L3.** It may not import `render`, `ui`, `app`, `three`
   or `react`. It must not read `Date.now`/`performance.now` to advance sim state (`R-16.3`).
6. Add the determinism script to `package.json` and fill `AGENTS.md` §10's determinism row **from
   the measured script** — the row currently reads `TODO (M1)`. Per `AGENTS.md` §5 the doc amendment
   lands in the same change. The script runs the M1 determinism suite; it will not exist until
   Task 8, so wire the command and record its state honestly rather than claiming a green run.
7. `15` §5 M1 owns `tests/determinism/**`; Task 8 lands the harness. Task 1 adds only the command.

**Tests (TDD).** Unit-test the accumulator against `R-14.2`: exactly `MAX_SUB_STEPS` ticks on an
over-long frame, excess **discarded** (assert the accumulator's post-clamp value, and assert that
the *next* frame does not inherit the debt), `n` recomputed per frame, and `alpha ∈ [0,1)`.
**The discard test must fail if the clamp carries the remainder instead.**

**Acceptance check.**
- `pnpm run lint && pnpm run typecheck && pnpm run test` exit 0; paste all three.
- Paste the test output showing the clamp tests ran, and the output showing the **carry** variant
  failing (delete the discard line, run, restore — paste all three outputs).
- `pnpm run depcruise` shows no upward import from `src/services/clock/**`.
- `grep -n "Date.now\|performance.now\|Math.random" src/services/clock/` returns nothing.
- `git diff AGENTS.md` shows the determinism row filled, and the row's text matches a script that
  exists in `package.json` — read both back.

---

## Task 2: ECS — stores, handle packing, free-list, deferred destroy

**Depends on:** M0 gate passed.
**Write scope:** `src/sim/ecs/**`, `src/core/ecs/**` (L0 allocator primitives).
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T2.

**Goal.** Entity identity, allocation, lifecycle and the SoA/AoS store split.

**Requirements.**

1. Read `02` §4 in full before writing. `02` §4.1 (packed handle), §4.2 (free-list), §4.3 (deferred
   destruction), §4.4 (SoA vs AoS).
2. **Handle packing** per `charter` §2.2 and `01` `R-16.7`. **Derive the bit widths from the
   charter; do not copy a width from this brief.** A stale handle must never resurrect a slot — a
   generation check must reject it.
3. **Free-list allocator** and **deferred destruction**: destroy is queued, never applied mid-tick
   (`02` §4.3). Allocation is defer-free-list per `15` §5 M1.
4. **SoA/AoS split per store** — read `02` §4.4's table and implement each store on the side it
   names. Getting this backwards is a performance defect, not a correctness one, but it is this
   task's to get right.
5. L0 primitives (`src/core/ecs/**`) hold what M0's Task 3 declared and nothing more; **check
   whether M0 already landed `allocHandle`/`freeHandle`/`idx`/`gen` in `src/core/ecs/**` before
   writing anything there.** A duplicate declaration is a defect; if M0's version is present,
   consume it.
6. `sim` may not import `render`, `ui`, `app`, `three` or `react` (`AGENTS.md` §3).

**Tests (TDD).** Handle packing round-trips; a **stale handle after free and reuse is rejected**
(the generation check); deferred destroy is applied at the documented point and not before;
allocate/destroy cycles do not grow the free list unboundedly.
**The stale-handle test must fail if the generation check is removed.**

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste the stale-handle test failing with the generation check removed, then passing restored.
- For every store you declared, paste its **SoA or AoS** decision and the `02` §4.4 line it came from.
- Paste `find src/core/ecs src/sim/ecs -type f | sort` and state which files were **already M0's**.
- **Prove no gameplay leaked in:** this task holds identity and lifecycle only. A system update,
  damage or spawn is out of scope — report it rather than writing it.

---

## Task 3: `createSim(deps)` / `stepSimulation(sim, dtTicks, input)`

**Depends on:** Task 1, Task 2.
**Write scope:** `src/sim/bootstrap.ts`, `src/sim/index.ts`.
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T3.

**Goal.** The two entry points, with the exact `charter` §2.6 signatures.

**Requirements.**

1. Read `charter` §2.6 and `02` §2.1. **The signatures must match exactly** — parameter names,
   arity and types. A signature that "works" but differs from the charter is a defect against
   `15` §5 M1's own deliverable.
2. **Deps are injected**, never global (`02` §2.3): `Rng`, `Clock`, `ContentRegistry`, `EventSink`.
   Read `02` §2.3's table for why each is injected. **No seam may read a module-global singleton** —
   two `Sim` instances in one Vitest process must be independent.
   **Name the content dep `ContentRegistry`, and ONLY that** — this is `Q-19`, and it is a trap:
   `10` §11 also sketches a `ContentReader` interface at L0 whose four methods return
   `AbilityDef`/`EnemyDef`/`UpgradeDef`/`RegionDef` — **L1 record types that do not exist at M0/M1**.
   `10` §11's own hard rule 1 says such an interface is *"the design is wrong"*: hoist the type down
   or split the interface — and `ContentRegistry` (L1, `10` §3.2, `02` §2.1 line 67) **is** that
   split. **Do not declare, implement, or import `ContentReader`**, and do not build a
   method-per-kind view "for convenience". The seam M1 takes is `content: ContentRegistry`, exactly
   as M0 Task 5 shipped it. If a design line seems to require `ContentReader`, that is `Q-19` —
   report it rather than satisfying it (`AGENTS.md` §8).
3. `World` holds `02` §2.2's fields. Build the aggregate as that table describes; a field with no
   owner is a defect.
4. `stepSimulation` advances **whole ticks only**; the accumulator is L3's and is **not** sim state
   (`02` §3.1). `dtTicks` is a tick count, not seconds.
5. **No DOM, no WebGL, no timers.** The sim must construct and step under Vitest with no browser.
6. `src/sim/index.ts` is the public barrel. It must export what `10` §3.2's public-exports column
   lists for `sim` — read that column, do not guess.

**Tests (TDD).** A sim constructs from injected fixtures and steps N ticks with no DOM; two sims
from the same seed and deps produce the same tick count and no cross-talk; `stepSimulation` with a
`dtTicks` of 0 is a no-op.
**A test that never steps the world and still passes is a defect.**

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste the `charter` §2.6 signature block **and** your implementation side by side, showing they
  match; state the section you read it from.
- Paste a test that constructs and steps a sim with **no jsdom, no WebGL** — the vitest output
  proving the environment.
- `grep -rn "document\.\|window\.\|three\|react" src/sim/` returns nothing (or explain each hit).

---

## Task 4: `SystemRegistry` with 100-spaced ordering keys

**Depends on:** Task 3.
**Write scope:** `src/sim/systems/registry.ts`.
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T4.

**Goal.** Data-registered systems, sorted by integer order key.

**Requirements.**

1. Read `02` §5.1/§5.2 and `charter` §2.4. Encode the `SystemDef` shape from `02` §5.1.
2. **Ordering keys are spaced by 100** (`02` §5.2) so a system can be inserted between two others
   without renumbering. **Tie-break is ascending `id` lexicographic** — encode it, do not leave the
   order partial. Determinism depends on a total, stable order (`01` `R-16.4`).
3. **Registry validation** per `02` §5.2: assert no two systems share an `order`, and every
   `SystemId` appears exactly once. This is a build-time/load-time check, and a failure must name
   the offending id.
4. `phaseMask` encodes which session phases run each system (`01` `R-14.3`) — read that rule's
   matrix; do not invent a mask.
5. **Adding a system is a new file plus one registry line** (`charter` §2.4, `02` §5.6). No
   `switch` on a system id anywhere; no system may be special-cased in the scheduler.
6. M1 registers the systems the milestone actually has. **Do not scaffold the fifteen systems of
   `02` §5.3** — that list is the finished game's order, and `AGENTS.md` §5 forbids placeholder
   modules for later milestones. Register what exists and say which of §5.3's rows are absent.

**Tests (TDD).** The validator rejects a duplicate `order` and a duplicated `SystemId`; the
tie-break produces a deterministic order for two systems sharing an order; execution order matches
ascending `order`.
**The validator test must fail if the duplicate check is deleted.**

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste the validator test failing with the check removed, then passing.
- State, for each system you registered, the `02` §5.3 row it corresponds to — and **list the §5.3
  rows you did not register, with the milestone that owns each.** An unexplained gap is a defect.
- Paste the registry file's measured line count (`wc -l`).

---

## Task 5: The named RNG streams with per-stream state

**Depends on:** Task 2.
**Write scope:** `src/core/rng/**`, `src/sim/**` consumers.
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T5.

**Goal.** The named streams of `01` `R-16.1`, each an independent PRNG with its own state.

**Requirements.**

1. **Look the stream set up in `01` `R-16.1` and `02` §7.1 — never restate it from this brief.**
   `02` §7.1 has the table of indices, names and consumer classes. The *set* is the rulebook's, not
   M1's.
2. Each stream is an **independent PRNG instance with its own state** — not one generator with
   offsets.
3. **Seeding** per `01` `R-16.1` / `02` §7.2's formula from `runSeed`. Derive the constants from
   the rule; do not transcribe a magic number from any prose.
4. **One consumer class per stream** (`01` `R-16.2`). No two system classes share a stream; **no
   author may merge streams "to save memory"**. State in a comment which class owns which stream.
5. Per-stream state must be **independently addressable** for hashing (Task 6) and readable for the
   dev overlay (Task 9).
6. `src/core/rng/**` is L0: it declares the `Rng` **type** M0 froze and implements the PRNG. **Check
   what M0's Task 3 declared in `src/core/rng/**` before writing** — do not redeclare `Rng`.
7. Seeding must be reproducible: same `runSeed` → same stream states, asserted.

**Tests (TDD).** Same seed → identical draw sequence per stream; **different streams do not share
state** (draw from one, assert the others' state is unchanged); a stream's state advances only on
its own draws; the seed formula reproduces a pinned expected state for a fixed `runSeed` (a
**golden value**, so a change to the seeding formula fails).
**The independence test must fail if the streams are implemented as one shared generator.**

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste the independence test failing with a shared-generator implementation, then passing.
- State the `01` `R-16.1` line you read the stream set from, with the command you used to read it.
- Paste the pinned seed→state golden test.
- Confirm no `Math.random` anywhere: `grep -rn "Math.random" src/` returns nothing.

---

## Task 6: `stateHash()` over every `=hashed` field

**Depends on:** Task 2, Task 5.
**Write scope:** `src/sim/hash/**`.
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T6.

**Goal.** The 64-bit replay hash, over exactly what `01` `R-16.5` names.

**Requirements.**

1. **Close `REVIEW-FINDINGS` S8 first.** `15` §5 M1's "Known defect to close here" names it: `02`
   §7.4's `=hashed` list once omitted five live component stores, so a hash built on the old list is
   blind to portal charge, hazard cadence, i-frames and knockback immunity. **Read `02` §7.4's
   current store-by-store table (21 of 21) and hash from that**, not from memory. **`02` §7.4 is the
   owner of the `=hashed` list** — if it and the code disagree, the doc wins (`AGENTS.md` §1).
2. Hash **in `R-16.5`'s order**: tick; component stores in ascending entity-index order, only
   `=hashed` fields; run-state enum; player level and XP; the four gameplay stream states. Read the
   rule for the exact contents and the algorithm.
3. **Only fields declared `=hashed`.** Interpolation buffers, derived caches, metrics and cadence
   watermarks are excluded per `02` §7.4 — read its exclusion list.
4. **Deterministic iteration.** Ascending entity-index order, never object-key or `Set`/`Map`
   iteration order (`AGENTS.md` §4). A store added later **must** be given a `=hashed` decision in
   the same change (`02` §7.4's closing rule) — an unclassified store is a hash blind spot.
5. **The `=hashed` marking mechanism is Deferred item 1** (`02` §7.4) and its documented default is
   a parallel `hashedFields` manifest per store. **M1 must implement the documented default or
   record why it chose otherwise** (`AGENTS.md` §8). Do not leave the mechanism undecided silently.
6. **The mutation test is the point.** A deliberately mutated hashed field must change the hash; a
   mutated *non-hashed* field must **not** (that is the other half of the same rule). `14` §6 owns
   this test and `15` §5 M1's gate depends on it.

**Tests (TDD).** Two identical sims hash identically; a mutated `=hashed` field changes the hash;
**a mutated non-hashed field (`Transform.prevPos`, `Target.lastThinkTick`) does *not***; the
hash is not a constant (mutating the tick changes it).
**A `stateHash()` returning a constant must fail the suite** — that is the gate's vacuity control.

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste the mutation test output: hashed field mutated → **different** hash; non-hashed field
  mutated → **same** hash. Both directions are required.
- State where the `=hashed` list lives (`02` §7.4) and paste the command you read it with.
- For each of `02` §7.4's 21 stores, paste the row that classifies it as hashed or not — and confirm
  none is unclassified.
- State the marking mechanism you implemented and the Deferred-item-1 default you matched or
  diverged from, with the reason.

---

## Task 7: `PoolRegistry` with the reset-on-acquire contract

**Depends on:** Task 2.
**Write scope:** `src/sim/ecs/pools/**`.
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T7.

**Goal.** `13` §5.2's pooling contract, safe to reset on release.

**Requirements.**

1. Read `13` §5.1/§5.2 and §5.5. **The capacities are the design's** — do not raise a cap in code
   to make something work (`AGENTS.md` §4). Look each up.
2. **Reset-on-acquire contract** (`13` §5.2): every pooled object is fully reset before reuse, and
   release returns it to the pool. A missing `reset()` line is the defect the leak test catches.
3. **A hot path is any code reached from the fixed-timestep update or the render loop; no
   allocation there** (`AGENTS.md` §4). Acquire/release must not allocate.
4. Overflow must be handled per `13`'s overflow policy — read it; do not silently drop or grow.
5. The pool-invariant test is **gate Part 2** (`15` §5 M1): allocate, release everything, assert
   pool length and zero live objects.

**Tests (TDD).** Allocate every slot, release all, assert pool length is restored and zero live
objects remain; **acquire → dirty arbitrarily → release → re-acquire → field-for-field equal to a
pristine instance** (`14` §9's round-trip test, the one that catches a missing `reset()` line).
**Deleting a pool's `release` body must make the round-trip test fail** — that is `AGENTS.md` §4's
operational definition, not a stylistic preference.

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste the round-trip test failing with `reset()` deleted, then passing restored.
- Paste the pool-invariant test output (allocate, release all, assert length + zero live).
- Paste each pool's capacity **and the `13` section it came from** — a capacity with no owner is a
  defect.
- Confirm acquire/release allocate nothing: state how you checked.

---

## Task 8: Replay harness — tape load, replay, hash compare

**Depends on:** Task 6, Task 3.
**Write scope:** `tests/determinism/**`, `tests/fixtures/replays/**`.
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T8.

**Goal.** Two runs, same seed, same tape, identical hash — and the tape format locked.

**RESOLVED at 10:22 — M0 Task 6 landed all seven pieces; read this before dispatch.**

> **Updated 2026-10-31 10:22.** M0 Task 6 reported `DONE_WITH_CONCERNS` and its worktree
> (`HORDEN.wt/task-6` @ `7b28141`) now holds **all seven of `14` §3's pieces**, including both this
> task consumes:
>
> | Piece | Path | State now |
> |---|---|---|
> | Headless sim factory | `tests/harness/make-sim.ts` | **A typed shell that *throws* a named "not available until M1" error** — `SimHarnessOptions`, `Difficulty` and the return shape are declared; the body is M1's |
> | Input-tape recorder + player | `tests/harness/tape.ts` | **Implemented** — `record`, `play`, `encodeTape`, `decodeTape`, `InputTape`, `TapeHeader` |
>
> **So both cases below resolved to the good branch.** Details that matter to this task:
>
> - **`make-sim.ts` throws rather than returning a stub, deliberately** — *"A fake sim would let M1's
>   tests build on a lie (`AGENTS.md` §5 — no fake functionality)."* **M1 Task 8 replaces the throw
>   with the real body**; its declared types are already `02` §10.1's shape, so call sites need no
>   change.
> - **The tape format is already concrete**, and Task 6 flagged it for M1's review rather than
>   leaving it open: a little-endian blob of `MAGIC('HRDT') + u16 FORMAT_VERSION + u32 runSeed +
>   length-prefixed contentVersion + expectedHash (two u32) + u32 frameCount + frames`, each frame
>   `f64 move.x, f64 move.y, f64 aimYaw, f64 aimPitch, u16 buttons, u16 pressed, u32 seq`.
>   **M1 Task 8's job is to confirm or supersede this before the first golden tape.** Verified sound
>   as it stands: `move` is `Vec2` (floats) and `f64` is the right width for bit-exact replay, and
>   the magic+version header makes an old format **fail loudly** rather than be misread — which is
>   what `02` Deferred item 5's open question needed.
> - **`rng-fixture.ts` contains a fixture-local PRNG that is *not* `R-16.1`'s seeding.** Task 6 says
>   it should be **re-pointed at `core/rng`'s real factory when M1 lands it** and the local `mix64`
>   deleted, *"so the fixture and the sim share one seeding implementation."* **That is M1 Task 1/2
>   work, and it is a determinism-critical de-duplication — do not let two seeding implementations
>   coexist past M1.**
>
> **Retained below as the pre-dispatch reasoning**, because the same check applies if any of this is
> reverted:

The original two cases, and why they had different answers:

> `M0-tasks.md` Task 6, requirement 1
> *"Create the pieces as declarations and stubs that compile — the sim they wrap (`createSim`) does
> not exist until M1, so **`make-sim.ts` is a typed shell at M0**."*

| Piece | Path | State when M1 Task 8 starts | Why M1 Task 8 needs it |
|---|---|---|---|
| Headless sim factory | `tests/harness/make-sim.ts` | **A typed shell, by design** — M0 cannot implement it, because `createSim` does not exist until M1 | `makeSim(opts)` → `step(n, tape?)`, `hash()`, `read`, `drainEvents()`; the harness API `14` §3 names for `02` §10.1 |
| Input-tape recorder + player | `tests/harness/tape.ts` | Depends on Task 6's judgement; **may not exist at all** if Task 6 reports it as unlandable | `record(fn)` / `play(tape)` / `loadTape('.bin')` / `saveTape()` — **the module whose format Task 8 locks** |

**So there are two distinct cases, and they have different answers:**

- **`make-sim.ts` exists as a shell.** M1 Task 8 **fills in the shell's body** — that is M1's job,
  because M1 is the milestone that makes `createSim` exist. **This is not scope violation**; the
  declaration is M0's and the implementation is M1's, which is exactly the hand-off Task 6
  requirement 1 describes. **Confirm the shell's signature matches `14` §3 before wrapping it**; if
  M0's shell and `14` §3 disagree, `14` §3 wins and the doc/SDK mismatch is reported, not silently
  conformed to.
- **`tape.ts` does not exist.** Task 6 requirement 7 explicitly permits reporting a piece as
  unlandable rather than fabricating a stub, so **absence is a legitimate M0 outcome here.** M1
  Task 8 then **reports it as an M0.5 item** — `tests/harness/**` is not in `15` §5 M1's write scope
  — rather than creating the file itself.

**Check the state before writing anything** (`ls tests/harness/`) and report which case holds.

**Requirements.**

1. **Lock the tape format here.** Three documents own pieces of this and are cited precisely, because
   a name-citation rots silently (`15` Deferred item 9's own reasoning):
   - **`02` Deferred item 5** — *"Replay tape file format and location. §10.3 shows
     `fixtures/replays/*.bin`; the encoding (struct-packed vs JSON) is not fixed.
     `[DEFAULT — OPEN-QUESTIONS]` struct-packed binary under `fixtures/replays/`."* **This is the
     open decision M1 closes.**
   - **`14` §3** — the tape's *owner module* is `tests/harness/tape.ts`: *"`record(fn)` captures
     `InputFrame`s by `seq`; `play(tape)` feeds them tick-by-tick through `step(1, frame)`.
     `loadTape('.bin')/saveTape()` … (format per `02` Deferred item 5 … struct-packed binary)."*
   - **`14` Deferred item 2** — the same deferral recorded consumer-side: *"`02` Deferred item 5
     leaves the encoding open; §6 assumes struct-packed binary under `tests/fixtures/replays/`. …
     **Needs a decision** if a JSON form is preferred for reviewability of hash changes."*
   **The first committed tape is the lock** (`M1-headless-deterministic-engine.md` §6). **Check
   whether M0 Task 6 landed `tests/harness/tape.ts` first — it is M0's file** (`M0-tasks.md` Task 6
   requirement 1 lands `14` §3's seven shared pieces); M1 fills in the format, it does not re-create
   the module. Record the format decision where `02` Deferred item 5 says it belongs, in the same
   change (`AGENTS.md` §5).
2. The tape stores what `02` §7.3 names: `runSeed`, content version string, the ordered
   `InputFrame` sequence keyed by `seq`, and the run-start config. **The four gameplay stream
   states are reconstructed by replay, not stored** (`02` §7.3) — storing them would defeat the
   harness's purpose.
3. The harness loads a tape, drives `stepSimulation`, and compares `stateHash()` across two runs.
4. **The gate's vacuity control belongs here** (`15` §5 M1): a third run with a mutated tick must
   produce a **different** hash. Without it the gate passes on a constant hash.
5. `14` §3's two binding rules for fixtures: a test never depends on wall-clock time, and never on
   unseeded randomness. Use M0's Task 6 harness pieces where they exist — check before writing.
6. `tests/fixtures/replays/**` holds the tapes. Keep them small and deterministic.

**Tests (TDD).** Two replays of one tape hash identically; a mutated tick produces a different
hash; a tape with an extra input frame diverges (proving inputs are actually consumed).
**A harness that passes when `stepSimulation` is never called is a defect.**

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste all three gate runs: run A, run B (**identical hash**), mutated tick (**different hash**).
- Paste the tape format you locked, the `14` Deferred item 2 default you matched or diverged from,
  and where the decision was recorded.
- Paste `ls -la tests/fixtures/replays/` with measured byte sizes.
- State the tape's byte layout and how a reader reconstructs stream state by replay.

---


## Coordinator addendum — verified facts to save you time

These were **measured on merged `dev` (`d307d16`) by the coordinator**. Do not re-derive them; do
confirm them if you rely on one.

**1. The deps fixture you need already exists.** `tests/unit/sim/bootstrap.test.ts` has a complete
`deps()` helper (`rngFactory()`, `createFixedClock()`, `createFixtureSpec().build()`, `capturingSink()`)
and `NEUTRAL_INPUT`. **Read that file first** — reuse its fixture shapes rather than inventing new ones.

**2. `stateHash`'s signature is `stateHash(world: World, progression: { level: number; xp: number })`.**
It is **not** `stateHash(world)`. Player level/XP have no field in `World` yet (`02` §2.2 has no
progression row), so T6 took the smallest reversible option per `AGENTS.md` §8 and passes them
explicitly. **Your replay test must pass them.** Add one line in your report saying whether you think
that signature is right for a replay harness, since you are the first real consumer.

**3. `createSim` requires a real `SimDeps`.** A bare `createSim({} as never)` throws
`Cannot read properties of undefined (reading 'runSeed')` — verified. Build deps, do not stub them away.

**4. The suite you are writing is currently empty, and `AGENTS.md` §10 says so.** The determinism row
reads *"wired-but-unproven"* and states `tests/determinism/**` is empty until you land it. **When your
suite exists, that row must be amended in the same change** (`AGENTS.md` §5) — the row should describe
what you actually built. `pnpm run test:determinism` is the command.

**5. `pnpm run lint` now also runs `prettier --check .`** (landed by T12). So a formatting slip fails
`lint` — run `pnpm exec prettier --write .` before reporting.

## Task 9: Dev mode, core half — overlay, hash-diff, fixture loader, step controls

**Depends on:** Task 3, Task 8.
**Write scope:** `src/ui/debug/**`, `src/app/dev/**`.
**Plan ref:** `M1-headless-deterministic-engine.md` §4 T9, `15` §3.2.

**Goal.** The dev overlay and its controls — a debug surface, not a game surface.

**Requirements.**

0. **Path gap — read `OPEN-QUESTIONS.md` `Q-18` first.** `src/ui/debug/**` and `src/app/dev/**` are
   named in `15` §5 M1's write scope, but **neither subtree appears in `10` §3.1**, the
   authoritative path source every milestone scope is derived from (`grep -n "ui/debug\|app/dev"
   docs/design/10-modules.md` returns nothing). This is the same defect class `15` §4.1 was written
   to close — it FIXED three invented paths at M2/M3/M5 and did not check M1's two. **M1's default,
   recorded in `Q-18`: create both as ordinary children of the existing L5 `ui/` and L6 `app/`
   paths** (smallest reversible option, `AGENTS.md` §8; changes no layer and no boundary rule). If
   `10`'s owner rules otherwise before this task is dispatched, `Q-18`'s answer supersedes this note.
1. Read `15` §3.2 in full; its hard constraints bind every line of `src/ui/debug/**` and
   `src/app/dev/**`. Read `13` §11.3 for the perf overlay's rows.
2. **The overlay is DOM/HTML, not R3F** (`15` §5 M1's Non-goals) — precisely so it can exist five
   milestones before the renderer. **M1 must not write `src/render/**`.**
3. `15` §3.2's three hard constraints, each independently testable:
   - It must **not** be a back door into `sim`. Debug reads go through the **same L5 view-model**
     every other UI surface uses (`AGENTS.md` §3). **UI reads a render-layer view-model published at
     most once per frame — never the sim directly.**
   - It must **not** feed state back into the sim. Debug stepping **drives**
     `stepSimulation(sim, dtTicks, input)`; it never mutates sim state.
   - Every affordance is **manufactured input or observation**, never a gameplay shortcut that
     skips a rule.
4. Deliverables per `15` §3.2: tick counter, current state hash, the named stream states (Task 5),
   per-system timing against `13` §3's budget, entity/pool counts against caps, and the **hash-diff
   view** — which "names the first diverging field between two tapes" (`15` §3.2, `15` §11.4 step 5).
5. Fixture loader, plus step/pause/advance controls (`15` §5 M1), at `src/app/dev/**`.
6. **Gating:** `15` §3.2's mechanism is `[DEFAULT — OPEN-QUESTIONS]`, narrowed by M0's Task 7
   decision (`DECISIONS-REGISTER.md` `D-11`): the single-input default, a build-time flag for heavy
   instrumentation plus a narrow read-only overlay behind a URL parameter. **Read `D-11` before
   choosing**; do not invent a third mechanism. The overlay's *shape* and the exit gate are
   mechanism-independent (`15` §3.2 FIX 8).
7. **`src/app/**` is partitioned** (`15` §6): M1 writes `src/app/dev/**` only, and edits
   `src/app/main.tsx` **only to add a mount, never to restructure**. **M1 must not write
   `src/app/App.tsx`, `src/app/routes/**` or `src/app/run/**` — those are M7's.**
8. Per `AGENTS.md` §5, an unfinished affordance ships **visibly disabled and labelled**, or it does
   not ship. A control that renders but does nothing is fake functionality.

**Tests (TDD).** The overlay renders under the dev flag; the hash-diff view **localises a
deliberately corrupted tick to the right field and system**; the production build **contains no dev
overlay — asserted by grepping the built output for the flag, not by inspection** (`15` §5 M1).
The diff test must fail if the diff returns a constant "no divergence".

**Acceptance check.**
- Three commands exit 0; paste them.
- Paste the diff-view test: a corrupted tick localised to the **right field and system**.
- Paste the production-bundle assertion: `pnpm run build` then a **grep of `dist/`** for the dev
  flag, with the output showing absence. Grepping the source is not this check.
- Paste evidence the overlay reads the view-model and not the sim (the import graph or the
  depcruise row).
- Confirm no forbidden path was written: paste `git status --porcelain` and show no
  `src/render/**`, `src/app/App.tsx`, `src/app/routes/**` or `src/app/run/**`.

---

## Order and dependencies

**T1 ∥ T2 → T3 → {T4, T5} → T6 → T8 → T9**, with **T7** parallel to T6/T8.

Four facts force this order (`M1-headless-deterministic-engine.md` §5): T1 before T3 (the
accumulator T3 drives); T5 before T6 (the hash covers the stream states); T6 before T8 before T9
(the harness compares hashes, and the overlay diffs them); T1 ∥ T2 and T4 ∥ T5 and T7 are disjoint
**by file path**, which is the only disjointness that counts (`15` §8 rule 6:
*"Disjointness is a property of file paths, not layer names."*).

**Concurrency.** `AGENTS.md` §2 caps delegated workers at 4 in flight. `15` §8's cap override was
recorded as **unauthorised** (`DECISIONS-REGISTER.md` `D-8`) — so the cap applies unless the owner
lifts it again in this session.

**Review.** One change is authored once and reviewed once by a session that did not author it
(`AGENTS.md` §2). A reviewer is fresh, receives only the diff, the rule IDs and the acceptance
criteria, and must return a verdict per criterion plus at least one finding.

---

## Tests this milestone adds

Per `14` §2's taxonomy kinds: unit tests for the accumulator, ECS handles and stores, the RNG
streams, the registry validator and the pools; integration tests for `createSim`/`stepSimulation`;
the determinism suite at `tests/determinism/**` (the gate); the hash-mutation test (`14` §6,
stage 3); and the pool-invariant test (`14` §9).

**`14` §15.6: M1 is the only milestone with no browser surface, and that is not a gap.** *"This
section deliberately invents no browser gate for M1, and a future reader should not 'close the gap'
by adding one."* The headless suite's output is M1's evidence. M1 is reported as
**"complete-sim / unverified-render"** only if claimed as visually delivered, which `15` §3.1 does
not claim.

---

## What M1 blocks

M2–M5 (`15` §5 M1). M1 is a **serialization point**: it holds `src/services/clock/**`,
`src/core/**`, `src/content/registry/**` and `src/app/dev/**`, and M0 → M1 is a total order
(`15` §6). **No other milestone may start until M1's gate passes.**