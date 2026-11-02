# M7.5 Job 3 — `sim.hotPathAllocs`: DELETED

**Author:** `w3-job3-hotpathallocs` (W3), for `task-3`.
**Base revision:** `a6dc76b05a3ac0b685c565456768693ea913920b` (branch `dev`, tree clean at dispatch).
**Gate:** G3 — *"`sim.hotPathAllocs` real or deleted, with line numbers."*
**Outcome chosen:** **B. DELETE**, under `AGENTS.md` §5 (no fake functionality).

> **This is a worker's self-report.** Per `AGENTS.md` §6 and `DEPENDENCY-GRAPH.md` rule 4, every
> count and line below is re-measurable and is intended to be re-measured by the coordinator.
> The commands are given with each claim so the check is independent of this file.

---

## 1. The decision, and the argument for it

`sim.hotPathAllocs` was declared (`perf-counters.ts:66`), initialised to `0` (`:118`), given a
setter (`:133`), named in the key list (`:94`), and read in two snapshot copies (`:149`, `:232`).
**Nothing ever wrote it.** It was structurally always zero, so `13` §6.3's gate A9
(`sim.hotPathAllocs === 0`) could only ever report the literal it was initialised with.

`AGENTS.md` §5 is explicit: *"Never add a button, screen or flag that appears to work but does
not… a number that is structurally always zero is worse than no number, because it reads as
evidence."* The kickoff states the same for this specific field. **A counter that measures
nothing is fake functionality; it is deleted rather than left in place.**

**The two findings that make "delete" the correct choice rather than "wire it up":**

**Finding 1 — the setter has no production caller.** The counter could not have been reporting
anything, because no code in the tree ever called its only write path:

```
$ git grep -n "setHotPathAllocs" -- 'src/**' 'tests/**'
```

At `a6dc76b` (before this change): three hits inside `perf-counters.ts` itself (the interface
declaration, the store method, the sink facade delegation), one `perf-runtime-guard.test.ts:81`
key-list constant, and one `perf-read-guard.test.ts:102` legal-write control string. **No caller.**
`git grep` over tracked paths is used deliberately: a hand-filtered `grep -rn` applies its
exclusions silently, and a count whose scope is applied silently is not reproducible (G4).

**Finding 2 — the gate that was supposed to drive it does not exist.** `09-presentation.md:178`,
`13-performance.md:481` and `14-testing.md:680` all name the same test as the A9 gate:

```
$ ls -la tests/perf/
-rw-r--r--  1 kylewang  staff  113 Oct 31 10:22 .gitkeep

$ ls tests/perf/allocation-guard.test.ts
ls: tests/perf/allocation-guard.test.ts: No such file or directory
```

**The directory exists; the designed gate file inside it does not.** (Stated precisely: an earlier
draft of this report said "`ls tests/perf/` → no such directory", which is false — the directory
exists and holds a `.gitkeep`. The correct claim is the narrower one, and it is the stronger
statement about intended-but-unbuilt.) So A9 was not merely reading a hardcoded `0`; it was
reading a hardcoded `0` **through a gate that was never built**.

**Wiring it up was not available to this seat.** Making the counter real requires an allocation
observer *inside* `src/sim/**` — that is W1's and W2's scope, not W3's, and the brief forbids W3
writing `src/sim/**`. This seat therefore does not guess at that interface; it reports the
deletion, which is legal, reversible, and removes the false evidence.

**What replaced it is a real instrument, not silence.** Every hot-path allocation actually *found*
in this project — `writeTarget` F1 (1.00 fresh object per resolving request per tick),
`TransformStore.moveTo`/`setFacing`, and `stage-system.ts`'s `playerPositionFor` — was found and
closed **at the primitive**, by an instrument wired to real code:

| Instrument | Covers | Bites both directions |
|---|---|---|
| `tests/unit/combat/target-store-no-alloc.test.ts` | `Target` writes | yes (counts distinct objects handed to `set`) |
| `tests/unit/combat/targeting-no-alloc.test.ts` | the targeting path | yes |
| `tests/unit/movement/hot-path-allocation.test.ts` | `playerPositionFor` | yes (structural + runtime, against a reconstructed pre-fix body) |

`target-store-no-alloc.test.ts:16` records the reason in its own header: the M7 re-review measured
the allocation and **"nothing failed: `sim.hotPathAllocs` is hardcoded `+= 0`"**. The counter was
never the instrument that caught anything. The instruments that did are untouched by this change.
---

## 2. The guard: named, and why it was not enough

The brief required naming the file that actually scans `src/sim/**`, rather than assuming the
guard is absent because the counter is.

**`tests/architecture/perf-write-only.test.ts` is that file.** Its `it` at line 22 — *"no src/sim
source reads a perf counter"* — calls `sourceFiles("src").filter((f) => f.startsWith("src/sim/"))`
and runs `detectCounterReads` (defined in `tests/architecture/perf-write-only.ts`) over every
match. It is a real guard, and it is proven non-vacuous by its own red-direction test.

```
$ git grep -n "src/sim/" tests/architecture/perf-write-only.test.ts
perf-write-only.test.ts:24:      .filter((f) => f.startsWith("src/sim/"))
perf-write-only.test.ts:75:      .filter((f) => f.startsWith("src/sim/"))
```

**All seven `hotPathAllocs` hits in `tests/architecture/`, classified** (the brief's own warning
that most of them are not guards):

| File:line | What it is | A guard? |
|---|---|---|
| `perf-read-guard.test.ts:35` | test-fixture source string (computed-key evasion) | no |
| `perf-read-guard.test.ts:48` | test-fixture source string (spread evasion) | no |
| `perf-read-guard.test.ts:83` | test-fixture source string (helper-read evasion) | no |
| `perf-write-only.ts:25` | **key-list constant** in the detector | no |
| `perf-write-only.test.ts:36` | test-fixture source string (planted read) | no |
| `perf-write-only.test.ts:42` | assertion on that fixture's text | no |
| `perf-runtime-guard.test.ts:39` | **key-list constant** (cast-probe names) | no |

**Not one of the seven was a guard over the WRITE side.** `perf-read-guard.ts` drives the real
`tsc` over evasions and `perf-write-only.ts` scans `src/sim/**` text — both enforce the *read*
direction (`R-16.3`: sim must never read a counter). **No guard can see a counter that is never
written**, because the absence of a write is not a syntax the read-guards look for. That is
precisely why Job 3 was not closed by anything already in the tree, and why naming the file
matters: the check exists, it is well built, and it enforces the opposite property.

### 2.1 Both-directions evidence for the guard I changed

`perf-read-guard.test.ts:102`'s `perf.setHotPathAllocs(0)` was part of the **"legal write"
control** — the over-broad direction, proving the sink does not reject sanctioned writes. With the
setter deleted that line cannot compile, so the control was **rewritten, not removed** (removing it
would have silently dropped the guard's over-broad direction — the `AGENTS.md` §6 failure mode).

The rewritten control still bites. Demonstrated by driving it RED:

```
# control as shipped (four legal setters)        -> PASS
# control + a DIRECT read `perf.activeEntities`  -> FAIL
AssertionError: a legal write was rejected:
```

| Direction | Input | Result |
|---|---|---|
| over-broad | the four legal writes | **PASS** (green) |
| over-broad | those writes **+ a direct counter read** | **FAIL** (red) |

**Both directions, on the changed test.** A control that could not fail would have been a §4
vacuity defect introduced by this very change.

---

## 3. The stress-scene sites, and the three rows reproduced

The brief named two sites for G3's enumeration: `stress-scene.ts:391` (the tree's only executable
`+= 0`) and `stress-scene.test.ts:144` (the assertion reading it). **Both were reproduced before
being relied on**, rather than taken from the brief's prose.

Command, each row (`a6dc76b`):

```
$ pnpm exec vitest run tests/unit/spawn/stress-scene.test.ts
```

| # | The line | Result | Meaning |
|---|---|---|---|
| 1 | **as written** (`hotPathAllocs += 0;`) | **PASS** — 8 passed / 8 | the tree's status quo |
| 2 | changed to `hotPathAllocs += 3;` | **FAIL** — `AssertionError: expected 23400 to be +0` | it is **not blind** |
| 3 | the `+= 0` **deleted** | **PASS** — 8 passed / 8 | **§4 vacuity** |

**The 23400 arithmetic, pinned rather than assumed.** 7200 measured ticks × 3 = 21600, which does
**not** match the observed 23400 — so the naive reading of the row is wrong. The `+= 0` sits inside
the loop at `stress-scene.ts:307`:

```
$ grep -n "totalTicks = warmupTicks" tests/unit/spawn/stress-scene.ts
307:  const totalTicks = warmupTicks + measuredTicks;
```

`warmupTicks` = 10 s × 60 = **600**; `measuredTicks` = 120 s × 60 = **7200**. The loop runs
600 + 7200 = **7800** ticks, and **7800 × 3 = 23400** — exactly the observed value. The `+= 3` was
executed in the warmup ticks too, above the measured-window sampling. Stating the figure with its
mechanism is what makes row 2 evidence rather than a coincidence.

**What rows 1–3 prove, stated exactly.** The assertion *can* fail on a changed value, so it is not
blind. What it *cannot* do is distinguish a clean hot path from an unmeasured one: **row 3 shows it
stays green when the implementation is deleted.** That is `AGENTS.md` §4's shape verbatim — *"a
test that still passes when the implementation body is deleted."*

### 3.1 Disposition of `stress-scene.test.ts:144` — **FIXED**

The assertion is gone, together with the field it read. It could not be repaired in place: there is
no honest value to assert, because nothing measures allocations on that path.

The test was **rewritten, not deleted**, because half of it was never vacuous. Lines 149–152
(`measuredTicks`, `head.tick`, `tail.tick`) are a genuine liveness control — they prove the window
actually ran, which is the assertion that stops a "zero over an empty loop" reading from passing.
That control survives at `stress-scene.test.ts:160`, renamed *"13 §10: the measured window actually
ran (non-vacuity control)"*, with two assertions added so a degenerate empty scene cannot satisfy it:

```
expect(r.head.enemiesAlive).toBeGreaterThan(0);   // the arena is populated
expect(r.peakProjectilesAlive).toBeGreaterThan(0); // the load is real
```

**The rewritten test was itself driven RED in both directions** (§2.1's bar, applied to a test this
change authors):

| Counterfactual | Result |
|---|---|
| claim the window ran `0` ticks | **FAIL** — `expected 7200 to be +0` |
| claim >999999 enemies alive | **FAIL** — `expected 250 to be greater than 999999` |
| as shipped | **PASS** |

So the replacement control is not a weaker test that happens to pass — it fails when either half of
its claim is false.

---

## 4. The diff, with line numbers

```
$ git diff --stat
 src/core/perf/perf-counters.ts                | 46 +++++++++++++--------------
 tests/architecture/perf-read-guard.test.ts    |  7 ++--
 tests/architecture/perf-runtime-guard.test.ts |  8 ++---
 tests/architecture/perf-write-only.test.ts    |  9 ++++--
 tests/architecture/perf-write-only.ts         | 22 ++++++++-----
 tests/unit/core/perf-counters.test.ts         | 22 +++++++++----
 tests/unit/spawn/stress-scene.test.ts         | 39 +++++++++++++++++------
 tests/unit/spawn/stress-scene.ts              | 16 ----------
 8 files changed, 94 insertions(+), 75 deletions(-)
```

**Every file is inside W3's declared scope.** No `src/sim/**` file was written; no
`tests/headless/**` file was written.

### 4.1 Deletion sites in `src/core/perf/perf-counters.ts`

| Site (at `a6dc76b`) | Was | Now |
|---|---|---|
| `:66` | `hotPathAllocs: number;` in `PerfCounters` | removed |
| `:85` | `setHotPathAllocs(value: number): void;` in `PerfCounterSink` | removed |
| `:94` | `"hotPathAllocs",` in `PERF_COUNTER_KEYS` | removed |
| `:118` | `hotPathAllocs: 0,` store initialiser | removed |
| `:133-135` | `setHotPathAllocs` on `PerfCountersStore` | removed |
| `:149` | `hotPathAllocs:` in `snapshot()` | removed |
| `:198-200` | `setHotPathAllocs` in the sink facade | removed |
| `:217` | `hotPathAllocs: 0,` in `createPerfCounters()` | removed |
| `:232` | `hotPathAllocs:` in `snapshotPerfCounters()` | removed |
| header | "five `void` setters" ×2, `13` §11.1 subset text | corrected to four; §5 rationale recorded |

The file header now carries the deletion rationale, citing `AGENTS.md` §5, so the next reader sees
*why* the field is absent rather than re-adding it.

### 4.2 Test and guard sites changed

| File:line | Change |
|---|---|
| `perf-read-guard.test.ts:102` | control's `setHotPathAllocs(0)` removed (setter gone) |
| `perf-read-guard.test.ts:35,48,83` | evasion fixtures re-pointed to `poolGrowthEvents` |
| `perf-runtime-guard.test.ts:34-40` | cast-probe key list 5 → 4 keys |
| `perf-runtime-guard.test.ts:80` | `"setHotPathAllocs"` removed from the sink-key assertion |
| `perf-write-only.ts:20-32` | key list **derived** from `@/core/perf`, not hand-copied |
| `perf-write-only.test.ts:33-46` | planted-read fixture re-pointed to `poolGrowthEvents` |
| `perf-counters.test.ts:21-39` | `toContain` list → **exact set** + explicit `not.toContain` guard |
| `stress-scene.ts:229,310,391,410` | field, local, the `+= 0`, and the return entry — all removed |
| `stress-scene.test.ts:137-153` | rewritten as the non-vacuity control (§3.1) |

**`perf-write-only.ts`'s key list is now derived, and that is a fix, not tidying.** It was a second
hand-maintained copy of `core/perf`'s `PERF_COUNTER_KEYS` — `AGENTS.md` §1 gives a shared artifact
one owner and says the owner wins. Deriving it means a counter added or removed at the owner is
policed here in the same change, with no second edit and no silent divergence.

### 4.3 Proof the deletion is enforced, not merely applied

The closure test is whether the fake counter can come back unnoticed. `PERF_COUNTER_KEYS` is now
asserted as an **exact set**, so re-adding a key fails:

```
# counterfactual: re-add "hotPathAllocs" to PERF_COUNTER_KEYS
× starts every named counter at zero
  AssertionError: hotPathAllocs must start at 0: expected undefined to be +0
× names the counters 13 §11.1 measures that M2 can produce
  AssertionError: expected [ 'activeEntities', …(4) ] to deeply equal [ 'activeEntities', …(3) ]
Tests  2 failed | 3 passed (5)

# as shipped
Tests  5 passed (5)
```

Both directions. The deletion is structural, not a comment.

---

## 5. Verification runs (narrow, per `DEPENDENCY-GRAPH.md` rule 2)

```
$ pnpm exec vitest run tests/unit/core/perf-counters.test.ts \
    tests/architecture/perf-runtime-guard.test.ts \
    tests/architecture/perf-read-guard.test.ts \
    tests/architecture/perf-write-only.test.ts \
    tests/architecture/perf-evasion-table.test.ts \
    tests/unit/spawn/stress-scene.test.ts
```

**Result: 6 files passed, 43 tests passed, 0 failed.**

```
$ pnpm run typecheck        # tree at this change, tracked paths
```

**Clean — zero errors** on the tracked tree, verified by running `tsc` with
`tests/headless/_w1scratch` excluded. The unqualified `pnpm run typecheck` reports **two** errors,
both in `tests/headless/_w1scratch/diag.test.ts` (W1's untracked in-flight scratch,
`Property 'enemies' does not exist on type 'World'`) — a file this change has not touched and
cannot, being W1's scope. Recorded here so the coordinator can distinguish the two runs.

```
$ pnpm run lint
```

ESLint clean; `depcruise` reports **no dependency violations** (300 modules, 1187 dependencies).
Prettier: all eight files touched by this change are style-clean (`prettier --check` on the eight
paths reports *"All matched files use Prettier code style!"*). The repo-wide `prettier --check .`
step reports three files — `tests/headless/_w1scratch/{cf,diag}.test.ts` (W1) and
`tests/unit/combat/store-class-guard.test.ts` (W2) — **none of them this change's.**

No full-suite run was made: two other workers are in flight.

---

## 6. Carries — named, with exact text, for the coordinator

These are **deliberately not written** by W3. Both are `src/sim/**` (W1's scope) and one is
`docs/design/**` (the coordinator's). They are reported as text so the fix is authored once, by one
writer, against a settled tree.

### 6.1 `src/sim/**` comments naming the deleted counter — 2 sites

**`src/sim/snapshot/publish-render-snapshot.ts:292`** (current text, line 292 of a docstring):

> ` * which owns both (`R-11.14`, `R-18.4`). `poolGrowthEvents` and `hotPathAllocs``

Proposed replacement:

> ` * which owns both (`R-11.14`, `R-18.4`). `poolGrowthEvents` stays at its construction value`

The same docstring's next sentence — *"`poolGrowthEvents` and `hotPathAllocs` stay at their
construction value (`0`)"* — should lose `and `hotPathAllocs`` and the `gate A9` clause.

**`src/sim/systems/targeting-system.ts:173`** (current text):

> ` * The reviewer also established that **no gate catches this**: `hotPathAllocs += 0``

Proposed replacement:

> ` * The reviewer also established that **no gate catches this**: the counter that would have`

…with the sentence completing to record that the counter was deleted by M7.5 Job 3 as fake
functionality (`AGENTS.md` §5), so the primitive-level test is the guarantee.

**Why not written here:** `DEPENDENCY-GRAPH.md` rule 1 — one writer per file, and both files are
W1's active scope. A comment edit is still a write. Coordinator's call: option (b), carried.

**No functional impact.** `setHotPathAllocs` had no caller, so nothing stopped compiling; these two
are docstrings describing a field that no longer exists.

### 6.2 Design-doc lines that now describe something absent — **amendment owed by the coordinator**

`AGENTS.md` §5: *"when a deliberate architectural decision changes, update the design doc in the
same change."* Deleting the counter is that decision, so these lines are stale as of this change.
**All are `docs/design/**` — the coordinator's scope, not W3's.**

| File:line | Current text (the stale claim) |
|---|---|
| `13-performance.md:256` | *"The §11 profiler exposes `sim.hotPathAllocs` (should be a constant 0) and the `pool.grow` counter…"* |
| `13-performance.md:445` | table row: `` | Overflow counters | drops per cap, `pool.grow`, `sim.hotPathAllocs` | `` |
| `13-performance.md:481` | gate row: `` | A9 | Hot-path allocations | **= 0** (`sim.hotPathAllocs`, §6.3) | `` |
| `13-performance.md:509` | risk row R6 mitigation: *"`sim.hotPathAllocs` = 0 (gate A9)…"* |
| `14-testing.md:672` | measured list: *"…`sim.hotPathAllocs`, `pool.grow`, per-pool `liveCount/capacity`…"* |
| `14-testing.md:680` | *"`tests/perf/allocation-guard.test.ts` … asserts `sim.hotPathAllocs === 0`"* — **the gate file does not exist** |
| `09-presentation.md:178` | *"…profiler counters (`sim.hotPathAllocs`, `pool.grow`) cover the render loop's allocation surface…"* |
| `15-roadmap.md:1212` | *"**`sim.hotPathAllocs` made real or deleted.** It is declared, initialised to `0`, and **never…"* |
| `15-roadmap.md:1224` | *"`G3` `sim.hotPathAllocs` real or deleted, with line numbers…"* |

The `15-roadmap.md:1212` row is the task statement itself and is **satisfied by this change** —
it records the decision, so it may need only a past-tense marker rather than a rewrite. That is the
coordinator's adjudication, not W3's.

---

## 7. What is verified, and what is assumed

**Verified by running it (this session, at this change):**
- The three stress-scene rows, all three reproduced, with the 23400 mechanism pinned to 7800 ticks.
- The deletion compiles: tracked-tree `tsc` clean; ESLint and depcruise clean.
- 43 tests green across the six affected files.
- The rewritten read-guard control goes RED on a planted direct read (both directions).
- The rewritten stress-scene control goes RED on two separate false claims (both directions).
- The regression guard goes RED when `hotPathAllocs` is re-added to `PERF_COUNTER_KEYS`.
- `setHotPathAllocs` has no production caller, by `git grep` over named tracked paths.
- `tests/perf/` exists; the designed gate file inside it does not.

**Assumed, and flagged as such:**
- That no *untracked* file outside the named paths calls `setHotPathAllocs`. `git grep` covers
  tracked paths; `tests/headless/_w1scratch/` (W1, untracked) was not scanned as a dependency,
  and the clean typecheck already covers it transitively.
- That the two `src/sim/**` docstrings are the only stale prose in `src/sim/**` naming the field —
  asserted by `git grep -n "hotPathAllocs" -- 'src/**'`, which returns exactly those two.

**Not verified, and not claimed:** that the A9 property itself (no hot-path allocation) holds
across the whole sim. This change deletes a counter that could not answer that question; the
answer lives in the primitive-level instruments in §1, each of which has its own coverage boundary
stated inside it.
