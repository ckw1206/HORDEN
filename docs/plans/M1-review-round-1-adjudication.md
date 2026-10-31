# M1 review round 1 — adjudication

**Five reviewers, one frozen revision (`d070b11`), narrow slices.** Each received exactly three inputs
per `AGENTS.md` §2: the diff, the rule IDs, and the acceptance criteria. Each was a fresh session that
had not authored the change.

**Why a batch:** the §2 cap is **not suspended for M1** — the M0 suspension was explicitly M0-scoped.
Batching five reviewers against **one frozen revision** produces findings while keeping the in-flight
count legal, and it is the technique M0 recorded as having found defects a single deep review missed.

**Every finding below was adjudicated against the code, not relayed.** Two of the five reviews found
defects in **my own dispatch**, which is recorded too.

## Verdicts

| Review | Slice | Criteria | Findings | Coordinator verdict |
|---|---|---|---|---|
| 94 | T2 ECS | 5/5 PASS, 2 non-vacuity proofs | 2 | **F1 UPHELD (High)** — the most serious finding of the round |
| 95 | T3 bootstrap | 4/4 PASS | 2 (low) | F1 UPHELD (doc), F2 UPHELD (naming) |
| 96 | T4 registry | 7/7 PASS, 2 non-vacuity proofs | 3 | **F1 UPHELD (Medium)** — real silent-failure hole |
| 97 | T5 RNG | — | 2 | **F1 UPHELD (High)** — `format` is red again, 14 files |
| 98 | T10 lint | 5/5 PASS | 2 | **F1 UPHELD** — a defect in my own dispatch package |

## Upheld findings

### U1 (High) — `SoAStore.get`/`rows()` allocate one object per entity per sweep — review 94

`src/sim/ecs/stores.ts:52-59` (`get`) and `:81-84` (`rows`). `get` builds a fresh `{}` on every call and
`rows()` calls it once per occupied row. **Confirmed by inspection:**

```ts
get(index: number): SoAFields<F> | undefined {
  if (!this.has(index)) return undefined;
  const row = {} as SoAFields<F>;              // allocation
  for (const field of this.fields) { row[field] = this.columns.get(field)![index] ?? 0; }
  return row;
}
*rows(): Iterable<SoAFields<F>> { for (const index of this.slots()) { yield this.get(index)!; } }
```

**Both halves of the finding check out.** The citation is exact, and the consequence is real:
`13-performance.md:196` says a pool's SoA footprint is *"rows × stride, **not an object per slot — no
per-entity JS object**, no hidden-class churn"*, and `AGENTS.md` §4 says *"a hot path is any code reached
from the fixed-timestep update … no allocation there."* A per-tick sweep of 250 enemies + 900 projectiles
allocates ~1000 objects per tick — the exact churn the SoA split exists to prevent.

**No test catches it** because the only `rows()` callers are two test assertions
(`tests/unit/sim/ecs/stores.test.ts:24,59`) that allocate a handful of rows and never measure allocation.
So this is a **live defect in merged code**, and the module's own doc comment advertises the benefit it
discards. **Not rejected, not deferred: it needs a fix task.**

### U2 (High) — `pnpm run format` is red again — review 97

```
$ pnpm exec prettier --check .
[warn] tests/unit/sim/ecs/stores.test.ts
[warn] tests/unit/sim/systems/registry.test.ts
[warn] Code style issues found in 14 files. Run Prettier with --write to fix.
```

**Confirmed.** T0 made this green; tasks T2/T4/T5 afterwards reintroduced it. This is exactly the
failure `M0.5-4` predicted: `format` is not one of the three gate commands, so nothing stops it
regressing. **The fix is not another sweep** — a sweep that can silently regress is the same defect
again. Either `format --check` joins the gate, or this recurs after every milestone.

### U3 (Medium) — `validateRegistry` does not enforce `02` §5.6's non-empty `phaseMask` — review 96

`02-simulation.md:337`, verbatim: *"A Vitest registry test asserts the new system's `order` is unique and
its `phaseMask` is **non-empty**."* `validateRegistry` (`registry.ts:128-148`) checks order- and
id-uniqueness only, and the test file has no non-empty-mask assertion. **Verified: `phaseMask()` with no
arguments returns `0`** (`registry.ts:85-91`), so a system that can never run in any phase passes
load-time validation silently. That is the precise failure mode the clause exists to catch, and
`AGENTS.md` §4 puts validation at load. **Upheld.**

### U4 (Low/doc) — `DeferredQueues` ships 1 of its owner row's 4 queues — review 95

`02` §2.2 declares the row as *"damage, spawn, destroy, event queues (§5.4, §9)"*; `bootstrap.ts:157`
declares only `destroy`. **The M1 scope choice is right** — M1 has no damage or spawn system to drain
them, and `AGENTS.md` §5 forbids placeholder modules. **But the finding stands on the doc half**:
`AGENTS.md` §5 requires the doc to reflect reality **in the same change**, and nothing records the
deferral. **Upheld as a documentation defect, with the fix being the doc amendment, not the code.**

### U5 (Low) — `World.handles` is an `EntityTable` class, not the owner's `SparseSet<EntityMeta>`

Queue for the doc-owner pass alongside `M0.5-5` item 7. Naming/shape divergence from `02` §2.2, with
matching behaviour. **Not a blocker.**

### U6 (Low) — IR-9 messages still say "sim/content" while now firing for `services/clock` — review 98

Confirmed: `.eslintrc.cjs`'s `IR9_*` messages hardcode "sim/content", so a clock violation reads
*"sim/content must use core/time"*. Cosmetic; the guard works. Fold into the next lint task.

## Findings against MY OWN dispatch — both upheld, and both mine

### D1 — my T10 review package was the wrong revision range — review 98

I generated it as `d070b11..0762af3`. Those are **not** T10's commits: `d070b11` is T10's *merge* commit
on `dev`, and `0762af3` is its tip, so the range is a descendant pair containing **other tasks'
commits**. The reviewer noticed, said so, and reconstructed the real change (`a50e9a3`). **My error, and
the reviewer did the right thing by reporting it rather than reviewing the wrong diff or stalling.**

**Root cause:** I generated every package with the `<base>..<head>` pairs I had in the dispatch table,
but for T10 I wrote `d070b11` (the merge point) instead of T10's actual base. **Fix for the next batch:
derive the base from `git merge-base` against `dev`, never from memory.**

### D2 — the review brief's `node_modules` assumption was wrong for reviewer worktrees — reviews 95, 97

Both reviewers reported `node_modules` absent in a fresh review worktree and worked around it
(`pnpm install --offline`, or symlinking another worktree's). That cost commands from a budget I set
too tight, and reviewer 96 **explicitly overran it** (28 vs 25) for this reason. **Not their fault.**
**Fix: seed review worktrees with a `node_modules` symlink at dispatch, and raise the budget.**

## Round status per `AGENTS.md` §9

> *"A review round ends when a round produces no blocker and no high finding."*

**This round does NOT close.** It produced **two High findings (U1, U2)** and one Medium (U3). The round
is closed when those are **fixed** — U1 and U3 by code, U2 by a fix that prevents recurrence — and the
low/doc items are either fixed or carried with an owner ruling.

---

## Fixes landed, and one of my own mutation tests was invalid

### U1 — FIXED by T11, verified; the reviewer's High finding was real

`SoAStore` gains `forEachRow(fn)`: **one `scratch` row object**, allocated once at construction,
rewritten and re-handed per row. `get()`/`rows()` remain for cold-path one-off reads and are now
documented as such — "`forEachRow` is the hot-path read; use `get` for a one-off object read on a cold
path." That is a coherent split and the shape the brief asked for.

**T11's test counts distinct row identities** and asserts exactly 1.

**⚠️ My first mutation test of it was INVALID, and I nearly recorded a false finding.** I replaced
`const row = this.scratch` with `const row = {}` **on the line above the loop** — so it allocated *once
per call*, not *once per row*, and 11/11 tests correctly passed. I briefly concluded "T11's test is
vacuous." **That conclusion was wrong**, and the giveaway was a follow-up probe reporting
`DISTINCT ROW OBJECTS: 1` under a mutation that was supposed to produce 250.

**The corrected mutation — allocation moved *inside* the loop, which is the actual original defect —
fails the test:**

```
$ (const row = {} as SoAFields<F>;  moved inside `for (let index ...)`)
  Test Files 1 failed (1) | Tests 1 failed | 10 passed (11)
```

**So T11's guard is non-vacuous and the finding is properly fixed.** This is the **third** time this
session a mutation of mine failed to mutate — after the `dtTicks` regex and the T4 guard. The pattern is
consistent and worth naming: **a mutation test is itself a claim that needs verifying.** The check is to
read back the mutated source and confirm the mechanism actually changed — and, where the mutation is
about *quantity*, to observe the quantity. A mutation that leaves the property under test intact will
report success, and "the tests still pass" then reads as "the test is vacuous" instead of "I did not
mutate anything."

### U1's reviewer named both `get/rows` AND the sweep; T11 fixed the sweep, and that is accepted

The reviewer's finding cited `:52-59` (`get`) and `:81-84` (`rows`). T11 added `forEachRow` and left
`rows()` delegating to `get()`. **Adjudicated: accepted, with the reasoning recorded.** The defect's
*consequence* was "a system sweeping a store every tick allocates per entity" — that path is now
allocation-free, and `rows()` is documented as the cold path. `rows()`'s only callers in the repo are
two test assertions that allocate a few rows directly. **The residual risk is that a future system
author picks `rows()` for a per-tick sweep**; the doc comment on `get`/`forEachRow` is the mitigation.
If a later milestone adds a hot caller, T11's test does not cover it — noted, not blocking.

### U3 — dispatched to T12; the first dispatch FAILED on a mechanism bug of mine

T12's first run returned **`NEEDS_CONTEXT`** and implemented nothing. It was right to:
`.sdd/task-12-brief.md` was **440 bytes** against T11's **3724**, and ended at the write scope.

**Root cause, reproduced:** `oc-dispatch`'s `task-brief` extracts a task with awk and clears the
section when a heading arrives at a level `<=` the task heading's level. My plan used
`## Task 12:` (level 2) and then `## Part A` / `## Part B` (**also level 2**) — so everything after
`## Part A` was dropped.

```
$ (parser replayed on my plan)
  `src/sim/systems/registry.ts`, `tests/unit/sim/systems/registry.test.ts`.
  ---
  ^ output stops here — 12 lines, not the full task
```

**Fix:** demote sub-headings to level 3 (`### Part A`). The parser then emits **58 lines**.
**Re-dispatched; brief measured at 3214 bytes with the `phaseMask` requirement present.**

**The worker's handling is the model behaviour for §8's "worker cannot reach the owner":** it did not
invent the two defects, it enumerated everything it tried to recover them (checked for `.github`,
`git ls-tree` on the review branches, attempted the sibling worktrees and was correctly denied), it
confirmed the baseline was green, and it asked three specific questions. **A worker that guesses here
would have "fixed" two defects it made up.**
