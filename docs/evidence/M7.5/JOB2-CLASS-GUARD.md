# M7.5 Job 2 — the class guard, both directions, boundary stated

**Author:** `w2-job2-class-guard` (W2). **Base revision:** `a6dc76b05a3ac0b685c565456768693ea913920b` (branch `dev`).
**Deliverable:** `tests/unit/combat/store-class-guard.test.ts` — 6 tests, all green on the tree.
**Rule enforced:** `AGENTS.md` §4 (`13` §6.1 rule 1, no hot-path allocation) and §3 (a rule with no check is dropped silently).

---

## 0. The headline, in one paragraph

The class is now guarded **by mechanism** rather than by instance: six tests, one per costume,
and **every one of the six goes RED when its instance is reverted and GREEN on the tree**. Four
of the six were verified by reverting the production code and re-running; costume 5 by dropping
a store from the world; costume 2's revert is recorded with the coupling it causes. The
inherited round-7 **F2** gap is closed and its diagnosis is **corrected**: the existing guard does
bite on a read-half revert — what did not bite was **F2's own counterfactual**, which reverted
`writeTarget` to a shape whose allocating `get()` **cannot execute** on the path the guard
exercises, because the ternary short-circuits on an unoccupied slot. Round 7 measured a control
variable that did not vary the thing it claimed to vary — `AGENTS.md` §6's third enumeration
failure, in the review document that names that rule.

---

## 1. The F2 correction — what actually happened, measured

Round 7's F2 (`M7-rereview-read-half.md:602-641`) claims the guard at
`tests/unit/combat/targeting-no-alloc.test.ts:98` "does not bite on a read-half revert". I
reproduced it exactly and then separated the two hypotheses.

**F2's revert, verbatim in shape** — the read half becomes a *conditional* whole-row read:

```ts
const occupied = target.has(index);
const prevRow = occupied ? target.get(index) : undefined;   // <- .get() is guarded
const previousHandle = prevRow?.targetHandle;
const previousLock   = prevRow?.lockedAt;
```

**Why that counterfactual could not fail.** Instrumenting `SoAStore.get` and running the guard's
own `armedSim()` path:

```
GUARD PATH: row occupied BEFORE writeTarget = false
GUARD PATH: get() calls observed = 0
=> the F2 revert's .get() is SHORT-CIRCUITED (never runs)
=> so this counterfactual's control variable does NOT vary the thing it claims
```

The guard drives a **fresh** sim whose slot has no `Target` row. `occupied` is therefore `false`,
the ternary selects `undefined`, and **`.get()` is never evaluated**. The revert allocated
nothing because it never ran — and the guard stayed GREEN with **zero** allocations live. F2's
conclusion ("the guard does not bite") was drawn from a measurement that could not distinguish
"the guard is blind" from "the reverted code does not allocate here."

**The same revert with `.get()` made unconditional** — the shape that actually allocates:

```
call1: inner_gets = 1 pubGets = 1 row = {"targetHandle":2,"lockedAt":0}
call2: inner_gets = 1 pubGets = 1 row = {"targetHandle":2,"lockedAt":0}
```

and the existing round-6/7 guard against it:

```
- Expected
+ Received

- 0
+ 1

 ❯ tests/unit/combat/targeting-no-alloc.test.ts:90:33
     90|     expect(counters.getCalls()).toBe(0);
 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
```

**The guard goes RED.** And reverting the **write** half alone (keeping the `field()` reads):

```
- 0
+ 1
 ❯ tests/unit/combat/targeting-no-alloc.test.ts:91:33
     91|     expect(counters.setCalls()).toBe(0);
```

RED at the `set` assertion instead. So the existing guard is **not blind to either half**; it is
blind only to a revert that cannot allocate. F2's *finding* (the guard's stated coverage overran
what it proved) is real and worth closing — this file closes it — but its *stated mechanism* and
its *severity* are wrong in the direction that matters, because the review that found a vacuous
guard had itself run a vacuous counterfactual.

**What this means for the acceptance criterion.** Job 2's criterion is "RED when **either** half
of `writeTarget` is reverted to its allocating form." That is now demonstrated on the **new**
guard, §3 below, in both directions — and on the *old* guard too, which is the measurement F2
should have taken.

### 1.1 The structural flaw both predecessor guards share

`targeting-no-alloc.test.ts:108` and `target-store-no-alloc.test.ts:54` both make the guard
non-vacuous with a control that:

1. runs in its **own `it()`**,
2. on a **fresh object**,
3. calling the instrumented primitive **directly** (`target.get(0)`, `inner.set(0, {...})`).

That proves the **instrument** can observe an allocation. It does not prove the **zero-assertion
test** would observe one **originating from the production path** — the claim the guard actually
needs. This is precisely the gap F2 identified, and F2 is right that it is a real gap; the fix is
to make the control **share one run with the assertion**, which is what this file does.

---

## 2. The count (G4) — command, file set, revision

Derived by me, not inherited from any document.

```
$ git grep -c "\.get(" HEAD -- 'src/sim/**/*.ts' | awk -F':' '{s+=$NF} END {print "total:", s, "files:", NR}'
total: 131 files: 42
$ git rev-parse HEAD
a6dc76b05a3ac0b685c565456768693ea913920b
```

**131 `.get(` call sites across 42 files, at `a6dc76b`.** Agrees with
`BASELINE-MEASUREMENT.md:59-63` for the same revision. The command's field index (`$NF`) was
checked against raw `git grep -c` output first, because `git grep -c` emits `rev:path:count` and
summing `$2` yields `0` — the coordinator's own recorded first-attempt error, now recorded
again here so the trap is visible at the point of use.

---

## 3. The counterfactuals — raw output, both directions

> **REVISION 2 — the instrument moved, and this section was re-measured.** A fresh reviewer
> found (and the coordinator verified) that revision 1's costume-3 instrument was attached to
> the **wrong object**: it spied on the inner `SoAStore.get`, while `writeTarget` calls
> `has`/`field`/`setTarget` on the **wrapper** `TargetStore` — and `TargetStore.field` delegates
> to `inner.getField`, never to `inner.get`. Measured on the production sequence:
> `PRODUCTION-PATH inner calls: {"get":0,"getField":2,"has":3,"setField":2,"set":0}`. The RED that
> revision 1 reported was produced by the test's own `target.get(0)` probe, **not by the
> production path** — the very vice the file was written to correct, one level down. The spy is
> now on the wrapper. Revision 1's costume-3 control was also **decorative**: it ran a second
> `resolveOneRequest` and merely observed it, planting nothing; it now plants a known allocating
> call through the same wrapper and asserts the counter moves. Both are fixed; the measurements
> below are from the corrected file. §8 records both findings and their dispositions.

All reverts were performed in a **private export**, never in the shared worktree:

```
$ rm -rf /tmp/w2-auto && mkdir -p /tmp/w2-auto
$ git archive HEAD | tar -x -C /tmp/w2-auto
$ ln -s /Users/kylewang/projects/HORDEN/node_modules /tmp/w2-auto/node_modules
```

`/tmp/w2-auto` is a separate tree with its own `node_modules` symlink. **The shared worktree was
never reverted, and no shared-file measurement was taken while W1 or W3 were writing** — this is
the hazard that produced round 7's false flakiness finding, named in the task brief.

Each case restores **all four** reverted files before applying its own revert, so no case inherits
another's state. The first run of this script did **not** isolate, and costumes 2 and 3 failed
together in every case; that is disclosed here because the corrected run is the one that counts,
and the non-isolated run is exactly the artefact-interference hazard in miniature.

Harness: `/tmp/w2-auto/run-counterfactuals.sh` (reproduced in §5).

### GREEN — the tree, uncounterfacted

```
$ pnpm exec vitest run tests/unit/combat/store-class-guard.test.ts
 ✓ tests/unit/combat/store-class-guard.test.ts (6 tests) 34ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### COSTUME 3 — read half of `writeTarget` → allocating `target.get(index)`

Measured against the **production call site** (the wrapper spy), revision 2:

```
 × costume 3: the production call site allocates nothing — control PLANTS an allocation in the SAME run
AssertionError: expected 3 to be +0 // Object.is equality
 ❯ tests/unit/combat/store-class-guard.test.ts:235:29
 Tests  1 failed | 5 passed (6)
```

**The RED is now produced by `writeTarget` itself** — the spy on the wrapper counted three
`target.get(index)` calls made by the reverted production function, not by a hand-made probe.
The zero assertion at `:235` is the one that fires, so the counter is falsifiable by the path it
claims to protect.

**The control is load-bearing, and this is measured rather than asserted.** Blinding the
instrument (patching `has`/`field`/`setTarget` but not `get`) on the **fixed** tree:

```
 × costume 3: the production call site allocates nothing — control PLANTS an allocation in the SAME run
AssertionError: expected +0 to be 1 // Object.is equality
 Tests  1 failed | 5 passed (6)
```

The control fails because the planted allocation is not observed. That is the property
revision 1's decorative control lacked: it could not distinguish a working instrument from a
blind one. And with the control **deleted** entirely, the read-half revert is still caught by the
zero assertion alone (`expected 3 to be +0`) — so the control adds non-vacuity, it is not the
thing manufacturing the RED.

**The metric is `get` (the allocating whole-row read), not a call count.** An intermediate
revision of this test asserted a delta in `field` calls and read `{afterFirst: 2, delta: 5}` —
which measures **request volume, not allocation**: `REGISTRY.run` drains the queued request plus
whatever other systems enqueue, so `field` grew `2 → 7 → 12` across successive runs. The costume
is about a read that allocates; the counted event must be the allocating read. Recorded because
it is the same error class as measuring the wrong object.

### COSTUME 3, acceptance criterion — BOTH halves of `writeTarget`, separately

| Reverted half | Guard | Assertion (line) |
|---|---|---|
| read half only (allocating `get`) | **RED** | `expected 3 to be +0` (`:235`) |
| write half only (allocating wrapper `set`) | **RED** | `expected 0 to be greater than 0` (`:247`) |
| both halves | **RED** | (either) |
| neither (tree) | **GREEN** | 6/6 |

Both rows were measured against the **production call site**, which is what makes them
statements about `writeTarget` rather than about the test's own probes.

### COSTUME 2 — `TargetStore.setTarget` → update-only via `forEachRow` (the N1 shape)

```
AssertionError: expected false to be true // Object.is equality
 ❯ tests/unit/combat/store-class-guard.test.ts:197:27
 FAIL  ... > costume 2: a write CREATES its row on an unoccupied slot (not update-only)
 Tests  2 failed | 4 passed (6)
```

RED on costume 2. **Costume 3 fails with it, and that coupling is now stated inside the test
itself** (F3 of the review round, fixed — the file's own standard is that silence must not be
ambiguous). With `setTarget` update-only, no row is ever created, so costume 3's resolves run
against a store with no row: its `occupied` is `false`, its read half short-circuits, and the
counter stays zero for a reason that has nothing to do with the read half. **The two-test failure
is therefore not independent evidence about costume 3.** Recorded rather than hidden.

### COSTUME 4 — `TransformStore.moveTo`/`setFacing` → `get()` + `set()` read-modify-write

```
AssertionError: expected 20 to be +0 // Object.is equality
 ❯ tests/unit/combat/store-class-guard.test.ts
 FAIL  ... > costume 4: moveTo/setFacing allocate nothing, proven on the inner primitive
 Tests  1 failed | 5 passed (6)
```

RED on costume 4 **only**. Note the counter reads **20**, not 10: `moveTo` and `setFacing` each
allocate once per call over 10 rows. **This is the costume the reviewer named as the model** — its
control shares the `it()`, the instrument and the run, and plants ten real allocations the
assertion must observe. Costume 3 has been rebuilt to match it.

### COSTUME 5 — `Target` store dropped from `createM2ComponentStores`

```
 × costume 5: every store STORE_STORAGE_SIDE declares is either built or declared owed
AssertionError: expected [ 'Boss', 'Enemy', 'Health', …(5) ] to deeply equal [ 'Boss', 'Enemy', 'Health', …(6) ]
 ❯ tests/unit/combat/store-class-guard.test.ts:359:24
 Tests  1 failed | 5 passed (6)
```

RED on costume 5 **only**. **The failing line moved from a size check to the identity pin** —
review F4, fixed. Revision 1 asserted `built.size === 9` *before* the identity list, so a dropped
store failed on the count and **the assertion that names which store went missing never
executed**. The pin now comes first and the sizes are derived from it, so the RED says *`Target`*
rather than *8 vs 9*.

### COSTUME 6 — `getField` → occupancy checked before the field name

```
AssertionError: expected [Function] to throw an error
 ❯ tests/unit/combat/store-class-guard.test.ts:313:44
 FAIL  ... > costume 6: a mistyped field THROWS on both accessors, on occupied AND empty slots
 Tests  1 failed | 5 passed (6)
```

RED on costume 6 **only**. This is round 7's F3 (LOW), already fixed at `ed930c7`; the guard now
prevents its regression.

### COSTUME 1 — `SoAStore.get` → mutation of the returned row persists

```
AssertionError: expected 99 to be 1 // Object.is equality
 ❯ tests/unit/combat/store-class-guard.test.ts:343:29
 FAIL  ... > costume 1: get() returns a COPY, so mutating it cannot persist — the class's root shape
 Tests  1 failed | 5 passed (6)
```

RED on costume 1 **only**.

### Restoration

```
ALL FILES RESTORED — GREEN RE-CONFIRMATION
 ✓ tests/unit/combat/store-class-guard.test.ts (6 tests) 25ms
 Test Files  1 passed (1)
      Tests  6 passed (6)
```

### The acceptance criterion, both halves of `writeTarget`, separately

| Reverted half | Guard | Assertion |
|---|---|---|
| read half only (allocating `get`) | **RED** | `expected { afterFirst: 1, delta: 2 } to deeply equal { afterFirst: +0, delta: +0 }` |
| write half only (allocating `set`) | **RED** | `expected 3 to be +0` |
| both halves | **RED** | (either assertion) |
| neither (tree) | **GREEN** | 6/6 |

---

## 4. Round 7's F1 — **stale at this base**; the boundary call, decided by measurement

**The task brief asks me to recommend whether to fix `transform-store.ts:165` (`moveTo`) and
`:187` (`setFacing`) in this change or carry it. The measurement answers the question: there is
nothing to fix — F1 is already fixed at `a6dc76b`.**

Round 7 reviewed `25dc85f` (`M7-rereview-read-half.md:23-25`). F1 was fixed by **`ed930c7`**,
*"M7: fix round 7's HIGH (F1) and LOW (F3)"*, which is an **ancestor** of my base:

```
$ git log --oneline -1 ed930c7
ed930c7 M7: fix round 7's HIGH (F1) and LOW (F3) - the fourth costume of the same defect
$ git merge-base --is-ancestor ed930c7 HEAD && echo "CONFIRMED: ancestor of a6dc76b"
CONFIRMED: ed930c7 IS an ancestor of a6dc76b
```

The code at my base, `git show HEAD:src/sim/combat/transform-store.ts` lines 164-191:

```ts
moveTo(index: number, x: number, z: number): void {
  if (!this.store.has(index)) return;
  this.store.setField(index, "x", x);
  this.store.setField(index, "z", z);
}
setFacing(index: number, facingX: number, facingZ: number): void {
  if (!this.store.has(index)) return;
  this.store.setField(index, "facingX", facingX);
  this.store.setField(index, "facingZ", facingZ);
}
```

No `get()` — the allocating previous-row read is gone. `grep -c "\.get("` over those 28 lines
returns **0**. Measured at runtime in the private export, 10 entities, `moveTo` + `setFacing` per
entity:

```
GETS_FROM_mOVETO_SETFACING = 0
```

**Recommendation, for the brief's boundary question:** **no change and no carry.** Fixing F1 here
would be re-fixing fixed code, and a named carry would be a carry for a defect that does not
exist at the revision anyone will build on. The correct disposition is to **record F1 as closed by
`ed930c7`, with this measurement**, and to note that round 7's HIGH was **against a revision two
commits behind its own base** — `M7.5-KICKOFF.md` §0's table already lists `ed930c7` as the fix for
round 7's F1 and marks it *"unreviewed"*, which is consistent: the fix landed before review of it
did. The guard's costume 4 test now prevents F1's regression independently.

**This is a boundary call I am making WITH the coordinator, not unilaterally** — I have changed no
code outside `tests/unit/**` and have not touched `src/sim/combat/transform-store.ts`.

---

## 5. Reproducing the counterfactual (contract §4.5)

The coordinator will re-run this. Everything is deterministic and self-contained.

```bash
# 1. private export — never the shared worktree
rm -rf /tmp/w2-auto && mkdir -p /tmp/w2-auto
cd /Users/kylewang/projects/HORDEN && git archive HEAD | tar -x -C /tmp/w2-auto
ln -s /Users/kylewang/projects/HORDEN/node_modules /tmp/w2-auto/node_modules
cp tests/unit/combat/store-class-guard.test.ts /tmp/w2-auto/tests/unit/combat/

# 2. GREEN baseline
cd /tmp/w2-auto && pnpm exec vitest run tests/unit/combat/store-class-guard.test.ts   # 6 passed

# 3. the full counterfactual sweep (isolates each case; restores and re-confirms GREEN at the end)
cp /tmp/w2-auto/run-counterfactuals.sh .   # or re-create from the case bodies in §3
bash run-counterfactuals.sh
```

Each case's revert is a literal edit applied by the script; the read-half case is:

```python
old = """  const occupied = target.has(index);
  const previousHandle = occupied ? target.field(index, "targetHandle") : undefined;
  const previousLock = occupied ? target.field(index, "lockedAt") : undefined;"""
new = """  const previous = (target as unknown as { get(i: number): { targetHandle: number; lockedAt: number } | undefined }).get(index);
  const previousHandle = previous?.targetHandle;
  const previousLock = previous?.lockedAt;"""
```

**The one trap to avoid when re-running:** do **not** reproduce F2's *conditional* revert
(`occupied ? target.get(index) : undefined`). It is GREEN, and correctly so — `.get()` never
executes on the guard's fresh slot. A GREEN there is not evidence of a blind guard; it is evidence
of a counterfactual whose control variable does not vary. That distinction is the whole of §1.

---

## 6. Named exclusions — what this guard does NOT see

Stated in words inside the test file as well (`AGENTS.md` §6 requirement 2; the model is
`targeting-no-alloc.test.ts`'s scope note). A guard whose silence is ambiguous reads as a clean
bill of health.

1. **The `Enemy` and `Health` stores.** `TargetingSystem`'s `matchesFilter`/`healthOf` call `get()`
   on them once per candidate per tick. **Costume 3's instance is genuinely live there.** This is
   M2's code (`85b3820`, `targeting-system.ts:134-141`), reported as a **carry** by round 7 §7.2
   and kept a carry here — the task brief and `M7-handoff` §5/§7 both forbid widening this change
   to sweep it, and `targeting-system.ts` is W1's file.
2. **`src/sim/systems/**` generally.** This guard observes that layer **from outside**, through the
   public store API. It does not edit it and does not claim its internals are allocation-free.
3. **The `Projectile` and `StatusEffects` stores** — `"owed"` in `STORE_STATUS`: built and
   published, but exposing no `{slots(), get()}` pair, so the fold cannot read them. Costume 5 is
   silent about them **by declaration**; the declaration's consistency is checked in
   `tests/determinism/store-construction.test.ts`, which this guard does not run.
4. **Speed.** It counts allocations at instrumented boundaries. A zero means "no row object crossed
   these boundaries", **not** "this tick is fast."
5. **A hidden `{}` built and discarded inside a callee that never touches an instrumented store.**
   Invisible to this instrument.
6. **`Velocity`** — still absent, `"owed"`, the one unclosed instance of costume 5's six. Asserted
   as absent so the guard states the live remainder rather than reading as a clean bill for all six.
7. **`src/core/perf/**` and `sim.hotPathAllocs`** — Job 3's, W3's file. `sim.hotPathAllocs` remains
   hardcoded `+= 0`; this guard does not make it real.

---

## 7. What was written, and how it was checked

| File | Lines | Status |
|---|---|---|
| `tests/unit/combat/store-class-guard.test.ts` | see the `wc -l` output below | new, green, 6/6 |
| `docs/evidence/M7.5/JOB2-CLASS-GUARD.md` (this file) | see below | new |

```
$ wc -l tests/unit/combat/store-class-guard.test.ts docs/evidence/M7.5/JOB2-CLASS-GUARD.md
```

**The command is stated rather than the numbers, deliberately.** An earlier revision of this
section quoted `385` for this file and the file was 391 on disk — off by six, because the table
was written before the last two edits. That is a **named hazard in this milestone**: a document
that quotes its own size is quoting a number its next edit invalidates. Run the command; do not
read a number from a document, including this one. (The `docs/evidence/M7.5/**` path is the
coordinator's per `DEPENDENCY-GRAPH.md`, so this file is written here and measured on request.)

No file outside `tests/unit/**` and `docs/evidence/M7.5/**` was modified by this job.

- **Verdicts on the rules it touches:** `AGENTS.md` §4 (no hot-path allocation) — enforced by
  costumes 1, 3, 4; §3 (a rule with no check is dropped silently) — this *is* the check for the
  class; §6 (both directions, enumeration) — §3 above, and the stated boundary in §6 here.
- **Typecheck:** `npx tsc --noEmit` reports **no error in this file**. (Four errors exist in
  `tests/headless/_w1scratch/**`, W1's scratch files, outside this job's scope and reported rather
  than fixed.)
- **Lint:** `npx eslint tests/unit/combat/store-class-guard.test.ts` → exit 0, no output.
- **Test runs:** narrow only, `pnpm exec vitest run <path>`, per the serialization rules. The full
  suite was **not** run; two other workers are in flight.
---

## 8. Review round 1 — findings and dispositions

A fresh reviewer (never a fork of the author, not shown the author's rationale — `AGENTS.md` §2)
returned **DON'T MERGE AS-IS** with two HIGH findings and three lower ones. The coordinator
verified both HIGH findings against the code before returning them. **All five are dispositioned
below; none is outstanding.** The two HIGH findings were **upheld**: both were real defects in
revision 1 of the test file, and both are this class's own disease appearing in the guard written
to catch it.

| # | Sev | Finding | Disposition |
|---|---|---|---|
| F2 | HIGH | The costume-3 instrument was on the **inner `SoAStore`**, but `writeTarget` calls the **wrapper**; `TargetStore.field` → `inner.getField`, never `inner.get`. The RED proved the test's own probe, not the production path. | **FIXED.** Spy moved to the wrapper (`spyOnProductionSurface`). RED now fires on `writeTarget`'s own three `get` calls. |
| F1 | HIGH | The costume-3 "control" **planted nothing** — a second `resolveOneRequest` merely observed; deleting it passed identically. | **FIXED.** The control now drives an allocating call through the same wrapper and asserts the counter moves. Proven load-bearing: blinding the instrument on the fixed tree fails the control (`expected +0 to be 1`). |
| F3 | MED | Reverting costume 2 also reddens costume 3, and the file did not say so. | **FIXED.** The coupling is now stated in the test at the costume-2 block and in §3 above. |
| F4 | LOW | Costume 5's identity pin was unreachable — the size check failed first. | **FIXED.** The pin is now the primary assertion; the RED names `Target` rather than `8 vs 9`. |
| F5 | LOW | This document quoted its own line count (385) and was 391 on disk. | **FIXED.** §7 now states the command instead of the number, and records why. |

**Also verified independently by the reviewer, and NOT findings:** the count `131 / 42` at
`a6dc76b` (checked three ways, including that summing `$2` yields `total: 0` while `$NF` is
correct); the exclusions stated inside the test; the M2 `Enemy`/`Health` carry with blame
`85b3820` kept a carry; `Velocity` asserted absent. **Acceptance criterion (c) passes.**

### 8.1 What the author got wrong, stated plainly

Revision 1's headline claim was that its controls proved the zero **"falsifiable by the
production path rather than by a hand-made `get`."** That was false for costume 3 — the
instrument measured a method production never calls (`inner.get = 0` on the production sequence),
and the control planted nothing. The file was therefore a **narrower instance of exactly the
round-6/7 vacuity it was written to close**, which is why the review found it. Costume 4 was the
only costume whose control did what the headline claimed. Costume 4 is now the model the other
costumes follow, and the attachment-point error is recorded in the test file's own docstring so
the next editor does not repeat it.

**One structural lesson worth carrying:** three separate revisions of this guard (round 6's, the
two predecessors', and revision 1 of this file) each failed the same way — proving something
about the *instrument* or the *primitive* rather than about the *production caller*. The
distinction "which object did you attach the spy to?" is the cheapest question to ask of any
allocation guard, and it was not asked until a reviewer asked it.
