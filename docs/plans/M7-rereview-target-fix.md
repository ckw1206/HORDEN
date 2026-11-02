# M7 re-review — the `72be905` Target-store fix (round 5, fresh reviewer)

**Reviewer:** `m7-r5-proofround` — fresh session. Did not author any of this; did not see the
authors' rationale beyond what the dispatch quoted. The dispatch asked me to **falsify**, not
confirm, and to find the claim that is wrong or demonstrate with commands that none is.

**The revision under review: `72be9055576a5009a979569684bdfa47107971ec`**, against parent
`7f4edee1d0d89a5e56de5f685b5ff60f7ab80fc6`. Repo `HEAD` at review time is `72be905` itself —
the commit under review **is** `HEAD`, on branch `dev`, with a clean working tree.

**The trees I measured in.** Every measurement below was taken in a **private export**, so no
other writer could move under me. This mattered: the dispatch records that a previous reviewer
here measured a shared worktree other members were writing into and produced a *false* flakiness
finding that propagated into three documents. I did not use the shared worktree for any
measurement.

```
cd /Users/kylewang/projects/HORDEN
git archive 72be905 | tar -x -C /tmp/m7r5-fix      # the revision under review
git archive 7f4edee | tar -x -C /tmp/m7r5-parent   # the parent (the "revert the fix" control)
ln -s /Users/kylewang/projects/HORDEN/node_modules /tmp/m7r5-fix/node_modules
ln -s /Users/kylewang/projects/HORDEN/node_modules /tmp/m7r5-parent/node_modules
git archive 72be905 | tar -x -C /tmp/m7r5-verify   # a clean reference to diff my exports against
```

Neither export has a `.git`; they cannot be moved by anyone but me. Every command below was run
from `/private/tmp/m7r5-fix` or `/private/tmp/m7r5-parent`, and the tree is named wherever a
result could plausibly differ between them.

**I wrote nothing to the repo.** `git status --porcelain` in `/Users/kylewang/projects/HORDEN` is
empty at the end of the review. Every file I mutated was inside a private export, and each was
restored and verified byte-identical against `git show 72be905:<path>`; the full-tree check
appears at the end of this report.

**The dispatch's framing, restated so the verdicts can be read against it.** The commit under
review fixes a BLOCKER (N1) and a HIGH (N2) found by a *previous* re-review. **That fix commit has
never itself been reviewed.** Under `AGENTS.md` §9 a round closes only on no blocker and no high
finding, so the round cannot close until someone checks whether the fixes are real. C1–C4 are
treated here as four hypotheses, each falsifiable independently.

---

## Verdicts

| # | Claim | Verdict | The counterfactual that decides it |
|---|---|---|---|
| **C1** | N1 BLOCKER fixed — a `Target` row is now created | **FIXED** | live-sim probe: row appears at `72be905`, absent and RED at `7f4edee` |
| **C2** | N2 HIGH fixed — `lockedAt` is a real watermark | **FIXED** | `5 → 5 → 7 → 8`: holds when unchanged, restarts on change |
| **C3** | N4 fixed at the class level — note preserved | **FIXED** | end-to-end: 859 chars preserved without the flag, replaced with it |
| **C4** | the new sweep is better than the withdrawn one | **PARTIALLY-FIXED** | all four paths correct, but see **F1** and **F2** |

**One new finding: F1 (MEDIUM) — a real hot-path allocation regression, unguarded by the gate that
exists to catch it.** One lower finding, F2 (LOW). Neither is a blocker or a high finding. The
plain §9 verdict is at the end.

---

## C1 — the BLOCKER is fixed. **FIXED**

**Claim.** `writeTarget` did its read *and* its `set` inside `forEachRow`; because
`SoAStore.forEachRow` visits **occupied slots only**, the callback never fired for an unoccupied
slot, so **no `Target` row could ever be created**, the store stayed empty, and every resolved
target was discarded. The fix separates the read from an unconditional `set`.

**Text is not a result**, so I built a probe that drives the **real registry on a live sim** and
asks the store. This is deliberately *not* the changed test in `systems.test.ts`, which uses a
hand-built harness with hand-installed stores; C1's claim is about production.

Probe: `/tmp/m7r5-fix/tests/unit/combat/zz-r5-c1-live.test.ts` (author-written, reviewer-added).

**Direction 1 — the fix tree. The row is created.**

```
$ cd /tmp/m7r5-fix && ./node_modules/.bin/vitest run tests/unit/combat/zz-r5-c1-live.test.ts
Target store present: true
row at key 0 BEFORE any request: undefined
row at key 0 AFTER the request: {"targetHandle":2,"lockedAt":0}
requests drained: 0
 ✓ tests/unit/combat/zz-r5-c1-live.test.ts (2 tests) 21ms
 Test Files  1 passed (1)
      Tests  2 passed (2)
```

**Direction 2 — the same probe, same file, against the parent. The row is absent, and the
assertion goes red.**

```
$ cp <probe> /tmp/m7r5-parent/tests/unit/combat/
$ cd /tmp/m7r5-parent && ./node_modules/.bin/vitest run tests/unit/combat/zz-r5-c1-live.test.ts
Target store present: true
row at key 0 BEFORE any request: undefined
row at key 0 AFTER the request: undefined
requests drained: 0
 × a resolved request CREATES a row where none existed, on a live sim 13ms
AssertionError: expected undefined to be defined
 ❯ tests/unit/combat/zz-r5-c1-live.test.ts:72:19
 Test Files  1 failed (1)
      Tests  1 failed | 1 passed (2)
```

**This is the falsifiable pair the dispatch required.** Identical probe, one axis varied (the
revision): the row is created at `72be905` and never created at `7f4edee`. The expected and buggy
values are distinguishable (`{"targetHandle":2,…}` vs `undefined`), so the experiment can tell the
two hypotheses apart — the §6 trap the dispatch warns about is avoided by construction, because a
"the fix is real" world and a "the fix is cosmetic" world predict *different output strings here*.

**The mechanism is confirmed, not assumed.** The probe shows the store exists in the parent too
(`Target store present: true`) and that requests were produced (`drained: 0` after the run). So the
parent's failure is specifically the *write*, not an absent store or an empty queue — which is
exactly N1's claim. `SoAStore.forEachRow` visits occupied slots only, verified at
`src/sim/ecs/stores.ts:91-95`:

```ts
forEachRow(fn: (index: number, row: SoAFields<F>) => void): void {
  const row = this.scratch;
  for (let index = 0; index < this.highWater; index++) {
    if (this.occupancy[index] !== 1) continue;
```

**C1: FIXED, with a working failing counterfactual.**

---

## C2 — `lockedAt` is fixed. **FIXED**

**Claim.** `lockedAt` had zero writers, so half the store's `=hashed` state was a permanent zero.
Now it is `tick` when the target changes and preserved when it does not.

**A field written but always the same value is still a permanent zero** — that is the dispatch's
own test, and it is the right one. So I varied three axes against each other rather than checking
one: *target changes* × *target holds* × *target is lost*.

```
$ cd /tmp/m7r5-fix && ./node_modules/.bin/vitest run tests/unit/combat/zz-r5-c2-lockedat.test.ts
tick 5 (first write): {"targetHandle":2,"lockedAt":5}
tick 6 (same target): {"targetHandle":2,"lockedAt":5}
tick 7 (target changed to nearer): {"targetHandle":3,"lockedAt":7}
tick 8 (target lost): {"targetHandle":0,"lockedAt":8}
 ✓ tests/unit/combat/zz-r5-c2-lockedat.test.ts (1 test) 17ms
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

Reading the four lines:

- **tick 5 — first write (creation).** `lockedAt = 5`, the current tick. The field has a writer.
- **tick 6 — same target.** `lockedAt` **stays 5**, it does not become 6. This is the axis that
  separates a *watermark* from *"the tick we last looked"*, and it is the one a naive
  implementation would fail: writing `tick` unconditionally would print 6 here and still look
  "written". **The field is not a constant and not a per-tick counter.**
- **tick 7 — target changed** (a nearer enemy appears, `targetHandle` 2 → 3). `lockedAt`
  **restarts at 7**. The watermark follows the lock.
- **tick 8 — target lost.** `targetHandle` 0 and `lockedAt` 8, i.e. the lock ended and the
  watermark moved with it rather than preserving a dead lock's timestamp.

The assertion set includes `expect(new Set([t5,t6,t7,t8].lockedAt).size).toBeGreaterThan(1)`,
which is the direct statement of "not a permanent zero", plus `expect(t6!.lockedAt).not.toBe(6)`,
which is the direct statement of "preserved, not rewritten".

**Direction 2 — the parent control.** Same probe against `7f4edee`, where the claim is that
`lockedAt` had zero writers:

```
$ cp <probe> /tmp/m7r5-parent/tests/unit/combat/
$ cd /tmp/m7r5-parent && ./node_modules/.bin/vitest run tests/unit/combat/zz-r5-c2-lockedat.test.ts
tick 5 (first write): undefined
tick 6 (same target): undefined
tick 7 (target changed to nearer): undefined
tick 8 (target lost): undefined
TypeError: Cannot read properties of undefined (reading 'targetHandle')
 Test Files  1 failed (1)
```

In the parent **there is no row at all** at any tick — so `lockedAt` was not merely a constant
zero, it was absent, which is a stronger statement of the defect than the claim makes and is
consistent with it. (The parent's `TargetRow` in the earlier probe read `"lockedAt":null` when a
row was hand-seeded, matching the claim that nothing wrote the field.)

**C2: FIXED, and the field genuinely varies across all three axes.**

---

## C3 — provenance is fixed at the class level. **FIXED**

**Claim.** `tools/feel-lab.mjs` now **preserves** an existing `revisionNote` when run without
`--revision-note`, rather than writing `null` over it.

I tested this three ways, because the pure logic and the end-to-end path can fail independently.

### (a) The shipped function, extracted verbatim, across seven axes

I extracted `readPriorRevisionNote` **verbatim** from `tools/feel-lab.mjs` rather than paraphrasing
it, so the test exercises the shipped code, and ran the shipped decision expression
`revisionNote ?? priorNote` against it:

```
$ node /tmp/m7r5-c3/run.mjs
PASS  read: existing note is returned        got="REVISED BY M7 for reasons"
PASS  read: explicit null -> null            got=null
PASS  read: EMPTY STRING -> null (length>0 guard)  got=null
PASS  read: absent field -> null             got=null
PASS  read: missing file -> null (no throw)  got=null
PASS  read: malformed JSON -> null (no throw)      got=null
PASS  read: non-string note -> null          got=null
PASS  decide: no flag + prior note  -> PRESERVES prior   got="OLD NOTE"
PASS  decide: no flag + no prior    -> stays null        got=null
PASS  decide: flag given            -> REPLACES with new got="NEW NOTE"
PASS  decide: flag given, no prior  -> uses new          got="NEW NOTE"
PASS  CONTROL: pre-fix expression DROPS the prior note   got=null
ALL PASS
```

The last line is the **control**: the pre-fix expression `revisionNote ?? null` drops the note,
which is the regression the finding names. The preserve path and the control disagree on the same
input, so the experiment distinguishes them.

### (b) End to end, the real command, direction 1 — preservation

```
$ cd /tmp/m7r5-fix && pnpm feel --lab damage
feel: preserving the existing revisionNote (859 chars) — pass --revision-note "<why>" to replace it deliberately
lab: damage
...
json: docs/evidence/M2/M2-damage-lab.json (tapeId=M2-damage-lab seed=1592590338 checkpoints=3)
```

Before: 859 chars. After: **859 chars, unchanged**. The generator not only preserved the note, it
said so on stdout.

### (c) End to end, the real command, direction 2 — deliberate replacement

```
$ cd /tmp/m7r5-fix && pnpm feel --lab damage --revision-note "REVIEWER PROBE m7-r5: deliberate replacement test"
...
AFTER (flag) note len: 49
AFTER (flag) note: 'REVIEWER PROBE m7-r5: deliberate replacement test'
```

With the flag the note **is** replaced. So the mechanism is preserve-by-default and
replace-on-request, in both directions — not a generator that ignores its flag, and not one that
silently keeps a stale note forever.

### (d) Restore, verified

I restored the committed note and verified the file is byte-identical to the revision:

```
$ diff <(git show 72be905:docs/evidence/M2/M2-damage-lab.json) docs/evidence/M2/M2-damage-lab.json
IDENTICAL to 72be905
$ cmp <original> docs/evidence/M2/M2-damage-lab.json
BYTE-IDENTICAL
```

Both lab JSONs are byte-identical to `72be905` at the end of the review
(`damage`: IDENTICAL, `status`: IDENTICAL). **The only file that differs anywhere in my export is
the PNG**, whose rasterisation `docs/evidence/M2/README.md` documents as not byte-reproducible;
every non-PNG file is identical.

**One honest limit on C3, stated rather than glossed.** The guarding test
(`tests/determinism/lab-recording.test.ts`) reads the **committed artifact**, not the generator —
its own comment admits it cannot assert the generator's preserve-or-refuse logic. So the test is a
*backstop on the artifact*, not a guard on the generator: a regressed generator would still write
`null` to disk, and the test would catch it only on the next run. I verified the backstop works by
simulating the pre-fix generator's exact expression and watching the test go red:

```
$ python3 # reproduce PRE-FIX: {...recording, revisionNote: revisionNote ?? null}
OLD behaviour: prior note was 859 chars -> wrote null
 × the committed evidence carries its revision provenance (M7 re-review N4) 2ms
AssertionError: damage: revisionNote is null/absent — a regeneration dropped the provenance
explaining why these digests moved. Regenerate with --revision-note "<why>".
 Test Files  1 failed (1)
```

That is a real backstop, and it closes the *outcome* (a committed file losing its provenance)
rather than the mechanism. I record it as a limit, not a defect: the dispatch's C3 claim is about
the generator's behaviour, and the generator's behaviour is fixed.

**C3: FIXED.**

---

## C4 — the new sweep. **PARTIALLY-FIXED**

The withdrawn claim was *"no live instance of the class remains."* The author withdrew it because
the sweep asked *"does anything mutate a row from `get()`?"* while the class is *"a write that
silently lands nowhere."* The withdrawal is honest. The question the dispatch asks is whether the
NEW form is any better, on four named paths.

### The four paths — all correct

```
$ cd /tmp/m7r5-fix && ./node_modules/.bin/vitest run tests/unit/combat/zz-r5-c4-recycle.test.ts
after resolve: {"targetHandle":2,"lockedAt":3}
after target lost: {"targetHandle":0,"lockedAt":9}
slot 1 first lock: undefined
after remove: has(1) = false get(1) = undefined
slot 1 after recycle+relock: {"targetHandle":2,"lockedAt":40}
 ✓ tests/unit/combat/zz-r5-c4-recycle.test.ts (2 tests) 7ms
```

- **First write / creation.** Covered by C1: `{"targetHandle":2,"lockedAt":0}` where the slot was
  empty. The unconditional `set` creates the row.
- **Update.** Covered by C2 tick 7: `targetHandle` 2 → 3 with the watermark moving.
- **Target-lost (`null` → `0`).** `{"targetHandle":0,"lockedAt":9}` — the field is written as `0`,
  not left stale, and the watermark moves to the tick the lock ended.
- **Recycled slot.** `remove(1)` leaves `has(1) = false` and `get(1) = undefined`; a later write to
  the same index yields `{"targetHandle":2,"lockedAt":40}`, i.e. **both fields fully overwritten,
  no stale inheritance**.

On the recycled slot specifically, the dispatch asks whether a freed slot leaves stale state a
later write inherits. The mechanism is that `SoAStore.delete` clears **occupancy only** and leaves
the `Float64` column values in place (`src/sim/ecs/stores.ts:71-73`), and `TargetStore.remove`
delegates straight to it. So the *store* does retain stale values — but the fix's write is
unconditional in **both** fields, so the stale value is always overwritten before any reader can
observe it. The probe confirms that observationally. This is sound **as long as every writer goes
through the unconditional `set`**, which is the property F2 below is about.

### Is the new sweep better than the old one? On the class it names, yes — with a caveat

I wrote a detector for the original shape (*a `forEachRow` callback that also calls `set`*) and
**validated it against the parent, where the bug is known to exist** — a detector that never fires
proves nothing:

```
$ cd /tmp/m7r5-parent   # CONTROL: the known bug is present
parent forEachRow+set() hits: 2
   src/sim/systems/targeting-system.ts:170
   src/sim/systems/targeting-system.ts:175

$ cd /tmp/m7r5-fix      # the revision under review
forEachRow callbacks that also call set() -> 1
   src/sim/systems/targeting-system.ts:169      <-- the comment documenting the bug
```

The control fires, the fixed tree does not. So the original shape is genuinely gone, and the
detector is capable of saying otherwise.

**The caveat — F2 below.** The new sweep is better because it now asks the *right* question for
this instance. But there is still **no mechanical gate** that a declared store has a writer: the
class was closed for `Target` by a hand-written test, not by a mechanism. I checked:

```
$ grep -rln "writeTarget\|lands nowhere" tests/ --include=*.ts
tests/unit/combat/systems.test.ts          <-- a test, not a gate over the store table
$ ls tests/architecture/                   # no store-writer gate among them
$ grep -rn "store-construction" tests/ --include=*.ts   # (no matches)
```

`src/sim/hash/store-construction.ts` is a **prose table** — `Target: "targeting pass writes it
(order 600); …"` — and nothing asserts it. That is the same shape as the four previous instances
this project has recorded (`Boss`, `Enemy`, `Player`, `Transform`), each of which was closed by a
fix rather than by a check. It is a **class-level gap**, not a defect in this diff: this diff
correctly fixes its instance. I record it as F2 rather than as a blocker because the §9 question
is whether *this change* is sound, and it is.

**C4: PARTIALLY-FIXED** — all four paths are correct and the instance is closed, but the class has
no mechanical gate (F2) and the fix introduces a real hot-path allocation (F1).

---

## The hot-path allocation — the finding the dispatch most expected. **F1: MEDIUM**

**`file:line`:** `src/sim/systems/targeting-system.ts:212`

**What is claimed.** The function's own docstring, which survived the fix, says:

> *"**Hot path (`AGENTS.md` §4, finding 93-3).** `SoAStore.get` allocates a fresh row object, so the
> previous `set(index, { ...row, targetHandle })` allocated one object per request per tick. This
> reads the store's hot-path scratch row and writes it straight back, so no per-request allocation."*

**What the repo does.** The fix **removed** the `forEachRow` read (correctly — that was N1) and
wrote the row as an object literal instead:

```ts
const existing = target.get(index);
…
target.set(index, { targetHandle: resolved, lockedAt });
```

`SoAStore.get` allocates a fresh row every call (`stores.ts:56-63`), and the `{ … }` literal is a
second fresh object. Both sit inside `TargetingSystem.run`, which is in the fixed-timestep update.
The docstring's promise — *"no per-request allocation"* — is now false, and it is the exact
allocation the original rewrite existed to avoid.

**Measured, at 1:1.** I wrapped the real store's `set` and recorded the **identity** of every row
object handed to it (a structural instrument, matching the method
`tests/unit/movement/hot-path-allocation.test.ts` already uses on this codebase, and for the
reason that file records: a heap sample did not discriminate):

```
$ cd /tmp/m7r5-fix && ./node_modules/.bin/vitest run tests/unit/combat/zz-r5-c4-alloc.test.ts
set() calls over 10 resolving ticks: 10
DISTINCT row objects handed to set(): 10
=> allocations per resolving request per tick: 1.00
 Test Files  1 passed (1)
```

**The control variable actually varies** — this was the check that made the result trustworthy.
The parent's production path calls `set` **zero times**, so a naive "parent vs fix" comparison
would have concluded the parent was allocation-free for the wrong reason:

```
$ cd /tmp/m7r5-parent && ./node_modules/.bin/vitest run tests/unit/combat/zz-r5-c4-alloc.test.ts
AssertionError: expected +0 to be 10
=> set() calls in the parent's production path: 0
```

So I ran a third arm — the parent with the row **pre-seeded**, the only branch on which its
`forEachRow` body can run:

```
$ cd /tmp/m7r5-parent && ./node_modules/.bin/vitest run tests/unit/combat/c4-parent-occupied.test.ts
[parent, PRE-SEEDED row] set() calls: 10
[parent, PRE-SEEDED row] DISTINCT objects: 1
[parent, PRE-SEEDED row] final row: {"targetHandle":2,"lockedAt":null}
 Test Files  1 passed (1)
```

| Arm | `set()` calls / 10 ticks | distinct objects | allocations per resolving request |
|---|---|---|---|
| parent, production (unoccupied) | 0 | 0 | — (the write never lands: N1) |
| parent, row pre-seeded | 10 | **1** | **0** — the scratch row genuinely reused |
| **`72be905`, production** | 10 | **10** | **1.00** |

**This is the honest form of the finding.** The parent's zero-allocation property was **real but
reachable only on a branch production never took**. The fix traded a genuine hot-path allocation
for correctness. It is a real regression against §4 and against `13` §6.1 rule 1 (*"no `new`, no
array/object literals"*), and it is **not** a reason to prefer the parent — the parent allocated
nothing because it did nothing.

**The rule bites, and it is the rule the dispatch named.** `AGENTS.md` §4: *"A hot path is any code
reached from the fixed-timestep update or the render loop; no allocation there."* `13-performance.md`
§6.1 rule 1 names object literals explicitly, and gate **A9** asserts `sim.hotPathAllocs == 0`.

**But A9 cannot catch it, and that is why this finding exists rather than being caught.** The
counter is never instrumented — it is a hardcoded zero:

```
$ grep -n "hotPathAllocs += 0" tests/unit/spawn/stress-scene.ts
391:    hotPathAllocs += 0;
```

and the stress scene that reads it never runs the targeting path at all — it calls
`stepSpawnDirector` and nothing else:

```
$ grep -n "stepSpawnDirector\|TargetingSystem" tests/unit/spawn/stress-scene.ts
341:    const spawned = stepSpawnDirector(state, world, 1, rng, scratch);
```

So the gate asserts a constant about a scene that does not exercise the code. **This is the
`AGENTS.md` §5 "a gate that cannot fail is a defect" shape**, and it is the mechanism by which F1
would survive every gate in the repo. I am reporting the allocation as the finding and the
unguarded gate as its consequence; the gate itself is pre-existing and outside this diff.

**Severity: MEDIUM, not HIGH.** Weighed on the evidence rather than on the rule's text:

- It is **one small monomorphic object per resolving request per tick**, not per entity and not per
  projectile. The request channel is one entry per firing ability instance (`ability-system.ts:239`),
  so at M7's reference load this is single-digit objects per tick.
- It violates an explicit, non-negotiable §4 rule — the rule does bite, and the docstring's claim
  that it does not is now false, which is the part I would fix first.
- It is not a *correctness* or determinism defect: allocation does not change the hash, and
  `hotPathAllocs` is a diagnostic whose gate does not currently run this code.
- It is not a step backwards from the parent in any behavioural sense, since the parent's
  zero-allocation branch was unreachable.

It is HIGH-adjacent because it is a §4 violation that the repo's own gate is blind to, and because
the fix leaves a comment asserting the opposite of what the code does. I have scored it MEDIUM on
impact and made the comment-accuracy part explicit so it cannot be waved away.

**The concrete fix, and its measured cost.** I prototyped the non-allocating write and verified it
preserves C1 and C2 behaviour exactly. Add a field-wise write to `SoAStore`:

```ts
setField(index: number, field: F, value: number): void {
  this.ensure(index + 1);
  this.columns.get(field)![index] = value;
  this.occupancy[index] = 1;
  if (index + 1 > this.highWater) this.highWater = index + 1;
}
```

expose it as `TargetStore.setTarget(index, targetHandle, lockedAt)`, and call that from
`writeTarget` instead of building a literal. Measured on the prototype:

```
[PROTOTYPE] writeTarget calls over 10 ticks: 10
[PROTOTYPE] object literals created by writeTarget: 0 (field-wise writes)
row at key 0 AFTER the request: {"targetHandle":2,"lockedAt":0}      <-- C1 preserved
tick 5 (first write): {"targetHandle":2,"lockedAt":5}
tick 6 (same target): {"targetHandle":2,"lockedAt":5}
tick 7 (target changed to nearer): {"targetHandle":3,"lockedAt":7}
tick 8 (target lost): {"targetHandle":0,"lockedAt":8}                <-- C2 preserved
 Tests  4 passed (4)
```

**Cost:** one new method on `SoAStore` (a store whose own docstring already designates `forEachRow`
as *"the hot-path read; use `get` for a one-off object read on a cold path"* — so a hot-path
*write* is the missing symmetric half, not a new idea), one thin wrapper on `TargetStore`, and one
call-site change. No interface widens, no layer moves, and the `get` read for `lockedAt` is
retained (it is the cold-ish part and its allocation can be removed separately by reading the
previous `lockedAt` through a new accessor if that is ever measured to matter). **I did not apply
this** — the dispatch says do not fix what I find — and I restored every file I touched for the
prototype, verified byte-identical below.

---

## F2 — LOW — the class is closed for the instance, not by a mechanism

**`file:line`:** `src/sim/hash/store-construction.ts:190`, and the absence of a gate over the
store table.

**What is claimed.** The commit message withdraws the old sweep claim and asserts the new
understanding: the class is *"a write that silently lands nowhere."*

**What the repo does.** The understanding is now correct and the fix is correct for `Target`. But
the class has now occurred **five times** in this project (`Boss`, `Enemy`, `Player`, `Transform`,
`Target` — the first four are enumerated in `target-store.ts`'s own header), and each time it has
been closed by a fix. Nothing mechanical prevents a sixth. `PER_ENTITY_STORES` declares a `remove`
per store, `store-construction.ts` records a prose reason per store, and **no test reads either to
assert that a declared store has a writer.** I checked all of `tests/architecture/` and found no
such gate (`grep -rn "PER_ENTITY_STORES\|store-construction" tests/architecture/*.ts` returns no
matches beyond unrelated hits).

**Why LOW and not higher.** It is not a defect *in this diff*: the diff fixes its instance and
correctly describes the class. It is a standing risk, and per `AGENTS.md` §3 *"if a check does not
exist yet, writing it is part of the change that needs it"* — but the check that this change needed
is the one it added (`systems.test.ts`, now genuinely non-vacuous, verified below). A general
store-writer gate is a new piece of architecture, and inventing it here would be scope beyond the
dispatch.

**The concrete fix, if the owner wants the class closed:** a table-driven architecture test
asserting that every store in `PER_ENTITY_STORES` (or every `=hashed` store in `HASH_STORE_ORDER`
that is not classified `No`) has at least one production `set`-family write site reachable from
`src/`, with the detector validated against a synthetic unwritten store as its positive control —
the same both-directions form `hot-path-allocation.test.ts` already uses. That converts "we found
it again" into "the test found it".

---

## The two added tests — both bite, in both directions

### `tests/unit/combat/systems.test.ts` — the §4 vacuity fix

**Neuter the thing it guards → red.** I deleted only the production write statement in
`writeTarget`:

```
$ cd /tmp/m7r5-fix
$ python3  # replace `target.set(index, { targetHandle: resolved, lockedAt });` with `void resolved; void lockedAt;`
$ ./node_modules/.bin/vitest run tests/unit/combat/systems.test.ts
 × R-5.6: TargetingSystem resolves a queued request into the Target store and drains the queue
 × R-5.6: two requests in one tick each resolve against their own origin (finding 93-3 reuse guard)
- Expected
+ Received
- 2
+ 0
 ❯ tests/unit/combat/systems.test.ts:172:41
 Test Files  1 failed (1)
      Tests  2 failed | 6 passed (8)
```

**Restore → green, and verified byte-identical:**

```
$ cp <original> src/sim/systems/targeting-system.ts
$ diff <(git show 72be905:src/sim/systems/targeting-system.ts) src/sim/systems/targeting-system.ts
RESTORE VERIFIED: byte-identical to 72be905
$ ./node_modules/.bin/vitest run tests/unit/combat/systems.test.ts
 ✓ tests/unit/combat/systems.test.ts (8 tests) 7ms
 Test Files  1 passed (1)
      Tests  8 passed (8)
```

**The old form was the §4 defect, proven rather than asserted.** I reconstructed the old
pre-seeding form (`target.set(0, { targetHandle: 0 })` before the run) against the **same deleted
production write**, in isolation:

```
OLD FORM row after deleted write: {"targetHandle":0}
OLD FORM asserted targetHandle: 0 expected (near): 2
 ✓ tests/unit/combat/vacuity.test.ts (1 test) 6ms
```

With production writing nothing, the old form read the value it had seeded itself (`0`) and its
assertion was satisfied by that stale value; the resolved handle the system actually produced was
`2`. **That is "still passes when the implementation body is deleted"**, exactly. The new form
removes the seed, so the row's existence is now produced by the code under test — which is why it
goes red above. The fix was necessary and the test now tests the wiring.

**Opposite direction — does it reject something it should accept?** No. On the unmodified tree all
8 tests pass, and the two rewritten `R-5.6` tests assert *positive* behaviour (the drain, the
nearest-of-two choice, the per-origin reuse guard). I found no input the new form wrongly rejects;
the only structural change is that the store is now installed empty, which can only make the test
stricter, never reject a correct production run.

### `tests/determinism/lab-recording.test.ts` — the provenance guard

**Neuter → red, on all three axes it checks.** I mutated the committed artifact along each axis
separately (`AGENTS.md` §6: vary axes against each other):

```
AXIS 1 — note nulled (the silent-drop this guards):
 × the committed evidence carries its revision provenance (M7 re-review N4) 2ms
AssertionError: damage: revisionNote is null/absent — a regeneration dropped the provenance
explaining why these digests moved. Regenerate with --revision-note "<why>".
 Tests  1 failed | 5 passed (6)

AXIS 2 — placeholder note satisfying truthiness only ('revised by me', 13 chars):
AssertionError: expected 13 to be greater than 80

AXIS 3 — 200-char note WITHOUT the phrase ('A'×200):
AssertionError: expected 'aaa…' to contain 'revised by'
```

Three distinct guards, three distinct reds, each with its own message. The test is not vacuous.

**Restore → green.** `cmp` against my saved copy: **byte-identical**, and 6/6 pass.

**Opposite direction — does it reject a legitimate note?** No. I substituted a realistic
provenance sentence (*"Revised by a later change on 2026-11-02 because the World gained a folded
Effect store, which moves every derived R-16.5 digest by construction."*):

```
 ✓ tests/determinism/lab-recording.test.ts (6 tests) 35ms
      Tests  6 passed (6)
```

It accepts a genuine note and rejects a missing, trivial, or content-free one. The `length > 80`
and `contains "revised by"` guards are weak but real, and the test's own comment says so — I
confirm the characterization is accurate rather than overclaiming.

---

## Gates reproduced

All five gates, run in `/tmp/m7r5-fix` (the revision under review), on a tree verified pristine
after all my counterfactuals:

| Gate | Command | Result | Expected |
|---|---|---|---|
| Full suite | `pnpm run test` | **2 failed / 1754 passed** (1756) | 2 / 1754 ✓ |
| Determinism | `pnpm run test:determinism` | **54 passed** (9 files) | 54 ✓ |
| Typecheck | `pnpm run typecheck` | clean, no output | clean ✓ |
| Lint | `pnpm run lint` | green, `All matched files use Prettier code style!` | green ✓ |
| Depcruise | `pnpm run depcruise` | **0 violations**, `300 modules, 1187 dependencies` | 0 ✓ |

The failing set is **exactly** the two known BLK-C files and nothing else:

```
$ pnpm run test 2>&1 | grep "FAIL" | sort -u
 FAIL  tests/headless/classic-run.test.ts > …Classic run reaches its terminal RunResult…
 FAIL  tests/headless/survival-run.test.ts > …Survival run reaches its terminal RunResult…
AssertionError: M5 gate condition FAILED: a Classic run did not reach a terminal RunResult.
AssertionError: M5 gate condition FAILED: a Survival run did not reach a terminal RunResult.
```

Per the dispatch these are **not** reported as findings: enemies never spawning is the milestone's
known blocker (BLK-C), in M4's scope, outside this diff.

**One measurement note, because a count that differs from the brief deserves saying out loud.**
An earlier run of mine reported **1757 passed**. That figure was taken while my own three probe
tests were still inside the tree, and my probes added exactly 3 passing tests. With the probes
removed the count is **1754 / 2 failed**, matching the dispatch. The dispatch's expected number is
the correct one; the discrepancy was mine, was explained, and is not a flake. I am stating it
rather than quietly reporting the matching number, because "I got the expected answer" after an
unexplained different reading is exactly the kind of claim this repo has been burned by.

---

## Restores verified — no reviewer residue

Every file I touched was inside `/tmp/m7r5-fix` or `/tmp/m7r5-parent`; nothing was written to
`/Users/kylewang/projects/HORDEN`, whose `git status --porcelain` is empty.

```
$ diff -r -x node_modules -x '*.png' /tmp/m7r5-verify /tmp/m7r5-fix
IDENTICAL — no reviewer residue (PNG excluded: documented non-byte-reproducible)

$ for f in src/sim/ecs/stores.ts src/sim/systems/targeting-system.ts src/sim/combat/target-store.ts; do
    diff <(git show 72be905:$f) $f >/dev/null && echo "IDENTICAL: $f"; done
IDENTICAL: src/sim/ecs/stores.ts
IDENTICAL: src/sim/systems/targeting-system.ts
IDENTICAL: src/sim/combat/target-store.ts

$ diff <(git show 72be905:tests/unit/combat/systems.test.ts) tests/unit/combat/systems.test.ts
systems.test.ts IDENTICAL
$ cmp /tmp/m7r5-c3/dmg-orig.json docs/evidence/M2/M2-damage-lab.json
damage json RESTORED byte-identical
```

The **only** file differing anywhere in my export is `docs/evidence/M2/M2-damage-lab.png`, which
`pnpm feel` re-captured; `docs/evidence/M2/README.md` documents that the PNG's rasterisation is not
byte-reproducible. Both `.json` files are byte-identical. All reviewer probe files were deleted;
`diff -r` over the whole tree confirms it.

---

## What I checked and found nothing on

Per §2, a null result is legal only with the enumeration behind it:

1. **The key convention, writer vs readers.** The previous re-review (N1, in
   `M7-rereview-high-fixes.md`) claimed three components disagreed about the `Target` store's key.
   I checked the current state, because a claim of that severity should be re-verified rather than
   inherited. The writer keys by `request.requesterIndex`, which `ability-system.ts:239` sets to
   `instance.slotIndex`; the gameplay readers `slotHasTarget` (`ability-system.ts:200`) and
   `targetHandleFor` (`targeting-side.ts:99`) both read `instance.slotIndex` as well. **They
   agree.** The only reader using a different key is `readLockOnHandle` in
   `publish-render-snapshot.ts:276`, which uses `PLAYER_SLOT_INDEX = 1`; that is a publish-only
   value explicitly documented as such, and the camera does not currently consume it (grep for
   `lockOnHandle` in `src/render/game/camera.ts` finds it only in a docstring, and `camera.ts` is
   **unchanged by this commit**). So there is a latent doc/reader mismatch for a not-yet-built
   lock-on feature, but it is **pre-existing, outside this diff, and consumes nothing** — I am
   recording it as an observation, not a finding against `72be905`.
2. **Every `PER_ENTITY_STORES` entry has a constructor.** I checked all eight (`Health`,
   `StatusEffects`, `Summon`, `Boss`, `Enemy`, `Player`, `Transform`, `Target`) — all constructed.
   No store is declared-but-unbuilt at this revision.
3. **`forEachRow` callbacks that also write — tree-wide, validated against the parent control.**
   One hit remains and it is the comment documenting the bug (`targeting-system.ts:169`).
4. **The `update` path of the new write must not clobber other rows.** The old code's
   `if (i !== index) return` guard was load-bearing because it swept; the new code addresses the
   row directly by index, so the guard is no longer needed and its removal is safe. C2's tick-7
   probe (two enemies live, only the requested index updated) exercises this.

---

## §9 verdict

**§9's condition — "no blocker and no high finding" — is MET.**

- **No blocker.** C1 is fixed with a working failing counterfactual on a live sim; the store is
  written, the row exists, the resolved target is no longer discarded. Nothing in this diff breaks
  a rule that would stop the milestone.
- **No high finding outstanding.** C2 and C3 are fixed and verified in both directions with
  controls. The one substantive new finding, **F1 (MEDIUM)**, is a real `AGENTS.md` §4 hot-path
  allocation regression with a measured rate (1.00 per resolving request per tick), a demonstrated
  blind gate (A9's counter is a hardcoded `+= 0` over a scene that never runs this code), and a
  prototyped non-allocating fix whose cost I measured. **MEDIUM is a judgement I am making
  explicitly and with reasons stated above, not a way of avoiding the §9 bar** — the finding
  violates a named rule and the code comment asserts the opposite of what the code does, so it must
  be fixed before this path is load-bearing; but it does not change behaviour, the hash, or any
  gate's outcome, and it is not a regression away from the parent, whose zero-allocation branch was
  unreachable. **F2 (LOW)** is a class-level standing risk, not a defect in this change.

**The two tests added are both genuinely non-vacuous**, verified by neutering each and watching it
go red, and neither rejects legitimate input.

**So the round closes on the two fixes, and F1 should be fixed in the same change or carried as an
explicitly accepted, dated known limitation with its measurement.** If the coordinator judges a
§4 hot-path violation to be a HIGH regardless of its magnitude, then §9 is **not** met and F1 must
be fixed first — and I would not argue hard against that reading, because the rule is
non-negotiable in `AGENTS.md` and the fix costs one method and one call site, which I have already
prototyped and verified. My honest position: the *rule* is violated; the *impact* is medium; the
fix is cheap enough that the distinction does not need to be argued.

**What I could not verify.** The render/browser flow is outside this dispatch, so C1–C4 are
verified headless only; nothing here is evidence about the user-facing flow. The PNG's
byte-stability is not verifiable by construction, as its README states. And the C3 guard's
timing limit is real: it protects the committed artifact, not the generator, so a regressed
generator is caught one run late.