# M7 re-review — the `fbeac95` HIGH fixes (round 4, fresh reviewer)

**Reviewer:** `m7-r4-rereview` — fresh session, did not author any of this, did not see the
authors' rationale beyond what the dispatch quoted. Job was to falsify, not confirm.

**The tree I measured in.** Every measurement below was taken in a **private export**, so no
other writer could move under me:

```
cd /Users/kylewang/projects/HORDEN && git archive fbeac95 | tar -x -C /tmp/m7r4-84239
```

`/tmp/m7r4-84239` has no `.git`; it cannot be mutated by anyone but me. `node_modules` is a
**symlink** to the repo's, which supplies dependencies only and cannot change the source under
test. Secondary private exports were taken the same way: `/tmp/m7r4-parent` (`a02c355`),
`/tmp/m7r4-e5` (`e5cac4e`), `/tmp/m7r4-8b` (`8b8a384`), `/tmp/m7r4-head` (`HEAD` = `7f4edee`).
One measurement was taken in round 1's own preserved tree `/tmp/m7r3-base` — called out where it
appears.

**The revision under review: `fbeac9559903fd19e2f175838562a1747950b215`**, against father
`a02c355a7e961cde619161304c5672752e6ab762`. Repo `HEAD` at review time is
`7f4edee1d0d89a5e56de5f685b5ff60f7ab80fc6`; later commits in the range were reviewed as the
brief directs.

**I wrote nothing to the repo except this report.** `git status --porcelain` is empty at the end
of the review. Every file I mutated was in a private export, and each was restored and verified
byte-identical (the `diff` against `git show <rev>:<path>` for each appears below).

**Why this mattered here, concretely.** Round 1's own timing figures — the ones the corrected
`vitest.config.ts` comment now rests on — are **only reproducible in round 1's tree**, and are
**not** reproducible at `fbeac95`'s descendants. That is finding **N3** below, and it is the
"measured a different population" failure the dispatch warned about, arriving from the opposite
direction: the numbers are real, but they were measured somewhere the comment does not claim.

---

## Verdicts on the two findings

| Finding | Verdict | Evidence |
|---|---|---|
| **F1** — `TransformStore.settle()` silent no-op | **FIXED** | probe: 3 passed at `fbeac95`, 2 failed at parent |
| **F2** — vacuous loadout-reachability test | **FIXED** | counterfactual matrix below, both directions |
| **The sweep** — was the class swept? | **NOT COMPLETE** | live instance found, one commit later — N1 |

### F1 — FIXED

Textually, line 307 of `src/sim/combat/transform-store.ts` is where round 1 cited it, and the
method now writes through `this.store.set`:

```
$ git show fbeac95:src/sim/combat/transform-store.ts | grep -n "settle(index: number)" -A 24
307:  settle(index: number): void {
...
320:    const previous = this.store.get(index);
321:    if (previous === undefined) return;
322:    const row = this.rowScratch;
...
331:    this.store.set(index, row);
```

Text is not a result, so I built a behavioural probe with a **working control** — the same probe
run against the buggy parent must fail, or the probe proves nothing (§6, "verify your control
variable actually varies the thing it claims to vary").

```
$ cd /tmp/m7r4-84239 && ./node_modules/.bin/vitest run tests/unit/combat/zz-f1-probe.test.ts
stdout | ... > settle moves the interpolation buffer to the current values
after settle: {"x":99,"y":0,"z":33,"rotY":0.25,"facingX":0,"facingZ":0,"prevX":99,"prevZ":33,"prevRotY":0.25}
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

```
$ cd /tmp/m7r4-parent && ./node_modules/.bin/vitest run tests/unit/combat/zz-f1-probe.test.ts
 FAIL  ... > settle preserves rotY and the facing mirror
AssertionError: expected 1.5 to be 2.5
 Test Files  1 failed (1)
      Tests  2 failed | 1 passed (3)
```

Same probe, same file: **3 passed at `fbeac95`, 2 failed at `a02c355`.** The probe
distinguishes the two hypotheses, so the pass is evidence. `settle` now writes, preserves
`x`/`z`/`rotY`, and leaves an unoccupied slot a no-op rather than a crash.

The fix also grew the write: it now carries `y`, `facingX`, `facingZ` from `previous` rather
than only three fields, which is correct — the scratch row is reused across calls, so omitting a
field would write stale scratch into it.

### F2 — FIXED, and the fix was necessary

I ran the counterfactual rather than reading the diff. The matrix below varies two axes against
each other (§6) — **which test form** times **whether the production caller exists** — because
either axis alone cannot show the defect.

| Test form | caller **deleted** | caller **present** |
|---|---|---|
| **Old** (pre-`fbeac95`) | **PASS** ← vacuous | PASS |
| **New** (`fbeac95`) | **FAIL** | PASS |

The two counterfactual states, verbatim:

```
$ cd /tmp/m7r4-84239 && sed -i '' '607s|^  publishStartingLoadout|  // NEUTERED BY REVIEWER: publishStartingLoadout|' src/sim/bootstrap.ts
$ grep -n "publishStartingLoadout(world" src/sim/bootstrap.ts
607:  // NEUTERED BY REVIEWER: publishStartingLoadout(world, config.creatureId);
```

**(1) Production caller deleted, new test form — FAILS:**

```
$ ./node_modules/.bin/vitest run tests/unit/spawn/reward-drops.test.ts
 × R-5.2: the run starts with a published, non-null slot set 2ms
AssertionError: expected null not to be null
 ❯ tests/unit/spawn/reward-drops.test.ts:425:23
 Test Files  1 failed (1)
      Tests  1 failed | 14 passed (15)
```

**(2) Caller restored, new test form — PASSES:**

```
$ cp /tmp/bootstrap-orig.ts src/sim/bootstrap.ts
$ diff <(git show fbeac95:src/sim/bootstrap.ts) src/sim/bootstrap.ts   # (from the repo)
RESTORE VERIFIED: byte-identical to fbeac95
$ ./node_modules/.bin/vitest run tests/unit/spawn/reward-drops.test.ts tests/unit/spawn/zz-oldform.test.ts
 ✓ tests/unit/spawn/zz-oldform.test.ts (1 test) 3ms
 ✓ tests/unit/spawn/reward-drops.test.ts (15 tests) 13ms
 Test Files  2 passed (2)
      Tests  16 passed (16)
```

**(3) The old form would have passed in BOTH states — so the fix was necessary.** I
reconstructed the old helper faithfully (it calls `publishStartingLoadout(sim.world, "emberling")`
itself and asserts its own return) and ran it **with the production caller still deleted**:

```
$ ./node_modules/.bin/vitest run tests/unit/spawn/zz-oldform.test.ts
 ✓ tests/unit/spawn/zz-oldform.test.ts (1 test) 3ms     # <-- caller DELETED, still green
 Test Files  1 passed (1)
      Tests  1 passed (1)
```

**This is the finding stated as a measurement.** With the production wiring removed, the old form
is green and the new form is red. The old test tested the function, not the wiring; the rewrite
converted a vacuous pass into a real assertion. `AGENTS.md` §4's defect, confirmed and closed.

**(4) The negative test is non-vacuous.** I neutered the null-return into a silent fallback
(unknown id → emberling's kit — precisely the fake functionality §5 forbids) and confirmed the
new negative test goes red:

```
$ python3 # replace `if (row === undefined) return null;` with a fallback to CREATURE_LOADOUT[0]
$ ./node_modules/.bin/vitest run tests/unit/spawn/reward-drops.test.ts
 ❯ tests/unit/spawn/reward-drops.test.ts:439:33
    439|     expect(abilitySlotsOf(sim)).toBeNull();
 Test Files  1 failed (1)
      Tests  1 failed | 14 passed (15)
```

**Restores verified.** `git diff --stat fbeac95 -- src/sim/bootstrap.ts
src/sim/progression/start-loadout-caller.ts tests/unit/spawn/reward-drops.test.ts` is empty for
my edits; full-tree `diff -r` of my export against a clean `fbeac95` export reports
**IDENTICAL — no residue from any counterfactual**. My scratch test file
`zz-oldform.test.ts` was deleted.

---

## The sweep verdict — NOT COMPLETE

The author's commit message claims:

> *"Every remaining get()-then-mutate hit is a read, or the comment documenting the bug; no live
> instance of the class remains."*

**That claim is false as stated.** Two things: within its own narrow scope it holds, and one step
outside that scope a live instance of the *same failure shape* was already sitting in the tree.

### What I checked, and the command and output for each

**Sweep A — `get()`-then-mutate over the whole tree, with a validated control.** I wrote a
detector and validated it against the parent, where the bug is known to exist:

```
$ cd /tmp/m7r4-parent && node sweep3.mjs        # CONTROL: a02c355, settle is the known bug
### src/sim/combat/transform-store.ts:310  mutates 'row' obtained at :308
    get: const row = this.store.get(index);
    mut: row.prevX = row.x;
### ...311 ...   ### ...312 ...
TOTAL: 3
```

```
$ cd /tmp/m7r4-84239 && node sweep3.mjs         # fbeac95 — the tree under review
TOTAL: 0
```

The detector finds the known bug on the control and finds nothing at `fbeac95`. **F1's own fix is
real, and the class *as `SoAStore.get()`* is clean.**

**Sweep B — the same class by whole-file scope, to catch wrappers A might miss** (a wrapper like
`transform.get()` delegates to the copy-returning `get`, so it is the same trap):

```
$ node /tmp/sweep5.mjs
src/sim/snapshot/publish-render-snapshot.ts:399 mutates 'state' (from get at :311)
src/sim/snapshot/publish-render-snapshot.ts:356 mutates 'scout' (from get at :330)
src/sim/systems/stage-system.ts:379 mutates 'scratch' (from get at :239)
src/sim/systems/stage-system.ts:439 mutates 'scratch' (from get at :239)
src/sim/systems/stage-system.ts:500 mutates 'scratch' (from get at :239)
src/sim/systems/targeting-system.ts:177 mutates 'row'  (from get at :135)
TOTAL: 6
```

Five are **false positives, and I checked each one rather than assuming** — `STATE`
(`publish-render-snapshot.ts:150`), `SCOUTS` (`:166`) and `scratchByWorld`
(`stage-system.ts:192`) are all `WeakMap`s, whose `get` returns a **retained live object**, not a
fresh copy; the three `stage-system.ts` hits are a function *parameter* named `scratch`, not a
`get()` result at all. Mutating a retained object is legitimate.

The sixth is the one real candidate, and I tested it rather than reading it.

**Sweep C — every `forEachRow` callback that mutates the reused scratch row** (the *different*
trap the brief names):

```
$ node sweep4.mjs
  src/sim/ecs/stores.ts:93            row[field] = ...     (the store filling its own scratch)
  src/sim/systems/targeting-system.ts:177   row.targetHandle = handle ?? 0;
TOTAL forEachRow-mutate sites: 2 (production)
```

**Sweep D — all resources reachable, not only `src/sim/**`.** A, B and C walked `src/`, `tests/`
and `tools/` — including `src/app/dev/**` (the feel harness and fight lab), `src/render/**`, and
every test helper that builds a store. The only scratch-mutation hits anywhere are the two above.

The lead asked me to check `src/app/dev/**` and `src/render/**` specifically because they install
their own stores. They do — `fight-lab.ts:309`, `feel-harness.ts:205,211`,
`lab-observation.ts:114`, `lab-recording.ts:124` — and **none** mutates a `get()` result or a
`forEachRow` row. Sweep A's `TOTAL: 0` covers them by construction, since it walked those files.

### `targeting-system.ts:177` is SOUND — the lead's hypothesis 1 confirmed

The lead flagged this and asked me to check it properly rather than accept the reading:

```
src/sim/systems/targeting-system.ts:175-179
  target.forEachRow((i, row) => {
    if (i !== index) return;
    row.targetHandle = handle ?? 0;   // mutates the REUSED scratch row
    target.set(i, row);               // ...then writes it straight back
  });
```

**The lead's reading is correct, and I confirmed it four ways with wrong-variant controls:**

```
$ ./node_modules/.bin/vitest run tests/unit/combat/zz-scratch-probe.test.ts
A: mutate scratch then set() — the write LANDS                       ✓
B (CONTROL/WRONG): mutate scratch WITHOUT set() — the write is LOST  ✓
C (CONTROL/WRONG): unguarded sweep clobbers other rows               ✓
   C result: [{"targetHandle":999,"lockedAt":1},{"targetHandle":999,"lockedAt":2}]
D: set() does NOT retain the scratch reference                       ✓
 Test Files  1 passed (1)   Tests  4 passed (4)
```

- **Does `set` retain the reference?** No. `SoAStore.set` (`stores.ts:46-52`) copies field by
  field into `Float64Array` columns. Probe **D** proves it: mutating the caller's object *after*
  `set` leaves the stored value unchanged.
- **Does anything read the scratch between mutation and `set`?** No. The two statements are
  adjacent, inside the callback, with no intervening call.
- **Can the mutation leak into a different row's write?** Not as written — the
  `if (i !== index) return` guard is what prevents it, and probe **C** demonstrates the guard is
  load-bearing by removing it and watching both rows get clobbered.

So this is the documented hot-path idiom working as designed, not a live instance. **The lead's
hypothesis 1 is confirmed: sound.**

### The sweep's real gap — N1, one commit after `fbeac95`

The class was swept as *"does anything mutate a row returned by `get()`"*. It was **not** swept as
*"does anything write to a store whose row nothing creates"* — and that is the same defect with
the same consequence. See **N1** below: a write that lands nowhere, inside the very commit
(`e5cac4e`) whose message congratulates the sweep for its instincts.

---

## New findings

### N1 — BLOCKER — the `Target` store's only production writer can never run; every resolved target is discarded

**`file:line`:** `src/sim/systems/targeting-system.ts:167-180` (the writer) —
`src/sim/abilities/ability-system.ts:239` (the key it is called with) —
`src/sim/snapshot/publish-render-snapshot.ts:276` (the independent reader, which disagrees).

**What is claimed.** `e5cac4e`'s message and `store-construction.ts:190` both claim the targeting
pass now writes the store:

> *"That reason had expired — TargetingSystem (order 600) writes it and sim/abilities now fills the
> targetRequests channel it drains."*
>
> `Target: "targeting pass writes it (order 600); sim/abilities fills sim.targetRequests — M7"`

`component-stores.ts:103` claims the key: *"Keyed by the **requester's** slot."*

**What the repo does.** `writeTarget` only ever *updates* a row that already exists, because
`forEachRow` visits only occupied slots — and `set` is inside the callback:

```ts
target.forEachRow((i, row) => {
  if (i !== index) return;   // no row for i === index -> this never fires
  row.targetHandle = handle ?? 0;
  target.set(i, row);
});
```

**Nothing in `src/` ever creates a `Target` row.** Exhaustive search — the only production `set`
on the store is line 178, inside that callback:

```
$ grep -rn 'byName.get("Target")' src/ --include=*.ts -A6 | grep -E "\.set\(|\.remove\(|forEachRow"
src/sim/combat/component-stores.ts-244-  ...remove(idx(handle))
src/sim/systems/targeting-system.ts-170-  forEachRow(fn: ...)
src/sim/systems/targeting-system.ts:178:      target.set(i, row);
```

There is no writer to the store anywhere else: `PER_ENTITY_STORES` has a `remove` for `Target`
(`component-stores.ts:242-245`) and **no `set`**. So `remove` is dead code and the row is never
created. Measured end-to-end on a real sim — a direct probe of the store's control flow against
the **real** `TargetStore`:

```
$ ./node_modules/.bin/vitest run tests/unit/combat/zz-target-row.test.ts
writeTarget LANDS when a row already exists                       ✓
writeTarget is a SILENT NO-OP when no row exists for that slot    ✓
   row after write attempt: undefined
CONTROL: the guard is load-bearing — without it, other rows get clobbered ✓
```

And on a live sim, 300 ticks, with requests genuinely being produced:

```
$ ./node_modules/.bin/vitest run tests/unit/combat/zz-target-e2e.test.ts
Target store present: true
Target rows after 300 ticks: []
max targetRequests seen at a tick boundary: 1
```

**The requests are produced, the store exists, and the row is never created.** So the targeting
pass computes the correct nearest target every tick and throws it away — `targetHandleFor`
(`targeting-side.ts:133-141`) returns `null` forever, and `slotHasTarget` is `false` forever.

**The key is also wrong, independently of the missing row.** With a row present (which production
never arranges), the write lands at the requester's **ability `slotIndex`**, not the entity index
the store is declared keyed by:

```
$ ./node_modules/.bin/vitest run tests/unit/combat/zz-mismatch2.test.ts
enemy handle=2  player entity idx=1
target.get(0) [writeTarget's key = ability slotIndex] targetHandle = 2
target.get(1) [snapshot PLAYER_SLOT_INDEX]           targetHandle = 0
=> the resolved target is stored where the snapshot does NOT read it
```

Three components disagree about the key, and all three are in the tree:

| Where | Key used | Says |
|---|---|---|
| `M2_STORE_KEYING` (`component-stores.ts:107`) | `"entity-index"` | keyed by **the requester's slot** |
| `writeTarget` via `ability-system.ts:239` | `instance.slotIndex` | ability-slot ordinal (0,1,2…) |
| snapshot reader (`publish-render-snapshot.ts:256,276`) | `PLAYER_SLOT_INDEX = 1` | entity index |

For the player these differ: ability `slotIndex` is **0**, entity index is **1**. `slotIndex` is
documented in `instance.ts:60-66` as *"Where an instance sits in the run's slot layout (`04`
§5.2). `0` is the creature's starting ability"* — an ability-table ordinal, not an entity handle.
A future lock-on feature would write at key 0 and read at key 1.

**Why the tests do not catch it.** `tests/unit/combat/systems.test.ts:91` is titled
*"R-5.6: TargetingSystem resolves a queued request into the Target store"*, and it passes — but it
**hand-installs the store and pre-creates the row**, which is exactly the precondition production
never satisfies:

```
tests/unit/combat/systems.test.ts:102-104
    const target = new SoAStore(["targetHandle"]);
    target.set(0, { targetHandle: 0 });          // <-- the row production never creates
    (harness.sim.world.stores as ...).byName.set("Target", target);
```

The test supplies the missing row by hand, then asserts the system updates it. That is the same
shape as F2: green while the production path is broken.

**Concrete fix.** Two changes, both required:
1. **Create the row.** `writeTarget` must call `target.set(index, row)` with the store's current
   row or a zeroed one when `get(index)` is `undefined` — e.g. read via `get`, and if
   `undefined`, seed `{ targetHandle: 0, lockedAt: 0 }`, then write. A writer that can only
   update never writes.
2. **Pick one key.** Either key the store by ability `slotIndex` and change
   `M2_STORE_KEYING.Target` to say so (and correct the snapshot reader at
   `publish-render-snapshot.ts:276`), or make `requesterIndex` the requester's **entity index**
   and fix the three consumers. `M2_STORE_KEYING` is authoritative on the declared key, so the
   smallest change is to make the writers and readers conform to it.

**Severity: BLOCKER.** The seam `e5cac4e` reports as closed is not closed: the target the ability
system resolves is discarded on every tick. It is the same "silent no-op write" class as F1 — the
defect the round under review exists to close — and it survived into the commit *after* the fix,
in the same sweep the author described as complete. It is also `R-5.3`-adjacent: *"while a valid
target exists"* is honestly false forever.

### N2 — HIGH — `lockedAt` has no writer, so half the store's `=hashed` state is permanently zero

**`file:line`:** `src/sim/combat/target-store.ts:49` (`TARGET_STORE_FIELDS`) and
`src/sim/hash/hashed-fields.ts:79` (`Target: ["targetHandle", "lockedAt"]`).

**What is claimed.** `target-store.ts:35` and `e5cac4e`'s message:

> *"The fold reads `targetHandle` … and `lockedAt` (the `R-4.4` lock-on watermark). Both are state
> whose divergence would change a future tick."*

**What the repo does.** `lockedAt` is **never written anywhere in `src/`**:

```
$ grep -rn "lockedAt" src/ --include=*.ts
src/sim/combat/component-stores.ts:103:  // (`targetHandle`, `lockedAt`). Keyed by the **requester's** slot, ...
src/sim/combat/target-store.ts:5:    ... [`targetHandle`, `lockedAt`] ...
src/sim/combat/target-store.ts:35:   ... and `lockedAt` (the `R-4.4` lock-on watermark) ...
src/sim/combat/target-store.ts:49: export const TARGET_STORE_FIELDS = ["targetHandle", "lockedAt"] as const;
src/sim/hash/hashed-fields.ts:79:   Target: ["targetHandle", "lockedAt"],
src/sim/hash/projection-sites.ts:104:   description: "02 §4.4 Target row (targetHandle, lockedAt, lastThinkTick)",
```

Every hit is a declaration, a comment or the manifest — **no assignment**. The column is a
zero-initialised `Float64Array` slot that nothing writes, so it contributes a constant to the
digest and hashes the *absence* of state as though it were state. The comment's claim that the
fold reads two pieces of live state is therefore half false.

The fold itself is correct — it reads both declared columns through `slots()`+`get()`
(`state-hash.ts:157-171`), which I verified:

```
$ ./node_modules/.bin/vitest run tests/unit/combat/zz-fold.test.ts
fold would read: [[0,{"targetHandle":3,"lockedAt":9}],[4,{"targetHandle":8,"lockedAt":1}]]
 Test Files  1 passed (1)   Tests  3 passed (3)
```

So the defect is not the fold — it is a `=hashed` manifest field with no producer, which is the
degenerate case `hashed-reachability` exists to catch and did not.

**Concrete fix.** Either give `lockedAt` a writer on the lock-on path (`R-4.4`), or drop it from
`HASHED_FIELDS.Target` until the lock system lands and classify it owed by name — the second is
the honest option while no lock system exists, and it must be done at the manifest owner, not per
consumer (`AGENTS.md` §1).

**Severity: HIGH.** It is a declared capability (`R-4.4`) with no implementation whose absence is
recorded as present — and unlike `lockedAt` sitting inert, the manifest asserts the hash covers it.

### N3 — MEDIUM — the corrected `vitest.config.ts` comment is built on numbers measured in a different tree

**`file:line`:** `vitest.config.ts:42-47`.

**What is claimed.** The corrected comment (committed in `7f4edee`) says:

> *"three fresh runs of the base tree give `2 failed` with an identical failing set every time, and
> the two failures are `AssertionError`s at ~989 ms and ~1074 ms — about a fifth of the 5 s
> default, so they were never near the timeout at all."*

**What the repo does.** Those two figures are **real, but only in the tree round 1 measured**, and
they do **not** hold at the revision this comment was committed against. Measured:

```
$ cd /tmp/m7r4-8b && ./node_modules/.bin/vitest run tests/headless/classic-run.test.ts tests/headless/survival-run.test.ts --reporter=verbose
 × ... drives a Classic run to a TERMINAL state ... 18872ms
 × ... drives a Survival run past its first periodic boss ... 21041ms
```

```
$ cd /tmp/m7r4-84239 && ./node_modules/.bin/vitest run tests/headless/classic-run.test.ts tests/headless/survival-run.test.ts --reporter=verbose
 × ... drives a Classic run to a TERMINAL state ... 17663ms
 × ... drives a Survival run past its first periodic boss ... 19717ms
```

Not "a fifth of the 5 s default" — **three to four times the 5 s default**. The numbers are
reproducible only in round 1's own preserved tree:

```
$ cd /tmp/m7r3-base && ./node_modules/.bin/vitest run tests/headless/classic-run.test.ts tests/headless/survival-run.test.ts
 Test Files  2 failed (2)
      Tests  2 failed | 5 passed (7)
   Duration  2.23s
$ ... --reporter=verbose
 × ... drives a Classic run to a TERMINAL state ... 1077ms
 × ... drives a Survival run past its first periodic boss ... 1150ms
```

**2.23 s and 1077/1150 ms in `/tmp/m7r3-base`** — matching round 1's reported `~989`/`~1074` ms.
That tree has **no `src/sim/combat/transform-store.ts`** (and no `target-store.ts`), so it
predates `fbeac95`; `projectile-system.ts` is 153 lines there against 298 at `HEAD`, and
`ability-system.ts` 148 against 272. The later seams added real per-tick work, so the same
40,000-tick drive now costs ~17–21 s.

**Assessment — and I want to be careful here, because the direction of the error matters.** The
comment's *conclusion* is **correct and better supported than it claims**: the failing tests take
**17–21 s**, which is not a timeout either (they fail on `AssertionError`, and the raised 120 s
budget is not what they are hitting). The base gate *was* already deterministic. `tests/headless/**`
is byte-identical across the range, which I verified:

```
$ git diff --stat a02c355..fbeac95 -- tests/headless/
(empty)
$ git log --oneline a02c355..HEAD -- tests/headless/
(empty)
```

The defect is evidentiary, not causal: an **unreviewed fix now carries a stale measurement
imported from the very reviewer whose refutation it is recording**, presented as if measured
against this tree. That is the "measured a different population" failure the dispatch warns
about — one tree over. The fix is one sentence: re-measure at the revision, or say plainly that
the figures are round 1's, taken at `8b8a384`-era, and that the current failing set steps 40,000
ticks at ~17–21 s and still is not a timeout.

**Severity: MEDIUM.** No behaviour depends on it; the wrongness is in the evidence chain of a
comment whose entire purpose is to be trustworthy about an earlier wrongness.

### N4 — MEDIUM — the `revisionNote` fix does not survive the regeneration it exists to survive

**`file:line`:** `src/app/dev/lab-recording.ts:170-176` (`revisionNote: string | null = null`),
`tools/feel-lab.mjs` (`--revision-note`), and `tests/determinism/lab-recording.test.ts:60-73`
(the test that does not guard it).

**What is claimed.** `03905ad`'s message:

> *"my evidence regeneration silently DELETED M5's 1,390-char revisionNote. … **Fixed at the root
> rather than by re-pasting**: `revisionNote` is now a declared field of `LabRecording` … Provenance
> a generator cannot carry is provenance that WILL be lost on the next run."*

**What the repo does.** The field is declared — but it **defaults to `null`**, so a regeneration
that does not pass the flag **still overwrites the note with `null`**. I ran the actual
regeneration, both directions, and restored after each:

```
$ cp docs/evidence/M2/M2-damage-lab.json /tmp/M2-damage-orig.json   # 859-char note present
$ node tools/feel-lab.mjs --lab damage --revision-note "test"
json: docs/evidence/M2/M2-damage-lab.json (tapeId=M2-damage-lab seed=1592590338 checkpoints=3)
$ python3 -c "import json;print(repr(json.load(open('docs/evidence/M2/M2-damage-lab.json'))['revisionNote']))"
'test'                                   # flag carried -> note replaced by the flag's value

$ cp /tmp/M2-damage-orig.json docs/evidence/M2/M2-damage-lab.json   # restore the 859-char note
$ node tools/feel-lab.mjs --lab damage                              # NO flag
$ python3 -c "..."
revisionNote after no-flag regen: None
length: MISSING                          # <-- the M5 loss, reproduced exactly
```

**The defect `03905ad` set out to fix still reproduces.** Running the project's own generator the
ordinary way (`pnpm feel --lab damage`, no flag) deletes the hand-written provenance note.

**And nothing catches it.** The guarding test never asserts the note survives:

```
$ python3 -c "set revisionNote to null in the committed JSON"       # simulate the loss
$ ./node_modules/.bin/vitest run tests/determinism/lab-recording.test.ts
 ✓ tests/determinism/lab-recording.test.ts (5 tests) 32ms
 Test Files  1 passed (1)
      Tests  5 passed (5)                                            # green with the note gone
```

The test calls `recordLabRun(lab, tape)` with no note and compares only `checkpoints`
(`lab-recording.test.ts:70`), so the note is outside everything it asserts.

**Concrete fix.** Two changes: (1) `recordLabRun` should **preserve the existing note** when no
new one is supplied — read the committed JSON's `revisionNote` and carry it forward, with an
explicit sentinel for "clear it" — so that a routine regeneration cannot delete provenance; and
(2) add the test that makes (1) load-bearing: regenerate into a temp path with no note and assert
the note is unchanged, plus the other direction (a supplied note *does* replace it). Without (2)
this is the same shape again — the guard exists but asserts nothing about the property.

**Severity: MEDIUM.** Documentation/evidence integrity, not gameplay. But it is F4 re-opened:
the fix's own stated success criterion ("cannot be lost on the next run") is not met, and the
commit message reports it as verified present — which it is, only for the flag-passing invocation.

### N5 — LOW — the optional store-method call makes a missing method a silence rather than a compile error

**`file:line`:** `src/sim/ai/enemy-movement-system.ts:404` (and the `StoreView` declaration at
`:424-436`), plus the same pattern at `publish-render-snapshot.ts:198,223,266,276` and
`run-termination.ts:273`.

**What is claimed.** `enemy-movement-system.ts:404`:

```ts
velocity?.set?.(index, { x: nextVX, z: nextVZ });
```

and the `StoreView` docstring: *"`moveTo`/`setFacing`/`set` are not decoration — they are the write
path. … the methods are optional only because a world without the store is the honest 'not built
yet' case."*

**What the repo does.** The lead's measurement is correct and I confirmed it — **there is no
`Velocity` store in the world**:

```
$ grep -rn '"Velocity"' src/sim/combat/component-stores.ts
(no output)
$ grep -n "Velocity" src/sim/hash/store-construction.ts
136:  Velocity: "owed",
188:  Velocity: "entity system — no writer yet",
```

So every tick, `velocityStoreOf` returns `undefined`, `velocity?.set?.(…)` short-circuits, and the
integrated velocity is discarded — silently, with no throw, no log, no test failure. This is the
same failure shape as F1: a write that appears to happen and does not.

**Is the pattern itself a defect?** Yes, and it is worth reporting as such, but it is
**pre-existing and not introduced by `fbeac95`** — I confirmed the attribution:

```
$ git show fbeac95 --stat | grep enemy-movement-system
(no output — fbeac95 did not touch this file)
```

The `Velocity` gap is also the **sixth** instance of the declared-but-absent-store shape, after
Boss → Enemy → Player → Transform → Target, and `store-construction.ts:136` already declares the
gap honestly ("owed"). **Attribution: pre-existing, correctly reported, not `fbeac95`'s.**

**Is the optional-call pattern a real hazard?** Yes — and the sealed trap is exactly as the lead
describes. `velocity?.set?.(…)` cannot distinguish (a) store absent, (b) store present but method
missing, (c) wrote successfully. All three are the same non-event. Today
`moveTo`/`setFacing` are implemented on the real `TransformStore`, so those are fine — but
**nothing enforces it**, and `StoreView` is a structural type no store is checked against, so
deleting `TransformStore.moveTo` would be a compile-clean, silent, game-breaking change.

**Concrete fix.** The right fix is what the lead proposes: make the **method** non-optional and
the **store** optional. Declare the write methods as required on `StoreView` and keep only the
*lookup* optional (`transformStoreOf(...)` returns `StoreView | undefined`). Then a store that
lacks `moveTo` is a **compile error**, while a world without the store stays the honest
"not built yet" case. The cost is small — the casts are already written, and a store used through
this view must satisfy the view. The `Velocity` line then also becomes honest: either the store
exists and implements `set`, or the call site does not compile.

**Severity: LOW.** No behaviour in the current build depends on `Velocity` (nothing reads it
back either), and the attribution is not this revision's. Recorded because the *pattern* is the
defect-class's carrier and it will produce the next F1.

---

## Gate reproduction

All run in the repo at `HEAD` = `7f4edee`, with the working tree clean.

| Gate | Expected | Measured | Verdict |
|---|---|---|---|
| `pnpm run test` | 2 failed / 1753 passed | **2 failed / 1753 passed** (170 files, 1755 tests) | matches |
| failing set | exactly the two headless files | `classic-run.test.ts`, `survival-run.test.ts` | matches |
| `pnpm run typecheck` | clean | exit 0, no output | matches |
| `pnpm run lint` | green | eslint + depcruise + prettier all pass | matches |
| `pnpm run depcruise` | clean | `✔ no dependency violations found (300 modules, 1187 dependencies cruised)` | matches |
| `pnpm run test:determinism` | 53 passed | **53 passed** (9 files) | matches |

```
$ pnpm run test
 Test Files  2 failed | 168 passed (170)
      Tests  2 failed | 1753 passed (1755)
$ pnpm run test 2>&1 | grep -E "^ ❯|FAIL " | sed 's/ >.*//' | sort -u
 FAIL  tests/headless/classic-run.test.ts
 FAIL  tests/headless/survival-run.test.ts
```

The two failures are the milestone's **known blocker** (`BLK-C`: enemies are never spawned, so no
run reaches a terminal state). They are **not** attributable to `fbeac95` and I did not treat them
as such. I confirmed the fix commits did not change this set: the failing pair is identical at
`a02c355`, `fbeac95` and `HEAD`, and `tests/headless/**` is byte-identical across the whole range
(`git log --oneline a02c355..HEAD -- tests/headless/` is empty).

---

## The `e5cac4e` regeneration question — forced, not masking

The brief asks whether the golden-tape and M2-evidence regeneration was **forced** by the new
hashed store or **masked** something. It was forced. I tested it causally rather than reasoning
about it, because the first explanation I formed was wrong and the measurement corrected it.

The tape carries a `header.expectedHash` (`tests/harness/tape.ts:107-124`). Decoding the before
and after bytes:

```
$ git show e5cac4e^:tests/fixtures/replays/golden.bin > /tmp/golden-before.bin
$ git show e5cac4e:tests/fixtures/replays/golden.bin  > /tmp/golden-after.bin
$ cmp -l /tmp/golden-before.bin /tmp/golden-after.bin
    39 146 117
    40 377 304
    ... (8 bytes, offsets 39-46)
expectedHash before = 0x411a6e4a3db8ff66
expectedHash after  = 0xe76515612cc6c44f
nframes = 0 (unchanged)
```

The 8 differing bytes are exactly the `expectedHash` field. The decisive control: restore the
pre-`e5cac4e` hash condition by removing the store **and** classifying it `owed` —

```
$ cd /tmp/m7r4-e5 && # remove ["Target", new TargetStore()] and set Target: "owed"
$ WRITE_GOLDEN=1 ./node_modules/.bin/vitest run tests/determinism/golden-tape.test.ts
 Test Files  1 passed (1)
hash with NO Target store, Target=owed : 0x411a6e4a3db8ff66
parent e5cac4e^ committed               : 0x411a6e4a3db8ff66      # exact match
```

Reversing either one alone does **not** reproduce the parent: removing the store while leaving it
`built` makes the tape generator **throw**, by the explicit guard at `state-hash.ts:332-336`:

```
TypeError: stateHash: store "Target" is classified "built" in STORE_STATUS ... and declared
=hashed in HASHED_FIELDS (02 §7.4.1), but the world has no such store — the fold would silently
skip it.
```

So the regeneration was **forced twice over**: the guard makes the stale classification a loud
failure, and the digest moves because the fold now visits a store it previously skipped. This is
not masking — it is the mechanism working. Worth noting the tape's own world has `nframes = 0`
and no entities (`store-fold.test.ts:9-11`), so the digest moved from the store's *presence in the
fold order*, not from any row; that is correct behaviour for a fold that mixes in store identity.

**Store correctness, as asked.** `remove` genuinely releases (probe: `has(5)` false, `get(5)`
undefined, `slots()` empty afterwards), and the fold reads both declared columns correctly
(`zz-fold.test.ts`, above). The `Target` store's *mechanism* is sound. Its *wiring* is N1.

All of my mutations in `/tmp/m7r4-e5` were restored and verified:
`diff <(git show e5cac4e:src/sim/combat/component-stores.ts) src/sim/combat/component-stores.ts`
and the same for `store-construction.ts` both report clean, and a final regeneration reproduces
the committed `73cb4a8607a94ecc686395158ab740406b95ffb2b606066c9dc773181bbc8751` exactly.

---

## Does this round close?

**No.** `AGENTS.md` §9 closes a round when a round produces **no blocker and no high finding**.

**F1 and F2 both pass** — they are genuinely fixed, and I verified each with a working control and
a both-directions counterfactual rather than reading the diff. That part of the round is sound.
**The sweep claim does not pass.** The commit message asserts *"no live instance of the class
remains"*; a live instance of the same failure shape — a write that silently lands nowhere —
is present at `src/sim/systems/targeting-system.ts:167-180`, landed one commit later by
`e5cac4e` whose message credits the sweep for finding the previous one.

Findings: **1 BLOCKER (N1), 1 HIGH (N2), 2 MEDIUM (N3, N4), 1 LOW (N5).**

The round does not close. Specifically:

- **N1 is a blocker** and it is inside the M7 seam work, not adjacent to it.
- **N2 is a high finding** — a `=hashed` column with no producer.
- F1/F2 are fixed and may be recorded as such; the two are **not** the reason the round stays
  open.

The two headless failures are the milestone's known blocker (`BLK-C`) and are out of scope here;
they are neither new nor attributable to these commits, and I did not count them toward the
verdict.

**Open questions for `lead`** (I cannot reach the owner):

1. **N1's key decision needs an owner's call, or a rulebook lookup.** The three components
   disagree about whether `Target` is keyed by the requester's entity index or its ability
   `slotIndex`. `M2_STORE_KEYING` claims `"entity-index"`; `writeTarget` uses `slotIndex`; the
   snapshot reads `PLAYER_SLOT_INDEX = 1`. Which is authoritative — does `02` §4.4 or `R-16.7`
   settle it, or is this a §8 "design is silent" case needing a doc amendment?
2. **Is `lockedAt` owed or dead?** If `R-4.4`'s lock system is genuinely a later milestone, the
   honest state is to drop it from `HASHED_FIELDS.Target` and name it owed — but that is a
   manifest edit and the manifest has one owner.
3. **N4's fix direction.** Should a routine regeneration *preserve* an existing `revisionNote`
   (my reading of "fixed at the root"), or is deleting it acceptable and the flag the intended
   discipline? The current default argues for the latter; the commit message argues for the former.
4. **The three earlier revisions.** N3 shows round 1's measurements are tree-specific and do not
   transfer. If the corrected comment is re-measured, does `M7-handoff.md:97` and
   `M7-review-closing.md:101-106` (which carry the same figures) also need the revision
   qualified, or are they correctly scoped to their own tree?

---

## What I checked and could not falsify

Stated so a null is legible rather than implied:

- The `get()`-then-mutate class across `src/`, `tests/` and `tools/`, with a detector validated
  against the known-buggy parent (3 hits) and zero hits at `fbeac95`.
- Every `forEachRow` callback in the tree for scratch-row mutation — two production sites, one
  verified sound with four wrong-variant controls.
- `src/app/dev/**` (fight lab, feel harness, lab observation/recording), `src/render/**`, and
  store-building test helpers — no instance.
- The `WeakMap`-backed receivers flagged by the whole-file sweep — verified retained-object, not
  fresh copies.
- `TargetStore.remove` releasing on slot free, and the `R-16.5` fold reading its declared columns.
- The golden tape's regeneration being forced by the store, by a causal control that reproduced
  the parent's hash exactly.
- The `revisionNote` survival in both directions, with restores verified by sha256.
- All five gates, and the failing set's stability across the range.