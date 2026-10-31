# M1 dispatch log

**Purpose:** the mechanical record of M1's dispatch — who ran what, on which branch, against which
base — so that the merge order and the review state are readable without reconstructing them from
`git log`. Kept by the M1 session (the coordinator).

**Toolchain:** the `opencode-delegation` skill. `oc-dispatch PLAN_FILE N WORKTREE` runs one fresh
OpenCode session in its own git worktree on branch `oc/task-N`, with a brief generated from the plan's
task section. **`N` is hardcoded into the branch name** (`oc/task-$n`), which is why reviewers get
their own number rather than reusing the implementer's.

## Reviewer convention (learned by hitting the collision)

**The skill ships one agent, `implementer`** — there is no separate reviewer agent
(`.opencode/agents/` holds only `implementer.md`). So reviewer independence is achieved by
**dispatch discipline**, not by a different agent:

1. A **fresh session**, never `--resume` of the author's (so it cannot see the author's rationale).
2. A **review-only plan file** — one task section, pointing at a review-request file.
3. A **write scope of `.sdd/reviews/**` only** — the reviewer reports, it does not fix.
4. A **task number in a reserved range**: implementers take `1..9`, reviewers take **`91..99`**. The
   first attempt at `N=1` failed with `branch oc/task-1 already exists`, because the implementer owns
   that number. Reserving the 90s makes the collision impossible rather than merely unlikely.
5. The review request gives **exactly three inputs** (`AGENTS.md` §2): the diff, the rule IDs, the
   acceptance criteria — and explicitly forbids reading the task brief or the author's report.

## Dispatch table

| # | Branch | Base | Worktree | Scope | Status |
|---|---|---|---|---|---|
| T0 | `oc/task-0` | `afe4ffc` | `HORDEN.wt/m1-task-0` | `M0.5-4`: prettier sweep, 28 files | **DONE** `ed746a6`, verified — 28 files formatted, gate green, semantics unchanged |
| T1 | `oc/task-1` | `afe4ffc` | `HORDEN.wt/m1-task-1` | `src/services/clock/**`, `AGENTS.md` §10 row, `package.json` script | **DONE** `05c6180`, verified — gate green (21 files / 117 tests) |
| T2 | `oc/task-2` | `afe4ffc` | `HORDEN.wt/m1-task-2` | `src/sim/ecs/**` | **DONE** `b947485`, verified — gate green (23 files / 128 tests); **no `core/ecs` writes** |
| T3 | `oc/task-3` | `8ca9af0` | `HORDEN.wt/m1-task-3` | `src/sim/bootstrap.ts`, `src/sim/index.ts` | **DONE** `5b208b8`, verified — gate green (25 files / 149 tests); `dtTicks` guard mutation-tested |
| T4 | `oc/task-4` | `8dab5ee` | `HORDEN.wt/m1-task-4` | `src/sim/systems/registry.ts` | **DONE** `d87e102`, verified — gate green (26 files / 165 tests); both validation guards mutation-tested |
| T5 | `oc/task-5` | `8dab5ee` | `HORDEN.wt/m1-task-5` | `src/core/rng/**` | **STALLED** (attempt 1), work preserved, **re-dispatched** as attempt 2 |
| R3 | `oc/task-93` | `8ca9af0` | `HORDEN.wt/m1-review-3` | review of T1 | **DONE** — 6/6 criteria PASS + **1 High finding** (`M0.5-6`) |
| T10 | `oc/task-10` | `dev` | `HORDEN.wt/m1-task-10` | `.eslintrc.cjs`, `tests/architecture/**` | in flight — closes `M0.5-6` |

### `oc-cleanup` does not help with a stalled *unmerged* branch — check before deleting

Three stalls now, each leaving a branch that blocked its own retry on
`branch oc/task-N already exists`. `oc-cleanup` removes only **merged** branches, so a stalled one
survives. The safe check, run every time:

```
$ git rev-list --count dev..oc/task-N     # 0 means nothing unique is on it
$ ls /tmp/t5-stalled/                     # and confirm any preserved work still exists
```

Only then `git worktree remove --force` + `git branch -D`. For T5 the count was 0 **and** the stalled
commit was already preserved to `/tmp/t5-stalled/`, so the delete was provably lossless.
| R1 | `oc/task-91` | — | `HORDEN.wt/m1-review-1` | review of T1 | **FAILED — stalled**, `no_report` after 215 events, wrote nothing. Branch had 0 commits; removed. |
| R1b | `oc/task-92` | `afe4ffc` | `HORDEN.wt/m1-review-2` | review of T1 | in flight (re-dispatched with a written command budget) |

### Two dispatch lessons

1. **A stalled worker writes nothing and returns `no_report`.** `R1` burned 215 events and ~2M input
   tokens reading the design set, then died mid-tool-call. The re-dispatch **quotes the rule IDs inline
   and caps the command budget**, so the reviewer does not have to survey the whole design set to
   reach a verdict. §6's *"a stalled or truncated worker is a failed worker, whatever status it
   returned"* is exactly this case.
2. **A dead reviewer leaves a branch that blocks its own re-dispatch.** `oc-cleanup` only removes
   **merged** branches, so `oc/task-91` (0 commits) survived and the retry failed on
   `branch oc/task-91 already exists`. Removed only after confirming **0 commits ahead of `dev`**, so
   nothing was lost. **Check `git rev-list --count dev..<branch>` before deleting a stalled branch** —
   that is the difference between cleanup and data loss.

**Concurrency:** 2 workers in flight against `AGENTS.md` §2's cap of 4. The cap applies to M1 — the
M0 suspension was explicitly scoped to the M0 session and is **not** inherited here.

## Branch-namespace note

`oc-cleanup` removed all eight `oc/task-1..8` branches M0 had left. **Without that, this dispatch
would have failed** on `oc/task-1 already exists` — the collision predicted in
`M0-status-measured.md` §6. It was cleaned after verifying all eight were ancestors of `dev` and no
worktree held uncommitted work.

**A second collision class remains, and it is not cleanable:** a reviewer must not take the
implementer's number *while that task is still in flight*. `oc-cleanup` only removes **merged**
branches, so a live `oc/task-1` cannot be reused. Hence the 90s reservation above.

## T0 (format sweep) — result and a correction to my own brief

**Verdict: accepted.** Verified independently on `oc/task-0` @ `ed746a6`:

```
$ pnpm run format    -> exit 0     (was exit 1, 28 files)
$ pnpm run lint      -> exit 0     no dependency violations
$ pnpm run typecheck -> exit 0
$ pnpm run test      -> exit 0     Test Files 20 passed (20) | Tests 104 passed (104)
$ git diff --stat HEAD~1
 28 files changed, 104 insertions(+), 53 deletions(-)
```

**T0 was right and my brief was wrong.** My acceptance criterion said test counts should stay
*"21 files / 117 tests"*. **T0 refused to work around it and flagged it instead**, and it is correct:
T0 branched from `afe4ffc`, where **T1 is not merged** (`git ls-tree -r afe4ffc | grep sim-loop` → 0
files). The true baseline there is **20 files / 104 tests**, which is exactly what T0 measured before
and after. I had written T1's *post-merge* count into a brief for a task branched from *pre-merge*.
**That is my defect**, and the worker catching my stale number rather than conforming its report to it
is the behaviour `AGENTS.md` §6 asks for. T0's count is unchanged at 20/104 across the sweep, which is
the property that actually matters.

### The token-identity check, and three false passes on the way to it

T0 claimed formatting-only by comparing `ts.createScanner` token streams. **The claim holds**, but
establishing that took three broken harnesses, each of which reported success:

1. **`ERR_MODULE_NOT_FOUND` twice, compared as "identical".** `node` could not resolve `typescript`
   from `/tmp`, so *both* runs emitted the same error text — and my `diff` read equal output as
   equality of the thing under test. **The expected value and the buggy value coincided**: exactly the
   control-variable failure `AGENTS.md` §6 records from M0.
2. **`git checkout HEAD~1` in a live worktree** silently moved it onto M0's commit and changed
   `git diff --name-only` to a 4-file docs list. Recovered from the reflog (`ed746a6` was safe on
   `oc/task-0`); the lesson is that a probe must not mutate the thing it measures.
3. **A basename glob that matched 15 of 28 files**, reported as *"TOKEN-IDENTICAL"* with
   **`compared 0 files`** — the pass was vacuous and printed the word "identical" anyway.

**The working version exports all 28 pairs by index and is validated in three directions before use** —
it must detect a value change (`1`→`2`), ignore whitespace-only change (`a = 1` vs `a=1`), and ignore a
trailing newline. Only then was it trusted.

**Result with the validated harness:** 22/28 identical outright; the remaining 6 are **either a
trailing newline or one long line re-wrapped into several** (`.eslintrc.cjs` selector objects,
`events/index.ts` payload types, `layers.test.ts` import list, `negative.test.ts` indentation and a
long `expect`). **Zero semantic changes.** My first run of the working harness said 11 files differed —
that was the scanner comparing raw source slices across trivia, i.e. the same re-wrapping seen through
a less careful lens. Recorded because it is the second time in this one check that a plausible-looking
number was an artifact of the instrument rather than a property of the code.

## Merges into `dev`

Merge order is **T0 first** (the format sweep touches 28 files across other tasks' scope; landing it
first keeps every later diff free of formatting noise), then the code tasks in dependency order.

| Merge | Commit | Result |
|---|---|---|
| `oc/task-0` (format) | `2f2039e`-range | 28 files formatted; gate unchanged |
| `oc/task-1` (accumulator) | — | `src/services/clock/**` + `AGENTS.md` §10 row |
| `oc/task-2` (ECS) | — | `src/sim/ecs/**` + 3 test files |

**Gate on merged `dev` after all three:** `lint` 0 · `typecheck` 0 · `test` 0 —
**24 test files / 141 tests** (up from 20/104 at M0's handoff).

All three branched from the same base `afe4ffc` and touched **disjoint paths**, so all three merged
without conflict. That is `15` §8 rule 6's point — *"disjointness is a property of file paths, not
layer names"* — and it held: T1 wrote `src/services/clock/**`, T2 wrote `src/sim/ecs/**`, and the
format sweep's overlap with both was resolved by merging it **first**.

## Finding recorded during T2 adjudication — the `freeHandle` duplication (not yet a defect, but unpinned)

T2 raised this itself, honestly, as a concern rather than hiding it: *"`freeHandle` … is currently
unused by `sim/ecs`."* Adjudicated against the code, it is **broader than T2 described**, and worth
recording precisely.

**The code.** `src/core/ecs/index.ts` owns the packing rule:

```ts
const GENERATION_SHIFT = 2 ** 32;
export function freeHandle(h: EntityHandle): EntityHandle {
  return (idx(h) + (gen(h) + 1) * GENERATION_SHIFT) as EntityHandle;
}
```

**T2 reimplements that rule inline** in `src/sim/ecs/entity.ts:61` — `this.generations[index] = gen(handle) + 1` — and re-packs at line 82 via `allocHandle(index, this.generations[index] ?? 0)`. It imports `allocHandle`, `gen` and `idx` from L0 but **not** `freeHandle`.

**Measured equivalence.** The two agree exactly, checked by execution rather than by reading:

```
alloc(7,0) = 7            idx=7  gen=0
free(h0)   = 4294967303   idx=7  gen=1
T2 inline  = alloc(7, gen(h0)+1) = 4294967303
SAME? true
```

**So this is a duplication, not a divergence** — and it is *not* a defect today, because the rule is
in one place semantically even though it is written in two. T2's own explanation is sound: the
free-list's generation semantics live in `EntityTable`, and `freeHandle` takes no table.

**The defect is the missing pin.** `grep -rn freeHandle tests/unit/sim/ src/sim/` returns **nothing**:
no test asserts that `sim/ecs`'s inline bump and L0's `freeHandle` produce the same handle. If either
side changes, the other drifts silently, and the symptom would be a stale handle that `isAlive` either
accepts (recycled entity looks alive — `R-16.7` defeated) or rejects (a live entity looks dead).

**Why this matters more here than it looks.** `gen(h)` itself was the M0 defect that shipped as
`h >>> 32` and made staleness detection impossible (`D-12`) — so this exact rule has already been
wrong once in this repository, and the fix was a hand correction to a comment and a division. A second,
unpinned copy of the same arithmetic is precisely where that class of bug returns.

**Disposition:** not a fix round — nothing is wrong yet. Recorded for **T6 (`stateHash`)** and the
reviewer of `src/sim/ecs/**` to consider, with the minimal correct fix being either (a) a cross-check
test that both paths agree for a table of `(index, generation)` pairs, or (b) `EntityTable` calling
`freeHandle` and deriving the packed handle from it. Either makes the rule single-sourced *and* pinned.

## R2 (review of T1, second attempt) — BLOCKED correctly, and the dispatch bug was mine

**The reviewer refused to proceed, and it was right to.** Its report is the best failure report this
session has received, and it is worth recording verbatim in substance:

> *"The brief makes the review request file … a MANDATORY input … That file lives outside my worktree
> and every read of it is denied by the sandbox's `external_directory` policy. … Without the request I
> cannot know the 8 criteria, the rule IDs, or the command budget, **and guessing them would defeat the
> independence the brief demands. I did not start on assumptions.**"*

It then did the work anyway, in the only direction available to it: it **proved the diff WAS reachable**
via git (`merge commit 68850e2`), enumerated what it tried (`read` denied, `cp` denied, `find` over
worktree/temp/tool-output roots, `git rev-list --all -- .sdd/reviews/` empty, `git ls-tree` over every
head), and closed with three specific questions. **It wrote nothing and modified nothing.**

**The bug was mine, and it is mechanical:**

1. **I pointed the reviewer at `/Users/kylewang/projects/HORDEN/.sdd/reviews/...` — outside its
   worktree.** The sandbox denies `external_directory` reads, so the mandatory input was unreachable.
2. **It was unrecoverable from any allowed root**: `.sdd/.gitignore` is `*`, so the request is not in
   any git ref either. There was no fallback.
3. **R1's earlier failure now looks different.** R1 stalled rather than reporting; in hindsight it was
   probably hitting the same denial and burning turns looking for a way around it. **Two failures, one
   cause** — and I diagnosed the first as "reviewer read too much" when the real cause was that its
   inputs were unreachable.

**The fix, and the standing rule for every review dispatch from here on:**

- **Copy the review request AND the diff into the reviewer's own worktree** at `.sdd/reviews/`, and
  write every path inside the request **relative to that worktree**.
- **Give the reviewer a git route to the code**, because a fresh worktree is at the base commit and
  does not contain the change under review. Verified working before dispatch:

```
$ git show 05c6180:src/services/clock/sim-loop.ts     # reads the changed file
$ git diff afe4ffc..05c6180 --stat                    # 5 files changed, 381 insertions
$ git checkout -q 05c6180 && ls src/services/clock/    # index.ts sim-loop.ts  -> tests can run
```

`git show` and `git checkout` need no extra permission — they read the object store, which is shared.
**This is the mechanism that makes reviewer independence work under a per-worktree sandbox**, and
without it a reviewer is either blocked or reviewing the wrong revision.

**Also confirmed by measurement:** a dead reviewer leaves a branch that blocks its own retry
(`oc-cleanup` only removes **merged** branches). `git rev-list --count dev..oc/task-92` → **0** before
deleting, so nothing was lost. Done twice now; it is the safe check.

## T3 — verified, including one guard I mutation-tested myself

```
$ pnpm run lint / typecheck / test   -> 0 / 0 / 0
  Test Files 25 passed (25) | Tests 149 passed (149)
$ git diff --name-only 8ca4ff0..HEAD
  src/sim/bootstrap.ts  src/sim/index.ts  tests/unit/sim/bootstrap.test.ts   (scope exact)
$ grep -rn "^import" src/sim/bootstrap.ts | grep -i "three|react|document|window"
  (none — headless confirmed)
```

**Mutation test of the `dtTicks` guard, run by the coordinator:** neutering the
`if (!Number.isInteger(dtTicks) || dtTicks < 0)` check at `bootstrap.ts:283` fails **exactly 1 test**
(`1 failed | 7 passed`). Restored; 8 pass. So the guard is load-bearing, not decorative.

**My first attempt at that mutation was worthless** — my regex did not match the guard's actual form,
so nothing was mutated and the suite passed 8/8. I read the file, found the real line, and mutated it
by line number instead. **A mutation test that fails to mutate reports success** — the same
false-pass shape as the token check earlier this round. Noting it because it happened twice in one
session.

### T3 found a real charter/`02` discrepancy, and recorded it rather than picking silently

- `charter` §2.6 (`DESIGN-CHARTER.md:155`) writes `stepSimulation(world, dtTicks, inputFrame)`.
- `R-14.12` (`01-core-rules.md:757`) also says `world`.
- `02` §2.1 (`02-simulation.md:58`) writes `stepSimulation(sim: Sim, dtTicks: number, input: InputFrame): void`.

**T3 implemented `02` §2.1's signature and reported the mismatch as a concern** instead of silently
reconciling it — which is `AGENTS.md` §8's *"when the design is wrong: stop, quote the line, propose
the correction."* **Adjudicated: T3 is right.** `02` §2.1 is the declared owner of `createSim`'s
signature (`OPEN-QUESTIONS.md:375`), and `AGENTS.md` §1 says the owner wins and consumers conform — so
**`charter` §2.6's and `R-14.12`'s prose are the stale halves**. This is a **documentation** defect, not
a code one, and it joins `M0.5-5`'s list as a seventh item. **No rework is asked of T3.**

### T3's structural-type concern is accepted as scoped, not deferred work

T3 declares minimal structural types for the subsystems T4/T5/T7 have not built yet
(`spatialHash: { clear() }`, `pools: { kinds }`), each commented with its owning task. That is the
correct reading: `02` §2.2 requires `World` to be the complete aggregate, and the brief forbids a field
with no owner. **Nothing claims behaviour it lacks**, so §5's fake-functionality rule is not engaged.
Recorded so that T5/T7 **replace** these types rather than adding parallel ones.

## R3 (review of T1) — DONE, one High finding confirmed

The re-dispatch worked once the inputs were inside the reviewer's worktree. It returned a verdict table
(6/6 criteria PASS), **two non-vacuity proofs** (mutating the discard-reset and the visibility-reset each
turned named tests red), an explicit *"what I could NOT verify"* list, and **one High finding** —
`M0.5-6`: the IR-9 determinism lint does not cover `src/services/clock/**`. Reproduced independently by
the coordinator before acceptance (0 errors on the services path vs 2 on the sim path, same construct;
`depcruise` also clean) → **finding upheld**.

The reviewer also caught a **brief error of mine**: the request lists **6** criteria, my dispatch brief
said "8". It reported on the 6 the request actually defines and said so. Same class as T0 catching the
stale test count — two different workers, two of my numbers wrong, both refused rather than conformed to.

## T5 (RNG streams) — STALLED, work preserved, re-dispatch needed

`no_report` after 45 steps, **dead mid-`edit`** on a type refactor. T5 is a textbook §6 failure:

- **The committed state fails typecheck** (`Property 'peekState' does not exist on type 'Rng'` ×3) — it
  deleted `src/core/rng/splitmix64.ts` and left callers mid-migration.
- **The uncommitted diff was mid-refactor** (−132 lines in `splitmix64.ts`, +165 in `index.ts`), i.e.
  neither state is self-consistent.

**Preserved before resetting**, because a re-dispatch should be able to read what was attempted:
`/tmp/t5-stalled/{committed.patch,uncommitted.diff,note.txt}`. The worktree was then reset to the clean
base `8dab5ee`; the stalled commit `a3a81e2` is still reachable by hash for reference.

**Lesson: a stalled worker's tree is not a work-in-progress to resume — it is a state that failed its
own gate.** Resetting to base and re-dispatching fresh is cheaper than debugging a half-applied
refactor, and the preserved diff keeps the information.

## T10 and T5 (attempt 2) — both DONE and verified

### T10 — closes `M0.5-6`, the High finding from R3

Real change vs merged `dev`: `.eslintrc.cjs` (+13) and `tests/architecture/clock-determinism-lint.test.ts`
(+44). Verified post-merge on `dev` by reproducing the **original** defect:

```
$ printf 'export const x = Date.now();\n' > src/services/clock/__probe.ts
$ pnpm exec eslint src/services/clock/__probe.ts
  ✖ 2 problems (2 errors, 0 warnings)      <- was: no output, exit 0
```

**And the check cannot silently disappear**: deleting the override block makes the new negative test
fail (`1 failed | 1 passed`), verified by mutation in a copy. `AGENTS.md` §3's *"a rule with no check is
a rule that will be dropped silently"* is now satisfied for the clock driver.

### T5 (attempt 2) — the stall warning did its job

The re-dispatch brief described attempt 1's failure and told the worker not to resume it. **The worker
quoted that back**: *"Structure differs from the stalled attempt: that attempt deleted `splitmix64.ts`
and widened `Rng` itself, leaving callers broken; I kept `Rng` unchanged in a leaf and added the state
surface on a new `RngStreamSet` type instead."* That is the fix the brief asked for, arrived at
independently — and it is a better structure, because it leaves M0's frozen `Rng` untouched.

**Verified independently:**

| Check | Result |
|---|---|
| gate | lint 0 · typecheck 0 · test 0 — **28 files / 175 tests** |
| `R-16.1` formula | `STREAM_SEED_CONSTANT = 0x9e3779b9n`, derived in code, matches the rulebook line 813 |
| mutation: constant `…b9n` → `…b8n` | **fails the golden-value test** (`1 failed | 8 passed`) — non-vacuous |
| `Rng` shape vs M0's | **byte-identical**, relocated to a leaf module only |

**T5's structural fix is accepted.** It moved the `Rng` declaration from `index.ts` into a leaf
`types.ts` to break an `index → streams → index` cycle that the architecture test's IR-8 catches
(IR-8 counts *type-only* imports as edges). The public surface is unchanged — the same `Rng`, declared
once, re-exported by the barrel — which is exactly what requirement 6 demanded. **Reported as a concern
rather than done silently**, which is the right handling for a change to an M0-frozen declaration site.

## M1 review round 1 — five reviewers, one frozen revision, TWO HIGH FINDINGS UPHOLDED

Dispatched as a **batch** against the frozen revision `d070b11` (the §2 cap is **not** suspended for
M1). Each reviewer got a narrow slice and exactly three inputs. **All five wrote findings** — the
in-worktree input seeding worked this time.

This batch caught **four defects a single deep review would plausibly have missed**, and **two were
defects in my own dispatch**. Adjudicated in full in `docs/plans/M1-review-round-1-adjudication.md`.

| Review | Slice | Verdict |
|---|---|---|
| 94 | T2 ECS | **U1 UPHELD (High)** — `SoAStore.rows()` allocates one object per entity per sweep |
| 95 | T3 bootstrap | F1 (doc), F2 (naming) — both upheld, neither blocking |
| 96 | T4 registry | **U3 UPHELD (Medium)** — `02` §5.6's non-empty `phaseMask` rule unimplemented |
| 97 | T5 RNG | **U2 UPHELD (High)** — `pnpm run format` is red again, 14 files |
| 98 | T10 lint | F1 UPHELD — **my T10 review package was the wrong revision range** |

### The two dispatch defects are mine, and both are now fixed in the mechanism

**D1 — wrong revision range.** I built T10's package as `d070b11..0762af3`; `d070b11` is T10's *merge*
commit, so the range carried other tasks' commits. Reviewer 98 noticed, said so, and reconstructed the
real change. **Fix: derive each package's base from the dispatch table's recorded base, never from the
merge point — and prefer `git merge-base` where the base is uncertain.**

**D2 — review worktrees had no `node_modules`.** Reviews 95/96/97 all hit it; 96 overran its command
budget paying for it, and reported the overrun honestly rather than hiding it. **Fix: seed review
worktrees with a `node_modules` symlink at dispatch time, and raise the stated budget.** The budget was
mine to set correctly and I set it too tight.

### T6 — seven mutation proofs, including the gate's vacuity control

T6 (`stateHash`) is the most rigorously evidenced task of the milestone: **seven** guards each
mutation-proven with the failing output pasted, including all four of `R-16.5`'s ordered steps and a
**vacuity control** (a constant hash must fail the suite).

**Re-verified by the coordinator, not taken on report:**

```
$ (mutate stateHash to `return 0x1234567890abcdefn`)
  Test Files 1 failed (1) | Tests 8 failed | 10 passed (18)     <- constant hash cannot pass
$ (restore) -> git status clean, suite green
```

On `dev` after merge: **`STREAM_COSMETIC` is excluded** via `RNG_STREAM_NAMES.slice(0, 4)`
(`state-hash.ts:156`), exactly as `R-16.5` requires, and the fold order uses the literal
`HASH_STORE_ORDER` array rather than map key order (`AGENTS.md` §4).

**T6 raised four design tensions rather than silently resolving them** — the right handling per §8.
The load-bearing one: **player level and XP have no home in `World`** (`02` §2.2 has no progression
row), so `stateHash(world, progression)` takes them explicitly as the smallest reversible option. That
joins `M0.5-5`.

### T7 — merged, verified

`Pool<T>` with fixed capacity (`R-18.17`: `acquire()` returns `null` at capacity, never grows) and
reset-on-acquire per `13` §5.2. Gate green.

## T12 — landed, and it closes BOTH remaining High/Medium findings

`DONE` on the re-dispatch once the brief was complete (see the mechanism bug below). Two parts:

**U2 fixed, and made non-recurring.** `pnpm exec prettier --check .` now exits 0, and **`prettier
--check .` is folded into the `lint` script** — which already chains eslint → depcruise. No CI workflow
exists (`.github/` absent; T12 checked rather than assuming), so `lint` is the right home: it is one of
the three commands every task must run. Proved by regression: a scratch formatting violation made the
check exit 1, then green after removal. **That is the difference between fixing the symptom and fixing
the cause** — the first sweep (T0) regressed within four tasks; this cannot.

**U3 fixed.** `validateRegistry` now throws on `phaseMask === 0`, naming the `SystemId` and citing
`02` §5.6. **Mutation-tested by me:** disabling the guard (and reading back the mutated line to confirm
it changed) fails exactly 2 tests; restored → 18/18.

**T12 exercised judgement in three places, all correctly:**

- It measured **23** files needing formatting where I had measured **14** — mine predated T5/T6/T7
  landing. It reported the discrepancy instead of silently using either number.
- `src/sim/ecs/stores.ts` was on its do-not-touch list, but the sweep adds one trailing newline. **It
  checked whether T11's branch produces the identical byte** (it does) and kept the newline, explaining
  that reverting would break its own Part A acceptance criterion. That is the right call, made visible.
- On item 7 (`should phaseMask()` reject zero phases) it **left the builder unchanged and said why**:
  the empty mask is a legitimate builder result, and `02` §5.6's non-empty rule is an invariant on a
  *registered system*, which is where it put the check. A reasoned refusal, not an omission.

## T11 — the fix, and a false finding I nearly filed

`forEachRow(fn)` allocates once at construction and re-hands a single `scratch` row; `get()`/`rows()`
stay as documented cold paths. Gate green.

**I nearly recorded "T11's test is vacuous" — it is not, and my mutation was wrong.** I replaced
`const row = this.scratch` with `const row = {}` **on the line above the loop**, allocating once per
*call* rather than once per *row*. 11/11 passed, which is correct for that mutation. A follow-up probe
printing `DISTINCT ROW OBJECTS: 1` — where I expected 250 — is what exposed my error.

**The corrected mutation, allocation moved inside the loop, fails the test** (`1 failed | 10 passed`).
**T11's guard is sound.**

**Third occurrence this session.** The rule, now written down: **a mutation test is itself a claim that
needs verifying.** Read back the mutated source and confirm the mechanism actually changed; where the
mutation concerns a *quantity*, observe the quantity. "The tests still passed" is ambiguous between
"the test is vacuous" and "I mutated nothing" — and I read it as the former.

## T8 — landed, and M1's gate clause 1 now PASSES on merged `dev`

```
$ pnpm run test:determinism
  ✓ tests/determinism/golden-tape.test.ts (1 test)
  ✓ tests/determinism/replay.test.ts (7 tests)
  Test Files  2 passed (2) | Tests  8 passed (8)
```

Full gate on `dev` after merge: lint 0 · typecheck 0 · test 0 — **32 files / 218 tests**.

**Clause 1 is satisfied and non-vacuous.** The suite does all four things the row requires: loads the
committed golden tape, replays it twice with **identical `R-16.5` hashes**, runs the **vacuity control**
(a mutated tick's hash must differ), and adds a control that a run never driving `stepSimulation`
cannot hash like a real replay.

**Re-verified by me, not taken on report** — mutated the harness to skip `stepSimulation` entirely:

```
$ (stepSimulation(sim, 1, ...) -> void tick;)
  Test Files 2 failed (2) | Tests 5 failed | 3 passed (8)
```

So the gate fails loudly when the stepping is removed. Restored; green again.

### ⚠️ T8's first run was BLOCKED — by a concurrency defect of MINE

T8 stopped **before committing** and reported: *"Two oc-dispatch processes were launched for M1 Task 8
against the same worktree within 23 seconds of each other (pid 62691, no `--resume`; pid 63174,
`--resume /tmp/t8-msg.md`). Committing now would interleave two authors' work into one unattributable
diff and stage files another writer is mid-edit on, which `AGENTS.md` §7.1 item 6 forbids."*

**That is correct, and it is my error.** I dispatched T8, then edited the plan file to add measured
facts, then — seeing T8's brief had already been captured without them — sent a `--resume` to deliver
them. **`--resume` was the wrong tool: it starts a second writer in the same worktree rather than
messaging the running one.** It also produced a genuine write race (two different `replay.test.ts`
implementations, mtimes 11:03:03 vs 11:03:31).

**The named lesson: `oc-dispatch --resume` is for a worktree whose prior session has STOPPED.** To
reach a live session, write the fact into the worktree **before** dispatching, or accept that the run
will proceed without it. There is no mid-run message channel; do not invent one by running a second
dispatch.

**What the collision cost, and what it did not:** the resume session's five commits are coherent and
complete (harness, golden tape, make-sim body, doc amendments, cleanup), and the primary session's
competing files were never committed. **I verified the surviving tree is one author's work** — all five
commits come from the resume session's `oc/task-8` branch, the tree is clean, and nothing is
half-written. The primary session's uncommitted work (its own tape and harness) was discarded with the
worktree; its *report* is preserved above and its substantive finding is kept:

**T8's `read: SimReader` finding is UPHELD and queued.** `02` §10.1 and `14` §3 list a `read: SimReader`
member on the sim's public surface, but **no `SimReader` type exists anywhere** — `grep -rn SimReader`
returns only the `02` §10.1 comment. M1's world holds no component stores to read over, so implementing
it would have meant inventing an unowned cross-boundary type over nothing, which `AGENTS.md` §5
forbids. **T8 reported the disagreement instead of silently conforming — the §8 behaviour.** Queued to
`M0.5-5` as item 8: it needs an owner and a declared shape before any milestone implements it.

### T8 reused the fixture I flagged, and amended the docs in the same change

It passed `progression` explicitly (the addendum's point 2), reused the `deps()` fixture, and amended
**`AGENTS.md` §10's determinism row** from *"wired-but-unproven"* to the measured output — plus
`02` §10.3's tape-format decision and `14` §3. `AGENTS.md` §5's *"the doc amendment belongs to the
change that caused it"* is satisfied.

## ⚠️ The `task-brief` heading-level trap — it has now cost TWO dispatches

**Symptom:** a worker returns `NEEDS_CONTEXT` complaining the brief "ends at the write scope", or
implements nothing, because the brief they received is a small fraction of what was written.

**Cause, reproduced twice:** `oc-dispatch`'s `scripts/task-brief` extracts a task with awk and clears
the section when a heading arrives at a level **`<=` the task heading's level**. So if the task heading
is `## Task N:` (level 2), then **any later `## Heading` at level 2 terminates the brief there.**

```
$ (parser replayed on a plan using `## Task 14:` then `## Part 1`)
  ... `src/app/dev/**` (for C3 only). **Do NOT touch `src/sim/hash/**`**
  ---
  ^ 12 lines emitted, brief measured at 636 bytes
$ (after demoting the body headings to `###`)
  82 lines emitted, brief measured at 4963 bytes
```

**Cost so far:** T12 (`NEEDS_CONTEXT`, 440-byte brief, worker correctly refused to invent the missing
defects) and T14 (636-byte brief, killed and re-dispatched). Both times the *worker* behaved correctly;
the loss was two full dispatch cycles.

**The rule, now mandatory before any dispatch of a hand-written plan file:**

```
$ awk -v n="N" '/^```/ { infence = !infence } !infence && /^#+[ \t]/ { lvl = match($0, /[^#]/) - 1; \
    if (sec && lvl <= sl) sec = 0; \
    if ($0 ~ ("^#+[ \t]+Task[ \t]+" n "([^0-9]|$)")) { sec = 1; sl = lvl; found = 1 } \
    else if ($0 ~ /^#+[ \t]+Global Constraints/) { sec = 1; sl = lvl } } sec { print }' PLAN | wc -l
```

**Compare that count against the plan file's own length.** If it is not close, the headings are wrong:
demote every `##` after the task heading to `###`. **Prefer flat plans — `### Part A`, never
`## Part A` — and never trust an unmeasured dispatch.**
