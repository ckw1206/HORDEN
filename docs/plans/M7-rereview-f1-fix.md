# M7 re-review — the F1 `Target`-store hot-path fix (round 6)

**Reviewer:** `m7-w4-seam5`, re-tasked from authoring to review because the roster cap (8) is
enforced again. **Revision under review: `742bb0f`**, parent `72be905`.

**Independence caveat, stated plainly because it is real.** I am **not** a session that has never
seen this codebase's targeting work. I authored the *producer* side of this flow in an earlier
round — `src/sim/abilities/ability-system.ts`'s `enqueueTargetRequests` and
`src/sim/abilities/targeting-side.ts` (which contains one of the `TargetStore.get` call sites
measured below). I did **not** write `TargetStore`, `writeTarget`, `SoAStore.setField`,
`TargetStore.setTarget`, or any file in this diff, and I have not seen the author's rationale for
it. But my familiarity is a real bias risk in the *lenient* direction, so every verdict below rests
on a command and its raw output, not on my recollection. Where my own prior code appears as a
contributing site I say so and do not score it as a finding against this diff.

**The trees I measured in.** All measurements were taken in **private exports**, never the shared
worktree, because other members are writing there and the dispatch records a previous reviewer
producing a *false* flakiness finding from exactly that mistake.

```
cd /Users/kylewang/projects/HORDEN
git archive 742bb0f | tar -x -C /tmp/m7r6-head     # the revision under review
git archive 72be905 | tar -x -C /tmp/m7r6-parent   # the parent
ln -sfn /Users/kylewang/projects/HORDEN/node_modules /tmp/m7r6-head/node_modules
ln -sfn /Users/kylewang/projects/HORDEN/node_modules /tmp/m7r6-parent/node_modules
```

Every number below came from `/private/tmp/m7r6-head`. **Tree state asserted pristine immediately
before the gate run**, so a mutation could not contaminate it:

```
$ for f in src/sim/combat/target-store.ts src/sim/systems/targeting-system.ts \
           src/sim/ecs/stores.ts tests/unit/combat/systems.test.ts \
           tests/unit/combat/target-store-no-alloc.test.ts; do
    diff -q <(git -C /Users/kylewang/projects/HORDEN show 742bb0f:$f) "$f" >/dev/null \
      && echo "OK   $f" || echo "DIFF $f"; done
OK   src/sim/combat/target-store.ts
OK   src/sim/systems/targeting-system.ts
OK   src/sim/ecs/stores.ts
OK   tests/unit/combat/systems.test.ts
OK   tests/unit/combat/target-store-no-alloc.test.ts
```

I wrote nothing to the repo. My only repo write is this report.

---

## Gates (all run in `/private/tmp/m7r6-head`)

| Gate | Expected | Measured | Verdict |
|---|---|---|---|
| `pnpm run test` | 2 failed / 1758 passed (1760); failing set = the 2 headless files | **2 failed / 1758 passed (1760)**, failing set **exactly** `classic-run` + `survival-run` | **PASS** |
| `pnpm run test:determinism` | 54 passed | **9 files / 54 passed** | **PASS** |
| `pnpm run typecheck` | clean | `tsc --noEmit`, no output | **PASS** |
| `pnpm run depcruise` | 0 violations | `no dependency violations found (300 modules, 1187 dependencies cruised)` | **PASS** |
| `pnpm exec eslint …` | clean | exit `0` | **PASS** |

Per the dispatch, the two headless failures are **not** reported as findings (BLK-C, M4's scope).

---

## Verdicts

| # | Question | Verdict |
|---|---|---|
| **Q1** | does the fix allocate zero? | **PARTIALLY-FIXED** — the *write* is genuinely 0.00; the *read* still allocates **1.99/tick** on the same hot path |
| **Q2** | is the docstring now true? | **NOT-FIXED** — the file correctly names the hazard at :160 and commits it at :216; the module docstring's per-request claim at :29 is measurably false |
| **Q3** | was the sweep complete? | **FIXED for the store** — every entity-index store now has a creation path or is correctly update-only; enumerated below |
| **Q4** | does the guard bite, is its control valid? | **PARTIALLY-FIXED** — control valid, body-deletion detected; but **it does not guard the call site** and passes green against the reverted regression |

**Two new findings: F1 (HIGH), F2 (MEDIUM).** F1 is a live instance of the rule the diff exists to
enforce. §9's condition is **not met**.

---

## Q1 — the fix allocates zero. **PARTIALLY-FIXED**

The claim under test: the fix commit's message and docstring say the per-request allocation of
**1.00 object** is now **0.00**.

**Instrumented the real production path** — a live sim stepping `stepSimulation`, counting distinct
objects returned/handed to every `TargetStore` method:

```
$ cd /tmp/m7r6-head && pnpm exec vitest run tests/harness/zzq1c.test.ts
=== TargetStore calls over 200 ticks ===
get: calls=399 distinctObjects=397 perTick=1.99
set: calls=0 distinctObjects=0 perTick=0.00
setTarget: calls=199 distinctObjects=0 perTick=0.00
forEachRow: calls=0 distinctObjects=0 perTick=0.00
TOTAL distinct objects created per tick = 1.99
```

**The write half is genuinely fixed** (`setTarget`: 199 calls, **0** row objects — `setField` writes
columns directly). **The read half is not.** `writeTarget` still calls `target.get(index)`, and
`SoAStore.get` allocates:

```
$ sed -n '86,94p' /tmp/m7r6-head/src/sim/ecs/stores.ts
  /** Read a row for a slot, or `undefined` if the slot is not occupied. */
  get(index: number): SoAFields<F> | undefined {
    if (!this.has(index)) return undefined;
    const row = {} as SoAFields<F>;          // <- one fresh object per call
```

Attributed by stack trace, so this is not inference:

```
$ pnpm exec vitest run tests/harness/zzq1b.test.ts
=== callers of TargetStore.get over 50 ticks ===
50 :: targetHandleFor (/private/tmp/m7r6-head/src/sim/abilities/targeting-side.ts:136:22)
49 :: writeTarget (/private/tmp/m7r6-head/src/sim/systems/targeting-system.ts:216:27)
```

**49 of 50 allocations originate in `writeTarget`**, inside the fixed-timestep update — i.e. the
very call site this commit was written to make allocation-free. (`targeting-side.ts:136` is my own
prior code and is **not** a finding against this diff; I record it as a contributing site so the
count reconciles and so it can be swept with F1's fix.)

Measured per resolving request, which is the unit the reviewer's original 1.00 figure used:

```
$ pnpm exec vitest run tests/harness/zzq2.test.ts
ticks = 300
requests present at tick start (sum) = 299
Target.get distinct objects = 597
=> allocations per resolving request = 2.00
=> allocations per TICK = 1.99
```

**So the honest statement is: 1.00 → 2.00 allocations per resolving request at `writeTarget`
(a read allocation *and*, on the pre-fix path, a write allocation), reduced to 1.00 by this fix —
not to 0.00.** `writeTarget` allocates exactly one object per resolving request, every tick, on the
hot path. The rule `AGENTS.md` §4 / `13` §6.1 rule 1 states is still violated at this call site.

### The counterfactual (both directions, as required)

**Direction A — revert the fix; the fix's own guard test must go RED:**

```
$ python3 - <<'PY'   # revert writeTarget to the allocating form
  target.set(index, { targetHandle: resolved, lockedAt });
PY
REVERTED writeTarget to the allocating form

$ pnpm exec vitest run tests/unit/combat/target-store-no-alloc.test.ts
 ✓ tests/unit/combat/target-store-no-alloc.test.ts (4 tests) 6ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
```

**The guard stays GREEN against the reverted, allocating code.** This is the §6 vacuity the
dispatch asked me to hunt, and it is live in this diff — the second such instance this milestone
has produced.

**Direction B — the allocation really does return when reverted** (so direction A is not an
artifact of my instrumentation):

```
$ pnpm exec vitest run tests/harness/zzq1.test.ts   # against reverted code
PRODUCTION-PATH COUNTER: {"setCalls":199,"setDistinct":199,"getCalls":397,"getDistinct":397}
per-tick get() allocs = 1.99
per-tick set() allocs = 0.99
```

Both directions measured. The regression is real, detectable on the production path, and invisible
to the test named after it.

---

## Q2 — is the docstring true? **NOT-FIXED**

The finding's sharpest half was *"a comment asserting a guarantee the code no longer provides."*
The comment and the code **still disagree** — now in a more subtle way, because the same docstring
correctly diagnoses the hazard it then commits.

**The false claim**, `src/sim/systems/targeting-system.ts:29`:

> `*  1. The **per-request** path allocates nothing: one `TargetingQuery` and one`

Measured false: **2.00 allocations per resolving request** (Q1).

**The hazard, correctly named two paragraphs away** — `:160-163`:

> `* **Hot path (`AGENTS.md` §4, finding 93-3).** `SoAStore.get` allocates a fresh row`
> `* object, so `set(index, { ...row, targetHandle })` allocated one object per request`
> `* per tick. This uses `TargetStore.setTarget`, which writes the two fields through`
> `* `SoAStore.setField` — **no row object is built at all.**`

`:163`'s "**no row object is built at all**" is *true of `setTarget`* and *false of
`writeTarget`*, because line 216 still builds one via `get()`. The docstring scopes its claim to
the store method while sitting atop the function whose allocation it thereby conceals.

**Would the test catch them diverging again? No.** The guard asserts on `setTarget` in isolation
(`tests/unit/combat/target-store-no-alloc.test.ts:31-48`); nothing asserts anything about
`writeTarget`. If someone reverts the code but keeps the comment, **nothing fails** — demonstrated
in Q1 direction A. What the test protects is the *primitive* (`setTarget` does not call `set`);
what it does **not** protect is the *call site* (`writeTarget` does not call `get`). Those are
different properties and only the first has a check.

---

## Q3 — was the sweep complete? **FIXED for the store class**

The class is *"a write that silently lands nowhere."* I enumerated every entity-index store and
asked the decisive question: **can this store's write path CREATE the row it writes?**

`PER_ENTITY_STORES` / `M2_STORE_KEYING` (`src/sim/combat/component-stores.ts`) declares eight
buildable stores; I checked each for a creation path:

| Store | Creation path (command: `grep -rn "byName.get(\"<S>\")" src/sim/`) | Verdict |
|---|---|---|
| `Health` | `spawn-drain.ts:469`, `player-entity.ts:88/94` → `recordFor(handle)` creates | **CAN CREATE** |
| `StatusEffects` | `status-effect-system.ts:18/39` → `StatusStore` write path | **CAN CREATE** |
| `Summon` | `summon-store.ts:116`, `abilities/summon.ts:41` | **CAN CREATE** |
| `Boss` | `boss-system.ts:255/261` | **CAN CREATE** |
| `Enemy` | `spawn-drain.ts:394/467` | **CAN CREATE** |
| `Player` | `player-entity.ts:142/191` | **CAN CREATE** |
| `Transform` | `transform-store.ts` `place()` (:274) | **CAN CREATE** |
| **`Target`** | `targeting-system.ts:224` → `setTarget` → `setField` stamps occupancy | **CAN CREATE (this fix)** |

**The `forEachRow`-trapped-write shape — checked exhaustively.** Every `forEachRow` call in
`src/sim/**`, with whether its callback writes:

```
$ grep -rn -A6 "forEachRow(" src/sim/ --include=*.ts | grep -v "\.test\." | grep -E "\.set\(|setField\("
(no output)
```

**No `forEachRow` callback in `src/sim/**` writes to a store.** All uses are reads: finding the
player handle (`targeting-side.ts:63`, `enemy-attack-system.ts:182`,
`enemy-movement-system.ts:528`, `player-entity.ts:146`, `run-termination.ts:259`), rebuilding the
`R-2.10` grid (`collision-system.ts:58`), the AI transform sweep
(`enemy-movement-system.ts:465`), and the snapshot publisher
(`publish-render-snapshot.ts:374`). `TargetStore.forEachRow`/`PlayerStore.forEachRow`/
`TransformStore.forEachRow` are pass-throughs to `SoAStore.forEachRow`. So the N1 shape is
**extinct** in `src/sim/**`, verified by enumeration rather than by spot-check.

**The `get()`-then-write shape.** All live instances are in `src/sim/combat/transform-store.ts`
(`:165 moveTo`, `:187 setFacing`, `:274 place`, `:320 settle`). `moveTo`/`setFacing`/`settle` open
with `if (previous === undefined) return;` — **update-only by design, which is correct**: they
mutate an already-placed entity, and a missing row means there is nothing to move. `place()` is
that store's creation path and does not bail. No instance of the defect class remains.

**The `levelMax`/`remove`-without-creation check.** `Target` is in `PER_ENTITY_STORES` with a
`remove` and — before this fix — no creation path; that combination *was* the N1 blocker, and
`setTarget` closes it. Verified the caller exists rather than trusting the method:

```
$ grep -rn "setTarget(" src/ --include=*.ts | grep -v "\.test\."
src/sim/combat/target-store.ts:87:  setTarget(index: number, targetHandle: number, lockedAt: number): void {
src/sim/systems/targeting-system.ts:224:  target.setTarget(index, resolved, lockedAt);
```

**Q3 verdict: no new finding.** The store-level sweep is complete for the class, and I have listed
what I checked so this null result is falsifiable.

---

## Q4 — does the guard bite, and is its control valid? **PARTIALLY-FIXED**

**The control IS valid** — it detects the allocating form:

```
$ pnpm exec vitest run tests/harness/zzq4.test.ts
A inner.set direct => 10 10
B reverted-writeTarget shape => 10 10
C TargetStore.set is function
C TargetStore.setTarget is function
C TargetStore.get allocates? a===b? false
```

The control (`target-store-no-alloc.test.ts:52-64`) calls `inner.set` ten times and asserts
`setCalls()===10`, `distinct()===10`. My case **B** reproduces *the actual regression shape* through
the public API and the instrument reports `10 10` — so the counter can see it. `TargetStore.set`
exists (`target-store.ts:64`), so the instrument has a real method to hook. **The control can
fail; it is not vacuous.**

**The guard bites at the primitive** — deleting the implementation body fails it, which is §4's
stated criterion:

```
$ python3 - <<'PY'  # setTarget body -> { void index; void targetHandle; void lockedAt; }
DELETED setTarget body

$ pnpm exec vitest run tests/unit/combat/target-store-no-alloc.test.ts
     × setTarget writes N rows with ZERO row objects allocated 12ms
     ✓ the counter above can detect an allocation (non-vacuous control) 1ms
     × setTarget CREATES a row for an unoccupied slot, not just updates one 1ms
     ✓ setField refuses an undeclared field rather than dropping the write silently 1ms
      Tests  2 failed | 2 passed (4)
```

Both directions hold at the primitive. **But the guard does not protect the call site** (Q1
direction A: green against the reverted regression). Its `describe` block and its docstring
(`:6-24`) both claim it closes the gap *for `writeTarget`* — "where both `writeTarget` and any
future caller are covered" — and it does not.

---

## NEW FINDINGS

### F1 — HIGH — the hot-path allocation is still live at `writeTarget`; the guard named after it cannot see it

**`file:line`:** `src/sim/systems/targeting-system.ts:216` (`const existing = target.get(index);`),
with `src/sim/ecs/stores.ts:89`.

**The quoted claim** (`targeting-system.ts:162-163`): *"This uses `TargetStore.setTarget`, which
writes the two fields through `SoAStore.setField` — **no row object is built at all.**"* And the
commit title: *"fix F1 - the Target write allocated per request, and the docstring lied about it."*

**What the repo does:**

```
$ pnpm exec vitest run tests/harness/zzq1c.test.ts      # /tmp/m7r6-head, live sim
get: calls=399 distinctObjects=397 perTick=1.99
setTarget: calls=199 distinctObjects=0 perTick=0.00
TOTAL distinct objects created per tick = 1.99

$ pnpm exec vitest run tests/harness/zzq1b.test.ts
49 :: writeTarget (/private/tmp/m7r6-head/src/sim/systems/targeting-system.ts:216:27)
```

One fresh object per resolving request per tick, from `writeTarget`'s own `get()` call, inside the
fixed-timestep update.

**Why it is HIGH, not MEDIUM.** The rule (`AGENTS.md` §4, `13` §6.1 rule 1) is violated at the
exact call site the rule names, on every tick, in the path this commit was written to fix. The
reviewer's original finding was scored the same way and this is the *same live defect*, only
halved. It is also the §6 vacuity pattern — the guard passes against the regression — which is the
failure mode that has already cost this milestone multiple rounds. It is **not** a BLOCKER: no
gameplay result is wrong, the allocation is one small object, and the store write itself is correct
and now allocates nothing.

**The concrete fix.** Read the two fields without materialising a row, so `writeTarget` allocates
nothing. Either add a field getter to `SoAStore` (`getField(index, field): number | undefined`) and
use `target.getField(index, "targetHandle")` / `"lockedAt"`; or give `TargetStore` a
`lockedAtFor(index)`/`targetAt(index)` pair; or reuse the existing `forEachRow` scratch row for the
read only (it hands back a single reusable object, allocated once — `stores.ts:37-38`). Any of the
three removes the allocation; the first is the smallest change and mirrors `setField`.

Then extend the guard so it can fail for the *call site*: drive `writeTarget` (or the targeting
system through a sim) under the same instrument and assert zero objects, rather than asserting only
on `setTarget`. Delete the implementation body afterwards and confirm both directions — a guard
that cannot fail proves nothing (§6).

### F2 — MEDIUM — the docstring's per-request claim is measurably false, and the test cannot catch it recurring

**`file:line`:** `src/sim/systems/targeting-system.ts:29`.

**The quoted claim:** *"1. The **per-request** path allocates nothing: one `TargetingQuery` and one
`CandidateBuffer`/result pair are created for the tick and then reused across every request, fields
overwritten in place."*

**What the repo does:** `2.00` distinct objects per resolving request, measured (Q1). The module
docstring's own framing — *"Two facts, stated precisely because this comment previously claimed
… while the body allocated them per tick … the kind of comment a future auditor would trust"* —
describes precisely what line 29 has now become.

**Why MEDIUM, not HIGH.** The consequence is a misleading contract rather than a wrong result, and
its user-visible effect is the same as F1's; it is separated because the *fix* is different
(correct the text) and because a reviewer who fixes only the allocation would leave this behind.
The aggravating factor, stated in the finding's own terms: the comment sits in the file that
correctly diagnoses this exact anti-pattern at `:160`, so the next auditor has two contradictory
statements in one docstring.

**The concrete fix.** Amend `:29` to state the truth — the per-request path allocates one row
object for the `Target` read (or "allocates nothing once `getField` is used", once F1 is fixed) —
and keep `:160`'s account, which is accurate about `setTarget`. The design-doc rule (§5: a
code-only change that contradicts the docs is a bug) applies to the module docstring here.

### Note (not a finding against this diff) — `targeting-side.ts:136` is a third contributing site

`targetHandleFor` calls `TargetStore.get(slotIndex)` once per fire, allocating one object per
tick (`50` calls/`50` ticks in the trace above). **I authored that file in a prior round and it is
outside this diff**, so I do not score it here; but it is the same class as F1 and a fix for F1
that stops at `writeTarget` will leave this one. Recorded so the next sweep does not have to find
it a third time. `hasResolvedTarget`/`slotHasTarget` call it per instance per tick, so with several
active abilities this scales with slot count.

---

## §9 verdict

**§9's condition is NOT met.** A round closes only when it produces **no blocker and no high
finding**. This round produces **one HIGH finding (F1)** — a live violation of the exact rule the
diff exists to enforce, at the exact call site, unguarded by the test named after it — plus
**F2 (MEDIUM)**.

What is genuinely **FIXED** and I want to be explicit about it, because the fix is real:

- **The store-level creation path is fixed and verified.** `TargetStore.setTarget` creates rows
  (`setField` stamps occupancy as `set` does), has a real production caller, and the N1 blocker is
  closed. `Q3` found no remaining instance of the *cannot-create* class in `src/sim/**`, by
  enumeration.
- **The write-side allocation is fixed.** `setTarget` is `0.00` objects/call, measured.
- **The guard's control is valid and the guard is non-vacuous at the primitive** (Q4, both
  directions measured).
- **All gates pass**: 2 failed / 1758 passed (1760) with the expected failing set, determinism 54,
  typecheck clean, depcruise 0 violations, eslint clean.
- The docstring at `:160-205` is a genuinely good account of the N1 bug and its invisibility.

So this is **not** a rubber stamp and **not** a fabricated finding: the two substantive things the
commit claims — that the store can now create rows, and that the write no longer allocates — are
both **true and measured**. The claim it does not support is that the *hot path* now allocates
nothing, and the test it added to enforce that claim **passes when the claim is false**.

**Recommended disposition:** return F1 to a fresh worker with the three candidate fixes above and
the requirement that the extended guard be shown RED against the reverted code. F2 is a text
amendment that belongs in the same change (`AGENTS.md` §5).

---

## Open questions for `lead`

1. **F1's fix touches `src/sim/ecs/stores.ts` and `src/sim/systems/targeting-system.ts`** — the
   same files as this diff. Who owns that scope now that I am reviewing rather than authoring?
2. **`sim.hotPathAllocs` is still hardcoded `+= 0`** (`src/sim/systems/targeting-system.ts:173`
   asserts this, and `src/core/perf/perf-counters.ts` initialises it to `0`). I confirmed the field
   exists and is never incremented on this path. That is `AGENTS.md` §3's *"a rule with no check"*
   at the **mechanism** level: even after F1's specific fix, the next hot-path allocation anywhere
   is equally invisible. Should the §3 remedy be a real allocation gate rather than a per-site
   test? That is a scope decision above this review, so I return it rather than acting on it.
3. **`targeting-side.ts:136`** (my prior code) is the third site of the same class. Confirm whether
   it is swept with F1 or deferred with a named carry.